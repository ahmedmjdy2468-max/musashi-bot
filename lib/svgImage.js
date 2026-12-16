/**
 * 🔱 MUSASHI BOT · lib/svgImage.js
 * تحويل SVG إلى PNG عبر sharp (اعتمادية معلنة أصلاً في package.json).
 * كان modules/bank/top.js يستورد هذا الملف ديناميكياً وهو غير موجود،
 * فكانت بطاقة «.توب صورة» تسقط صامتة إلى النص دائماً.
 */

export async function svgToPng(svg, { width = 880 } = {}) {
  if (typeof svg !== "string" || !svg.includes("<svg")) return null;
  let sharp;
  try {
    ({ default: sharp } = await import("sharp"));
  } catch {
    return null;
  }
  try {
    return await sharp(Buffer.from(svg, "utf8"), { density: 144 })
      .resize({ width })
      .png()
      .toBuffer();
  } catch {
    return null;
  }
}

export default { svgToPng };
