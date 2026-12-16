/**
 * 🔱 MUSASHI BOT · lib/polish/seasons.js
 * أحداث موسمية شهرية + جواز موسم (نقاط نشاط ودرجات مكافأة) — تنفيذ أصلي.
 * فكرة «الموسم/جواز المعركة» عامة في الألعاب وبوتات واتساب؛ الثيمات
 * والنصوص والعتبات هنا أصلية. النقاط لا تُشترى ولا تُحوَّل: نشاط فقط،
 * بسقف يومي لكل مصدر لمنع الزراعة (farming).
 */
import { polishStore, touch, dayKey, isJid } from "./store.js";

export const SEASON_THEMES = Object.freeze([
  { month: 1,  icon: "❄️", name: "موسم صقيع كيوتو",      motto: "النصل الحاد لا يخاف البرد." },
  { month: 2,  icon: "🌸", name: "موسم أول الساكورا",    motto: "كل بداية وعدٌ جديد." },
  { month: 3,  icon: "🌱", name: "موسم بذور الدوجو",     motto: "ازرع اليوم، واحصد غداً." },
  { month: 4,  icon: "🌧️", name: "موسم مطر الربيع",      motto: "الماء يلين الحجر بالصبر." },
  { month: 5,  icon: "⚔️", name: "موسم سيوف الشرف",      motto: "الشرف قبل النصر." },
  { month: 6,  icon: "☀️", name: "موسم شمس الانقلاب",    motto: "أطول الأيام لأقوى العزائم." },
  { month: 7,  icon: "🏮", name: "موسم فوانيس الصيف",    motto: "نورٌ صغير يهزم ظلاماً كبيراً." },
  { month: 8,  icon: "🌊", name: "موسم موج المحيط",      motto: "كن كالماء: تكيّف واصمد." },
  { month: 9,  icon: "🍂", name: "موسم أوراق الخريف",    motto: "دع ما مضى يسقط بهدوء." },
  { month: 10, icon: "🌕", name: "موسم قمر الحصاد",      motto: "من جدّ في الزرع، شبع في الحصاد." },
  { month: 11, icon: "🔥", name: "موسم جمر الموقد",      motto: "الدفء يُصنع ولا يُنتظر." },
  { month: 12, icon: "⭐", name: "موسم نجم الشتاء",      motto: "اختم العام كما يليق بأسطورة." },
]);

/** درجات جواز الموسم: نقاط مطلوبة ومكافأة مون تُستلم مرة واحدة. */
export const SEASON_TIERS = Object.freeze([
  { tier: 1, points: 50,   cookies: 100,  title: "خطوة أولى" },
  { tier: 2, points: 150,  cookies: 250,  title: "سائر الدرب" },
  { tier: 3, points: 350,  cookies: 500,  title: "رفيق الموسم" },
  { tier: 4, points: 700,  cookies: 1000, title: "حارس الموسم" },
  { tier: 5, points: 1200, cookies: 2000, title: "أسطورة الموسم" },
]);

export const SEASON_SOURCES = Object.freeze({
  checkin: { points: 10, dailyCap: 10 },   // تسجيل يومي مرة واحدة
  game:    { points: 5,  dailyCap: 50 },
  quest:   { points: 15, dailyCap: 45 },
  gift:    { points: 8,  dailyCap: 24 },
  duel:    { points: 10, dailyCap: 40 },
});

export function seasonKey(now = Date.now()) {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function currentSeason(now = Date.now()) {
  const month = new Date(now).getUTCMonth() + 1;
  const theme = SEASON_THEMES[month - 1];
  const end = Date.UTC(new Date(now).getUTCFullYear(), month, 1);
  return { key: seasonKey(now), ...theme, endsAt: end, remainingMs: Math.max(0, end - now) };
}

function seasonsRoot(db) {
  const root = polishStore(db);
  if (!root.seasons || typeof root.seasons !== "object") root.seasons = {};
  return root.seasons;
}

function seasonEntry(db, now) {
  const root = seasonsRoot(db);
  const key = seasonKey(now);
  if (!root[key] || typeof root[key] !== "object") root[key] = { users: {} };
  // أرشفة ضمنية: نحتفظ بآخر ٣ مواسم فقط في القاعدة
  const keys = Object.keys(root).sort();
  while (keys.length > 3) delete root[keys.shift()];
  return root[key];
}

function userEntry(db, jid, now) {
  const season = seasonEntry(db, now);
  if (!season.users[jid]) {
    season.users[jid] = { points: 0, claimedTiers: [], day: "", dayBySource: {}, checkinStreak: 0, lastCheckinDay: "" };
  }
  const u = season.users[jid];
  const today = dayKey(now);
  if (u.day !== today) { u.day = today; u.dayBySource = {}; }
  return u;
}

/** منح نقاط موسم من مصدر معروف مع سقف يومي. يعيد النقاط المضافة فعلاً. */
export function recordSeasonActivity(jid, source, { db, now = Date.now() } = {}) {
  if (!isJid(jid)) return { ok: false, code: "invalid_input", added: 0 };
  const cfg = SEASON_SOURCES[source];
  if (!cfg) return { ok: false, code: "invalid_input", added: 0 };
  const u = userEntry(db, jid, now);
  const usedToday = Number(u.dayBySource[source]) || 0;
  const added = Math.max(0, Math.min(cfg.points, cfg.dailyCap - usedToday));
  if (added > 0) {
    u.points += added;
    u.dayBySource[source] = usedToday + added;
    touch(db);
  }
  return { ok: true, added, points: u.points, capped: added < cfg.points };
}

/** تسجيل حضور يومي في الموسم (مرة يومياً) مع سلسلة أيام متتالية. */
export function seasonCheckin(jid, { db, now = Date.now() } = {}) {
  if (!isJid(jid)) return { ok: false, code: "invalid_input" };
  const u = userEntry(db, jid, now);
  const today = dayKey(now);
  if (u.lastCheckinDay === today) return { ok: false, code: "already_done", points: u.points, streak: u.checkinStreak };
  const yesterday = dayKey(now - 86400000);
  u.checkinStreak = u.lastCheckinDay === yesterday ? (u.checkinStreak || 0) + 1 : 1;
  u.lastCheckinDay = today;
  const bonus = u.checkinStreak % 7 === 0 ? 20 : 0; // مكافأة أسبوع كامل
  const res = recordSeasonActivity(jid, "checkin", { db, now });
  if (bonus) { u.points += bonus; touch(db); }
  return { ok: true, added: res.added + bonus, bonus, points: u.points, streak: u.checkinStreak };
}

export function getSeasonProgress(jid, { db, now = Date.now() } = {}) {
  const u = userEntry(db, jid, now);
  const next = SEASON_TIERS.find((t) => u.points < t.points) || null;
  const claimable = SEASON_TIERS.filter((t) => u.points >= t.points && !u.claimedTiers.includes(t.tier));
  return { points: u.points, streak: u.checkinStreak || 0, next, claimable, claimedTiers: [...u.claimedTiers] };
}

/** استلام مكافآت الدرجات الجاهزة مرة واحدة لكل درجة (عبر محفظة مُحقنة). */
export function claimSeasonTiers(jid, { wallet, db, now = Date.now() } = {}) {
  if (!isJid(jid)) return { ok: false, code: "invalid_input" };
  const u = userEntry(db, jid, now);
  const ready = SEASON_TIERS.filter((t) => u.points >= t.points && !u.claimedTiers.includes(t.tier));
  if (!ready.length) return { ok: false, code: "already_done", points: u.points };
  const total = ready.reduce((a, t) => a + t.cookies, 0);
  if (wallet?.earn) {
    const paid = wallet.earn(jid, total, { type: "season_tier", note: `جواز ${seasonKey(now)}`, at: now });
    if (!paid?.ok) return { ok: false, code: "generic" };
  }
  u.claimedTiers.push(...ready.map((t) => t.tier));
  touch(db);
  return { ok: true, tiers: ready, totalCookies: total, points: u.points };
}

export function seasonLeaderboard({ db, now = Date.now(), limit = 10 } = {}) {
  const season = seasonEntry(db, now);
  return Object.entries(season.users)
    .map(([jid, u]) => ({ jid, points: Number(u.points) || 0 }))
    .filter((e) => e.points > 0)
    .sort((a, b) => b.points - a.points)
    .slice(0, Math.max(1, Math.min(25, limit)));
}
