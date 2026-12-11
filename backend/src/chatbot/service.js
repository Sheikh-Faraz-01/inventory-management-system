/**
 * Chatbot service (portable core).
 *
 * This is the single integration point for generating replies.
 * Today it returns a generic response; to integrate a real AI/provider,
 * replace the implementation of `generateReply` (or inject a provider)
 * without changing the route or the frontend widget.
 */

/**
 * @typedef {{ role: 'user' | 'assistant', content: string }} ChatMessage
 * @typedef {{ message: string, history?: ChatMessage[], context?: Record<string, unknown> }} ReplyInput
 * @typedef {{ reply: string }} ReplyOutput
 */

const GENERIC_REPLY =
  "Thanks for your message. I'm the inventory assistant chatbot. I can help with general questions, but I'm not connected to a knowledge source yet. Please check back soon for smarter answers.";

/**
 * Generate a reply for a user message.
 * @param {ReplyInput} input
 * @returns {Promise<ReplyOutput>}
 */
export async function generateReply(input) {
  const message = typeof input?.message === "string" ? input.message.trim() : "";

  // Placeholder for future logic (intent detection, RAG, LLM provider, etc.).
  // The message/history/context are accepted so callers don't need to change
  // when a real implementation is plugged in.
  void message;
  void input?.history;
  void input?.context;

  return { reply: GENERIC_REPLY };
}
