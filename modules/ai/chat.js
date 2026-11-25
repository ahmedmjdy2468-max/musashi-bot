import { askAiWithFallback } from "../../lib/apiHelper.js";
import { IDENTITY } from "../../core/theme.js";
import { addToMemory, buildContext, checkAiRateLimit } from "../../lib/aiMemory.js";
import { getSmartErrorMessage } from "./assistant.js";

const handler = async (m, { text }) => {
  if (!text) return m.reply([
    "╭─┈─┈─⟞ 🤖 الذكاء الاصطناعي ⟝─┈─┈─╮",
    "┃ اكتب سؤالك أو رسالتك بعد الأمر.",
    "┃ مثال: *.بوت كيف أتعلم البرمجة؟*",
    "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
  ].join("\n"));

  const rate = checkAiRateLimit({
    userId: m.sender,
    chatId: m.chat,
    isGroup: Boolean(m.isGroup),
    isOwner: Boolean(m.isOwner),
    msgId: m?.key?.id || m?.id || "",
  });
  if (!rate.allowed) {
    if (rate.duplicate) return;
    return m.reply(rate.reason);
  }
  try {
    await m.react?.("⏳");

    const senderId = m.sender || "";
    addToMemory(senderId, "user", text.trim());

    const context = buildContext(senderId, 6);
    const fullPrompt = context
        ? `سياق المحادثة السابقة:\n${context}\n\nسؤال المستخدم الحالي: ${text.trim()}`
        : text.trim();

    const res = await askAiWithFallback(fullPrompt);
    addToMemory(senderId, "assistant", res);

    await m.reply(res);
    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/ai/chat.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  }
};

handler.usage = ["بوت"];
handler.category = "ai";
handler.command = ["بوت"];


handler.desc = "محادثة مع المساعد الذكي العام";
export default handler;