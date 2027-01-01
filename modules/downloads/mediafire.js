import {

  downloadMediafire,
  isMediafireUrl,
  downloadSignature,
  downloadAndSend,
} from "../../lib/downloaders.js";
import { IDENTITY } from "../../core/theme.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

function formatDownloadError(err) {
  const clean = publicArabicFailure(err, "تعذّر التحميل الآن. جرّب رابطاً آخر أو انتظر قليلاً.").replace(/^❌\s*/, "").trim();
  const lines = clean.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 8);
  return [
    "╭─┈─┈─⟞ ❌ فشل التحميل ⟝─┈─┈─╮",
    ...lines.map((l) => "┃ " + l),
    "┃",
    "┃ جرّب رابطاً آخر أو انتظر قليلاً.",
    "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
  ].join("\n");
}



const handler = async (m, { conn, command, text }) => {
  const url = String(text || "").trim();

  if (!url) {
    return m.reply(
      `📦 *تحميل من ميديافاير*\n\n` +
        `> *.${command} https://www.mediafire.com/file/xxxx*\n\n` +
        `${downloadSignature()}`
    );
  }

  if (!isMediafireUrl(url)) {
    return m.reply([
        `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
        `┃ أرسل رابط ميديافاير صالحاً.`,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      ].join("\n"));
  }

  try {
    await m.react?.("⏳");
    const file = await downloadMediafire(url);

    await m.reply(
      `📦 *ميديافاير*\n` +
        `📄 *الاسم:* ${file.filename || "ملف"}\n` +
        (file.filesize ? `📊 *الحجم:* ${file.filesize}\n` : "") +
        `⏳ *جاري التنزيل والإرسال…*\n` +
        `> *${IDENTITY.signature}*`
    );

    await downloadAndSend(conn, m, {
      url: file.url,
      kind: "document",
      filename: file.filename || `musashi-${Date.now()}`,
      mimetype: file.mimetype,
      caption: `📦 *${file.filename || "ملف ميديافاير"}*\n> *${IDENTITY.signature}*`,
      timeoutMs: 600000,
    });

    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/download/mediafire.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(formatDownloadError(err));
  }
};

handler.usage = ["ميديا"];
handler.category = "downloads";
handler.command = ["ميديا", "ميديافاير"];


handler.desc = "تحميل ملفات من ميديافاير";
export default handler;
