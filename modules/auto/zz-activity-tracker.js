/**
 * 🔱 MUSASHI BOT · modules/auto/activity-tracker.js
 * يسجّل إحصائيات النشاط والأوامر للوحة المالك، ويحتسب التفاعل الحقيقي غير المكرر لمهام المجموعة.
 * ملاحظة: يعمل بعد فلاتر الحماية (اسمه يبدأ بحرف a بعد anti-spam/anti-link؟ نسميه zz-activity-tracker حتى يعمل بعد كل فلاتر الحماية!).
 */
import { extractMessageText } from "./anti-link.js";
import { parseFlexibleCommand } from "../../core/normalizeArabic.js";
import { trackMessageActivity, trackCommandUsage } from "../../core/analytics.js";
import { recordGenuineActivity } from "../../core/quests.js";
import { isFeatureEnabled } from "../../core/features.js";
import { noteGroupActivity } from "../../core/groupWeeklyStats.js";

export default async function before(m) {
  if (!m || m.isBaileys || m.fromMe) return false;
  if (m.__musashiSpamBlocked) return false;

  const text = extractMessageText(m);
  trackMessageActivity({
    chatId: m.chat || "",
    sender: m.sender || "",
    isGroup: Boolean(m.isGroup),
  });

  if (m.isGroup) {
    noteGroupActivity(m.chat, { sender: m.sender, isCommand: false });
  }

  const parsed = parseFlexibleCommand(text);
  if (parsed?.command) {
    trackCommandUsage(parsed.command);
  } else if (m.isGroup && m.sender && isFeatureEnabled("quests", { chatId: m.chat, isGroup: true })) {
    recordGenuineActivity(m.sender, m.chat, text, { isSpam: false });
  }

  return false;
}
