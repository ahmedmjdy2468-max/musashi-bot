import sharp from "sharp";
import { createSticker } from "../../core/utils.js";
import { IDENTITY } from "../../core/theme.js";

/**
 * 🔱 MUSASHI BOT — صانع ملصقات نصية محلي (بلا أي API خارجي)
 * ------------------------------------------------------------
 * يولّد الملصق داخل البوت مباشرة عبر SVG + sharp:
 *   .برات   → نمط برات (خلفية بيضاء، نص أسود)
 *   .ستيكر_نص → خلفية متدرجة ونص أبيض عريض
 *   .اقتباس → بطاقة اقتباس أنيقة مع اسم القائل
 *
 * الميزة: يعمل دائماً حتى لو تعطّلت كل واجهات التصميم الخارجية.
 */

const SIZE = 512;

/** تهريب النص لاستخدامه داخل SVG */
function esc(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** تقسيم النص إلى أسطر بحسب الطول التقريبي */
function wrapText(text, maxCharsPerLine = 20, maxLines = 6) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      current = word;
      continue;
    }
    if ((current + " " + word).length <= maxCharsPerLine) {
      current += " " + word;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines.length ? lines : [String(text || "").slice(0, maxCharsPerLine)];
}

/** يحسب حجم الخط تلقائياً حسب طول النص */
function fitFontSize(lines) {
  const longest = Math.max(...lines.map((l) => l.length), 1);
  const byWidth = Math.floor((SIZE - 70) / (longest * 0.62));
  const byHeight = Math.floor((SIZE - 80) / Math.max(lines.length, 1) / 1.35);
  return Math.max(22, Math.min(96, byWidth, byHeight));
}

/** يبني SVG للنمط المطلوب */
function buildSvg(lines, { variant, author = "" }) {
  const fontSize = fitFontSize(lines);
  const lineHeight = Math.round(fontSize * 1.28);
  const totalHeight = lineHeight * lines.length;
  const startY = Math.round((SIZE - totalHeight) / 2 + fontSize);

  const tspans = lines
    .map((line, i) => `<tspan x="50%" y="${startY + i * lineHeight}">${esc(line)}</tspan>`)
    .join("");

  if (variant === "qc") {
    const quoteSize = Math.round(fontSize * 0.9);
    return `
<svg width="${SIZE}" height="${SIZE}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1e1b4b"/>
      <stop offset="100%" stop-color="#4c1d95"/>
    </linearGradient>
  </defs>
  <rect width="${SIZE}" height="${SIZE}" fill="url(#g)"/>
  <rect x="18" y="18" width="${SIZE - 36}" height="${SIZE - 36}" fill="none" stroke="#facc15" stroke-width="4" rx="26"/>
  <text x="52" y="86" font-family="Georgia, serif" font-size="86" fill="#facc15" opacity="0.85">“</text>
  <text text-anchor="middle" font-family="sans-serif" font-size="${quoteSize}" font-weight="600" fill="#ffffff">${tspans}</text>
  ${
    author
      ? `<text x="50%" y="${SIZE - 52}" text-anchor="middle" font-family="sans-serif" font-size="26" fill="#e9d5ff">— ${esc(author)}</text>`
      : ""
  }
</svg>`;
  }

  if (variant === "attp") {
    return `
<svg width="${SIZE}" height="${SIZE}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#7B2CBF"/>
      <stop offset="100%" stop-color="#00F5D4"/>
    </linearGradient>
  </defs>
  <rect width="${SIZE}" height="${SIZE}" fill="url(#g)"/>
  <text text-anchor="middle" font-family="sans-serif" font-size="${fontSize}" font-weight="800" fill="#ffffff"
        stroke="#000000" stroke-width="2" paint-order="stroke">${tspans}</text>
</svg>`;
  }

  // variant === "brat" (الافتراضي)
  return `
<svg width="${SIZE}" height="${SIZE}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${SIZE}" height="${SIZE}" fill="#ffffff"/>
  <text text-anchor="middle" font-family="sans-serif" font-size="${fontSize}" font-weight="500" fill="#111111">${tspans}</text>
</svg>`;
}

/** يولّد ملصقاً نصياً كامل الأبعاد */
export async function renderTextSticker(text, { variant = "brat", author = "" } = {}) {
  const cleaned = String(text || "").replace(/\s+/g, " ").trim();
  if (!cleaned) throw new Error("❌ لا يوجد نص لتحويله إلى ملصق.");

  const lines = wrapText(cleaned);
  const svg = buildSvg(lines, { variant, author });

  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return createSticker(png, {
    pack: IDENTITY.botName,
    author: IDENTITY.shortName,
    mime: "image/png",
  });
}

const handler = async (m, { conn, command, text }) => {
  const cmd = String(command || "").toLowerCase();
  const displayCommand = cmd === "qc" ? "ملصق_اقتباس" : command;
  const input = String(text || "").trim() || m.quoted?.text?.trim() || "";

  const variants = {
    برات: "brat",
    brat: "brat",
    ستيكر_نص: "attp",
    attp: "attp",
    ttp: "attp",
    ملصق_اقتباس: "qc",
    qc: "qc",
  };

  const variant = variants[cmd] || "brat";

  if (!input) {
    return m.reply(
      `🎨 *صانع الملصقات النصية*\n\n` +
        `> *.${displayCommand} النص هنا*\n\n` +
        (variant === "qc" ? `*اقتباس:* \`.${displayCommand} النص | اسم القائل*\n\n` : "") +
        `*الأنماط:*\n> \`.برات\` أبيض/أسود\n> \`.ستيكر_نص\` متدرّج\n> \`.ملصق_اقتباس\` بطاقة اقتباس\n\n` +
        `> *موساشي*`
    );
  }

  try {
    await m.react?.("🎨");

    let body = input;
    let author = "";

    if (variant === "qc" && input.includes("|")) {
      const [quote, who] = input.split("|");
      body = quote.trim();
      author = (who || "").trim();
    }

    const sticker = await renderTextSticker(body, { variant, author });

    await conn.sendMessage(m.chat, { sticker }, { quoted: m });
    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/sticker/textmaker.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  }
};

handler.usage = ["برات", "ستيكر_نص", "ملصق_اقتباس"];
handler.category = "sticker";
handler.command = ["برات", "ستيكر_نص", "ملصق_اقتباس"];


handler.desc = "إنشاء ملصق نصي بأسلوب Brat";
export default handler;
