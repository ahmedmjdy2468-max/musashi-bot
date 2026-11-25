import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { IDENTITY, getFfmpegBin, normalizeArabic } from "../../core/theme.js";

const execFileAsync = promisify(execFile);

const TMP_DIR = path.join(process.cwd(), "tmp");
if (!fs.existsSync(TMP_DIR)) {
  fs.mkdirSync(TMP_DIR, { recursive: true });
}

function formatSize(bytes) {
  if (!bytes || bytes <= 0) return "0 KB";
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

/**
 * تحويل وقت مثل "10" أو "01:30" أو "00:01:30" إلى ثوانٍ
 * @param {string} val
 * @returns {number | null}
 */
export function parseTimeSeconds(val) {
  if (val === undefined || val === null) return null;
  const s = String(val).trim();
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) {
    return parseFloat(s);
  }
  const parts = s.split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return null;
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return null;
}

/**
 * بناء سلسلة فلاتر atempo في ffmpeg لأي سرعة بين 0.25 و 4.0
 * @param {number} speed
 * @returns {string}
 */
export function buildAtempoFilter(speed) {
  const filters = [];
  let rem = speed;
  while (rem > 2.0) {
    filters.push("atempo=2.0");
    rem /= 2.0;
  }
  while (rem < 0.5) {
    filters.push("atempo=0.5");
    rem /= 0.5;
  }
  filters.push(`atempo=${rem.toFixed(3)}`);
  return filters.join(",");
}

const handler = async (m, { conn, command, args }) => {
  const normCmd = normalizeArabic(command || "");
  const quoted = m.quoted || m;
  const mime = (quoted.msg || quoted).mimetype || quoted.mediaType || "";

  // =========================================================================
  // 1) قص الفيديو: .قص_فيديو / .فص_فيديو <بداية> <نهاية>
  // =========================================================================
  if (
    normCmd === normalizeArabic("قص_فيديو") ||
    normCmd === normalizeArabic("فص_فيديو") ||
    normCmd === normalizeArabic("تقطيع_فيديو") ||
    normCmd === "trim_video"
  ) {
    if (!/video/.test(mime)) {
      return m.reply(
        "🎬 *رد على مقطع فيديو مع تحديد وقت البداية والنهاية بالثواني أو (دقيقة:ثانية).*\n" +
          "📌 *مثال:* `.قص_فيديو 0 15` أو `.قص_فيديو 00:10 00:35`"
      );
    }

    const startSec = parseTimeSeconds(args[0]);
    const endSec = parseTimeSeconds(args[1]);
    if (startSec === null || endSec === null || endSec <= startSec) {
      return m.reply(
        "⚠️ *حدد وقت بداية ونهاية صحيحين (يجب أن تكون النهاية أكبر من البداية).*\n" +
          "📌 *مثال:* `.قص_فيديو 5 20`"
      );
    }

    const duration = endSec - startSec;
    if (duration > 300) {
      return m.reply("⚠️ أقصى مدة للمقطع المقصوص هي 5 دقائق (300 ثانية).");
    }

    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const inPath = path.join(TMP_DIR, `trim_in_${id}.mp4`);
    const outPath = path.join(TMP_DIR, `trim_out_${id}.mp4`);

    try {
      const buf = await quoted.download();
      if (!buf || !Buffer.isBuffer(buf)) {
        return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ تعذر تنزيل الفيديو المقتبس.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
      }
      fs.writeFileSync(inPath, buf);

      const ffmpegBin = await getFfmpegBin();
      await execFileAsync(
        ffmpegBin,
        [
          "-y",
          "-ss",
          String(startSec),
          "-to",
          String(endSec),
          "-i",
          inPath,
          "-c:v",
          "libx264",
          "-preset",
          "fast",
          "-crf",
          "26",
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "aac",
          "-b:a",
          "128k",
          "-movflags",
          "+faststart",
          outPath,
        ],
        { timeout: 60000 }
      );

      const outBuf = fs.readFileSync(outPath);
      return await conn.sendMessage(
        m.chat,
        {
          video: outBuf,
          mimetype: "video/mp4",
          caption:
            `✂️ *تم قص الفيديو بنجاح!*\n` +
            `⏱️ *الفترة:* من \`${startSec}s\` إلى \`${endSec}s\` (${duration.toFixed(1)} ثانية)\n` +
            `📦 *الحجم:* ${formatSize(outBuf.length)}\n` +
            `> *${IDENTITY.signature}*`,
        },
        { quoted: m }
      );
    } catch (err) {
        console.error("[MUSASHI][plugins/tools/video_tools.js] exception", err?.stack || err);
      return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    } finally {
      if (fs.existsSync(inPath)) try { fs.unlinkSync(inPath); } catch {}
      if (fs.existsSync(outPath)) try { fs.unlinkSync(outPath); } catch {}
    }
  }

  // =========================================================================
  // 2) ضغط الفيديو: .ضغط_فيديو
  // =========================================================================
  if (
    normCmd === normalizeArabic("ضغط_فيديو") ||
    normCmd === normalizeArabic("تقليل_حجم") ||
    normCmd === "compress_video"
  ) {
    if (!/video/.test(mime)) {
      return m.reply("🎬 *رد على مقطع فيديو لضغط حجمه مع الحفاظ على التوافق مع جميع الهواتف.*");
    }

    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const inPath = path.join(TMP_DIR, `comp_in_${id}.mp4`);
    const outPath = path.join(TMP_DIR, `comp_out_${id}.mp4`);

    try {
      const buf = await quoted.download();
      if (!buf || !Buffer.isBuffer(buf)) {
        return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ تعذر تنزيل الفيديو المقتبس.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
      }
      fs.writeFileSync(inPath, buf);

      const ffmpegBin = await getFfmpegBin();
      await execFileAsync(
        ffmpegBin,
        [
          "-y",
          "-i",
          inPath,
          "-c:v",
          "libx264",
          "-preset",
          "fast",
          "-crf",
          "30",
          "-pix_fmt",
          "yuv420p",
          "-vf",
          "scale='min(640,iw)':-2",
          "-c:a",
          "aac",
          "-b:a",
          "96k",
          "-movflags",
          "+faststart",
          outPath,
        ],
        { timeout: 60000 }
      );

      const outBuf = fs.readFileSync(outPath);
      const savedRatio =
        buf.length > outBuf.length
          ? `${(((buf.length - outBuf.length) / buf.length) * 100).toFixed(1)}%`
          : "تم تحسين الترميز (H.264)";

      return await conn.sendMessage(
        m.chat,
        {
          video: outBuf,
          mimetype: "video/mp4",
          caption:
            `🗜️ *تم ضغط الفيديو بنجاح!*\n` +
            `📥 *الحجم الأصلي:* ${formatSize(buf.length)}\n` +
            `📤 *الحجم الجديد:* ${formatSize(outBuf.length)}\n` +
            `📉 *نسبة التوفير:* ${savedRatio}\n` +
            `> *${IDENTITY.signature}*`,
        },
        { quoted: m }
      );
    } catch (err) {
        console.error("[MUSASHI][plugins/tools/video_tools.js] exception", err?.stack || err);
      return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    } finally {
      if (fs.existsSync(inPath)) try { fs.unlinkSync(inPath); } catch {}
      if (fs.existsSync(outPath)) try { fs.unlinkSync(outPath); } catch {}
    }
  }

  // =========================================================================
  // 3) سرعة الفيديو: .سرعة_فيديو <0.5 إلى 2.0>
  // =========================================================================
  if (
    normCmd === normalizeArabic("سرعة_فيديو") ||
    normCmd === normalizeArabic("تسريع_فيديو") ||
    normCmd === "speed_video"
  ) {
    if (!/video/.test(mime)) {
      return m.reply(
        "🎬 *رد على مقطع فيديو مع تحديد معامل السرعة (من 0.25 إلى 4.0).*\n" +
          "📌 *مثال:* `.سرعة_فيديو 1.5` للتسريع أو `.سرعة_فيديو 0.5` للتبطيء"
      );
    }

    const speed = parseFloat(args[0]);
    if (Number.isNaN(speed) || speed < 0.25 || speed > 4.0) {
      return m.reply("⚠️ *حدد سرعة بين `0.25` و `4.0`.*\n📌 *مثال:* `.سرعة_فيديو 1.5`");
    }

    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const inPath = path.join(TMP_DIR, `spd_in_${id}.mp4`);
    const outPath = path.join(TMP_DIR, `spd_out_${id}.mp4`);

    try {
      const buf = await quoted.download();
      if (!buf || !Buffer.isBuffer(buf)) {
        return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ تعذر تنزيل الفيديو المقتبس.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
      }
      fs.writeFileSync(inPath, buf);

      const ptsFactor = (1 / speed).toFixed(4);
      const aFilter = buildAtempoFilter(speed);
      const ffmpegBin = await getFfmpegBin();

      try {
        await execFileAsync(
          ffmpegBin,
          [
            "-y",
            "-i",
            inPath,
            "-vf",
            `setpts=${ptsFactor}*PTS`,
            "-af",
            aFilter,
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-movflags",
            "+faststart",
            outPath,
          ],
          { timeout: 60000 }
        );
      } catch {
        // إذا كان الفيديو بدون مسار صوتي (صامت)
        await execFileAsync(
          ffmpegBin,
          [
            "-y",
            "-i",
            inPath,
            "-vf",
            `setpts=${ptsFactor}*PTS`,
            "-an",
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            outPath,
          ],
          { timeout: 60000 }
        );
      }

      const outBuf = fs.readFileSync(outPath);
      return await conn.sendMessage(
        m.chat,
        {
          video: outBuf,
          mimetype: "video/mp4",
          caption:
            `⏩ *تم تعديل سرعة الفيديو إلى \`${speed}x\` بنجاح!*\n` +
            `📦 *الحجم:* ${formatSize(outBuf.length)}\n` +
            `> *${IDENTITY.signature}*`,
        },
        { quoted: m }
      );
    } catch (err) {
        console.error("[MUSASHI][plugins/tools/video_tools.js] exception", err?.stack || err);
      return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    } finally {
      if (fs.existsSync(inPath)) try { fs.unlinkSync(inPath); } catch {}
      if (fs.existsSync(outPath)) try { fs.unlinkSync(outPath); } catch {}
    }
  }

  // =========================================================================
  // 4) عكس الفيديو أو الصوت: .اعكس
  // =========================================================================
  if (
    normCmd === normalizeArabic("اعكس") ||
    normCmd === normalizeArabic("عكس_فيديو") ||
    normCmd === "reverse_media"
  ) {
    if (!/video|audio/.test(mime)) {
      return m.reply("🔄 *رد على مقطع فيديو أو مقطع صوتي لعكسه من النهاية إلى البداية.*");
    }

    const isAudioOnly = /audio/.test(mime) && !/video/.test(mime);
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const inPath = path.join(TMP_DIR, `rev_in_${id}.${isAudioOnly ? "mp3" : "mp4"}`);
    const outPath = path.join(TMP_DIR, `rev_out_${id}.${isAudioOnly ? "ogg" : "mp4"}`);

    try {
      const buf = await quoted.download();
      if (!buf || !Buffer.isBuffer(buf)) {
        return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ تعذر تنزيل المقطع المقتبس.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
      }
      fs.writeFileSync(inPath, buf);

      const ffmpegBin = await getFfmpegBin();

      if (isAudioOnly) {
        await execFileAsync(
          ffmpegBin,
          [
            "-y",
            "-i",
            inPath,
            "-af",
            "areverse",
            "-vn",
            "-c:a",
            "libopus",
            "-b:a",
            "32k",
            "-ar",
            "48000",
            "-ac",
            "1",
            "-f",
            "ogg",
            outPath,
          ],
          { timeout: 60000 }
        );
        const outBuf = fs.readFileSync(outPath);
        return await conn.sendMessage(
          m.chat,
          {
            audio: outBuf,
            mimetype: "audio/ogg; codecs=opus",
            ptt: true,
          },
          { quoted: m }
        );
      }

      try {
        await execFileAsync(
          ffmpegBin,
          [
            "-y",
            "-i",
            inPath,
            "-vf",
            "reverse",
            "-af",
            "areverse",
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-movflags",
            "+faststart",
            outPath,
          ],
          { timeout: 60000 }
        );
      } catch {
        await execFileAsync(
          ffmpegBin,
          [
            "-y",
            "-i",
            inPath,
            "-vf",
            "reverse",
            "-an",
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            outPath,
          ],
          { timeout: 60000 }
        );
      }

      const outBuf = fs.readFileSync(outPath);
      return await conn.sendMessage(
        m.chat,
        {
          video: outBuf,
          mimetype: "video/mp4",
          caption: `🔄 *تم عكس الفيديو من النهاية للبداية بنجاح!*\n> *${IDENTITY.signature}*`,
        },
        { quoted: m }
      );
    } catch (err) {
        console.error("[MUSASHI][plugins/tools/video_tools.js] exception", err?.stack || err);
      return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    } finally {
      if (fs.existsSync(inPath)) try { fs.unlinkSync(inPath); } catch {}
      if (fs.existsSync(outPath)) try { fs.unlinkSync(outPath); } catch {}
    }
  }
};

handler.command = ["قص_فيديو", "فص_فيديو", "تقطيع_فيديو", "ضغط_فيديو", "تقليل_حجم", "سرعة_فيديو", "تسريع_فيديو", "اعكس", "عكس_فيديو"];
handler.category = "tools";
handler.usage = ["قص_فيديو <بداية> <نهاية>", "ضغط_فيديو", "سرعة_فيديو <0.5-2.0>", "اعكس"];
handler.desc = "أدوات معالجة الفيديوهات محلياً (قص، ضغط، تغيير السرعة، وعكس التشغيل)";

export default handler;
