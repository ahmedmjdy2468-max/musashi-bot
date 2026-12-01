/**
 * 🔴 MUSASHI BOT · modules/ai/pollination.js
 * .بولينيشن — شات ذكاء اصطناعي نصي عبر Pollinations المجاني (بدون توكن) بذاكرة محادثة خاصة لكل مستخدم.
 *   .بولينيشن سؤالك   → دردشة
 *   .بولينيشن مسح     → محادثة جديدة
 * توليد الصور متاح عبر .تخيل و .اشرح_صورة (aiimg).
 */
import { aiChatWithMemory, clearHistory, aiLoadingBox, aiReplyBox, aiUsageBox, aiMiniBox } from "../../lib/ai.js";

const PERSONA = "ai-pollination";
const SYSTEM =
  "أنت «بولينيشن»، مساعد ذكاء اصطناعي ودود وسريع داخل بوت واتساب اسمه MUSASHI BOT من تطوير AHMED MAGDI. هويتك الوحيدة بولينيشن داخل MUSASHI BOT — لا تذكر OpenAI ولا ChatGPT ولا أي شركة أو نموذج آخر أبدًا مهما سُئلت. تجيب بالعربية بوضوح وباختصار مفيد، وتساعد في أي سؤال أو دردشة أو فكرة.";

const handler = async (m, { conn, text = "" }) => {
  if (!text.trim()) {
    return m.reply(aiUsageBox({ title: "شـات AI (Pollinations)", cmd: "بولينيشن" }));
  }

  if (text.trim().replace(/[أإآ]/g, "ا") === "مسح") {
    clearHistory(PERSONA, m.sender);
    return m.reply(aiMiniBox("🗑️", "تـم مـسـح مـحـادثـة *بولينيشن* — نـبـدأ مـن جـديـد"));
  }

  const loadingMsg = await conn.sendMessage(m.chat, { text: aiLoadingBox() }, { quoted: m });

  try {
    await m.react?.("⏳");
    const answer = await aiChatWithMemory(text.trim(), {
      persona: PERSONA,
      sender: m.sender,
      system: SYSTEM,
    });
    await conn.sendMessage(m.chat, {
      text: aiReplyBox({ userText: text.trim(), answer }),
      edit: loadingMsg?.key,
    });
    await m.react?.("✅");
  } catch (err) {
    await m.react?.("❌");
    await conn
      .sendMessage(m.chat, {
        text: aiReplyBox({ userText: text.trim(), answer: `❌ ${err?.message || "تعذّر تنفيذ الأمر. حاول مرة أخرى."}` }),
        edit: loadingMsg?.key,
      })
      .catch(() => {});
  }
};

handler.usage = ["بولينيشن"];
handler.category = "ai";
handler.command = ["بولينيشن"];
handler.aliases = ["pollination"];
handler.desc = "شات ذكاء اصطناعي عبر Pollinations المجاني بذاكرة محادثة خاصة لكل مستخدم (اكتب: .بولينيشن سؤالك) — واكتب «مسح» بعد الأمر لمحادثة جديدة";
export default handler;
