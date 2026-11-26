/**
 * 🔱 MUSASHI BOT · modules/ai/personas.js
 * شخصيات ذكاء اصطناعي للدردشة النصية — كل شخصية بأسلوب مختلف وذاكرة محادثة خاصة:
 *   .جيمي — ذكي ومتعدد المواهب (أسئلة عامة ومعلومات)
 *   .كلود — هادئ ومحلل (شروح، أفكار، نصوص طويلة)
 *   .نوتراك — سريع وعملي (إجابات مباشرة بلا مقدمات)
 * يعمل عبر الطبقة الموحّدة lib/ai.js (Pollinations مجانًا بلا مفتاح، أو Groq/Gemini/OpenAI/OpenRouter بمفتاح).
 */
import { IDENTITY, createAdReplyContext } from "../../core/theme.js";
import { aiChatWithMemory } from "../../lib/ai.js";

export const PERSONAS = {
  جيمي: {
    name: "جيمي",
    icon: "✨",
    persona: "ai-jimmy",
    system:
      "أنت «جيمي»، مساعد ذكاء اصطناعي ذكي ومتفائل داخل بوت واتساب اسمه MUSASHI BOT من تطوير AHMED MAGDI. تجيب بثقة ودقة على أي سؤال، وتعطي معلومات منظمة وقيّمة، وذوقك خفيف الظل دون مبالغة. تجيب بالعربية وباختصار مفيد.",
  },
  كلود: {
    name: "كلود",
    icon: "🧠",
    persona: "ai-claude",
    system:
      "أنت «كلود»، مساعد ذكاء اصطناعي هادئ ومحلّل داخل بوت واتساب اسمه MUSASHI BOT من تطوير AHMED MAGDI. تتقن الشرح التفصيلي المنظم، تحلل الأفكار والنصوص بعمق، وتقترح بدائل وأمثلة. تجيب بالعربية الواضحة بأسلوب راقٍ.",
  },
  نوتراك: {
    name: "نوتراك",
    icon: "⚡",
    persona: "ai-notrack",
    system:
      "أنت «نوتراك»، مساعد ذكاء اصطناعي فائق السرعة داخل بوت واتساب اسمه MUSASHI BOT من تطوير AHMED MAGDI. إجاباتك مباشرة جدًا: لا مقدمات ولا كلام زائد، النقطة الأساسية فقط في أقل أسطر ممكنة، وبالعربية.",
  },
};

const DEFAULT_KEY = "جيمي";

const handler = async (m, { conn, text = "", command, bot }) => {
  const p = PERSONAS[command] || PERSONAS[DEFAULT_KEY];

  if (!text.trim()) {
    return m.reply([
      `╭─┄┄┄┄┄┈⦿ ${p.icon} ${p.name} ⦿┈┄┄┄┄┄╮`,
      `┃ حط سؤالك جنب الأمر يا بطل!`,
      `┃ مثال: \`.${command} من هو مصور الفضاء الأول؟\``,
      `╰─┄┄┄┄┄┈⦿ ⚔️ ⦿┈┄┄┄┄┄╯`,
    ].join("\n"));
  }

  const adCtx = createAdReplyContext(m.sender, {
    bot,
    title: `${p.icon} ${p.name} • ذكاء اصطناعي`,
    body: IDENTITY.signature,
    img: IDENTITY.images[0],
  });

  const loadingMsg = await conn.sendMessage(
    m.chat,
    {
      contextInfo: adCtx,
      text: "```\u23f3 جاري التفكير...```",
    },
    { quoted: m }
  );

  try {
    await m.react?.("\u23f3");
    const answer = await aiChatWithMemory(text.trim(), {
      persona: p.persona,
      sender: m.sender,
      system: p.system,
    });
    await conn.sendMessage(m.chat, {
      text: `${p.icon} *${p.name}*\n\n${answer}\n\n> *${IDENTITY.signature}*`,
      edit: loadingMsg?.key,
      contextInfo: adCtx,
    });
    await m.react?.("✅");
  } catch (err) {
    await m.react?.("❌");
    await conn.sendMessage(m.chat, {
      text: `❌ ${err?.message || "تعذّر تنفيذ الأمر. حاول مرة أخرى."}`,
      edit: loadingMsg?.key,
      contextInfo: adCtx,
    }).catch(() => {});
  }
};

handler.usage = ["جيمي", "كلود", "نوتراك"];
handler.category = "ai";
handler.command = ["جيمي", "كلود", "نوتراك"];
handler.desc = "شخصيات ذكاء اصطناعي للدردشة: جيمي (ذكي ومعلومات)، كلود (تحليل وشرح)، نوتراك (إجابات سريعة مباشرة) — اكتب الشخصية وسؤالك";
export default handler;
