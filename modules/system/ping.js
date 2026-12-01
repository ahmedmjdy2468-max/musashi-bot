/**
 * 🔱 MUSASHI BOT · modules/system/ping.js
 * بنج بنمط SERVER LIVE — زمن الاستجابة + حالة السيرفر الكاملة:
 * مدة التشغيل، الرام، المعالج، النظام، نسخة Node — مع فيديو موساشي.
 */
import fs from "node:fs";
import os from "node:os";
import {
  IDENTITY,
  getThemeImage,
  getRandomMusashiVideo,
  ensureOptimizedVideo,
} from "../../core/theme.js";

function formatUptime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const mm = Math.floor((total % 3600) / 60);
  const parts = [];
  if (d) parts.push(`${d}ي`);
  if (h) parts.push(`${h}س`);
  parts.push(`${mm}د`);
  return parts.join(" ");
}

function mb(bytes) {
  return `${(Number(bytes) / (1024 * 1024)).toFixed(0)}MB`;
}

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

  const rss = process.memoryUsage().rss;
  const totalMem = os.totalmem();
  const ramPct = Math.min(100, (rss / totalMem) * 100).toFixed(1);
  const cores = os.cpus().length || 1;
  const load1 = os.loadavg()[0] || 0;
  const cpuPct = Math.min(100, (load1 / cores) * 100).toFixed(1);

  const caption = [
    "╭─┈─┈─⟞ 🟢 SERVER LIVE ⟝─┈─┈─╮",
    "┃ ⚡ الزمن: *" + ping.toFixed(0) + " ms* — " + quality,
    "┃ ⏱️ تشغيل البوت: *" + formatUptime(process.uptime()) + "*",
    "┃ 🧠 الرام: *" + mb(rss) + "* / " + mb(totalMem) + " (" + ramPct + "%)",
    "┃ ⚙️ المعالج: *" + cores + " نواة* (تحميل " + cpuPct + "%)",
    "┃ 💻 النظام: *" + os.platform() + " " + os.arch() + "*",
    "┃ 🟢 Node *" + process.version + "*",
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
handler.desc = "حالة السيرفر المباشرة SERVER LIVE — زمن الاستجابة ومدة التشغيل والرام والمعالج والنظام ونسخة Node";

export default handler;
