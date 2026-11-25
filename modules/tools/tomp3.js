import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const MAX_AUDIO_INPUT_BYTES = 40 * 1024 * 1024; // 40MB

async function resolveFfmpegBin() {
  try {
    const mod = await import("../../lib/ffmpeg-resolver.js");
    if (mod?.ffmpegPath) return mod.ffmpegPath;
  } catch {}
  return "ffmpeg";
}

/**
 * .لصوت / .الى_صوت
 * استخراج الصوت من فيديو أو تحويل مقطع صوتي إلى MP3 بأمان ومهلة زمنية وتنظيف مؤقت مضمون.
 */
const toAudio = async (m, { conn }) => {
  let inputPath = "";
  let audioPath = "";
  try {
    if (!m.quoted) {
      return m.reply(
        [
          "╭─┈─┈─⟞ 🎵 لصوت ⟝─┈─┈─╮",
          "┃ ردّ على *فيديو* أو *صوت* لاستخراج/تحويله إلى MP3.",
          "┃ مثال: رد على فيديو ثم اكتب *.لصوت*",
          "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
        ].join("\n")
      );
    }

    const tmp = path.join(process.cwd(), "tmp");
    if (!fs.existsSync(tmp)) fs.mkdirSync(tmp, { recursive: true });

    const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    inputPath = path.join(tmp, `${stamp}_in`);
    audioPath = path.join(tmp, `${stamp}.mp3`);

    const buffer = await m.quoted.download();
    if (!buffer || !buffer.length) {
      return m.reply("❌ لم أستطع تحميل المقطع. جرّب مرة أخرى.");
    }
    if (buffer.length > MAX_AUDIO_INPUT_BYTES) {
      return m.reply("⚠️ حجم المقطع يتجاوز الحد المسموح للتحويل الصوتي (40 ميجابايت).");
    }

    fs.writeFileSync(inputPath, buffer);
    const bin = await resolveFfmpegBin();

    await execFileAsync(
      bin,
      ["-y", "-i", inputPath, "-vn", "-acodec", "libmp3lame", "-q:a", "2", audioPath],
      { timeout: 60_000, maxBuffer: 5 * 1024 * 1024 }
    );

    if (!fs.existsSync(audioPath) || fs.statSync(audioPath).size < 100) {
      return m.reply("❌ فشل استخراج الصوت. تأكد أن المقطع يحتوي على مسار صوتي صالح.");
    }

    await conn.sendMessage(
      m.chat,
      { audio: fs.readFileSync(audioPath), mimetype: "audio/mpeg", ptt: false },
      { quoted: m }
    );
  } catch (e) {
    console.error("[MUSASHI][plugins/tools/tomp3.js] exception", e?.message || e);
    await m.reply(
      [
        "╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮",
        "┃ تعذّر تحويل المقطع إلى MP3.",
        "┃ تأكد أنك ترد على فيديو أو صوت صالح وأن حجمه مناسب.",
        "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
      ].join("\n")
    );
  } finally {
    if (inputPath) try { fs.unlinkSync(inputPath); } catch {}
    if (audioPath) try { fs.unlinkSync(audioPath); } catch {}
  }
};

toAudio.usage = ["لصوت"];
toAudio.category = "tools";
toAudio.command = ["لصوت", "الى_صوت", "الىصوت"];
toAudio.desc = "استخراج الصوت من فيديو أو تحويل مقطع صوتي إلى ملف MP3";
export default toAudio;
