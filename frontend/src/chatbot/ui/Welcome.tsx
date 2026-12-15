import type { ChatLabels, ChatSuggestion } from "../types";
import sadaHisabLogo from "../../assets/Sada Hisab Logo.png";
import { Icon } from "./Icons";

type WelcomeProps = {
  labels: ChatLabels;
  suggestions: ChatSuggestion[];
  onSelectSuggestion: (prompt: string) => void;
};

export function Welcome({ labels, suggestions, onSelectSuggestion }: WelcomeProps) {
  return (
    <div className="flex min-h-full w-full flex-col items-center justify-center px-4 py-8 text-center">
      <div className="flex size-12 items-center justify-center overflow-hidden rounded-full">
        <img
          src={sadaHisabLogo}
          alt="Sada Hisab"
          className="size-full object-contain"
        />
      </div>
      <h2 className="mt-4 text-xl font-semibold tracking-tight text-[var(--cb-fg)]">
        {labels.welcomeTitle}
      </h2>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--cb-muted)]">
        {labels.welcomeSubtitle}
      </p>

      {suggestions.length > 0 ? (
        <div className="mt-6 grid w-full max-w-md gap-2 sm:grid-cols-2">
          {suggestions.map((suggestion) => (
            <button
              key={suggestion.title}
              type="button"
              onClick={() => onSelectSuggestion(suggestion.prompt)}
              className="group rounded-xl border border-[var(--cb-border)] bg-[var(--cb-bg)] p-3 text-left transition hover:border-[var(--cb-border-strong)] hover:bg-[var(--cb-surface)]"
            >
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--cb-fg)]">
                <Icon
                  name="sparkle"
                  className="size-3.5 text-[var(--cb-muted)] group-hover:text-[var(--cb-fg)]"
                />
                {suggestion.title}
              </span>
              <span className="mt-1 line-clamp-2 block text-[10px] leading-relaxed text-[var(--cb-muted)]">
                {suggestion.prompt}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
