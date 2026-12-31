import { createSticker } from "../../core/utils.js";
import { IDENTITY } from "../../core/theme.js";
import { SPARK_DIVIDER, plainCreditLine } from "../../core/menuStyle.js";

import { giphyApiKey } from "../../lib/giphyStickers.js";
import { publicFailure } from "../../core/publicCopy.js";

async function searchSticker(query) {
  const GIPHY_KEY = giphyApiKey();
  if (!GIPHY_KEY) throw new Error("غير مهيأ: خدمة الملصقات غير مضبوطة على الاستضافة بعد");
  const url = `https://api.giphy.com/v1/stickers/search?api_key=${GIPHY_KEY}&q=${encodeURIComponent(query)}&limit=15&rating=pg-13`;
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const items = Array.isArray(data?.data) ? data.data : [];
  if (!items.length) return null;
  return items[Math.floor(Math.random() * items.length)];
}

const handler = async (m, { conn, text = "" }) => {
  const query = String(text || "").trim();

  if (!query) {
    return m.reply(
      `${SPARK_DIVIDER}\n` +
        ` | 🔍 : بحث ملصقات متحركة\n` +
        ` | ⌨️ : .استيكرلي <اسم الشخصية أو الشي>\n` +
        ` | ✏️ : مثال: .استيكرلي غوكو\n` +
        `${SPARK_DIVIDER}\n` +
        `> *${plainCreditLine()}*`
    );
  }

  try {
    await m.react?.("⏳");
    const item = await searchSticker(query);
    if (!item) {
      await m.react?.("❌");
      return m.reply(`❌ لم أجد ملصقات متحركة لـ *${query}* — جرّب كلمة بالإنجليزية.`);
    }

    const gifUrl = item?.images?.original?.url;
    if (!gifUrl) throw new Error("لا يوجد رابط للملصق");

    const res = await fetch(gifUrl, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buffer = Buffer.from(await res.arrayBuffer());

    const sticker = await createSticker(buffer, {
      pack: IDENTITY.botName,
      author: IDENTITY.developerName,
    });

    await conn.sendMessage(m.chat, { sticker }, { quoted: m });
    await m.react?.("✅");
    return m.reply(
      `📌 ملصق متحرك من البحث\n` +
        `🔎 استيكرلي ${query}\n` +
        `> *${plainCreditLine()}*`
    );
  } catch (err) {
    await m.react?.("❌");
    return m.reply(`❌ تعذّر جلب الملصق المتحرك: ${publicFailure(err, "حاول لاحقاً")}\n> *${plainCreditLine()}*`);
  }
};

handler.command = ["استيكرلي", "استيكر_بحث"];
handler.category = "sticker";
handler.usage = ["استيكرلي <اسم>"];
handler.desc = "بحث وتحميل ملصق متحرك حقيقي من الإنترنت";

export default handler;
