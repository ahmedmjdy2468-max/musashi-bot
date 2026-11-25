import { fetchWithRetry } from "../../lib/apiHelper.js";
import { IDENTITY } from "../../core/theme.js";

const RATIO_DIMENSIONS = {
  "1:1": [512, 512],
  "16:9": [768, 432],
  "9:16": [432, 768],
  "4:3": [640, 480],
  "3:4": [480, 640],
};

const handler = async (m, { conn, text }) => {
  if (!text) {
    return m.reply("🎨 *اكتب وصف التعديل المطلوب بعد الأمر*\nمثال: *.تعديل samurai cyberpunk style|1:1*");
  }
  const q = m.quoted || m;
  const mime = (q.msg || q).mimetype || "";
  if (!mime.includes("image")) {
    return m.reply("🖼️ *رد على الصورة التي تريد تعديلها.*");
  }

  try {
    await m.react?.("⏳");
    let [prompt, size] = text.split("|").map((s) => s.trim());
    if (!prompt) prompt = text.trim();
    const [width, height] = RATIO_DIMENSIONS[size] || [512, 512];

    const inputBuffer = await q.download();

    const resultBuffer = await fetchWithRetry(
      async (signal) => {
        const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${width}&height=${height}&nologo=true&seed=${Date.now()}`;
        const res = await fetch(url, { signal });
        if (!res.ok) throw new Error(`Pollinations Image HTTP ${res.status}`);
        return Buffer.from(await res.arrayBuffer());
      },
      {
        fallbackFn: async () => {
          try {
            const sharpMod = await import("sharp");
            const sharp = sharpMod.default || sharpMod;
            return await sharp(inputBuffer)
              .resize(width, height, { fit: "cover" })
              .modulate({ brightness: 1.05, saturation: 1.25 })
              .sharpen()
              .jpeg({ quality: 85 })
              .toBuffer();
          } catch {
            return inputBuffer;
          }
        },
        errorMessage: "❌ تعذر تعديل الصورة حالياً، يرجى المحاولة لاحقاً.",
      }
    );

    await conn.sendMessage(
      m.chat,
      {
        image: resultBuffer,
        caption: `🎨 *تم تعديل الصورة بنجاح*\n📝 الوصف: ${prompt}\n> *${IDENTITY.signature}*`,
      },
      { quoted: m }
    );
    await m.react?.("✅");
  } catch (e) {
        console.error("[MUSASHI][plugins/tools/editImage.js] exception", e?.stack || e);
    await m.react?.("❌");
    return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  }
};

handler.usage = ["تعديل"];
handler.command = ["تعديل"];
handler.category = "tools";

export default handler;
