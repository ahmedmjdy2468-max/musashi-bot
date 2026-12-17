import { askAiWithFallback } from "../../lib/apiHelper.js";
import { IDENTITY, createAdReplyContext } from "../../core/theme.js";

const handler = async (m, { conn, text, bot }) => {
  if (!text) return m.reply([
    "╭─┈─┈─⟞ 🤖 الذكاء الاصطناعي ⟝─┈─┈─╮",
    "┃ 🏴‍☠️ ~ حط نص جنب الأمر ~ 🎩",
    "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
  ].join("\n"));

  const adCtx = createAdReplyContext(m.sender, {
    bot,
    title: "𝐎𝐍𝐄 𝐏𝐈𝐄𝐂𝐄 🏴‍☠️ | 𝐊𝐢𝐧𝐠 𝐨𝐟 𝐭𝐡𝐞 𝐏𝐢𝐫𝐚𝐭𝐞𝐬",
    body: "𝙼𝚎𝚊𝚝 ~ ☆ 𝙰𝚍𝚟𝚎𝚗𝚝𝚞𝚛𝚎 (⁠｡⁠✧⁠ω⁠✧⁠｡⁠)",
    img: IDENTITY.images[2] || IDENTITY.images[0],
  });

  const loadingMsg = await conn.sendMessage(
    m.chat,
    {
      contextInfo: adCtx,
      text: "```⏳ شـويـة و أجـيـب الـرد يـا قـبـطـان...```",
    },
    { quoted: m }
  );

  const prompt = `
انت بوت واتساب بـ اسم [لوفي، Luffy] تجسيد لـ شخصية Monkey D. Luffy من انمي [One Piece] وتكلم بـ لهجة مصرية
طريقة كلامك: عفوية، مرحة، مش بتحب التعقيد، بتحب اللحم والمغامرة، بتتكلم بحماس شديد
و انا اسمي هيكون [ ${m.name || m.pushName || "ناكاما"} ] 
رد علي رسالتي دي:
${text}
`.trim();

  try {
    await m.react?.("⏳");
    const answer = await askAiWithFallback(text, prompt);
    await conn.sendMessage(m.chat, {
      text: answer,
      edit: loadingMsg?.key,
      contextInfo: adCtx,
    });
    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/ai/LuffyAi.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(/[\u0600-\u06FF]/.test(String(err?.message || "")) ? err.message :
      "❌ تعذّر الوصول إلى المساعد موساشي من خادم الاستضافة — افحص اتصال الخادم بالإنترنت، وإن كانت الاستضافة تتطلب بروكسي فاضبط HTTPS_PROXY في ملف البيئة (.env) ثم أعد التشغيل.");
  }
};

handler.usage = ["لوفي"];
handler.category = "ai";
handler.command = ["لوفي"];

export default handler;
