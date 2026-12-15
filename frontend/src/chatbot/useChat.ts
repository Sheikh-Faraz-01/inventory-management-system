import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { loadChatModels, sendChatMessage } from "./client";
import { resolveStorage, loadThreads, saveThreads, type StoredChatState } from "./storage";
import {
  cloneThread,
  makeGreeting,
  makeThread,
  threadTitle,
  toExportText,
  toHistoryMessage,
  withoutGreeting,
  type ThreadGroup,
  groupThreads,
} from "./threads";
import type {
  ChatAttachmentInput,
  ChatAttachmentMeta,
  ChatFeedback,
  ChatMessage,
  ChatModel,
  ChatThread,
  ResolvedChatConfig,
} from "./types";
import {
  createAttachmentInput,
  downloadText,
  readAttachmentText,
  revokeAttachmentPreview,
} from "./utils";
import { createId } from "./types";

const NOTICE_MS = 2200;
const SAVE_DEBOUNCE_MS = 350;
const MAX_THREADS = 50;

type StreamState = {
  threadId: string;
  messageId: string;
  accumulated: string;
  flushed: string;
  frame: number | null;
};

export type UseChatOptions = {
  isOpen: boolean;
};

export type ChatController = {
  threads: ChatThread[];
  threadGroups: ThreadGroup[];
  activeThread: ChatThread | undefined;
  activeId: string;
  messages: ChatMessage[];
  isSending: boolean;
  error: string | null;
  notice: string | null;
  unread: number;
  input: string;
  model: string | undefined;
  models: ChatModel[];
  canRegenerate: boolean;
  setInput: (value: string) => void;
  setModel: (value: string | undefined) => void;
  clearError: () => void;
  showNotice: (message: string) => void;
  resetUnread: () => void;
  send: (text?: string, attachments?: ChatAttachmentInput[]) => Promise<void>;
  stop: () => void;
  retry: (messageId: string) => Promise<void>;
  regenerate: () => Promise<void>;
  editMessage: (messageId: string, text: string) => Promise<void>;
  deleteMessage: (messageId: string) => void;
  setFeedback: (messageId: string, value: ChatFeedback | null) => void;
  startNewChat: () => void;
  openThread: (id: string) => void;
  deleteThread: (id: string) => void;
  renameThread: (id: string, title: string) => void;
  pinThread: (id: string) => void;
  duplicateThread: (id: string) => void;
  clearActiveChat: () => void;
  deleteAllThreads: () => void;
  exportActiveChat: () => void;
  attachmentFromFile: (file: File) => ChatAttachmentInput | null;
  messageAttachments: (message: ChatMessage) => ChatAttachmentMeta[];
};

export function useChat(
  cfg: ResolvedChatConfig,
  options: UseChatOptions,
): ChatController {
  const { isOpen } = options;
  const storage = useMemo(() => resolveStorage(cfg.storage), [cfg.storage]);

  const [state, setState] = useState<StoredChatState>(() =>
    loadThreads(storage, cfg.threadsStorageKey, cfg.greeting),
  );
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [unread, setUnread] = useState(0);
  const [models, setModels] = useState<ChatModel[]>(
    Array.isArray(cfg.models) ? cfg.models : [],
  );

  const stateRef = useRef(state);
  const activeIdRef = useRef(state.activeId);
  const isSendingRef = useRef(isSending);
  const isOpenRef = useRef(isOpen);
  const titleSnapshotRef = useRef<Record<string, string>>({});

  useEffect(() => {
    stateRef.current = state;
    activeIdRef.current = state.activeId;
  }, [state]);

  useEffect(() => {
    isSendingRef.current = isSending;
  }, [isSending]);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  const dispatchLockRef = useRef(false);
  const abortRef = useRef<{
    controller: AbortController;
    threadId: string;
    messageId: string;
  } | null>(null);
  const streamRef = useRef<StreamState | null>(null);
  const pendingFilesRef = useRef(new Map<string, ChatAttachmentInput[]>());
  const noticeTimerRef = useRef<number | null>(null);
  const storageWarnedRef = useRef(false);

  const activeThread = useMemo(
    () =>
      state.threads.find((thread) => thread.id === state.activeId) ??
      state.threads[0],
    [state],
  );

  const messages = useMemo(
    () =>
      activeThread
        ? withoutGreeting(activeThread.messages, cfg.greeting)
        : [],
    [activeThread, cfg.greeting],
  );

  // Report generated/renamed titles to hosts without firing on initial load.
  useEffect(() => {
    const previous = titleSnapshotRef.current;
    const next: Record<string, string> = {};
    for (const thread of state.threads) {
      next[thread.id] = thread.title;
      if (
        previous[thread.id] !== undefined &&
        previous[thread.id] !== thread.title
      ) {
        cfg.onTitleChange?.(
          thread,
          withoutGreeting(thread.messages, cfg.greeting),
        );
      }
    }
    titleSnapshotRef.current = next;
  }, [cfg, state.threads]);

  const threadGroups = useMemo(
    () => groupThreads(state.threads, cfg.labels),
    [state.threads, cfg.labels],
  );

  const input = state.drafts[state.activeId] ?? "";
  const model = state.model ?? cfg.defaultModel;
  const canRegenerate = messages.some((message) => message.role === "user");

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), NOTICE_MS);
  }, []);

  const setInput = useCallback((value: string) => {
    const id = activeIdRef.current;
    setError(null);
    setState((prev) => ({
      ...prev,
      drafts: { ...prev.drafts, [id]: value },
    }));
  }, []);

  const setModel = useCallback((value: string | undefined) => {
    setState((prev) => ({ ...prev, model: value }));
  }, []);

  const resetUnread = useCallback(() => setUnread(0), []);

  useEffect(() => {
    if (isOpen) setUnread(0);
  }, [isOpen]);

  const updateThreadMessages = useCallback(
    (threadId: string, updater: (messages: ChatMessage[]) => ChatMessage[]) => {
      setState((prev) => ({
        ...prev,
        threads: prev.threads.map((thread) => {
          if (thread.id !== threadId) return thread;
          const nextMessages = updater(thread.messages);
          const title = thread.titleEdited
            ? thread.title
            : threadTitle(nextMessages, thread.title);
          return {
            ...thread,
            messages: nextMessages,
            updatedAt: Date.now(),
            title,
          };
        }),
      }));
    },
    [],
  );

  const flushStream = useCallback(
    (force = false) => {
      const stream = streamRef.current;
      if (!stream) return;
      if (stream.frame != null) {
        cancelAnimationFrame(stream.frame);
        stream.frame = null;
      }
      if (!force && (!stream.accumulated || stream.accumulated === stream.flushed)) {
        return;
      }
      if (!stream.accumulated || stream.accumulated === stream.flushed) return;
      const text = stream.accumulated;
      stream.flushed = text;
      updateThreadMessages(stream.threadId, (messages) =>
        messages.map((message) =>
          message.id === stream.messageId ? { ...message, content: text } : message,
        ),
      );
    },
    [updateThreadMessages],
  );

  const scheduleFlush = useCallback(() => {
    const stream = streamRef.current;
    if (!stream || stream.frame != null) return;
    stream.frame = requestAnimationFrame(() => {
      const current = streamRef.current;
      if (!current) return;
      current.frame = null;
      flushStream();
    });
  }, [flushStream]);

  const finishAssistant = useCallback(
    (
      threadId: string,
      messageId: string,
      patch: Partial<ChatMessage>,
      removeIfEmpty = false,
    ) => {
      updateThreadMessages(threadId, (messages) => {
        const target = messages.find((message) => message.id === messageId);
        if (!target) return messages;
        if (removeIfEmpty && !target.content.trim() && !patch.content?.trim()) {
          return messages.filter((message) => message.id !== messageId);
        }
        return messages.map((message) =>
          message.id === messageId ? { ...message, ...patch } : message,
        );
      });
    },
    [updateThreadMessages],
  );

  const performRequest = useCallback(
    async (args: {
      threadId: string;
      history: ChatMessage[];
      messageText: string;
      attachments?: ChatAttachmentInput[];
      model?: string;
    }) => {
      const { threadId, history, messageText, attachments, model: requestModel } = args;
      const assistantId = createId();
      setError(null);
      setIsSending(true);

      setState((prev) => ({
        ...prev,
        threads: prev.threads.map((thread) =>
          thread.id === threadId
            ? {
                ...thread,
                updatedAt: Date.now(),
                messages: [
                  ...thread.messages,
                  {
                    id: assistantId,
                    role: "assistant",
                    content: "",
                    createdAt: Date.now(),
                    status: "streaming",
                    model: requestModel,
                  },
                ],
              }
            : thread,
        ),
      }));

      streamRef.current = {
        threadId,
        messageId: assistantId,
        accumulated: "",
        flushed: "",
        frame: null,
      };

      const controller = new AbortController();
      abortRef.current = { controller, threadId, messageId: assistantId };

      try {
        const result = await sendChatMessage(
          {
            message: messageText,
            history: history.map(toHistoryMessage),
            context: cfg.context,
            model: requestModel,
            attachments,
          },
          {
            apiUrl: cfg.apiUrl,
            fetcher: cfg.fetcher,
            stream: cfg.stream,
          },
          {
            signal: controller.signal,
            onDelta: (delta) => {
              const stream = streamRef.current;
              if (!stream) return;
              stream.accumulated += delta;
              scheduleFlush();
            },
          },
        );

        flushStream(true);
        const finalContent = result.reply || streamRef.current?.accumulated || "";
        finishAssistant(threadId, assistantId, {
          content: finalContent,
          status: "complete",
          model: result.model ?? requestModel,
          error: undefined,
        });
        if (!isOpenRef.current || activeIdRef.current !== threadId) {
          setUnread((count) => count + 1);
        }
      } catch (caught) {
        const aborted =
          controller.signal.aborted ||
          (caught instanceof Error && caught.name === "AbortError");
        flushStream(true);
        if (aborted) {
          finishAssistant(
            threadId,
            assistantId,
            { status: "complete" },
            true,
          );
        } else {
          const message =
            caught instanceof Error && caught.message
              ? caught.message
              : cfg.labels.errorRetry;
          finishAssistant(threadId, assistantId, {
            status: "error",
            error: message,
          });
          setError(message);
          if (!isOpenRef.current || activeIdRef.current !== threadId) {
            setUnread((count) => count + 1);
          }
        }
      } finally {
        if (abortRef.current?.controller === controller) abortRef.current = null;
        if (streamRef.current?.messageId === assistantId) {
          if (streamRef.current.frame != null) {
            cancelAnimationFrame(streamRef.current.frame);
          }
          streamRef.current = null;
        }
        setIsSending(false);
      }
    },
    [
      cfg.apiUrl,
      cfg.context,
      cfg.fetcher,
      cfg.labels.errorRetry,
      cfg.stream,
      finishAssistant,
      flushStream,
      scheduleFlush,
    ],
  );

  const send = useCallback(
    async (textOverride?: string, attachments: ChatAttachmentInput[] = []) => {
      if (dispatchLockRef.current || isSendingRef.current) return;
      const content = (textOverride ?? input).trim();
      if (!content && !attachments.length) return;

      dispatchLockRef.current = true;
      try {
        const threadId = activeIdRef.current;
        const thread = stateRef.current.threads.find((item) => item.id === threadId);
        const currentMessages = thread
          ? withoutGreeting(thread.messages, cfg.greeting)
          : [];

        let attachmentText = "";
        if (attachments.length) {
          const textParts = await Promise.all(
            attachments
              .filter((attachment) => attachment.kind === "text")
              .map((attachment) => readAttachmentText(attachment.file)),
          );
          attachmentText = textParts.filter(Boolean).join("\n\n");
        }

        const userMessage: ChatMessage = {
          id: createId(),
          role: "user",
          content,
          createdAt: Date.now(),
          status: "complete",
          attachments: attachments.length
            ? attachments.map((attachment) => ({
                id: attachment.id,
                name: attachment.name,
                mimeType: attachment.mimeType,
                size: attachment.size,
                kind: attachment.kind,
                previewUrl: attachment.previewUrl,
              }))
            : undefined,
          attachmentText: attachmentText || undefined,
        };

        if (attachments.length) {
          pendingFilesRef.current.set(userMessage.id, attachments);
        }

        setState((prev) => ({
          ...prev,
          threads: prev.threads.map((item) =>
            item.id === threadId
              ? {
                  ...item,
                  messages: [...currentMessages, userMessage],
                  updatedAt: Date.now(),
                  title: item.titleEdited
                    ? item.title
                    : threadTitle([...currentMessages, userMessage], item.title),
                }
              : item,
          ),
          drafts: { ...prev.drafts, [threadId]: "" },
        }));

        await performRequest({
          threadId,
          history: currentMessages,
          messageText: content,
          attachments,
          model,
        });
      } finally {
        dispatchLockRef.current = false;
      }
    },
    [cfg.greeting, input, model, performRequest],
  );

  const stop = useCallback(() => {
    const current = abortRef.current;
    if (!current) return;
    current.controller.abort();
    showNotice(cfg.labels.stopped);
  }, [cfg.labels.stopped, showNotice]);

  const regenerate = useCallback(async () => {
    if (isSendingRef.current) return;
    const threadId = activeIdRef.current;
    const thread = stateRef.current.threads.find((item) => item.id === threadId);
    if (!thread) return;
    const threadMessages = withoutGreeting(thread.messages, cfg.greeting);
    let lastUserIndex = -1;
    for (let index = threadMessages.length - 1; index >= 0; index -= 1) {
      if (threadMessages[index].role === "user") {
        lastUserIndex = index;
        break;
      }
    }
    if (lastUserIndex < 0) return;

    const history = threadMessages.slice(0, lastUserIndex);
    const lastUser = threadMessages[lastUserIndex];
    const files = pendingFilesRef.current.get(lastUser.id);
    const messageText = files?.length
      ? lastUser.content
      : lastUser.attachmentText
        ? `${lastUser.content}\n\n[Attached file content]\n${lastUser.attachmentText}`
        : lastUser.content;

    setState((prev) => ({
      ...prev,
      threads: prev.threads.map((item) =>
        item.id === threadId
          ? { ...item, messages: [...history, lastUser], updatedAt: Date.now() }
          : item,
      ),
    }));

    await performRequest({
      threadId,
      history,
      messageText,
      attachments: files,
      model,
    });
  }, [cfg.greeting, model, performRequest]);

  const retry = useCallback(
    async (messageId: string) => {
      if (isSendingRef.current) return;
      const threadId = activeIdRef.current;
      const thread = stateRef.current.threads.find((item) => item.id === threadId);
      if (!thread) return;
      const threadMessages = withoutGreeting(thread.messages, cfg.greeting);
      const targetIndex = threadMessages.findIndex((item) => item.id === messageId);
      if (targetIndex < 0) return;
      let userIndex = -1;
      for (let index = targetIndex; index >= 0; index -= 1) {
        if (threadMessages[index].role === "user") {
          userIndex = index;
          break;
        }
      }
      if (userIndex < 0) return;
      const history = threadMessages.slice(0, userIndex);
      const userMessage = threadMessages[userIndex];
      const files = pendingFilesRef.current.get(userMessage.id);
      const messageText = files?.length
        ? userMessage.content
        : userMessage.attachmentText
          ? `${userMessage.content}\n\n[Attached file content]\n${userMessage.attachmentText}`
          : userMessage.content;

      setState((prev) => ({
        ...prev,
        threads: prev.threads.map((item) =>
          item.id === threadId
            ? { ...item, messages: [...history, userMessage], updatedAt: Date.now() }
            : item,
        ),
      }));

      await performRequest({
        threadId,
        history,
        messageText,
        attachments: files,
        model,
      });
    },
    [cfg.greeting, model, performRequest],
  );

  const editMessage = useCallback(
    async (messageId: string, text: string) => {
      if (isSendingRef.current) return;
      const nextText = text.trim();
      if (!nextText) return;
      const threadId = activeIdRef.current;
      const thread = stateRef.current.threads.find((item) => item.id === threadId);
      if (!thread) return;
      const threadMessages = withoutGreeting(thread.messages, cfg.greeting);
      const index = threadMessages.findIndex((item) => item.id === messageId);
      if (index < 0) return;
      const target = threadMessages[index];

      if (target.role === "assistant") {
        updateThreadMessages(threadId, (items) =>
          items.map((item) =>
            item.id === messageId
              ? { ...item, content: nextText, edited: true, status: "complete" }
              : item,
          ),
        );
        showNotice(cfg.labels.messageUpdated);
        return;
      }

      const history = threadMessages.slice(0, index);
      const edited: ChatMessage = {
        ...target,
        content: nextText,
        edited: true,
        status: "complete",
        feedback: null,
      };
      const files = pendingFilesRef.current.get(target.id);
      const messageText = files?.length
        ? nextText
        : target.attachmentText
          ? `${nextText}\n\n[Attached file content]\n${target.attachmentText}`
          : nextText;

      setState((prev) => ({
        ...prev,
        threads: prev.threads.map((item) =>
          item.id === threadId
            ? {
                ...item,
                messages: [...history, edited],
                updatedAt: Date.now(),
                title: item.titleEdited
                  ? item.title
                  : threadTitle([...history, edited], item.title),
              }
            : item,
        ),
      }));

      await performRequest({
        threadId,
        history,
        messageText,
        attachments: files,
        model,
      });
    },
    [
      cfg.greeting,
      cfg.labels.messageUpdated,
      model,
      performRequest,
      showNotice,
      updateThreadMessages,
    ],
  );

  const revokeAttachments = useCallback((messages: ChatMessage[]) => {
    for (const message of messages) {
      for (const attachment of message.attachments ?? []) {
        revokeAttachmentPreview(attachment);
      }
      for (const attachment of pendingFilesRef.current.get(message.id) ?? []) {
        revokeAttachmentPreview(attachment);
      }
    }
  }, []);

  const deleteMessage = useCallback(
    (messageId: string) => {
      const threadId = activeIdRef.current;
      const thread = stateRef.current.threads.find(
        (item) => item.id === threadId,
      );
      if (!thread) return;

      const targetIndex = thread.messages.findIndex(
        (item) => item.id === messageId,
      );
      if (targetIndex < 0) return;

      const target = thread.messages[targetIndex];
      const idsToDelete = new Set([messageId]);

      // A user message owns the assistant reply immediately following it.
      // Remove that reply as well, but never cross into the next user turn.
      if (target.role === "user") {
        for (let index = targetIndex + 1; index < thread.messages.length; index += 1) {
          const message = thread.messages[index];
          if (message.role === "user") break;
          if (message.role === "assistant") {
            idsToDelete.add(message.id);
            break;
          }
        }
      }

      const deletedMessages = thread.messages.filter((item) =>
        idsToDelete.has(item.id),
      );

      // If the deleted turn is currently generating a response, stop the
      // request so its assistant message cannot reappear after deletion.
      if (
        abortRef.current?.threadId === threadId &&
        deletedMessages.some((item) => item.id === abortRef.current?.messageId)
      ) {
        abortRef.current.controller.abort();
      }

      revokeAttachments(deletedMessages);
      for (const id of idsToDelete) pendingFilesRef.current.delete(id);

      const remainingMessages = thread.messages.filter(
        (item) => !idsToDelete.has(item.id),
      );
      const hasRemainingPrompt = remainingMessages.some(
        (item) => item.role === "user",
      );

      if (!hasRemainingPrompt) {
        // Once the last user prompt is removed, remove the conversation itself
        // instead of leaving an empty or assistant-only chat in the sidebar.
        revokeAttachments(remainingMessages);
        for (const item of remainingMessages) {
          pendingFilesRef.current.delete(item.id);
        }
        setState((prev) => {
          const threads = prev.threads.filter((item) => item.id !== threadId);
          const fresh = makeThread(cfg.greeting);
          const nextThreads = threads.length ? threads : [fresh];
          const activeId =
            prev.activeId === threadId
              ? (threads[0]?.id ?? fresh.id)
              : prev.activeId;
          return {
            ...prev,
            threads: nextThreads,
            activeId,
            drafts: Object.fromEntries(
              Object.entries(prev.drafts).filter(([id]) => id !== threadId),
            ),
          };
        });
        return;
      }

      updateThreadMessages(threadId, (items) =>
        items.filter((item) => !idsToDelete.has(item.id)),
      );
    },
    [cfg.greeting, revokeAttachments, updateThreadMessages],
  );

  const setFeedback = useCallback(
    (messageId: string, value: ChatFeedback | null) => {
      const thread = stateRef.current.threads.find(
        (item) => item.id === activeIdRef.current,
      );
      const target = thread?.messages.find((item) => item.id === messageId);
      if (thread && target) {
        cfg.onFeedback?.({ ...target, feedback: value }, value, thread);
      }
      updateThreadMessages(activeIdRef.current, (items) =>
        items.map((item) =>
          item.id === messageId ? { ...item, feedback: value } : item,
        ),
      );
    },
    [cfg, updateThreadMessages],
  );

  const startNewChat = useCallback(() => {
    setError(null);
    setState((prev) => {
      const current = prev.threads.find((item) => item.id === prev.activeId);
      const hasUserMessage = current
        ? withoutGreeting(current.messages, cfg.greeting).some(
            (message) => message.role === "user",
          )
        : false;
      if (current && !hasUserMessage) {
        return {
          ...prev,
          threads: prev.threads.map((item) =>
            item.id === current.id
              ? {
                  ...item,
                  messages: [makeGreeting(cfg.greeting)],
                  title: "New chat",
                  titleEdited: false,
                  updatedAt: Date.now(),
                }
              : item,
          ),
          drafts: { ...prev.drafts, [current.id]: "" },
        };
      }
      const fresh = makeThread(cfg.greeting);
      return {
        ...prev,
        threads: [fresh, ...prev.threads].slice(0, MAX_THREADS),
        activeId: fresh.id,
        drafts: { ...prev.drafts, [fresh.id]: "" },
      };
    });
    showNotice(cfg.labels.startedNewChat);
  }, [cfg.greeting, cfg.labels.startedNewChat, showNotice]);

  const openThread = useCallback((id: string) => {
    setError(null);
    setState((prev) => ({ ...prev, activeId: id }));
  }, []);

  const deleteThread = useCallback(
    (id: string) => {
      if (abortRef.current?.threadId === id) abortRef.current.controller.abort();
      const thread = stateRef.current.threads.find((item) => item.id === id);
      if (thread) revokeAttachments(thread.messages);
      for (const message of thread?.messages ?? []) {
        pendingFilesRef.current.delete(message.id);
      }
      setState((prev) => {
        let threads = prev.threads.filter((item) => item.id !== id);
        if (!threads.length) threads = [makeThread(cfg.greeting)];
        const activeId =
          prev.activeId === id ? threads[0].id : prev.activeId;
        const drafts = { ...prev.drafts };
        delete drafts[id];
        return { ...prev, threads, activeId, drafts };
      });
      showNotice(cfg.labels.chatDeleted);
    },
    [cfg.greeting, cfg.labels.chatDeleted, revokeAttachments, showNotice],
  );

  const renameThread = useCallback(
    (id: string, title: string) => {
      const nextTitle = title.trim() || "New chat";
      setState((prev) => ({
        ...prev,
        threads: prev.threads.map((thread) =>
          thread.id === id
            ? {
                ...thread,
                title: nextTitle,
                titleEdited: true,
                updatedAt: Date.now(),
              }
            : thread,
        ),
      }));
      showNotice(cfg.labels.chatRenamed);
    },
    [cfg.labels.chatRenamed, showNotice],
  );

  const pinThread = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        threads: prev.threads.map((thread) =>
          thread.id === id
            ? { ...thread, pinned: !thread.pinned, updatedAt: Date.now() }
            : thread,
        ),
      }));
    },
    [],
  );

  const duplicateThread = useCallback(
    (id: string) => {
      const source = stateRef.current.threads.find((thread) => thread.id === id);
      if (!source) return;
      const copy = cloneThread(source);
      setState((prev) => ({
        ...prev,
        threads: [copy, ...prev.threads].slice(0, MAX_THREADS),
        activeId: copy.id,
        drafts: { ...prev.drafts, [copy.id]: "" },
      }));
      showNotice(cfg.labels.chatDuplicated);
    },
    [cfg.labels.chatDuplicated, showNotice],
  );

  const clearActiveChat = useCallback(() => {
    const threadId = activeIdRef.current;
    const thread = stateRef.current.threads.find((item) => item.id === threadId);
    if (thread) revokeAttachments(thread.messages);
    for (const message of thread?.messages ?? []) {
      pendingFilesRef.current.delete(message.id);
    }
    if (abortRef.current?.threadId === threadId) abortRef.current.controller.abort();
    setError(null);
    setState((prev) => ({
      ...prev,
      threads: prev.threads.map((item) =>
        item.id === threadId
          ? {
              ...item,
              messages: [makeGreeting(cfg.greeting)],
              title: "New chat",
              titleEdited: false,
              updatedAt: Date.now(),
            }
          : item,
      ),
      drafts: { ...prev.drafts, [threadId]: "" },
    }));
    showNotice(cfg.labels.chatCleared);
  }, [cfg.greeting, cfg.labels.chatCleared, revokeAttachments, showNotice]);

  const deleteAllThreads = useCallback(() => {
    if (abortRef.current) abortRef.current.controller.abort();
    for (const thread of stateRef.current.threads) {
      revokeAttachments(thread.messages);
    }
    pendingFilesRef.current.clear();
    const fresh = makeThread(cfg.greeting);
    setError(null);
    setState({
      threads: [fresh],
      activeId: fresh.id,
      drafts: {},
      model: stateRef.current.model,
    });
    showNotice(cfg.labels.allChatsDeleted);
  }, [cfg.greeting, cfg.labels.allChatsDeleted, revokeAttachments, showNotice]);

  const exportActiveChat = useCallback(() => {
    const thread = stateRef.current.threads.find(
      (item) => item.id === activeIdRef.current,
    );
    if (!thread) return;
    const filename =
      thread.title.replace(/[^a-z0-9-_]+/gi, "-").slice(0, 40) || "chat";
    downloadText(`${filename}.md`, toExportText(thread), "text/markdown;charset=utf-8");
    showNotice(cfg.labels.chatExported);
  }, [cfg.labels.chatExported, showNotice]);

  const attachmentFromFile = useCallback(
    (file: File) => createAttachmentInput(file),
    [],
  );

  const messageAttachments = useCallback(
    (message: ChatMessage) => message.attachments ?? [],
    [],
  );

  // Load the model list from the backend when a config array was not supplied.
  useEffect(() => {
    if (cfg.models === false) {
      setModels([]);
      return;
    }
    if (Array.isArray(cfg.models)) {
      setModels(cfg.models);
      return;
    }
    if (!cfg.modelsUrl) {
      setModels([]);
      return;
    }
    const controller = new AbortController();
    let alive = true;
    loadChatModels(cfg.modelsUrl, { signal: controller.signal })
      .then((list) => {
        if (alive) setModels(list);
      })
      .catch(() => {
        if (alive) setModels([]);
      });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [cfg.models, cfg.modelsUrl]);

  // Keep the selected model valid as the list arrives or changes.
  useEffect(() => {
    if (!models.length) return;
    setState((prev) => {
      const current = prev.model ?? cfg.defaultModel;
      if (current && models.some((item) => item.id === current)) return prev;
      const fallback =
        cfg.defaultModel && models.some((item) => item.id === cfg.defaultModel)
          ? cfg.defaultModel
          : models[0].id;
      if (prev.model === fallback) return prev;
      return { ...prev, model: fallback };
    });
  }, [cfg.defaultModel, models]);

  // Persist conversations with a short debounce. Streaming deltas update state
  // frequently, so writing on every delta would be wasteful.
  useEffect(() => {
    if (!cfg.threadsStorageKey) return;
    const timer = window.setTimeout(() => {
      const result = saveThreads(storage, cfg.threadsStorageKey, stateRef.current);
      if (!result.ok && !storageWarnedRef.current) {
        storageWarnedRef.current = true;
        showNotice(cfg.labels.storageFull);
      }
    }, SAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [cfg.labels.storageFull, cfg.threadsStorageKey, showNotice, state, storage]);

  useEffect(() => {
    return () => {
      if (cfg.threadsStorageKey) {
        saveThreads(storage, cfg.threadsStorageKey, stateRef.current);
      }
    };
  }, [cfg.threadsStorageKey, storage]);

  useEffect(() => {
    return () => {
      abortRef.current?.controller.abort();
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      if (streamRef.current?.frame != null) {
        cancelAnimationFrame(streamRef.current.frame);
      }
    };
  }, []);

  return {
    threads: state.threads,
    threadGroups,
    activeThread,
    activeId: state.activeId,
    messages,
    isSending,
    error,
    notice,
    unread,
    input,
    model,
    models,
    canRegenerate,
    setInput,
    setModel,
    clearError: () => setError(null),
    showNotice,
    resetUnread,
    send,
    stop,
    retry,
    regenerate,
    editMessage,
    deleteMessage,
    setFeedback,
    startNewChat,
    openThread,
    deleteThread,
    renameThread,
    pinThread,
    duplicateThread,
    clearActiveChat,
    deleteAllThreads,
    exportActiveChat,
    attachmentFromFile,
    messageAttachments,
  };
}
