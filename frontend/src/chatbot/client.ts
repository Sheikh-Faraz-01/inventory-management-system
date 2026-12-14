import type {
  ChatModel,
  ChatRequest,
  ChatResponse,
  ChatTransport,
  ChatTransportOptions,
} from "./types";

export type ChatClientConfig = {
  apiUrl: string | null;
  fetcher?: ChatTransport;
  stream?: boolean;
};

export class ChatError extends Error {
  status?: number;
  code?: string;
  retryable?: boolean;

  constructor(
    message: string,
    options: { status?: number; code?: string; retryable?: boolean } = {},
  ) {
    super(message);
    this.name = "ChatError";
    this.status = options.status;
    this.code = options.code;
    this.retryable = options.retryable;
  }
}

type SseEvent = {
  event: string;
  data: string;
};

function parseSseEvent(raw: string): SseEvent | null {
  let event = "message";
  const dataLines: string[] = [];

  for (const line of raw.split("\n")) {
    if (!line || line.startsWith(":")) continue;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value;
    else if (field === "data") dataLines.push(value);
  }

  if (!dataLines.length) return null;
  return { event, data: dataLines.join("\n") };
}

async function readStream(
  body: ReadableStream<Uint8Array>,
  options?: ChatTransportOptions,
): Promise<ChatResponse> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let reply = "";
  let model: string | undefined;
  let usage: Record<string, unknown> | undefined;
  let streamError: string | null = null;

  const handleEvent = (parsed: SseEvent) => {
    if (parsed.data === "[DONE]") return;
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(parsed.data) as Record<string, unknown>;
    } catch {
      return;
    }

    const payloadModel = payload.model;
    if (typeof payloadModel === "string") model = payloadModel;

    if (parsed.event === "delta" || typeof payload.delta === "string") {
      const delta = typeof payload.delta === "string" ? payload.delta : "";
      if (delta) {
        reply += delta;
        options?.onDelta?.(delta);
      }
      return;
    }

    if (parsed.event === "done" || typeof payload.reply === "string") {
      if (typeof payload.reply === "string" && payload.reply) reply = payload.reply;
      if (payload.usage && typeof payload.usage === "object") {
        usage = payload.usage as Record<string, unknown>;
      }
      if (!reply && typeof payload.delta === "string") {
        reply = payload.delta;
        options?.onDelta?.(payload.delta);
      }
      return;
    }

    if (parsed.event === "error") {
      streamError =
        (typeof payload.message === "string" && payload.message) ||
        "The chat stream failed.";
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");

      let index = buffer.indexOf("\n\n");
      while (index !== -1) {
        const raw = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        index = buffer.indexOf("\n\n");
        const parsed = parseSseEvent(raw);
        if (parsed) handleEvent(parsed);
      }
    }

    const trailing = parseSseEvent(buffer.trim());
    if (trailing) handleEvent(trailing);
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // The reader may already be closed.
    }
  }

  if (streamError) {
    throw new ChatError(streamError, { code: "stream_error", retryable: true });
  }
  if (!reply) {
    throw new ChatError("The chat service returned an empty reply.", {
      code: "empty_reply",
      retryable: true,
    });
  }

  return { reply, model, usage };
}

async function responseError(response: Response): Promise<ChatError> {
  const text = await response.text().catch(() => "");
  let message = text;
  try {
    const data = JSON.parse(text) as { message?: unknown; error?: unknown };
    if (data && typeof data.message === "string") message = data.message;
    else if (data && typeof data.error === "string") message = data.error;
  } catch {
    // Use the raw response text.
  }
  return new ChatError((message || "The chat request failed.").slice(0, 600), {
    status: response.status,
    code: `http_${response.status}`,
    retryable: response.status >= 500 || response.status === 429,
  });
}

async function postRequest(
  request: ChatRequest,
  config: ChatClientConfig,
  options?: ChatTransportOptions,
): Promise<Response> {
  const stream = config.stream !== false;
  const hasAttachments = Boolean(request.attachments?.length);
  const headers: Record<string, string> = {
    Accept: stream ? "text/event-stream, application/json" : "application/json",
  };

  let body: BodyInit;
  if (hasAttachments) {
    const form = new FormData();
    form.append("message", request.message);
    form.append("history", JSON.stringify(request.history));
    if (request.context) form.append("context", JSON.stringify(request.context));
    if (request.model) form.append("model", request.model);
    form.append("stream", stream ? "true" : "false");
    for (const attachment of request.attachments ?? []) {
      form.append("files", attachment.file, attachment.name);
    }
    body = form;
  } else {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify({
      message: request.message,
      history: request.history,
      context: request.context,
      model: request.model,
      stream,
    });
  }

  return fetch(config.apiUrl!, {
    method: "POST",
    credentials: "include",
    headers,
    body,
    signal: options?.signal,
  });
}

/**
 * Default transport: POST JSON/multipart to the configured chat endpoint.
 *
 * The backend may reply with `{ success: true, reply }` (legacy) or with an
 * SSE stream (`event: delta`, `event: done`). Both are handled transparently.
 */
export async function sendChatMessage(
  request: ChatRequest,
  config: ChatClientConfig,
  options?: ChatTransportOptions,
): Promise<ChatResponse> {
  if (config.fetcher) {
    return config.fetcher(request, options);
  }

  if (!config.apiUrl) {
    throw new ChatError(
      "Chat is not configured. Set VITE_TENANT_API_URL or pass config.apiUrl.",
      { code: "not_configured" },
    );
  }

  const response = await postRequest(request, config, options);
  if (!response.ok) throw await responseError(response);

  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("text/event-stream") && response.body) {
    return readStream(response.body, options);
  }

  const data = (await response.json().catch(() => ({}))) as {
    reply?: unknown;
    model?: unknown;
    usage?: unknown;
    message?: unknown;
  };

  if (typeof data.reply !== "string" || !data.reply) {
    throw new ChatError(
      (typeof data.message === "string" && data.message) ||
        "The chat service returned an empty reply.",
      { code: "empty_reply", retryable: true },
    );
  }

  options?.onDelta?.(data.reply);
  return {
    reply: data.reply,
    model: typeof data.model === "string" ? data.model : undefined,
    usage:
      data.usage && typeof data.usage === "object"
        ? (data.usage as Record<string, unknown>)
        : undefined,
  };
}

export async function fetchChatModels(
  url: string,
  options?: { signal?: AbortSignal },
): Promise<ChatModel[]> {
  const response = await fetch(url, {
    method: "GET",
    credentials: "include",
    headers: { Accept: "application/json" },
    signal: options?.signal,
  });
  if (!response.ok) throw new ChatError("Could not load chat models.", { status: response.status });
  const data = (await response.json().catch(() => null)) as { models?: unknown } | null;
  if (!data || !Array.isArray(data.models)) return [];
  return data.models
    .filter(
      (model): model is ChatModel =>
        Boolean(
          model &&
            typeof model === "object" &&
            typeof (model as ChatModel).id === "string" &&
            typeof (model as ChatModel).label === "string",
        ),
    )
    .map((model) => ({ ...model }));
}

const modelCache = new Map<string, Promise<ChatModel[]>>();

export function loadChatModels(
  url: string,
  options?: { signal?: AbortSignal },
): Promise<ChatModel[]> {
  const cached = modelCache.get(url);
  if (cached) return cached;
  const promise = fetchChatModels(url, options).catch((error) => {
    modelCache.delete(url);
    throw error;
  });
  modelCache.set(url, promise);
  return promise;
}
