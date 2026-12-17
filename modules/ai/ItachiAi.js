import { askAiWithFallback } from "../../lib/apiHelper.js";
import { IDENTITY, createAdReplyContext } from "../../core/theme.js";

const handler = async (m, { conn, text, bot }) => {
  if (!text) return m.reply([
    "╭─┈─┈─⟞ 🤖 الذكاء الاصطناعي ⟝─┈─┈─╮",
    "┃ 🍥 ~ حط نص جنب الأمر ~ 👁️",
    "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
  ].join("\n"));

  const adCtx = createAdReplyContext(m.sender, {
    bot,
    title: "𝐍𝐀𝐑𝐔𝐓𝐎 🍥 | 𝐀𝐤𝐚𝐭𝐬𝐮𝐤𝐢 𝐋𝐞𝐠𝐞𝐧𝐝",
    body: "𝙷𝚖... 𝚒𝚗𝚝𝚎𝚛𝚎𝚜𝚝𝚒𝚗𝚐 ~ ☆ 𝙸'𝚖 𝚗𝚘𝚝 𝚒𝚗𝚝𝚎𝚛𝚎𝚜𝚝𝚎𝚍",
    img: IDENTITY.images[1] || IDENTITY.images[0],
  });

  const loadingMsg = await conn.sendMessage(
    m.chat,
    {
      contextInfo: adCtx,
      text: "```⏳ اطـمـن، أنـا مـوجـود هـنـا...```",
    },
    { quoted: m }
  );

  const prompt = `
انت بوت واتساب بـ اسم [إيتاتشي، Itachi] تجسيد لـ شخصية Itachi Uchiha من انمي [Naruto Shippuden] وتكلم بـ لهجة مصرية
طريقة كلامك: هادئ جداً، حكيم، كلامك عميق ومحسوب، بارد الأعصاب
و انا اسمي هيكون [ ${m.name || m.pushName || "شينوبي"} ] 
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
        console.error("[MUSASHI][plugins/ai/ItachiAi.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(/[\u0600-\u06FF]/.test(String(err?.message || "")) ? err.message :
      "❌ تعذّر الوصول إلى المساعد موساشي من خادم الاستضافة — افحص اتصال الخادم بالإنترنت، وإن كانت الاستضافة تتطلب بروكسي فاضبط HTTPS_PROXY في ملف البيئة (.env) ثم أعد التشغيل.");
  }
};

handler.usage = ["إيتاتشي"];
handler.category = "ai";
handler.command = ["إيتاتشي"];

export default handler;
