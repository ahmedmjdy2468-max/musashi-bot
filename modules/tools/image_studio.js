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

// ذاكرة مؤقتة لحفظ الصورة الأولى عند استخدام أمر .ادمج_صور على مرحلتين
export const pendingMergeImages = new Map();

const RATIO_PRESETS = {
  "1:1": [1024, 1024],
  "16:9": [1280, 720],
  "9:16": [720, 1280],
  "4:3": [1024, 768],
  "3:4": [768, 1024],
};

/**
 * تحليل معامل الأبعاد مثل "800x600" أو "800*600" أو "16:9" أو "800 600"
 * @param {string[]} args
 * @returns {[number, number] | null}
 */
export function parseTargetDimensions(args = []) {
  const joined = (args || []).join(" ").trim().toLowerCase();
  if (!joined) return null;

  if (RATIO_PRESETS[joined]) {
    return RATIO_PRESETS[joined];
  }

  const match = joined.match(/^(\d{2,4})\s*[x*×,\s]\s*(\d{2,4})$/);
  if (!match) return null;

  const w = parseInt(match[1], 10);
  const h = parseInt(match[2], 10);
  if (w < 16 || w > 4096 || h < 16 || h > 4096) return null;
  return [w, h];
}

async function getSharp() {
  try {
    const mod = await import("sharp");
    return mod.default || mod;
  } catch {
    return null;
  }
}

/**
 * تنفيذ فلتر فيديو/صورة على صورة ثابتة عبر ffmpeg كبديل محلي مضمون إذا لم تتوفر sharp
 */
async function processImageWithFfmpeg(inputBuffer, vfFilter, outExt = "png") {
  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const inPath = path.join(TMP_DIR, `img_in_${id}.jpg`);
  const outPath = path.join(TMP_DIR, `img_out_${id}.${outExt}`);
  try {
    fs.writeFileSync(inPath, inputBuffer);
    const ffmpegBin = await getFfmpegBin();
    await execFileAsync(
      ffmpegBin,
      ["-y", "-i", inPath, "-vf", vfFilter, "-frames:v", "1", outPath],
      { timeout: 30000 }
    );
    return fs.readFileSync(outPath);
  } finally {
    if (fs.existsSync(inPath)) try { fs.unlinkSync(inPath); } catch {}
    if (fs.existsSync(outPath)) try { fs.unlinkSync(outPath); } catch {}
  }
}

export async function enhanceImageBuffer(inputBuffer) {
  const sharp = await getSharp();
  if (sharp) {
    const meta = await sharp(inputBuffer).metadata();
    const targetW = Math.min(2048, (meta.width || 512) * 2);
    const targetH = Math.min(2048, (meta.height || 512) * 2);
    return await sharp(inputBuffer)
      .resize(targetW, targetH, { kernel: "lanczos3", fit: "inside" })
      .modulate({ brightness: 1.03, saturation: 1.12 })
      .sharpen({ sigma: 1.4, m1: 1.2, m2: 2.5 })
      .jpeg({ quality: 92 })
      .toBuffer();
  }
  return await processImageWithFfmpeg(
    inputBuffer,
    "scale='min(2048,iw*2)':'min(2048,ih*2)':flags=lanczos,unsharp=5:5:1.2:5:5:0.0,eq=contrast=1.06:saturation=1.1",
    "jpg"
  );
}

export async function resizeImageBuffer(inputBuffer, width, height) {
  const sharp = await getSharp();
  if (sharp) {
    return await sharp(inputBuffer)
      .resize(width, height, { fit: "fill" })
      .jpeg({ quality: 90 })
      .toBuffer();
  }
  return await processImageWithFfmpeg(inputBuffer, `scale=${width}:${height}`, "jpg");
}

export async function circleCropImageBuffer(inputBuffer) {
  const size = 512;
  const sharp = await getSharp();
  if (sharp) {
    const circleSvg = Buffer.from(
      `<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`
    );
    return await sharp(inputBuffer)
      .resize(size, size, { fit: "cover" })
      .composite([{ input: circleSvg, blend: "dest-in" }])
      .png()
      .toBuffer();
  }
  return await processImageWithFfmpeg(
    inputBuffer,
    `scale=${size}:${size},format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lte(hypot(X-${size / 2},Y-${size / 2}),${size / 2}),255,0)'`,
    "png"
  );
}

export async function cartoonOrComicImageBuffer(inputBuffer, mode = "cartoon") {
  const sharp = await getSharp();
  if (sharp) {
    if (mode === "comic") {
      return await sharp(inputBuffer)
        .modulate({ brightness: 1.08, saturation: 0.35 })
        .linear(1.6, -45)
        .sharpen({ sigma: 2.5, m1: 2.5, m2: 4.0 })
        .jpeg({ quality: 90 })
        .toBuffer();
    }
    return await sharp(inputBuffer)
      .median(3)
      .modulate({ brightness: 1.06, saturation: 1.65 })
      .sharpen({ sigma: 2.0, m1: 2.0, m2: 3.0 })
      .jpeg({ quality: 90 })
      .toBuffer();
  }

  const filter =
    mode === "comic"
      ? "eq=contrast=1.65:brightness=0.04:saturation=0.35,unsharp=7:7:2.5:7:7:0.0"
      : "hqdn3d=4:3:6:4.5,eq=contrast=1.25:saturation=1.65:brightness=0.03,unsharp=5:5:2.0:5:5:0.0";
  return await processImageWithFfmpeg(inputBuffer, filter, "jpg");
}

export async function mergeTwoImagesBuffer(buf1, buf2, direction = "horizontal") {
  const sharp = await getSharp();
  const isVertical = direction === "vertical";

  if (sharp) {
    const size = 600;
    const img1 = await sharp(buf1).resize(size, size, { fit: "cover" }).toBuffer();
    const img2 = await sharp(buf2).resize(size, size, { fit: "cover" }).toBuffer();

    const canvasW = isVertical ? size : size * 2;
    const canvasH = isVertical ? size * 2 : size;

    return await sharp({
      create: {
        width: canvasW,
        height: canvasH,
        channels: 3,
        background: { r: 18, g: 18, b: 24 },
      },
    })
      .composite([
        { input: img1, top: 0, left: 0 },
        { input: img2, top: isVertical ? size : 0, left: isVertical ? 0 : size },
      ])
      .jpeg({ quality: 90 })
      .toBuffer();
  }

  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const in1 = path.join(TMP_DIR, `m1_${id}.jpg`);
  const in2 = path.join(TMP_DIR, `m2_${id}.jpg`);
  const out = path.join(TMP_DIR, `mout_${id}.jpg`);

  try {
    fs.writeFileSync(in1, buf1);
    fs.writeFileSync(in2, buf2);
    const ffmpegBin = await getFfmpegBin();
    const stackMode = isVertical ? "vstack" : "hstack";
    await execFileAsync(
      ffmpegBin,
      [
        "-y",
        "-i",
        in1,
        "-i",
        in2,
        "-filter_complex",
        `[0:v]scale=600:600:force_original_aspect_ratio=increase,crop=600:600[v0];[1:v]scale=600:600:force_original_aspect_ratio=increase,crop=600:600[v1];[v0][v1]${stackMode}=inputs=2`,
        "-frames:v",
        "1",
        out,
      ],
      { timeout: 30000 }
    );
    return fs.readFileSync(out);
  } finally {
    if (fs.existsSync(in1)) try { fs.unlinkSync(in1); } catch {}
    if (fs.existsSync(in2)) try { fs.unlinkSync(in2); } catch {}
    if (fs.existsSync(out)) try { fs.unlinkSync(out); } catch {}
  }
}

const handler = async (m, { conn, command, args }) => {
  const normCmd = normalizeArabic(command || "");
  const quoted = m.quoted || m;
  const mime = (quoted.msg || quoted).mimetype || quoted.mediaType || "";

  if (!/image/.test(mime)) {
    return m.reply(`🖼️ *يرجى الرد على صورة لتنفيذ أمر (.${command}).*`);
  }

  const imgBuffer = await quoted.download();
  if (!imgBuffer || !Buffer.isBuffer(imgBuffer)) {
    return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ تعذر تنزيل الصورة المقتبسة.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  }

  // 1) .تحسين — مضاعفة الدقة وتوضيح التفاصيل
  if (
    normCmd === normalizeArabic("تحسين") ||
    normCmd === normalizeArabic("توضيح") ||
    normCmd === "enhance" ||
    normCmd === "upscale"
  ) {
    try {
      const out = await enhanceImageBuffer(imgBuffer);
      return await conn.sendMessage(
        m.chat,
        {
          image: out,
          caption: `✨ *تم تحسين جودة ووضوح الصورة (2x HD) بنجاح!*\n> *${IDENTITY.signature}*`,
        },
        { quoted: m }
      );
    } catch (err) {
        console.error("[MUSASHI][plugins/tools/image_studio.js] exception", err?.stack || err);
      return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    }
  }

  // 2) .ابعاد — تغيير أبعاد الصورة
  if (
    normCmd === normalizeArabic("ابعاد") ||
    normCmd === normalizeArabic("تغيير_ابعاد") ||
    normCmd === "resize"
  ) {
    const dims = parseTargetDimensions(args);
    if (!dims) {
      return m.reply(
        "📐 *حدد الأبعاد الجديدة بعد الأمر أو نسبة العرض للارتفاع:*\n" +
          "📌 *أمثلة:*\n" +
          "• `.ابعاد 800x600`\n" +
          "• `.ابعاد 1080 1080`\n" +
          "• `.ابعاد 16:9` أو `.ابعاد 1:1` أو `.ابعاد 9:16`"
      );
    }
    try {
      const [w, h] = dims;
      const out = await resizeImageBuffer(imgBuffer, w, h);
      return await conn.sendMessage(
        m.chat,
        {
          image: out,
          caption: `📐 *تم تغيير أبعاد الصورة إلى \`${w}×${h}\` بنجاح!*\n> *${IDENTITY.signature}*`,
        },
        { quoted: m }
      );
    } catch (err) {
        console.error("[MUSASHI][plugins/tools/image_studio.js] exception", err?.stack || err);
      return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    }
  }

  // 3) .دائري — قص الصورة بشكل دائري شفاف
  if (
    normCmd === normalizeArabic("دائري") ||
    normCmd === normalizeArabic("صورة_دائرية") ||
    normCmd === "circle"
  ) {
    try {
      const out = await circleCropImageBuffer(imgBuffer);
      return await conn.sendMessage(
        m.chat,
        {
          image: out,
          caption: `⭕ *تم قص الصورة بشكل دائري بنجاح!*\n> *${IDENTITY.signature}*`,
        },
        { quoted: m }
      );
    } catch (err) {
        console.error("[MUSASHI][plugins/tools/image_studio.js] exception", err?.stack || err);
      return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    }
  }

  // 4) .كرتون / .كوميك — تأثير الرسم الكرتوني أو الكوميك
  if (
    normCmd === normalizeArabic("كرتون") ||
    normCmd === normalizeArabic("كوميك") ||
    normCmd === "cartoon" ||
    normCmd === "comic"
  ) {
    const isComic = normCmd === normalizeArabic("كوميك") || normCmd === "comic";
    try {
      const out = await cartoonOrComicImageBuffer(imgBuffer, isComic ? "comic" : "cartoon");
      return await conn.sendMessage(
        m.chat,
        {
          image: out,
          caption:
            (isComic
              ? `🗯️ *تم تحويل الصورة إلى نمط كوميك (Comic Art) بنجاح!*`
              : `🎨 *تم تحويل الصورة إلى نمط كرتوني (Cartoon) بنجاح!*`) +
            `\n> *${IDENTITY.signature}*`,
        },
        { quoted: m }
      );
    } catch (err) {
        console.error("[MUSASHI][plugins/tools/image_studio.js] exception", err?.stack || err);
      return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    }
  }

  // 5) .ادمج_صور — دمج صورتين أفقياً أو عمودياً
  if (
    normCmd === normalizeArabic("ادمج_صور") ||
    normCmd === normalizeArabic("دمج_صور") ||
    normCmd === "merge_images"
  ) {
    const dirArg = normalizeArabic(args[0] || "");
    const direction =
      dirArg === normalizeArabic("عمودي") || dirArg === "vertical" || dirArg === "v"
        ? "vertical"
        : "horizontal";

    const key = `${m.chat}::${m.sender}`;
    const existing = pendingMergeImages.get(key);

    if (!existing || Date.now() - existing.time > 180_000) {
      pendingMergeImages.set(key, {
        buffer: imgBuffer,
        direction,
        time: Date.now(),
      });
      return m.reply(
        `🖼️ *تم حفظ الصورة الأولى للدمج!*\n` +
          `الآن رد على *الصورة الثانية* بنفس الأمر *.ادمج_صور* (أو *.ادمج_صور عمودي*) خلال 3 دقائق لدمجهما معاً.`
      );
    }

    pendingMergeImages.delete(key);
    try {
      const finalDir = dirArg ? direction : existing.direction;
      const merged = await mergeTwoImagesBuffer(existing.buffer, imgBuffer, finalDir);
      return await conn.sendMessage(
        m.chat,
        {
          image: merged,
          caption:
            `🧩 *تم دمج الصورتين (${finalDir === "vertical" ? "عمودياً" : "أفقياً"}) بنجاح!*\n` +
            `> *${IDENTITY.signature}*`,
        },
        { quoted: m }
      );
    } catch (err) {
        console.error("[MUSASHI][plugins/tools/image_studio.js] exception", err?.stack || err);
      return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    }
  }
};

handler.command = ["تحسين", "توضيح", "ابعاد", "تغيير_ابعاد", "دائري", "صورة_دائرية", "كرتون", "كوميك", "ادمج_صور", "دمج_صور"];
handler.category = "tools";
handler.usage = ["تحسين", "ابعاد <800x600 أو 16:9>", "دائري", "كرتون", "كوميك", "ادمج_صور"];
handler.desc = "استوديو معالجة الصور محلياً (تحسين الجودة، تغيير الأبعاد، قص دائري، كرتون، كوميك، ودمج الصور)";

export default handler;
