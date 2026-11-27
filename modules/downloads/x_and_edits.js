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
  const q = m.quoted;
  const qMime = q?.mimetype || q?.msg?.mimetype || "";

  /* وضع «إرسال مباشر»: ردّ على فيديو أو صورة → إعادة إرسالها كفيديو/صورة بلا رابط
   * (نفس سلوك بوتات meowsab الحديثة — كان الأمر سابقاً يطلب رابطاً دائماً). */
  if (!url && q && /video|image|document|webp/.test(qMime)) {
    try {
      await m.react?.("⏳");
      const buffer = await q.download();
      if (!buffer) throw new Error("تعذّر تحميل الوسائط المقتبسة.");
      const isVideo = /video|webp/.test(qMime);
      await conn.sendMessage(
        m.chat,
        isVideo
          ? { video: buffer, mimetype: "video/mp4", caption: `🎬 *إعادة إرسال مباشرة*\n> *${IDENTITY.signature}*` }
          : { image: buffer, caption: `🖼️ *إعادة إرسال مباشرة*\n> *${IDENTITY.signature}*` },
        { quoted: m }
      );
      await m.react?.("✅");
      return;
    } catch (err) {
      await m.react?.("❌");
      console.error("[MUSASHI][plugins/download/x_and_edits.js] direct-send exception", err?.stack || err);
      return m.reply(formatDownloadError(err));
    }
  }

  if (!url) {
    return m.reply(
      `𝕏 *تحميل من تويتر / X + إعادة إرسال مباشرة*\n\n` +
        `>① .${command} https://x.com/user/status/123456*\n` +
        `>② ردّ على أي فيديو أو صورة بـ .${command} لإعادة إرسالها مباشرة\n\n` +
        `*يدعم:* فيديوهات · صور · عدة وسائط في تغريدة واحدة\n\n` +
        `${downloadSignature()}`
    );
  }

  if (!isTwitterUrl(url)) {
    return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ أرسل رابط تغريدة صالحاً من تويتر/X (يحتوي status)، أو ردّ على وسائط لإعادة إرسالها مباشرة.`,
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
