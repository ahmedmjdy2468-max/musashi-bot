import {

  downloadTiktok,
  isTiktokUrl,
  downloadSignature,
  downloadAndSend,
} from "../../lib/downloaders.js";
import { IDENTITY, getThemeImage, createAdReplyContext, formatBox } from "../../core/theme.js";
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



const AUDIO_COMMANDS = new Set(["تيك_صوت", "ttmp3", "صوت_تيك"]);

const handler = async (m, { conn, command, text }) => {
  const url = String(text || "").trim();

  if (!url) {
    return m.reply(
      [
        `╭─┈─┈─⟞ 🎵 تيك توك ⟝─┈─┈─╮`,
        `┃ *الاستخدام:*`,
        `┃ • *.${command} <رابط الفيديو>*`,
        `┃ • *.تيك_صوت <الرابط>* ← صوت فقط`,
        `┃`,
        `┃ يدعم: tiktok.com · douyin · vt.tiktok`,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
        `${downloadSignature()}`,
      ].join("\n")
    );
  }

  if (!isTiktokUrl(url)) {
    return m.reply(
      [
        `╭─┈─┈─⟞ ❌ رابط غير صالح ⟝─┈─┈─╮`,
        `┃ أرسل رابط تيك توك صالحاً`,
        `┃ (tiktok.com أو douyin.com)`,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      ].join("\n")
    );
  }

  try {
    await m.react?.("⏳");
    const data = await downloadTiktok(url);
    const wantAudio = AUDIO_COMMANDS.has(String(command || "").toLowerCase());

    /* ───── صور (سلايدشو) ───── */
    if (data.type === "image") {
      const caption =
        `🖼️ *${data.title || "صور تيك توك"}*\n` +
        (data.author ? `👤 *${data.author}*\n` : "") +
        `📊 *عدد الصور:* ${data.images.length}\n` +
        `> *${IDENTITY.signature}*`;

      await conn.sendMessage(m.chat, { text: caption }, { quoted: m });

      for (const img of data.images.slice(0, 10)) {
        await downloadAndSend(conn, m, { url: img, kind: "image" }).catch(() => null);
      }

      await m.react?.("✅");
      return;
    }

    /* ───── صوت فقط ───── */
    if (wantAudio) {
      if (!data.audioUrl) throw new Error("❌ لم يُعثر على مقطع صوتي منفصل لهذا الفيديو.");
      await downloadAndSend(conn, m, {
        url: data.audioUrl,
        kind: "audio",
        filename: (data.title || "tiktok-audio").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 60),
      });
      await m.react?.("✅");
      return;
    }

    /* ───── فيديو ───── */
    const caption = formatBox("تيك توك", [
      data.title ? `📝 *الوصف:* ${String(data.title).slice(0, 120)}` : null,
      data.author ? `👤 *الحساب:* ${data.author}` : null,
      data.duration ? `⏱️ *المدة:* ${data.duration}s` : null,
      `🌐 *المصدر:* ${data.provider}`,
    ]);

    await conn.sendMessage(
      m.chat,
      {
        text: caption,
        contextInfo: createAdReplyContext(m.sender, {
          bot: null,
          title: data.title || IDENTITY.botName,
          body: data.author || IDENTITY.signature,
          img: data.cover || getThemeImage(null),
        }),
      },
      { quoted: m }
    );

    await downloadAndSend(conn, m, {
      url: data.videoUrl,
      kind: "video",
      caption: `🎬 *${(data.title || "مقطع تيك توك").slice(0, 100)}*\n> *${IDENTITY.signature}*`,
      timeoutMs: 180000,
    });

    /* الصوت المنفصل يُرسل فقط عند طلبه بالأمر — لتقليل الإزعاج */

    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/download/tiktok.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(formatDownloadError(err));
  }
};

handler.usage = ["تيك", "تيك_صوت"];
handler.category = "downloads";
handler.command = ["تيك", "تيك_توك", "تيك_صوت", "صوت_تيك", "دويين"];


handler.desc = "تحميل فيديو تيك توك بدون علامة مائية";
export default handler;
