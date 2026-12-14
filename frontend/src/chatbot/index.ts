/**
 * Public entry point for the portable chat module.
 *
 * Existing integrations can keep importing:
 *   <ChatWidget config={...} />
 *   sendChatMessage(request, { apiUrl, fetcher })
 *   resolveChatConfig(config)
 *   createId()
 *
 * New exports (streaming, headless controller, storage helpers) are additive.
 */
export { ChatWidget, default } from "./ChatWidget";
export type { ChatWidgetProps } from "./types";

export {
  sendChatMessage,
  fetchChatModels,
  loadChatModels,
  ChatError,
} from "./client";
export type { ChatClientConfig } from "./client";

export {
  resolveChatConfig,
  DEFAULT_LABELS,
  DEFAULT_SUGGESTIONS,
  DEFAULT_ATTACHMENTS,
} from "./config";

export { createId } from "./types";
export * from "./types";

export { useChat } from "./useChat";
export type { ChatController, UseChatOptions } from "./useChat";

export {
  loadThreads,
  saveThreads,
  resolveStorage,
  memoryStorage,
} from "./storage";
export type { StoredChatState, SaveOptions, SaveResult } from "./storage";

export {
  groupThreads,
  makeThread,
  makeGreeting,
  sortThreads,
  threadTitle,
} from "./threads";
export type { ThreadGroup } from "./threads";
