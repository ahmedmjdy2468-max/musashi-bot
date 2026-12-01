/**
 * 🔱 MUSASHI BOT · modules/engagement/weekly.js
 * أمر التصنيف الأسبوعي: لوحة الأسبوع الحالي + أبطال الأسبوع السابق + مكافآتك.
 * كل المنطق في core/weeklyRanking.js (نواة مشتركة) — هنا عرض فقط.
 */
import { IDENTITY } from "../../core/theme.js";
import { assertFeatureOrReply } from "../../core/features.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import {
  getWeeklyLeaderboard,
  getUserWeeklyStanding,
  getLastWeekChampions,
  payWeeklyRewards,
  WEEKLY_REWARDS,
} from "../../core/weeklyRanking.js";

function fmt(n) {
  return Number(n || 0).toLocaleString("ar-EG");
}

const handler = async (m, { text = "" }) => {
  const gate = assertFeatureOrReply("quests", m);
  if (gate !== true) return m.reply(gate);

  const arg = normalizeArabic(String(text || "").trim());
  const isPrevious = ["السابق", "الماضي", "اخر", "الأسبوع السابق"].some((k) => arg.includes(normalizeArabic(k)));

  // مكافآت الأسبوع المنقضي تُدفع lazily عند أول استعلام
  const pay = await payWeeklyRewards();

  if (isPrevious) {
    const { weekKey, champions } = getLastWeekChampions();
    if (!weekKey || !champions.length) {
      return m.reply(`📭 لا يوجد أسبوع مكتمل بعد — التصنيف الأسبوعي الأول ما زال جارياً.\n> *${IDENTITY.signature}*`);
    }
    const medals = ["🥇", "🥈", "🥉"];
    const lines = champions.map((c, i) => {
      const reward = WEEKLY_REWARDS.find((r) => r.rank === i + 1);
      return `${medals[i]} @${c.jid.split("@")[0]} — *${fmt(c.points)}* نقطة (ربح ${fmt(reward.cookies)} كوكيز)`;
    });
    return m.reply(
      [
        `╭─┈─┈─⍟⍟─┈─┈─╮`,
        `│ 👑 *أبطال الأسبوع الماضي* (${weekKey})`,
        `╰─┈─┈─⍟⍟─┈─┈─╯`,
        ...lines,
        ``,
        ...(pay.paid ? [`✅ تم دفع المكافآت تلقائياً للأبطال في الخاص!`] : []),
        `> *${IDENTITY.signature}*`,
      ].join("\n"),
      { mentions: champions.map((c) => c.jid) }
    );
  }

  const top = getWeeklyLeaderboard(10);
  const me = getUserWeeklyStanding(m.sender);
  const medals = ["🥇", "🥈", "🥉"];
  const lines = top.length
    ? top.map((u, i) => {
        const medal = i < 3 ? medals[i] : `*${i + 1}.*`;
        const mark = u.jid === m.sender ? " ⬅️ أنت" : "";
        return `${medal} @${u.jid.split("@")[0]} — *${fmt(u.points)}* نقطة${mark}`;
      })
    : [`📭 لا نقاط هذا الأسبوع بعد — العب أو بارز أو اسحب لتبدأ!`];

  return m.reply(
    [
      `╭─┈─┈─⍟⍟─┈─┈─╮`,
      `│ 🗓️ *تصنيف الأسبوع* (${me.weekKey})`,
      `╰─┈─┈─⍟⍟─┈─┈─╯`,
      ...lines,
      ``,
      `📊 ترتيبك: *${me.rank ? `#${me.rank} من ${me.totalPlayers}` : "غير مصنّف"}* — نقاطك: *${fmt(me.points)}*`,
      `⚔️ مبارزات: *${me.duels}* · 🎮 ألعاب: *${me.games}* · 🎴 سحب: *${me.pulls}*`,
      `🎁 مكافآت نهاية الأسبوع: 🥇 ${fmt(WEEKLY_REWARDS[0].cookies)} · 🥈 ${fmt(WEEKLY_REWARDS[1].cookies)} · 🥉 ${fmt(WEEKLY_REWARDS[2].cookies)} كوكيز`,
      `> نقاط النشاط: فوز مبارزة +15 · مشاركة +4 · لعبة +5 · سحبة +2 · حرب عشائر +8`,
      `> *${IDENTITY.signature}*`,
    ].join("\n"),
    { mentions: top.map((u) => u.jid) }
  );
};

handler.command = ["تصنيف", "التصنيف", "تصنيفات", "التصنيفات", "تصنيف_الاسبوع", "تصنيف_الأسبوع"];
handler.usage = ["تصنيف", "تصنيف السابق"];
handler.category = "quests";
handler.desc = "التصنيف الأسبوعي بنقاط النشاط (مبارزات، ألعاب، سحب) مع مكافآت تلقائية للمراكز الثلاثة الأولى عند بداية كل أسبوع";

export default handler;
