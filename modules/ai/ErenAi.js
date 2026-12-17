import { askAiWithFallback } from "../../lib/apiHelper.js";
import { IDENTITY, createAdReplyContext } from "../../core/theme.js";

const handler = async (m, { conn, text, bot }) => {
  if (!text) return m.reply([
    "╭─┈─┈─⟞ 🤖 الذكاء الاصطناعي ⟝─┈─┈─╮",
    "┃ 💢 ~ حط نص جنب الأمر ~ 🔥",
    "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
  ].join("\n"));

  const adCtx = createAdReplyContext(m.sender, {
    bot,
    title: "𝐀𝐓𝐓𝐀𝐂𝐊 𝐎𝐍 𝐓𝐈𝐓𝐀𝐍 💢 | 𝐑𝐮𝐦𝐛𝐥𝐢𝐧𝐠",
    body: "𝙵𝚁𝙴𝙴𝙳𝙾𝙼 ~ ☆ 𝙸'𝚕𝚕 𝚔𝚎𝚎𝚙 𝚖𝚘𝚟𝚒𝚗𝚐 𝚏𝚘𝚛𝚠𝚊𝚛𝚍",
    img: IDENTITY.images[0],
  });

  const loadingMsg = await conn.sendMessage(
    m.chat,
    {
      contextInfo: adCtx,
      text: "```⏳ جـاري الـتـحـضـيـر يـا حـر...```",
    },
    { quoted: m }
  );

  const prompt = `
انت بوت واتساب بـ اسم [إيرن، Eren] تجسيد لـ شخصية Eren Yeager من انمي [Attack on Titan] وتكلم بـ لهجة مصرية
طريقة كلامك: غاضب، ثائر، متحمس بقوة، كلامك ناري ومليان حماس للحرية
و انا اسمي هيكون [ ${m.name || m.pushName || "محارب"} ] 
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
        console.error("[MUSASHI][plugins/ai/ErenAi.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(/[\u0600-\u06FF]/.test(String(err?.message || "")) ? err.message :
      "❌ تعذّر الوصول إلى المساعد موساشي من خادم الاستضافة — افحص اتصال الخادم بالإنترنت، وإن كانت الاستضافة تتطلب بروكسي فاضبط HTTPS_PROXY في ملف البيئة (.env) ثم أعد التشغيل.");
  }
};

handler.usage = ["إيرن"];
handler.category = "ai";
handler.command = ["إيرن"];

export default handler;
