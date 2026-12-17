import { generateImage, IMAGE_STYLES } from "../../lib/ai.js";
import { IDENTITY, createAdReplyContext } from "../../core/theme.js";

/**
 * 🎨 توليد الصور — المساعد موساشي
 * يدعم أنماطاً جاهزة وأبعاداً مختلفة داخل الأمر نفسه.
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
  let model = "flux";

  // نمط: --انمي أو --style=anime
  const styleMatch = prompt.match(/--(?:style=)?([^\s]+)/i);
  if (styleMatch) {
    const key = styleMatch[1].toLowerCase();
    style = STYLE_ALIASES[key] || (IMAGE_STYLES[key] ? key : null);
    prompt = prompt.replace(styleMatch[0], "").trim();
  }

  // نسبة: --16:9 أو كلمة (طولي/عريض/مربع)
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

  // موديل: --flux / --turbo
  const modelMatch = prompt.match(/--(flux|turbo|kontext)/i);
  if (modelMatch) {
    model = modelMatch[1].toLowerCase();
    prompt = prompt.replace(modelMatch[0], "").trim();
  }

  return { prompt: prompt.replace(/\s+/g, " ").trim(), style, size, model };
}

const handler = async (m, { conn, command, text }) => {
  const raw = String(text || "").trim() || m.quoted?.text?.trim() || "";

  if (!raw) {
    return m.reply(
      `🎨 *توليد الصور*\n\n` +
        `> *.${command} قطة ساموراي تحت المطر*\n\n` +
        `*خيارات:*\n` +
        `> \`--انمي\` \`--واقعي\` \`--سينمائي\` \`--سايبر\` \`--مائي\` \`--ثلاثي\` \`--شعار\` \`--مانجا\`\n` +
        `> \`--طولي\` \`--عريض\` \`--مربع\` أو \`--16:9\`\n\n` +
        `*مثال:*\n> *.${command} تنين يطير فوق طوكيو --سينمائي --16:9*\n\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  const { prompt, style, size, model } = parsePrompt(raw);

  if (prompt.length < 3) {
    return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ الوصف قصير جداً، اكتب وصفاً أوضح للصورة.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  }

  try {
    await m.react?.("🎨");
    await m.reply(`🎨 *جاري رسم:* ${prompt.slice(0, 120)}…`);

    const image = await generateImage(prompt, {
      width: size[0],
      height: size[1],
      model,
      style,
      retries: 2,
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
          `🌱 *Seed:* ${image.seed}\n` +
          `> *${IDENTITY.signature}*`,
        contextInfo: createAdReplyContext(m.sender, {
          bot: null,
          title: prompt.slice(0, 60),
          body: `${IDENTITY.officialBotName} • AI Art`,
          img: null,
        }),
      },
      { quoted: m }
    );

    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/ai/imagine.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(/[\u0600-\u06FF]/.test(String(err?.message || "")) ? err.message :
      "❌ تعذّر الوصول إلى المساعد موساشي من خادم الاستضافة — افحص اتصال الخادم بالإنترنت، وإن كانت الاستضافة تتطلب بروكسي فاضبط HTTPS_PROXY في ملف البيئة (.env) ثم أعد التشغيل.");
  }
};

handler.usage = ["تخيل", "رسم", "توليد"];
handler.category = "ai";
handler.command = ["تخيل", "رسم", "ارسم", "رسمة", "توليد", "صورة_ذكاء", "ارسم_لي"];


handler.desc = "توليد صورة من وصف نصي";
export default handler;
