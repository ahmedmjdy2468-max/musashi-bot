import {

  downloadFacebook,
  isFacebookUrl,
  downloadSignature,
  downloadAndSend,
} from "../../lib/downloaders.js";
import { IDENTITY, getThemeImage, createAdReplyContext } from "../../core/theme.js";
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
      `📘 *تحميل من فيسبوك*\n\n` +
        `> *.${command} https://www.facebook.com/reel/xxxx*\n` +
        `> *.${command} https://fb.watch/xxxx*\n\n` +
        `${downloadSignature()}`
    );
  }

  if (!isFacebookUrl(url)) {
    return m.reply([
        `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
        `┃ أرسل رابط فيسبوك صالحاً (facebook.com أو fb.watch).`,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      ].join("\n"));
  }

  try {
    await m.react?.("⏳");
    const data = await downloadFacebook(url);

    await conn.sendMessage(
      m.chat,
      {
        text: `📘 *فيديو فيسبوك*\n🎚️ *الجودة:* ${data.quality || "HD"}\n⏳ *جاري الإرسال…*`,
        contextInfo: createAdReplyContext(m.sender, {
          bot: null,
          title: data.title || IDENTITY.botName,
          body: `Facebook • ${data.quality || "HD"}`,
          img: getThemeImage(null),
        }),
      },
      { quoted: m }
    );

    await downloadAndSend(conn, m, {
      url: data.url,
      kind: "video",
      caption: `📘 *فيديو فيسبوك* (${data.quality || "HD"})\n> *${IDENTITY.signature}*`,
      timeoutMs: 240000,
    });

    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/download/fb.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(formatDownloadError(err));
  }
};

handler.usage = ["فيس"];
handler.category = "downloads";
handler.command = ["فيس", "فيسبوك"];


handler.desc = "تحميل فيديو من فيسبوك";
export default handler;
