/**
 * Chatbot service (portable core).
 *
 * This file owns provider selection and the reply-generation contract. The
 * HTTP route and the frontend widget do not know which AI vendor is used.
 *
 * Provider contract:
 *   {
 *     id: string,
 *     listModels(): Array<{ id: string, label: string }>,
 *     complete(input, { signal }): Promise<{ reply, model?, usage? }>,
 *     stream(input, { signal }): AsyncIterable<{ delta?, model?, usage?, done? }>,
 *   }
 *
 * Input contract:
 *   {
 *     message: string,
 *     history?: Array<{ role: 'user' | 'assistant', content: string }>,
 *     context?: Record<string, unknown>,
 *     model?: string,
 *     attachments?: Array<{
 *       name: string,
 *       mimeType: string,
 *       size?: number,
 *       kind: 'image' | 'text',
 *       text?: string,
 *       dataUrl?: string,
 *     }>,
 *   }
 */

const GENERIC_REPLY =
  "Thanks for your message. I'm the assistant chatbot. I can help with general questions, but I'm not connected to a knowledge source yet. Please configure a chat provider for smarter answers.";

const DEFAULT_SYSTEM_PROMPT =
  "You are a helpful, concise assistant. Use markdown when it improves readability. If you are unsure, say so instead of inventing details.";

export class ChatProviderError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = "ChatProviderError";
    this.status = Number.isInteger(options.status) ? options.status : 502;
    this.code = options.code;
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeMessage(value) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeHistory(value) {
  if (!Array.isArray(value)) return [];
  const history = [];
  for (const item of value) {
    if (!item || (item.role !== "user" && item.role !== "assistant")) continue;
    if (typeof item.content !== "string") continue;
    const content = item.content.trim();
    if (!content) continue;
    history.push({ role: item.role, content });
  }
  return history;
}

function normalizeAttachments(value) {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item) =>
      item &&
      (item.kind === "image" || item.kind === "text") &&
      typeof item.name === "string",
  );
}

/**
 * Keep at most `limit` messages, oldest first, and avoid sending the current
 * message twice when a client also includes it at the end of `history`.
 */
function prepareInput(input, historyLimit = 20) {
  const message = normalizeMessage(input?.message);
  let history = normalizeHistory(input?.history);
  if (history.length > historyLimit) history = history.slice(-historyLimit);
  const last = history[history.length - 1];
  if (last && last.role === "user" && last.content === message) {
    history = history.slice(0, -1);
  }
  return {
    message,
    history,
    context:
      input?.context && typeof input.context === "object" && !Array.isArray(input.context)
        ? input.context
        : undefined,
    model: typeof input?.model === "string" ? input.model.trim() : undefined,
    attachments: normalizeAttachments(input?.attachments),
  };
}

function chunkText(text) {
  return text.match(/\S+\s*/g) ?? [text];
}

function createGenericProvider() {
  return {
    id: "generic",
    listModels() {
      return [];
    },
    async complete(input) {
      void input;
      return { reply: GENERIC_REPLY, model: "generic" };
    },
    async *stream(input, options = {}) {
      const { signal } = options;
      void input;
      for (const chunk of chunkText(GENERIC_REPLY)) {
        if (signal?.aborted) return;
        await delay(18);
        yield { delta: chunk };
      }
      yield { done: true };
    },
  };
}

function readOpenAISettings() {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const baseUrl = (process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
  const systemPrompt = process.env.CHAT_SYSTEM_PROMPT?.trim() || DEFAULT_SYSTEM_PROMPT;
  const configuredModels = (process.env.CHAT_MODELS || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  const modelIds = configuredModels.length ? configuredModels : [model];
  return {
    apiKey,
    baseUrl,
    model,
    systemPrompt,
    models: modelIds.map((id) => ({ id, label: id })),
  };
}

function buildOpenAIMessages(input, systemPrompt) {
  const messages = [];
  const systemParts = [systemPrompt];
  if (input.context && Object.keys(input.context).length > 0) {
    let contextText = "";
    try {
      contextText = JSON.stringify(input.context);
    } catch {
      contextText = "";
    }
    if (contextText && contextText.length <= 2000) {
      systemParts.push(`Request context: ${contextText}`);
    }
  }
  messages.push({ role: "system", content: systemParts.join("\n\n") });

  for (const item of input.history) {
    messages.push({ role: item.role, content: item.content });
  }

  const textParts = [];
  if (input.message) textParts.push(input.message);
  const imageParts = [];

  for (const attachment of input.attachments) {
    if (attachment.kind === "image" && typeof attachment.dataUrl === "string") {
      imageParts.push({
        type: "image_url",
        image_url: { url: attachment.dataUrl },
      });
    } else if (attachment.kind === "text" && typeof attachment.text === "string") {
      textParts.push(
        `--- Attached file: ${attachment.name} ---\n${attachment.text}\n--- End of file: ${attachment.name} ---`,
      );
    }
  }

  const text = textParts.join("\n\n");
  if (imageParts.length > 0) {
    const content = [];
    content.push({ type: "text", text: text || "Please analyze the attached file(s)." });
    content.push(...imageParts);
    messages.push({ role: "user", content });
  } else {
    messages.push({ role: "user", content: text || "Please analyze the attached file(s)." });
  }

  return messages;
}

async function responseError(response) {
  const text = await response.text().catch(() => "");
  let message = text;
  try {
    const data = JSON.parse(text);
    message =
      (data && typeof data.error?.message === "string" && data.error.message) ||
      (data && typeof data.message === "string" && data.message) ||
      text;
  } catch {
    // Keep the raw response text.
  }
  const status = response.status === 429 ? 429 : response.status >= 400 && response.status < 500 ? 400 : 502;
  return new ChatProviderError(
    (message || "The AI provider rejected the request.").slice(0, 600),
    { status, code: `provider_${response.status}` },
  );
}

function createOpenAIProvider(settings) {
  const { apiKey, baseUrl, systemPrompt, models } = settings;
  const defaultModel = settings.model;
  const allowedModels = new Set(models.map((item) => item.id));

  function resolveModel(requested) {
    if (requested && allowedModels.has(requested)) return requested;
    return defaultModel;
  }

  async function requestStream(input, signal) {
    const model = resolveModel(input.model);
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: buildOpenAIMessages(input, systemPrompt),
        stream: true,
      }),
      signal,
    });
    if (!response.ok) throw await responseError(response);
    return { response, model };
  }

  return {
    id: "openai",
    listModels() {
      return models.map((item) => ({ ...item }));
    },
    async complete(input, options = {}) {
      let reply = "";
      let model = resolveModel(input.model);
      for await (const chunk of this.stream(input, options)) {
        if (chunk.model) model = chunk.model;
        if (chunk.delta) reply += chunk.delta;
      }
      return { reply, model };
    },
    async *stream(input, options = {}) {
      const { signal } = options;
      const { response, model } = await requestStream(input, signal);
      yield { model };

      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("text/event-stream")) {
        // Some OpenAI-compatible gateways ignore stream:true and return JSON.
        const data = await response.json().catch(() => null);
        const reply =
          (data && data.choices?.[0]?.message?.content) ||
          (data && typeof data.reply === "string" && data.reply) ||
          "";
        if (reply) yield { delta: reply };
        yield { done: true };
        return;
      }

      if (!response.body) {
        throw new ChatProviderError("The AI provider returned an empty stream.", { status: 502 });
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finished = false;

      try {
        while (!finished) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");

          let index = buffer.indexOf("\n\n");
          while (index !== -1) {
            const rawEvent = buffer.slice(0, index);
            buffer = buffer.slice(index + 2);
            index = buffer.indexOf("\n\n");

            const dataLines = rawEvent
              .split("\n")
              .filter((line) => line.startsWith("data:"))
              .map((line) => line.slice(5).trimStart());
            if (!dataLines.length) continue;
            const dataText = dataLines.join("\n");
            if (dataText === "[DONE]") {
              finished = true;
              break;
            }

            let payload;
            try {
              payload = JSON.parse(dataText);
            } catch {
              continue;
            }

            const choice = payload?.choices?.[0];
            const delta = choice?.delta?.content;
            if (typeof delta === "string" && delta) {
              yield { delta };
            }
            if (choice?.finish_reason) {
              finished = true;
            }
            if (payload?.usage) {
              yield { usage: payload.usage };
            }
          }
        }
      } finally {
        try {
          await reader.cancel();
        } catch {
          // The stream may already be closed.
        }
      }

      yield { done: true };
    },
  };
}

function readGeminiSettings() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  const systemPrompt = process.env.CHAT_SYSTEM_PROMPT?.trim() || DEFAULT_SYSTEM_PROMPT;
  const configuredModels = (process.env.CHAT_MODELS || "").split(",").map((item) => item.trim()).filter(Boolean);
  const modelIds = configuredModels.length ? configuredModels : [model];
  return { apiKey, model, systemPrompt, models: modelIds.map((id) => ({ id, label: id })) };
}

function buildGeminiContents(input) {
  const contents = input.history.map((item) => ({
    role: item.role === "assistant" ? "model" : "user",
    parts: [{ text: item.content }],
  }));
  const parts = [];
  if (input.message) parts.push({ text: input.message });
  for (const attachment of input.attachments) {
    if (attachment.kind === "image" && typeof attachment.dataUrl === "string") {
      const match = attachment.dataUrl.match(/^data:([^;,]+);base64,(.+)$/s);
      if (match) parts.push({ inline_data: { mime_type: match[1], data: match[2] } });
    } else if (attachment.kind === "text" && typeof attachment.text === "string") {
      parts.push({ text: "--- Attached file: " + attachment.name + " ---\n" + attachment.text + "\n--- End of file: " + attachment.name + " ---" });
    }
  }
  if (!parts.length) parts.push({ text: "Please analyze the attached file(s)." });
  if (input.context && Object.keys(input.context).length > 0) {
    try {
      const contextText = JSON.stringify(input.context);
      if (contextText.length <= 2000) parts.unshift({ text: "Request context: " + contextText });
    } catch { /* Ignore unserializable optional context. */ }
  }
  contents.push({ role: "user", parts });
  return contents;
}

function createGeminiProvider(settings) {
  const { apiKey, systemPrompt, models } = settings;
  const defaultModel = settings.model;
  const allowedModels = new Set(models.map((item) => item.id));
  function resolveModel(requested) {
    return requested && allowedModels.has(requested) ? requested : defaultModel;
  }
  async function requestStream(input, signal) {
    const model = resolveModel(input.model);
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":streamGenerateContent?alt=sse", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: buildGeminiContents(input),
        generationConfig: { temperature: 0.7 },
      }),
      signal,
    });
    if (!response.ok) throw await responseError(response);
    return { response, model };
  }
  return {
    id: "gemini",
    listModels() { return models.map((item) => ({ ...item })); },
    async complete(input, options = {}) {
      let reply = "", model = resolveModel(input.model), usage;
      for await (const chunk of this.stream(input, options)) {
        if (chunk.model) model = chunk.model;
        if (chunk.delta) reply += chunk.delta;
        if (chunk.usage) usage = chunk.usage;
      }
      return { reply, model, usage };
    },
    async *stream(input, options = {}) {
      const { response, model } = await requestStream(input, options.signal);
      yield { model };
      if (!response.body) throw new ChatProviderError("Gemini returned an empty response stream.", { status: 502 });
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
          let boundary = buffer.indexOf("\n\n");
          while (boundary !== -1) {
            const event = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);
            boundary = buffer.indexOf("\n\n");
            const data = event.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
            if (!data) continue;
            let payload;
            try { payload = JSON.parse(data); } catch { continue; }
            const parts = payload?.candidates?.[0]?.content?.parts;
            if (Array.isArray(parts)) for (const part of parts) if (typeof part?.text === "string" && part.text) yield { delta: part.text };
            if (payload?.usageMetadata) yield { usage: payload.usageMetadata };
          }
        }
      } finally {
        try { await reader.cancel(); } catch { /* Stream may already be closed. */ }
      }
      yield { done: true };
    },
  };
}
export function resolveProviderFromEnv() {
  const requested = (process.env.CHAT_PROVIDER || "generic").trim().toLowerCase();
  if (requested === "gemini") {
    const settings = readGeminiSettings();
    if (!settings.apiKey) {
      throw new ChatProviderError("CHAT_PROVIDER is set to gemini but GEMINI_API_KEY is missing. Add GEMINI_API_KEY to backend/.env and restart the server.", { status: 503, code: "missing_gemini_api_key" });
    }
    return createGeminiProvider(settings);
  }
  if (requested === "openai" || requested === "openai-compatible") {
    const settings = readOpenAISettings();
    if (!settings.apiKey) {
      console.warn(
        "[chatbot] CHAT_PROVIDER is set to openai but OPENAI_API_KEY is missing. Falling back to the generic provider.",
      );
      return createGenericProvider();
    }
    return createOpenAIProvider(settings);
  }
  return createGenericProvider();
}

/**
 * Create a chat service around a provider. Passing a custom provider is the
 * supported way to plug in a different AI vendor without touching the route.
 */
export function createChatService(options = {}) {
  const provider = options.provider ?? resolveProviderFromEnv();
  return {
    provider,
    listModels() {
      return typeof provider.listModels === "function" ? provider.listModels() : [];
    },
    async generateReply(input, options = {}) {
      return provider.complete(prepareInput(input), options);
    },
    streamReply(input, options = {}) {
      return provider.stream(prepareInput(input), options);
    },
  };
}

let defaultService = null;

export function getChatService() {
  if (!defaultService) defaultService = createChatService();
  return defaultService;
}

/**
 * Backward-compatible single-shot helper used by the route in older setups.
 */
export async function generateReply(input) {
  return getChatService().generateReply(input);
}
