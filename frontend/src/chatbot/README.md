# Chatbot module (portable)

A self-contained React chat widget and client. Copy this folder into another
React + Tailwind project, render `<ChatWidget />`, and point it at any backend
that implements the chat contract (or pass a custom `fetcher`).

The widget is independent of the rest of the inventory app. It only imports
React, the markdown/syntax-highlighting packages, and its own files.

## Quick start

```tsx
import { ChatWidget } from "./chatbot";

export function App() {
  return (
    <ChatWidget
      config={{
        apiUrl: "https://example.com/api/chat",
        title: "Assistant",
        context: { product: "inventory" },
      }}
    />
  );
}
```

When `apiUrl` is omitted, the widget uses
`${import.meta.env.VITE_TENANT_API_URL}/chat` if that variable exists.

## Features

- Floating launcher, draggable/resizable panel, and fullscreen toggle.
- Conversation sidebar: search, grouped history, pin, rename, duplicate,
  delete, clear-all confirmation, and Markdown export.
- Streaming replies over SSE with stop, retry, regenerate, and edit-and-resend.
- JSON fallback for servers that do not stream.
- Markdown + GFM rendering with highlighted code blocks and copy buttons.
- Image and text-file attachments through the picker or drag-and-drop.
- Voice input through the browser Web Speech API.
- Optional model picker populated from `GET /chat/models` or `config.models`.
- Local thumbs up/down feedback hooks.
- Versioned `localStorage` with legacy thread migration and quota pruning.

## Configuration

All fields are optional. Existing integrations that only pass `apiUrl`,
`fetcher`, `title`, `greeting`, etc. keep working.

| Field | Default | Purpose |
|---|---|---|
| `apiUrl` | `${VITE_TENANT_API_URL}/chat` | Chat endpoint URL. |
| `fetcher` | — | Custom transport. When provided, model auto-discovery and streaming are skipped. |
| `title` / `subtitle` / `placeholder` / `greeting` | built-in copy | Header and empty-state text. |
| `context` | — | JSON object sent with each request. |
| `defaultOpen` | `false` | Open the panel on first render. |
| `layout` | `"panel"` | `"fullscreen"` opens the widget fullscreen. |
| `theme` | `"inherit"` | `"light"`, `"dark"`, or inherit from `document.documentElement`. |
| `stream` | `true` | Request SSE; set `false` to force JSON. |
| `models` | auto-discover | Array of `{ id, label }`, or `false` to hide the picker and skip discovery. |
| `modelsUrl` | `${apiUrl}/models` | Override the model-list endpoint. |
| `defaultModel` | provider default | Initial selected model. |
| `suggestedPrompts` | built-in cards | Empty-state prompt cards. |
| `voice` | enabled when supported | `false`, or `{ enabled, language }`. |
| `attachments` | 5 files / 10 MB | `false`, or `{ maxFiles, maxFileSize, accept }`. |
| `onFeedback` | — | `(message, value, thread) => void`; `value` is `"up"`, `"down"`, or `null`. |
| `onTitleChange` | — | Called when a thread title is generated or renamed. |
| `labels` | English defaults | Partial overrides for every UI string. |
| `renderMarkdown` | built-in renderer | Replace assistant markdown rendering. |
| `storage` | `localStorage` | Custom `ChatStorage` implementation. |
| `storageNamespace` | `"chatbot"` | Prefix for storage keys. |
| `storageKey` | `${namespace}.widget.rect` | Panel position key. Set `""`/`null` to disable. |
| `threadsStorageKey` | `${namespace}.threads` | Thread history key. Set `""`/`null` to disable. |

## Storage

Two keys are used by default:

- `chatbot.widget.rect` — panel position and size.
- `chatbot.threads` — versioned thread history (`version: 2`).

Older version-1 thread arrays are read and migrated automatically. Saving
strips transient blob preview URLs, keeps attachment text, and caps history at
50 threads / 200 messages per thread. If the browser quota is exceeded, older
threads are pruned before retrying.

## Backend contract

`POST <apiUrl>` accepts either JSON or multipart form data:

```json
{
  "message": "Current turn",
  "history": [{ "role": "user", "content": "Prior turn" }],
  "context": { "page": "catalog" },
  "model": "gpt-4o-mini",
  "stream": true
}
```

The current message must be sent as `message`; send only prior turns in
`history` (the widget already does this).

Responses may be:

- JSON: `{ "success": true, "reply": "…", "model": "…" }`
- SSE: `start`, `delta`, `done`, and `error` events, ending with `data: [DONE]`.
- Multipart attachments use the `files` field, with JSON fields sent as form
  fields.

`GET <modelsUrl>` returns `{ "success": true, "models": [{ "id", "label" }] }`.

## Package exports

```ts
import {
  ChatWidget,
  sendChatMessage,
  fetchChatModels,
  loadChatModels,
  resolveChatConfig,
  createId,
  useChat,
  loadThreads,
  saveThreads,
  resolveStorage,
  memoryStorage,
} from "./chatbot";
```

All previous exports and types remain available. New exports are additive.

## Styling

The widget uses Tailwind utilities plus a small `--cb-*` CSS variable layer in
`chatbot-theme.css`. Override those variables on `.cb-root` or
`[data-cb-theme]` to match a host product without rewriting component classes.
