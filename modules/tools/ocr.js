import { ocrImageWithFallback } from "../../lib/apiHelper.js";
import { IDENTITY } from "../../core/theme.js";

const handler = async (m, { conn }) => {
  if (!m.quoted) {
    return m.reply([
      "╭─┈─┈─⟞ 📝 نسخ نص ⟝─┈─┈─╮",
      "┃ ردّ على *صورة* ثم اكتب *.نسخ*",
      "┃ لاستخراج النص منها (OCR).",
      "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
    ].join("\n"));
  }

  try {
    await m.react?.("⏳");
    const buffer = await m.quoted.download();
    const extractedText = await ocrImageWithFallback(buffer);

    await conn.sendMessage(
      m.chat,
      {
        text: `📝 *النص المستخرج من الصورة:*\n\n${extractedText}\n\n> *${IDENTITY.signature}*`,
      },
      { quoted: m }
    );
    await m.react?.("✅");
  } catch (error) {
        console.error("[MUSASHI][plugins/tools/ocr.js] exception", error?.stack || error);
    await m.react?.("❌");
    return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  }
};

handler.usage = ["نسخ"];
handler.command = ["نسخ"];
handler.category = "tools";


handler.desc = "استخراج النص من صورة";
export default handler;
