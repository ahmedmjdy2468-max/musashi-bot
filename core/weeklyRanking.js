/**
 * 🔱 MUSASHI BOT · core/weeklyRanking.js
 * التصنيفات الأسبوعية بمكافآت تلقائية — نواة مشتركة (المحادثة + أي واجهة مستقبلاً):
 * - نقاط أسبوعية تُسجَّل من كل نشاط حقيقي (مبارزات، ألعاب، سحب، مهام، حرب عشائر).
 * - لوحة تصنيف الأسبوع الحالي + أبطال الأسبوع السابق.
 * - دفع مكافآت المراكز 1–3 تلقائياً عند بداية أسبوع جديد (lazily — بلا مؤقتات).
 * - لا يعدّل أي نظام قديم: قراءة من db.users فقط إضافةً إلى نقاط أسبوعية مستقلة.
 */
import { getWeekKey } from "./quests.js";
import { ensureUserRecord, grantReward, unlockAchievement } from "./samurai.js";

/* ═══ الثوابت ═══ */

export const WEEKLY_REWARDS = Object.freeze([
  { rank: 1, cookies: 3000, xp: 500 },
  { rank: 2, cookies: 1800, xp: 300 },
  { rank: 3, cookies: 1000, xp: 200 },
]);

/** نقاط النشاط لكل حدث (تُستدعى تلقائياً من recordQuestProgress) */
export const ENGAGEMENT_POINTS = Object.freeze({
  duel_win: 15,
  duel: 4,
  game: 5,
  gacha_pull: 2,
  clan_war: 8,
  quest_claim: 10,
});

const MAX_WEEKS_KEPT = 8;

/* ═══ المخزن ═══ */

function weeklyStore() {
  global.db ??= {};
  if (!global.db.weeklyRanking || typeof global.db.weeklyRanking !== "object") global.db.weeklyRanking = {};
  return global.db.weeklyRanking;
}

function meta() {
  const store = weeklyStore();
  if (!store.meta || typeof store.meta !== "object") store.meta = { lastPaidWeek: null };
  return store.meta;
}

function weekBucket(weekKey, { create = true } = {}) {
  const store = weeklyStore();
  if (!store[weekKey]) {
    if (!create) return null;
    store[weekKey] = {};
  }
  return store[weekKey];
}

function pruneOldWeeks(currentWeekKey) {
  const store = weeklyStore();
  const keys = Object.keys(store)
    .filter((k) => k !== "meta")
    .sort();
  while (keys.length > MAX_WEEKS_KEPT) {
    const oldest = keys.shift();
    if (oldest === currentWeekKey) continue;
    delete store[oldest];
  }
}

/* ═══ التسجيل ═══ */

/** يسجّل نقاط نشاط أسبوعي للاعب (+اسمه للعرض). إضافة صافية لا تمسّ أي نظام قديم. */
export function recordWeeklyPoints(jid, eventType, amount = 1, { now = Date.now() } = {}) {
  if (!jid) return { ok: false };
  const perUnit = ENGAGEMENT_POINTS[String(eventType || "")];
  if (!perUnit || !(Number(amount) > 0)) return { ok: false };
  const weekKey = getWeekKey(now);
  const bucket = weekBucket(weekKey);
  const user = ensureUserRecord(jid);
  if (!user) return { ok: false };
  const entry = bucket[jid] || { points: 0, duels: 0, games: 0, pulls: 0, name: "" };
  entry.points += perUnit * Math.floor(amount);
  if (eventType === "duel" || eventType === "duel_win") entry.duels += Math.floor(amount);
  if (eventType === "game") entry.games += Math.floor(amount);
  if (eventType === "gacha_pull") entry.pulls += Math.floor(amount);
  entry.name = String(user.samurai?.displayName || user.name || "").slice(0, 24) || jid.split("@")[0];
  bucket[jid] = entry;
  pruneOldWeeks(weekKey);
  global.db?.touch?.();
  return { ok: true, weekKey, points: entry.points };
}

/* ═══ العرض ═══ */

export function getWeeklyLeaderboard(limit = 10, { now = Date.now() } = {}) {
  const bucket = weekBucket(getWeekKey(now), { create: false });
  if (!bucket) return [];
  return Object.entries(bucket)
    .map(([jid, e]) => ({ jid, name: e.name || jid.split("@")[0], points: Number(e.points || 0), duels: Number(e.duels || 0), games: Number(e.games || 0), pulls: Number(e.pulls || 0) }))
    .sort((a, b) => b.points - a.points || b.duels - a.duels)
    .slice(0, Math.max(1, limit));
}

export function getUserWeeklyStanding(jid, { now = Date.now() } = {}) {
  const bucket = weekBucket(getWeekKey(now), { create: false });
  const board = getWeeklyLeaderboard(10_000, { now });
  const rank = board.findIndex((u) => u.jid === jid) + 1;
  const mine = bucket?.[jid];
  return {
    ok: true,
    weekKey: getWeekKey(now),
    rank: rank || null,
    points: Number(mine?.points || 0),
    duels: Number(mine?.duels || 0),
    games: Number(mine?.games || 0),
    pulls: Number(mine?.pulls || 0),
    totalPlayers: board.length,
  };
}

/** أبطال أسبوع سابق (المُخزَّن آخر أسبوع مكتمل غير الحالي) */
export function getLastWeekChampions({ now = Date.now() } = {}) {
  const current = getWeekKey(now);
  const store = weeklyStore();
  const keys = Object.keys(store)
    .filter((k) => k !== "meta" && k < current)
    .sort();
  const last = keys[keys.length - 1];
  if (!last) return { weekKey: null, champions: [] };
  const champions = Object.entries(store[last])
    .map(([jid, e]) => ({ jid, name: e.name || jid.split("@")[0], points: Number(e.points || 0) }))
    .sort((a, b) => b.points - a.points)
    .slice(0, 3);
  return { weekKey: last, champions };
}

/* ═══ مكافآت بداية الأسبوع (lazily — بلا مؤقتات) ═══ */

export async function payWeeklyRewards({ now = Date.now(), notify = null } = {}) {
  const current = getWeekKey(now);
  const m = meta();
  const { weekKey, champions } = getLastWeekChampions({ now });
  if (!weekKey || m.lastPaidWeek === weekKey || m.lastPaidWeek === current) return { paid: false };
  if (weekKey >= current) return { paid: false };

  const paid = [];
  for (const c of champions) {
    const reward = WEEKLY_REWARDS.find((r) => r.rank === champions.indexOf(c) + 1);
    if (!reward) continue;
    const g = grantReward(c.jid, {
      xp: reward.xp,
      cookies: reward.cookies,
      source: "weekly_ranking",
      bypassCap: true,
      bypassCookieCap: true,
      now,
    });
    if (reward.rank === 1) unlockAchievement(c.jid, "weekly_champion");
    else unlockAchievement(c.jid, "weekly_runner");
    paid.push({ jid: c.jid, name: c.name, rank: reward.rank, cookies: reward.cookies, xp: reward.xp, grant: g });
    try {
      const notifyWhatsapp = notify || (await import("../lib/webNotify.js")).notifyWhatsapp;
      notifyWhatsapp?.(c.jid, `🏆 مبروك! أنهيت الأسبوع (${weekKey}) في المركز *${reward.rank}* على تصنيف MUSASHI — ربحت *${reward.cookies}* كوكيز + *${reward.xp}* XP.`);
    } catch {}
  }
  m.lastPaidWeek = weekKey;
  global.db?.touch?.();
  try { global.db?.flushSync?.(); } catch {}
  return { paid: true, weekKey, results: paid };
}

export function resetWeeklyRanking() {
  if (global.db) global.db.weeklyRanking = {};
}
