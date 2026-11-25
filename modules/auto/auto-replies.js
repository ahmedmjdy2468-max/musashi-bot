/**
 * 🔱 MUSASHI BOT · modules/auto/auto-replies.js
 * تنفيذ الردود التلقائية المخصصة لكل مجموعة (مقيدة بمفتاح الميزة autoreplies وتبريد 8 ثوانٍ لمنع الإغراق).
 */
import { isFeatureEnabled } from "../../core/features.js";
import { parseFlexibleCommand } from "../../core/normalizeArabic.js";
import { matchGroupAutoReply } from "../../core/groupTools.js";

export default async function before(m, { bot } = {}) {
  if (!m?.isGroup || m?.isBaileys || m?.fromMe || m?.__musashiSpamBlocked) return false;
  if (bot?.isSubBot) return false;
  if (!isFeatureEnabled("autoreplies", { chatId: m.chat, isGroup: true })) return false;

  const text = String(m.text || m.body || "").trim();
  if (!text || parseFlexibleCommand(text)) return false;

  const matched = matchGroupAutoReply(m.chat, text);
  if (!matched) return false;

  await m.reply(matched.response);
  return true;
}
