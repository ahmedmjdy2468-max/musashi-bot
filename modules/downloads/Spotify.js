import {

  downloadSpotify,
  isSpotifyUrl,
  downloadSignature,
  downloadAndSend,
} from "../../lib/downloaders.js";
import { IDENTITY, createAdReplyContext } from "../../core/theme.js";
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
      `🎧 *تحميل من سبوتيفاي*\n\n` +
        `> *.${command} https://open.spotify.com/track/xxxx*\n\n` +
        `*يدعم:* مقطع · ألبوم · قائمة تشغيل\n\n` +
        `${downloadSignature()}`
    );
  }

  if (!isSpotifyUrl(url)) {
    return m.reply([
        `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
        `┃ أرسل رابط سبوتيفاي صالحاً (track / album / playlist).`,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      ].join("\n"));
  }

  try {
    await m.react?.("⏳");
    const track = await downloadSpotify(url);

    await conn.sendMessage(
      m.chat,
      {
        text:
          `🎧 *${track.title || "Spotify"}*\n` +
          `🌐 *المصدر:* ${track.provider}\n` +
          `⏳ *جاري الإرسال…*\n> *${IDENTITY.signature}*`,
        contextInfo: createAdReplyContext(m.sender, {
          bot: null,
          title: track.title || IDENTITY.botName,
          body: "Spotify",
          img: track.thumbnail || "",
        }),
      },
      { quoted: m }
    );

    await downloadAndSend(conn, m, {
      url: track.url,
      kind: "audio",
      filename: (track.title || "musashi-spotify").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 70),
      timeoutMs: 240000,
    });

    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/download/Spotify.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(formatDownloadError(err));
  }
};

handler.usage = ["اسبوتي"];
handler.category = "downloads";
handler.command = ["اسبوتي", "سبوتيفاي", "سبوتي"];


handler.desc = "تحميل مقطع من سبوتيفاي";
export default handler;
