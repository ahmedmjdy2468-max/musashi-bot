/**
 * تعديل محلي للصورة المردود عليها.
 * لا يولّد صورة جديدة من وصف، ولا يدّعي أن الأسلوب تغيّر بالذكاء.
 */
import { IDENTITY } from "../../core/theme.js";

const RATIO_DIMENSIONS = {
  "1:1": [512, 512],
  "16:9": [768, 432],
  "9:16": [432, 768],
  "4:3": [640, 480],
  "3:4": [480, 640],
};

const ACTIONS = [
  { id: "gray", label: "رمادي", re: /رماد[يى]|أبيض\s*و?\s*أسود|ابيض\s*و?\s*اسود|grayscale|gray/i },
  { id: "sharp", label: "أوضح", re: /أوضح|اوضح|حاد|sharpen/i },
  { id: "bright", label: "أفتح", re: /أفتح|افتح|bright/i },
  { id: "dark", label: "أغمق", re: /أغمق|اغمق|dark/i },
  { id: "mirror", label: "عكس", re: /عكس|مرآة|مراه|mirror|flip/i },
  { id: "rotate", label: "تدوير", re: /تدوير|دوّر|دور|rotate/i },
];

export function parseLocalEdit(text) {
  const raw = String(text || "").trim();
  const [promptPart, sizePart] = raw.split("|").map((s) => s.trim());
  const prompt = promptPart || raw;
  const size = RATIO_DIMENSIONS[sizePart] ? sizePart : (RATIO_DIMENSIONS[prompt] ? prompt : null);
  const action = ACTIONS.find((item) => item.re.test(prompt)) || null;
  return { prompt, size, action, dimensions: size ? RATIO_DIMENSIONS[size] : null };
}

export async function applyLocalEdit(inputBuffer, spec) {
  const sharpMod = await import("sharp");
  const sharp = sharpMod.default || sharpMod;
  let image = sharp(inputBuffer, { failOn: "none" });
  if (spec.dimensions) image = image.resize(spec.dimensions[0], spec.dimensions[1], { fit: "cover" });
  if (spec.action?.id === "gray") image = image.grayscale();
  if (spec.action?.id === "sharp") image = image.sharpen();
  if (spec.action?.id === "bright") image = image.modulate({ brightness: 1.18 });
  if (spec.action?.id === "dark") image = image.modulate({ brightness: 0.82 });
  if (spec.action?.id === "mirror") image = image.flop();
  if (spec.action?.id === "rotate") image = image.rotate(90);
  return image.jpeg({ quality: 88 }).toBuffer();
}

const HELP = [
  "🎨 *تعديل محلي للصورة*",
  "رد على صورة ثم اكتب أحد هذه التعديلات:",
  "> *.تعديل رمادي*",
  "> *.تعديل أوضح*",
  "> *.تعديل أفتح*",
  "> *.تعديل أغمق*",
  "> *.تعديل عكس*",
  "> *.تعديل تدوير*",
  "> *.تعديل رمادي|1:1*",
  "",
  "تحويل الأسلوب مثل السايبر أو الأنمي غير متاح هنا، ولا تُولَّد صورة بديلة مكان صورتك.",
].join("\n");

const handler = async (m, { conn, text }) => {
  if (!text) return m.reply(HELP);
  const q = m.quoted || m;
  const mime = (q.msg || q).mimetype || "";
  if (!mime.includes("image")) {
    return m.reply("🖼️ *رد على الصورة التي تريد تعديلها.*");
  }

  const spec = parseLocalEdit(text);
  const ratioOnly = Boolean(RATIO_DIMENSIONS[spec.prompt]);
  if (!spec.action && !ratioOnly) {
    return m.reply(HELP);
  }

  try {
    await m.react?.("⏳");
    const inputBuffer = await q.download();
    if (!inputBuffer?.length) throw new Error("تعذّر قراءة الصورة.");
    const resultBuffer = await applyLocalEdit(inputBuffer, spec);
    const done = [spec.action?.label, spec.size].filter(Boolean).join(" · ");
    await conn.sendMessage(
      m.chat,
      {
        image: resultBuffer,
        caption: `🎨 *تعديل محلي:* ${done}\nالصورة الأصلية بقيت الأساس، بلا توليد صورة جديدة.\n> *${IDENTITY.signature}*`,
      },
      { quoted: m }
    );
    await m.react?.("✅");
  } catch (e) {
    console.error("[MUSASHI][plugins/tools/editImage.js] exception", e?.stack || e);
    await m.react?.("❌");
    return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تعديل الصورة محلياً. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  }
};

handler.usage = ["تعديل"];
handler.command = ["تعديل"];
handler.category = "tools";
handler.desc = "يعدّل الصورة المردود عليها محلياً: رمادي أو أوضح أو أفتح أو أغمق أو عكس أو تدوير";

export default handler;
