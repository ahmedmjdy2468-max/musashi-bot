import {

  downloadThreads,
  isThreadsUrl,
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
      `🧵 *تحميل من ثريدز*\n\n` +
        `> *.${command} https://www.threads.net/@user/post/xxxx*\n\n` +
        `${downloadSignature()}`
    );
  }

  if (!isThreadsUrl(url)) {
    return m.reply([
        `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
        `┃ أرسل رابط منشور ثريدز صالحاً.`,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      ].join("\n"));
  }

  try {
    await m.react?.("⏳");
    const data = await downloadThreads(url);
    const videos = data.videos || [];
    const images = data.images || [];

    if (!videos.length && !images.length) throw new Error("❌ لا توجد وسائط في هذا المنشور.");

    await m.reply(
      `🧵 *ثريدز*\n` +
        (data.text ? `📝 ${String(data.text).slice(0, 120)}\n` : "") +
        `📦 *عدد الوسائط:* ${videos.length + images.length}\n` +
        `> *${IDENTITY.signature}*`
    );

    let index = 0;
    for (const item of [...videos, ...images].slice(0, 10)) {
      const kind = videos.includes(item) ? "video" : "image";
      await downloadAndSend(conn, m, {
        url: item,
        kind,
        caption: index === 0 ? `🧵 *ثريدز*\n> *${IDENTITY.signature}*` : "",
      }).catch(() => null);
      index += 1;
    }

    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/download/threads.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(formatDownloadError(err));
  }
};

handler.usage = ["ثريدز"];
handler.category = "downloads";
handler.command = ["ثريدز"];


handler.desc = "تحميل وسائط من ثريدز";
export default handler;
