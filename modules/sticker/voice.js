import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { IDENTITY, getFfmpegBin } from "../../core/theme.js";

const execFileAsync = promisify(execFile);

const TMP_DIR = path.join(os.tmpdir(), "musashi-sound");

const FRAME = "❖━═━━━═╊⊰❄️⊱╉═━━━═━❖";

function usageMessage() {
  return [
    FRAME,
    `┃ ⌯🎵︙ *ملصق بصوت*`,
    `┃ ⌯①︙ ردّ على ملصق ثم صوت/فيديو بـ *.صوتي*`,
    `┃ ⌯②︙ أو ردّ على فيديو وحده لإنشاء ملصق بصوته`,
    IDENTITY.botName,
    FRAME,
    `> *𝙱𝚈┇${monoText(IDENTITY.developerName)}*`,
  ].join("\n");
}

const MONO_MAP = (() => {
  const map = new Map();
  for (let i = 0; i < 26; i++) {
    map.set(String.fromCharCode(97 + i), String.fromCodePoint(0x1d68a + i));
    map.set(String.fromCharCode(65 + i), String.fromCodePoint(0x1d670 + i));
  }
  for (let i = 0; i < 10; i++) {
    map.set(String(i), String.fromCodePoint(0x1d7f6 + i));
  }
  return map;
})();

function monoText(text) {
  return String(text || "")
    .split("")
    .map((ch) => MONO_MAP.get(ch) ?? ch)
    .join("");
}

async function toSoundVideo(buffer, mimetype) {
  fs.mkdirSync(TMP_DIR, { recursive: true });
  const id = `${Date.now()}_${Math.floor(Math.random() * 100000)}`;
  const ext = String(mimetype || "").includes("webp") ? "webp" : "mp4";
  const inPath = path.join(TMP_DIR, `in_${id}.${ext}`);
  const outPath = path.join(TMP_DIR, `out_${id}.mp4`);
  fs.writeFileSync(inPath, buffer);

  const args =
    ext === "webp"
      ? ["-i", inPath, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", outPath, "-y"]
      : ["-i", inPath, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", outPath, "-y"];

  try {
    await execFileAsync(await getFfmpegBin(), args, { timeout: 90 * 1000, maxBuffer: 1024 * 1024 * 32 });
    return fs.readFileSync(outPath);
  } finally {
    for (const p of [inPath, outPath]) {
      try {
        fs.unlinkSync(p);
      } catch {}
    }
  }
}

const handler = async (m, { conn }) => {
  if (!m.quoted) return m.reply(usageMessage());

  const q = m.quoted;
  const mimetype = String(q.mimetype || "");
  const isSticker = mimetype.includes("webp") || q.type === "sticker";
  const isVideo = mimetype.startsWith("video/") || q.type === "video";

  if (!isSticker && !isVideo) {
    return m.reply(usageMessage());
  }

  try {
    const source = await q.download();
    if (!source || !source.length) throw new Error("empty download");
    const mp4 = await toSoundVideo(source, mimetype);
    await conn.sendMessage(
      m.chat,
      {
        video: mp4,
        mimetype: "video/mp4",
        caption: `🎵 *ملصق بصوت* — ${isSticker ? "تحويل الملصق إلى فيديو" : "فيديو مع الصوت"} ✅\n> *${IDENTITY.signature}*`,
      },
      { quoted: global.reply_status || m }
    );
  } catch (error) {
    console.error("[MUSASHI][plugins/sticker/voice.js] exception", error?.stack || error);
    return m.reply(
      [
        "╭─┈┈┈┈⪧ ❌ خطأ ⪨┈┈┈┈─╮",
        "┃ تعذّر تحويل الوسائط إلى ملصق بصوت.",
        "┃ تأكد أن الردّ على ملصق متحرك أو فيديو قصير.",
        "╰─┈┈┈┈⪧ ⚔️ ⪨┈┈┈┈─╯",
      ].join("\n")
    );
  }
};

handler.command = ["صوتي"];
handler.category = "sticker";
handler.usage = ["صوتي (رد على ملصق أو فيديو)"];
handler.desc = "ملصق بصوت — تحويل الملصق المتحرك إلى فيديو، أو الفيديو إلى ملصق يحتفظ بصوته";

export default handler;
