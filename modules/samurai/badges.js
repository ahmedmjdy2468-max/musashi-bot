/**
 * 🔱 MUSASHI BOT · modules/samurai/badges.js
 * الأوسمة المتدرّجة: .أوسمتي · .استلام_وسام
 * تُقيَّم من إحصائيات حقيقية (مون/XP/مهام/ألعاب/هدايا/موسم) وتكمّل
 * إنجازات الساموراي الحالية (.انجازاتي) دون تكرارها.
 */
import { IDENTITY } from "../../core/theme.js";
import { withLock } from "../../core/locks.js";
import { earnCookies } from "../../core/economy.js";
import { getBalance } from "../../lib/economy/currency.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { evaluateBadges, claimBadges, claimableBadges } from "../../lib/polish/badges.js";
import { giftStats } from "../../lib/polish/gifts.js";
import { getSeasonProgress } from "../../lib/polish/seasons.js";
import { card, errorAr, fmtCookies, fmtNum, progressBar } from "../../lib/ui/index.js";

function snapshotOf(jid) {
  const user = global.db?.users?.[jid] || {};
  const sam = user.samurai || {};
  const gifts = giftStats(jid);
  let seasonPoints = 0;
  try { seasonPoints = getSeasonProgress(jid).points; } catch { /* موسم غير مهيأ بعد */ }
  return {
    cookies: getBalance(user), // رصيد موحّد mon+قديم (حقل الشارة اسمه cookies تاريخيًا)
    xp: Number(user.xp) || 0,
    questsClaimed: Number(sam.questsClaimed) || 0,
    gamesWon: Number(sam.gamesWon) || 0,
    duelsWon: Number(sam.wins) || 0,
    giftsSent: gifts.sentTotal,
    giftsReceived: gifts.receivedTotal,
    dailyStreak: Number(user.dailyStreak) || 0,
    seasonPoints,
  };
}

const handler = async (m, { command, prefix = "." }) => {
  const cmd = normalizeArabic(command || "");
  const snapshot = snapshotOf(m.sender);

  if (cmd === normalizeArabic("استلام_وسام")) {
    const { locked, result } = await withLock(`badges:${m.sender}`, () =>
      claimBadges(m.sender, snapshot, { wallet: { earn: earnCookies } }));
    if (locked) return m.reply("⏳ جارٍ صرف مكافآت أوسمتك…");
    if (!result.ok) {
      return m.reply(errorAr("already_done", {
        detail: "لا درجات جديدة جاهزة للاستلام الآن.",
        hint: `اكتب *${prefix}أوسمتي* لترى تقدّمك نحو الدرجة التالية.`,
      }));
    }
    return m.reply(card({
      title: "مكافآت الأوسمة", icon: "🎖️", footer: IDENTITY.signature,
      lines: [
        ...result.claimed.map((c) => `${c.tier.icon} *${c.badge.name}* (${c.tier.name}) ← ${fmtCookies(c.tier.cookies)}`),
        { gap: true },
        `المجموع: ${fmtCookies(result.totalCookies)}`,
      ],
    }));
  }

  const evaluated = evaluateBadges(snapshot);
  const ready = claimableBadges(m.sender, snapshot);
  const lines = evaluated.map((b) => {
    const tier = b.tier ? `${b.tier.icon} ${b.tier.name}` : "— بلا درجة بعد";
    const next = b.nextThreshold
      ? `\n    ${progressBar(b.ratio, 8)} ${fmtNum(b.value)}/${fmtNum(b.nextThreshold)} ${b.unit}`
      : `\n    👑 درجة قصوى مكتملة (${fmtNum(b.value)} ${b.unit})`;
    return `${b.icon} *${b.name}* · ${tier}${next}`;
  });
  if (ready.length) lines.push({ gap: true }, `🎁 لديك *${ready.length}* درجة جاهزة: اكتب *${prefix}استلام_وسام*`);
  return m.reply(card({ title: "أوسمة الساموراي", icon: "🎖️", lines, footer: IDENTITY.signature }));
};

handler.command = ["أوسمتي", "اوسمتي", "استلام_وسام"];
handler.usage = ["أوسمتي", "استلام_وسام"];
handler.category = "samurai";
handler.desc = "أوسمة متدرجة (برونزي/فضي/ذهبي) من إحصائياتك الحقيقية مع مكافآت مون";

export default handler;
