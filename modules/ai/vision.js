/**
 * 🔴 MUSASHI BOT · modules/ai/vision.js
 * .اشرح_صورة (aiimg) — ذكاء اصطناعي يفهم الصور: رد على أي صورة واكتب سؤالك ليتحللها ويتحدث عنها.
 * بدون صورة يعمل كشات عادي بذاكرة محادثة، و«مسح» يبدأ محادثة جديدة.
 * الفهم البصري عبر التهيئة الرسمية فقط. بلا مفتاح لا تُرفع الصورة إلى خدمة غير رسمية.
 */
import { aiVision, aiChatWithMemory, clearHistory, pushHistory, aiLoadingBox, aiReplyBox, aiUsageBox, aiMiniBox } from "../../lib/ai.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

const PERSONA = "ai-vision";
const SYSTEM =
  "أنت «المساعد موساشي» داخل بوت واتساب اسمه MUSASHI BOT من تطوير AHMED MAGDI. تحلل الصور بدقة وتصف ما تراه وتجيب على أسئلة المستخدم عنها بالعربية بوضوح وإيجاز. لا تذكر OpenAI ولا Google ولا أي شركة أو نموذج آخر أبدًا.";

const handler = async (m, { conn, text = "" }) => {
  if (!text.trim()) {
    return m.reply(
      aiUsageBox({
        title: "تحليل الصور (AI Vision)",
        cmd: "اشرح_صورة",
        extra: ["📸︙ رد على أي صورة واكتب سؤالك ليتحلل"],
      })
    );
  }

  if (text.trim().replace(/[أإآ]/g, "ا") === "مسح") {
    clearHistory(PERSONA, m.sender);
    return m.reply(aiMiniBox("🗑️", "تـم مـسـح مـحـادثـة *اشرح_صورة* — نـبـدأ مـن جـديـد"));
  }

  const loadingMsg = await conn.sendMessage(m.chat, { text: aiLoadingBox() }, { quoted: m });

  try {
    await m.react?.("⏳");
    let answer;
    let userLine = text.trim();
    if (m.quoted?.download) {
      const buf = await m.quoted.download();
      if (buf && buf.length > 100) {
        const dataUri = `data:image/jpeg;base64,${buf.toString("base64")}`;
        answer = await aiVision(text.trim(), dataUri, { system: SYSTEM });
      }
    }
    if (!answer) {
      answer = await aiChatWithMemory(text.trim(), { persona: PERSONA, sender: m.sender, system: SYSTEM });
      userLine = text.trim();
    } else {
      pushHistory(PERSONA, m.sender, text.trim(), answer);
    }
    await conn.sendMessage(m.chat, {
      text: aiReplyBox({ userText: userLine, answer }),
      edit: loadingMsg?.key,
    });
    await m.react?.("✅");
  } catch (err) {
    await m.react?.("❌");
    await conn
      .sendMessage(m.chat, {
        text: aiReplyBox({ userText: text.trim(), answer: `❌ ${publicArabicFailure(err, "تعذّر تحليل الصورة: المساعد موساشي غير متاح من الخادم الآن — حاول مجدداً.")}` }),
        edit: loadingMsg?.key,
      })
      .catch(() => {});
  }
};

handler.usage = ["اشرح_صورة"];
handler.category = "ai";
handler.command = ["اشرح_صورة"];
handler.aliases = ["aiimg"];
handler.desc = "يفهم الصورة عبر التهيئة الرسمية، وبلا مفتاح يعطي وصفاً محلياً بلا رفع غير رسمي — و«مسح» لمحادثة جديدة";
export default handler;
