import type {
  ChatAttachmentMeta,
  ChatMessage,
  ChatStorage,
  ChatThread,
} from "./types";
import { makeGreeting, makeThread, sortThreads, threadTitle } from "./threads";

const STORAGE_VERSION = 2;
const DEFAULT_MAX_THREADS = 50;
const DEFAULT_MAX_MESSAGES = 200;

export const memoryStorage: ChatStorage = (() => {
  const values = new Map<string, string>();
  return {
    getItem(key) {
      return values.has(key) ? values.get(key) ?? null : null;
    },
    setItem(key, value) {
      values.set(key, value);
    },
    removeItem(key) {
      values.delete(key);
    },
  };
})();

export function resolveStorage(custom?: ChatStorage): ChatStorage {
  if (custom) return custom;
  if (typeof window === "undefined") return memoryStorage;
  try {
    const key = "__chatbot_storage_test__";
    window.localStorage.setItem(key, "1");
    window.localStorage.removeItem(key);
    return window.localStorage;
  } catch {
    return memoryStorage;
  }
}

export type StoredChatState = {
  threads: ChatThread[];
  activeId: string;
  drafts: Record<string, string>;
  model?: string;
};

export type SaveOptions = {
  maxThreads?: number;
  maxMessages?: number;
};

export type SaveResult = {
  ok: boolean;
  pruned: boolean;
};

function asNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function sanitizeAttachment(value: unknown): ChatAttachmentMeta | null {
  if (!value || typeof value !== "object") return null;
  const item = value as ChatAttachmentMeta;
  if (typeof item.id !== "string" || typeof item.name !== "string") return null;
  if (item.kind !== "image" && item.kind !== "text") return null;
  return {
    id: item.id,
    name: item.name,
    mimeType: typeof item.mimeType === "string" ? item.mimeType : "application/octet-stream",
    size: asNumber(item.size, 0),
    kind: item.kind,
    // Blob URLs are session-only and must never be restored from storage.
    previewUrl: undefined,
  };
}

function sanitizeMessage(value: unknown): ChatMessage | null {
  if (!value || typeof value !== "object") return null;
  const item = value as ChatMessage;
  if (typeof item.id !== "string") return null;
  if (item.role !== "user" && item.role !== "assistant") return null;
  if (typeof item.content !== "string") return null;
  const status =
    item.status === "error"
      ? "error"
      : item.status === "streaming"
        ? "complete"
        : "complete";
  const attachments = Array.isArray(item.attachments)
    ? item.attachments.map(sanitizeAttachment).filter((attachment): attachment is ChatAttachmentMeta => Boolean(attachment))
    : undefined;
  return {
    id: item.id,
    role: item.role,
    content: item.content,
    createdAt: asNumber(item.createdAt, Date.now()),
    status,
    error: typeof item.error === "string" ? item.error : undefined,
    attachments: attachments?.length ? attachments : undefined,
    attachmentText: typeof item.attachmentText === "string" ? item.attachmentText : undefined,
    feedback: item.feedback === "up" || item.feedback === "down" ? item.feedback : null,
    model: typeof item.model === "string" ? item.model : undefined,
    edited: item.edited === true,
  };
}

function ensureGreeting(messages: ChatMessage[], greeting: string): ChatMessage[] {
  if (messages.length) return messages;
  return [makeGreeting(greeting)];
}

function sanitizeThread(value: unknown, greeting: string): ChatThread | null {
  if (!value || typeof value !== "object") return null;
  const item = value as ChatThread;
  if (typeof item.id !== "string") return null;
  const messages = Array.isArray(item.messages)
    ? item.messages
        .map((message) => sanitizeMessage(message))
        .filter((message): message is ChatMessage => Boolean(message))
    : [];
  const createdAt = asNumber(item.createdAt, Date.now());
  const updatedAt = asNumber(item.updatedAt, createdAt);
  return {
    id: item.id,
    title:
      typeof item.title === "string" && item.title.trim()
        ? item.title.trim().slice(0, 200)
        : threadTitle(messages, "New chat"),
    createdAt,
    updatedAt,
    messages: ensureGreeting(messages, greeting),
    pinned: item.pinned === true,
    titleEdited: item.titleEdited === true,
  };
}

function trimState(
  state: StoredChatState,
  maxThreads: number,
  maxMessages: number,
): { state: StoredChatState; pruned: boolean } {
  let pruned = false;
  let threads = sortThreads(state.threads);

  if (threads.length > maxThreads) {
    const pinned = threads.filter((thread) => thread.pinned);
    const rest = threads.filter((thread) => !thread.pinned);
    threads = [...pinned, ...rest.slice(0, Math.max(0, maxThreads - pinned.length))];
    pruned = true;
  }

  threads = threads.map((thread) => {
    if (thread.messages.length <= maxMessages) return thread;
    pruned = true;
    const first = thread.messages[0];
    const keepGreeting = first && first.role === "assistant" ? [first] : [];
    return {
      ...thread,
      messages: [
        ...keepGreeting,
        ...thread.messages.slice(-(maxMessages - keepGreeting.length)),
      ],
    };
  });

  const activeId = threads.some((thread) => thread.id === state.activeId)
    ? state.activeId
    : threads[0]?.id ?? "";

  const validIds = new Set(threads.map((thread) => thread.id));
  const drafts: Record<string, string> = {};
  for (const [id, draft] of Object.entries(state.drafts)) {
    if (validIds.has(id) && typeof draft === "string") drafts[id] = draft;
  }

  return { state: { ...state, threads, activeId, drafts }, pruned };
}

export function loadThreads(
  storage: ChatStorage,
  key: string | null,
  greeting: string,
  options: SaveOptions = {},
): StoredChatState {
  const fresh = makeThread(greeting);
  const empty: StoredChatState = {
    threads: [fresh],
    activeId: fresh.id,
    drafts: {},
  };
  if (!key) return empty;

  try {
    const raw = storage.getItem(key);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<StoredChatState> & {
      version?: number;
      threads?: unknown;
    };
    if (!Array.isArray(parsed.threads)) return empty;

    const threads = parsed.threads
      .map((thread) => sanitizeThread(thread, greeting))
      .filter((thread): thread is ChatThread => Boolean(thread));
    if (!threads.length) return empty;

    const activeId = threads.some((thread) => thread.id === parsed.activeId)
      ? (parsed.activeId as string)
      : threads[0].id;

    const drafts: Record<string, string> = {};
    if (parsed.drafts && typeof parsed.drafts === "object") {
      for (const [id, draft] of Object.entries(parsed.drafts)) {
        if (typeof draft === "string" && draft) drafts[id] = draft;
      }
    }

    const state: StoredChatState = {
      threads: sortThreads(threads),
      activeId,
      drafts,
      model: typeof parsed.model === "string" ? parsed.model : undefined,
    };

    // Apply limits on load as well so an old oversized payload cannot freeze
    // the widget on startup.
    return trimState(
      state,
      options.maxThreads ?? DEFAULT_MAX_THREADS,
      options.maxMessages ?? DEFAULT_MAX_MESSAGES,
    ).state;
  } catch {
    return empty;
  }
}

export function saveThreads(
  storage: ChatStorage,
  key: string | null,
  state: StoredChatState,
  options: SaveOptions = {},
): SaveResult {
  if (!key) return { ok: true, pruned: false };
  const maxThreads = options.maxThreads ?? DEFAULT_MAX_THREADS;
  const maxMessages = options.maxMessages ?? DEFAULT_MAX_MESSAGES;

  const first = trimState(state, maxThreads, maxMessages);
  const payload = {
    version: STORAGE_VERSION,
    threads: first.state.threads,
    activeId: first.state.activeId,
    drafts: first.state.drafts,
    model: first.state.model,
  };

  try {
    storage.setItem(key, JSON.stringify(payload));
    return { ok: true, pruned: first.pruned };
  } catch {
    // localStorage quota is commonly around 5 MB. Drop older unpinned
    // conversations and shorten message history, then retry once.
    const reduced = trimState(
      state,
      Math.max(5, Math.floor(maxThreads / 2)),
      Math.min(80, maxMessages),
    );
    try {
      storage.setItem(
        key,
        JSON.stringify({
          version: STORAGE_VERSION,
          threads: reduced.state.threads,
          activeId: reduced.state.activeId,
          drafts: reduced.state.drafts,
          model: reduced.state.model,
        }),
      );
      return { ok: true, pruned: true };
    } catch {
      return { ok: false, pruned: true };
    }
  }
}
