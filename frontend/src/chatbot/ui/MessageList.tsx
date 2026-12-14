import type { ReactNode, RefObject } from "react";
import type {
  ChatFeedback,
  ChatLabels,
  ChatMessage,
  ChatSuggestion,
} from "../types";
import { Icon } from "./Icons";
import { MessageItem } from "./MessageItem";
import { Welcome } from "./Welcome";

type MessageListProps = {
  messages: ChatMessage[];
  isSending: boolean;
  labels: ChatLabels;
  suggestions: ChatSuggestion[];
  listRef: RefObject<HTMLDivElement | null>;
  onScroll: () => void;
  atBottom: boolean;
  onScrollToBottom: () => void;
  onSelectSuggestion: (prompt: string) => void;
  renderMarkdown?: (content: string) => ReactNode;
  onCopy: (text: string) => void;
  onEdit: (id: string, text: string) => void;
  onRegenerate: () => void;
  onRetry: (id: string) => void;
  onDelete: (id: string) => void;
  onFeedback: (id: string, value: ChatFeedback | null) => void;
};

export function MessageList({
  messages,
  isSending,
  labels,
  suggestions,
  listRef,
  onScroll,
  atBottom,
  onScrollToBottom,
  onSelectSuggestion,
  renderMarkdown,
  onCopy,
  onEdit,
  onRegenerate,
  onRetry,
  onDelete,
  onFeedback,
}: MessageListProps) {
  const lastAssistantId = [...messages]
    .reverse()
    .find((message) => message.role === "assistant")?.id;

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={listRef}
        onScroll={onScroll}
        className="cb-scroll h-full overflow-y-auto overscroll-contain"
      >
        <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col px-4 py-5 sm:px-6 sm:py-7">
          {messages.length === 0 ? (
            <Welcome
              labels={labels}
              suggestions={suggestions}
              onSelectSuggestion={onSelectSuggestion}
            />
          ) : (
            <div className="space-y-7">
              {messages.map((message) => (
                <MessageItem
                  key={message.id}
                  message={message}
                  isUser={message.role === "user"}
                  isLastAssistant={message.id === lastAssistantId}
                  isSending={isSending}
                  labels={labels}
                  renderMarkdown={renderMarkdown}
                  onCopy={onCopy}
                  onEdit={onEdit}
                  onRegenerate={onRegenerate}
                  onRetry={onRetry}
                  onDelete={onDelete}
                  onFeedback={onFeedback}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {!atBottom && messages.length > 0 ? (
        <button
          type="button"
          onClick={() => onScrollToBottom()}
          aria-label={labels.scrollToBottom}
          title={labels.scrollToBottom}
          className="absolute bottom-3 left-1/2 z-10 inline-flex size-8 -translate-x-1/2 items-center justify-center rounded-full border border-[var(--cb-border)] bg-[var(--cb-bg)] text-[var(--cb-muted-strong)] shadow-lg transition hover:text-[var(--cb-fg)]"
        >
          <Icon name="arrowDown" className="size-4" />
        </button>
      ) : null}

      <span className="sr-only" role="status" aria-live="polite">
        {isSending ? labels.typing : ""}
      </span>
    </div>
  );
}
