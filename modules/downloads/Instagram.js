import {

  downloadInstagram,
  isInstagramUrl,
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
      `📸 *تحميل من إنستغرام*\n\n` +
        `> *.${command} https://www.instagram.com/reel/xxxx*\n\n` +
        `*يدعم:* ريلز · منشورات · ألبومات · ستوري · IGTV\n\n` +
        `${downloadSignature()}`
    );
  }

  if (!isInstagramUrl(url)) {
    return m.reply([
        `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
        `┃ أرسل رابط إنستغرام صالحاً (reel / post / story / tv).`,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      ].join("\n"));
  }

  try {
    await m.react?.("⏳");
    const data = await downloadInstagram(url);
    const videos = data.videos || [];
    const images = data.images || [];
    const total = videos.length + images.length;

    if (!total) throw new Error("❌ لم يُعثر على وسائط في هذا الرابط.");

    await m.reply(
      `📸 *إنستغرام*\n` +
        (data.title ? `📝 ${String(data.title).slice(0, 100)}\n` : "") +
        `📦 *عدد الوسائط:* ${total}\n` +
        `> *${IDENTITY.signature}*`
    );

    let index = 0;
    for (const video of videos.slice(0, 10)) {
      await downloadAndSend(conn, m, {
        url: video,
        kind: "video",
        caption: index === 0 ? `🎬 *إنستغرام*\n> *${IDENTITY.signature}*` : "",
      }).catch(() => null);
      index += 1;
    }

    for (const image of images.slice(0, 10)) {
      await downloadAndSend(conn, m, {
        url: image,
        kind: "image",
        caption: index === 0 ? `🖼️ *إنستغرام*\n> *${IDENTITY.signature}*` : "",
      }).catch(() => null);
      index += 1;
    }

    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/download/Instagram.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(formatDownloadError(err));
  }
};

handler.usage = ["انستا"];
handler.category = "downloads";
handler.command = ["انستا", "انستقرام", "ريلز"];


handler.desc = "تحميل ريلز أو منشورات إنستغرام";
export default handler;
