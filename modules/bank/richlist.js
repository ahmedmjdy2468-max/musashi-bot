/**
 * 🔱 MUSASHI BOT · modules/bank/richlist.js
 * لوحة ترتيب أغنى محاربي الإمبراطورية حسب رصيد المون (قراءة مباشرة من UltraDB).
 */
import { IDENTITY } from "../../core/theme.js";
import { syncUserRank } from "../../core/samurai.js";
import { walletOf } from "../../lib/bank/bankCore.js";
import { bankSafeName } from "../../lib/bankWeb.js";

const MEDALS = ["🥇", "🥈", "🥉"];

export function buildRichList(users, { limit = 10 } = {}) {
  return Object.entries(users || {})
    .filter(([jid, u]) => {
      if (!jid || !u || typeof u !== "object") return false;
      const id = String(jid);
      if (id.includes("@g.us") || id.includes("@newsletter") || id.includes("@broadcast")) return false;
      return walletOf(u) > 0;
    })
    .map(([jid, u]) => ({ jid, cookies: walletOf(u), mon: walletOf(u), xp: Number(u.xp || 0) }))
    .sort((a, b) => b.cookies - a.cookies || b.xp - a.xp)
    .slice(0, limit);
}

const handler = async (m, { conn }) => {
  const rows = buildRichList(global.db?.users);
  if (!rows.length) {
    return m.reply("📭 لا يوجد أغنياء بعد! ابدأ رحلتك عبر *.يومي* والألعاب والمهام.");
  }

  const totalWealth = Object.values(global.db?.users || {}).reduce(
    (s, u) => s + (u && typeof u === "object" ? walletOf(u) : 0),
    0
  );

  const lines = [
    "╭─┰─┰─╼ 👑 أغنياء الإمبراطورية ╾─┰─┰─╮",
    `│ 🏦 إجمالي الثروة المتداولة: *${totalWealth}* مون`,
    "│",
  ];
  const mentions = []; // خصوصية: لا منشن برقم كامل في الصدارة
  rows.forEach((row, i) => {
    const medal = MEDALS[i] || `*${i + 1}.*`;
    lines.push(`│ ${medal} ${bankSafeName(global.db?.users?.[row.jid])} — *${row.cookies}* 🪙`);
  });
  lines.push(
    "│",
    "│ 💡 ارفع رصيدك عبر الوظائف والمكافآت اليومية: *.وظائف*",
    `╰─┰─┰─╼ ${IDENTITY.signature} ╾─┰─┰─╯`
  );

  await conn.sendMessage(
    m.chat,
    { text: lines.join("\n"), mentions },
    { quoted: m }
  );
};

handler.command = ["ثروات", "ترتيب_الثروات"]; // الأغنياء/الصدارة في modules/bank/top.js بثروة صافية
handler.category = "bank";
handler.usage = ["ثروات"];
handler.desc = "لوحة ترتيب أغنى محاربي الإمبراطورية حسب رصيد المون";

export default handler;
