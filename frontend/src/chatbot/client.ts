import type { ChatRequest, ChatResponse, ResolvedChatConfig } from "./types";

/**
 * Default transport: POST JSON to the configured chat endpoint.
 * The endpoint is expected to return `{ success: true, reply: string }`.
 */
export async function sendChatMessage(
  request: ChatRequest,
  config: Pick<ResolvedChatConfig, "apiUrl" | "fetcher">,
): Promise<ChatResponse> {
  if (config.fetcher) {
    return config.fetcher(request);
  }

  if (!config.apiUrl) {
    throw new Error("Chat is not configured. Set VITE_TENANT_API_URL or pass config.apiUrl.");
  }

  const response = await fetch(config.apiUrl, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: request.message,
      history: request.history,
      context: request.context,
    }),
  });

  const data = await response.json().catch(() => ({} as any));

  if (!response.ok) {
    const message =
      (data && typeof data.message === "string" && data.message) ||
      "The chat request failed.";
    throw new Error(message);
  }

  const reply = typeof data?.reply === "string" ? data.reply : "";
  if (!reply) {
    throw new Error("The chat service returned an empty reply.");
  }

  return { reply };
}
