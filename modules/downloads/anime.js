/**
 * 🔱 MUSASHI BOT · modules/downloads/anime.js
 * أوامر أنمي قديمة (بحث_انمي/تحميل_انمي/جلب_حلقة/رابط_تحميل) صارت عربية:
 * بحث بالعربية واختيار حلقة عبر تدفق .انمي، ومشاهدة على منصات عربية رسمية
 * أو مزود عربي مرخّص. لا روابط تحميل أجنبية مقرصنة.
 */
import { animeSearchFlow, arabicAnimePlatformsCard } from "../search/anime_flow.js";
import { sendInteractiveCard } from "../../lib/interactive.js";
import { IDENTITY } from "../../core/theme.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

const handler = async (m, { conn, text, command }) => {
  const input = String(text || "").trim();
  try {
    if (command === "بحث_انمي" || command === "تحميل_انمي") {
      if (!input) return m.reply("🎬 *اكتب اسم الأنمي بالعربية أو الإنجليزية*\nمثال: *.بحث_انمي ناروتو*");
      await m.react?.("⏳");
      const out = await animeSearchFlow(m, conn, input);
      await m.react?.("✅");
      return out;
    }
    if (command === "جلب_حلقة" || command === "رابط_تحميل") {
      const ep = Number(String(input).split("|")[1]) || 1;
      await m.react?.("⚙️");
      return await sendInteractiveCard(conn, m.chat, arabicAnimePlatformsCard({ title: "الأنمي" }, ep), m);
    }
  } catch (err) {
    await m.react?.("❌");
    return m.reply(`❌ تعذّر إكمال طلب الأنمي: ${publicArabicFailure(err, "حاول لاحقاً")}\n> *${IDENTITY.signature}*`);
  }
};

handler.usage = ["بحث_انمي <الاسم>", "تحميل_انمي <الاسم>"];
handler.command = ["بحث_انمي", "تحميل_انمي", "جلب_حلقة", "رابط_تحميل"];
handler.category = "downloads";
handler.desc = "بحث أنمي بالعربية ومشاهدة الحلقات على منصات عربية رسمية أو مزود عربي مرخّص";

export default handler;
