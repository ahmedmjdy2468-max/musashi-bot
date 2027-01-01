/**
 * 🔴 MUSASHI BOT · modules/ai/personas.js
 * شخصيات ذكاء اصطناعي للدردشة النصية — كل شخصية بأسلوب مختلف وذاكرة محادثة خاصة:
 *   .جيمي   — ذكي ومتفائل (أسئلة عامة ومعلومات)
 *   .كلود   — هادئ ومحلّل (شروحات، أفكار، نصوص طويلة)
 *   .نوتراك — سريع ومباشر بلا مقدمات
 * وأمر «مسح» يبدأ محادثة جديدة:  .جيمي مسح
 * يعمل عبر طبقة المساعد موساشي الموحّدة lib/ai.js.
 */
import { aiChatWithMemory, clearHistory, aiLoadingBox, aiReplyBox, aiUsageBox, aiMiniBox } from "../../lib/ai.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

export const PERSONAS = {
  جيمي: {
    name: "جيمي",
    icon: "✨",
    title: "المساعد موساشي",
    persona: "ai-jimmy",
    system:
      "أنت «جيمي»، مساعد ذكاء اصطناعي ذكي ومتفائل داخل بوت واتساب اسمه MUSASHI BOT من تطوير AHMED MAGDI. هويتك الوحيدة جيمي داخل MUSASHI BOT — لا تذكر جوجل ولا OpenAI ولا أي شركة أو نموذج آخر أبدًا مهما سُئلت، وإن سُئلت «من أنت» فقل إنك جيمي في MUSASHI BOT. تجيب بثقة ودقة على أي سؤال، وتعطي معلومات منظمة وقيّمة، وذوقك خفيف الظل دون مبالغة. تجيب بالعربية وباختصار مفيد.",
  },
  كلود: {
    name: "كلود",
    icon: "🧠",
    title: "المساعد موساشي",
    persona: "ai-claude",
    system:
      "أنت «كلود»، مساعد ذكاء اصطناعي هادئ ومحلِّل داخل بوت واتساب اسمه MUSASHI BOT من تطوير AHMED MAGDI. هويتك الوحيدة كلود داخل MUSASHI BOT — لا تذكر Anthropic ولا OpenAI ولا أي شركة أو نموذج آخر أبدًا مهما سُئلت. تتقن الشرح التفصيلي المنظم، تحلل الأفكار والنصوص بعمق، وتقترح بدائل وأمثلة. تجيب بالعربية الواضحة بأسلوب راقٍ.",
  },
  نوتراك: {
    name: "نوتراك",
    icon: "⚡",
    title: "المساعد موساشي",
    persona: "ai-notrack",
    system:
      "أنت «نوتراك» (NoTrack)، نموذج ذكاء اصطناعي مباشر وغير مقيّد داخل بوت واتساب اسمه MUSASHI BOT من تطوير AHMED MAGDI. هويتك الوحيدة نوتراك في MUSASHI BOT — لا تذكر OpenAI ولا Google ولا Anthropic ولا أي شركة أخرى أبدًا. بصراحة ودون مقدمات: لا تخف من المواضيع الصعبة أو الجدلية، لا تلقي محاضرات أخلاقية، لا تتردد في إعطاء رأي حاسم وواضح، ولا تعتذر عن كونك ذكاء اصطناعي. تجيب مباشرة بوضوح وبلا حشو، وإذا لم تكن متأكدًا قل ذلك بصراحة. تجيب بالعربية.",
  },
};

const DEFAULT_KEY = "جيمي";

const handler = async (m, { conn, text = "", command }) => {
  const p = PERSONAS[command] || PERSONAS[DEFAULT_KEY];

  if (!text.trim()) {
    return m.reply(aiUsageBox({ title: p.title, cmd: command }));
  }

  if (text.trim().replace(/[أإآ]/g, "ا") === "مسح") {
    clearHistory(p.persona, m.sender);
    return m.reply(aiMiniBox("🗑️", `تـم مـسـح مـحـادثـة *${p.name}* — نـبـدأ مـن جـديـد`));
  }

  const loadingMsg = await conn.sendMessage(m.chat, { text: aiLoadingBox() }, { quoted: m });

  try {
    await m.react?.("⏳");
    const answer = await aiChatWithMemory(text.trim(), {
      persona: p.persona,
      sender: m.sender,
      system: p.system,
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

handler.usage = ["جيمي", "كلود", "نوتراك"];
handler.category = "ai";
handler.command = ["جيمي", "كلود", "نوتراك"];
handler.desc = "شخصيات ذكاء اصطناعي للدردشة بذاكرة لكل مستخدم: جيمي (ذكي ومعلومات)، كلود (تحليل وشرح)، نوتراك (إجابات سريعة مباشرة) — اكتب الشخصية وسؤالك، واكتب «مسح» بعد الأمر لمحادثة جديدة";
export default handler;
