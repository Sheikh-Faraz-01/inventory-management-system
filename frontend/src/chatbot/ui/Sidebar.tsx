import { useEffect, useMemo, useRef, useState } from "react";
import { groupThreads } from "../threads";
import type { ChatLabels, ChatThread } from "../types";
import { Icon } from "./Icons";

type SidebarProps = {
  threads: ChatThread[];
  activeId: string;
  labels: ChatLabels;
  search: string;
  onSearchChange: (value: string) => void;
  onNewChat: () => void;
  onOpenThread: (id: string) => void;
  onRenameThread: (id: string, title: string) => void;
  onPinThread: (id: string) => void;
  onDuplicateThread: (id: string) => void;
  onDeleteThread: (id: string) => void;
  onExport: () => void;
  onRequestDeleteAll: () => void;
  className?: string;
};

type MenuState = {
  id: string;
  top: number;
  left: number;
};

const MENU_WIDTH = 168;
const MENU_HEIGHT = 140;

export function Sidebar({
  threads,
  activeId,
  labels,
  search,
  onSearchChange,
  onNewChat,
  onOpenThread,
  onRenameThread,
  onPinThread,
  onDuplicateThread,
  onDeleteThread,
  onExport,
  onRequestDeleteAll,
  className = "",
}: SidebarProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return threads;
    return threads.filter(
      (thread) =>
        thread.title.toLowerCase().includes(query) ||
        thread.messages.some((message) =>
          message.content.toLowerCase().includes(query),
        ),
    );
  }, [search, threads]);

  const groups = useMemo(
    () => groupThreads(filtered, labels),
    [filtered, labels],
  );

  const menuThread = menu
    ? threads.find((thread) => thread.id === menu.id)
    : undefined;

  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Element &&
        !event.target.closest("[data-thread-menu]")
      ) {
        setMenu(null);
      }
    };
    const close = () => setMenu(null);
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", close);
    };
  }, [menu]);

  const startRename = (thread: ChatThread) => {
    setMenu(null);
    setEditingId(thread.id);
    setEditingTitle(thread.title);
  };

  const commitRename = () => {
    if (!editingId) return;
    onRenameThread(editingId, editingTitle);
    setEditingId(null);
    setEditingTitle("");
  };

  const openMenu = (
    event: React.MouseEvent<HTMLButtonElement>,
    thread: ChatThread,
  ) => {
    event.stopPropagation();
    if (menu?.id === thread.id) {
      setMenu(null);
      return;
    }
    const root = rootRef.current;
    if (!root) return;
    const buttonRect = event.currentTarget.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    const top = Math.min(
      Math.max(8, buttonRect.bottom - rootRect.top + 4),
      Math.max(8, rootRect.height - MENU_HEIGHT),
    );
    const left = Math.max(
      8,
      Math.min(
        rootRect.width - MENU_WIDTH - 8,
        buttonRect.right - rootRect.left - MENU_WIDTH,
      ),
    );
    setMenu({ id: thread.id, top, left });
  };

  return (
    <div
      ref={rootRef}
      className={`relative flex h-full min-h-0 flex-col bg-[var(--cb-bg-elevated)] ${className}`}
      aria-label={labels.chatHistory}
    >
      <div className="space-y-2 border-b border-[var(--cb-border)] p-3">
        <button
          type="button"
          onClick={onNewChat}
          className="flex w-full items-center gap-2.5 rounded-xl border border-[var(--cb-border)] bg-[var(--cb-bg)] px-3 py-2.5 text-[13px] font-medium text-[var(--cb-fg)] transition-colors hover:bg-[var(--cb-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cb-ring)]"
        >
          <span className="inline-flex size-5 items-center justify-center rounded-md text-[var(--cb-muted-strong)]">
            <Icon name="plus" className="size-4" />
          </span>
          {labels.newChat}
        </button>
        <label className="flex items-center gap-2 rounded-xl border border-transparent bg-[var(--cb-surface)] px-3 py-2 transition-colors focus-within:border-[var(--cb-border-strong)] focus-within:bg-[var(--cb-bg)]">
          <Icon name="search" className="size-3.5 shrink-0 text-[var(--cb-muted)]" />
          <span className="sr-only">{labels.searchChats}</span>
          <input
            value={search}
            onChange={(event) => {
              setMenu(null);
              onSearchChange(event.target.value);
            }}
            placeholder={labels.searchChats}
            className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--cb-fg)] outline-none placeholder:text-[var(--cb-muted)]"
          />
          {search ? (
            <button
              type="button"
              onClick={() => {
                setMenu(null);
                onSearchChange("");
              }}
              className="inline-flex size-4 items-center justify-center rounded text-[var(--cb-muted)] hover:text-[var(--cb-fg)]"
              aria-label={labels.cancel}
            >
              <Icon name="close" className="size-3" />
            </button>
          ) : null}
        </label>
      </div>

      <div
        className="cb-scroll min-h-0 flex-1 overflow-y-auto px-2 py-2"
        onScroll={() => setMenu(null)}
      >
        {groups.length === 0 ? (
          <p className="px-2 py-4 text-xs text-[var(--cb-muted)]">{labels.noChats}</p>
        ) : (
          groups.map((group) => (
            <section key={group.label} className="mb-2 last:mb-0">
              <p className="px-2 pb-1.5 pt-4 text-[10px] font-semibold uppercase tracking-wider text-[var(--cb-muted)]">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.threads.map((thread) => {
                  const active = thread.id === activeId;
                  const menuOpen = menu?.id === thread.id;
                  return (
                    <div
                      key={thread.id}
                      data-thread-menu
                      className={`group relative rounded-xl transition-colors ${
                        active
                          ? "bg-[var(--cb-surface-strong)]"
                          : "hover:bg-[var(--cb-hover)]"
                      }`}
                    >
                      <div className="flex items-center gap-0.5 pr-1">
                        <button
                          type="button"
                          onClick={() => {
                            onOpenThread(thread.id);
                            setMenu(null);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--cb-ring)]"
                          title={thread.title}
                        >
                          {thread.pinned ? (
                            <Icon
                              name="pin"
                              className="size-3.5 shrink-0 text-[var(--cb-muted)]"
                            />
                          ) : null}
                          <span
                            className={`truncate text-[13px] leading-5 ${
                              active
                                ? "text-[var(--cb-fg)]"
                                : "text-[var(--cb-muted-strong)]"
                            }`}
                          >
                            {thread.title}
                          </span>
                        </button>
                        <button
                          type="button"
                          aria-label={labels.chatHistory}
                          aria-haspopup="menu"
                          aria-expanded={menuOpen}
                          onClick={(event) => openMenu(event, thread)}
                          className={`inline-flex size-7 shrink-0 items-center justify-center rounded-md text-[var(--cb-muted)] transition-opacity hover:bg-[var(--cb-hover)] hover:text-[var(--cb-fg)] focus:opacity-100 ${
                            menuOpen ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                          }`}
                        >
                          <Icon name="more" className="size-4" />
                        </button>
                      </div>

                      {editingId === thread.id ? (
                        <div className="flex items-center gap-1 px-2 pb-2">
                          <input
                            value={editingTitle}
                            onChange={(event) => setEditingTitle(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                event.preventDefault();
                                commitRename();
                              }
                              if (event.key === "Escape") {
                                event.stopPropagation();
                                setEditingId(null);
                                setEditingTitle("");
                              }
                            }}
                            className="min-w-0 flex-1 rounded-md border border-[var(--cb-border-strong)] bg-[var(--cb-bg)] px-2 py-1 text-[12px] text-[var(--cb-fg)] outline-none focus:ring-1 focus:ring-[var(--cb-ring)]"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={commitRename}
                            className="rounded-md bg-[var(--cb-accent)] px-2 py-1 text-[11px] font-medium text-[var(--cb-accent-fg)]"
                          >
                            {labels.save}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>

      <div className="flex items-center gap-1.5 border-t border-[var(--cb-border)] p-3">
        <button
          type="button"
          onClick={onExport}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--cb-muted-strong)] transition-colors hover:bg-[var(--cb-hover)] hover:text-[var(--cb-fg)]"
        >
          <Icon name="download" className="size-3.5" />
          {labels.export}
        </button>
        <button
          type="button"
          onClick={onRequestDeleteAll}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--cb-danger)] transition-colors hover:bg-[var(--cb-danger-soft)]"
        >
          <Icon name="trash" className="size-3.5" />
          {labels.clearAll}
        </button>
      </div>

      {menu && menuThread ? (
        <div
          role="menu"
          data-thread-menu
          style={{ top: menu.top, left: menu.left, width: MENU_WIDTH }}
          className="absolute z-40 overflow-hidden rounded-xl border border-[var(--cb-border)] bg-[var(--cb-bg)] py-1.5 shadow-xl"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => startRename(menuThread)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--cb-fg)] hover:bg-[var(--cb-hover)]"
          >
            <Icon name="edit" className="size-3.5" />
            {labels.rename}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onPinThread(menuThread.id);
              setMenu(null);
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--cb-fg)] hover:bg-[var(--cb-hover)]"
          >
            <Icon name="pin" className="size-3.5" />
            {menuThread.pinned ? labels.unpin : labels.pin}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDuplicateThread(menuThread.id);
              setMenu(null);
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--cb-fg)] hover:bg-[var(--cb-hover)]"
          >
            <Icon name="copy" className="size-3.5" />
            {labels.duplicate}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDeleteThread(menuThread.id);
              setMenu(null);
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[var(--cb-danger)] hover:bg-[var(--cb-danger-soft)]"
          >
            <Icon name="trash" className="size-3.5" />
            {labels.delete}
          </button>
        </div>
      ) : null}
    </div>
  );
}
