import os from "os";
import { IDENTITY, getThemeImage } from "../../core/theme.js";

const handler = async (m, { conn, bot }) => {
  const used = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
  const free = (os.freemem() / 1024 / 1024).toFixed(1);
  const total = (os.totalmem() / 1024 / 1024).toFixed(1);
  const heap = (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(1);

  const txt = [
    "╭─┈─┈─⟞ 🧠 الذاكرة ⟝─┈─┈─╮",
    `┃ 📉 المستخدم: *${used} MB*`,
    `┃ 📦 Heap: *${heap} MB*`,
    `┃ 🟢 المتبقي: *${free} MB*`,
    `┃ 📊 إجمالي الجهاز: *${total} MB*`,
    "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
    `> *${IDENTITY.signature}*`,
  ].join("\n");

  if (typeof conn.msgUrl === "function") {
    return await conn.msgUrl(
      m.chat,
      txt,
      {
        img: getThemeImage(bot),
        title: IDENTITY.botName,
        body: IDENTITY.signature,
        big: false,
        mentions: [m.sender],
      },
      global.reply_status
    );
  }
  return m.reply(txt);
};

handler.command = ["الرام", "رام", "رام_البوت"];
handler.aliases = ["ram"];
handler.category = "info";
handler.usage = ["الرام"];
handler.desc = "عرض استهلاك ذاكرة البوت والجهاز";
export default handler;
