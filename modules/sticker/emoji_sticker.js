import sharp from "sharp";
import { createSticker } from "../../core/utils.js";
import { IDENTITY, getThemeImage, createAdReplyContext } from "../../core/theme.js";
import { SPARK_DIVIDER, plainCreditLine } from "../../core/menuStyle.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

const TWEMOJI_BASES = [
  "https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg",
  "https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg",
];

function emojiToCodepoints(emoji) {
  return [...String(emoji)].map((c) => c.codePointAt(0).toString(16));
}

async function fetchEmojiSvg(emoji) {
  const cps = emojiToCodepoints(emoji);
  const candidates = [
    cps.filter((c) => c !== "fe0f").join("-"),
    cps.join("-"),
  ];
  for (const base of TWEMOJI_BASES) {
    for (const cp of candidates) {
      try {
        const res = await fetch(`${base}/${cp}.svg`, { signal: AbortSignal.timeout(15000) });
        if (res.ok) return Buffer.from(await res.arrayBuffer());
      } catch {}
    }
  }
  return null;
}

const handler = async (m, { conn, text = "" }) => {
  const emoji = String(text || "").trim();

  if (!emoji) {
    return m.reply(
      `${SPARK_DIVIDER}\n` +
        ` | 🎨 : تحويل الإيموجي إلى ملصق\n` +
        ` | ⌨️ : .ايموجي <ايموجي>\n` +
        ` | ✏️ : مثال: .ايموجي 😎\n` +
        `${SPARK_DIVIDER}\n` +
        `> *${plainCreditLine()}*`
    );
  }

  if ([...emoji].length > 3) {
    return m.reply(`❌ أرسل *إيموجي واحد أو اثنين فقط* — مثال: *.ايموجي 😎*`);
  }

  try {
    await m.react?.("⏳");
    const svg = await fetchEmojiSvg(emoji);
    if (!svg) {
      await m.react?.("❌");
      return m.reply(`❌ لم أجد هذا الإيموجي: *${emoji}* — جرّب إيموجي شائعاً.`);
    }

    const png = await sharp(svg).resize(512, 512, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    const sticker = await createSticker(png, {
      pack: IDENTITY.botName,
      author: IDENTITY.developerName,
      mime: "image/png",
    });

    await conn.sendMessage(
      m.chat,
      { sticker, contextInfo: createAdReplyContext(m.sender, {}) },
      { quoted: m }
    );
    await m.react?.("✅");
  } catch (err) {
    await m.react?.("❌");
    return m.reply(`❌ تعذّر تحويل الإيموجي: ${publicArabicFailure(err, "حاول لاحقاً")}\n> *${plainCreditLine()}*`);
  }
};

handler.command = ["ايموجي", "ايموجي_ملصق"];
handler.category = "sticker";
handler.usage = ["ايموجي <ايموجي>"];
handler.desc = "تحويل أي إيموجي إلى ملصق واتساب شفاف";

export default handler;
