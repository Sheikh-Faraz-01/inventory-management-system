/**
 * Chatbot module (portable).
 *
 * Self-contained React chat widget + small API client.
 * To reuse in another project:
 *   - copy the `frontend/src/chatbot/` folder
 *   - render <ChatWidget /> and pass `config.apiUrl` (or a custom `fetcher`)
 *   - adjust styles via `className` / your own CSS tokens
 */

export type ChatRole = "user" | "assistant";

export type ChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: number;
};

export type ChatRequest = {
  message: string;
  history: Array<Pick<ChatMessage, "role" | "content">>;
  context?: Record<string, unknown>;
};

export type ChatResponse = {
  reply: string;
};

export type ChatTransport = (request: ChatRequest) => Promise<ChatResponse>;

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
};

const DEFAULTS: Omit<ResolvedChatConfig, "apiUrl"> = {
  title: "Assistant",
  subtitle: "Ask a question",
  placeholder: "Type a message...",
  greeting: "Hi! How can I help you today?",
  defaultOpen: false,
  storageKey: "chatbot.widget.rect",
  threadsStorageKey: "chatbot.threads",
};

export function resolveChatConfig(config?: ChatWidgetConfig): ResolvedChatConfig {
  const envBase = (import.meta as any).env?.VITE_TENANT_API_URL as string | undefined;
  const apiUrl =
    config?.apiUrl ?? (envBase ? `${envBase.replace(/\/$/, "")}/chat` : null);

  return {
    ...DEFAULTS,
    ...config,
    apiUrl,
    storageKey:
      config?.storageKey === undefined ? DEFAULTS.storageKey : config.storageKey ?? null,
    threadsStorageKey:
      config?.threadsStorageKey === undefined
        ? DEFAULTS.threadsStorageKey
        : config.threadsStorageKey ?? null,
  };
}

export function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `m_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
