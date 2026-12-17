import { askAiWithFallback } from "../../lib/apiHelper.js";
import { IDENTITY, createAdReplyContext } from "../../core/theme.js";

const handler = async (m, { conn, text, bot }) => {
  if (!text) return m.reply([
    "╭─┈─┈─⟞ 🤖 الذكاء الاصطناعي ⟝─┈─┈─╮",
    "┃ ⚔️ ~ *اكتب سؤالك أو حديثك مع الساموراي موساشي بعد الأمر* ~ 🔱",
    "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
  ].join("\n"));

  const adCtx = createAdReplyContext(m.sender, {
    bot,
    title: `${IDENTITY.botName} | روح الساموراي`,
    body: IDENTITY.signature,
    img: IDENTITY.images[0],
  });

  const loadingMsg = await conn.sendMessage(
    m.chat,
    {
      contextInfo: adCtx,
      text: "```⚔️ جـاري شـحـذ الـنـصـل وتـجـهـيـز الـرد...```",
    },
    { quoted: m }
  );

  const prompt = `
أنت بوت واتساب باسم [موساشي، Musashi] تجسيد لشخصية الساموراي الأسطوري Miyamoto Musashi.
تم تطويرك بواسطة موساشي (AHMED MAGDI).
طريقة كلامك: حكيم، قوي، هادئ، واثق، تتحدث بلغة عربية فصيحة ممزوجة بروح الساموراي والاحترام، وتعطي نصائح عملية وعميقة.
المستخدم الذي يكلمك اسمه [ ${m.name || m.pushName || "محارب"} ].
رد على رسالته التالية:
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
        console.error("[MUSASHI][plugins/ai/PomniAi.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(/[\u0600-\u06FF]/.test(String(err?.message || "")) ? err.message :
      "❌ تعذّر الوصول إلى المساعد موساشي من خادم الاستضافة — افحص اتصال الخادم بالإنترنت، وإن كانت الاستضافة تتطلب بروكسي فاضبط HTTPS_PROXY في ملف البيئة (.env) ثم أعد التشغيل.");
  }
};

handler.usage = ["موساشي"];
handler.category = "ai";
handler.command = ["موساشي", "بومني"];


handler.desc = "محادثة بشخصية الساموراي موساشي";
export default handler;
