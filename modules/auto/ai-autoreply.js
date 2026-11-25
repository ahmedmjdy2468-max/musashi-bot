/**
 * 🔱 MUSASHI BOT · modules/auto/ai-autoreply.js
 * رد تلقائي اختياري بالذكاء الاصطناعي للمجموعات المفعّل فيها ai_autoreply فقط.
 * - متوقف افتراضياً في جميع المجموعات.
 * - لا يرد إلا عند الرد على رسالة البوت أو ذكر كلمة "موساشي" (مع استبعاد الأوامر).
 * - محمي بحدود الاستخدام ومنع الرد المتكرر على الرسالة نفسها.
 */
import { isFeatureEnabled } from "../../core/features.js";
import { parseFlexibleCommand } from "../../core/normalizeArabic.js";
import { addToMemory, buildContext, checkAiRateLimit } from "../../lib/aiMemory.js";
import { askAiWithFallback } from "../../lib/apiHelper.js";

export default async function before(m, { conn, bot } = {}) {
  if (!m?.isGroup || m?.isBaileys || m?.fromMe || m?.__musashiSpamBlocked) return false;
  if (bot?.isSubBot) return false;
  if (!isFeatureEnabled("ai_autoreply", { chatId: m.chat, isGroup: true })) return false;

  const text = String(m.text || m.body || "").trim();
  if (!text || text.length < 3 || parseFlexibleCommand(text)) return false;

  const botNum = String(conn?.user?.id || "").split(":")[0].split("@")[0];
  const quotedFromBot = Boolean(m.quoted?.fromMe || (botNum && String(m.quoted?.sender || "").startsWith(botNum)));
  const calledByName = /(?:^|\s)(?:موساشي|musashi)(?:\s|$|[؟?!.,،])/i.test(text);
  if (!quotedFromBot && !calledByName) return false;

  const rate = checkAiRateLimit({
    userId: m.sender,
    chatId: m.chat,
    isGroup: true,
    isOwner: Boolean(m.isOwner),
    msgId: m?.key?.id || m?.id || "",
  });
  if (!rate.allowed) return false;

  try {
    addToMemory(m.sender, "user", text);
    const context = buildContext(m.sender, 4);
    const prompt = context ? `سياق المحادثة:\n${context}\n\nالرسالة: ${text}` : text;
    const reply = await askAiWithFallback(
      prompt,
      "أنت MUSASHI BOT، مساعد عربي مختصر ومحترم داخل مجموعة واتساب. أجب بإيجاز ووضوح."
    );
    if (reply) {
      addToMemory(m.sender, "assistant", reply);
      await m.reply(reply);
      return true;
    }
  } catch {}
  return false;
}
