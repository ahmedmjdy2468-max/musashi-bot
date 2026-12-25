/**
 * 🔱 MUSASHI BOT · core/mangalib.js
 * مخزن مكتبة المانجا في UltraDB: المفضلة، المتابعات، تقدم القراءة، سجل التحميلات،
 * سياق نتائج البحث لكل محادثة، والوضع الليلي.
 * الملفات الكبيرة لا تُخزن هنا أبداً — المراجع فقط.
 */
import { IDENTITY } from "./theme.js";

const SEARCH_TTL_MS = 30 * 60 * 1000;
const SEARCH_LIMIT = 12;
const DOWNLOADS_LIMIT = 50;
const DOWNLOAD_FRESH_MS = 24 * 60 * 60 * 1000;
const LIBRARY_LIMIT = 200; // سقف المفضلة/المتابعة/التقدم — بلا نمو غير محدود في DB

function root() {
  if (!global.db) return null;
  if (!global.db.manga || typeof global.db.manga !== "object") global.db.manga = {};
  return global.db.manga;
}

function usersRoot() {
  const r = root();
  if (!r) return null;
  if (!r.users || typeof r.users !== "object") r.users = {};
  return r.users;
}

export function ensureMangaUser(jid) {
  const users = usersRoot();
  if (!users) return null;
  if (!users[jid] || typeof users[jid] !== "object") {
    users[jid] = { favorites: [], following: [], progress: {}, downloads: [], history: [] };
  }
  const u = users[jid];
  if (!Array.isArray(u.favorites)) u.favorites = [];
  if (!Array.isArray(u.following)) u.following = [];
  if (!u.progress || typeof u.progress !== "object") u.progress = {};
  if (!Array.isArray(u.downloads)) u.downloads = [];
  if (!Array.isArray(u.history)) u.history = [];
  return u;
}

export function getMangaUser(jid) {
  return usersRoot()?.[jid] || null;
}

// ---------------------------------------------------------------- المفضلة/المتابعة

export function toggleFavorite(jid, mangaId, meta = {}) {
  const u = ensureMangaUser(jid);
  if (!u) return { favorited: false, entry: null, error: "no_db" };
  const idx = u.favorites.findIndex((f) => f.id === mangaId);
  if (idx >= 0) {
    const [removed] = u.favorites.splice(idx, 1);
    global.db?.touch?.();
    return { favorited: false, entry: removed };
  }
  const entry = { id: mangaId, title: meta.title || mangaId, coverUrl: meta.coverUrl || "", at: Date.now() };
  u.favorites.unshift(entry);
  if (u.favorites.length > LIBRARY_LIMIT) u.favorites.length = LIBRARY_LIMIT;
  global.db?.touch?.();
  return { favorited: true, entry };
}

export function toggleFollow(jid, mangaId, meta = {}) {
  const u = ensureMangaUser(jid);
  if (!u) return { following: false, entry: null, error: "no_db" };
  const idx = u.following.findIndex((f) => f.id === mangaId);
  if (idx >= 0) {
    const [removed] = u.following.splice(idx, 1);
    global.db?.touch?.();
    return { following: false, entry: removed };
  }
  const entry = { id: mangaId, title: meta.title || mangaId, lastChapterSeen: meta.lastChapter || null, at: Date.now() };
  u.following.unshift(entry);
  if (u.following.length > LIBRARY_LIMIT) u.following.length = LIBRARY_LIMIT;
  global.db?.touch?.();
  return { following: true, entry };
}

export function listFavorites(jid) {
  return getMangaUser(jid)?.favorites || [];
}

export function isFavorited(jid, mangaId) {
  return listFavorites(jid).some((f) => f.id === mangaId);
}

export function isFollowing(jid, mangaId) {
  return listFollowing(jid).some((f) => f.id === mangaId);
}

export function listFollowing(jid) {
  return getMangaUser(jid)?.following || [];
}

export function updateFollowChapter(jid, mangaId, chapter) {
  const u = ensureMangaUser(jid);
  const entry = u?.following.find((f) => f.id === mangaId);
  if (!entry) return false;
  entry.lastChapterSeen = String(chapter);
  global.db?.touch?.();
  return true;
}

// ---------------------------------------------------------------- تقدم القراءة

export function saveProgress(jid, mangaId, { chapter, page = 0, totalPages = 0, title = "" }) {
  const u = ensureMangaUser(jid);
  if (!u) return null;
  const total = Math.max(0, Math.floor(Number(totalPages) || 0));
  const rawPage = Math.max(0, Math.floor(Number(page) || 0));
  const progress = { chapter: String(chapter), page: total ? Math.min(rawPage, total) : rawPage, totalPages: total, title, at: Date.now() };
  u.progress[mangaId] = progress;
  const progressIds = Object.keys(u.progress);
  if (progressIds.length > LIBRARY_LIMIT) {
    progressIds.sort((a, b) => (u.progress[a]?.at || 0) - (u.progress[b]?.at || 0));
    for (const id of progressIds.slice(0, progressIds.length - LIBRARY_LIMIT)) delete u.progress[id];
  }
  u.history = u.history.filter((h) => h.id !== mangaId);
  u.history.unshift({ id: mangaId, title, chapter: progress.chapter, at: progress.at });
  if (u.history.length > 20) u.history.length = 20;
  global.db?.touch?.();
  return progress;
}

export function getProgress(jid, mangaId) {
  return getMangaUser(jid)?.progress?.[mangaId] || null;
}

export function getLastRead(jid) {
  const u = getMangaUser(jid);
  if (!u?.history?.length) return null;
  return u.history[0];
}

// ---------------------------------------------------------------- التحميلات

export function wasDownloadedRecently(jid, chapterId, { freshMs = DOWNLOAD_FRESH_MS } = {}) {
  const u = getMangaUser(jid);
  const hit = u?.downloads?.find((d) => d.chapterId === chapterId);
  return hit && Date.now() - hit.at < freshMs ? hit : null;
}

export function recordDownload(jid, { mangaId, mangaTitle, chapter, chapterId, format, size }) {
  const u = ensureMangaUser(jid);
  if (!u) return null;
  const rec = {
    mangaId, mangaTitle: mangaTitle || "", chapter: String(chapter), chapterId,
    format, size: Number(size) || 0, at: Date.now(),
  };
  u.downloads = u.downloads.filter((d) => d.chapterId !== chapterId);
  u.downloads.unshift(rec);
  if (u.downloads.length > DOWNLOADS_LIMIT) u.downloads.length = DOWNLOADS_LIMIT;
  global.db?.touch?.();
  return rec;
}

export function listDownloads(jid, { limit = 10 } = {}) {
  return (getMangaUser(jid)?.downloads || []).slice(0, limit);
}

// ---------------------------------------------------------------- الوضع الليلي

export function getNightMode(jid) {
  const r = root();
  return Boolean(r?.night?.[jid]);
}

export function toggleNightMode(jid) {
  const r = root();
  if (!r) return { enabled: false, error: "no_db" };
  if (!r.night || typeof r.night !== "object") r.night = {};
  r.night[jid] = !r.night[jid];
  global.db?.touch?.();
  return { enabled: r.night[jid] };
}

// ---------------------------------------------------------------- سياق البحث لكل محادثة

const searchContexts = new Map();

export function setSearchResults(chatId, results) {
  searchContexts.set(chatId, { at: Date.now(), results });
  if (searchContexts.size > 100) {
    const oldest = searchContexts.keys().next().value;
    searchContexts.delete(oldest);
  }
}

export function getSearchResults(chatId) {
  const ctx = searchContexts.get(chatId);
  if (!ctx || Date.now() - ctx.at > SEARCH_TTL_MS) {
    searchContexts.delete(chatId);
    return [];
  }
  return ctx.results;
}

const SOURCE_QUALIFIED_RE = /^(mdx|mu|onma|madara[_a-z0-9]*):[^\s]+$/;

/**
 * يحوّل مرجعاً (رقم نتيجة سابقة، أو UUID، أو مرجع مؤهّل بالمصدر مثل mdx:uuid) إلى mangaId.
 */
export function resolveMangaRef(ref, chatId) {
  const raw = String(ref || "").trim();
  if (!raw) return null;
  if (SOURCE_QUALIFIED_RE.test(raw)) return raw;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw)) return raw;
  const n = Number(raw);
  if (Number.isInteger(n) && n >= 1) {
    const results = getSearchResults(chatId);
    const hit = results[n - 1];
    return hit?.ref || hit?.id || null;
  }
  return null;
}

export function mangaFooter() {
  return IDENTITY.signature;
}
