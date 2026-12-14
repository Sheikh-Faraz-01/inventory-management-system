import type {
  ChatAttachmentConfig,
  ChatLabels,
  ChatModel,
  ChatSuggestion,
  ChatVoiceConfig,
  ChatWidgetConfig,
  ResolvedChatConfig,
} from "./types";

const DEFAULT_LABELS: ChatLabels = {
  newChat: "New chat",
  previousChats: "Chats",
  searchChats: "Search chats",
  noChats: "No chats found.",
  today: "Today",
  yesterday: "Yesterday",
  previous7Days: "Previous 7 days",
  previous30Days: "Previous 30 days",
  older: "Older",
  pinned: "Pinned",
  rename: "Rename",
  pin: "Pin",
  unpin: "Unpin",
  duplicate: "Duplicate",
  delete: "Delete",
  clear: "Clear",
  clearAll: "Clear all",
  deleteAll: "Delete all",
  deleteAllTitle: "Delete all chats?",
  deleteAllDescription:
    "This permanently removes all conversations stored in this browser.",
  cancel: "Cancel",
  save: "Save",
  saveAndResend: "Save & submit",
  export: "Export",
  copy: "Copy",
  copied: "Copied",
  edit: "Edit",
  edited: "Edited",
  regenerate: "Regenerate",
  retry: "Retry",
  deleteMessage: "Delete message",
  goodResponse: "Good response",
  badResponse: "Bad response",
  message: "Message",
  send: "Send message",
  stop: "Stop generating",
  attach: "Attach files",
  voice: "Use voice input",
  listening: "Listening...",
  remove: "Remove",
  scrollToBottom: "Scroll to bottom",
  typing: "Assistant is typing",
  assistant: "Assistant",
  you: "You",
  welcomeTitle: "How can I help you today?",
  welcomeSubtitle: "Ask anything, or start with an idea below.",
  disclaimer: "Assistant can make mistakes. Check important information.",
  enterToSend: "Enter to send, Shift+Enter for a new line.",
  resizeHint: "Drag edges to resize",
  expand: "Expand",
  collapse: "Restore size",
  close: "Close chat",
  chatHistory: "Chat history",
  model: "Model",
  defaultModel: "Default model",
  dropFiles: "Drop files to attach",
  voiceUnsupported: "Voice input is not supported in this browser.",
  voicePermission: "Microphone access was blocked.",
  errorRetry: "Something went wrong. Please try again.",
  storageFull: "Chat storage is full. Older messages will no longer be saved.",
  stopped: "Stopped generating",
  startedNewChat: "Started a new chat",
  chatDeleted: "Chat deleted",
  chatRenamed: "Chat renamed",
  chatDuplicated: "Chat duplicated",
  chatCleared: "Chat cleared",
  allChatsDeleted: "All chats deleted",
  chatExported: "Chat exported",
  messageCopied: "Message copied",
  copyFailed: "Could not copy",
  messageUpdated: "Message updated",
  attachmentTooLarge: "One of those files is too large.",
  attachmentLimit: "You can attach a limited number of files per message.",
  attachmentUnsupported: "That file type is not supported.",
};

const DEFAULT_SUGGESTIONS: ChatSuggestion[] = [
  {
    title: "Explain a concept",
    prompt: "Explain a concept I'm trying to understand in simple terms.",
  },
  {
    title: "Help me write",
    prompt: "Help me write a clear, friendly message for my team.",
  },
  {
    title: "Analyze a problem",
    prompt: "Help me break down a problem and suggest practical next steps.",
  },
  {
    title: "Review my text",
    prompt: "Review this text for clarity and suggest improvements.",
  },
];

const DEFAULT_ATTACHMENTS: ChatAttachmentConfig = {
  maxFiles: 5,
  maxFileSize: 10 * 1024 * 1024,
  accept:
    "image/png,image/jpeg,image/webp,image/gif,.txt,.md,.markdown,.csv,.json,.log,.yml,.yaml,.xml,.html,.css,.js,.ts,.py,text/*",
};

function envBaseUrl(): string | undefined {
  try {
    const meta = import.meta as ImportMeta & {
      env?: Record<string, string | undefined>;
    };
    const value = meta.env?.VITE_TENANT_API_URL;
    return typeof value === "string" && value ? value : undefined;
  } catch {
    return undefined;
  }
}

function resolveModels(config: ChatWidgetConfig | undefined): ChatModel[] | false | undefined {
  if (config?.models === false) return false;
  if (Array.isArray(config?.models)) {
    return config.models
      .filter((model): model is ChatModel => Boolean(model && model.id && model.label))
      .map((model) => ({ ...model }));
  }
  return undefined;
}

function resolveModelsUrl(
  config: ChatWidgetConfig | undefined,
  apiUrl: string | null,
): string | null {
  if (config?.models === false) return null;
  if (config?.modelsUrl) return config.modelsUrl;
  if (config?.models !== undefined) return null;
  if (config?.fetcher) return null;
  if (!apiUrl) return null;
  return `${apiUrl.replace(/\/+$/, "")}/models`;
}

function resolveVoice(
  value: ChatWidgetConfig["voice"],
): ChatVoiceConfig {
  if (value === false) return { enabled: false };
  if (value === true || value === undefined) return { enabled: true };
  return {
    enabled: value.enabled ?? true,
    language: value.language,
  };
}

function resolveAttachments(
  value: ChatWidgetConfig["attachments"],
): ChatAttachmentConfig | false {
  if (value === false) return false;
  return {
    ...DEFAULT_ATTACHMENTS,
    ...value,
  };
}

export function resolveChatConfig(config?: ChatWidgetConfig): ResolvedChatConfig {
  const envBase = envBaseUrl();
  const apiUrl =
    config?.apiUrl ?? (envBase ? `${envBase.replace(/\/+$/, "")}/chat` : null);
  const storageNamespace = config?.storageNamespace?.trim() || "chatbot";

  return {
    apiUrl,
    title: config?.title ?? "Assistant",
    subtitle: config?.subtitle ?? "Ask a question",
    placeholder: config?.placeholder ?? "Message Assistant...",
    greeting: config?.greeting ?? "Hi! How can I help you today?",
    context: config?.context,
    fetcher: config?.fetcher,
    defaultOpen: config?.defaultOpen ?? false,
    storageKey:
      config?.storageKey === undefined
        ? `${storageNamespace}.widget.rect`
        : config.storageKey || null,
    threadsStorageKey:
      config?.threadsStorageKey === undefined
        ? `${storageNamespace}.threads`
        : config.threadsStorageKey || null,
    storageNamespace,
    storage: config?.storage,
    layout: config?.layout ?? "panel",
    theme: config?.theme ?? "inherit",
    stream: config?.stream ?? true,
    models: resolveModels(config),
    modelsUrl: resolveModelsUrl(config, apiUrl),
    defaultModel: config?.defaultModel,
    suggestedPrompts: config?.suggestedPrompts ?? DEFAULT_SUGGESTIONS,
    voice: resolveVoice(config?.voice),
    attachments: resolveAttachments(config?.attachments),
    onFeedback: config?.onFeedback,
    onTitleChange: config?.onTitleChange,
    labels: { ...DEFAULT_LABELS, ...config?.labels },
    renderMarkdown: config?.renderMarkdown,
  };
}

export { DEFAULT_LABELS, DEFAULT_SUGGESTIONS, DEFAULT_ATTACHMENTS };
