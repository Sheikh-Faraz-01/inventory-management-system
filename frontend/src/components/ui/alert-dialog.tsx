import { useEffect, useId, useRef, type ReactNode } from "react";

interface AlertDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  cancelText: string;
  actionText: string;
  onAction: () => void;
  destructive?: boolean;
  busy?: boolean;
}

export function AlertDialog({
  open,
  onOpenChange,
  title,
  description,
  cancelText,
  actionText,
  onAction,
  destructive = false,
  busy = false,
}: AlertDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onOpenChange(false);
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current && !busy) onOpenChange(false);
      }}
      onClose={() => onOpenChange(false)}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-slate-200 bg-white p-0 text-slate-950 shadow-2xl backdrop:bg-slate-950/50 backdrop:backdrop-blur-[2px] dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
    >
      <div className="space-y-2 p-6">
        <h2 id={titleId} className="text-base font-semibold tracking-tight">
          {title}
        </h2>
        <div id={descriptionId} className="text-sm leading-6 text-slate-500 dark:text-neutral-400">
          {description}
        </div>
      </div>
      <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/80 p-4 dark:border-neutral-800 dark:bg-neutral-950/50 sm:flex-row sm:justify-end">
        <button
          type="button"
          disabled={busy}
          onClick={() => onOpenChange(false)}
          className="inline-flex min-h-9 items-center justify-center rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
        >
          {cancelText}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onAction}
          className={`inline-flex min-h-9 items-center justify-center rounded-md px-3 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
            destructive
              ? "bg-neutral-900 text-white hover:bg-neutral-700 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
              : "bg-neutral-900 text-white hover:bg-neutral-700 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
          }`}
        >
          {busy ? "Please wait…" : actionText}
        </button>
      </div>
    </dialog>
  );
}
