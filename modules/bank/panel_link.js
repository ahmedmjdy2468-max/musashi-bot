/**
 * 🕹️ MUSASHI BOT · modules/bank/panel_link.js
 * .لوحة_البوت — رابط موقّع HMAC إلى «لوحة تحكم البوت» الموحدة (/panel)
 * التي تجمع التنصيب والألعاب والعشائر والغاتشا والأسلحة والبنك/top والمانجا.
 * بلا GAMES_URL عام يشرح الضبط بدل إرسال رابط ميت.
 */
import { publicWebBase, signWebToken } from "../../lib/bankWeb.js";

const handler = async (m, { conn }) => {
  const base = publicWebBase();
  if (!base) {
    return m.reply("⚙️ لوحة تحكم البوت غير مهيأة بعد — اطلب من المالك ضبط GAMES_URL (HTTPS عام) ثم أعد المحاولة.");
  }
  const params = new URLSearchParams({
    c: String(m.chat || ""), u: String(m.sender || ""),
    n: String(m.pushName || ""), t: signWebToken({ u: m.sender, c: m.chat }),
  });
  const text = [
    "🕹️ *لوحة تحكم البوت* — كل شيء في مكان واحد:",
    "⚙️ تنصيب · 👥 مجموعات · ♟️ ألعاب · ⚔️ عشائر وغاتشا وأسلحة",
    "🏦 بنك المون · 👑 قائمة top · 📚 مانجا · 🩺 حالة وصحة",
    `🔗 ${base}/panel?${params.toString()}`,
    "> الرابط موقّع باسمك — لا تشاركه.",
  ].join("\n");
  const isGroup = String(m.chat || "").endsWith("@g.us");
  if (isGroup) {
    await conn.sendMessage(m.sender, { text }).catch(() => m.reply(text));
    return m.reply("📩 أرسلت لك رابط لوحة تحكم البوت في الخاص 🕹️");
  }
  return m.reply(text);
};

handler.command = ["لوحة_البوت", "لوحه_البوت", "اللوحة_الموحدة"];
handler.category = "bank";
handler.usage = ["لوحة_البوت"];
handler.desc = "رابط موقّع إلى لوحة تحكم البوت الموحدة: تنصيب وألعاب وعشائر وبنك وtop ومانجا.";

export default handler;
