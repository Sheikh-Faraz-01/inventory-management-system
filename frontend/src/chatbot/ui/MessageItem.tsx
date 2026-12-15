import { useState, type ReactNode } from "react";
import sadaHisabLogo from "../../assets/Sada Hisab Logo.png";
import { formatTime } from "../utils";
import type { ChatFeedback, ChatLabels, ChatMessage } from "../types";
import { Markdown } from "../markdown/Markdown";
import { MessageAttachments } from "./AttachmentPreview";
import { Icon, type IconName } from "./Icons";

type MessageItemProps = {
  message: ChatMessage;
  isUser: boolean;
  isLastUser: boolean;
  isSending: boolean;
  labels: ChatLabels;
  renderMarkdown?: (content: string) => ReactNode;
  onCopy: (text: string) => void;
  onEdit: (id: string, text: string) => void;
  onRegenerate: () => void;
  onRetry: (id: string) => void;
  onDelete: (id: string) => void;
  onFeedback: (id: string, value: ChatFeedback | null) => void;
};

function ActionButton({
  icon,
  label,
  onClick,
  active,
  danger = false,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  active?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={`inline-flex size-6 items-center justify-center rounded-md transition ${
        active
          ? "bg-[var(--cb-surface)] text-[var(--cb-fg)]"
          : "text-[var(--cb-muted)] hover:bg-[var(--cb-hover)] hover:text-[var(--cb-fg)]"
      } ${danger ? "hover:bg-[var(--cb-danger-soft)] hover:text-[var(--cb-danger)]" : ""}`}
    >
      <Icon name={icon} className="size-3.5" />
    </button>
  );
}

export function MessageItem({
  message,
  isUser,
  isLastUser,
  isSending,
  labels,
  renderMarkdown,
  onCopy,
  onEdit,
  onRegenerate,
  onRetry,
  onDelete,
  onFeedback,
}: MessageItemProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const streaming = message.status === "streaming";
  const hasContent = message.content.trim().length > 0;

  const beginEdit = () => {
    setDraft(message.content);
    setEditing(true);
  };

  const saveEdit = () => {
    const text = draft.trim();
    if (!text) return;
    setEditing(false);
    onEdit(message.id, text);
  };

  const cancelEdit = () => {
    setEditing(false);
    setDraft(message.content);
  };

  const actions = !editing && !streaming ? (
    <div
      className={`mt-1 flex flex-wrap items-center gap-0.5 ${
        isUser ? "justify-end" : "justify-start"
      }`}
    >
      <span className="mr-1 text-[10px] text-[var(--cb-muted)]">
        {formatTime(message.createdAt)}
        {message.edited ? ` · ${labels.edited}` : ""}
      </span>
      <ActionButton
        icon="copy"
        label={labels.copy}
        onClick={() => onCopy(message.content)}
      />
      {isUser ? (
        <>
          <ActionButton icon="edit" label={labels.edit} onClick={beginEdit} />
          <ActionButton
            icon="trash"
            label={labels.deleteMessage}
            danger
            onClick={() => onDelete(message.id)}
          />
          {isLastUser && !isSending ? (
            <ActionButton
              icon="refresh"
              label={labels.regenerate}
              onClick={onRegenerate}
            />
          ) : null}
        </>
      ) : (
        <>
          <ActionButton
            icon="thumbUp"
            label={labels.goodResponse}
            active={message.feedback === "up"}
            onClick={() =>
              onFeedback(message.id, message.feedback === "up" ? null : "up")
            }
          />
          <ActionButton
            icon="thumbDown"
            label={labels.badResponse}
            active={message.feedback === "down"}
            onClick={() =>
              onFeedback(message.id, message.feedback === "down" ? null : "down")
            }
          />
        </>
      )}
    </div>
  ) : null;

  if (isUser) {
    return (
      <div className="group flex justify-end">
        <div className="flex max-w-[90%] flex-col items-end">
          <div className="rounded-3xl bg-[var(--cb-user-bg)] px-4 py-2.5 text-[15px] leading-relaxed text-[var(--cb-user-fg)]">
            {editing ? (
              <div className="space-y-2">
                <textarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      saveEdit();
                    }
                    if (event.key === "Escape") {
                      event.stopPropagation();
                      cancelEdit();
                    }
                  }}
                  rows={3}
                  className="w-full min-w-[16rem] resize-y rounded-md border border-[var(--cb-border-strong)] bg-[var(--cb-bg)] px-2 py-1.5 text-sm text-[var(--cb-fg)] outline-none focus:ring-1 focus:ring-[var(--cb-ring)]"
                  autoFocus
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={cancelEdit}
                    className="rounded px-2 py-1 text-[11px] text-[var(--cb-user-fg)] opacity-70 hover:opacity-100"
                  >
                    {labels.cancel}
                  </button>
                  <button
                    type="button"
                    onClick={saveEdit}
                    className="rounded bg-[var(--cb-bg)] px-2 py-1 text-[11px] font-medium text-[var(--cb-fg)]"
                  >
                    {labels.saveAndResend}
                  </button>
                </div>
              </div>
            ) : (
              <p className="whitespace-pre-wrap break-words">{message.content}</p>
            )}
            {message.attachments?.length ? (
              <MessageAttachments attachments={message.attachments} />
            ) : null}
          </div>
          {actions}
        </div>
      </div>
    );
  }

  return (
    <div className="group flex items-start gap-2.5">
      <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-full">
        <img
          src={sadaHisabLogo}
          alt="Sada Hisab"
          className="size-full object-contain"
        />
      </div>
      <div className="min-w-0 flex-1">
        {editing ? (
          <div className="space-y-2">
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  cancelEdit();
                }
              }}
              rows={4}
              className="w-full resize-y rounded-md border border-[var(--cb-border-strong)] bg-[var(--cb-bg)] px-2 py-1.5 text-sm text-[var(--cb-fg)] outline-none focus:ring-1 focus:ring-[var(--cb-ring)]"
              autoFocus
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={saveEdit}
                className="rounded bg-[var(--cb-accent)] px-2 py-1 text-[11px] font-medium text-[var(--cb-accent-fg)]"
              >
                {labels.save}
              </button>
              <button
                type="button"
                onClick={cancelEdit}
                className="rounded px-2 py-1 text-[11px] text-[var(--cb-muted)] hover:text-[var(--cb-fg)]"
              >
                {labels.cancel}
              </button>
            </div>
          </div>
        ) : (
          <div className="text-sm leading-relaxed text-[var(--cb-fg)]">
            {hasContent ? (
              <>
                {renderMarkdown ? (
                  renderMarkdown(message.content)
                ) : (
                  <Markdown
                    content={message.content}
                    copyLabel={labels.copy}
                    copiedLabel={labels.copied}
                  />
                )}
                {streaming ? (
                  <span className="cb-streaming-cursor" aria-hidden="true" />
                ) : null}
              </>
            ) : streaming ? (
              <span className="inline-flex items-center gap-1.5 py-1 text-[var(--cb-muted)]">
                <span className="cb-typing-dot" />
                <span className="cb-typing-dot" />
                <span className="cb-typing-dot" />
                <span className="ml-1 text-[11px]">{labels.typing}</span>
              </span>
            ) : null}
          </div>
        )}

        {message.attachments?.length ? (
          <MessageAttachments attachments={message.attachments} />
        ) : null}

        {message.error ? (
          <div className="mt-2 flex items-center gap-2 rounded-lg border border-[var(--cb-border)] bg-[var(--cb-danger-soft)] px-2.5 py-2 text-[11px] text-[var(--cb-danger)]">
            <Icon name="warning" className="size-3.5 shrink-0" />
            <span className="min-w-0 flex-1">{message.error}</span>
            <button
              type="button"
              onClick={() => onRetry(message.id)}
              className="shrink-0 rounded border border-current px-1.5 py-0.5 text-[10px] font-medium hover:opacity-80"
            >
              {labels.retry}
            </button>
          </div>
        ) : null}

        {actions}
      </div>
    </div>
  );
}
