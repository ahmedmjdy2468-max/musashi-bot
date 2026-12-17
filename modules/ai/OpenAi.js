import { askAiWithFallback } from "../../lib/apiHelper.js";
import { IDENTITY } from "../../core/theme.js";
import { addToMemory, buildContext } from "../../lib/aiMemory.js";
import { getSmartErrorMessage } from "./assistant.js";

const handler = async (m, { text }) => {
  if (!text) return m.reply([
    "╭─┈─┈─⟞ 🤖 المساعد موساشي ⟝─┈─┈─╮",
    "┃ اكتب سؤالك أو رسالتك بعد الأمر.",
    "┃ مثال: *.بوت كيف أتعلم البرمجة؟*",
    "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
  ].join("\n"));
  try {
    await m.react?.("⏳");

    const senderId = m.sender || "";
    addToMemory(senderId, "user", text.trim());

    const context = buildContext(senderId, 6);
    const fullPrompt = context
        ? `سياق المحادثة السابقة:\n${context}\n\nسؤال المستخدم الحالي: ${text.trim()}`
        : text.trim();

    const answer = await askAiWithFallback(fullPrompt);
    addToMemory(senderId, "assistant", answer);

    await m.reply(answer);
    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/ai/OpenAi.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(/[\u0600-\u06FF]/.test(String(err?.message || "")) ? err.message :
      "❌ تعذّر الوصول إلى المساعد موساشي من خادم الاستضافة — افحص اتصال الخادم بالإنترنت، وإن كانت الاستضافة تتطلب بروكسي فاضبط HTTPS_PROXY في ملف البيئة (.env) ثم أعد التشغيل.");
  }
};

handler.usage = ["اوبن"];
handler.category = "ai";
handler.command = ["اوبن"];


handler.desc = "محادثة مع المساعد موساشي";
export default handler;