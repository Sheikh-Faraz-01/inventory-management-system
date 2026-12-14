import { useCallback, useRef, type ChangeEvent, type KeyboardEvent, type RefObject } from "react";
import { useAutoResize } from "../hooks/useAutoResize";
import type { ChatAttachmentInput, ChatLabels } from "../types";
import { AttachmentChips } from "./AttachmentPreview";
import { Icon } from "./Icons";

type ComposerProps = {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  isSending: boolean;
  placeholder: string;
  labels: ChatLabels;
  attachments: ChatAttachmentInput[];
  onRemoveAttachment: (id: string) => void;
  onFiles: (files: File[]) => void;
  attachmentsEnabled: boolean;
  attachmentsAccept?: string;
  voiceSupported: boolean;
  voiceListening: boolean;
  onVoiceToggle: () => void;
  inputRef: RefObject<HTMLTextAreaElement | null>;
};

export function Composer({
  value,
  onChange,
  onSend,
  onStop,
  isSending,
  placeholder,
  labels,
  attachments,
  onRemoveAttachment,
  onFiles,
  attachmentsEnabled,
  attachmentsAccept,
  voiceSupported,
  voiceListening,
  onVoiceToggle,
  inputRef,
}: ComposerProps) {
  const resizeRef = useAutoResize(value);
  const fileRef = useRef<HTMLInputElement>(null);

  const setRefs = useCallback(
    (node: HTMLTextAreaElement | null) => {
      resizeRef.current = node;
      inputRef.current = node;
    },
    [inputRef, resizeRef],
  );

  const canSend = Boolean(value.trim()) || attachments.length > 0;

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      if (!isSending) onSend();
    }
  };

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length) onFiles(files);
  };

  return (
    <div className="relative shrink-0 px-3 pb-2.5 pt-3 sm:px-5">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-8 h-8 bg-gradient-to-t from-[var(--cb-bg)] to-transparent"
      />
      <div className="relative mx-auto w-full max-w-3xl">
        <div className="rounded-[26px] border border-[var(--cb-border-strong)] bg-[var(--cb-surface)] p-2 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-[border-color,box-shadow] duration-150 focus-within:border-[var(--cb-muted)] focus-within:shadow-[0_2px_14px_rgba(0,0,0,0.08)]">
          {attachments.length > 0 ? (
            <AttachmentChips
              attachments={attachments}
              onRemove={onRemoveAttachment}
              labels={labels}
              className="px-1.5 pt-1"
            />
          ) : null}

          <textarea
            ref={setRefs}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            rows={1}
            aria-label={labels.message}
            className="cb-scroll max-h-48 min-h-7 w-full resize-none bg-transparent px-3 pb-1 pt-2 text-[14px] leading-6 text-[var(--cb-fg)] outline-none placeholder:text-[var(--cb-muted)] sm:text-[15px]"
          />

          <div className="flex items-center gap-1 px-1">
            {attachmentsEnabled ? (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label={labels.attach}
                title={labels.attach}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-[var(--cb-muted-strong)] transition hover:bg-[var(--cb-hover)] hover:text-[var(--cb-fg)]"
              >
                <Icon name="plus" className="size-4" />
              </button>
            ) : null}

            {voiceSupported ? (
              <button
                type="button"
                onClick={onVoiceToggle}
                aria-label={voiceListening ? labels.listening : labels.voice}
                title={voiceListening ? labels.listening : labels.voice}
                aria-pressed={voiceListening}
                className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full transition ${
                  voiceListening
                    ? "cb-mic-active bg-[var(--cb-danger-soft)] text-[var(--cb-danger)]"
                    : "text-[var(--cb-muted-strong)] hover:bg-[var(--cb-hover)] hover:text-[var(--cb-fg)]"
                }`}
              >
                <Icon name="mic" className="size-4" />
              </button>
            ) : null}

            <span className="flex-1" aria-hidden="true" />

            {isSending ? (
              <button
                type="button"
                onClick={onStop}
                aria-label={labels.stop}
                title={labels.stop}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--cb-accent)] text-[var(--cb-accent-fg)] transition hover:opacity-90"
              >
                <Icon name="stop" className="size-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSend}
                disabled={!canSend}
                aria-label={labels.send}
                title={labels.send}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--cb-accent)] text-[var(--cb-accent-fg)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:bg-[var(--cb-surface-strong)] disabled:text-[var(--cb-muted)] disabled:opacity-100"
              >
                <Icon name="send" className="size-4" />
              </button>
            )}
          </div>
        </div>

        <p className="mt-2 flex items-center justify-center gap-1 px-2 text-center text-[11px] leading-4 text-[var(--cb-muted)]">
          <span className="min-w-0 truncate">{labels.disclaimer}</span>
          <span className="hidden shrink-0 sm:inline">
            · {labels.enterToSend}
          </span>
        </p>

        <input
          ref={fileRef}
          type="file"
          multiple
          accept={attachmentsAccept}
          onChange={handleFileInput}
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
