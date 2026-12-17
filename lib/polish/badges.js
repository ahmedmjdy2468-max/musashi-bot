/**
 * 🔱 MUSASHI BOT · lib/polish/badges.js
 * أوسمة متدرّجة (برونزي/فضي/ذهبي) تُقيَّم من إحصائيات حقيقية موجودة —
 * تنفيذ أصلي يكمّل إنجازات core/samurai.js الثابتة دون تكرارها:
 * هنا تقدّم رقمي نحو الهدف ومكافأة تُستلم مرة واحدة لكل درجة.
 * لا تُمنح درجة إلا من أرقام فعلية يمرّرها المستدعي (snapshot).
 */
import { polishStore, touch, isJid } from "./store.js";

export const BADGE_TIERS = Object.freeze([
  { id: "bronze", icon: "🥉", name: "برونزي", cookies: 100 },
  { id: "silver", icon: "🥈", name: "فضي",    cookies: 300 },
  { id: "gold",   icon: "🥇", name: "ذهبي",   cookies: 800 },
]);

/** stat: مفتاح في snapshot الإحصائيات؛ thresholds: [برونزي, فضي, ذهبي] */
export const BADGES = Object.freeze([
  { id: "wealth",    icon: "🪙", name: "خزينة المون",   stat: "cookies",       thresholds: [1000, 10000, 50000], unit: "مون" },
  { id: "xp",        icon: "⭐", name: "طريق الخبرة",     stat: "xp",            thresholds: [500, 3000, 15000],   unit: "XP" },
  { id: "quests",    icon: "📜", name: "صيّاد المهام",    stat: "questsClaimed", thresholds: [5, 25, 100],         unit: "مهمة" },
  { id: "games",     icon: "🎮", name: "بطل الألعاب",     stat: "gamesWon",      thresholds: [5, 30, 120],         unit: "فوز" },
  { id: "duels",     icon: "⚔️", name: "سيف الساحة",      stat: "duelsWon",      thresholds: [3, 20, 75],          unit: "انتصار" },
  { id: "giver",     icon: "🎁", name: "يد العطاء",       stat: "giftsSent",     thresholds: [3, 15, 50],          unit: "هدية" },
  { id: "beloved",   icon: "🌸", name: "محبوب الدوجو",    stat: "giftsReceived", thresholds: [3, 15, 50],          unit: "هدية" },
  { id: "streak",    icon: "🔥", name: "لهب الاستمرار",   stat: "dailyStreak",   thresholds: [3, 7, 30],           unit: "يوم" },
  { id: "season",    icon: "🏮", name: "روح الموسم",      stat: "seasonPoints",  thresholds: [150, 700, 1200],     unit: "نقطة موسم" },
]);

function badgesRoot(db) {
  const root = polishStore(db);
  if (!root.badges || typeof root.badges !== "object") root.badges = {};
  return root.badges;
}

/** تقييم كل الأوسمة من snapshot: الدرجة الحالية والتقدّم نحو التالية. */
export function evaluateBadges(snapshot = {}) {
  return BADGES.map((badge) => {
    const value = Math.max(0, Math.floor(Number(snapshot[badge.stat]) || 0));
    let tierIndex = -1;
    badge.thresholds.forEach((t, i) => { if (value >= t) tierIndex = i; });
    const nextThreshold = tierIndex + 1 < badge.thresholds.length ? badge.thresholds[tierIndex + 1] : null;
    return {
      ...badge,
      value,
      tier: tierIndex >= 0 ? BADGE_TIERS[tierIndex] : null,
      tierIndex,
      nextThreshold,
      ratio: nextThreshold ? Math.min(1, value / nextThreshold) : 1,
    };
  });
}

/** الدرجات المستحقة ولم تُستلم مكافأتها بعد. */
export function claimableBadges(jid, snapshot, { db } = {}) {
  const claimed = new Set(badgesRoot(db)[jid] || []);
  const out = [];
  for (const ev of evaluateBadges(snapshot)) {
    for (let i = 0; i <= ev.tierIndex; i++) {
      const key = `${ev.id}:${BADGE_TIERS[i].id}`;
      if (!claimed.has(key)) out.push({ key, badge: ev, tier: BADGE_TIERS[i] });
    }
  }
  return out;
}

/** استلام مكافآت كل الدرجات الجاهزة مرة واحدة (محفظة مُحقنة). */
export function claimBadges(jid, snapshot, { wallet, db, now = Date.now() } = {}) {
  if (!isJid(jid)) return { ok: false, code: "invalid_input" };
  const ready = claimableBadges(jid, snapshot, { db });
  if (!ready.length) return { ok: false, code: "already_done" };
  const total = ready.reduce((a, r) => a + r.tier.cookies, 0);
  if (wallet?.earn) {
    const paid = wallet.earn(jid, total, { type: "badge_reward", note: "مكافآت أوسمة", at: now });
    if (!paid?.ok) return { ok: false, code: "generic" };
  }
  const root = badgesRoot(db);
  root[jid] = [...(root[jid] || []), ...ready.map((r) => r.key)];
  touch(db);
  return { ok: true, claimed: ready, totalCookies: total };
}
