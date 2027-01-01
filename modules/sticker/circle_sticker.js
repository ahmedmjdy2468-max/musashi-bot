/**
 * 🔱 MUSASHI BOT · modules/sticker/circle_sticker.js
 * تحويل أي صورة إلى ملصق دائري شفاف — مستوحى من DANUWA-BOT (بأداء فائق عبر Sharp).
 */
import sharp from "sharp";
import { publicArabicFailure } from "../../core/publicCopy.js";

const CIRCLE_SVG = Buffer.from(
  `<svg width="512" height="512" xmlns="http://www.w3.org/2000/svg"><circle cx="256" cy="256" r="252" fill="#fff"/></svg>`
);

export async function makeCircleSticker(inputBuffer) {
  return sharp(inputBuffer)
    .resize(512, 512, { fit: "cover", position: "center" })
    .ensureAlpha()
    .composite([{ input: CIRCLE_SVG, blend: "dest-in" }])
    .webp({ quality: 90 })
    .toBuffer();
}

const handler = async (m, { conn }) => {
  const target = m.quoted || m;
  const mime = target?.mimetype || target?.msg?.mimetype || "";
  if (!/image/i.test(mime) || typeof target?.download !== "function") {
    return m.reply("⭕ ردّ على صورة بالأمر `.ملصق_دائري` لتحويلها إلى ملصق دائري شفاف.");
  }

  try {
    const raw = await target.download();
    const webp = await makeCircleSticker(raw);
    await conn.sendMessage(m.chat, { sticker: webp }, { quoted: m });
  } catch (err) {
    return m.reply(`❌ تعذّر إنشاء الملصق الدائري: ${publicArabicFailure(err, "حاول لاحقاً")}`);
  }
};

handler.command = ["ملصق_دائري", "ستيكر_دائري"];
handler.category = "sticker";
handler.usage = ["ملصق_دائري (بالرد على صورة)"];
handler.desc = "تحويل أي صورة إلى ملصق واتساب دائري شفاف";

export default handler;
