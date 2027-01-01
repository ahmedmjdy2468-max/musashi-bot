import { generateImage, IMAGE_STYLES } from "../../lib/ai.js";
import { IDENTITY } from "../../core/theme.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

/**
 * توليد الصور عبر التهيئة الرسمية فقط.
 * بلا مفتاح رسمي لا تُطلب صورة من خدمة غير رسمية ولا تُرسل صورة بديلة.
 */

const RATIOS = {
  مربع: [1024, 1024],
  طولي: [768, 1344],
  طولية: [768, 1344],
  عريض: [1344, 768],
  عريضة: [1344, 768],
  ستوري: [720, 1280],
  بوستر: [896, 1152],
};

const STYLE_ALIASES = {
  انمي: "anime",
  أنمي: "anime",
  واقعي: "realistic",
  سينمائي: "cinematic",
  سايبر: "cyberpunk",
  مائي: "watercolor",
  ثلاثي: "3d",
  شعار: "logo",
  مانجا: "manga",
};

function parsePrompt(raw) {
  let prompt = String(raw || "").trim();
  let style = null;
  let size = [1024, 1024];

  const styleMatch = prompt.match(/--(?:style=)?([^\s]+)/i);
  if (styleMatch) {
    const key = styleMatch[1].toLowerCase();
    style = STYLE_ALIASES[key] || (IMAGE_STYLES[key] ? key : null);
    prompt = prompt.replace(styleMatch[0], "").trim();
  }

  const ratioMatch = prompt.match(/--(\d{1,2}):(\d{1,2})/);
  if (ratioMatch) {
    const w = Math.min(1536, Math.max(256, Number(ratioMatch[1]) * 96));
    const h = Math.min(1536, Math.max(256, Number(ratioMatch[2]) * 96));
    size = [w, h];
    prompt = prompt.replace(ratioMatch[0], "").trim();
  } else {
    for (const [word, dims] of Object.entries(RATIOS)) {
      if (new RegExp(`(^|\\s)${word}(\\s|$)`).test(prompt)) {
        size = dims;
        prompt = prompt.replace(new RegExp(`(^|\\s)${word}(\\s|$)`), " ").trim();
        break;
      }
    }
  }

  prompt = prompt.replace(/--(flux|turbo|kontext)/i, "").trim();
  return { prompt: prompt.replace(/\s+/g, " ").trim(), style, size };
}

const handler = async (m, { conn, command, text }) => {
  const raw = String(text || "").trim() || m.quoted?.text?.trim() || "";

  if (!raw) {
    return m.reply(
      `🎨 *توليد الصور*\n\n` +
        `> *.${command} قطة ساموراي تحت المطر*\n\n` +
        `التوليد يتم عبر التهيئة الرسمية للمساعد موساشي فقط. بلا هذه التهيئة لا تُرسل صورة بديلة.\n\n` +
        `*خيارات:*\n` +
        `> \`--انمي\` \`--واقعي\` \`--سينمائي\` \`--سايبر\` \`--مائي\` \`--ثلاثي\` \`--شعار\` \`--مانجا\`\n` +
        `> \`--طولي\` \`--عريض\` \`--مربع\` أو \`--16:9\`\n\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  const { prompt, style, size } = parsePrompt(raw);

  if (prompt.length < 3) {
    return m.reply("الوصف قصير جداً، اكتب وصفاً أوضح للصورة.");
  }

  try {
    await m.react?.("🎨");
    const image = await generateImage(prompt, {
      width: size[0],
      height: size[1],
      style,
    });

    await conn.sendMessage(
      m.chat,
      {
        image: image.buffer,
        mimetype: image.mimetype,
        caption:
          `🎨 *${prompt.slice(0, 200)}*\n` +
          (style ? `🎚️ *النمط:* ${style}\n` : "") +
          `📐 *الأبعاد:* ${size[0]}×${size[1]}\n` +
          `> *${IDENTITY.signature}*`,
      },
      { quoted: m }
    );

    await m.react?.("✅");
  } catch (err) {
    console.error("[MUSASHI][plugins/ai/imagine.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(publicArabicFailure(err, "توليد الصور يحتاج تهيئة رسمية للمساعد موساشي."));
  }
};

handler.usage = ["تخيل", "رسم", "توليد"];
handler.category = "ai";
handler.command = ["تخيل", "رسم", "ارسم", "رسمة", "توليد", "صورة_ذكاء", "ارسم_لي"];
handler.desc = "توليد صورة عبر التهيئة الرسمية فقط، بلا خدمة صور غير رسمية";
export default handler;
