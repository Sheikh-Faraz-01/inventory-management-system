import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { sendChatMessage } from "./client";
import {
  createId,
  resolveChatConfig,
  type ChatMessage,
  type ChatWidgetConfig,
} from "./types";

type Size = { width: number; height: number };
type Rect = Size & { x: number; y: number };
type ResizeDir = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

type ChatThread = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
};

const MIN_SIZE: Size = { width: 320, height: 380 };
const MAX_SIZE: Size = { width: 860, height: 900 };
const DEFAULT_SIZE: Size = { width: 390, height: 540 };
const LAUNCHER_MARGIN = 20;
const VIEWPORT_PADDING = 12;
const ANIM_MS = 220;

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

function maxSize(): Size {
  if (typeof window === "undefined") return MAX_SIZE;
  return {
    width: Math.max(MIN_SIZE.width, Math.min(MAX_SIZE.width, window.innerWidth - VIEWPORT_PADDING * 2)),
    height: Math.max(MIN_SIZE.height, Math.min(MAX_SIZE.height, window.innerHeight - 96)),
  };
}

function defaultRect(): Rect {
  const mx = maxSize();
  const width = clamp(DEFAULT_SIZE.width, MIN_SIZE.width, mx.width);
  const height = clamp(DEFAULT_SIZE.height, MIN_SIZE.height, mx.height);
  if (typeof window === "undefined") return { width, height, x: 0, y: 0 };
  return {
    width,
    height,
    x: Math.max(VIEWPORT_PADDING, window.innerWidth - width - LAUNCHER_MARGIN),
    y: Math.max(VIEWPORT_PADDING, window.innerHeight - height - 96),
  };
}

function clampRect(rect: Rect): Rect {
  const mx = maxSize();
  const width = clamp(rect.width, MIN_SIZE.width, mx.width);
  const height = clamp(rect.height, MIN_SIZE.height, mx.height);
  const maxX = Math.max(VIEWPORT_PADDING, (typeof window === "undefined" ? 1200 : window.innerWidth) - width - VIEWPORT_PADDING);
  const maxY = Math.max(VIEWPORT_PADDING, (typeof window === "undefined" ? 800 : window.innerHeight) - height - VIEWPORT_PADDING);
  return {
    width,
    height,
    x: clamp(rect.x, VIEWPORT_PADDING, maxX),
    y: clamp(rect.y, VIEWPORT_PADDING, maxY),
  };
}

function loadRect(key: string | null): Rect {
  if (!key || typeof window === "undefined") return defaultRect();
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return defaultRect();
    const p = JSON.parse(raw) as Partial<Rect>;
    if ([p.width, p.height, p.x, p.y].some((v) => typeof v !== "number")) return defaultRect();
    return clampRect({ width: p.width!, height: p.height!, x: p.x!, y: p.y! });
  } catch {
    return defaultRect();
  }
}

function saveRect(key: string | null, rect: Rect) {
  if (!key || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(rect));
  } catch { /* ignore */ }
}

function formatTime(ts: number) {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function formatDay(ts: number) {
  try {
    return new Date(ts).toLocaleDateString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function makeGreeting(greeting: string): ChatMessage {
  return { id: createId(), role: "assistant", content: greeting, createdAt: Date.now() };
}

function makeThread(greeting: string): ChatThread {
  const now = Date.now();
  return {
    id: createId(),
    title: "New chat",
    createdAt: now,
    updatedAt: now,
    messages: [makeGreeting(greeting)],
  };
}

function threadTitle(messages: ChatMessage[], fallback = "New chat") {
  const firstUser = messages.find((m) => m.role === "user");
  if (!firstUser) return fallback;
  const t = firstUser.content.trim().replace(/\s+/g, " ");
  return t.length > 34 ? `${t.slice(0, 34)}...` : t;
}

function loadThreads(key: string | null, greeting: string): { threads: ChatThread[]; activeId: string } {
  const fresh = makeThread(greeting);
  if (!key || typeof window === "undefined") return { threads: [fresh], activeId: fresh.id };
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return { threads: [fresh], activeId: fresh.id };
    const parsed = JSON.parse(raw) as { threads?: ChatThread[]; activeId?: string };
    const threads = Array.isArray(parsed.threads)
      ? parsed.threads.filter((t) => t && typeof t.id === "string" && Array.isArray(t.messages))
      : [];
    if (!threads.length) return { threads: [fresh], activeId: fresh.id };
    const activeId = threads.some((t) => t.id === parsed.activeId) ? (parsed.activeId as string) : threads[0].id;
    return { threads, activeId };
  } catch {
    return { threads: [fresh], activeId: fresh.id };
  }
}

function saveThreads(key: string | null, threads: ChatThread[], activeId: string) {
  if (!key || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify({ threads, activeId }));
  } catch { /* ignore */ }
}

// (reserved for future keyboard shortcuts)

export type ChatWidgetProps = {
  config?: ChatWidgetConfig;
  /** Extra class name for the floating root (launcher + panel). */
  className?: string;
};

/**
 * Self-contained chat widget.
 * - Floating launcher button
 * - Smooth open/close animation
 * - Resizable from any edge/corner + draggable by header
 * - Local previous-chat history (threads)
 * - Typing indicator and basic interaction cues
 */
export function ChatWidget({ config, className = "" }: ChatWidgetProps) {
  const cfg = useMemo(() => resolveChatConfig(config), [config]);

  const [open, setOpen] = useState(cfg.defaultOpen);
  const [renderPanel, setRenderPanel] = useState(cfg.defaultOpen);
  const [visible, setVisible] = useState(cfg.defaultOpen);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [unread, setUnread] = useState(0);
  const [rect, setRect] = useState<Rect>(() => loadRect(cfg.storageKey));
  const [threadsState, setThreadsState] = useState(() => loadThreads(cfg.threadsStorageKey, cfg.greeting));

  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const rectRef = useRef(rect);
  const openRef = useRef(open);
  const messagesRef = useRef<ChatMessage[]>([]);
  const animTimer = useRef<number | null>(null);
  const noticeTimer = useRef<number | null>(null);

  useEffect(() => { rectRef.current = rect; }, [rect]);
  useEffect(() => { openRef.current = open; }, [open]);

  const activeThread = useMemo(
    () => threadsState.threads.find((t) => t.id === threadsState.activeId) ?? threadsState.threads[0],
    [threadsState],
  );
  const messages = activeThread?.messages ?? [];
  useEffect(() => { messagesRef.current = messages; }, [messages]);

  const setActiveMessages = useCallback((updater: (prev: ChatMessage[]) => ChatMessage[]) => {
    setThreadsState((prev) => {
      const id = prev.activeId;
      return {
        ...prev,
        threads: prev.threads.map((t) => {
          if (t.id !== id) return t;
          const nextMessages = updater(t.messages);
          return { ...t, messages: nextMessages, updatedAt: Date.now(), title: threadTitle(nextMessages, t.title) };
        }),
      };
    });
  }, []);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 1600);
  }, []);

  const openPanel = useCallback(() => {
    if (animTimer.current) window.clearTimeout(animTimer.current);
    setRenderPanel(true);
    setOpen(true);
    setUnread(0);
    requestAnimationFrame(() => requestAnimationFrame(() => setVisible(true)));
  }, []);

  const closePanel = useCallback(() => {
    if (animTimer.current) window.clearTimeout(animTimer.current);
    setOpen(false);
    setVisible(false);
    animTimer.current = window.setTimeout(() => setRenderPanel(false), ANIM_MS);
  }, []);

  const togglePanel = useCallback(() => {
    if (openRef.current) closePanel();
    else openPanel();
  }, [closePanel, openPanel]);

  // Auto-scroll to newest message.
  const messageCount = messages.length;
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messageCount, open, isSending, threadsState.activeId]);

  // Focus input when opened / thread switched while open.
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => window.clearTimeout(t);
  }, [open, threadsState.activeId]);

  // Persist rect + threads.
  useEffect(() => { saveRect(cfg.storageKey, rect); }, [cfg.storageKey, rect]);
  useEffect(() => { saveThreads(cfg.threadsStorageKey, threadsState.threads, threadsState.activeId); }, [cfg.threadsStorageKey, threadsState]);

  // Keep rect in viewport on resize.
  useEffect(() => {
    const onResize = () => setRect((r) => clampRect(r));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Escape closes panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && openRef.current) closePanel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closePanel]);

  const handleSend = useCallback(async () => {
    const text = input.trim();
    if (!text || isSending) return;

    setError(null);
    setInput("");
    const userMessage: ChatMessage = { id: createId(), role: "user", content: text, createdAt: Date.now() };
    const historySource = [...messagesRef.current, userMessage];
    setActiveMessages(() => historySource);
    setIsSending(true);

    try {
      const history = historySource.map((m) => ({ role: m.role, content: m.content }));
      const result = await sendChatMessage(
        { message: text, history, context: cfg.context },
        { apiUrl: cfg.apiUrl, fetcher: cfg.fetcher },
      );
      const assistantMessage: ChatMessage = { id: createId(), role: "assistant", content: result.reply, createdAt: Date.now() };
      setActiveMessages((prev) => [...prev, assistantMessage]);
      if (!openRef.current) setUnread((n) => n + 1);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong.";
      setError(msg);
      setActiveMessages((prev) => [
        ...prev,
        { id: createId(), role: "assistant", content: "Sorry, I couldn't respond right now. Please try again.", createdAt: Date.now() },
      ]);
      if (!openRef.current) setUnread((n) => n + 1);
    } finally {
      setIsSending(false);
    }
  }, [input, isSending, cfg.apiUrl, cfg.fetcher, cfg.context, setActiveMessages]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  // Pointer-based resize from any edge/corner.
  const startResize = (dir: ResizeDir) => (e: ReactPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const start = { ...rectRef.current };
    const prevUserSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = "none";
    document.body.style.cursor = getComputedStyle(e.currentTarget as Element).cursor;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      let { x, y, width, height } = start;
      if (dir.includes("e")) width = start.width + dx;
      if (dir.includes("s")) height = start.height + dy;
      if (dir.includes("w")) { width = start.width - dx; x = start.x + dx; }
      if (dir.includes("n")) { height = start.height - dy; y = start.y + dy; }

      const mx = maxSize();
      const minW = MIN_SIZE.width;
      const minH = MIN_SIZE.height;
      if (width < minW) { if (dir.includes("w")) x = start.x + (start.width - minW); width = minW; }
      if (height < minH) { if (dir.includes("n")) y = start.y + (start.height - minH); height = minH; }
      if (width > mx.width) { if (dir.includes("w")) x = start.x + (start.width - mx.width); width = mx.width; }
      if (height > mx.height) { if (dir.includes("n")) y = start.y + (start.height - mx.height); height = mx.height; }

      setRect(clampRect({ x, y, width, height }));
    };

    const onUp = () => {
      document.body.style.userSelect = prevUserSelect;
      document.body.style.cursor = prevCursor;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Drag the panel by its header.
  const startDrag = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const start = { ...rectRef.current };
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";

    const onMove = (ev: PointerEvent) => {
      setRect((r) => clampRect({ ...r, x: start.x + (ev.clientX - startX), y: start.y + (ev.clientY - startY) }));
    };
    const onUp = () => {
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startNewChat = () => {
    const fresh = makeThread(cfg.greeting);
    setThreadsState((prev) => ({ threads: [fresh, ...prev.threads].slice(0, 20), activeId: fresh.id }));
    setShowHistory(false);
    setError(null);
    setNotice(null);
    showNotice("Started a new chat");
  };

  const openThread = (id: string) => {
    setThreadsState((prev) => ({ ...prev, activeId: id }));
    setShowHistory(false);
    setError(null);
  };

  const deleteThread = (id: string) => {
    setThreadsState((prev) => {
      let threads = prev.threads.filter((t) => t.id !== id);
      if (!threads.length) threads = [makeThread(cfg.greeting)];
      const activeId = prev.activeId === id ? threads[0].id : prev.activeId;
      return { threads, activeId };
    });
  };

  const panelStyle: CSSProperties = {
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    left: `${rect.x}px`,
    top: `${rect.y}px`,
  };

  const launcherStyle: CSSProperties = { right: `${LAUNCHER_MARGIN}px`, bottom: `${LAUNCHER_MARGIN}px` };

  const handleEdgeClass: Record<ResizeDir, string> = {
    n: "left-3 right-3 top-0 h-2 cursor-ns-resize",
    s: "left-3 right-3 bottom-0 h-2 cursor-ns-resize",
    e: "top-3 bottom-3 right-0 w-2 cursor-ew-resize",
    w: "top-3 bottom-3 left-0 w-2 cursor-ew-resize",
    ne: "right-0 top-0 h-4 w-4 cursor-nesw-resize",
    nw: "left-0 top-0 h-4 w-4 cursor-nwse-resize",
    se: "bottom-0 right-0 h-4 w-4 cursor-nwse-resize",
    sw: "bottom-0 left-0 h-4 w-4 cursor-nesw-resize",
  };

  const canSend = !!input.trim() && !isSending;
  return (
    <div className={`cb-root fixed inset-0 z-[60] pointer-events-none ${className}`}>
      {renderPanel && (
        <section
          role="dialog"
          aria-label={cfg.title}
          aria-hidden={!open}
          style={panelStyle}
          className={`cb-panel pointer-events-auto fixed flex flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white text-neutral-900 shadow-2xl shadow-black/15 transition-[opacity,transform] duration-200 ease-out dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 ${
            visible ? "opacity-100 translate-y-0 scale-100" : "opacity-0 translate-y-3 scale-[0.98]"
          }`}
        >
          {/* Resize handles (all edges + corners) */}
          {(Object.keys(handleEdgeClass) as ResizeDir[]).map((dir) => (
            <div
              key={dir}
              onPointerDown={startResize(dir)}
              className={`absolute z-20 ${handleEdgeClass[dir]}`}
              aria-hidden="true"
              title="Drag to resize"
            />
          ))}

          {/* Header (also drag handle) */}
          <header
            onPointerDown={startDrag}
            className="cb-header flex cursor-move items-start justify-between gap-3 border-b border-neutral-200 bg-neutral-50 px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-white dark:bg-white dark:text-neutral-950">
                  <svg viewBox="0 0 24 24" className="size-4" fill="none" aria-hidden="true">
                    <path d="M12 3a7 7 0 0 0-4 12.74V18l2.5-1.5c.49.08.99.12 1.5.12a7 7 0 1 0 0-13.62Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                  </svg>
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold leading-tight text-neutral-950 dark:text-neutral-100">{cfg.title}</p>
                  <p className="flex items-center gap-1.5 truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                    <span className={`inline-block size-1.5 rounded-full ${isSending ? "bg-amber-500 animate-pulse" : "bg-emerald-500"}`} aria-hidden="true" />
                    <span className="truncate">{isSending ? "Typing..." : cfg.subtitle}</span>
                  </p>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="New chat"
                title="New chat"
                onClick={startNewChat}
                className="inline-flex size-8 items-center justify-center rounded-md text-neutral-500 transition hover:bg-neutral-200/70 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
              >
                <svg viewBox="0 0 20 20" className="size-4" fill="none" aria-hidden="true">
                  <path d="M10 4v12M4 10h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
              <button
                type="button"
                aria-label="Chat history"
                aria-pressed={showHistory}
                title="Previous chats"
                onClick={() => setShowHistory((v) => !v)}
                className={`inline-flex size-8 items-center justify-center rounded-md transition hover:bg-neutral-200/70 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 ${showHistory ? "bg-neutral-200/80 text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100" : "text-neutral-500 dark:text-neutral-400"}`}
              >
                <svg viewBox="0 0 20 20" className="size-4" fill="none" aria-hidden="true">
                  <path d="M4 5.5h12M4 10h12M4 14.5h7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
              <button
                type="button"
                aria-label="Close chat"
                title="Close"
                onClick={closePanel}
                className="inline-flex size-8 items-center justify-center rounded-md text-neutral-500 transition hover:bg-neutral-200/70 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
              >
                <svg viewBox="0 0 20 20" className="size-4" fill="none" aria-hidden="true">
                  <path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          </header>

          {notice && (
            <div className="border-b border-neutral-200 bg-neutral-100 px-4 py-1.5 text-[11px] text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
              {notice}
            </div>
          )}

          <div className="relative flex min-h-0 flex-1">
            {/* History panel */}
            <aside
              className={`absolute inset-y-0 left-0 z-10 flex w-64 max-w-[85%] flex-col border-r border-neutral-200 bg-neutral-50 transition-transform duration-200 ease-out dark:border-neutral-800 dark:bg-neutral-900 ${
                showHistory ? "translate-x-0" : "-translate-x-full"
              }`}
              aria-label="Previous chats"
              aria-hidden={!showHistory}
            >
              <div className="flex items-center justify-between border-b border-neutral-200 px-3 py-2 dark:border-neutral-800">
                <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">Previous chats</p>
                <span className="text-[10px] text-neutral-400 dark:text-neutral-500">Local</span>
              </div>
              <div className="flex-1 overflow-y-auto p-2">
                {threadsState.threads.map((t) => {
                  const active = t.id === threadsState.activeId;
                  return (
                    <div
                      key={t.id}
                      className={`group mb-1 flex items-start gap-1 rounded-lg px-2 py-2 transition ${
                        active ? "bg-neutral-200/80 dark:bg-neutral-800" : "hover:bg-neutral-200/50 dark:hover:bg-neutral-800/70"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => openThread(t.id)}
                        className="min-w-0 flex-1 text-left"
                        title={t.title}
                      >
                        <p className={`truncate text-xs font-medium ${active ? "text-neutral-900 dark:text-neutral-100" : "text-neutral-700 dark:text-neutral-300"}`}>
                          {t.title}
                        </p>
                        <p className="mt-0.5 truncate text-[10px] text-neutral-500 dark:text-neutral-400">{formatDay(t.updatedAt)}</p>
                      </button>
                      <button
                        type="button"
                        aria-label="Delete chat"
                        title="Delete chat"
                        onClick={() => deleteThread(t.id)}
                        className="inline-flex size-6 shrink-0 items-center justify-center rounded text-neutral-400 opacity-70 transition hover:bg-neutral-300/60 hover:text-neutral-800 group-hover:opacity-100 dark:hover:bg-neutral-700 dark:hover:text-neutral-100"
                      >
                        <svg viewBox="0 0 20 20" className="size-3.5" fill="none" aria-hidden="true">
                          <path d="m6 6 8 8M14 6l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                        </svg>
                      </button>
                    </div>
                  );
                })}
              </div>
              <div className="border-t border-neutral-200 p-2 dark:border-neutral-800">
                <button
                  type="button"
                  onClick={startNewChat}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-700 transition hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  <span aria-hidden="true">+</span> New chat
                </button>
              </div>
            </aside>

            {/* Messages */}
            <div ref={listRef} className="cb-messages flex-1 space-y-3 overflow-y-auto bg-white px-4 py-4 dark:bg-neutral-950" aria-live="polite">
              {messages.map((m) => {
                const isUser = m.role === "user";
                return (
                  <div key={m.id} className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-sm ${
                        isUser
                          ? "rounded-br-md bg-neutral-900 text-white dark:bg-white dark:text-neutral-950"
                          : "rounded-bl-md bg-neutral-100 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100"
                      }`}
                    >
                      <p className="whitespace-pre-wrap break-words">{m.content}</p>
                      <p className={`mt-1 text-[10px] ${isUser ? "text-white/70 dark:text-neutral-600" : "text-neutral-500 dark:text-neutral-400"}`}>
                        {formatTime(m.createdAt)}
                      </p>
                    </div>
                  </div>
                );
              })}
              {isSending && (
                <div className="flex justify-start" aria-label="Assistant is typing">
                  <div className="rounded-2xl rounded-bl-md bg-neutral-100 px-3.5 py-3 text-sm text-neutral-500 shadow-sm dark:bg-neutral-800 dark:text-neutral-400">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-block size-1.5 animate-bounce rounded-full bg-current [animation-delay:0ms]" />
                      <span className="inline-block size-1.5 animate-bounce rounded-full bg-current [animation-delay:150ms]" />
                      <span className="inline-block size-1.5 animate-bounce rounded-full bg-current [animation-delay:300ms]" />
                      <span className="ml-1 text-[11px]">Assistant is typing</span>
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {error && (
            <div className="border-t border-red-100 bg-red-50 px-4 py-2 text-xs text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Composer */}
          <div className="cb-composer border-t border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex items-end gap-2 rounded-xl border border-neutral-200 bg-white px-2 py-2 transition focus-within:border-neutral-400 focus-within:ring-2 focus-within:ring-neutral-300 dark:border-neutral-700 dark:bg-neutral-950 dark:focus-within:border-neutral-500 dark:focus-within:ring-neutral-700">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => { setInput(e.target.value); setError(null); }}
                onKeyDown={onKeyDown}
                placeholder={cfg.placeholder}
                rows={1}
                aria-label="Message"
                className="max-h-32 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-neutral-900 placeholder:text-neutral-400 outline-none dark:text-neutral-100 dark:placeholder:text-neutral-500"
              />
              <button
                type="button"
                onClick={() => void handleSend()}
                disabled={!canSend}
                aria-label="Send message"
                title="Send (Enter)"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-neutral-900 text-white transition hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
              >
                <svg viewBox="0 0 20 20" className="size-4" fill="none" aria-hidden="true">
                  <path d="M3 10h11m0 0L9 5m5 5-5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 px-1">
              <p className="text-[10px] text-neutral-400 dark:text-neutral-500">Enter to send, Shift+Enter for a new line.</p>
              <p className="hidden text-[10px] text-neutral-400 dark:text-neutral-500 sm:block">Drag edges to resize</p>
            </div>
          </div>
        </section>
      )}

      {/* Launcher */}
      <button
        type="button"
        aria-label={open ? "Close chat" : "Open chat"}
        aria-expanded={open}
        onClick={togglePanel}
        style={launcherStyle}
        className="cb-launcher pointer-events-auto fixed inline-flex size-14 items-center justify-center rounded-full bg-neutral-900 text-white shadow-lg shadow-black/20 transition-all duration-200 hover:scale-105 hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-500 focus-visible:ring-offset-2 active:scale-95 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200 dark:focus-visible:ring-offset-neutral-950"
      >
        <span className={`absolute transition-all duration-200 ${open ? "scale-90 opacity-0 rotate-90" : "scale-100 opacity-100 rotate-0"}`} aria-hidden="true">
          <svg viewBox="0 0 24 24" className="size-6" fill="none">
            <path d="M12 4a7 7 0 0 0-4 12.74V20l2.8-1.68c.39.06.79.1 1.2.1a7 7 0 1 0 0-14.42Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
            <path d="M9 10h6M9 13h3.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
        </span>
        <span className={`absolute transition-all duration-200 ${open ? "scale-100 opacity-100 rotate-0" : "scale-90 opacity-0 -rotate-90"}`} aria-hidden="true">
          <svg viewBox="0 0 24 24" className="size-6" fill="none">
            <path d="m7 7 10 10M17 7 7 17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </span>
        {!open && unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 inline-flex min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white shadow-sm">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
    </div>
  );
}

export default ChatWidget;
