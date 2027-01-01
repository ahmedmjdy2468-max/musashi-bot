import {

  downloadTwitter,
  isTwitterUrl,
  downloadSignature,
  downloadAndSend,
} from "../../lib/downloaders.js";
import { IDENTITY } from "../../core/theme.js";
import { plainCreditLine } from "../../core/menuStyle.js";
import { searchTiktokVideos } from "../search/tiktok.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

const MAX_EDIT_VIDEOS = 10;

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
        `>② ردّ على أي فيديو أو صورة بـ .${command} لإعادة إرسالها مباشرة\n` +
        `>③ .${command} <اسم> [العدد] لجلب ايدات من تيك توك — مثال: .${command} تانجيرو 5\n\n` +
        `*يدعم:* فيديوهات · صور · عدة وسائط في تغريدة واحدة\n\n` +
        `${downloadSignature()}`
    );
  }

  if (!isTwitterUrl(url) && /^https?:\/\//i.test(url)) {
    return m.reply([
            `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
            `┃ أرسل رابط تغريدة صالحاً من تويتر/X (يحتوي status)، أو ردّ على وسائط لإعادة إرسالها مباشرة، أو اكتب اسم ايدت للبحث.`,
            `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  }

  if (!isTwitterUrl(url)) {
    const tokens = url.split(/\s+/).filter(Boolean);
    let count = 1;
    if (tokens.length > 1 && /^\d{1,2}$/.test(tokens[tokens.length - 1])) {
      count = Math.max(1, Math.min(MAX_EDIT_VIDEOS, parseInt(tokens.pop(), 10)));
    }
    const name = tokens.join(" ").slice(0, 80);
    if (!name) {
      return m.reply(
        `𝗠 *تحميل من تويتر / X + ايدت*\n\n` +
          `>① .${command} https://x.com/user/status/123456*\n` +
          `>② ردّ على أي فيديو أو صورة بـ .${command} لإعادة إرسالها مباشرة\n` +
          `>③ .${command} <اسم الشخصية> [العدد حتى ${MAX_EDIT_VIDEOS}] — مثال: .${command} تانجيرو 5\n\n` +
          `${downloadSignature()}`
      );
    }

    try {
      await m.react?.("⏳");
      let hits = await searchTiktokVideos(`${name} edit`, count);
      if (!hits.length) hits = await searchTiktokVideos(name, count);
      if (!hits.length) {
        await m.react?.("❌");
        return m.reply(`❌ لم أجد ايدات لـ *${name}*. جرّب اسماً آخر.`);
      }

      let sent = 0;
      for (let i = 0; i < hits.length; i++) {
        const title = String(hits[i].title || "").replace(/\s+/g, " ").trim().slice(0, 120);
        const caption =
          `🎬 *ايدت ${name}*\n` +
          (i === 0 && title ? `📝 ${title}\n` : "") +
          `> *${plainCreditLine()}*`;
        const ok = await downloadAndSend(conn, m, {
          url: hits[i].videoUrl,
          kind: "video",
          caption,
        }).then(() => true).catch(() => false);
        if (ok) sent += 1;
      }

      if (!sent) throw new Error("تعذّر إرسال أي مقطع من نتائج البحث.");
      await m.react?.("✅");
      return;
    } catch (err) {
      console.error("[MUSASHI][plugins/download/x_and_edits.js] edit-search exception", err?.stack || err);
      await m.react?.("❌");
      return m.reply(formatDownloadError(err));
    }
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
