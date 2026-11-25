import {

  downloadTwitter,
  isTwitterUrl,
  downloadSignature,
  downloadAndSend,
} from "../../lib/downloaders.js";
import { IDENTITY } from "../../core/theme.js";

function formatDownloadError(err) {
  const raw = String(err?.message || err || "خطأ غير معروف");
  const clean = raw.replace(/^❌\s*/, "").trim();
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
      `𝕏 *تحميل من تويتر / X*\n\n` +
        `> *.${command} https://x.com/user/status/123456*\n\n` +
        `*يدعم:* فيديوهات · صور · عدة وسائط في تغريدة واحدة\n\n` +
        `${downloadSignature()}`
    );
  }

  if (!isTwitterUrl(url)) {
    return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ أرسل رابط تغريدة صالحاً من تويتر/X (يحتوي status).`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  }

  try {
    await m.react?.("⏳");
    const data = await downloadTwitter(url);
    const videos = data.videos || [];
    const images = data.images || [];

    if (!videos.length && !images.length) {
      throw new Error("❌ هذه التغريدة لا تحتوي على وسائط.");
    }

    await m.reply(
      `𝕏 *تويتر / X*\n` +
        (data.text ? `📝 ${String(data.text).slice(0, 120)}\n` : "") +
        `📦 *عدد الوسائط:* ${videos.length + images.length}\n` +
        `> *${IDENTITY.signature}*`
    );

    let index = 0;
    for (const video of videos.slice(0, 6)) {
      await downloadAndSend(conn, m, {
        url: video,
        kind: "video",
        caption: index === 0 ? `🎬 *تويتر/X*\n> *${IDENTITY.signature}*` : "",
      }).catch(() => null);
      index += 1;
    }

    for (const image of images.slice(0, 6)) {
      await downloadAndSend(conn, m, {
        url: image,
        kind: "image",
        caption: index === 0 ? `🖼️ *تويتر/X*\n> *${IDENTITY.signature}*` : "",
      }).catch(() => null);
      index += 1;
    }

    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/download/x_and_edits.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(formatDownloadError(err));
  }
};

handler.usage = ["تويتر"];
handler.category = "downloads";
handler.command = ["تويتر", "اكس_تحميل", "ايديت", "ايدت"];

export default handler;
