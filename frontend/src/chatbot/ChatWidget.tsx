import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { resolveChatConfig } from "./config";
import { useAutoScroll } from "./hooks/useAutoScroll";
import { useSpeech } from "./hooks/useSpeech";
import { useResolvedTheme, useViewportWidth } from "./hooks/useTheme";
import { resolveStorage } from "./storage";
import { useChat } from "./useChat";
import type { ChatAttachmentInput, ChatStorage, ChatWidgetProps } from "./types";
import { copyText, revokeAttachmentPreview } from "./utils";
import { Composer } from "./ui/Composer";
import { ConfirmDialog } from "./ui/ConfirmDialog";
import { Header } from "./ui/Header";
import { Icon } from "./ui/Icons";
import { MessageList } from "./ui/MessageList";
import { Sidebar } from "./ui/Sidebar";
import "./chatbot-theme.css";

type Size = { width: number; height: number };
type Rect = Size & { x: number; y: number };
type ResizeDir = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

const MIN_SIZE: Size = { width: 340, height: 460 };
const MAX_SIZE: Size = { width: 1120, height: 1000 };
const DEFAULT_SIZE: Size = { width: 460, height: 720 };
const LAUNCHER_MARGIN = 20;
const VIEWPORT_PADDING = 12;
const ANIM_MS = 200;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function maxSize(): Size {
  if (typeof window === "undefined") return MAX_SIZE;
  return {
    width: Math.max(
      MIN_SIZE.width,
      Math.min(MAX_SIZE.width, window.innerWidth - VIEWPORT_PADDING * 2),
    ),
    height: Math.max(
      MIN_SIZE.height,
      Math.min(MAX_SIZE.height, window.innerHeight - VIEWPORT_PADDING * 2),
    ),
  };
}

function defaultRect(): Rect {
  const max = maxSize();
  const width = clamp(DEFAULT_SIZE.width, MIN_SIZE.width, max.width);
  const height = clamp(DEFAULT_SIZE.height, MIN_SIZE.height, max.height);
  if (typeof window === "undefined") return { width, height, x: 0, y: 0 };
  return {
    width,
    height,
    x: Math.max(VIEWPORT_PADDING, window.innerWidth - width - LAUNCHER_MARGIN),
    y: Math.max(VIEWPORT_PADDING, window.innerHeight - height - LAUNCHER_MARGIN),
  };
}

function clampRect(rect: Rect): Rect {
  const max = maxSize();
  const width = clamp(rect.width, MIN_SIZE.width, max.width);
  const height = clamp(rect.height, MIN_SIZE.height, max.height);
  const viewportWidth = typeof window === "undefined" ? 1200 : window.innerWidth;
  const viewportHeight = typeof window === "undefined" ? 800 : window.innerHeight;
  const maxX = Math.max(VIEWPORT_PADDING, viewportWidth - width - VIEWPORT_PADDING);
  const maxY = Math.max(VIEWPORT_PADDING, viewportHeight - height - VIEWPORT_PADDING);
  return {
    width,
    height,
    x: clamp(rect.x, VIEWPORT_PADDING, maxX),
    y: clamp(rect.y, VIEWPORT_PADDING, maxY),
  };
}

function loadRect(storage: ChatStorage, key: string | null): Rect {
  if (!key) return defaultRect();
  try {
    const raw = storage.getItem(key);
    if (!raw) return defaultRect();
    const parsed = JSON.parse(raw) as Partial<Rect>;
    if (
      [parsed.width, parsed.height, parsed.x, parsed.y].some(
        (value) => typeof value !== "number",
      )
    ) {
      return defaultRect();
    }
    return clampRect({
      width: parsed.width as number,
      height: parsed.height as number,
      x: parsed.x as number,
      y: parsed.y as number,
    });
  } catch {
    return defaultRect();
  }
}

function saveRect(storage: ChatStorage, key: string | null, rect: Rect): void {
  if (!key) return;
  try {
    storage.setItem(key, JSON.stringify(rect));
  } catch {
    // A host may block localStorage; the widget still works without it.
  }
}

const RESIZE_HANDLES: Record<ResizeDir, string> = {
  n: "left-3 right-3 top-0 h-2 cursor-ns-resize",
  s: "left-3 right-3 bottom-0 h-2 cursor-ns-resize",
  e: "top-3 bottom-3 right-0 w-2 cursor-ew-resize",
  w: "top-3 bottom-3 left-0 w-2 cursor-ew-resize",
  ne: "right-0 top-0 h-4 w-4 cursor-nesw-resize",
  nw: "left-0 top-0 h-4 w-4 cursor-nwse-resize",
  se: "bottom-0 right-0 h-4 w-4 cursor-nwse-resize",
  sw: "bottom-0 left-0 h-4 w-4 cursor-nesw-resize",
};

export type { ChatWidgetProps };

export function ChatWidget({ config, className = "" }: ChatWidgetProps) {
  const cfg = useMemo(() => resolveChatConfig(config), [config]);
  const theme = useResolvedTheme(cfg.theme);
  const viewportWidth = useViewportWidth();
  const storage = useMemo(() => resolveStorage(cfg.storage), [cfg.storage]);

  const [open, setOpen] = useState(cfg.defaultOpen);
  const [renderPanel, setRenderPanel] = useState(cfg.defaultOpen);
  const [visible, setVisible] = useState(cfg.defaultOpen);
  const [rect, setRect] = useState<Rect>(() => loadRect(storage, cfg.storageKey));
  const [fullscreen, setFullscreen] = useState(
    () =>
      cfg.layout === "fullscreen" ||
      (typeof window !== "undefined" && window.innerWidth < 640),
  );
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachmentInput[]>([]);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const chat = useChat(cfg, { isOpen: open });
  const { ref: listRef, atBottom, onScroll, scrollToBottom } = useAutoScroll(
    [chat.messages, chat.isSending],
    chat.activeId,
  );

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const openRef = useRef(open);
  const rectRef = useRef(rect);
  const fullscreenRef = useRef(fullscreen);
  const animTimer = useRef<number | null>(null);
  const voiceBaseRef = useRef("");

  openRef.current = open;
  rectRef.current = rect;
  fullscreenRef.current = fullscreen;

  const isWide = fullscreen ? viewportWidth >= 900 : rect.width >= 760;

  useEffect(() => {
    setSidebarOpen(isWide);
  }, [isWide]);

  const openPanel = useCallback(() => {
    if (animTimer.current) window.clearTimeout(animTimer.current);
    setRenderPanel(true);
    setOpen(true);
    setVisible(false);
    requestAnimationFrame(() => requestAnimationFrame(() => setVisible(true)));
  }, []);

  const closePanel = useCallback(() => {
    if (animTimer.current) window.clearTimeout(animTimer.current);
    setOpen(false);
    setVisible(false);
    setConfirmDeleteAll(false);
    animTimer.current = window.setTimeout(() => setRenderPanel(false), ANIM_MS);
  }, []);

  const togglePanel = useCallback(() => {
    if (openRef.current) closePanel();
    else openPanel();
  }, [closePanel, openPanel]);

  useEffect(() => {
    if (!open) return;
    chat.resetUnread();
    setSidebarOpen(isWide);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 90);
    return () => window.clearTimeout(timer);
    // `chat` is intentionally omitted; only the open/active chat should focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat.activeId, isWide, open]);

  useEffect(() => {
    saveRect(storage, cfg.storageKey, rect);
  }, [cfg.storageKey, rect, storage]);

  useEffect(() => {
    const onResize = () => setRect((current) => clampRect(current));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (confirmDeleteAll) return;
      if (!isWide && sidebarOpen) {
        setSidebarOpen(false);
        return;
      }
      if (fullscreen) {
        setFullscreen(false);
        return;
      }
      closePanel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closePanel, confirmDeleteAll, fullscreen, isWide, open, sidebarOpen]);

  useEffect(() => {
    return () => {
      if (animTimer.current) window.clearTimeout(animTimer.current);
    };
  }, []);

  const addFiles = useCallback(
    (files: File[]) => {
      if (cfg.attachments === false || !files.length) return;
      const limits = cfg.attachments;
      const next = [...attachments];
      let tooMany = false;
      let tooLarge = false;
      let unsupported = false;

      for (const file of files) {
        if (next.length >= limits.maxFiles) {
          tooMany = true;
          continue;
        }
        if (file.size > limits.maxFileSize) {
          tooLarge = true;
          continue;
        }
        const attachment = chat.attachmentFromFile(file);
        if (!attachment) {
          unsupported = true;
          continue;
        }
        next.push(attachment);
      }

      if (next.length !== attachments.length) setAttachments(next);
      if (tooMany) chat.showNotice(cfg.labels.attachmentLimit);
      else if (tooLarge) chat.showNotice(cfg.labels.attachmentTooLarge);
      else if (unsupported) chat.showNotice(cfg.labels.attachmentUnsupported);
    },
    [
      attachments,
      cfg.attachments,
      cfg.labels.attachmentLimit,
      cfg.labels.attachmentTooLarge,
      cfg.labels.attachmentUnsupported,
      chat,
    ],
  );

  const removeAttachment = useCallback((id: string) => {
    setAttachments((current) => {
      const target = current.find((attachment) => attachment.id === id);
      if (target) revokeAttachmentPreview(target);
      return current.filter((attachment) => attachment.id !== id);
    });
  }, []);

  const handleSend = useCallback(() => {
    if (chat.isSending) return;
    const files = attachments;
    if (!chat.input.trim() && files.length === 0) return;
    setAttachments([]);
    void chat.send(chat.input, files).catch((error: unknown) => {
      chat.showNotice(
        error instanceof Error && error.message
          ? error.message
          : cfg.labels.errorRetry,
      );
    });
  }, [attachments, cfg.labels.errorRetry, chat]);

  const handleSuggestion = useCallback(
    (prompt: string) => {
      setAttachments([]);
      void chat.send(prompt, []).catch((error: unknown) => {
        chat.showNotice(
          error instanceof Error && error.message
            ? error.message
            : cfg.labels.errorRetry,
        );
      });
    },
    [cfg.labels.errorRetry, chat],
  );

  const handleCopy = useCallback(
    (text: string) => {
      void copyText(text).then((ok) => {
        chat.showNotice(
          ok ? cfg.labels.messageCopied : cfg.labels.copyFailed,
        );
      });
    },
    [cfg.labels.copyFailed, cfg.labels.messageCopied, chat],
  );

  const handleNewChat = useCallback(() => {
    chat.startNewChat();
    if (!isWide) setSidebarOpen(false);
  }, [chat, isWide]);

  const speech = useSpeech({
    enabled: cfg.voice.enabled,
    language: cfg.voice.language,
    onTranscript: (text) => {
      const base = voiceBaseRef.current;
      chat.setInput(text ? (base ? `${base} ${text}` : text) : base);
    },
    onError: (error) => {
      chat.showNotice(
        error === "unsupported"
          ? cfg.labels.voiceUnsupported
          : error === "not-allowed" || error === "service-not-allowed"
            ? cfg.labels.voicePermission
            : cfg.labels.errorRetry,
      );
    },
  });

  const toggleVoice = useCallback(() => {
    if (speech.listening) {
      speech.stop();
      return;
    }
    voiceBaseRef.current = chat.input.trim();
    speech.start();
  }, [chat.input, speech]);

  const startDrag = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (fullscreenRef.current) return;
    if (event.button !== 0) return;
    if (
      (event.target as HTMLElement).closest(
        "button, input, select, textarea, a, [data-no-drag]",
      )
    ) {
      return;
    }
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const start = { ...rectRef.current };
    const previousSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";

    const onMove = (moveEvent: PointerEvent) => {
      setRect((current) =>
        clampRect({
          ...current,
          x: start.x + (moveEvent.clientX - startX),
          y: start.y + (moveEvent.clientY - startY),
        }),
      );
    };
    const onUp = () => {
      document.body.style.userSelect = previousSelect;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, []);

  const startResize = useCallback(
    (direction: ResizeDir) => (event: ReactPointerEvent<HTMLElement>) => {
      if (fullscreenRef.current) return;
      event.preventDefault();
      event.stopPropagation();
      const startX = event.clientX;
      const startY = event.clientY;
      const start = { ...rectRef.current };
      const previousSelect = document.body.style.userSelect;
      const previousCursor = document.body.style.cursor;
      document.body.style.userSelect = "none";
      document.body.style.cursor = getComputedStyle(
        event.currentTarget,
      ).cursor;

      const onMove = (moveEvent: PointerEvent) => {
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        let { x, y, width, height } = start;
        if (direction.includes("e")) width = start.width + dx;
        if (direction.includes("s")) height = start.height + dy;
        if (direction.includes("w")) {
          width = start.width - dx;
          x = start.x + dx;
        }
        if (direction.includes("n")) {
          height = start.height - dy;
          y = start.y + dy;
        }
        const max = maxSize();
        if (width < MIN_SIZE.width) {
          if (direction.includes("w")) x = start.x + (start.width - MIN_SIZE.width);
          width = MIN_SIZE.width;
        }
        if (height < MIN_SIZE.height) {
          if (direction.includes("n")) y = start.y + (start.height - MIN_SIZE.height);
          height = MIN_SIZE.height;
        }
        if (width > max.width) {
          if (direction.includes("w")) x = start.x + (start.width - max.width);
          width = max.width;
        }
        if (height > max.height) {
          if (direction.includes("n")) y = start.y + (start.height - max.height);
          height = max.height;
        }
        setRect(clampRect({ x, y, width, height }));
      };
      const onUp = () => {
        document.body.style.userSelect = previousSelect;
        document.body.style.cursor = previousCursor;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [],
  );

  const onDragOver = (event: ReactDragEvent<HTMLElement>) => {
    if (cfg.attachments === false) return;
    const types = Array.from(event.dataTransfer?.types ?? []);
    if (!types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setDragActive(true);
  };

  const onDragLeave = (event: ReactDragEvent<HTMLElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setDragActive(false);
  };

  const onDrop = (event: ReactDragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragActive(false);
    if (cfg.attachments === false) return;
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length) addFiles(files);
  };

  const panelStyle: CSSProperties | undefined = fullscreen
    ? undefined
    : {
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        left: `${rect.x}px`,
        top: `${rect.y}px`,
      };

  const launcherStyle: CSSProperties = {
    right: `${LAUNCHER_MARGIN}px`,
    bottom: `${LAUNCHER_MARGIN}px`,
  };

  return (
    <div
      className={`cb-root pointer-events-none fixed inset-0 z-[60] ${className}`}
      data-cb-theme={theme}
    >
      {renderPanel ? (
        <section
          role="dialog"
          aria-label={cfg.title}
          aria-hidden={!open}
          tabIndex={-1}
          style={panelStyle}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          className={`cb-panel pointer-events-auto fixed z-10 flex flex-col overflow-hidden border border-[var(--cb-border)] bg-[var(--cb-bg)] text-[var(--cb-fg)] transition-[opacity,transform] duration-200 ease-out ${
            fullscreen
              ? "inset-0 rounded-none pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] sm:inset-3 sm:rounded-2xl"
              : "rounded-2xl [box-shadow:var(--cb-shadow)]"
          } ${visible ? "translate-y-0 scale-100 opacity-100" : "translate-y-3 scale-[0.98] opacity-0"}`}
        >
          {!fullscreen
            ? (Object.keys(RESIZE_HANDLES) as ResizeDir[]).map((direction) => (
                <div
                  key={direction}
                  onPointerDown={startResize(direction)}
                  className={`absolute z-20 ${RESIZE_HANDLES[direction]}`}
                  aria-hidden="true"
                  title={cfg.labels.resizeHint}
                />
              ))
            : null}

          <Header
            title={cfg.title}
            subtitle={cfg.subtitle}
            labels={cfg.labels}
            isSending={chat.isSending}
            sidebarOpen={sidebarOpen}
            onToggleSidebar={() => setSidebarOpen((value) => !value)}
            onNewChat={handleNewChat}
            canClear={chat.messages.length > 0}
            onClearChat={chat.clearActiveChat}
            fullscreen={fullscreen}
            onToggleFullscreen={() => setFullscreen((value) => !value)}
            onClose={closePanel}
            models={chat.models}
            model={chat.model}
            onModelChange={chat.setModel}
            onDragStart={fullscreen ? undefined : startDrag}
          />

          {chat.notice ? (
            <div
              role="status"
              className="flex items-center gap-2 border-b border-[var(--cb-border)] bg-[var(--cb-surface)] px-3 py-1.5 text-[11px] text-[var(--cb-muted-strong)]"
            >
              <span className="min-w-0 flex-1 truncate">{chat.notice}</span>
            </div>
          ) : null}

          <div className="relative flex min-h-0 flex-1 overflow-hidden">
            {sidebarOpen ? (
              isWide ? (
                <Sidebar
                  threads={chat.threads}
                  activeId={chat.activeId}
                  labels={cfg.labels}
                  search={search}
                  onSearchChange={setSearch}
                  onNewChat={handleNewChat}
                  onOpenThread={chat.openThread}
                  onRenameThread={chat.renameThread}
                  onPinThread={chat.pinThread}
                  onDuplicateThread={chat.duplicateThread}
                  onDeleteThread={chat.deleteThread}
                  onExport={chat.exportActiveChat}
                  onRequestDeleteAll={() => setConfirmDeleteAll(true)}
                  className="cb-fade-in w-[280px] shrink-0 border-r border-[var(--cb-border)]"
                />
              ) : (
                <>
                  <div
                    className="cb-fade-in absolute inset-0 z-20 bg-[var(--cb-scrim)]"
                    aria-hidden="true"
                    onClick={() => setSidebarOpen(false)}
                  />
                  <Sidebar
                    threads={chat.threads}
                    activeId={chat.activeId}
                    labels={cfg.labels}
                    search={search}
                    onSearchChange={setSearch}
                    onNewChat={handleNewChat}
                    onOpenThread={(id) => {
                      chat.openThread(id);
                      setSidebarOpen(false);
                    }}
                    onRenameThread={chat.renameThread}
                    onPinThread={chat.pinThread}
                    onDuplicateThread={chat.duplicateThread}
                    onDeleteThread={chat.deleteThread}
                    onExport={chat.exportActiveChat}
                    onRequestDeleteAll={() => setConfirmDeleteAll(true)}
                    className="cb-slide-in-left absolute inset-y-0 left-0 z-30 w-[85%] max-w-[300px] border-r border-[var(--cb-border)] shadow-2xl"
                  />
                </>
              )
            ) : null}

            <div className="relative flex min-w-0 flex-1 flex-col">
              <MessageList
                messages={chat.messages}
                isSending={chat.isSending}
                labels={cfg.labels}
                suggestions={cfg.suggestedPrompts}
                listRef={listRef}
                onScroll={onScroll}
                atBottom={atBottom}
                onScrollToBottom={() => scrollToBottom("smooth")}
                onSelectSuggestion={handleSuggestion}
                renderMarkdown={cfg.renderMarkdown}
                onCopy={handleCopy}
                onEdit={(id, text) => void chat.editMessage(id, text)}
                onRegenerate={() => void chat.regenerate()}
                onRetry={(id) => void chat.retry(id)}
                onDelete={chat.deleteMessage}
                onFeedback={chat.setFeedback}
              />

              <Composer
                value={chat.input}
                onChange={chat.setInput}
                onSend={handleSend}
                onStop={chat.stop}
                isSending={chat.isSending}
                placeholder={cfg.placeholder}
                labels={cfg.labels}
                attachments={attachments}
                onRemoveAttachment={removeAttachment}
                onFiles={addFiles}
                attachmentsEnabled={cfg.attachments !== false}
                attachmentsAccept={
                  cfg.attachments === false ? undefined : cfg.attachments.accept
                }
                voiceSupported={speech.supported}
                voiceListening={speech.listening}
                onVoiceToggle={toggleVoice}
                inputRef={inputRef}
              />
            </div>
          </div>

          {dragActive ? (
            <div
              className="pointer-events-none absolute inset-2 z-40 flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-[var(--cb-accent)] text-center"
              style={{ backgroundColor: "var(--cb-bg)" }}
            >
              <Icon
                name="paperclip"
                className="size-8 text-[var(--cb-muted)]"
              />
              <p className="mt-2 text-sm font-semibold text-[var(--cb-fg)]">
                {cfg.labels.dropFiles}
              </p>
            </div>
          ) : null}

          <ConfirmDialog
            open={confirmDeleteAll}
            title={cfg.labels.deleteAllTitle}
            description={cfg.labels.deleteAllDescription}
            confirmLabel={cfg.labels.deleteAll}
            cancelLabel={cfg.labels.cancel}
            destructive
            onConfirm={() => {
              chat.deleteAllThreads();
              setConfirmDeleteAll(false);
            }}
            onCancel={() => setConfirmDeleteAll(false)}
          />
        </section>
      ) : null}

      <button
        type="button"
        aria-label={open ? cfg.labels.close : cfg.title}
        aria-expanded={open}
        tabIndex={open ? -1 : 0}
        onClick={togglePanel}
        style={launcherStyle}
        className={`cb-launcher pointer-events-auto fixed z-0 inline-flex size-14 items-center justify-center rounded-full bg-[var(--cb-accent)] text-[var(--cb-accent-fg)] shadow-lg transition-[transform,opacity] duration-200 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cb-ring)] focus-visible:ring-offset-2 active:scale-95 ${
          open
            ? "pointer-events-none translate-y-2 scale-75 opacity-0"
            : "translate-y-0 scale-100 opacity-100"
        }`}
      >
        <span
          className={`absolute transition-all duration-200 ${
            open ? "rotate-90 scale-90 opacity-0" : "rotate-0 scale-100 opacity-100"
          }`}
          aria-hidden="true"
        >
          <Icon name="chat" className="size-6" />
        </span>
        <span
          className={`absolute transition-all duration-200 ${
            open ? "rotate-0 scale-100 opacity-100" : "-rotate-90 scale-90 opacity-0"
          }`}
          aria-hidden="true"
        >
          <Icon name="close" className="size-6" />
        </span>
        {!open && chat.unread > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 inline-flex min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white shadow-sm">
            {chat.unread > 9 ? "9+" : chat.unread}
          </span>
        ) : null}
      </button>
    </div>
  );
}

export default ChatWidget;
