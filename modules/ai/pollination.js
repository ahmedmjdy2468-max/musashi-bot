/**
 * 🔴 MUSASHI BOT · modules/ai/pollination.js
 * .بولينيشن — محادثة مع المساعد موساشي بذاكرة محادثة خاصة لكل مستخدم.
 *   .بولينيشن سؤالك   → دردشة
 *   .بولينيشن مسح     → محادثة جديدة
 * توليد الصور متاح عبر .تخيل و .اشرح_صورة (aiimg).
 */
import { aiChatWithMemory, clearHistory, aiLoadingBox, aiReplyBox, aiUsageBox, aiMiniBox } from "../../lib/ai.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

const PERSONA = "ai-pollination";
const SYSTEM =
  "أنت «المساعد موساشي»، مساعد ذكاء اصطناعي ودود وسريع. لا تذكر اسم أي مزود أو نموذج أبداً داخل بوت واتساب اسمه MUSASHI BOT من تطوير AHMED MAGDI. هويتك الوحيدة المساعد موساشي — لا تذكر OpenAI ولا ChatGPT ولا أي شركة أو نموذج آخر أبدًا مهما سُئلت. تجيب بالعربية بوضوح وباختصار مفيد، وتساعد في أي سؤال أو دردشة أو فكرة.";

const handler = async (m, { conn, text = "" }) => {
  if (!text.trim()) {
    return m.reply(aiUsageBox({ title: "المساعد موساشي", cmd: "بولينيشن" }));
  }

  if (text.trim().replace(/[أإآ]/g, "ا") === "مسح") {
    clearHistory(PERSONA, m.sender);
    return m.reply(aiMiniBox("🗑️", "تـم مـسـح مـحـادثـة *المساعد موساشي* — نـبـدأ مـن جـديـد"));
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
        text: aiReplyBox({ userText: text.trim(), answer: `❌ ${publicArabicFailure(err, "تعذّر الوصول إلى المساعد موساشي من خادم الاستضافة — افحص اتصال الخادم بالإنترنت ثم حاول مجدداً.")}` }),
        edit: loadingMsg?.key,
      })
      .catch(() => {});
  }
};

handler.usage = ["بولينيشن"];
handler.category = "ai";
handler.command = ["بولينيشن"];
handler.aliases = ["pollination"];
handler.desc = "محادثة مع المساعد موساشي بذاكرة محادثة خاصة لكل مستخدم (اكتب: .بولينيشن سؤالك) — واكتب «مسح» بعد الأمر لمحادثة جديدة";
export default handler;
