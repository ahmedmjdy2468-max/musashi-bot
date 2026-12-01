/**
 * 📚 MUSASHI BOT · core/mangaProfile.js
 * ملف القارئ الشخصي الدائم في UltraDB (نمط مواقع المانجا المشهورة):
 * - ساعات القراءة الفعلية (نبضات من صفحة القارئ بسقف لكل نبضة).
 * - الفصول المقروءة (بدون تكرار الفصل نفسه).
 * - سلسلة أيام القراءة المتتابعة + دقائق اليوم.
 * - يُجمَّع مع مكتبة UltraDB القائمة: المفضلة، المتابعات، الأعمال المبدوءة، الرفوف.
 */

import { listFavorites, listFollowing, getMangaUser } from "./mangalib.js";
import { listShelves } from "./mangaShelves.js";

export const READING_MAX_CHUNK_SECONDS = 300;
export const READ_CHAPTER_KEYS_MAX = 5000;
export const DAY_HISTORY_MAX = 90;

const MANGA_RANKS = Object.freeze([
  { minHours: 250, title: "👑 أسطورة القراءة" },
  { minHours: 100, title: "💎 جامع الفصول" },
  { minHours: 50, title: "🏆 قارئ محترف" },
  { minHours: 20, title: "🥇 خبير مانجا" },
  { minHours: 5, title: "🥈 قارئ متحمس" },
  { minHours: 1, title: "🥉 قارئ" },
  { minHours: 0, title: "🌱 قارئ ناشئ" },
]);

export function mangaRankTitle(secondsRead) {
  const hours = Math.max(0, Number(secondsRead) || 0) / 3600;
  for (const rank of MANGA_RANKS) {
    if (hours >= rank.minHours) return rank.title;
  }
  return MANGA_RANKS[MANGA_RANKS.length - 1].title;
}

function dayKey(now = Date.now()) {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function profilesRoot() {
  if (!global.db) return null;
  if (!global.db.mangaProfiles || typeof global.db.mangaProfiles !== "object") global.db.mangaProfiles = {};
  return global.db.mangaProfiles;
}

function ensureProfile(jid, now = Date.now()) {
  const root = profilesRoot();
  if (!root) return null;
  if (!root[jid] || typeof root[jid] !== "object") {
    root[jid] = {
      secondsRead: 0,
      chaptersRead: 0,
      sessions: 0,
      worksStarted: 0,
      chapterKeys: {},
      chapterKeyOrder: [],
      daySeconds: {},
      dayChapters: {},
      lastReadAt: 0,
      lastActiveDay: "",
      dayStreak: 0,
      createdAt: now,
      updatedAt: now,
    };
  }
  const p = root[jid];
  for (const key of ["secondsRead", "chaptersRead", "sessions", "worksStarted", "lastReadAt", "dayStreak"]) {
    if (!Number.isFinite(p[key])) p[key] = 0;
  }
  if (!p.chapterKeys || typeof p.chapterKeys !== "object") p.chapterKeys = {};
  if (!Array.isArray(p.chapterKeyOrder)) p.chapterKeyOrder = [];
  if (!p.daySeconds || typeof p.daySeconds !== "object") p.daySeconds = {};
  if (!p.dayChapters || typeof p.dayChapters !== "object") p.dayChapters = {};
  return p;
}

function touchDay(p, now) {
  const today = dayKey(now);
  if (p.lastActiveDay !== today) {
    const yesterday = dayKey(now - 24 * 60 * 60 * 1000);
    p.dayStreak = p.lastActiveDay === yesterday ? p.dayStreak + 1 : 1;
    p.lastActiveDay = today;
    p.sessions++;
  }
}

function pruneDays(p) {
  const keys = Object.keys(p.daySeconds).sort();
  while (keys.length > DAY_HISTORY_MAX) {
    const drop = keys.shift();
    delete p.daySeconds[drop];
    delete p.dayChapters[drop];
  }
}

/** تسجيل وقت قراءة فعلي (ثوانٍ) — سقف لكل نبضة لمنع التلاعب. */
export function recordReadingTime(jid, seconds, { now = Date.now() } = {}) {
  const p = ensureProfile(jid, now);
  if (!p) return { ok: false, error: "no_db" };
  let s = Math.floor(Number(seconds) || 0);
  if (s <= 0) return { ok: true, secondsRead: p.secondsRead, added: 0 };
  s = Math.min(s, READING_MAX_CHUNK_SECONDS);
  const today = dayKey(now);
  p.secondsRead += s;
  p.daySeconds[today] = (p.daySeconds[today] || 0) + s;
  touchDay(p, now);
  p.lastReadAt = now;
  pruneDays(p);
  p.updatedAt = now;
  global.db?.touch?.();
  return { ok: true, added: s, secondsRead: p.secondsRead, todaySeconds: p.daySeconds[today] || 0 };
}

/** تسجيل فصل مقروء — الفصل نفسه لا يُحسب مرتين. */
export function recordChapterRead(jid, mangaId, chapter, { now = Date.now() } = {}) {
  const p = ensureProfile(jid, now);
  if (!p) return { ok: false, error: "no_db" };
  const key = `${String(mangaId || "").slice(0, 120)}#${String(chapter || "").slice(0, 30)}`;
  if (!mangaId || p.chapterKeys[key]) return { ok: true, counted: false, chaptersRead: p.chaptersRead };
  p.chapterKeys[key] = 1;
  p.chapterKeyOrder.push(key);
  while (p.chapterKeyOrder.length > READ_CHAPTER_KEYS_MAX) {
    const oldest = p.chapterKeyOrder.shift();
    delete p.chapterKeys[oldest];
  }
  p.chaptersRead++;
  const today = dayKey(now);
  p.dayChapters[today] = (p.dayChapters[today] || 0) + 1;
  touchDay(p, now);
  p.lastReadAt = now;
  p.updatedAt = now;
  global.db?.touch?.();
  return { ok: true, counted: true, chaptersRead: p.chaptersRead };
}

function countWorksStarted(jid) {
  const u = getMangaUser(jid);
  return u?.progress && typeof u.progress === "object" ? Object.keys(u.progress).length : 0;
}

function dayStreakFromDays(p, now) {
  if (p.dayStreak && p.lastActiveDay) {
    const today = dayKey(now);
    const yesterday = dayKey(now - 24 * 60 * 60 * 1000);
    if (p.lastActiveDay === today || p.lastActiveDay === yesterday) return p.dayStreak;
    return 0;
  }
  return 0;
}

/** عرض الملف الشخصي الكامل للقارئ. */
export function getMangaProfile(jid, { now = Date.now() } = {}) {
  const p = ensureProfile(jid, now);
  if (!p) return null;
  const today = dayKey(now);
  const days = Object.keys(p.daySeconds).sort().slice(-14).map((day) => ({
    day,
    seconds: p.daySeconds[day] || 0,
    chapters: p.dayChapters[day] || 0,
  }));
  const history = getMangaUser(jid)?.history || [];
  return {
    hoursRead: Math.round((p.secondsRead / 3600) * 10) / 10,
    minutesToday: Math.round((p.daySeconds[today] || 0) / 60) * 1,
    chaptersRead: p.chaptersRead,
    worksStarted: countWorksStarted(jid) || p.worksStarted,
    favorites: listFavorites(jid).length,
    following: listFollowing(jid).length,
    shelves: listShelves(jid).length,
    dayStreak: dayStreakFromDays(p, now),
    rank: mangaRankTitle(p.secondsRead),
    lastReadAt: p.lastReadAt || null,
    days,
    recent: history.slice(0, 10).map((h) => ({ id: h.id, title: h.title, chapter: h.chapter, at: h.at })),
  };
}

export function resetMangaProfilesForTests() {
  const root = profilesRoot();
  if (root) for (const key of Object.keys(root)) delete root[key];
}
