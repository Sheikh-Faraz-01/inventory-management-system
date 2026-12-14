import type { ChatModel } from "../types";
import { Icon } from "./Icons";

type ModelPickerProps = {
  models: ChatModel[];
  value: string | undefined;
  label: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
};

/** Compact model selector. Hidden entirely when the backend exposes no models. */
export function ModelPicker({
  models,
  value,
  label,
  onChange,
  disabled = false,
  className = "",
}: ModelPickerProps) {
  if (!models.length) return null;
  const current = models.some((model) => model.id === value) ? value : models[0].id;

  return (
    <label
      className={`inline-flex items-center gap-1.5 rounded-lg border border-[var(--cb-border)] bg-[var(--cb-bg)] px-2 py-1 text-[11px] text-[var(--cb-muted-strong)] transition focus-within:border-[var(--cb-border-strong)] ${className}`}
    >
      <Icon name="sparkle" className="size-3.5 shrink-0" />
      <span className="sr-only">{label}</span>
      <select
        value={current}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled || models.length < 2}
        aria-label={label}
        className="max-w-[10.5rem] cursor-pointer appearance-none truncate bg-transparent pr-4 text-[11px] font-medium text-[var(--cb-fg)] outline-none disabled:cursor-default"
      >
        {models.map((model) => (
          <option key={model.id} value={model.id} className="bg-[var(--cb-bg)] text-[var(--cb-fg)]">
            {model.label}
          </option>
        ))}
      </select>
      <Icon name="chevronDown" className="-ml-3.5 size-3 shrink-0" />
    </label>
  );
}
