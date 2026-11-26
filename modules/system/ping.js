import fs from "node:fs";
import {
  IDENTITY,
  getThemeImage,
  getRandomMusashiVideo,
  ensureOptimizedVideo,
} from "../../core/theme.js";

const handler = async (m, { conn, bot }) => {
  const start = process.hrtime.bigint();
  await conn.sendMessage(
    m.chat,
    {
      text: [
        "╭─┈─┈─⟞ 🏓 قياس السرعة ⟝─┈─┈─╮",
        "┃ جاري حساب زمن الاستجابة...",
        "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
      ].join("\n"),
    },
    { quoted: m }
  );
  const end = process.hrtime.bigint();
  const ping = Number(end - start) / 1e6;

  let quality = "🟢 ممتاز";
  if (ping > 800) quality = "🔴 بطيء";
  else if (ping > 350) quality = "🟡 متوسط";

  const caption = [
    "╭─┈─┈─⟞ ⚡ سرعة البوت ⟝─┈─┈─╮",
    "┃ الزمن: *" + ping.toFixed(0) + " ms*",
    "┃ الحالة: " + quality,
    "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
    "> *" + IDENTITY.signature + "*",
  ].join("\n");

  const videoCandidate = getRandomMusashiVideo();
  if (videoCandidate && fs.existsSync(videoCandidate)) {
    try {
      const optimizedPath = await ensureOptimizedVideo(videoCandidate);
      return await conn.sendMessage(
        m.chat,
        {
          video: fs.readFileSync(optimizedPath),
          mimetype: "video/mp4",
          caption,
        },
        { quoted: m }
      );
    } catch {}
  }

  if (typeof conn.msgUrl === "function") {
    return await conn.msgUrl(
      m.chat,
      caption,
      {
        img: getThemeImage(bot),
        title: IDENTITY.botName,
        body: IDENTITY.signature,
        big: false,
      },
      global.reply_status || m
    );
  }

  return m.reply(caption);
};

handler.command = ["بنج", "بوم", "تست"];
handler.category = "info";
handler.usage = ["بنج", "بوم"];
handler.desc = "قياس سرعة استجابة البوت بالملي ثانية مع عرض فيديو موساشي";

export default handler;
