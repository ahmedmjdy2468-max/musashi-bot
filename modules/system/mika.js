import fs from "node:fs";
import path from "node:path";
import {
  IDENTITY,
  MUSASHI_MEDIA_DIR,
  getThemeImage,
  getRandomMusashiVideo,
  ensureOptimizedVideo,
} from "../../core/theme.js";

export const MIKA_VIDEO_PATH = path.join(MUSASHI_MEDIA_DIR, "mika.mp4");

const handler = async (m, { conn, bot }) => {
  const caption = [
    `╭─┈─┈─⟞ ⚔️ 𝑴𝑰𝑲𝑨 • ميكا ⟝─┈─┈─╮`,
    `┃ 🎬 *${IDENTITY.botName}*`,
    `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
    `> *${IDENTITY.signature}*`,
  ].join("\n");

  const videoCandidate = fs.existsSync(MIKA_VIDEO_PATH)
    ? MIKA_VIDEO_PATH
    : getRandomMusashiVideo();

  if (videoCandidate && fs.existsSync(videoCandidate)) {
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
  }

  await conn.msgUrl(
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
};

handler.command = ["ميكا"];
handler.category = "info";
handler.usage = ["ميكا"];
handler.desc = "عرض فيديو ميكا الخاص ببوت موساشي";

export default handler;
