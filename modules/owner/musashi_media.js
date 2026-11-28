import fs from "node:fs";
import path from "node:path";
import { isDeveloper } from "../../core/config.js";
import { withPrimaryGuard } from "../../core/primaryGuard.js";
import {
  IDENTITY,
  MUSASHI_MEDIA_DIR,
  getMusashiImages,
  getMusashiVideos,
  ensureOptimizedVideo,
  normalizeArabic,
} from "../../core/theme.js";

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return "0 KB";
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

const handler = async (m, { conn, command }) => {
  if (!isDeveloper(m.sender)) {
    return m.reply("⛔ هذا الأمر مخصص للمطور الأصلي فقط.");
  }

  if (!fs.existsSync(MUSASHI_MEDIA_DIR)) {
    fs.mkdirSync(MUSASHI_MEDIA_DIR, { recursive: true });
  }

  const normCmd = normalizeArabic(command || "");

  // 1) أمر .صور : عرض قائمة الصور والفيديوهات في assets/musashi/ مع أحجامها
  if (normCmd === normalizeArabic("صور") || normCmd === "musashi_assets") {
    const images = getMusashiImages().filter((p) => p.startsWith(MUSASHI_MEDIA_DIR));
    const videos = getMusashiVideos().filter((p) => p.startsWith(MUSASHI_MEDIA_DIR));

    const imgLines = images.length
      ? images.map((p, idx) => {
          const stat = fs.statSync(p);
          return `┃ 🖼️ ${idx + 1}. \`${path.basename(p)}\` — *${formatBytes(stat.size)}*`;
        })
      : ["┃ ⚠️ لا توجد صور حالياً في المجلد."];

    const vidLines = videos.length
      ? videos.map((p, idx) => {
          const stat = fs.statSync(p);
          return `┃ 🎬 ${idx + 1}. \`${path.basename(p)}\` — *${formatBytes(stat.size)}*`;
        })
      : ["┃ ⚠️ لا توجد فيديوهات حالياً في المجلد."];

    const report = [
      `╭─┈─┈─⟞ 🖼️ وسائط موساشي ⟝─┈─┈─╮`,
      `┃ 📂 *المجلد:* \`assets/musashi/\``,
      `┃ 🖼️ *عدد الصور:* ${images.length}`,
      `┃ 🎬 *عدد الفيديوهات:* ${videos.length}`,
      `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
      ``,
      `╭─┈─┈─⟞ 🖼️ الصور ⟝─┈─┈─╮`,
      ...imgLines,
      `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
      ``,
      `╭─┈─┈─⟞ 🎬 الفيديوهات ⟝─┈─┈─╮`,
      ...vidLines,
      `╰─┈─┈─⟞ 🟡 ⟝─┈─┈─╯`,
      `💡 لإضافة صورة أو فيديو جديد: رد على الوسائط بأمر *.اضف_صورة*`,
      `> *${IDENTITY.signature}*`,
    ].join("\n");

    return m.reply(report);
  }

  // 2) أمر .اضف_صورة : حفظ الصورة أو الفيديو المقتبس داخل assets/musashi/
  const targetMsg = m.quoted || m;
  const mime =
    targetMsg?.mimetype ||
    targetMsg?.msg?.mimetype ||
    targetMsg?.mediaType ||
    "";

  const isImage = /image\/(jpe?g|png|webp)/i.test(mime) || targetMsg?.mtype === "imageMessage";
  const isVideo = /video\/(mp4|quicktime|x-matroska|webm)/i.test(mime) || targetMsg?.mtype === "videoMessage";

  if (!isImage && !isVideo) {
    return m.reply("⚠️ يرجى الرد على *صورة* (أو فيديو) باستخدام الأمر *.اضف_صورة* لحفظها في `assets/musashi/`.");
  }

  let buffer = null;
  if (typeof targetMsg.download === "function") {
    buffer = await targetMsg.download();
  } else if (m.quoted && typeof m.quoted.download === "function") {
    buffer = await m.quoted.download();
  } else if (typeof conn?.downloadMediaMessage === "function") {
    buffer = await conn.downloadMediaMessage(targetMsg);
  }

  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ تعذر تنزيل الملف المقتبس. حاول مرة أخرى.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  }

  if (isImage) {
    const ext = mime.includes("png") ? ".png" : mime.includes("webp") ? ".webp" : ".jpg";
    const existing = getMusashiImages().filter((p) => p.startsWith(MUSASHI_MEDIA_DIR));
    let nextNum = existing.length + 1;
    let fileName = `img${nextNum}${ext}`;
    while (fs.existsSync(path.join(MUSASHI_MEDIA_DIR, fileName))) {
      nextNum++;
      fileName = `img${nextNum}${ext}`;
    }
    const savePath = path.join(MUSASHI_MEDIA_DIR, fileName);
    fs.writeFileSync(savePath, buffer);

    return m.reply(
      `✅ *تم حفظ الصورة بنجاح في وسائط موساشي!*\n` +
        `📄 *الاسم:* \`${fileName}\`\n` +
        `📦 *الحجم:* ${formatBytes(buffer.length)}\n` +
        `📂 *المسار:* \`assets/musashi/${fileName}\``
    );
  }

  // حفظ الفيديو مع الضغط/التحويل التلقائي إن لزم
  const existingVids = getMusashiVideos().filter((p) => p.startsWith(MUSASHI_MEDIA_DIR));
  let nextNum = existingVids.length + 1;
  let fileName = existingVids.length === 0 ? "musashi.mp4" : `musashi${nextNum}.mp4`;
  while (fs.existsSync(path.join(MUSASHI_MEDIA_DIR, fileName))) {
    nextNum++;
    fileName = `musashi${nextNum}.mp4`;
  }
  const savePath = path.join(MUSASHI_MEDIA_DIR, fileName);
  fs.writeFileSync(savePath, buffer);

  try {
    const optimized = await ensureOptimizedVideo(savePath);
    if (optimized && optimized !== savePath && fs.existsSync(optimized)) {
      fs.copyFileSync(optimized, savePath);
    }
  } catch {}

  const finalSize = fs.statSync(savePath).size;
  return m.reply(
    `✅ *تم حفظ الفيديو بنجاح في وسائط موساشي!*\n` +
      `🎬 *الاسم:* \`${fileName}\`\n` +
      `📦 *الحجم:* ${formatBytes(finalSize)}\n` +
      `📂 *المسار:* \`assets/musashi/${fileName}\``
  );
};

handler.command = ["صور", "اضف_صورة", "اضف_صوره", "أضف_صورة"];
handler.category = "owner";
handler.usage = ["صور", "اضف_صورة"];
handler.noSub = true;

export default withPrimaryGuard(handler, "musashi_media");