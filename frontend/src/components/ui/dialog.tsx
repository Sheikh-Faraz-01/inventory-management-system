import { useEffect, useRef, type ReactNode } from "react";

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}

export function Dialog({ open, onOpenChange, title, description, children, className = "" }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="catalog-dialog-title"
      aria-describedby={description ? "catalog-dialog-description" : undefined}
      onCancel={(event) => { event.preventDefault(); onOpenChange(false); }}
      onClick={(event) => { if (event.target === ref.current) onOpenChange(false); }}
      onClose={() => onOpenChange(false)}
      className={`m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl outline-none backdrop:bg-slate-950/50 backdrop:backdrop-blur-[3px] dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 ${className}`}
    >
      <div className="border-b border-slate-100 px-6 py-5 dark:border-neutral-800">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="catalog-dialog-title" className="text-lg font-semibold tracking-tight text-slate-950 dark:text-neutral-50">{title}</h2>
            {description && <p id="catalog-dialog-description" className="mt-1 text-sm leading-6 text-slate-500 dark:text-neutral-400">{description}</p>}
          </div>
          <button type="button" aria-label="Close dialog" onClick={() => onOpenChange(false)} className="rounded-md px-2 py-1 text-xl leading-none text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 dark:text-neutral-500 dark:hover:bg-neutral-800 dark:hover:text-white dark:focus-visible:ring-neutral-500">×</button>
        </div>
      </div>
      <div className="px-6 py-5 [&_label]:text-slate-700 dark:[&_label]:text-neutral-300 [&_select]:border-slate-200 dark:[&_select]:border-neutral-700 dark:[&_select]:bg-neutral-900 dark:[&_select]:text-neutral-100">{children}</div>
    </dialog>
  );
}
