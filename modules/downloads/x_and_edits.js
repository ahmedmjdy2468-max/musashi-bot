import { IDENTITY } from "../../core/theme.js";
import { sendOfficialTiktokSearch } from "../search/tiktok.js";
import { publicArabicFailure } from "../../core/publicCopy.js";
import { officialMediaPageUrl, sendOfficialMediaPage } from "../../lib/officialMedia.js";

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
      `𝕏 *تويتر الرسمي + إعادة إرسال مباشرة*\n\n` +
        `>① .${command} رابط التغريدة ← يفتح الصفحة الرسمية\n` +
        `>② ردّ على أي فيديو أو صورة بـ .${command} لإعادة إرسالها مباشرة\n` +
        `>③ .${command} <اسم الشخصية> — يفتح بحث تيك توك الرسمي بزر أخضر\n\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  if (!officialMediaPageUrl("twitter", url) && /^https?:\/\//i.test(url)) {
    return m.reply([
            `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
            `┃ أرسل رابط تغريدة صالحاً من تويتر/X (يحتوي status)، أو ردّ على وسائط لإعادة إرسالها مباشرة، أو اكتب اسم ايدت للبحث.`,
            `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  }

  if (!officialMediaPageUrl("twitter", url)) {
    const tokens = url.split(/\s+/).filter(Boolean);
    let count = 1;
    if (tokens.length > 1 && /^\d{1,2}$/.test(tokens[tokens.length - 1])) {
      count = Math.max(1, Math.min(MAX_EDIT_VIDEOS, parseInt(tokens.pop(), 10)));
    }
    const name = tokens.join(" ").slice(0, 80);
    if (!name) {
      return m.reply(
        `𝕏 *تويتر الرسمي + ايدت*\n\n` +
          `>① .${command} رابط التغريدة ← يفتح الصفحة الرسمية\n` +
          `>② ردّ على أي فيديو أو صورة بـ .${command} لإعادة إرسالها مباشرة\n` +
          `>③ .${command} <اسم الشخصية> — يفتح بحث تيك توك الرسمي بزر أخضر\n\n` +
          `> *${IDENTITY.signature}*`
      );
    }

    try {
      await m.react?.("⏳");
      await sendOfficialTiktokSearch(m, conn, command, `${name} edit`);
      await m.react?.("✅");
      return;
    } catch (err) {
      console.error("[MUSASHI][plugins/download/x_and_edits.js] edit-search exception", err?.stack || err);
      await m.react?.("❌");
      return m.reply(formatDownloadError(err));
    }
  }

  await m.react?.("⏳");
  await sendOfficialMediaPage(conn, m, {
    command,
    kind: "twitter",
    page: officialMediaPageUrl("twitter", url),
  });
  await m.react?.("✅");
};

handler.usage = ["تويتر"];
handler.category = "downloads";
handler.command = ["تويتر", "اكس_تحميل", "ايديت", "ايدت"];

export default handler;
