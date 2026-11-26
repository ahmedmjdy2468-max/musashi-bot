import { exec } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { SPARK_DIVIDER, plainCreditLine } from "../../core/menuStyle.js";

const execAsync = promisify(exec);

const handler = async (m, { conn }) => {
  const q = m.quoted;
  const isMedia = Boolean(
    q && (q.mimetype?.startsWith("audio/") || q.mimetype?.startsWith("video/"))
  );

  if (!isMedia) {
    return m.reply(
      `${SPARK_DIVIDER}\n` +
        ` | 🎤 : تحويل إلى رسالة صوتية\n` +
        ` | 💡 : رد على ملف صوت أو فيديو\n` +
        ` | ⌨️ : .صوتي\n` +
        ` | ✏️ : يفصل الصوت من الفيديو ويرسله كرسالة صوتية\n` +
        `${SPARK_DIVIDER}\n` +
        `> *${plainCreditLine()}*`
    );
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-voice-"));
  try {
    await m.react?.("⏳");
    const inputBuffer = await q.download();
    const ext = q.mimetype?.includes("video") ? "mp4" : "m4a";
    const inputPath = path.join(tmp, `input.${ext}`);
    const outputPath = path.join(tmp, "voice.opus");
    fs.writeFileSync(inputPath, inputBuffer);

    await execAsync(
      `ffmpeg -i "${inputPath}" -vn -ac 1 -ar 16000 -c:a libopus -b:a 48k "${outputPath}" -y`,
      { timeout: 120000 }
    );

    const voice = fs.readFileSync(outputPath);
    await conn.sendMessage(
      m.chat,
      { audio: voice, mimetype: "audio/ogg; codecs=opus", ptt: true },
      { quoted: m }
    );
    await m.react?.("✅");
  } catch (err) {
    await m.react?.("❌");
    return m.reply(`❌ تعذّر التحويل الصوتي: ${err?.message || "تأكد من وجود ffmpeg"}\n> *${plainCreditLine()}*`);
  } finally {
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
    } catch {}
  }
};

handler.command = ["صوتي"];
handler.category = "voices";
handler.usage = ["صوتي (رد على صوت أو فيديو)"];
handler.desc = "فصل الصوت من فيديو أو تحويل الصوت إلى رسالة صوتية (ptt)";

export default handler;
