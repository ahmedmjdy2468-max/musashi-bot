/**
 * 🔱 MUSASHI BOT · modules/tools/circle_video.js
 * فيديو دائري — يقصّ الفيديو المُردَّد عليه بشكل دائرة على خلفية سوداء
 * عبر ffmpeg المحلي (بلا خدمات خارجية).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { ffmpegPath } from "../../lib/ffmpeg-resolver.js";
import { IDENTITY } from "../../core/theme.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

const SIZE = 480;          // قطر الدائرة (مربع 480×480)
const MAX_SECONDS = 30;    // أقصى مدة معالجة
const TIMEOUT_MS = 120000; // مهلة ffmpeg

/**
 * يحوّل فيديو (Buffer) إلى فيديو دائري: محتوى مقصوص على شكل دائرة وسط مربع بخلفية سوداء.
 * @param {Buffer} inputBuffer
 * @returns {Promise<Buffer>} MP4 دائري
 */
export async function makeCircleVideo(inputBuffer) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-circle-"));
  const inFile = path.join(dir, "in.bin");
  const outFile = path.join(dir, "out.mp4");
  try {
    fs.writeFileSync(inFile, inputBuffer);
    const half = SIZE / 2;
    const vf = [
      `scale=${SIZE}:${SIZE}:force_original_aspect_ratio=increase`,
      `crop=${SIZE}:${SIZE}`,
      "format=rgba",
      `geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lt(hypot(X-${half - 0.5},Y-${half - 0.5}),${half - 1}),255,0)'`,
      "format=yuv420p",
    ].join(",");

    await new Promise((resolve, reject) => {
      const args = [
        "-y", "-i", inFile, "-t", String(MAX_SECONDS),
        "-vf", vf,
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "28",
        "-c:a", "copy",
        "-movflags", "+faststart",
        outFile,
      ];
      const proc = spawn(ffmpegPath, args, { stdio: ["ignore", "ignore", "pipe"] });
      let stderr = "";
      const timer = setTimeout(() => {
        proc.kill("SIGKILL");
        reject(new Error("انتهت مهلة معالجة الفيديو"));
      }, TIMEOUT_MS);
      proc.stderr.on("data", (d) => { stderr += d; if (stderr.length > 8000) stderr = stderr.slice(-4000); });
      proc.on("error", (e) => { clearTimeout(timer); reject(e); });
      proc.on("close", (code) => {
        clearTimeout(timer);
        if (code === 0 && fs.existsSync(outFile) && fs.statSync(outFile).size > 0) resolve();
        else reject(new Error(`ffmpeg exit=${code}: ${stderr.split("\n").filter(Boolean).slice(-2).join(" | ") || "بدون تفاصيل"}`));
      });
    });

    return fs.readFileSync(outFile);
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
}

const handler = async (m, { conn }) => {
  const target = m.quoted || m;
  const mime = target?.mimetype || target?.msg?.mimetype || "";
  if (!/video|gif|mp4/i.test(mime) || typeof target?.download !== "function") {
    return m.reply(
      "⭕ ردّ على *فيديو* بالأمر `.فيديو_دائري` لقصّه على شكل دائرة.\n> الحد الأقصى للمعالجة: 30 ثانية"
    );
  }
  try {
    await m.react?.("⏳");
    const raw = await target.download();
    const out = await makeCircleVideo(raw);
    await conn.sendMessage(
      m.chat,
      {
        video: out,
        mimetype: "video/mp4",
        caption: `⭕ *فيديو دائري جاهز!*\n> *${IDENTITY.signature}*`,
      },
      { quoted: m }
    );
    await m.react?.("✅");
  } catch (err) {
    await m.react?.("❌");
    return m.reply(`❌ تعذّر إنشاء الفيديو الدائري: ${publicArabicFailure(err, "حاول لاحقاً")}`);
  }
};

handler.command = ["فيديو_دائري", "دائري_فيديو", "فيديو_داائري"];
handler.category = "tools";
handler.usage = ["فيديو_دائري (بالرد على فيديو)"];
handler.desc = "قصّ الفيديو المُردَّد عليه بشكل دائرة وسط مربع بخلفية سوداء (حتى 30 ثانية)";

export default handler;
