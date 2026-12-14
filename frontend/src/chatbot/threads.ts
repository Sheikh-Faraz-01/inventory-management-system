import {
  createId,
  type ChatLabels,
  type ChatMessage,
  type ChatThread,
} from "./types";

export function makeGreeting(greeting: string): ChatMessage {
  return {
    id: createId(),
    role: "assistant",
    content: greeting,
    createdAt: Date.now(),
    status: "complete",
  };
}

export function makeThread(greeting: string, title = "New chat"): ChatThread {
  const now = Date.now();
  return {
    id: createId(),
    title,
    createdAt: now,
    updatedAt: now,
    messages: [makeGreeting(greeting)],
    pinned: false,
  };
}

export function isGreetingMessage(message: ChatMessage, greeting: string): boolean {
  return (
    message.role === "assistant" &&
    message.content.trim() === greeting.trim()
  );
}

/** Remove the synthetic greeting so it never appears as a chat bubble. */
export function withoutGreeting(messages: ChatMessage[], greeting: string): ChatMessage[] {
  const first = messages[0];
  if (first && isGreetingMessage(first, greeting)) return messages.slice(1);
  return messages;
}

export function threadTitle(messages: ChatMessage[], fallback = "New chat"): string {
  const firstUser = messages.find((message) => message.role === "user");
  if (!firstUser) return fallback;
  const title = firstUser.content.trim().replace(/\s+/g, " ");
  if (!title) {
    if (firstUser.attachments?.length) return firstUser.attachments[0].name;
    return fallback;
  }
  return title.length > 42 ? `${title.slice(0, 42)}...` : title;
}

export function sortThreads(threads: ChatThread[]): ChatThread[] {
  return [...threads].sort((a, b) => {
    const pinnedA = a.pinned ? 1 : 0;
    const pinnedB = b.pinned ? 1 : 0;
    if (pinnedA !== pinnedB) return pinnedB - pinnedA;
    return b.updatedAt - a.updatedAt;
  });
}

export type ThreadGroup = {
  label: string;
  threads: ChatThread[];
};

function startOfLocalDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function groupThreads(threads: ChatThread[], labels: ChatLabels): ThreadGroup[] {
  const sorted = sortThreads(threads);
  const pinned = sorted.filter((thread) => thread.pinned);
  const rest = sorted.filter((thread) => !thread.pinned);
  const now = startOfLocalDay(Date.now());
  const day = 24 * 60 * 60 * 1000;

  const groups: ThreadGroup[] = [];
  if (pinned.length) groups.push({ label: labels.pinned, threads: pinned });

  const buckets: Array<{ label: string; test: (updatedAt: number) => boolean }> = [
    { label: labels.today, test: (ts) => startOfLocalDay(ts) >= now },
    { label: labels.yesterday, test: (ts) => startOfLocalDay(ts) >= now - day },
    { label: labels.previous7Days, test: (ts) => startOfLocalDay(ts) >= now - 7 * day },
    { label: labels.previous30Days, test: (ts) => startOfLocalDay(ts) >= now - 30 * day },
    { label: labels.older, test: () => true },
  ];

  const assigned = new Set<string>();
  for (const bucket of buckets) {
    const items = rest.filter(
      (thread) => !assigned.has(thread.id) && bucket.test(thread.updatedAt),
    );
    if (!items.length) continue;
    for (const thread of items) assigned.add(thread.id);
    groups.push({ label: bucket.label, threads: items });
  }

  return groups;
}

function attachmentSummary(message: ChatMessage): string {
  if (!message.attachments?.length) return "";
  const names = message.attachments.map((attachment) => attachment.name).join(", ");
  return `\n\n[Attachments: ${names}]`;
}

/** Build a history item for the model without duplicating the current message. */
export function toHistoryMessage(message: ChatMessage): { role: ChatMessage["role"]; content: string } {
  const hiddenText = message.attachmentText
    ? `\n\n[Attached file content]\n${message.attachmentText}`
    : "";
  return {
    role: message.role,
    content: `${message.content}${hiddenText}${message.attachmentText ? "" : attachmentSummary(message)}`.trim(),
  };
}

export function toExportText(thread: ChatThread): string {
  const header = `# ${thread.title}\n\n`;
  return (
    header +
    thread.messages
      .map((message) => {
        const who = message.role === "user" ? "You" : "Assistant";
        const attachments = message.attachments?.length
          ? `\nAttachments: ${message.attachments.map((attachment) => attachment.name).join(", ")}`
          : "";
        return `[${new Date(message.createdAt).toLocaleString()}] ${who}:${attachments}\n${message.content}`;
      })
      .join("\n\n")
  );
}

export function cloneThread(thread: ChatThread): ChatThread {
  const now = Date.now();
  return {
    ...thread,
    id: createId(),
    title: `${thread.title} (copy)`,
    createdAt: now,
    updatedAt: now,
    pinned: false,
    messages: thread.messages.map((message) => ({
      ...message,
      id: createId(),
      feedback: null,
      status: message.status === "streaming" ? "complete" : message.status,
    })),
  };
}
