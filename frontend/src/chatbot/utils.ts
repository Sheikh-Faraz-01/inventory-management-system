import {
  createId,
  type ChatAttachmentInput,
  type ChatAttachmentKind,
} from "./types";

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}

export function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function formatDay(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString([], {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      return true;
    } catch {
      return false;
    }
  }
}

export function downloadText(
  filename: string,
  content: string,
  type = "text/plain;charset=utf-8",
): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

const TEXT_LIKE_EXTENSION =
  /\.(txt|md|markdown|csv|json|log|yml|yaml|xml|html?|css|js|jsx|ts|tsx|py|java|go|rs|sql|sh|env)$/i;

export function attachmentKind(file: File): ChatAttachmentKind | null {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("text/") || TEXT_LIKE_EXTENSION.test(file.name)) return "text";
  return null;
}

export function createAttachmentInput(file: File): ChatAttachmentInput | null {
  const kind = attachmentKind(file);
  if (!kind) return null;
  return {
    id: createId(),
    name: file.name,
    mimeType: file.type || (kind === "text" ? "text/plain" : "application/octet-stream"),
    size: file.size,
    kind,
    previewUrl: kind === "image" ? URL.createObjectURL(file) : undefined,
    file,
  };
}

export async function readAttachmentText(file: File, limit = 50_000): Promise<string> {
  try {
    const text = await file.text();
    return text.slice(0, limit);
  } catch {
    return "";
  }
}

export function revokeAttachmentPreview(attachment: { previewUrl?: string }): void {
  if (attachment.previewUrl?.startsWith("blob:")) {
    try {
      URL.revokeObjectURL(attachment.previewUrl);
    } catch {
      // The browser may already have released it.
    }
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
