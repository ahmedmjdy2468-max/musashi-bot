/**
 * 🔱 MUSASHI BOT · modules/ai/pollination.js
 * .بولينيشن — توليد صور بالذكاء الاصطناعي عبر Pollinations (مجاني تمامًا بلا مفتاح).
 * كل استدعاء يختار نمطًا فنيًا عشوائيًا لنتيجة مختلفة في كل مرة.
 */
import { IDENTITY, createAdReplyContext } from "../../core/theme.js";
import { IMAGE_STYLES, generateImage } from "../../lib/ai.js";

const STYLE_LABELS = {
  anime: "أنمي",
  realistic: "واقعي",
  cinematic: "سينمائي",
  cyberpunk: "سايبربانك",
  watercolor: "ألوان مائية",
  "3d": "ثلاثي الأبعاد",
  logo: "شعار",
  manga: "مانجا",
};

const handler = async (m, { conn, text = "", bot }) => {
  if (!text.trim()) {
    return m.reply([
      "╭─┄┄┄┄┄┈⦿ 🌸 بولينيشن ⦿┈┄┄┄┄┄╮",
      "┃ اكتب وصف الصورة جنب الأمر!",
      "┃ مثال: `.بولينيشن ساموراي يقاتل تنينًا فوق جبل`",
      "╰─┄┄┄┄┄┈⦿ ⚔️ ⦿┈┄┄┄┄┄╯",
    ].join("\n"));
  }

  const styleKey = Object.keys(IMAGE_STYLES)[Math.floor(Math.random() * Object.keys(IMAGE_STYLES).length)];
  const adCtx = createAdReplyContext(m.sender, {
    bot,
    title: "🌸 بولينيشن • AI Art",
    body: IDENTITY.signature,
    img: null,
  });

  const loadingMsg = await conn.sendMessage(
    m.chat,
    { contextInfo: adCtx, text: "```\ud83c\udfa8 جاري رسم صورتك... (تستغرق حتى دقيقة)```" },
    { quoted: m }
  );

  try {
    await m.react?.("\u23f3");
    const image = await generateImage(text.trim(), {
      width: 1024,
      height: 1024,
      style: styleKey,
      retries: 2,
    });
    await conn.sendMessage(
      m.chat,
      {
        image: image.buffer,
        mimetype: image.mimetype,
        caption:
          `\ud83c\udf31 *بولينيشن AI*\n` +
          `\ud83c\udfa8 *الوصف:* ${text.trim().slice(0, 180)}\n` +
          `\ud83c\udf9a\ufe0f *النمط:* ${STYLE_LABELS[styleKey] || styleKey}\n` +
          `\ud83c\udf31 *Seed:* ${image.seed}\n` +
          `> *${IDENTITY.signature}*`,
        contextInfo: adCtx,
      },
      { quoted: m }
    );
    await m.react?.("✅");
  } catch (err) {
    await m.react?.("❌");
    await conn.sendMessage(m.chat, {
      text: `❌ ${err?.message || "تعذّر توليد الصورة. حاول مرة أخرى."}`,
      edit: loadingMsg?.key,
      contextInfo: adCtx,
    }).catch(() => {});
  }
};

handler.usage = ["بولينيشن"];
handler.category = "ai";
handler.command = ["بولينيشن"];
handler.aliases = ["pollination"];
handler.desc = "توليد صورة بالذكاء الاصطناعي عبر Pollinations المجاني بنمط فني عشوائي في كل مرة (اكتب: .بولينيشن وصف الصورة)";
export default handler;
