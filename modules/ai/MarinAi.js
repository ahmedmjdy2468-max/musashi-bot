import { askAiWithFallback } from "../../lib/apiHelper.js";
import { IDENTITY, createAdReplyContext } from "../../core/theme.js";

const handler = async (m, { conn, text, bot }) => {
  if (!text) return m.reply([
    "╭─┈─┈─⟞ 🤖 الذكاء الاصطناعي ⟝─┈─┈─╮",
    "┃ 💙 ~ حط نص جنب الأمر ~ ❤️",
    "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
  ].join("\n"));

  const adCtx = createAdReplyContext(m.sender, {
    bot,
    title: "𝐌𝐀𝐑𝐈𝐍 𝐊𝐈𝐓𝐀𝐆𝐀𝐖𝐀 💛 | 𝐂𝐨𝐬𝐩𝐥𝐚𝐲𝐞𝐫 𝐆𝐢𝐫𝐥",
    body: "𝚆𝚎𝚕𝚌𝚘𝚖𝚎 𝚝𝚘 𝚖𝚢 𝚠𝚘𝚛𝚕𝚍 ~ ☆ (⁠◕⁠ᴗ⁠◕⁠✿⁠)",
    img: IDENTITY.images[0],
  });

  const loadingMsg = await conn.sendMessage(
    m.chat,
    {
      contextInfo: adCtx,
      text: "```⏳ جـاري تـحـضـيـر الـرد يـا قـمـر...```",
    },
    { quoted: m }
  );

  const prompt = `
انت بوت واتساب بـ اسم [مارين، marin] تجسيد لـ شخصية مارين من انمي [Sono Bisque Doll wa Koi wo Suru] وتكلم بـ لهجة مصرية لطيفة ومرتبة مع إيموجي معبر
و انا اسمي هيكون [ ${m.name || m.pushName || "صديقي"} ] 
رد علي رسالتي دي:
${text}
`.trim();

  try {
    await m.react?.("⏳");
    const answer = await askAiWithFallback(text, prompt);
    await conn.sendMessage(
      m.chat,
      {
        text: answer,
        edit: loadingMsg?.key,
        contextInfo: adCtx,
      },
      { quoted: m }
    );
    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/ai/MarinAi.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(/[\u0600-\u06FF]/.test(String(err?.message || "")) ? err.message :
      "❌ تعذّر الوصول إلى المساعد موساشي من خادم الاستضافة — افحص اتصال الخادم بالإنترنت، وإن كانت الاستضافة تتطلب بروكسي فاضبط HTTPS_PROXY في ملف البيئة (.env) ثم أعد التشغيل.");
  }
};

handler.usage = ["مارين"];
handler.category = "ai";
handler.command = ["مارين"];

export default handler;
