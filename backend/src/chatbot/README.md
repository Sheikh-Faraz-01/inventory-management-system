# Chatbot service (portable core)

Provider-based reply generation used by `POST /api/chat`. The HTTP route and
the frontend widget do not know which AI vendor is used.

## Files

- `service.js` — provider selection, input normalization, generic provider,
  OpenAI-compatible provider, and the `createChatService` / `getChatService`
  helpers.
- `../routes/chat.js` — Express route: JSON, SSE streaming, multipart
  attachments, abort handling, and `GET /models`.

## Provider contract

```js
{
  id: "provider-id",
  listModels(): Array<{ id, label }>,
  complete(input, { signal }): Promise<{ reply, model?, usage? }>,
  stream(input, { signal }): AsyncIterable<{
    delta?, model?, usage?, done?
  }>,
}
```

Input passed to providers:

```js
{
  message: "Current turn",
  history: [{ role: "user" | "assistant", content: "Prior turn" }],
  context: { page: "catalog" },
  model: "gpt-4o-mini",
  attachments: [{
    name,
    mimeType,
    size?,
    kind: "image" | "text",
    text?,      // text attachments
    dataUrl?,   // image attachments
  }],
}
```

`prepareInput` trims/normalizes the request, limits history to 20 turns, and
removes a duplicated current message if a client also placed it at the end of
`history`.

## Selecting a provider

Set `CHAT_PROVIDER` to one of:

- `generic` (default) — streams a canned demo reply, no credentials required.
- `openai` / `openai-compatible` — uses an OpenAI-compatible chat completions
  endpoint. Requires `OPENAI_API_KEY`; if it is missing, the service logs a
  warning and falls back to `generic`.

| Variable | Default | Purpose |
|---|---|---|
| `OPENAI_API_KEY` | — | Bearer token. Required for the OpenAI provider. |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | Provider base URL. |
| `OPENAI_MODEL` | `gpt-4o-mini` | Default model. |
| `CHAT_MODELS` | `OPENAI_MODEL` | Comma-separated model IDs exposed to the picker. |
| `CHAT_SYSTEM_PROMPT` | built-in assistant prompt | System prompt. |

The provider only sends models listed in `CHAT_MODELS`; an unknown requested
model falls back to `OPENAI_MODEL`.

## Custom provider

```js
import { createChatService } from "./chatbot/service.js";

const service = createChatService({
  provider: {
    id: "custom",
    listModels: () => [{ id: "custom-1", label: "Custom" }],
    async complete(input) {
      return { reply: "…", model: "custom-1" };
    },
    async *stream(input) {
      yield { delta: "…" };
      yield { done: true };
    },
  },
});
```

Pass the service into the route (or call `getChatService()` from a replaced
default) to plug in another vendor without changing the HTTP contract.

## HTTP behavior

`POST /api/chat` accepts:

- JSON bodies, or multipart form data with a `files` field.
- Up to 5 attachments, 10 MB each. Images become data URLs; text-based files
  and common source extensions become UTF-8 text (100,000 characters each).
- `message` up to 2,000 characters.
- `stream: true` (or `Accept: text/event-stream`) to receive SSE.

SSE events: `start`, `delta`, `done`, `error`, followed by `data: [DONE]`.
A `: ping` comment is sent every 15 seconds. Client disconnects abort the
provider request.

`GET /api/chat/models` returns the active provider's model list (empty for the
generic provider).
## Gemini API setup

The chatbot supports Google Gemini through the backend provider adapter.

1. Copy `backend/.env.example` to `backend/.env` if you have not already created the local environment file.
2. Set `CHAT_PROVIDER=gemini`.
3. Set `GEMINI_API_KEY` to the key generated in Google AI Studio.
4. Keep the key only in `backend/.env`; never put it in frontend variables or commit it.
5. Restart the backend after changing environment variables.

The default model is `gemini-3.5-flash-lite`. Override it with `GEMINI_MODEL`; optionally set `CHAT_MODELS` to a comma-separated allowlist for the model selector. Streaming, conversation history, text attachments, and supported image attachments are handled by the existing chat transport.
