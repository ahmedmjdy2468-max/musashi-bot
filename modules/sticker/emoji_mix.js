/**
 * 🔱 MUSASHI BOT · modules/sticker/emoji_mix.js
 * دمج رمزين تعبيريين (Emoji Kitchen) وتحويل النتيجة إلى ملصق واتساب — منقول من ChisatoBOT.
 */
import axios from "axios";
import sharp from "sharp";

const EMOJI_KITCHEN_ENDPOINT =
  "https://tenor.googleapis.com/v2/featured?key=AIzaSyAyimkuYQYF_FXVALexPuGQctUWRURdCYQ&contentfilter=high&media_filter=png_transparent&component=proactive&collection=emoji_kitchen_v5&q=";

const handler = async (m, { args = [], text = "", conn }) => {
  let e1 = args[0];
  let e2 = args[1];

  if (!e2 && text.includes("+")) {
    const parts = text.split("+").map((s) => s.trim()).filter(Boolean);
    e1 = parts[0];
    e2 = parts[1];
  }

  if (!e1 || !e2) {
    return m.reply("😄 *دمج الإيموجي*\nالاستخدام: `.دمج_ايموجي 😀 😎` أو `.دمج_ايموجي 🔥+❤️`");
  }

  try {
    const url = `${EMOJI_KITCHEN_ENDPOINT}${encodeURIComponent(`${e1}_${e2}`)}`;
    const { data } = await axios.get(url, { timeout: 12000 });
    const imgUrl = data?.results?.[0]?.media_formats?.png_transparent?.url || data?.results?.[0]?.url;

    if (!imgUrl) {
      return m.reply(`❌ لا يمكن دمج ${e1} مع ${e2} حالياً. جرّب إيموجي آخر!`);
    }

    const imgRes = await axios.get(imgUrl, { responseType: "arraybuffer", timeout: 15000 });
    const webp = await sharp(Buffer.from(imgRes.data))
      .resize(512, 512, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 90 })
      .toBuffer();

    await conn.sendMessage(m.chat, { sticker: webp }, { quoted: m });
  } catch (err) {
    return m.reply(`❌ تعذّر دمج الإيموجي: ${err?.message || "حاول لاحقاً"}`);
  }
};

handler.command = ["دمج_ايموجي", "خلط_ايموجي"];
handler.category = "sticker";
handler.usage = ["دمج_ايموجي 😀 😎"];
handler.desc = "دمج رمزين تعبيريين في ملصق واتساب واحد (Emoji Kitchen)";

export default handler;
