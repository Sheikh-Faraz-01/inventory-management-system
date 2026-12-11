import { Router } from "express";
import { generateReply } from "../chatbot/service.js";

const router = Router();

function normalizeHistory(value) {
  if (!Array.isArray(value)) return undefined;
  const history = [];
  for (const item of value) {
    if (!item || (item.role !== "user" && item.role !== "assistant")) continue;
    if (typeof item.content !== "string") continue;
    const content = item.content.trim();
    if (!content) continue;
    history.push({ role: item.role, content: content.slice(0, 2000) });
    if (history.length >= 20) break;
  }
  return history.length ? history : undefined;
}

router.post("/", async (req, res, next) => {
  try {
    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";

    if (!message) {
      res.status(400).json({ success: false, message: "A message is required." });
      return;
    }

    if (message.length > 2000) {
      res.status(400).json({ success: false, message: "Message is too long (max 2000 characters)." });
      return;
    }

    const history = normalizeHistory(req.body?.history);
    const context =
      req.body?.context && typeof req.body.context === "object" && !Array.isArray(req.body.context)
        ? req.body.context
        : undefined;

    const result = await generateReply({ message, history, context });

    res.json({ success: true, reply: result.reply });
  } catch (error) {
    next(error);
  }
});

export default router;
