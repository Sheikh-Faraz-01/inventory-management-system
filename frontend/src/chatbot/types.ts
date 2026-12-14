/**
 * Chatbot module (portable).
 *
 * Self-contained React chat widget + small API client.
 * To reuse in another project:
 *   - copy the `frontend/src/chatbot/` folder
 *   - render <ChatWidget /> and pass `config.apiUrl` (or a custom `fetcher`)
 *   - make sure Tailwind CSS is available to the host app
 *   - optionally import `chatbot-theme.css` if your Tailwind build does not
 *     already include arbitrary-value utilities
 *
 * The module deliberately has no dependency on the host application's
 * contexts, services, routing, or design-system components.
 */

import type { ReactNode } from "react";

export type ChatRole = "user" | "assistant";
export type ChatFeedback = "up" | "down";
export type ChatMessageStatus = "complete" | "streaming" | "error";
export type ChatAttachmentKind = "image" | "text";
export type ChatLayout = "panel" | "fullscreen";
export type ChatTheme = "inherit" | "light" | "dark";

export type ChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: number;
  /** Streaming messages are still being written by the assistant. */
  status?: ChatMessageStatus;
  /** Human-readable failure attached to an assistant message. */
  error?: string;
  /** Attachments visible with the message. Binary files are session-only. */
  attachments?: ChatAttachmentMeta[];
  /** Hidden extracted text from text attachments, used for later turns. */
  attachmentText?: string;
  feedback?: ChatFeedback | null;
  model?: string;
  edited?: boolean;
};

export type ChatThread = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
  pinned?: boolean;
  titleEdited?: boolean;
};

export type ChatModel = {
  id: string;
  label: string;
  description?: string;
};

export type ChatAttachmentMeta = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: ChatAttachmentKind;
  /** Blob URL for image previews. Session-only; never persisted. */
  previewUrl?: string;
};

export type ChatAttachmentInput = ChatAttachmentMeta & {
  file: File;
};

export type ChatRequest = {
  message: string;
  /** Prior messages only. The current message is sent separately. */
  history: Array<Pick<ChatMessage, "role" | "content">>;
  context?: Record<string, unknown>;
  model?: string;
  attachments?: ChatAttachmentInput[];
};

export type ChatResponse = {
  reply: string;
  model?: string;
  usage?: Record<string, unknown>;
};

export type ChatTransportOptions = {
  signal?: AbortSignal;
  /** Called as streamed text arrives. Non-streaming transports may ignore it. */
  onDelta?: (delta: string) => void;
};

export type ChatTransport = (
  request: ChatRequest,
  options?: ChatTransportOptions,
) => Promise<ChatResponse>;

export type ChatStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export type ChatSuggestion = {
  title: string;
  prompt: string;
};

export type ChatAttachmentConfig = {
  maxFiles: number;
  maxFileSize: number;
  accept: string;
};

export type ChatVoiceConfig = {
  enabled: boolean;
  language?: string;
};

export type ChatLabels = {
  newChat: string;
  previousChats: string;
  searchChats: string;
  noChats: string;
  today: string;
  yesterday: string;
  previous7Days: string;
  previous30Days: string;
  older: string;
  pinned: string;
  rename: string;
  pin: string;
  unpin: string;
  duplicate: string;
  delete: string;
  clear: string;
  clearAll: string;
  deleteAll: string;
  deleteAllTitle: string;
  deleteAllDescription: string;
  cancel: string;
  save: string;
  saveAndResend: string;
  export: string;
  copy: string;
  copied: string;
  edit: string;
  edited: string;
  regenerate: string;
  retry: string;
  deleteMessage: string;
  goodResponse: string;
  badResponse: string;
  message: string;
  send: string;
  stop: string;
  attach: string;
  voice: string;
  listening: string;
  remove: string;
  scrollToBottom: string;
  typing: string;
  assistant: string;
  you: string;
  welcomeTitle: string;
  welcomeSubtitle: string;
  disclaimer: string;
  enterToSend: string;
  resizeHint: string;
  expand: string;
  collapse: string;
  close: string;
  chatHistory: string;
  model: string;
  defaultModel: string;
  dropFiles: string;
  voiceUnsupported: string;
  voicePermission: string;
  errorRetry: string;
  storageFull: string;
  stopped: string;
  startedNewChat: string;
  chatDeleted: string;
  chatRenamed: string;
  chatDuplicated: string;
  chatCleared: string;
  allChatsDeleted: string;
  chatExported: string;
  messageCopied: string;
  copyFailed: string;
  messageUpdated: string;
  attachmentTooLarge: string;
  attachmentLimit: string;
  attachmentUnsupported: string;
};

export type ChatWidgetConfig = {
  /** Full chat endpoint URL. Defaults to `${VITE_TENANT_API_URL}/chat` when available. */
  apiUrl?: string;
  /** Widget title shown in the header. */
  title?: string;
  /** Short subtitle shown under the title. */
  subtitle?: string;
  /** Placeholder for the input. */
  placeholder?: string;
  /** Initial assistant greeting. */
  greeting?: string;
  /** Optional context sent with each request (e.g. app name, page). */
  context?: Record<string, unknown>;
  /** Optional custom transport for full portability (bypasses fetch). */
  fetcher?: ChatTransport;
  /** Start opened. */
  defaultOpen?: boolean;
  /** LocalStorage key for persisting panel rect (set null/empty to disable). */
  storageKey?: string | null;
  /** LocalStorage key for persisting chat threads (set null/empty to disable). */
  threadsStorageKey?: string | null;
  /** Prefix for storage keys when multiple widgets share a product. */
  storageNamespace?: string;
  /** Injectable storage adapter. Defaults to window.localStorage. */
  storage?: ChatStorage;
  /** Panel opens as a floating widget or a full-screen surface. */
  layout?: ChatLayout;
  /** Follow the host's theme, or force light/dark. */
  theme?: ChatTheme;
  /** Stream replies when the backend supports SSE. */
  stream?: boolean;
  /**
   * Configured models. `false` disables the picker and auto-discovery.
   * Omit to auto-discover from `modelsUrl` / the chat endpoint.
   */
  models?: ChatModel[] | false;
  /** Override the model list endpoint. Defaults to `${apiUrl}/models`. */
  modelsUrl?: string;
  defaultModel?: string;
  /** Cards shown on the empty conversation screen. */
  suggestedPrompts?: ChatSuggestion[];
  /** Voice input configuration. Enabled automatically when supported. */
  voice?: boolean | { enabled?: boolean; language?: string };
  /** Attachment configuration. `false` disables attachments. */
  attachments?: false | Partial<ChatAttachmentConfig>;
  onFeedback?: (message: ChatMessage, value: ChatFeedback | null, thread: ChatThread) => void;
  onTitleChange?: (thread: ChatThread, messages: ChatMessage[]) => void;
  labels?: Partial<ChatLabels>;
  /** Replace the default markdown renderer for assistant messages. */
  renderMarkdown?: (content: string) => ReactNode;
};

export type ResolvedChatConfig = {
  apiUrl: string | null;
  title: string;
  subtitle: string;
  placeholder: string;
  greeting: string;
  context?: Record<string, unknown>;
  fetcher?: ChatTransport;
  defaultOpen: boolean;
  storageKey: string | null;
  threadsStorageKey: string | null;
  storageNamespace: string;
  storage?: ChatStorage;
  layout: ChatLayout;
  theme: ChatTheme;
  stream: boolean;
  models: ChatModel[] | false | undefined;
  modelsUrl: string | null;
  defaultModel?: string;
  suggestedPrompts: ChatSuggestion[];
  voice: ChatVoiceConfig;
  attachments: ChatAttachmentConfig | false;
  onFeedback?: (message: ChatMessage, value: ChatFeedback | null, thread: ChatThread) => void;
  onTitleChange?: (thread: ChatThread, messages: ChatMessage[]) => void;
  labels: ChatLabels;
  renderMarkdown?: (content: string) => ReactNode;
};

export type ChatWidgetProps = {
  config?: ChatWidgetConfig;
  className?: string;
};

export function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `m_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function isChatMessageInFlight(message: ChatMessage | undefined | null): boolean {
  return message?.status === "streaming";
}
