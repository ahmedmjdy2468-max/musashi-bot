/**
 * 🔱 MUSASHI BOT · modules/tools/halati.js
 * .حالتي — بطاقة حالة استخدامك الشخصية داخل البوت
 */
import { IDENTITY } from "../../core/theme.js";
import { creditLine } from "../../core/menuStyle.js";

function phoneOf(jid = "") {
  return String(jid || "").split("@")[0].replace(/\D/g, "");
}

const handler = async (m, { conn }) => {
  const user = global.db?.users?.[m.sender] || {};
  const name = user.name || m.pushName || "صديق موساشي";
  const phone = phoneOf(m.sender);
  const messages = user.messages || user.msgCount || 0;
  const xp = user.xp || 0;
  const level = user.level || 0;
  const banned = Boolean(user.banned);

  const role = m.isGroup
    ? (m.isAdmin ? "👑 مشرف في الجروب" : "🙋 عضو في الجروب")
    : "💬 محادثة خاصة";

  const text =
    `❖━═━━━═╊⊰❄️⊱╉═━━━═━❖\n` +
    `┃⌯❄️︙ 〘 حــالــتــي 〙\n` +
    `❖━═━━━═╊⊰❄️⊱╉═━━━═━❖\n` +
    `👤 *الاسم:* ${name}\n` +
    `📱 *الرقم:* +${phone || "غير معروف"}\n` +
    `💬 *الرسائل:* ${messages}\n` +
    `⚡ *المستوى:* ${level} (${xp} XP)\n` +
    `🏛️ *المكان:* ${role}\n` +
    `${banned ? "🚫 *الحالة:* محظور من استخدام البوت" : "✅ *الحالة:* مفعّل ويستخدم البوت"}\n` +
    `❖━═━━━═╊⊰❄️⊱╉═━━━═━❖\n` +
    `> *${creditLine()}*`;

  return await conn.sendMessage(m.chat, { text }, { quoted: m });
};

handler.command = ["حالتي"];
handler.category = "tools";
handler.usage = ["حالتي"];
handler.desc = "يعرض بطاقة حالتك الشخصية داخل البوت: الاسم، الرقم، عدد رسائلك، المستوى، وحالتك";

export default handler;
