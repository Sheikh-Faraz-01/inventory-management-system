import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

type ToastVariant = "default" | "success" | "error";
interface ToastInput { title: string; description?: string; variant?: ToastVariant }
interface ToastItem extends ToastInput { id: number }
interface ToastContextValue { toast: (input: ToastInput) => void }

const ToastContext = createContext<ToastContextValue | null>(null);

const tones: Record<ToastVariant, string> = {
  default: "border-slate-200",
  success: "border-emerald-200",
  error: "border-red-200",
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const toast = useCallback((input: ToastInput) => {
    const id = Date.now() + Math.random();
    setItems((current) => [...current, { ...input, id }]);
    window.setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), 4200);
  }, []);
  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed right-4 top-4 z-[100] flex w-[min( calc(100vw-2rem), 380px)] flex-col gap-2">
        {items.map((item) => (
          <div key={item.id} className={`pointer-events-auto rounded-xl border bg-white p-4 shadow-xl shadow-slate-950/10 ${tones[item.variant ?? "default"]}`}>
            <p className="text-sm font-semibold text-slate-900">{item.title}</p>
            {item.description && <p className="mt-1 text-sm leading-5 text-slate-500">{item.description}</p>}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within ToastProvider");
  return context;
}
