/**
 * 🔱 MUSASHI BOT · modules/tools/media_fx.js
 * أدوات معالجة الوسائط المباشرة (بدون إنترنت):
 *   .جوده            — رفع جودة الصورة ووضوحها (HD)
 *   .بيكسل           — تأثير البكسل
 *   .زيتي            — تأثير الرسم الزيتي
 *   .تنقيه           — تنقية الصورة من التشويش
 *   .قص              — قص الصورة مربعًا من المنتصف
 *   .ضغط             — ضغط الصورة لتصغير حجمها
 *   .تحويل_صيغه <png/jpg/webp/pdf> — تحويل صيغة الصورة
 *   .اصلي            — إرسال الوسائط المقتبسة كملف بالجودة الأصلية
 *   .صوره_حيه        — تحويل الصورة إلى صورة حية (فيديو قصير متحرك)
 *   .ليجو            — تأثير مكعبات ليجو
 *   .ماينكرافت       — تأثير ماينكرافت
 */
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { IDENTITY, normalizeArabic } from "../../core/theme.js";
import { ffmpegPath } from "../../lib/ffmpeg-resolver.js";

const execFileAsync = promisify(execFile);

const TMP_DIR = path.join(process.cwd(), "tmp");
if (!fs.existsSync(TMP_DIR)) {
  fs.mkdirSync(TMP_DIR, { recursive: true });
}

async function getSharp() {
  try {
    const mod = await import("sharp");
    return mod.default || mod;
  } catch {
    return null;
  }
}

async function getQuotedImage(m, { allowVideo = false } = {}) {
  const quoted = m.quoted || m;
  const mime = (quoted.msg || quoted).mimetype || quoted.mediaType || "";
  const okRe = allowVideo ? /image|video/ : /image/;
  if (!okRe.test(mime)) return null;
  const buf = await quoted.download();
  if (!buf || !Buffer.isBuffer(buf)) return null;
  return { buf, mime, quoted };
}

async function withTmp(prefix, extIn, extOut, buffer, run) {
  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const inPath = path.join(TMP_DIR, `${prefix}_in_${id}.${extIn}`);
  const outPath = path.join(TMP_DIR, `${prefix}_out_${id}.${extOut}`);
  try {
    fs.writeFileSync(inPath, buffer);
    return await run(inPath, outPath);
  } finally {
    if (fs.existsSync(inPath)) try { fs.unlinkSync(inPath); } catch {}
    if (fs.existsSync(outPath)) try { fs.unlinkSync(outPath); } catch {}
  }
}

const PNG_FORMATS = new Set(["png"]);
const JPG_FORMATS = new Set(["jpg", "jpeg"]);

function normalizeFormat(raw) {
  const f = String(raw || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (PNG_FORMATS.has(f)) return "png";
  if (JPG_FORMATS.has(f)) return "jpg";
  if (f === "webp") return "webp";
  if (f === "pdf") return "pdf";
  return null;
}

async function convertToPdf(imgBuffer) {
  const { PDFDocument } = await import("pdf-lib");
  const sharp = await getSharp();
  let png = imgBuffer;
  if (sharp) {
    png = await sharp(imgBuffer).flatten({ background: "#ffffff" }).png().toBuffer();
  }
  const pdf = await PDFDocument.create();
  const embedded = await pdf.embedPng(png);
  const page = pdf.addPage([embedded.width, embedded.height]);
  page.drawImage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height });
  const bytes = await pdf.save();
  return Buffer.from(bytes);
}

async function livingPhotoBuffer(imgBuffer) {
  return withTmp("alive", "jpg", "mp4", imgBuffer, async (inPath, outPath) => {
    await execFileAsync(
      ffmpegPath,
      [
        "-y",
        "-loop", "1",
        "-i", inPath,
        "-vf",
        "scale=1080:1080:force_original_aspect_ratio=increase,crop=1080:1080," +
          "zoompan=z='min(zoom+0.0015,1.3)':d=125:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1080x1080:fps=25",
        "-t", "5",
        "-c:v", "libx264",
        "-preset", "fast",
        "-pix_fmt", "yuv420p",
        outPath,
      ],
      { timeout: 120000 }
    );
    return fs.readFileSync(outPath);
  });
}

const ERROR_BOX =
  "╭─┈─┈─❰ ❌ خطأ ❱─┈─┈─╮\n│ تعذّر تنفيذ الأمر. حاول مرة أخرى.\n╰─┈─┈─❰ ⚔️ ❱─┈─┈─╯";

const sendImage = (conn, m, out, caption) =>
  conn.sendMessage(m.chat, { image: out, caption: `${caption}\n> *${IDENTITY.signature}*` }, { quoted: m });

const handler = async (m, { conn, command, args = [] }) => {
  const normCmd = normalizeArabic(command || "");

  // أوامر الوسائط العامة (أي صيغة): .اصلي
  if (normCmd === normalizeArabic("اصلي") || normCmd === "original") {
    const quoted = m.quoted;
    if (!quoted) {
      return m.reply("📎 *ردّ على صورة/فيديو/صوت بأمر `.اصلي` لإرساله كملف بالجودة الأصلية.*");
    }
    try {
      await m.react?.("⏳");
      const buf = await quoted.download();
      if (!buf || !Buffer.isBuffer(buf)) {
        return m.reply("❌ تعذّر تنزيل الوسائط المقتبسة.");
      }
      const mime = (quoted.msg || quoted).mimetype || "application/octet-stream";
      const ext = (mime.split("/")[1] || "bin").split(";")[0];
      return await conn.sendMessage(
        m.chat,
        { document: buf, mimetype: mime, fileName: `MUSASHI-original.${ext}` },
        { quoted: m }
      );
    } catch (err) {
      console.error("[MUSASHI][plugins/tools/media_fx.js] اصلي exception", err?.stack || err);
      return m.reply(ERROR_BOX);
    }
  }

  // .تحويل_صيغه <صيغة>
  if (normCmd === normalizeArabic("تحويل_صيغه") || normCmd === normalizeArabic("تحويل_صيغة")) {
    const fmt = normalizeFormat(args[0]);
    if (!fmt) {
      return m.reply(
        "🔄 *حدّد الصيغة المطلوبة بعد الأمر:*\n• `.تحويل_صيغه png`\n• `.تحويل_صيغه jpg`\n• `.تحويل_صيغه webp`\n• `.تحويل_صيغه pdf`"
      );
    }
    const media = await getQuotedImage(m);
    if (!media) return m.reply("🖼️ *يرجى الرد على صورة لتحويل صيغتها.*");
    try {
      await m.react?.("⏳");
      let out;
      let outMime;
      if (fmt === "pdf") {
        out = await convertToPdf(media.buf);
        outMime = "application/pdf";
      } else {
        const sharp = await getSharp();
        if (!sharp) return m.reply(ERROR_BOX);
        if (fmt === "png") {
          out = await sharp(media.buf).png().toBuffer();
          outMime = "image/png";
        } else if (fmt === "jpg") {
          out = await sharp(media.buf).flatten({ background: "#ffffff" }).jpeg({ quality: 95 }).toBuffer();
          outMime = "image/jpeg";
        } else {
          out = await sharp(media.buf).webp({ quality: 95 }).toBuffer();
          outMime = "image/webp";
        }
      }
      await m.react?.("✅");
      return await conn.sendMessage(
        m.chat,
        { document: out, mimetype: outMime, fileName: `MUSASHI.${fmt}` },
        { quoted: m }
      );
    } catch (err) {
      console.error("[MUSASHI][plugins/tools/media_fx.js] تحويل_صيغه exception", err?.stack || err);
      return m.reply(ERROR_BOX);
    }
  }

  // .صوره_حيه — الصورة → فيديو متحرك قصير
  if (normCmd === normalizeArabic("صوره_حيه") || normCmd === normalizeArabic("صورة_حية")) {
    const media = await getQuotedImage(m);
    if (!media) return m.reply("🌅 *يرجى الرد على صورة لتحويلها إلى صورة حية متحركة.*");
    try {
      await m.react?.("⏳");
      const sharp = await getSharp();
      const input = sharp
        ? await sharp(media.buf).flatten({ background: "#000000" }).jpeg({ quality: 95 }).toBuffer()
        : media.buf;
      const out = await livingPhotoBuffer(input);
      await m.react?.("✅");
      return await conn.sendMessage(
        m.chat,
        {
          video: out,
          mimetype: "video/mp4",
          caption: `🌅 *تم تحويل الصورة إلى صورة حية متحركة (5 ثوانٍ)!*\n> *${IDENTITY.signature}*`,
        },
        { quoted: m }
      );
    } catch (err) {
      console.error("[MUSASHI][plugins/tools/media_fx.js] صوره_حيه exception", err?.stack || err);
      return m.reply(ERROR_BOX);
    }
  }

  // بقية الأوامر: معالجة صور عبر sharp
  const media = await getQuotedImage(m);
  if (!media) {
    return m.reply(`🖼️ *يرجى الرد على صورة لتنفيذ أمر (.${command}).*`);
  }

  try {
    await m.react?.("⏳");
    const sharp = await getSharp();
    if (!sharp) return m.reply(ERROR_BOX);
    let out;
    let caption;

    if (normCmd === normalizeArabic("جوده") || normCmd === normalizeArabic("جودة") || normCmd === "hd") {
      out = await sharp(media.buf)
        .modulate({ brightness: 1.06, saturation: 1.2 })
        .sharpen({ sigma: 1.2 })
        .resize({ width: 1600, withoutEnlargement: false, kernel: "lanczos3" })
        .jpeg({ quality: 96 })
        .toBuffer();
      caption = "✨ *تم تحسين جودة الصورة ووضوحها (HD)!*";
    } else if (normCmd === normalizeArabic("بيكسل") || normCmd === "pixel") {
      const meta = await sharp(media.buf).metadata();
      const block = Math.max(8, Math.round(Math.min(meta.width || 720, meta.height || 720) / 40));
      out = await sharp(media.buf)
        .resize(Math.max(16, Math.round((meta.width || 720) / block)))
        .png()
        .toBuffer()
        .then((small) =>
          sharp(small)
            .resize(meta.width || 720, meta.height || 720, { kernel: "nearest" })
            .png()
            .toBuffer()
        );
      caption = "🟪 *تم تطبيق تأثير البكسل على الصورة!*";
    } else if (normCmd === normalizeArabic("زيتي") || normCmd === "oil") {
      out = await sharp(media.buf)
        .median(5)
        .modulate({ saturation: 1.45, brightness: 1.05 })
        .sharpen({ sigma: 1.5 })
        .jpeg({ quality: 94 })
        .toBuffer();
      caption = "🎨 *تم تطبيق تأثير الرسم الزيتي على الصورة!*";
    } else if (normCmd === normalizeArabic("تنقيه") || normCmd === normalizeArabic("تنقية")) {
      out = await sharp(media.buf)
        .median(3)
        .sharpen({ sigma: 0.8 })
        .jpeg({ quality: 94 })
        .toBuffer();
      caption = "🧼 *تم تنقية الصورة من التشويش!*\n💡 *(مفيدة لصور الشاشات والنصوص)*";
    } else if (normCmd === normalizeArabic("قص") || normCmd === "crop") {
      out = await sharp(media.buf)
        .resize({ width: 1080, height: 1080, fit: "cover", position: "centre" })
        .jpeg({ quality: 95 })
        .toBuffer();
      caption = "✂️ *تم قص الصورة مربعًا من المنتصف (1080×1080)!*";
    } else if (normCmd === normalizeArabic("ضغط") || normCmd === "compress") {
      const before = media.buf.length;
      out = await sharp(media.buf)
        .resize({ width: 1280, withoutEnlargement: true })
        .jpeg({ quality: 60 })
        .toBuffer();
      const pct = Math.max(1, Math.round(100 - (out.length / before) * 100));
      caption = `🗜️ *تم ضغط الصورة بنجاح!*\n📦 الحجم: ${(before / 1024).toFixed(1)}KB → ${(out.length / 1024).toFixed(1)}KB (-${pct}%)`;
    } else if (normCmd === normalizeArabic("ليجو") || normCmd === "lego") {
      const meta = await sharp(media.buf).metadata();
      const block = Math.max(6, Math.round(Math.min(meta.width || 720, meta.height || 720) / 60));
      out = await sharp(media.buf)
        .resize(Math.max(16, Math.round((meta.width || 720) / block)))
        .modulate({ saturation: 1.6 })
        .png()
        .toBuffer()
        .then((small) =>
          sharp(small)
            .resize(meta.width || 720, meta.height || 720, { kernel: "nearest" })
            .sharpen({ sigma: 1.5 })
            .modulate({ saturation: 1.3 })
            .png()
            .toBuffer()
        );
      caption = "🧱 *تم تحويل الصورة إلى نمط مكعبات ليجو!*";
    } else if (normCmd === normalizeArabic("ماينكرافت") || normCmd === "minecraft") {
      const meta = await sharp(media.buf).metadata();
      const block = 12;
      out = await sharp(media.buf)
        .resize(Math.max(16, Math.round((meta.width || 720) / block)))
        .png()
        .toBuffer()
        .then((small) =>
          sharp(small)
            .resize(meta.width || 720, meta.height || 720, { kernel: "nearest" })
            .modulate({ saturation: 1.25 })
            .png()
            .toBuffer()
        );
      caption = "⛏️ *تم تحويل الصورة إلى نمط ماينكرافت (بكسل ثنائي الأبعاد)!*";
    } else {
      return m.reply("❓ أمر غير معروف في أدوات الوسائط.");
    }

    await m.react?.("✅");
    return await sendImage(conn, m, out, caption);
  } catch (err) {
    console.error("[MUSASHI][plugins/tools/media_fx.js] exception", err?.stack || err);
    await m.react?.("❌").catch?.(() => {});
    return m.reply(ERROR_BOX);
  }
};

handler.command = [
  "جوده",
  "بيكسل",
  "زيتي",
  "تنقيه",
  "قص",
  "ضغط",
  "تحويل_صيغه",
  "اصلي",
  "صوره_حيه",
  "ليجو",
  "ماينكرافت",
];
handler.category = "tools";
handler.usage = [
  "جوده",
  "بيكسل",
  "زيتي",
  "تنقيه",
  "قص",
  "ضغط",
  "تحويل_صيغه <png/jpg/webp/pdf>",
  "اصلي",
  "صوره_حيه",
  "ليجو",
  "ماينكرافت",
];
handler.desc =
  "أدوات معالجة الصور والوسائط: تحسين الجودة، بكسل، رسم زيتي، تنقية، قص، ضغط، تحويل صيغة، إرسال بالجودة الأصلية، صورة حية، ليجو، وماينكرافت";

export default handler;
