# Chatbot service (portable core)

The chatbot currently uses a built-in generic demo provider. It does not call
Gemini, OpenAI, or any external AI API. No provider API key is required.

## Current behavior

- Every request receives the same canned demo response.
- The response is streamed through the existing SSE transport.
- The frontend widget and chat API routes remain unchanged.
- Attachments and conversation history are accepted by the API but are not
  interpreted by the generic provider.

## Re-enabling an AI provider later

Provider adapters are retained in `service.js`. To re-enable an AI provider,
update `resolveProviderFromEnv()` to select the desired provider and configure
its backend environment variables. Keep all API keys in `backend/.env`, never
in frontend variables or committed files.

## HTTP behavior

`POST /api/chat` accepts JSON or multipart form data. The route supports
streaming responses using server-sent events (SSE), and
`GET /api/chat/models` returns an empty list while the generic provider is
active.
