/**
 * 🔱 MUSASHI BOT · modules/movies/subtitle.js
 * تفريغ الصوت وترجمة وحرق الترجمة على الفيديو تلقائياً (منقول من Al-Jin).
 *
 * الاستخدام (بالرد على فيديو أو صوت):
 *   .subtitle / .st / .ترجمة_فيديو             ← حرق الترجمة بأسلوب YouTube
 *   .subtitle srt                              ← استخراج ملف .srt فقط (خفيف وسريع)
 *   .subtitle ar                               ← ترجمة إلى العربية وحرقها
 *   .subtitle netflix ar                       ← أسلوب Netflix بالعربية
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { ffmpegPath, ffprobePath } from "../../lib/ffmpeg-resolver.js";
import { transcribe, configuredProviders } from "../../lib/stt.js";
import { parseSubtitleArgs, planOutput } from "../../lib/subtitle-args.js";
import { translateSegments } from "../../lib/subtitle-translate.js";
import { buildCues, cuesToSrt, cuesToAss, resolveStyle, resolveFont, FONTS, DEFAULT_FONT } from "../../lib/subtitle-render.js";
import { FONTS_DIR } from "../../core/paths.js";
import { IDENTITY } from "../../core/theme.js";

function runFfmpeg(args, timeout = 180000) {
  return new Promise((resolve, reject) => {
    execFile(ffmpegPath, args, { timeout, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) return reject(new Error(stderr?.slice(-300) || err.message));
      resolve(stdout);
    });
  });
}

function probeVideoDimensions(filePath) {
  return new Promise((resolve) => {
    execFile(
      ffprobePath || "ffprobe",
      ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", filePath],
      { timeout: 15000 },
      (err, stdout) => {
        if (err) return resolve({ width: 1280, height: 720 });
        try {
          const parsed = JSON.parse(stdout);
          const s = parsed?.streams?.[0];
          const width = Number(s?.width) || 1280;
          const height = Number(s?.height) || 720;
          resolve({ width, height });
        } catch {
          resolve({ width: 1280, height: 720 });
        }
      }
    );
  });
}

const handler = async (m, { text = "", conn }) => {
  const target = m.quoted || m;
  const mime = target?.mimetype || target?.msg?.mimetype || "";
  const isVideo = /video/i.test(mime);
  const isAudio = /audio/i.test(mime);

  if (!isVideo && !isAudio) {
    return m.reply(
      [
        `╭─┈─┈─⟞ 🎬 ترجمة وتفريغ الفيديو ⟝─┈─┈─╮`,
        `┃ ردّ على *فيديو* أو *مقطع صوتي* بالأمر:`,
        `┃ • \`.ترجمة_فيديو\` — استخراج وحرق الترجمة تلقائياً`,
        `┃ • \`.ترجمة_فيديو ملف\` — استخراج ملف الترجمة النصي فقط`,
        `┃ • \`.ترجمة_فيديو عربي\` — ترجمة وحرق باللغة العربية`,
        `┃ • \`.ترجمة_فيديو نتفلكس\` — أسلوب نتفلكس`,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
        `> *${IDENTITY.signature}*`,
      ].join("\n")
    );
  }

  const providers = configuredProviders();
  if (!providers.length) {
    return m.reply(
      "⚠️ التفريغ الصوتي غير مهيأ بعد: أضف مفتاح المساعد في ملف البيئة (.env) كما هو موثّق في .env.example، ثم أعد تشغيل البوت."
    );
  }

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi_sub_"));
  try {
    await m.reply("🎙️ جاري تحميل الوسائط وتفريغ الكلام عبر الذكاء الاصطناعي...");
    const buf = await target.download();
    const inFile = path.join(workDir, isVideo ? "input.mp4" : "input.ogg");
    const audioFile = path.join(workDir, "audio.mp3");
    fs.writeFileSync(inFile, buf);

    // 1) استخراج الصوت بصيغة MP3 خفيفة
    await runFfmpeg(["-y", "-i", inFile, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "48k", audioFile]);

    // 2) تحليل خيارات المستخدم (دعم الخيارات العربية)
    const arMap = {
      ملف: "srt", عربي: "ar", العربية: "ar", انجليزي: "en", إنجليزي: "en",
      يوتيوب: "youtube", نتفلكس: "netflix", عريض: "bold", كبير: "big", صغير: "small",
    };
    const tokens = String(text || "")
      .split(/\s+/)
      .filter(Boolean)
      .map((t) => arMap[t] || t);
    const parsed = parseSubtitleArgs(tokens);

    // 3) تفريغ الكلام إلى مقاطع زمنية
    const sttResult = await transcribe(audioFile, { language: parsed.from || "" });
    let segments = Array.isArray(sttResult) ? sttResult : (sttResult?.segments || []);
    const detectedLang = sttResult?.language || parsed.from || "";
    if (!segments?.length) {
      return m.reply("❌ لم يتم اكتشاف كلام واضح في المقطع.");
    }

    // 4) ترجمة اختيارية وفق خطة الإخراج
    const plan = planOutput(parsed, detectedLang);
    if (plan) {
      await m.reply(`🌐 جاري ترجمة ${segments.length} مقطع إلى (${plan.label})...`);
      const translated = await translateSegments(segments, plan);
      if (Array.isArray(translated?.segments) && translated.segments.length) {
        segments = translated.segments;
      }
    }

    const cues = buildCues(segments);
    const srtContent = cuesToSrt(cues);

    // إذا كان صوتاً أو طلب المستخدم ملف srt فقط
    if (!isVideo || parsed.srtOnly) {
      const srtBuf = Buffer.from(srtContent, "utf8");
      await conn.sendMessage(
        m.chat,
        {
          document: srtBuf,
          fileName: `subtitles_${Date.now()}.srt`,
          mimetype: "application/x-subrip",
          caption: `📝 تم استخراج الترجمة (${cues.length} سطر)\n> *${IDENTITY.signature}*`,
        },
        { quoted: m }
      );
      return;
    }

    // 5) حرق الترجمة داخل الفيديو بأبعاده الحقيقية
    await m.reply("🎞️ جاري دمج وحرق الترجمة داخل الفيديو...");
    const { width, height } = await probeVideoDimensions(inFile);
    const style = resolveStyle(parsed.style || "youtube") || "youtube";
    const fontKey = resolveFont(parsed.font || DEFAULT_FONT) || DEFAULT_FONT;
    const fontFamily = FONTS[fontKey]?.family || FONTS[DEFAULT_FONT].family;
    const assContent = cuesToAss(cues, {
      width,
      height,
      style,
      font: fontFamily,
      position: parsed.position || "bottom",
      sizeMul: parsed.sizeMul || 0.8,
    });
    const assFile = path.join(workDir, "subs.ass");
    const outFile = path.join(workDir, "output.mp4");
    fs.writeFileSync(assFile, assContent, "utf8");

    const escPath = (p) => p.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
    const vf = `ass='${escPath(assFile)}':fontsdir='${escPath(FONTS_DIR)}'`;

    await runFfmpeg([
      "-y",
      "-i", inFile,
      "-vf", vf,
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", "24",
      "-c:a", "copy",
      outFile,
    ]);

    await conn.sendMessage(
      m.chat,
      {
        video: fs.readFileSync(outFile),
        mimetype: "video/mp4",
        caption: `🎬 تم حرق الترجمة بنجاح (${cues.length} سطر)\n> *${IDENTITY.signature}*`,
      },
      { quoted: m }
    );
  } catch (err) {
    const msg = String(err?.message || "");
    return m.reply(/[\u0600-\u06FF]/.test(msg) ? `❌ ${msg}` : "❌ تعذّرت معالجة الترجمة: خدمة التفريغ غير متاحة من الخادم الآن — افحص مفتاح المساعد واتصال الخادم بالإنترنت ثم حاول مجدداً.");
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {}
  }
};

handler.command = ["ترجمة_فيديو", "تفريغ_فيديو", "سبتايتل"];
handler.category = "movies";
handler.usage = ["ترجمة_فيديو [ملف|عربي|انجليزي|يوتيوب|نتفلكس]"];
handler.desc = "تفريغ وترجمة وحرق الترجمة التلقائية على الفيديوهات";

export default handler;
