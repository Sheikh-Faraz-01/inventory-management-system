import { Router } from "express";
import multer from "multer";
import {
  ChatProviderError,
  getChatService,
} from "../chatbot/service.js";

const router = Router();

const MAX_MESSAGE_LENGTH = 2000;
const MAX_HISTORY_ITEMS = 20;
const MAX_ATTACHMENT_CHARS = 100_000;
const MAX_FILES = 5;
const MAX_FILE_SIZE = 10 * 1024 * 1024;

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const TEXT_EXTENSION = /\.(txt|md|markdown|csv|json|log|yml|yaml|xml|html?|css|js|jsx|ts|tsx|py|java|go|rs|sql|sh|env)$/i;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE, files: MAX_FILES },
});

function parseJsonField(value) {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function normalizeHistory(value) {
  if (!Array.isArray(value)) return undefined;
  const history = [];
  for (const item of value) {
    if (!item || (item.role !== "user" && item.role !== "assistant")) continue;
    if (typeof item.content !== "string") continue;
    const content = item.content.trim();
    if (!content) continue;
    history.push({ role: item.role, content: content.slice(0, 4000) });
    if (history.length >= MAX_HISTORY_ITEMS) break;
  }
  return history.length ? history : undefined;
}

function normalizeContext(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : undefined;
}

function normalizeFiles(files) {
  if (!Array.isArray(files) || files.length === 0) return undefined;
  return files.map((file) => {
    const name = file.originalname || "attachment";
    const mimeType = file.mimetype || "application/octet-stream";
    if (IMAGE_TYPES.has(mimeType)) {
      return {
        name,
        mimeType,
        size: file.size,
        kind: "image",
        dataUrl: `data:${mimeType};base64,${file.buffer.toString("base64")}`,
      };
    }
    if (mimeType.startsWith("text/") || TEXT_EXTENSION.test(name)) {
      return {
        name,
        mimeType,
        size: file.size,
        kind: "text",
        text: file.buffer.toString("utf8").slice(0, MAX_ATTACHMENT_CHARS),
      };
    }
    throw new ChatProviderError(
      `Unsupported attachment type: ${name}. Attach images or text-based files.`,
      { status: 400, code: "unsupported_attachment" },
    );
  });
}

function handleUpload(req, res, next) {
  upload.array("files", MAX_FILES)(req, res, (error) => {
    if (!error) {
      next();
      return;
    }
    let message = error.message || "Could not read the attachments.";
    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        message = `Each attachment must be ${Math.round(MAX_FILE_SIZE / (1024 * 1024))} MB or smaller.`;
      } else if (error.code === "LIMIT_FILE_COUNT" || error.code === "LIMIT_UNEXPECTED_FILE") {
        message = `You can attach up to ${MAX_FILES} files.`;
      }
    }
    res.status(400).json({ success: false, message });
  });
}

function errorStatus(error) {
  if (Number.isInteger(error?.status) && error.status >= 400 && error.status < 600) {
    return error.status;
  }
  return 500;
}

function sendError(res, error, fallback = "The chat request failed.") {
  const status = errorStatus(error);
  const message = error?.message || fallback;
  if (!res.headersSent) {
    res.status(status).json({ success: false, message });
  } else if (!res.writableEnded) {
    res.end();
  }
}

function writeSse(res, event, data) {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

async function streamReply(req, res, input) {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.on("close", onClose);

  const heartbeat = setInterval(() => {
    if (!res.writableEnded) res.write(": ping\n\n");
  }, 15_000);

  let reply = "";
  let model;
  let usage;

  try {
    writeSse(res, "start", { ok: true });
    for await (const chunk of getChatService().streamReply(input, {
      signal: controller.signal,
    })) {
      if (controller.signal.aborted) break;
      if (typeof chunk?.model === "string") model = chunk.model;
      if (chunk?.usage) usage = chunk.usage;
      if (typeof chunk?.delta === "string" && chunk.delta) {
        reply += chunk.delta;
        writeSse(res, "delta", { delta: chunk.delta });
      }
      if (chunk?.done) break;
    }

    if (!controller.signal.aborted) {
      writeSse(res, "done", { reply, model, usage });
      if (!res.writableEnded) {
        res.write("data: [DONE]\n\n");
        res.end();
      }
    }
  } catch (error) {
    if (controller.signal.aborted) return;
    console.error("[chatbot] stream error:", error);
    if (!res.headersSent) {
      sendError(res, error);
      return;
    }
    writeSse(res, "error", { message: error?.message || "The chat stream failed." });
    if (!res.writableEnded) res.end();
  } finally {
    clearInterval(heartbeat);
    res.removeListener("close", onClose);
  }
}

router.get("/models", (_req, res) => {
  try {
    res.json({ success: true, models: getChatService().listModels() });
  } catch (error) {
    sendError(res, error, "Could not list chat models.");
  }
});

router.post("/", handleUpload, async (req, res) => {
  try {
    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";

    if (!message && (!req.files || req.files.length === 0)) {
      res.status(400).json({ success: false, message: "A message or attachment is required." });
      return;
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
      res.status(400).json({
        success: false,
        message: `Message is too long (max ${MAX_MESSAGE_LENGTH} characters).`,
      });
      return;
    }

    const history = normalizeHistory(parseJsonField(req.body?.history));
    const context = normalizeContext(parseJsonField(req.body?.context));
    const model = typeof req.body?.model === "string" ? req.body.model.trim() : undefined;
    const attachments = normalizeFiles(req.files);
    const requestedStream =
      req.body?.stream === true ||
      req.body?.stream === "true" ||
      req.body?.stream === "1" ||
      (req.get("accept") || "").includes("text/event-stream");

    const input = {
      message,
      history,
      context,
      model: model || undefined,
      attachments,
    };

    if (requestedStream) {
      await streamReply(req, res, input);
      return;
    }

    const result = await getChatService().generateReply(input);
    res.json({
      success: true,
      reply: result.reply,
      model: result.model,
      usage: result.usage,
    });
  } catch (error) {
    sendError(res, error);
  }
});

export default router;
