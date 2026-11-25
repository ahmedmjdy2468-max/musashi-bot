/**
 * 🔱 MUSASHI BOT · modules/quests/quests.js
 * أوامر المهام اليومية والأسبوعية المتجددة تلقائياً واستلام المكافآت.
 */
import { IDENTITY } from "../../core/theme.js";
import { progressBar } from "../../core/style.js";
import { assertFeatureOrReply } from "../../core/features.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { getUserQuests, claimCompletedQuests } from "../../core/quests.js";

function formatQuestRow(q) {
  const pct = Math.min(100, Math.round((q.progress / Math.max(1, q.target)) * 100));
  const status = q.claimed ? "✅ مُستلمة" : q.completed ? "🎁 جاهزة للاستلام!" : `⏳ ${q.progress}/${q.target}`;
  return [
    `• *${q.title}* — ${status}`,
    `  ${progressBar(pct, 8)} | 🎁 ${q.cookies} كوكيز + ${q.xp} XP`,
  ].join("\n");
}

const handler = async (m, { command }) => {
  const gate = assertFeatureOrReply("quests", m);
  if (gate !== true) return m.reply(gate);

  const cmd = normalizeArabic(command || "");

  if (cmd === normalizeArabic("استلام")) {
    const res = await claimCompletedQuests(m.sender);
    if (!res.ok) return m.reply(res.error);
    const items = res.claimedItems.map((item) => `┃ ✅ (${item.scope}) ${item.title}`).join("\n");
    return m.reply([
      `╭─┈─┈─⟞ 🎁 تم استلام مكافآت المهام! ⟝─┈─┈─╮`,
      items,
      `┃ 🍪 الكوكيز المكتسبة: *+${res.totalCookies}*`,
      `┃ ⭐ الخبرة المكتسبة: *+${res.totalXp} XP*`,
      ...(res.leveledUp ? [`┃ 🎉 *ترقية!* رتبتك الآن: *${res.rank.name}*`] : []),
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      `> *${IDENTITY.signature}*`,
    ].join("\n"));
  }

  // .مهامي
  const data = getUserQuests(m.sender, { markLogin: true });
  const dailyLines = data.daily.map(formatQuestRow).join("\n\n");
  const weeklyLines = data.weekly.map(formatQuestRow).join("\n\n");

  return m.reply([
    `╭─┈─┈─⟞ 📜 مهام الساموراي ⟝─┈─┈─╮`,
    `┃ 📅 اليوم: *${data.dayKey}* | 🗓️ الأسبوع: *${data.weekKey}*`,
    `┃ 🎁 مهام جاهزة للاستلام: *${data.claimableCount}*`,
    `╰─┈─┈─⟞ المهام اليومية ⟝─┈─┈─╯`,
    dailyLines,
    ``,
    `╭─┈─┈─⟞ 🗓️ المهام الأسبوعية ⟝─┈─┈─╮`,
    weeklyLines,
    `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    data.claimableCount > 0
      ? `✨ اكتب *.استلام* الآن للحصول على مكافآتك!`
      : `💡 أنجز المهام بالتفاعل الحقيقي، الألعاب، المبارزات، السحب، وحرب العشائر ثم اكتب *.استلام*.`,
    `> *${IDENTITY.signature}*`,
  ].join("\n"));
};

handler.command = ["مهامي", "استلام"];
handler.usage = ["مهامي", "استلام"];
handler.category = "quests";
handler.desc = "عرض تقدم المهام اليومية والأسبوعية المتجددة واستلام مكافآت الكوكيز والخبرة";

export default handler;
