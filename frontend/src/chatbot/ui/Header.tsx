import type { PointerEvent as ReactPointerEvent } from "react";
import type { ChatLabels, ChatModel } from "../types";
import { Icon } from "./Icons";
import { ModelPicker } from "./ModelPicker";

type HeaderProps = {
  labels: ChatLabels;
  isSending: boolean;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onNewChat: () => void;
  canClear: boolean;
  onClearChat: () => void;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  onClose: () => void;
  models: ChatModel[];
  model: string | undefined;
  onModelChange: (value: string) => void;
  onDragStart?: (event: ReactPointerEvent<HTMLElement>) => void;
};

const buttonClass =
  "inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-[var(--cb-muted-strong)] transition hover:bg-[var(--cb-hover)] hover:text-[var(--cb-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cb-ring)]";

export function Header({
  labels,
  isSending,
  sidebarOpen,
  onToggleSidebar,
  onNewChat,
  canClear,
  onClearChat,
  fullscreen,
  onToggleFullscreen,
  onClose,
  models,
  model,
  onModelChange,
  onDragStart,
}: HeaderProps) {
  return (
    <header
      onPointerDown={onDragStart}
      className={`flex shrink-0 flex-col border-b border-[var(--cb-border)] bg-[var(--cb-bg)] ${
        onDragStart ? "cursor-move" : ""
      }`}
    >
      <div className="flex items-center gap-2 px-3 py-2.5">
        <button
          type="button"
          data-no-drag
          onClick={onToggleSidebar}
          aria-label={labels.chatHistory}
          aria-pressed={sidebarOpen}
          title={labels.chatHistory}
          className={`${buttonClass} ${sidebarOpen ? "bg-[var(--cb-surface)] text-[var(--cb-fg)]" : ""}`}
        >
          <Icon name="sidebar" className="size-4" />
        </button>

        <div className="min-w-0 flex-1" aria-hidden="true" />

        <div data-no-drag className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onNewChat}
            aria-label={labels.newChat}
            title={labels.newChat}
            className={buttonClass}
          >
            <Icon name="plus" className="size-4" />
          </button>
          <button
            type="button"
            onClick={onClearChat}
            disabled={!canClear}
            aria-label={labels.clear}
            title={labels.clear}
            className={`${buttonClass} disabled:cursor-not-allowed disabled:opacity-30`}
          >
            <Icon name="trash" className="size-4" />
          </button>
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={fullscreen ? labels.collapse : labels.expand}
            title={fullscreen ? labels.collapse : labels.expand}
            className={buttonClass}
          >
            <Icon name={fullscreen ? "collapse" : "expand"} className="size-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={labels.close}
            title={labels.close}
            className={buttonClass}
          >
            <Icon name="close" className="size-4" />
          </button>
        </div>
      </div>

      {models.length > 0 ? (
        <div
          data-no-drag
          className="flex items-center gap-2 border-t border-[var(--cb-border)] px-3 py-2"
        >
          <ModelPicker
            models={models}
            value={model}
            label={labels.model}
            onChange={onModelChange}
            disabled={isSending}
          />
          <span className="truncate text-[10px] text-[var(--cb-muted)]">
            {labels.disclaimer}
          </span>
        </div>
      ) : null}
    </header>
  );
}
