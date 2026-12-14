import type { ChatAttachmentMeta, ChatLabels } from "../types";
import { cx, formatBytes } from "../utils";
import { Icon } from "./Icons";

type AttachmentChipsProps = {
  attachments: ChatAttachmentMeta[];
  onRemove?: (id: string) => void;
  labels?: Pick<ChatLabels, "remove">;
  className?: string;
};

/** Composer attachment list with thumbnails, names, sizes, and remove buttons. */
export function AttachmentChips({
  attachments,
  onRemove,
  labels,
  className,
}: AttachmentChipsProps) {
  if (!attachments.length) return null;

  return (
    <div className={cx("flex flex-wrap gap-1.5", className)}>
      {attachments.map((attachment) => (
        <div
          key={attachment.id}
          className="flex max-w-full items-center gap-2 rounded-lg border border-[var(--cb-border)] bg-[var(--cb-bg)] py-1 pl-1 pr-1.5"
        >
          {attachment.kind === "image" && attachment.previewUrl ? (
            <img
              src={attachment.previewUrl}
              alt=""
              className="size-8 shrink-0 rounded-md object-cover"
            />
          ) : (
            <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-[var(--cb-bg)] text-[var(--cb-muted-strong)]">
              <Icon
                name={attachment.kind === "image" ? "image" : "file"}
                className="size-4"
              />
            </span>
          )}
          <span className="min-w-0">
            <span className="block max-w-[11rem] truncate text-[11px] font-medium leading-tight text-[var(--cb-fg)]">
              {attachment.name}
            </span>
            <span className="block text-[10px] leading-tight text-[var(--cb-muted)]">
              {formatBytes(attachment.size)}
            </span>
          </span>
          {onRemove ? (
            <button
              type="button"
              onClick={() => onRemove(attachment.id)}
              className="ml-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded text-[var(--cb-muted)] transition hover:bg-[var(--cb-hover)] hover:text-[var(--cb-fg)]"
              aria-label={`${labels?.remove ?? "Remove"} ${attachment.name}`}
              title={labels?.remove ?? "Remove"}
            >
              <Icon name="close" className="size-3" />
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** Attachments inside a chat bubble. Images render as previews when available. */
export function MessageAttachments({
  attachments,
}: {
  attachments: ChatAttachmentMeta[];
}) {
  if (!attachments.length) return null;
  const images = attachments.filter(
    (attachment) => attachment.kind === "image" && attachment.previewUrl,
  );
  const files = attachments.filter(
    (attachment) => attachment.kind !== "image" || !attachment.previewUrl,
  );

  return (
    <div className="mt-2 space-y-2">
      {images.length > 0 ? (
        <div className="grid grid-cols-2 gap-2">
          {images.map((attachment) => (
            <img
              key={attachment.id}
              src={attachment.previewUrl}
              alt={attachment.name}
              className="max-h-56 w-full rounded-lg border border-[var(--cb-border)] object-cover"
            />
          ))}
        </div>
      ) : null}
      {files.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {files.map((attachment) => (
            <span
              key={attachment.id}
              className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[var(--cb-border)] bg-[var(--cb-surface)] px-2 py-1 text-[11px] text-[var(--cb-fg)]"
            >
              <Icon
                name={attachment.kind === "image" ? "image" : "file"}
                className="size-3.5 shrink-0 text-[var(--cb-muted)]"
              />
              <span className="max-w-[12rem] truncate">{attachment.name}</span>
              <span className="text-[10px] text-[var(--cb-muted)]">
                {formatBytes(attachment.size)}
              </span>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
