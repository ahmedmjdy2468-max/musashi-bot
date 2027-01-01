// Musashi Anime — original code, Musashi identity.
// Data: AniList official public GraphQL API (primary), Jikan public API (fallback).
// Local news/articles/comments/users/admin collections live in data/ (JSON files).
// Optional Anastasia adapter: disabled unless ANASTASIA_API_BASE is set with an
// official/authorized endpoint + key. No hidden endpoints, no scraping, no fake news.
// Arabic synopses: server-side translation with a persistent cache in
// data/translations.json, reusing the bot's existing AI keys from the main
// .env (inherited via the supervisor). Provider/model are never shown to users.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createForum } from './forum.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUB = path.join(ROOT, 'public');
const DATA_DIR = (process.env.ANIME_DATA_DIR || process.env.DATA_DIR)
  ? path.resolve(process.env.ANIME_DATA_DIR || process.env.DATA_DIR) : path.join(ROOT, 'data');
const NEWS_FILE = path.join(DATA_DIR, 'news.json');
const STORE_FILE = path.join(DATA_DIR, 'store.json');
const MEDIA_DIR = path.join(DATA_DIR, 'media');
/* داخل البوت: المشرف يضبط ANIME_SITE_PORT (أو PORT) لمنفذ داخلي، والوصول
   العام عبر بادئة /anime على منفذ البوت. ANIME_ADMIN_TOKEN وSMTP_* تأتي من
   .env الرئيسي للبوت (العملية ترث بيئته) — لا .env منفصل هنا. */
const PORT = Number(process.env.ANIME_SITE_PORT || process.env.PORT || 8899);
const HOST = process.env.HOST || '127.0.0.1';
/* بادئة النشر العامة. الواجهة تطلب دائمًا /anime/... والخادم يجرّد البادئة
   إن وصلته، فيعمل سواء جرّدها بروكسي البوت أم مرّر المسار كما هو، ويعمل
   أيضًا مستقلًا على الجذر (طلبات /anime/... تُجرَّد هنا). */
const BASE_PATH = '/anime';
const ADMIN_TOKEN = process.env.ANIME_ADMIN_TOKEN || process.env.ADMIN_TOKEN || '';
const ANILIST_URL = process.env.ANILIST_API_URL || 'https://graphql.anilist.co';
const JIKAN_URL = process.env.JIKAN_API_URL || 'https://api.jikan.moe/v4';
const KITSU_URL = process.env.KITSU_API_URL || 'https://kitsu.io/api/edge';
const ANASTASIA_BASE = (process.env.ANASTASIA_API_BASE || '').replace(/\/$/, '');
const ANASTASIA_KEY = process.env.ANASTASIA_API_KEY || '';
const TRANSLATIONS_FILE = path.join(DATA_DIR, 'translations.json');

const cache = new Map(); // key -> {at, data}
const CACHE_TTL = 5 * 60 * 1000;
const hits = new Map(); // ip -> [timestamps] (global)
const commentHits = new Map(); // ip -> [timestamps] (comment posts)
const translateHits = new Map(); // ip/user -> [timestamps] (manual translate button)
const syncHits = new Map(); // user -> [timestamps] (library sync)

function rateLimited(map, ip, limit) {
  const now = Date.now();
  if (map.size > 5000) for (const [k, v] of map) if (!v.length || now - v[v.length - 1] > 60_000) map.delete(k);
  const arr = (map.get(ip) || []).filter(t => now - t < 60_000);
  arr.push(now); map.set(ip, arr);
  return arr.length > limit;
}
const cacheRefreshing = new Set();
async function cached(key, fn, ttl = CACHE_TTL) {
  const c = cache.get(key);
  if (c && Date.now() - c.at < ttl) return c.data;
  if (c) {
    /* Stale-while-revalidate: catalog data a few minutes old beats making
       every visitor wait seconds on AniList (and on OPUS CPU contention)
       when the 5-minute TTL expires. Refresh once in the background. */
    if (!cacheRefreshing.has(key)) {
      cacheRefreshing.add(key);
      fn().then(data => cache.set(key, { at: Date.now(), data }))
        .catch(() => { c.at = Date.now() - ttl + 60_000; }) // retry in ~1m, keep stale
        .finally(() => cacheRefreshing.delete(key));
    }
    return c.data;
  }
  const data = await fn();
  cache.set(key, { at: Date.now(), data });
  return data;
}
async function fetchJson(url, opts = {}, timeout = 12000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal, headers: { 'User-Agent': 'MusashiAnime/2.0', ...(opts.headers || {}) } });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch {}
    if (!r.ok) {
      const e = new Error(`HTTP ${r.status} from ${new URL(url).host}`);
      e.status = r.status; e.body = text.slice(0, 1000); // internal only, never sent to UI
      throw e;
    }
    return json;
  } finally { clearTimeout(t); }
}

/* ---------------- input hygiene ---------------- */
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, n);
/* AniList descriptions carry markdown links [Name](https://anilist.co/…)
   and spoiler markup ~! … !~. Feeding that raw to a translator garbles it
   into "(https://anilist)" fragments and repeated-letter/slash gibberish.
   Strip markup BEFORE translation and display; keep the link text. */
const cleanDescription = (s, n = 6000) => clean(String(s ?? '')
  .replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/\[([^\]]+)\]\((?:https?:\/\/|www\.)[^)\s]+\)/gi, '$1')
  .replace(/~!|!~/g, ' ')
  .replace(/https?:\/\/\S+/gi, ' ')
  .replace(/[*_`#>]+/g, ' ')
  .replace(/([^\s])\1{5,}/g, '$1$1')
  .replace(/([.!؟?،,؛:])\1{2,}/g, '$1')
  .replace(/\s+([.!؟?،,؛:])/g, '$1')
  .replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n'), n);
/* Same hygiene for translated output / old cache entries. */
const cleanTranslated = s => cleanDescription(s, 6000)
  .replace(/\(\s*\)/g, ' ').replace(/\[\s*\]/g, ' ')
  .replace(/(?:[^\s]\s*){0,2}(?:\b\w{1,2}\b[.\s]*){6,}/g, ' ')
  .replace(/[ \t]+/g, ' ').trim();
const isBadTranslation = ar => !ar || /anilist|https?:\/\/|\/{4,}|([^\s])\1{6,}|(?:\S{1,2}[.]\s*){6,}/i.test(String(ar));
const cleanUrl = (s, n = 600) => {
  const v = clean(s, n);
  if (!v || /[\s"'<>\\]/.test(v)) return '';
  if (/^https:\/\/[^\s/$.?#].[^\s]*$/i.test(v)) return v;
  if (v.startsWith('/') && !v.startsWith('//')) return v; // same-origin path (incl. /media/)
  return '';
};
const clampInt = (v, min, max) => Math.max(min, Math.min(max, Math.floor(Number(v) || 0)));
const isPlainObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
/* Strict upstream ids: only al-<num>/jk-<num> (anime) and char-<num>/
   jk-char-<num> (characters) ever reach an upstream URL, so a crafted id
   like jk-../../… cannot traverse into another upstream path. */
const ANIME_ID_RE = /^(?:al|jk)-[1-9]\d{0,9}$/;
const CHARACTER_ID_RE = /^(?:char|jk-char)-[1-9]\d{0,9}$/;
const STAFF_ID_RE = /^(?:staff|jk-staff)-[1-9]\d{0,9}$/;
const parseAnimeId = id => {
  const m = /^(al|jk)-([1-9]\d{0,9})$/.exec(String(id ?? ''));
  return m ? { src: m[1], num: m[2] } : null;
};
const safeDecode = s => { try { return decodeURIComponent(s); } catch { return String(s ?? ''); } };
const xmlEscape = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const cleanTags = v => [...new Set((Array.isArray(v) ? v : String(v || '').split(/[,,\s]+/))
  .map(t => clean(t, 40).replace(/^#+/, '')).filter(Boolean))].slice(0, 12);

/* ---------------- local store (data/store.json) ---------------- */
const EMPTY_STORE = () => ({
  visits: 0, pathVisits: {}, visitsByDay: {}, comments: [], users: [],
  notifications: [], customLists: [],
  featured: [], announcements: [], ads: [], media: [], categories: [], manualEpisodes: []
});
const STORE_ARRAY_KEYS = ['comments', 'users', 'notifications', 'customLists',
  'featured', 'announcements', 'ads', 'media', 'categories', 'manualEpisodes'];
function sanitizePrivacy(v, existing = {}) {
  const src = isPlainObject(v) ? v : {};
  const pick = k => src[k] !== undefined ? !!src[k] : (existing[k] !== undefined ? !!existing[k] : true);
  return { publicProfile: pick('publicProfile'), showLists: pick('showLists'), showStats: pick('showStats') };
}
function normalizeComment(c) {
  if (!isPlainObject(c)) return null;
  const { likeCount, likedByMe, reportCount, ...base } = c; // computed, never stored
  return {
    ...base,
    id: String(c.id || crypto.randomUUID()),
    parentId: clean(c.parentId, 80),
    likes: Array.isArray(c.likes) ? [...new Set(c.likes.map(x => clean(x, 80)).filter(Boolean))].slice(0, 10000) : [],
    likeNotified: Array.isArray(c.likeNotified) ? [...new Set(c.likeNotified.map(x => clean(x, 80)).filter(Boolean))] : [],
    reports: Array.isArray(c.reports) ? c.reports.filter(isPlainObject).map(r => ({
      userId: clean(r.userId, 80), reason: clean(r.reason, 300), createdAt: Number(r.createdAt) || Date.now()
    })).slice(0, 1000) : [],
    hidden: !!c.hidden
  };
}
function normalizeNotification(n) {
  if (!isPlainObject(n) || !n.userId) return null;
  const out = {
    id: String(n.id || crypto.randomUUID()), userId: clean(n.userId, 80),
    type: clean(n.type, 40) || 'info', title: clean(n.title, 300), body: clean(n.body, 600),
    href: clean(n.href, 300), read: !!n.read, createdAt: Number(n.createdAt) || Date.now()
  };
  if (n.dedupeKey) out.dedupeKey = clean(n.dedupeKey, 200);
  return out;
}
function sanitizeListItem(it) {
  if (!isPlainObject(it)) return null;
  const id = clean(it.id, 80);
  if (!ANIME_ID_RE.test(id) && !/^[1-9]\d{0,9}$/.test(id)) return null;
  return { id, title: clean(it.title, 300), cover: cleanUrl(it.cover), addedAt: Number(it.addedAt) || Date.now() };
}
function normalizeCustomList(l) {
  if (!isPlainObject(l) || !l.userId) return null;
  const seen = new Set(); const items = [];
  for (const raw of (Array.isArray(l.items) ? l.items : []).slice(0, 500)) {
    const it = sanitizeListItem(raw);
    if (it && !seen.has(it.id)) { seen.add(it.id); items.push(it); }
  }
  return {
    id: String(l.id || crypto.randomUUID()), userId: clean(l.userId, 80),
    name: clean(l.name, 80), desc: clean(l.desc, 300),
    privacy: l.privacy === 'private' ? 'private' : 'public', items,
    createdAt: Number(l.createdAt) || Date.now(),
    updatedAt: Number(l.updatedAt) || Number(l.createdAt) || Date.now()
  };
}
/* Safe migration: only adds defaults / coerces shapes, never drops known data. */
function ensureStoreShape() {
  for (const k of STORE_ARRAY_KEYS) if (!Array.isArray(store[k])) store[k] = [];
  if (!isPlainObject(store.pathVisits)) store.pathVisits = {};
  if (!isPlainObject(store.visitsByDay)) store.visitsByDay = {};
  store.visits = Math.max(0, Number(store.visits) || 0);
  store.comments = store.comments.map(normalizeComment).filter(Boolean);
  store.notifications = store.notifications.map(normalizeNotification).filter(Boolean);
  store.customLists = store.customLists.map(normalizeCustomList).filter(Boolean);
  for (const u of store.users) {
    if (!isPlainObject(u)) continue;
    u.privacy = sanitizePrivacy(u.privacy);
    u.following = Array.isArray(u.following) ? [...new Set(u.following.map(x => clean(x, 80)).filter(Boolean))].slice(0, 5000) : [];
    u.library = sanitizeLibrary(u.library);
    u.savedNews = sanitizeSaved(u.savedNews);
    if (!Array.isArray(u.sessions)) u.sessions = [];
    if (u.emailVerified === undefined) u.emailVerified = true; // grandfather pre-verification accounts
  }
  store.users = store.users.filter(isPlainObject);
  return store;
}
let store = EMPTY_STORE();
function loadStore() {
  try {
    const j = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
    store = { ...EMPTY_STORE(), ...(isPlainObject(j) ? j : {}) };
  } catch { store = EMPTY_STORE(); }
  return ensureStoreShape();
}
function saveStore() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = STORE_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2));
  fs.renameSync(tmp, STORE_FILE);
}
loadStore();
/* Forum (anime-site/forum.js): same accounts/roles/notifications, own
   data/forum.json in the preserved data dir. Deps are hoisted function
   declarations below, resolved when a forum request actually arrives. */
const forum = createForum({ dataDir: DATA_DIR, users: () => store.users,
  notify: (...a) => notify(...a), saveStore, authUser: req => authUser(req),
  isAdmin: req => isAdmin(req), readBody, sendJson, clean, safeDecode });

/* ---------------- local news/articles (data/news.json, preserved) ---------------- */
const NEWS_CATEGORIES = ['breaking', 'official', 'season', 'delay', 'movie', 'studio', 'manga', 'general'];
const ARTICLE_CATEGORIES = ['analysis', 'review', 'report'];
const CATEGORY_LABELS = {
  breaking: 'عاجل', official: 'رسمي', season: 'موسم جديد', delay: 'تأجيل', movie: 'فيلم',
  studio: 'استوديو', manga: 'مانغا', general: 'عام',
  analysis: 'تحليل', review: 'مراجعة', report: 'تقرير'
};
function parsePublishAt(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = typeof v === 'number' ? v : Date.parse(String(v));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
}
function normalizeNews(n) {
  const category = clean(n.category, 40) || 'general';
  const createdAt = Number(n.createdAt) || Date.now();
  return {
    id: String(n.id || crypto.randomUUID()),
    title: clean(n.title, 300), summary: clean(n.summary, 600), body: clean(n.body, 20000),
    image: cleanUrl(n.image), category,
    type: n.type === 'article' ? 'article' : 'news',
    author: clean(n.author, 80), authorId: clean(n.authorId, 80), authorAvatar: cleanUrl(n.authorAvatar), tags: cleanTags(n.tags),
    animeId: clean(n.animeId, 60), animeTitle: clean(n.animeTitle, 200), animeCover: cleanUrl(n.animeCover),
    sourceUrl: /^https:\/\//i.test(cleanUrl(n.sourceUrl)) ? cleanUrl(n.sourceUrl) : '',
    breaking: !!n.breaking, featured: !!n.featured,
    status: n.status === 'draft' ? 'draft' : 'published',
    publishAt: parsePublishAt(n.publishAt),
    // Legacy items (no status/publishAt ever stored) count as already announced,
    // so the scheduled-publish sweep never spams users about old news.
    notifiedAt: Number(n.notifiedAt) || (n.status === undefined && n.publishAt === undefined ? createdAt : null),
    views: Math.max(0, Number(n.views) || 0),
    tag: clean(n.tag, 40) || CATEGORY_LABELS[category] || category, // legacy field
    createdAt,
    updatedAt: Number(n.updatedAt) || createdAt
  };
}
const isPublished = (n, now = Date.now()) => n.status !== 'draft' && (!n.publishAt || n.publishAt <= now);
const publishedNews = list => list.filter(n => isPublished(n));
function readNews() {
  try { const j = JSON.parse(fs.readFileSync(NEWS_FILE, 'utf8')); return Array.isArray(j) ? j.map(normalizeNews) : []; }
  catch { return []; }
}
function writeNews(list) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = NEWS_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2));
  fs.renameSync(tmp, NEWS_FILE);
}
function validCategory(cat, type) {
  const custom = store.categories.map(c => c.slug || c.name);
  if (custom.includes(cat)) return true;
  return type === 'article'
    ? ARTICLE_CATEGORIES.includes(cat) || NEWS_CATEGORIES.includes(cat)
    : NEWS_CATEGORIES.includes(cat) || ARTICLE_CATEGORIES.includes(cat);
}
function newsFromBody(b, existing = {}) {
  const type = b.type === 'article' ? 'article' : (b.type === 'news' ? 'news' : (existing.type || 'news'));
  let category = clean(b.category, 40) || existing.category || (type === 'article' ? 'analysis' : 'general');
  if (!validCategory(category, type)) category = type === 'article' ? 'analysis' : 'general';
  return normalizeNews({
    ...existing,
    title: b.title !== undefined ? b.title : existing.title,
    summary: b.summary !== undefined ? b.summary : existing.summary,
    body: b.body !== undefined ? b.body : existing.body,
    image: b.image !== undefined ? b.image : existing.image,
    category, type,
    author: b.author !== undefined ? b.author : existing.author,
    authorId: b.authorId !== undefined ? b.authorId : existing.authorId,
    authorAvatar: b.authorAvatar !== undefined ? b.authorAvatar : existing.authorAvatar,
    tags: b.tags !== undefined ? b.tags : existing.tags,
    animeId: b.animeId !== undefined ? b.animeId : existing.animeId,
    animeTitle: b.animeTitle !== undefined ? b.animeTitle : existing.animeTitle,
    animeCover: b.animeCover !== undefined ? b.animeCover : existing.animeCover,
    sourceUrl: b.sourceUrl !== undefined ? b.sourceUrl : existing.sourceUrl,
    breaking: b.breaking !== undefined ? !!b.breaking : !!existing.breaking,
    featured: b.featured !== undefined ? !!b.featured : !!existing.featured,
    status: b.status !== undefined ? (b.status === 'draft' ? 'draft' : 'published') : (existing.status || 'published'),
    publishAt: b.publishAt !== undefined ? parsePublishAt(b.publishAt) : (existing.publishAt ?? null),
    notifiedAt: existing.notifiedAt ?? null,
    tag: b.tag !== undefined ? b.tag : (CATEGORY_LABELS[category] || category),
    updatedAt: Date.now()
  });
}
const authorRoleOf = n => {
  const u = n.authorId ? (store.users || []).find(x => x.id === n.authorId) : null;
  if (u) return (!u.banned && (u.role === 'editor' || u.role === 'admin')) ? u.role : 'member';
  return (!n.authorId && /musashi/i.test(n.author || '')) ? 'admin' : 'member';
};
const publicNews = n => ({ ...n, authorRole: authorRoleOf(n) }); // body included; list UIs may ignore it
const lightNews = n => { const { body, ...rest } = publicNews(n); return rest; };


/* ---------------- Arabic translation (persistent cache + manual overrides) ----------------
   Keys come from the bot's main .env, inherited by this process through the
   supervisor (lib/animeSiteSupervisor.js spreads process.env): the same names
   the Musashi assistant reads in lib/ai.js. TRANSLATE_* vars override/customise.
   The provider and model are internal details and never reach the UI. */
const envVal = (...names) => {
  for (const n of names) {
    let v = String(process.env[n] ?? '').trim();
    if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) v = v.slice(1, -1).trim();
    if (v) return v;
  }
  return '';
};
function translateConfig() {
  return {
    customUrl: envVal('TRANSLATE_API_URL'),
    customKey: envVal('TRANSLATE_API_KEY'),
    base: envVal('TRANSLATE_BASE_URL', 'AI_BASE_URL').replace(/\/$/, ''),
    model: envVal('TRANSLATE_MODEL', 'AI_MODEL'),
    gemini: envVal('GEMINI_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY', 'GOOGLE_API_KEY'),
    groq: envVal('GROQ_API_KEY'),
    openrouter: envVal('OPENROUTER_API_KEY'),
    openai: envVal('OPENAI_API_KEY'),
    generic: envVal('AI_API_KEY', 'AI_KEY')
  };
}
const freeTranslateEnabled = () => envVal('TRANSLATE_FREE_FALLBACK') !== '0';
const aiTranslateConfigured = () => {
  const c = translateConfig();
  return !!(c.customUrl || c.customKey || c.gemini || c.groq || c.openrouter || c.openai || c.generic
    || envVal('LIBRETRANSLATE_URL') || envVal('DEEPL_API_KEY')
    || envVal('MICROSOFT_TRANSLATOR_KEY', 'AZURE_TRANSLATOR_KEY'));
};
const translationConfigured = () => aiTranslateConfigured() || freeTranslateEnabled();
let translations = { entries: {}, overrides: {}, meta: {} };
function loadTranslations() {
  try {
    const j = JSON.parse(fs.readFileSync(TRANSLATIONS_FILE, 'utf8'));
    translations = {
      entries: isPlainObject(j?.entries) ? j.entries : {},
      overrides: isPlainObject(j?.overrides) ? j.overrides : {},
      meta: isPlainObject(j?.meta) ? j.meta : {}
    };
  } catch { translations = { entries: {}, overrides: {}, meta: {} }; }
  // Drop garbled cached translations (raw anilist links / repeated gibberish
  // from uncleaned markdown) so they retranslate from cleaned source text.
  let pruned = 0;
  for (const [k, v] of Object.entries(translations.entries)) {
    if (isBadTranslation(v?.ar)) { delete translations.entries[k]; pruned++; }
    else if (v?.ar) v.ar = cleanTranslated(v.ar);
  }
  if (pruned) { try { saveTranslations(); } catch {} }
  return translations;
}
function saveTranslations() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = TRANSLATIONS_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(translations, null, 2));
  fs.renameSync(tmp, TRANSLATIONS_FILE);
}
loadTranslations();
const isArabicText = text => {
  const letters = String(text || '').match(/[A-Za-z\u0600-\u06FF]/g) || [];
  if (!letters.length) return false;
  const ar = letters.filter(ch => ch >= '\u0600' && ch <= '\u06FF').length;
  return ar / letters.length > 0.5;
};
const TRANSLATE_PROMPT = 'ترجم النص التالي إلى عربية فصحى مبسطة وواضحة، مع الحفاظ على أسماء الشخصيات والأعمال كما هي أو بنطقها الشائع. أعد الترجمة فقط دون أي شرح أو مقدمة أو علامات اقتباس.';
async function translateViaOpenAiCompatible(base, key, model, text) {
  const j = await fetchJson(`${base}/chat/completions`, {
    method: 'POST',
    redirect: 'error', // لا يُعاد إرسال مفتاح/جسم لوجهة redirect
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model, temperature: 0.2,
      messages: [{ role: 'system', content: TRANSLATE_PROMPT }, { role: 'user', content: text }]
    })
  }, 30000);
  const out = j?.choices?.[0]?.message?.content;
  if (!out || !String(out).trim()) throw new Error('empty translation');
  return String(out).trim();
}
async function translateViaGemini(key, text) {
  const wanted = [envVal('GEMINI_MODEL').replace(/^models\//i, ''), 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash']
    .filter((m, i, a) => m && !/^gemini-(1\.|2\.0-(?!flash$)|3\.)/i.test(m) && a.indexOf(m) === i);
  let last;
  for (const model of wanted) {
    try {
      const j = await fetchJson(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          redirect: 'error', // لا يُعاد إرسال مفتاح/جسم لوجهة redirect
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: TRANSLATE_PROMPT }] },
            contents: [{ role: 'user', parts: [{ text }] }]
          })
        }, 30000);
      const out = (j?.candidates?.[0]?.content?.parts || []).map(x => x.text || '').join('').trim();
      if (out) return out;
      last = new Error('empty translation');
    } catch (e) { last = e; }
  }
  throw last || new Error('empty translation');
}
/* No-key fallback (MyMemory public API): documented free allowance is about
   5,000 chars/day anonymous (50,000 with a contact email in `de`), max 500
   UTF-8 bytes per lookup. We chunk on sentence boundaries, serialise calls
   with a small gap, cap our own daily spend below the allowance, cache every
   success permanently, and reject quota-warning payloads (returned as HTTP
   200 text). Attribution: translation memory data via MyMemory
   (mymemory.translated.net); never named in the public UI. */
const MYMEMORY_URL = () => (envVal('MYMEMORY_API_URL') || 'https://api.mymemory.translated.net/get').replace(/\/$/, '');
/* Quota state is persisted in translations.json meta: a restart must not
   forget that today's free allowance is gone and start hammering again
   (live 2026-12-18: cached=0, every synopsis pending forever, lastError
   "free translation daily budget reached" — the provider's HTTP 429 body
   was discarded by fetchJson, so quota was never recognised, failed chunks
   still burned the local daily budget, and the warm queue churned through
   ~100 texts per home load re-failing each one). */
let mmQueue = Promise.resolve(), mmLastAt = 0;
let mmDay = String(translations.meta?.mmDay || '');
let mmChars = Math.max(0, Number(translations.meta?.mmChars) || 0);
let mmQuotaUntil = Math.max(0, Number(translations.meta?.quotaUntil) || 0);
let mmEmailBad = false; // provider rejected the contact email: retry anonymous
function saveTranslateMeta() {
  translations.meta = { mmDay, mmChars, quotaUntil: mmQuotaUntil };
  try { saveTranslations(); } catch {}
}
const nextUtcMidnight = (now = Date.now()) => {
  const d = new Date(now); d.setUTCHours(24, 0, 0, 0); return d.getTime();
};
function quotaError(message, retryAt) {
  const e = new Error(message);
  e.quota = true; e.retryAt = retryAt || nextUtcMidnight();
  return e;
}
function mmRetryAt(payloadText) {
  const tuned = Number(envVal('TRANSLATE_QUOTA_COOLDOWN_MS'));
  if (tuned > 0) return Date.now() + tuned; // owner/test override
  const m = /NEXT AVAILABLE IN\s+(\d+)\s+HOURS?\s+(\d+)\s+MINUTES?/i.exec(String(payloadText || ''));
  if (m) {
    const wait = Math.min(24 * 3600_000, Math.max(60_000, (Number(m[1]) * 60 + Number(m[2])) * 60_000));
    return Date.now() + wait;
  }
  return nextUtcMidnight();
}
function mmChunks(text) {
  const parts = String(text).match(/[^.!?؟\n]+[.!?؟]?\s*/g) || [String(text)];
  const chunks = []; let cur = '';
  const bytes = t => Buffer.byteLength(t, 'utf8');
  for (let part of parts) {
    while (bytes(part) > 450) { // hard-split an over-long sentence on a word edge
      let cut = part.slice(0, 450);
      const sp = cut.lastIndexOf(' '); if (sp > 200) cut = cut.slice(0, sp);
      if (cur) { chunks.push(cur); cur = ''; }
      chunks.push(cut); part = part.slice(cut.length);
    }
    if (bytes(cur + part) > 450 && cur) { chunks.push(cur); cur = part; } else cur += part;
  }
  if (cur.trim()) chunks.push(cur);
  return chunks.map(c => c.trim()).filter(Boolean);
}
const translateContactEmail = () => {
  const raw = envVal('TRANSLATE_CONTACT_EMAIL', 'ADMIN_EMAIL', 'MAIL_FROM', 'SMTP_USER');
  const m = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.exec(raw || '');
  return m ? m[0] : '';
};
const mmDailyCap = email =>
  Math.max(500, Number(envVal('TRANSLATE_FREE_DAILY_CHARS')) || (email ? 45000 : 4500));
async function translateViaMyMemory(text) {
  const run = async () => {
    const today = new Date().toISOString().slice(0, 10);
    if (mmDay !== today) { mmDay = today; mmChars = 0; if (mmQuotaUntil <= Date.now()) mmQuotaUntil = 0; saveTranslateMeta(); }
    if (Date.now() < mmQuotaUntil) throw quotaError('free translation daily quota exhausted', mmQuotaUntil);
    const out = [];
    for (const chunk of mmChunks(text)) {
      const chunkHash = 'chunk:' + crypto.createHash('sha256').update(chunk).digest('hex');
      const cachedChunk = translations.entries[chunkHash]?.ar;
      if (cachedChunk) { out.push(cachedChunk); continue; }
      // Per-chunk budget (not whole-text): a long synopsis makes partial
      // progress, cached chunks survive, and the rest resumes after the
      // daily reset instead of the whole text being rejected forever.
      let email = mmEmailBad ? '' : translateContactEmail();
      if (mmChars + chunk.length > mmDailyCap(email)) {
        mmQuotaUntil = mmRetryAt(''); saveTranslateMeta();
        throw quotaError('free translation daily budget reached', mmQuotaUntil);
      }
      let t = '';
      for (;;) {
        const wait = Math.max(0, 350 - (Date.now() - mmLastAt));
        if (wait) await new Promise(r => setTimeout(r, wait));
        mmLastAt = Date.now();
        const u = new URL(MYMEMORY_URL());
        u.searchParams.set('q', chunk); u.searchParams.set('langpair', 'en|ar');
        if (email) u.searchParams.set('de', email);
        let j = null, httpErr = null;
        try {
          j = await fetchJson(u.toString(), { headers: { Accept: 'application/json' } }, 20000);
        } catch (e) { httpErr = e; try { j = JSON.parse(e?.body || ''); } catch {} }
        t = String(j?.responseData?.translatedText || '').trim();
        const detail = `${t} ${j?.responseDetails || ''} ${httpErr?.body || ''}`;
        if (/MYMEMORY WARNING|USED ALL AVAILABLE/i.test(detail) || Number(j?.responseStatus) === 429 || httpErr?.status === 429) {
          mmQuotaUntil = mmRetryAt(detail); saveTranslateMeta();
          throw quotaError('free translation daily quota exhausted', mmQuotaUntil);
        }
        if (email && /INVALID EMAIL/i.test(detail)) {
          // A rejected contact email must not kill all translation:
          // drop it for this process and retry the chunk anonymously.
          mmEmailBad = true; email = ''; continue;
        }
        if (httpErr) throw httpErr;
        if (!t || /QUERY LENGTH LIMIT|INVALID EMAIL/i.test(t)
          || Number(j?.responseStatus) >= 400) throw new Error('free translation unavailable');
        break;
      }
      // Only successful chunks spend the local budget: counting failures
      // burned the whole day on quota errors and masked the real cause.
      mmChars += chunk.length;
      translations.entries[chunkHash] = { ar: t, updatedAt: Date.now() };
      saveTranslateMeta();
      out.push(t);
    }
    return out.join(' ').replace(/\s+/g, ' ').trim();
  };
  const job = mmQueue.then(run, run);
  mmQueue = job.catch(() => {});
  return job;
}
/* Offline open-source fallback (GitHub tools, no key, no quota):
   Helsinki-NLP OPUS-MT en->ar (Apache-2.0 model) via Transformers.js
   (Apache-2.0, github.com/huggingface/transformers.js), quantized q8.
   Optional dependency: only loads when TRANSLATE_OFFLINE_OPUS=1 and
   @huggingface/transformers is installed on that hosting (heavy:
   ~740MB package + ~235MB model cache, CPU seconds per text), so the
   main hosting is never forced to carry it. Serial queue protects RAM. */
let opusPipe = null, opusQueue = Promise.resolve();
async function translateViaOpus(text) {
  const run = async () => {
    if (!opusPipe) {
      const { pipeline, env } = await import('@huggingface/transformers');
      env.cacheDir = envVal('TRANSLATE_OPUS_CACHE') || './.opus-cache';
      opusPipe = await pipeline('translation',
        envVal('TRANSLATE_OPUS_MODEL') || 'onnx-community/opus-mt-en-ar', { dtype: 'q8' });
    }
    const sentences = String(text).match(/[^.!?\n]+[.!?]?/g) || [text];
    const parts = [];
    for (const s of sentences) {
      const t = s.trim(); if (!t) continue;
      const out = await opusPipe(t.slice(0, 900));
      const ar = Array.isArray(out) ? out[0]?.translation_text : out?.translation_text;
      if (!ar || !String(ar).trim()) throw new Error('empty translation');
      parts.push(String(ar).trim());
    }
    return parts.join(' ');
  };
  const job = opusQueue.then(run, run);
  opusQueue = job.catch(() => {});
  return job;
}
async function callTranslator(text) {
  const c = translateConfig();
  const attempts = [];
  if (c.customUrl) attempts.push(async () => {
    const j = await fetchJson(c.customUrl, {
      method: 'POST',
      redirect: 'error', // لا يُعاد إرسال مفتاح/جسم لوجهة redirect
      headers: { 'Content-Type': 'application/json', ...(c.customKey ? { Authorization: `Bearer ${c.customKey}` } : {}) },
      body: JSON.stringify({ text, target: 'ar', ...(c.model ? { model: c.model } : {}) })
    }, 30000);
    const out = j?.translated || j?.translation || j?.ar || j?.text;
    if (!out || !String(out).trim()) throw new Error('empty translation');
    return String(out).trim();
  });
  if (c.customKey && c.base) attempts.push(() => translateViaOpenAiCompatible(c.base, c.customKey, c.model || 'gpt-4o-mini', text));
  if (c.gemini) attempts.push(() => translateViaGemini(c.gemini, text));
  if (c.groq) attempts.push(() => translateViaOpenAiCompatible('https://api.groq.com/openai/v1', c.groq, envVal('GROQ_MODEL') || 'llama-3.3-70b-versatile', text));
  if (c.openrouter) attempts.push(() => translateViaOpenAiCompatible('https://openrouter.ai/api/v1', c.openrouter, envVal('OPENROUTER_MODEL') || 'openai/gpt-4o-mini', text));
  if (c.openai) attempts.push(() => translateViaOpenAiCompatible('https://api.openai.com/v1', c.openai, envVal('OPENAI_MODEL') || 'gpt-4o-mini', text));
  if (c.generic) attempts.push(() => translateViaOpenAiCompatible(c.base || 'https://api.openai.com/v1', c.generic, c.model || 'gpt-4o-mini', text));
  /* Extra legitimate providers (Ahmed asked for an unlimited quota):
     no external free service is truly unlimited, so the chain stacks
     independent allowances and the permanent cache means each text is
     paid for once. DeepL Developer/free key (DEEPL_API_KEY, ':fx' keys
     use api-free) and Microsoft Translator free tier
     (MICROSOFT_TRANSLATOR_KEY + optional MICROSOFT_TRANSLATOR_REGION)
     join when Ahmed adds his own keys in hosting .env only. */
  const deeplKey = envVal('DEEPL_API_KEY');
  if (deeplKey) attempts.push(async () => {
    const host = envVal('DEEPL_API_URL')
      || (deeplKey.endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com');
    const j = await fetchJson(host.replace(/\/$/, '') + '/v2/translate', {
      method: 'POST',
      redirect: 'error', // لا يُعاد إرسال مفتاح/جسم لوجهة redirect
      headers: { 'Content-Type': 'application/json', Authorization: `DeepL-Auth-Key ${deeplKey}` },
      body: JSON.stringify({ text: [text], source_lang: 'EN', target_lang: 'AR' })
    }, 30000);
    const out = j?.translations?.[0]?.text;
    if (!out || !String(out).trim()) throw new Error('empty translation');
    return String(out).trim();
  });
  const msKey = envVal('MICROSOFT_TRANSLATOR_KEY', 'AZURE_TRANSLATOR_KEY');
  if (msKey) attempts.push(async () => {
    const host = envVal('MICROSOFT_TRANSLATOR_URL') || 'https://api.cognitive.microsofttranslator.com';
    const region = envVal('MICROSOFT_TRANSLATOR_REGION', 'AZURE_TRANSLATOR_REGION');
    const j = await fetchJson(host.replace(/\/$/, '') + '/translate?api-version=3.0&from=en&to=ar', {
      method: 'POST',
      redirect: 'error', // لا يُعاد إرسال مفتاح/جسم لوجهة redirect
      headers: { 'Content-Type': 'application/json', 'Ocp-Apim-Subscription-Key': msKey,
        ...(region ? { 'Ocp-Apim-Subscription-Region': region } : {}) },
      body: JSON.stringify([{ text }])
    }, 30000);
    const out = Array.isArray(j) ? j[0]?.translations?.[0]?.text : '';
    if (!out || !String(out).trim()) throw new Error('empty translation');
    return String(out).trim();
  });
  /* LibreTranslate: comma-separated LIBRETRANSLATE_URL accepts several
     instances tried in order. A self-hosted instance (open source,
     Argos models) on Ahmed's second hosting is the only genuinely
     unlimited route: no per-character quota, bounded only by his CPU.
     Public no-key mirrors listed by the project join only when
     TRANSLATE_PUBLIC_MIRRORS=1, respecting their rate limits through
     the existing hourly budget + permanent cache. */
  /* المفتاح يذهب فقط لعناوين المالك المهيأة (LIBRETRANSLATE_URL)، أبداً
     للمرايا العامة — ولا حتى لو كتب المالك عنوان مرآة عامة بنفسه.
     LIBRETRANSLATE_PUBLIC_MIRRORS يبدّل قائمة المرايا (اختبار/مرآة بديلة)
     لكنها تبقى بلا مفتاح دائماً. */
  const ltKey = envVal('LIBRETRANSLATE_API_KEY');
  const publicMirrorHosts = new Set(['translate.argosopentech.com', 'lt.vern.cc']);
  const isPublicMirror = (u) => {
    try { return publicMirrorHosts.has(new URL(u).hostname.toLowerCase()); }
    catch { return false; }
  };
  const ltTargets = envVal('LIBRETRANSLATE_URL').split(',').map(s => s.trim()).filter(Boolean)
    .map(url => ({ url, sendKey: !!ltKey && !isPublicMirror(url) }));
  if (envVal('TRANSLATE_PUBLIC_MIRRORS') === '1') {
    const mirrors = (envVal('LIBRETRANSLATE_PUBLIC_MIRRORS')
      || 'https://translate.argosopentech.com,https://lt.vern.cc')
      .split(',').map(s => s.trim()).filter(Boolean);
    for (const m of mirrors)
      if (!ltTargets.some(t => t.url === m)) ltTargets.push({ url: m, sendKey: false });
  }
  for (const { url: ltUrl, sendKey } of ltTargets) attempts.push(async () => {
    const parts = [];
    for (const chunk of mmChunks(text).length && text.length > 1800
      ? text.match(/[\s\S]{1,1800}(?=\s|$)/g) || [text] : [text]) {
      const j = await fetchJson(ltUrl.replace(/\/$/, '') + '/translate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        redirect: 'error', // لا يُعاد إرسال مفتاح/جسم لوجهة redirect
        body: JSON.stringify({ q: chunk, source: 'en', target: 'ar', format: 'text',
          ...(sendKey ? { api_key: ltKey } : {}) })
      }, 30000);
      const out = j?.translatedText;
      if (!out || !String(out).trim()) throw new Error('empty translation');
      parts.push(String(out).trim());
    }
    return parts.join(' ');
  });
  if (envVal('TRANSLATE_OFFLINE_OPUS') === '1') attempts.push(() => translateViaOpus(text));
  if (freeTranslateEnabled()) attempts.push(() => translateViaMyMemory(text));
  let last, quota = null;
  for (const run of attempts) {
    try {
      const out = await run();
      if (!isArabicText(out)) throw new Error('translation not Arabic');
      return out;
    } catch (e) {
      last = e;
      if (e?.quota) quota = e;
      else if (e?.status === 429 && !quota) {
        quota = quotaError('translation quota exhausted',
          Date.now() + Math.max(60_000, Number(envVal('TRANSLATE_QUOTA_COOLDOWN_MS')) || 1800_000));
      }
    }
  }
  throw quota || last || new Error('translation_not_configured');
}
const translateInflight = new Map();
const translateFailAt = new Map();
/* While every provider is quota-blocked, non-forced translation returns
   'pending' immediately instead of re-running the whole provider chain
   (invalid keys + dead free quota) for each of ~100 warm-queue texts on
   every home load. A manual force still probes. If an AI key is set, a
   persisted free-quota block alone does not block it (the key may work);
   the block is then only set after a full chain failure in this process. */
let translateBlockUntil = (aiTranslateConfigured() || envVal('TRANSLATE_OFFLINE_OPUS') === '1') ? 0 : mmQuotaUntil;
let lastTranslateError = { at: 0, message: '' }; // hash -> ts (cooldown so a dead key is not hammered)
/* Quota guard: uncached provider calls are budgeted globally (guests reading
   details auto-translate too, so per-endpoint limits alone are not enough).
   Cache hits/overrides never count. Env-tunable for the owner. */
const translateCallAt = []; // timestamps of real provider jobs, last hour
function translateBudgetOk() {
  const max = Math.max(1, Number(envVal('TRANSLATE_MAX_PER_HOUR')) || 600);
  const now = Date.now();
  while (translateCallAt.length && now - translateCallAt[0] > 3600_000) translateCallAt.shift();
  return translateCallAt.length < max;
}
/** -> { ar, status } status: original|cached|translated|unavailable|failed|empty */
async function translateText(rawText, { force = false } = {}) {
  const text = cleanDescription(rawText);
  if (!text) return { ar: null, status: 'empty' };
  if (isArabicText(text)) return { ar: text, status: 'original' };
  const hash = crypto.createHash('sha256').update(text).digest('hex');
  const hit = translations.entries[hash];
  if (hit?.ar) return { ar: hit.ar, status: 'cached' };
  if (!translationConfigured()) return { ar: null, status: 'unavailable' };
  if (!force && Date.now() < translateBlockUntil) return { ar: null, status: 'pending', retryAt: translateBlockUntil };
  // manual retry may shorten the failure cooldown, never remove it
  const cooldown = force ? 15_000 : Math.max(0, Number(envVal('TRANSLATE_FAIL_COOLDOWN_MS')) || 60_000); // failures retry soon, never cached as failed
  if (Date.now() - (translateFailAt.get(hash) || 0) < cooldown) return { ar: null, status: 'failed' };
  if (translateInflight.has(hash)) return translateInflight.get(hash);
  if (translateInflight.size >= 8 || !translateBudgetOk()) return { ar: null, status: 'pending' };
  translateCallAt.push(Date.now());
  const job = (async () => {
    try {
      const ar = cleanTranslated(await callTranslator(text));
      if (isBadTranslation(ar)) throw new Error('garbled translation rejected');
      translations.entries[hash] = { ar, updatedAt: Date.now() };
      // Permanent cache: never evict a finished translation, so the same
      // text is never translated (or paid for) twice. Entries are short
      // strings keyed by sha256; growth is bounded by distinct source texts.
      saveTranslations();
      translateFailAt.delete(hash);
      translateBlockUntil = 0;
      if (mmQuotaUntil) { mmQuotaUntil = 0; saveTranslateMeta(); }
      return { ar, status: 'translated' };
    } catch (e) {
      lastTranslateError = { at: Date.now(), message: String(e?.message || e).slice(0, 200) };
      if (e?.quota) {
        // Quota will not heal in a minute: block the whole pipeline until
        // the provider's stated reset; the warm queue keeps its jobs and
        // a timer resumes it then, with no new page load needed.
        translateBlockUntil = Math.max(translateBlockUntil,
          Number(e.retryAt) || Date.now() + Math.max(60_000, Number(envVal('TRANSLATE_QUOTA_COOLDOWN_MS')) || 1800_000));
        translateFailAt.set(hash, translateBlockUntil - cooldown - 1); // retry exactly when quota block lifts
        return { ar: null, status: 'pending', retryAt: translateBlockUntil };
      }
      translateFailAt.set(hash, Date.now());
      return { ar: null, status: 'failed' };
    } finally { translateInflight.delete(hash); }
  })();
  translateInflight.set(hash, job);
  return job;
}
const overrideFor = item => {
  if (!item) return null;
  return translations.overrides[String(item.id)]
    || (item.sourceId != null ? translations.overrides[`al-${item.sourceId}`] : null)
    || null;
};
/** Attach Arabic title/description. Cached/override only unless translate:true. */
async function applyArabic(item, { translate = false, force = false } = {}) {
  if (!item || typeof item !== 'object') return item;
  const out = { ...item };
  const ov = overrideFor(out);
  const original = cleanDescription(out.description);
  out.descriptionOriginal = original || '';
  if (ov?.descriptionAr) {
    out.descriptionAr = ov.descriptionAr;
    out.translationStatus = 'manual';
  } else if (!original) {
    out.descriptionAr = null; out.translationStatus = 'empty';
  } else if (isArabicText(original)) {
    out.descriptionAr = original; out.translationStatus = 'original';
  } else {
    const hash = crypto.createHash('sha256').update(original).digest('hex');
    const hit = translations.entries[hash];
    if (hit?.ar) { out.descriptionAr = hit.ar; out.translationStatus = 'cached'; }
    else if (translate) {
      const r = await translateText(original, { force });
      out.descriptionAr = r.ar; out.translationStatus = r.status;
    } else {
      out.descriptionAr = null;
      out.translationStatus = translationConfigured() ? 'pending' : 'unavailable';
    }
  }
  // Anime titles are never machine-translated: the original title stays,
  // and titleAr is only a manual/official Arabic title (override) or a
  // title that is already Arabic at the source. Cached machine titles
  // from before this rule are deliberately not attached.
  if (ov?.titleAr) out.titleAr = ov.titleAr;
  else {
    const rawTitle = clean(out.title?.english || out.title?.romaji || (typeof out.title === 'string' ? out.title : ''), 300);
    if (rawTitle && isArabicText(rawTitle)) out.titleAr = rawTitle;
    else delete out.titleAr;
  }
  return out;
}
/* List pages must never wait on translation: a home payload carries ~100
   synopses and provider calls take seconds each (serialised free
   quota, multi-provider fallbacks), which blew past the 30s proxy timeout
   and showed «تعذّر جلب البيانات» while /health stayed green. Lists now
   return cached/manual Arabic instantly with translationStatus 'pending',
   and a small background queue warms the persistent cache (descriptions
   deduped by text hash) so the next load is Arabic. */
const warmQueue = [];
const warmQueued = new Set();
let warmRunning = 0, warmRetryTimer = null;
function scheduleWarmRetry() {
  if (warmRetryTimer || !warmQueue.length) return;
  const delay = Math.min(2_147_000_000, Math.max(1000, translateBlockUntil - Date.now()));
  warmRetryTimer = setTimeout(() => { warmRetryTimer = null; pumpWarmQueue(); }, delay);
  warmRetryTimer.unref?.();
}
/* OPUS inference is CPU-seconds per text on a 1-CPU hosting: running it
   flat-out starves page/API responses (site felt abnormally slow).
   One job at a time, deferred start so the page that queued it finishes
   first, and a breather between jobs so requests interleave. */
const warmConcurrency = () => envVal('TRANSLATE_OFFLINE_OPUS') === '1' ? 1 : 2;
let warmPumpTimer = null;
function pumpWarmQueue(immediate = false) {
  if (Date.now() < translateBlockUntil) { scheduleWarmRetry(); return; }
  if (!immediate && !warmQueue[0]?.priority && !warmRunning && warmQueue.length && !warmPumpTimer) {
    warmPumpTimer = setTimeout(() => { warmPumpTimer = null; pumpWarmQueueNow(); }, 8000);
    warmPumpTimer.unref?.();
    return;
  }
  pumpWarmQueueNow();
}
function pumpWarmQueueNow() {
  if (Date.now() < translateBlockUntil) { scheduleWarmRetry(); return; }
  while (warmRunning < warmConcurrency() && warmQueue.length) {
    const job = warmQueue.shift();
    warmRunning++;
    translateText(job.text).then(r => {
      if (r?.status === 'pending' || (r?.status === 'failed' && Date.now() < translateBlockUntil)) {
        // quota hit mid-queue: keep the job (and everything behind it)
        // for the automatic resume instead of dropping it as "done"
        warmQueue.unshift(job); scheduleWarmRetry();
      } else warmQueued.delete(job.hash);
    }).catch(() => warmQueued.delete(job.hash))
      .finally(() => {
        warmRunning--;
        if (warmQueue.length) { const t = setTimeout(pumpWarmQueueNow, envVal('TRANSLATE_OFFLINE_OPUS')==='1'?1500:400); t.unref?.(); }
      });
  }
}
/* Priority warm for a detail page the visitor is looking at right now:
   its synopsis + character descriptions jump ahead of home-page synopses,
   but still run in the background — the detail response never waits. */
function scheduleWarmTexts(texts) {
  if (!translationConfigured()) return;
  const jobs = [];
  for (const raw of texts || []) {
    const text = cleanDescription(raw);
    if (!text || isArabicText(text)) continue;
    const hash = crypto.createHash('sha256').update(text).digest('hex');
    if (translations.entries[hash]?.ar || warmQueued.has(hash)) continue;
    warmQueued.add(hash); jobs.push({ hash, text, priority: true });
  }
  if (jobs.length) { warmQueue.unshift(...jobs); const t=setTimeout(()=>pumpWarmQueue(true),1500); t.unref?.(); }
}
const cachedAr = raw => {
  const text = cleanDescription(raw);
  if (!text) return { ar: null, status: 'empty' };
  if (isArabicText(text)) return { ar: text, status: 'original' };
  const hit = translations.entries[crypto.createHash('sha256').update(text).digest('hex')];
  return hit?.ar ? { ar: hit.ar, status: 'cached' }
    : { ar: null, status: translationConfigured() ? 'pending' : 'unavailable' };
};
function scheduleArabicWarm(items) {
  if (!translationConfigured()) return;
  const list = (items || []).filter(i => i && typeof i === 'object');
  const descOf = item => overrideFor(item)?.descriptionAr ? ''
    : cleanDescription(item.description);
  /* Titles are never machine-translated, so warming spends the budget on
     synopses only: hero/top first, then the rest. With OPUS on 1 CPU,
     queueing ~180 full synopses saturates the server for a long stretch,
     so the burst stays bounded to hero synopses; the remaining synopses
     re-queue on later visits as the cache fills. */
  const opus = envVal('TRANSLATE_OFFLINE_OPUS') === '1';
  const texts = [
    ...list.slice(0, 5).map(descOf),
    ...(opus ? [] : list.slice(5).map(descOf))
  ];
  const cap = opus ? 60 : 400;
  for (const text of texts) {
    if (!text || isArabicText(text)) continue;
    const hash = crypto.createHash('sha256').update(text).digest('hex');
    if (translations.entries[hash]?.ar || warmQueued.has(hash) || warmQueue.length >= cap) continue;
    warmQueued.add(hash); warmQueue.push({ hash, text });
  }
  pumpWarmQueue();
}
const applyArabicList = async items => {
  scheduleArabicWarm(items);
  const out = await Promise.all((items || []).map(i => applyArabic(i, { translate: false })));
  /* Slim list payloads: cards/hero only show a short synopsis, but each
     item carried the full English description TWICE (description +
     descriptionOriginal) plus full Arabic — home was ~336KB. Detail
     pages fetch the full text from /api/anime/:id. */
  for (const i of out) {
    if (!i || typeof i !== 'object') continue;
    delete i.descriptionOriginal;
    if (i.description) i.description = String(i.description).slice(0, 400);
    if (i.descriptionAr) i.descriptionAr = String(i.descriptionAr).slice(0, 400);
  }
  return out;
};

/* ---------------- data sources: real last-known health ---------------- */
const sourceHealth = {
  anilist: { lastOkAt: 0, lastErrorAt: 0, lastError: '' },
  jikan: { lastOkAt: 0, lastErrorAt: 0, lastError: '' },
  kitsu: { lastOkAt: 0, lastErrorAt: 0, lastError: '' }
};
function markSource(id, ok, err) {
  const h = sourceHealth[id]; if (!h) return;
  if (ok) { h.lastOkAt = Date.now(); }
  else { h.lastErrorAt = Date.now(); h.lastError = clean(err?.message || err || '', 160); }
}
function sourceStatus(id) {
  const h = sourceHealth[id];
  if (!h || (!h.lastOkAt && !h.lastErrorAt)) return 'unknown';
  return h.lastOkAt >= h.lastErrorAt ? 'ok' : 'error';
}
function publicSourcesPayload() {
  const full = sourcesPayload();
  return {
    sources: full.sources.map((s, i) => ({
      id: s.role === 'primary' ? 'catalog' : s.role === 'editorial' ? 'editorial' : s.role === 'optional-adapter' ? 'optional' : `backup-${i}`,
      role: s.role,
      status: s.status,
      lastOkAt: s.lastOkAt || null,
    })),
    translation: {
      configured: !!full.translation?.configured,
      quotaRetryAt: full.translation?.quotaRetryAt || null,
      dailyCharsUsed: full.translation?.dailyCharsUsed ?? null,
      cached: full.translation?.cached ?? null,
      aiConfigured: !!full.translation?.aiConfigured,
      warmQueued: full.translation?.warmQueued ?? null,
      contactEmailConfigured: !!full.translation?.contactEmailConfigured,
    },
  };
}
function sourcesPayload() {
  const news = publishedNews(readNews());
  return {
    sources: [
      { id: 'anilist', name: 'AniList', role: 'primary', configured: true, status: sourceStatus('anilist'),
        lastOkAt: sourceHealth.anilist.lastOkAt || null, lastErrorAt: sourceHealth.anilist.lastErrorAt || null,
        noteAr: 'المصدر الأساسي: بيانات الأنمي والمانغا والشخصيات والاستوديوهات وجدول البث عبر واجهة AniList الرسمية العامة.',
        noteEn: 'Primary source: anime/manga/character/studio data and airing schedule via the official public AniList API.' },
      { id: 'jikan', name: 'Jikan', role: 'fallback', configured: true, status: sourceStatus('jikan'),
        lastOkAt: sourceHealth.jikan.lastOkAt || null, lastErrorAt: sourceHealth.jikan.lastErrorAt || null,
        noteAr: 'مصدر احتياطي عام يُستخدم تلقائيًا فقط إذا تعذّر الوصول إلى AniList.',
        noteEn: 'Public fallback used automatically only when AniList is unreachable.' },
      { id: 'kitsu', name: 'Kitsu', role: 'fallback', configured: true, status: sourceStatus('kitsu'),
        lastOkAt: sourceHealth.kitsu.lastOkAt || null, lastErrorAt: sourceHealth.kitsu.lastErrorAt || null,
        noteAr: 'مصدر احتياطي رسمي عام يُستخدم تلقائيًا إذا تعذّر AniList وJikan.',
        noteEn: 'Official public fallback used automatically when AniList and Jikan are unreachable.' },
      { id: 'local', name: 'MUSASHI ANIME', role: 'editorial', configured: true, status: 'ok',
        count: news.length, lastOkAt: null, lastErrorAt: null,
        noteAr: 'الأخبار والمقالات التحريرية يكتبها فريق موساشي من لوحة الإدارة وتُحفظ على هذا الخادم.',
        noteEn: 'Editorial news/articles are written by the Musashi team in the admin panel and stored on this server.' },
      { id: 'anastasia', name: 'Anastasia Anime', role: 'optional-adapter', configured: !!ANASTASIA_BASE,
        status: ANASTASIA_BASE ? 'configured' : 'disabled', lastOkAt: null, lastErrorAt: null,
        noteAr: 'لا توجد واجهة API عامة موثقة لأنستازيا أنمي، ولا نستخدم أي نقاط مخفية أو سحب محتوى. المحوّل معطّل افتراضيًا ولا يعمل إلا بنقطة وصول رسمية ومفتاح وإذن يحصل عليه مالك الموقع من أنستازيا نفسها. بيانات هذا الموقع ليست من مصادر أنستازيا الداخلية.',
        noteEn: 'Anastasia Anime has no documented public API; we use no hidden endpoints and no scraping. The adapter is disabled by default and only works with an official endpoint, key and permission obtained from Anastasia itself. This site\'s data is not from Anastasia\'s internal sources.' }
    ],
    mail: mailHealth(),
    translation: {
      lastError: lastTranslateError.message || null, lastErrorAt: lastTranslateError.at || null,
      configured: translationConfigured(),
      aiConfigured: aiTranslateConfigured(),
      freeFallback: freeTranslateEnabled(),
      contactEmailConfigured: !!translateContactEmail(),
      dailyCharsUsed: mmDay === new Date().toISOString().slice(0, 10) ? mmChars : 0,
      dailyCharCap: mmDailyCap(mmEmailBad ? '' : translateContactEmail()),
      quotaRetryAt: Math.max(mmQuotaUntil, translateBlockUntil) > Date.now()
        ? Math.max(mmQuotaUntil, translateBlockUntil) : null,
      warmQueued: warmQueue.length, warmRunning,
      cached: Object.keys(translations.entries).length,
      overrides: Object.keys(translations.overrides).length,
      noteAr: 'قصص الأنمي ووصف الشخصيات تُترجم للعربية على الخادم وتُحفظ في كاش دائم، فلا تُترجم مرتين. التجاوز اليدوي من الإدارة يغلب الترجمة الآلية.',
      noteEn: 'Synopses and character descriptions are translated to Arabic server-side and kept in a persistent cache. Manual admin overrides win over automatic translation.'
    }
  };
}

/* ---------------- AniList ---------------- */
const MEDIA_FIELDS = `id title{romaji english native} coverImage{extraLarge large color} bannerImage
  description(asHtml:false) averageScore meanScore popularity favourites trending episodes duration
  season seasonYear format status genres updatedAt siteUrl
  studios(isMain:true){nodes{name}}
  nextAiringEpisode{episode airingAt timeUntilAiring}
  trailer{id site thumbnail}`;
async function anilist(query, variables) {
  try {
    const j = await fetchJson(ANILIST_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables })
    });
    if (j?.errors?.length) throw new Error(j.errors[0].message || 'AniList error');
    markSource('anilist', true);
    return j.data;
  } catch (e) { markSource('anilist', false, e); throw e; }
}
function normAniList(m) {
  if (!m) return null;
  const title = m.title || {};
  return {
    id: `al-${m.id}`, source: 'anilist', sourceId: m.id,
    title, titles: title,
    cover: m.coverImage?.extraLarge || m.coverImage?.large || '',
    banner: m.bannerImage || '', color: m.coverImage?.color || '#7c5cff',
    description: cleanDescription(m.description || ''),
    score: m.averageScore ?? m.meanScore ?? null, popularity: m.popularity || 0,
    favourites: m.favourites || 0,
    trending: m.trending || 0, episodes: m.episodes ?? null, duration: m.duration ?? null,
    season: m.season || null, seasonYear: m.seasonYear || null,
    format: m.format || null, status: m.status || null, genres: m.genres || [],
    studios: (m.studios?.nodes || []).map(s => s.name),
    nextAiring: m.nextAiringEpisode ? { episode: m.nextAiringEpisode.episode, airingAt: m.nextAiringEpisode.airingAt } : null,
    updatedAt: m.updatedAt || null, trailer: m.trailer || null, siteUrl: m.siteUrl || ''
  };
}
const normCharacter = c => ({
  id: `char-${c.id}`, sourceId: c.id,
  name: c.name?.full || '', native: c.name?.native || '',
  image: c.image?.large || c.image?.medium || '', favourites: c.favourites || 0
});
async function alPage(vars) {
  const q = `query($page:Int,$perPage:Int,$search:String,$genre:String,$season:MediaSeason,$seasonYear:Int,$status:MediaStatus,$format:MediaFormat,$sort:[MediaSort]){
    Page(page:$page,perPage:$perPage){ pageInfo{hasNextPage currentPage lastPage}
      media(type:ANIME,isAdult:false,search:$search,genre:$genre,season:$season,seasonYear:$seasonYear,status:$status,format:$format,sort:$sort){ ${MEDIA_FIELDS} } } }`;
  const d = await anilist(q, vars);
  return { items: (d.Page.media || []).map(normAniList), pageInfo: d.Page.pageInfo };
}
function currentSeason(date = new Date()) {
  const m = date.getUTCMonth() + 1;
  return { season: m <= 3 ? 'WINTER' : m <= 6 ? 'SPRING' : m <= 9 ? 'SUMMER' : 'FALL', year: date.getUTCFullYear() };
}
function nextSeason() {
  const order = ['WINTER', 'SPRING', 'SUMMER', 'FALL'];
  const c = currentSeason(); const i = order.indexOf(c.season);
  return i === 3 ? { season: 'WINTER', year: c.year + 1 } : { season: order[i + 1], year: c.year };
}
const FALLBACK_GENRES = ['Action', 'Adventure', 'Comedy', 'Drama', 'Ecchi', 'Fantasy', 'Horror', 'Mahou Shoujo', 'Mecha', 'Music', 'Mystery', 'Psychological', 'Romance', 'Sci-Fi', 'Slice of Life', 'Sports', 'Supernatural', 'Thriller'];

/* ---------------- Jikan fallback ---------------- */
function normJikan(a) {
  const title = { romaji: a.title, english: a.title_english || a.title, native: a.title_japanese || '' };
  return {
    id: `jk-${a.mal_id}`, source: 'jikan', sourceId: a.mal_id,
    title, titles: title,
    cover: a.images?.jpg?.large_image_url || a.images?.jpg?.image_url || '',
    banner: a.trailer?.images?.maximum_image_url || '', color: '#7c5cff',
    description: cleanDescription(a.synopsis || ''), score: a.score ? Math.round(a.score * 10) : null,
    popularity: a.members || 0, favourites: a.favorites || 0, trending: 0,
    episodes: a.episodes ?? null, duration: null,
    season: a.season ? a.season.toUpperCase() : null, seasonYear: a.year || null,
    format: a.type || null, status: a.airing ? 'RELEASING' : (a.status === 'Not yet aired' ? 'NOT_YET_RELEASED' : 'FINISHED'),
    genres: (a.genres || []).map(g => g.name), studios: (a.studios || []).map(s => s.name),
    nextAiring: null, updatedAt: null,
    trailer: a.trailer?.youtube_id ? { id: a.trailer.youtube_id, site: 'youtube', thumbnail: a.trailer.images?.image_url || '' } : null,
    siteUrl: a.url || ''
  };
}
async function jikan(pathname) {
  // defence in depth: internal callers only, single leading slash, no traversal
  if (!/^\/[A-Za-z0-9]/.test(pathname) || pathname.includes('..') || pathname.includes('\\') || pathname.includes('//')) {
    throw new Error('bad upstream path');
  }
  try {
    const j = await fetchJson(`${JIKAN_URL}${pathname}`, { headers: { Accept: 'application/json' } });
    markSource('jikan', true);
    return j;
  } catch (e) { markSource('jikan', false, e); throw e; }
}
const jikanList = async (pathname, map = normJikan) => {
  try { const j = await jikan(pathname); return (j.data || []).map(map); } catch { return []; }
};
/* ---------------- Kitsu official public API (second fallback) ---------------- */
function normKitsu(a) {
  const at = a.attributes || {};
  return {
    id: `kt-${a.id}`, source: 'kitsu', sourceId: a.id,
    title: { romaji: at.canonicalTitle || '', english: at.titles?.en || at.canonicalTitle || '', native: at.titles?.ja_jp || '' },
    titles: { romaji: at.canonicalTitle || '', english: at.titles?.en || '', native: at.titles?.ja_jp || '' },
    cover: at.posterImage?.large || at.posterImage?.medium || '',
    banner: at.coverImage?.large || at.coverImage?.original || '', color: '#7c5cff',
    description: cleanDescription(at.synopsis || ''),
    score: at.averageRating ? Math.round(Number(at.averageRating)) : null,
    popularity: at.popularityRank || 0, favourites: at.favoritesCount || 0, trending: 0,
    episodes: at.episodeCount ?? null, duration: at.episodeLength ?? null,
    season: null, seasonYear: at.startDate ? Number(String(at.startDate).slice(0, 4)) : null,
    format: (at.subtype || '').toUpperCase() || null,
    status: at.status === 'current' ? 'RELEASING' : at.status === 'finished' ? 'FINISHED' : at.status === 'upcoming' ? 'NOT_YET_RELEASED' : null,
    genres: [], studios: [], nextAiring: null, updatedAt: at.updatedAt || null, trailer: null, siteUrl: ''
  };
}
async function kitsu(pathname) {
  try {
    const j = await fetchJson(`${KITSU_URL}${pathname}`, { headers: { Accept: 'application/vnd.api+json' } });
    markSource('kitsu', true); return j;
  } catch (e) { markSource('kitsu', false, e); throw e; }
}
const kitsuList = async pathname => {
  try { const j = await kitsu(pathname); return (j.data || []).map(normKitsu); } catch { return []; }
};

/* ---------------- Providers with fallback ---------------- */
async function withFallback(label, primary, fallback, third) {
  try { return { provider: 'anilist', ...(await primary()) }; }
  catch (e1) {
    try { return { provider: 'jikan', ...(await fallback()) }; }
    catch (e2) {
      if (third) { try { return { provider: 'kitsu', ...(await third()) }; } catch { /* fall through */ } }
      const err = new Error(`${label}: AniList (${e1.message}) / Jikan (${e2.message})`); err.status = 503; throw err;
    }
  }
}
const SORTS = { trending: 'TRENDING_DESC', popular: 'POPULARITY_DESC', score: 'SCORE_DESC', updated: 'UPDATED_AT_DESC', newest: 'START_DATE_DESC' };

function buildUpdates(airingItems, updatedItems) {
  const fromAiring = (airingItems || []).map(s => ({
    kind: 'airing', source: 'anilist-airing', id: s.id,
    title: s.title?.english || s.title?.romaji || '', image: s.cover || '',
    episode: s.nextAiring?.episode ?? null, airingAt: s.nextAiring?.airingAt ?? null,
    updatedAt: s.updatedAt || null
  }));
  const seen = new Set(fromAiring.map(u => u.id));
  const fromUpdated = (updatedItems || []).filter(m => !seen.has(m.id)).map(m => ({
    kind: 'updated', source: 'anilist-updated', id: m.id,
    title: m.title?.english || m.title?.romaji || '', image: m.cover || '',
    episode: m.nextAiring?.episode ?? null, airingAt: m.nextAiring?.airingAt ?? null,
    updatedAt: m.updatedAt || null
  }));
  return [...fromAiring, ...fromUpdated].slice(0, 20);
}
function applyFeatured(home) {
  const pinned = (store.featured || []).filter(f => f.active !== false);
  home.featured = pinned.length
    ? pinned.map(f => ({ ...f, pinned: true }))
    : (home.trending || []).slice(0, 5).map(m => ({ ...m, pinned: false }));
  return home;
}

async function getHome() {
  const home = await cached('home', () => withFallback('home',
    async () => {
      const cur = currentSeason();
      const now = Math.floor(Date.now() / 1000);
      const q = `query($season:MediaSeason,$seasonYear:Int,$from:Int,$to:Int){
        trending: Page(page:1,perPage:12){ media(type:ANIME,isAdult:false,sort:TRENDING_DESC){ ${MEDIA_FIELDS} } }
        latest: Page(page:1,perPage:12){ media(type:ANIME,isAdult:false,status:RELEASING,sort:UPDATED_AT_DESC){ ${MEDIA_FIELDS} } }
        currentSeason: Page(page:1,perPage:18){ media(type:ANIME,isAdult:false,season:$season,seasonYear:$seasonYear,sort:POPULARITY_DESC){ ${MEDIA_FIELDS} } }
        upcoming: Page(page:1,perPage:12){ media(type:ANIME,isAdult:false,status:NOT_YET_RELEASED,sort:POPULARITY_DESC){ ${MEDIA_FIELDS} } }
        popular: Page(page:1,perPage:12){ media(type:ANIME,isAdult:false,sort:POPULARITY_DESC){ ${MEDIA_FIELDS} } }
        topRated: Page(page:1,perPage:12){ media(type:ANIME,isAdult:false,sort:SCORE_DESC){ ${MEDIA_FIELDS} } }
        newest: Page(page:1,perPage:12){ media(type:ANIME,isAdult:false,sort:START_DATE_DESC){ ${MEDIA_FIELDS} } }
        manga: Page(page:1,perPage:12){ media(type:MANGA,isAdult:false,sort:TRENDING_DESC){ ${MEDIA_FIELDS} } }
        characters: Page(page:1,perPage:12){ characters(sort:FAVOURITES_DESC){ id name{full native} image{large} favourites } }
        airing: Page(page:1,perPage:20){ airingSchedules(airingAt_greater:$from,airingAt_lesser:$to,sort:TIME){ episode airingAt media{ ${MEDIA_FIELDS} } } }
        genres: GenreCollection }`;
      const d = await anilist(q, { season: cur.season, seasonYear: cur.year, from: now, to: now + 7 * 86400 });
      const list = k => (d[k]?.media || []).map(normAniList);
      const latest = list('latest');
      const airingItems = (d.airing?.airingSchedules || []).filter(s => s.media)
        .map(s => ({ ...normAniList(s.media), nextAiring: { episode: s.episode, airingAt: s.airingAt } }));
      const seasonItems = list('currentSeason');
      return {
        trending: list('trending'), latest,
        currentSeason: seasonItems, seasonMeta: cur,
        upcoming: list('upcoming'), popular: list('popular'), topRated: list('topRated'),
        newest: list('newest'), manga: list('manga'),
        characters: (d.characters?.characters || []).map(normCharacter),
        genres: Array.isArray(d.genres) && d.genres.length ? d.genres : FALLBACK_GENRES,
        updates: buildUpdates(airingItems, latest)
      };
    },
    async () => {
      const cur = currentSeason();
      const [trend, season, upcoming, popular, topRated, newest, manga, characters] = await Promise.all([
        jikanList('/top/anime?filter=airing&limit=12'), jikanList('/seasons/now?limit=18'),
        jikanList('/seasons/upcoming?limit=12'), jikanList('/top/anime?filter=bypopularity&limit=12'),
        jikanList('/top/anime?limit=12'), jikanList('/anime?order_by=start_date&sort=desc&limit=12&sfw=true'),
        jikanList('/top/manga?limit=12', a => ({ ...normJikan(a), id: `jk-manga-${a.mal_id}` })),
        jikanList('/top/characters?limit=12', c => ({
          id: `jk-char-${c.mal_id}`, sourceId: c.mal_id, name: c.name || '', native: c.name_kanji || '',
          image: c.images?.jpg?.image_url || '', favourites: c.favorites || 0
        }))
      ]);
      if (!trend.length && !season.length) throw new Error('empty jikan home');
      return {
        trending: trend, latest: trend,
        currentSeason: season, seasonMeta: cur, upcoming, popular, topRated, newest,
        manga, characters, genres: FALLBACK_GENRES,
        updates: buildUpdates([], trend).map(u => ({ ...u, source: 'jikan-airing' }))
      };
    }));
  // featured pins are local/admin state: apply fresh on every request, not cached
  const out = applyFeatured({ ...home });
  // Hero + lists: cached/manual Arabic instantly, background warming fills
  // the persistent cache. Awaiting translation here timed /api/home out.
  out.featured = await applyArabicList(out.featured || []);
  for (const k of ['trending', 'latest', 'currentSeason', 'upcoming', 'popular', 'topRated', 'newest', 'manga']) {
    if (Array.isArray(out[k])) out[k] = await applyArabicList(out[k]);
  }
  return out;
}
async function getSearch(p) {
  const key = 'search:' + p.toString();
  const oneOf = (v, list) => list.includes(v) ? v : undefined;
  const year = Number(p.get('year'));
  return cached(key, () => withFallback('search',
    async () => alPage({
      page: clampInt(p.get('page') || 1, 1, 1000) || 1, perPage: 24,
      search: clean(p.get('q'), 100) || undefined, genre: clean(p.get('genre'), 60) || undefined,
      season: oneOf(p.get('season'), ['WINTER', 'SPRING', 'SUMMER', 'FALL']),
      seasonYear: year >= 1900 && year <= 2100 ? year : undefined,
      status: oneOf(p.get('status'), ['FINISHED', 'RELEASING', 'NOT_YET_RELEASED', 'CANCELLED', 'HIATUS']),
      format: oneOf(p.get('format'), ['TV', 'TV_SHORT', 'MOVIE', 'SPECIAL', 'OVA', 'ONA', 'MUSIC', 'MANGA', 'NOVEL', 'ONE_SHOT']),
      sort: [SORTS[p.get('sort')] || 'POPULARITY_DESC']
    }),
    async () => {
      const q = new URLSearchParams({ limit: '24', page: p.get('page') || '1', sfw: 'true' });
      if (p.get('q')) q.set('q', p.get('q'));
      if (p.get('year')) { q.set('start_date', `${p.get('year')}-01-01`); q.set('end_date', `${p.get('year')}-12-31`); }
      q.set('order_by', p.get('sort') === 'score' ? 'score' : 'popularity'); q.set('sort', 'desc');
      const j = await jikan(`/anime?${q}`);
      return { items: j.data.map(normJikan), pageInfo: { hasNextPage: !!j.pagination?.has_next_page, currentPage: j.pagination?.current_page || 1 } };
    },
    async () => {
      const q = clean(p.get('q'), 100);
      const items = await kitsuList(`/anime?page[limit]=24&sort=-userCount${q ? `&filter[text]=${encodeURIComponent(q)}` : ''}`);
      if (!items.length) throw new Error('empty kitsu search');
      return { items, pageInfo: { hasNextPage: false, currentPage: 1 } };
    }));
}

/* unified global search: anime/manga/characters/studios (AniList) + local news/articles */
const uni = (type, id, title, image, subtitle) => ({ type, id, title: title || '', image: image || '', subtitle: subtitle || '' });
async function getSearchAll(q) {
  const local = publishedNews(readNews()).filter(n => {
    const hay = `${n.title} ${n.summary} ${n.body} ${n.tags.join(' ')}`.toLowerCase();
    return hay.includes(q.toLowerCase());
  });
  const news = local.filter(n => n.type === 'news').slice(0, 10)
    .map(n => uni('news', n.id, n.title, n.image, n.summary || CATEGORY_LABELS[n.category] || n.category));
  const articles = local.filter(n => n.type === 'article').slice(0, 10)
    .map(n => uni('article', n.id, n.title, n.image, n.summary || CATEGORY_LABELS[n.category] || n.category));
  const remote = await cached('searchAll:' + q.toLowerCase(), () => withFallback('searchAll',
    async () => {
      const query = `query($q:String){
        anime: Page(page:1,perPage:8){ results: media(type:ANIME,isAdult:false,search:$q,sort:SEARCH_MATCH){ id title{romaji english} coverImage{large} format seasonYear status } }
        manga: Page(page:1,perPage:8){ results: media(type:MANGA,isAdult:false,search:$q,sort:SEARCH_MATCH){ id title{romaji english} coverImage{large} format status } }
        characters: Page(page:1,perPage:8){ results: characters(search:$q,sort:SEARCH_MATCH){ id name{full native} image{large} favourites } }
        studios: Page(page:1,perPage:8){ results: studios(search:$q,sort:SEARCH_MATCH){ id name favourites } } }`;
      const d = await anilist(query, { q });
      return {
        anime: (d.anime?.results || []).map(m => uni('anime', `al-${m.id}`, m.title?.english || m.title?.romaji, m.coverImage?.large, [m.format, m.seasonYear, m.status].filter(Boolean).join(' · '))),
        manga: (d.manga?.results || []).map(m => uni('manga', `al-manga-${m.id}`, m.title?.english || m.title?.romaji, m.coverImage?.large, [m.format, m.status].filter(Boolean).join(' · '))),
        characters: (d.characters?.results || []).map(c => uni('character', `char-${c.id}`, c.name?.full, c.image?.large, c.name?.native || '')),
        studios: (d.studios?.results || []).map(s => uni('studio', `studio-${s.id}`, s.name, '', s.favourites ? `${s.favourites} favourites` : ''))
      };
    },
    async () => {
      const enc = encodeURIComponent(q);
      const [anime, manga, characters] = await Promise.all([
        jikanList(`/anime?q=${enc}&limit=8&sfw=true`, a => uni('anime', `jk-${a.mal_id}`, a.title_english || a.title, a.images?.jpg?.image_url, [a.type, a.year].filter(Boolean).join(' · '))),
        jikanList(`/manga?q=${enc}&limit=8&sfw=true`, a => uni('manga', `jk-manga-${a.mal_id}`, a.title_english || a.title, a.images?.jpg?.image_url, a.type || '')),
        jikanList(`/characters?q=${enc}&limit=8`, c => uni('character', `jk-char-${c.mal_id}`, c.name, c.images?.jpg?.image_url, c.name_kanji || ''))
      ]);
      if (!anime.length && !manga.length && !characters.length) throw new Error('empty jikan search');
      return { anime, manga, characters, studios: [] };
    }));
  const groups = { ...remote, news, articles };
  return { query: q, ...groups, results: [...groups.anime, ...groups.manga, ...groups.characters, ...groups.studios, ...news, ...articles] };
}

async function getTop(p) {
  return cached('top:' + p.toString(), () => withFallback('top',
    async () => {
      const cur = currentSeason();
      const r = await alPage({
        page: 1, perPage: 10, sort: ['SCORE_DESC'],
        genre: p.get('genre') || undefined,
        season: p.get('season') || undefined,
        seasonYear: p.get('season') ? Number(p.get('year') || cur.year) : undefined
      });
      return { items: r.items };
    },
    async () => { const j = await jikan('/top/anime?limit=10'); return { items: j.data.map(normJikan) }; }));
}
async function getSeason(which) {
  const meta = which === 'upcoming' ? nextSeason() : currentSeason();
  return cached('season:' + which, () => withFallback('season',
    async () => { const r = await alPage({ page: 1, perPage: 30, sort: ['POPULARITY_DESC'], season: meta.season, seasonYear: meta.year }); return { items: r.items, seasonMeta: meta }; },
    async () => { const j = await jikan(which === 'upcoming' ? '/seasons/upcoming?limit=25' : '/seasons/now?limit=25'); return { items: j.data.map(normJikan), seasonMeta: meta }; }));
}
function manualScheduleItems() {
  const cutoff = Math.floor(Date.now() / 1000) - 3600;
  return (store.manualEpisodes || []).map(m => {
    const epoch = typeof m.airingAt === 'number' ? m.airingAt : Math.floor(Date.parse(m.airingAt) / 1000);
    if (!epoch || epoch < cutoff) return null;
    return {
      id: m.animeId || `manual-${m.id}`, source: 'manual', sourceId: m.id,
      title: { romaji: m.title, english: m.title, native: '' }, titles: { romaji: m.title, english: m.title, native: '' },
      cover: m.image || '', banner: '', color: '#7c5cff', description: m.note || '',
      score: null, popularity: 0, favourites: 0, trending: 0, episodes: null, duration: null,
      season: null, seasonYear: null, format: null, status: 'SCHEDULED', genres: [], studios: [],
      episode: m.episode ?? null, airingAt: epoch, time: new Date(epoch * 1000).toISOString(),
      nextAiring: { episode: m.episode ?? null, airingAt: epoch },
      updatedAt: null, trailer: null, siteUrl: ''
    };
  }).filter(Boolean);
}
async function getSchedule() {
  const base = await cached('schedule', () => withFallback('schedule',
    async () => {
      const now = Math.floor(Date.now() / 1000);
      const q = `query($from:Int,$to:Int){ Page(page:1,perPage:50){ airingSchedules(airingAt_greater:$from,airingAt_lesser:$to,sort:TIME){
        episode airingAt media{ ${MEDIA_FIELDS} } } } }`;
      const d = await anilist(q, { from: now, to: now + 7 * 86400 });
      const items = (d.Page.airingSchedules || []).filter(s => s.media)
        .map(s => ({
          ...normAniList(s.media), episode: s.episode, airingAt: s.airingAt,
          time: new Date(s.airingAt * 1000).toISOString(),
          nextAiring: { episode: s.episode, airingAt: s.airingAt }
        }));
      return { items };
    },
    async () => {
      const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
      const all = [];
      for (const day of days) {
        try {
          const j = await jikan(`/schedules?filter=${day}&limit=10`);
          j.data.forEach(a => all.push({
            ...normJikan(a), broadcastDay: day, episode: null, airingAt: null,
            time: a.broadcast?.time || null, status: a.airing ? 'RELEASING' : 'SCHEDULED'
          }));
        } catch {}
      }
      return { items: all };
    }), 10 * 60 * 1000);
  const items = [...base.items, ...manualScheduleItems()]
    .sort((a, b) => (a.airingAt ?? Infinity) - (b.airingAt ?? Infinity));
  return { provider: base.provider, items };
}
function relatedNewsFor(item) {
  const titles = [item.title?.romaji, item.title?.english].filter(Boolean).map(t => t.toLowerCase());
  return publishedNews(readNews())
    .filter(n => n.animeId === item.id || n.animeId === String(item.sourceId) ||
      n.tags.some(t => titles.includes(t.toLowerCase())))
    .sort((a, b) => b.createdAt - a.createdAt).slice(0, 6).map(lightNews);
}
async function getDetails(id, { forceTranslate = false } = {}) {
  const parsed = parseAnimeId(id);
  if (!parsed) { const e = new Error('هذا العمل غير موجود.'); e.status = 404; throw e; }
  const { src, num } = parsed;
  const result = await cached('details:' + id, () => withFallback('details',
    async () => {
      if (src !== 'al') throw new Error('not anilist id');
      const q = `query($id:Int){ Media(id:$id,type:ANIME){ ${MEDIA_FIELDS}
        characters(sort:ROLE,perPage:18){ edges{ role node{ id name{full native} image{large} favourites description(asHtml:false) }
          voiceActors(language:JAPANESE){ id name{full} image{large} } } }
        staff(perPage:10){ edges{ role node{ id name{full} image{large} } } }
        relations{ edges{ relationType node{ id title{romaji english} coverImage{large} format status } } }
        recommendations(sort:RATING_DESC,perPage:10){ edges{ node{ mediaRecommendation{ id title{romaji english} coverImage{large} averageScore format status } } } }
        externalLinks{ site url } } }`;
      const d = await anilist(q, { id: Number(num) });
      const m = d.Media; const base = normAniList(m);
      base.characters = (m.characters?.edges || []).map(e => ({
        id: e.node?.id ? `char-${e.node.id}` : null,
        role: e.role, name: e.node?.name?.full || '', native: e.node?.name?.native || '',
        image: e.node?.image?.large || '', favourites: e.node?.favourites || 0,
        description: cleanDescription(e.node?.description || ''),
        voices: (e.voiceActors || []).map(v => ({ id: v.id ? `staff-${v.id}` : null, name: v.name?.full || '', image: v.image?.large || '' })).filter(v => v.name),
        voice: e.voiceActors?.[0] ? { id: e.voiceActors[0].id ? `staff-${e.voiceActors[0].id}` : null, name: e.voiceActors[0].name?.full || '', image: e.voiceActors[0].image?.large || '' } : null
      }));
      const seenStaff = new Set();
      base.staff = (m.staff?.edges || []).map(e => ({ id: e.node?.id ? `staff-${e.node.id}` : null, role: e.role, name: e.node?.name?.full || '', image: e.node?.image?.large || '' }))
        .filter(x => { const k = (x.name + '|' + x.role).toLowerCase(); if (!x.name || seenStaff.has(k)) return false; seenStaff.add(k); return true; });
      base.relations = (m.relations?.edges || []).map(e => ({
        relation: e.relationType, id: `al-${e.node.id}`, title: e.node.title?.english || e.node.title?.romaji || '',
        cover: e.node.coverImage?.large || '', format: e.node.format, status: e.node.status
      }));
      base.recommendations = (m.recommendations?.edges || []).map(e => e.node?.mediaRecommendation).filter(Boolean).map(r => ({
        id: `al-${r.id}`, title: r.title?.english || r.title?.romaji || '',
        cover: r.coverImage?.large || '', score: r.averageScore ?? null, format: r.format, status: r.status
      }));
      base.externalLinks = m.externalLinks || [];
      return { item: base };
    },
    async () => {
      if (src !== 'jk') throw new Error('not jikan id');
      const [full, chars, recs] = await Promise.all([
        jikan(`/anime/${num}/full`), jikan(`/anime/${num}/characters`).catch(() => ({ data: [] })),
        jikan(`/anime/${num}/recommendations`).catch(() => ({ data: [] }))
      ]);
      const base = normJikan(full.data);
      base.characters = (chars.data || []).slice(0, 12).map(c => ({
        id: c.character?.mal_id ? `jk-char-${c.character.mal_id}` : null,
        role: c.role, name: c.character?.name || '', image: c.character?.images?.jpg?.image_url || '',
        description: cleanDescription(c.character?.about || ''),
        voice: (c.voice_actors || []).find(v => v.language === 'Japanese')
          ? { id: c.voice_actors.find(v => v.language === 'Japanese').person?.mal_id ? `jk-staff-${c.voice_actors.find(v => v.language === 'Japanese').person.mal_id}` : null, name: c.voice_actors.find(v => v.language === 'Japanese').person?.name || '', image: c.voice_actors.find(v => v.language === 'Japanese').person?.images?.jpg?.image_url || '' } : null
      }));
      base.staff = [];
      base.relations = (full.data.relations || []).flatMap(r => (r.entry || []).map(e => ({ relation: r.relation, id: `jk-${e.mal_id}`, title: e.name, cover: '', format: e.type })));
      base.recommendations = (recs.data || []).slice(0, 10).map(r => ({
        id: `jk-${r.entry?.mal_id}`, title: r.entry?.title || '',
        cover: r.entry?.images?.jpg?.image_url || '', score: null, format: null, status: null
      }));
      base.externalLinks = [];
      return { item: base };
    }), 30 * 60 * 1000);
  // related local news is fresh (not cached with upstream payload)
  /* Detail pages must never wait on translation: synopsis + up to 18
     character descriptions through the serial OPUS queue took minutes
     of skeleton. Return cached Arabic instantly, queue the rest at the
     front of the warm queue; the page polls and fills in place. */
  /* The forced member endpoint (POST /api/anime/:id/translate) is the one
     path allowed to wait: it translates synopsis + character bios now,
     inside the hourly budget and per-account rate limit enforced by the
     route. Plain detail reads stay cache/pending + background warm. */
  const item = await applyArabic({ ...result.item },
    { translate: forceTranslate, force: forceTranslate });
  const warmTexts = [];
  if (!forceTranslate && !item.descriptionAr && item.descriptionOriginal)
    warmTexts.push(item.descriptionOriginal);
  if (Array.isArray(item.characters)) {
    item.characters = await Promise.all(item.characters.map(async c => {
      if (forceTranslate && c.description) {
        const r = await translateText(c.description, { force: true });
        return { ...c, descriptionAr: r.ar, translationStatus: r.status };
      }
      const r = cachedAr(c.description);
      if (!r.ar && c.description) warmTexts.push(c.description);
      return { ...c, descriptionAr: r.ar, translationStatus: r.status };
    }));
  }
  if (!forceTranslate) scheduleWarmTexts(warmTexts);
  return { provider: result.provider, item: { ...item, relatedNews: relatedNewsFor(result.item) } };
}



/* ---------------- characters & team (public, enterable) ---------------- */
async function getCharacters(q = '') {
  const key = 'characters:' + q.toLowerCase();
  return cached(key, () => withFallback('characters',
    async () => {
      const query = q
        ? `query($q:String){ Page(page:1,perPage:24){ characters(search:$q,sort:SEARCH_MATCH){ id name{full native} image{large} favourites } } }`
        : `query{ Page(page:1,perPage:24){ characters(sort:FAVOURITES_DESC){ id name{full native} image{large} favourites } } }`;
      const d = await anilist(query, q ? { q } : {});
      return { items: (d.Page?.characters || []).map(normCharacter) };
    },
    async () => {
      const path = q ? `/characters?q=${encodeURIComponent(q)}&limit=24&order_by=favorites&sort=desc`
                     : '/top/characters?limit=24';
      const items = await jikanList(path, c => ({
        id: `jk-char-${c.mal_id}`, sourceId: c.mal_id, name: c.name || '', native: c.name_kanji || '',
        image: c.images?.jpg?.image_url || '', favourites: c.favorites || 0 }));
      if (!items.length) throw new Error('empty characters');
      return { items };
    },
    async () => {
      const j = await kitsu(`/characters?page[limit]=24&sort=-favoritesCount${q ? `&filter[name]=${encodeURIComponent(q)}` : ''}`);
      const items = (j.data || []).map(c => ({ id: `kt-char-${c.id}`, sourceId: c.id,
        name: c.attributes?.name || '', native: '',
        image: c.attributes?.image?.original || '', favourites: c.attributes?.favoritesCount || 0 }));
      if (!items.length) throw new Error('empty kitsu characters');
      return { items };
    }), 30 * 60 * 1000);
}
async function getCharacter(id) {
  const raw = String(id || '');
  if (!CHARACTER_ID_RE.test(raw)) { const e = new Error('الشخصية غير موجودة.'); e.status = 404; throw e; }
  const jk = raw.startsWith('jk-char-');
  const num = Number(raw.replace(/^(jk-)?char-/, ''));
  const result = await cached('character:' + raw, () => withFallback('character',
    async () => {
      if (jk) throw new Error('not anilist character');
      const q = `query($id:Int){ Character(id:$id){ id name{full native alternative} image{large} favourites description(asHtml:false)
        media(sort:POPULARITY_DESC,perPage:12){ edges{ characterRole voiceActorRoles(language:JAPANESE){ voiceActor{ id name{full} image{large} } } node{ id title{romaji english} coverImage{large} format status averageScore season seasonYear } } } } }`;
      const d = await anilist(q, { id: num });
      const c = d.Character; if (!c) throw new Error('not found');
      return { item: { id: `char-${c.id}`, sourceId: c.id, name: c.name?.full || '', native: c.name?.native || '',
        alternative: c.name?.alternative || [], image: c.image?.large || '', favourites: c.favourites || 0,
        description: cleanDescription(c.description || ''),
        media: (c.media?.edges || []).filter(e => e.node).map(e => ({ role: e.characterRole,
          id: `al-${e.node.id}`, title: e.node.title?.english || e.node.title?.romaji || '',
          cover: e.node.coverImage?.large || '', format: e.node.format, status: e.node.status,
          score: e.node.averageScore ?? null, season: e.node.season, seasonYear: e.node.seasonYear })),
        voiceActors: [...new Map((c.media?.edges || []).flatMap(e => (e.voiceActorRoles || []).map(r => r.voiceActor).filter(Boolean))
          .map(v => [v.name?.full || '', { id: v.id ? `staff-${v.id}` : null, name: v.name?.full || '', image: v.image?.large || '' }])).values()] } };
    },
    async () => {
      if (!jk) throw new Error('not jikan character');
      const j = await jikan(`/characters/${num}/full`);
      const c = j.data || {};
      const seen = new Set();
      return { item: { id: `jk-char-${c.mal_id}`, sourceId: c.mal_id, name: c.name || '', native: c.name_kanji || '',
        alternative: c.nicknames || [], image: c.images?.jpg?.image_url || '', favourites: c.favorites || 0,
        description: cleanDescription(c.about || ''),
        media: [...(c.anime || []).map(e => ({ role: e.role, id: `jk-${e.anime?.mal_id}`, title: e.anime?.title || '',
            cover: e.anime?.images?.jpg?.image_url || '', format: 'TV', status: null, score: null })),
          ...(c.manga || []).map(e => ({ role: e.role, id: null, title: e.manga?.title || '',
            cover: e.manga?.images?.jpg?.image_url || '', format: 'MANGA', status: null, score: null }))]
          .filter(m => m.title && !seen.has(m.title) && seen.add(m.title)).slice(0, 12),
        voiceActors: (c.voices || []).filter(v => v.language === 'Japanese')
          .map(v => ({ id: v.person?.mal_id ? `jk-staff-${v.person.mal_id}` : null, name: v.person?.name || '', image: v.person?.images?.jpg?.image_url || '' })) } };
    }), 30 * 60 * 1000);
  const item = { ...result.item };
  if (item.description) {
    const r = cachedAr(item.description);
    item.descriptionAr = r.ar; item.translationStatus = r.status;
    if (!r.ar) scheduleWarmTexts([item.description]);
  }
  return { provider: result.provider, item };
}
async function getStaff(id) {
  const raw = String(id || '');
  if (!STAFF_ID_RE.test(raw)) { const e = new Error('هذا الشخص غير موجود.'); e.status = 404; throw e; }
  const jk = raw.startsWith('jk-staff-');
  const num = Number(raw.replace(/^(jk-)?staff-/, ''));
  const result = await cached('staff:' + raw, () => withFallback('staff',
    async () => {
      if (jk) throw new Error('not anilist staff');
      const q = `query($id:Int){ Staff(id:$id){ id name{full native alternative} image{large} favourites description(asHtml:false) primaryOccupations
        characterMedia(sort:POPULARITY_DESC,perPage:12){ edges{ characterRole node{ id title{romaji english} coverImage{large} format status averageScore } } }
        staffMedia(sort:POPULARITY_DESC,perPage:12){ edges{ staffRole node{ id title{romaji english} coverImage{large} format status averageScore } } }
        characters(sort:FAVOURITES_DESC,perPage:12){ edges{ role node{ id name{full} image{large} favourites } } } } }`;
      const d = await anilist(q, { id: num });
      const st = d.Staff; if (!st) throw new Error('not found');
      const mediaOf = edges => (edges || []).filter(e => e.node).map(e => ({ role: e.characterRole || e.staffRole || '',
        id: `al-${e.node.id}`, title: e.node.title?.english || e.node.title?.romaji || '',
        cover: e.node.coverImage?.large || '', format: e.node.format, status: e.node.status,
        score: e.node.averageScore ?? null }));
      return { item: { id: `staff-${st.id}`, sourceId: st.id, name: st.name?.full || '', native: st.name?.native || '',
        alternative: st.name?.alternative || [], image: st.image?.large || '', favourites: st.favourites || 0,
        occupations: st.primaryOccupations || [],
        description: cleanDescription(st.description || ''),
        media: [...mediaOf(st.characterMedia?.edges), ...mediaOf(st.staffMedia?.edges)]
          .filter((m, i, a) => a.findIndex(x => x.id === m.id) === i).slice(0, 16),
        characters: (st.characters?.edges || []).filter(e => e.node).map(e => ({ id: `char-${e.node.id}`,
          role: e.role, name: e.node.name?.full || '', image: e.node.image?.large || '', favourites: e.node.favourites || 0 })) } };
    },
    async () => {
      if (!jk) throw new Error('not jikan staff');
      const j = await jikan(`/people/${num}/full`);
      const c = j.data || {};
      return { item: { id: `jk-staff-${c.mal_id}`, sourceId: c.mal_id, name: c.name || '',
        native: (c.alternate_names || [])[0] || '', alternative: c.alternate_names || [],
        image: c.images?.jpg?.image_url || '', favourites: c.favorites || 0, occupations: [],
        description: cleanDescription(c.about || ''),
        media: [...(c.voices || []).map(v => ({ role: v.role, id: v.anime?.mal_id ? `jk-${v.anime.mal_id}` : null,
            title: v.anime?.title || '', cover: v.anime?.images?.jpg?.image_url || '', format: 'TV', status: null, score: null })),
          ...(c.anime || []).map(v => ({ role: v.position, id: v.anime?.mal_id ? `jk-${v.anime.mal_id}` : null,
            title: v.anime?.title || '', cover: v.anime?.images?.jpg?.image_url || '', format: 'TV', status: null, score: null }))]
          .filter((m, i, a) => m.title && a.findIndex(x => x.title === m.title) === i).slice(0, 16),
        characters: (c.voices || []).filter(v => v.character?.mal_id).map(v => ({ id: `jk-char-${v.character.mal_id}`,
          role: v.role, name: v.character.name || '', image: v.character.images?.jpg?.image_url || '', favourites: 0 })) } };
    }), 30 * 60 * 1000);
  const item = { ...result.item };
  if (item.description) {
    const r = cachedAr(item.description);
    item.descriptionAr = r.ar; item.translationStatus = r.status;
    if (!r.ar) scheduleWarmTexts([item.description]);
  }
  return { provider: result.provider, item };
}
function teamPayload() {
  const rank = { admin: 0, editor: 1 };
  const members = store.users
    .filter(u => !u.banned && (u.role === 'admin' || u.role === 'editor'))
    .sort((a, b) => (rank[a.role] - rank[b.role]) || (a.createdAt - b.createdAt))
    .map(u => ({ ...publicUser(u), teamRole: u.role === 'admin' ? 'مشرف عام' : 'محرر' }));
  return { founder: { name: 'Musashi', role: 'مؤسس موساشي أنمي' }, members };
}

/* ---------------- accounts (real users, scrypt, server sessions) ---------------- */
const SMTP = { host: process.env.SMTP_HOST || '', port: Number(process.env.SMTP_PORT || 587),
  secure: process.env.SMTP_SECURE === '1' || process.env.SMTP_SECURE === 'true'
    || Number(process.env.SMTP_PORT || 587) === 465,
  user: process.env.SMTP_USER || '', pass: (process.env.SMTP_PASS || '').replace(/\s+/g, ''),
  from: process.env.MAIL_FROM || process.env.SMTP_USER || '' };
const smtpConfigured = () => !!(SMTP.host && SMTP.user && SMTP.pass);
/* Last delivery outcome for the admin health indicator. Reply codes only —
   never credentials, addresses in full, or message content/codes. */
let lastMailResult = { at: 0, ok: null, stage: 'never', code: '' };
function mailLog(stage, replyLine) {
  const code = /^\d{3}/.test(String(replyLine || '')) ? String(replyLine).slice(0, 3) : '';
  lastMailResult = { at: Date.now(), ok: stage === 'sent', stage, code };
  console.warn(`[anime-mail] ${stage}${code ? ' smtp=' + code : ''} host=${SMTP.host || '-'} port=${SMTP.port} secure=${SMTP.secure}`);
}
/* Admin-facing SMTP health: configured/host/port/secure + last outcome.
   Never credentials or full addresses. */
function mailHealth() {
  return { configured: smtpConfigured(), host: SMTP.host || null, port: SMTP.port,
    secure: SMTP.secure, fromSet: !!SMTP.from, last: lastMailResult };
}
/* Pending (unverified) registrations must not squat an email forever:
   an expired-code pending account can be replaced by a fresh registration,
   and pending accounts older than 7 days are cleaned automatically. */
const PENDING_MAX_MS = 7 * 86400e3;
function pendingExpired(u, now = Date.now()) {
  return u && u.emailVerified === false && (!u.verify || !u.verify.exp || u.verify.exp < now);
}
function cleanupStalePending(now = Date.now()) {
  const stale = store.users.filter(u => u.emailVerified === false
    && (Number(u.createdAt) || 0) < now - PENDING_MAX_MS);
  for (const u of stale) { deleteMediaFile(u.avatar); deleteMediaFile(u.cover); purgeUserRefs(u.id); }
  if (stale.length) {
    const ids = new Set(stale.map(u => u.id));
    store.users = store.users.filter(u => !ids.has(u.id));
    saveStore();
  }
  return stale.length;
}
const authHits = new Map();
function authRate(ip, email) {
  const key = ip + '|' + email, now = Date.now();
  const a = (authHits.get(key) || []).filter(t => now - t < 10 * 60_000);
  a.push(now); authHits.set(key, a);
  return a.length > 12;
}
const sha256 = s => crypto.createHash('sha256').update(String(s)).digest('hex');
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, hash: crypto.scryptSync(String(pw), salt, 64).toString('hex') };
}
function verifyPassword(pw, u) {
  if (!u?.passHash || !u?.salt) return false;
  const h = crypto.scryptSync(String(pw || ''), u.salt, 64);
  const b = Buffer.from(u.passHash, 'hex');
  return h.length === b.length && crypto.timingSafeEqual(h, b);
}
const passwordOk = pw => typeof pw === 'string' && pw.length >= 8 && /[A-Za-z\u0600-\u06FF]/.test(pw) && /\d/.test(pw);
const USERNAME_RE = /^[A-Za-z0-9_.-]{3,30}$/;
const followersOf = userId => store.users.filter(u => (u.following || []).includes(userId));
function publicUser(u, self = false) {
  if (!u) return null;
  const out = { id: u.id, name: u.name, username: u.username || '', bio: u.bio || '',
    avatar: u.avatar || '', cover: u.cover || '', role: u.role || 'member',
    banned: !!u.banned, createdAt: u.createdAt,
    privacy: sanitizePrivacy(u.privacy),
    followingCount: (u.following || []).length,
    followersCount: followersOf(u.id).length };
  if (self) { out.emailVerified = u.emailVerified !== false; out.email = u.email; out.library = u.library || {}; out.savedNews = u.savedNews || {};
    out.following = [...(u.following || [])]; }
  return out;
}

/* ---------------- notifications ---------------- */
function notify(userId, type, title, body, href, dedupeKey = '') {
  if (!userId) return null;
  const target = store.users.find(u => u.id === userId);
  if (!target || target.banned) return null;
  if (dedupeKey && store.notifications.some(n => n.userId === userId && n.dedupeKey === dedupeKey)) return null;
  const item = normalizeNotification({ id: crypto.randomUUID(), userId, type, title, body, href,
    read: false, createdAt: Date.now(), dedupeKey: dedupeKey || undefined });
  store.notifications.push(item);
  // bound growth: keep newest 200 per user
  const mine = store.notifications.filter(n => n.userId === userId);
  if (mine.length > 200) {
    const drop = new Set(mine.slice(0, mine.length - 200).map(n => n.id));
    store.notifications = store.notifications.filter(n => !drop.has(n.id));
  }
  return item;
}
function notifyAll(type, title, body, href) {
  let sent = 0;
  for (const u of store.users) if (!u.banned && notify(u.id, type, title, body, href)) sent++;
  return sent;
}
const commentHref = c => c.targetType === 'anime'
  ? `#/anime/${encodeURIComponent(c.targetId)}` : `#/news/${encodeURIComponent(c.targetId)}`;
/* Announce a news/article exactly when it becomes actually published (once per publish). */
function maybeNotifyNews(item) {
  if (!isPublished(item) || item.notifiedAt) return false;
  notifyAll('news', item.title, item.summary || (item.type === 'article' ? 'مقال جديد على MUSASHI ANIME' : 'خبر جديد على MUSASHI ANIME'),
    `#/news/${encodeURIComponent(item.id)}`);
  // @username mentions: mentioned user gets a dedicated notification (deduped)
  const mentioned = new Set([...`${item.title} ${item.body}`.matchAll(/@([A-Za-z0-9_.-]{3,30})/g)]
    .map(m => m[1].toLowerCase()));
  for (const name of mentioned) {
    const u = store.users.find(x => (x.username || '').toLowerCase() === name);
    if (u && u.id !== item.authorId)
      notify(u.id, 'mention', 'ذُكرت في خبر', `${item.author || 'Musashi'} ذكرك في: ${item.title}`,
        `#/news/${encodeURIComponent(item.id)}`, `mention:${item.id}:${u.id}`);
  }
  item.notifiedAt = Date.now();
  return true;
}
/* Scheduled items go live by the clock: announce them on first read after publishAt. */
function sweepScheduledNews() {
  const list = readNews();
  let changed = false;
  for (const item of list) if (maybeNotifyNews(item)) changed = true;
  if (changed) { writeNews(list); saveStore(); }
  return changed;
}
function publicComment(c, viewer = null, admin = false) {
  const { reports, likes, likeNotified, ...rest } = normalizeComment(c);
  const author = rest.userId ? (store.users || []).find(x => x.id === rest.userId) : null;
  const out = { ...rest, authorRole: author && !author.banned ? (author.role || 'member') : 'member', likeCount: likes.length,
    likedByMe: !!(viewer && likes.includes(viewer.id)), reportCount: reports.length };
  if (admin) { out.likes = likes; out.reports = reports; out.likeNotified = likeNotified; }
  return out;
}
function newSession(u) {
  const token = crypto.randomBytes(32).toString('hex');
  u.sessions = (u.sessions || []).filter(s => s.exp > Date.now()).slice(-9);
  u.sessions.push({ tokenHash: sha256(token), exp: Date.now() + 30 * 86400e3, createdAt: Date.now() });
  return token;
}
function sessionCookie(req, token, clear = false) {
  const secure = req.headers['x-forwarded-proto'] === 'https';
  return `man_session=${clear ? '' : token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${clear ? 0 : 30 * 86400}${secure ? '; Secure' : ''}`;
}
function sendJsonCookie(res, code, obj, cookie) {
  sendBody(res, code, Buffer.from(JSON.stringify(obj)),
    { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
      ...(cookie ? { 'Set-Cookie': cookie } : {}) });
}
function authUser(req) {
  let token = '';
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) token = auth.slice(7);
  if (!token) {
    const m = /(?:^|;\s*)man_session=([^;]+)/.exec(req.headers.cookie || '');
    if (m) token = safeDecode(m[1]);
  }
  if (!token) return null;
  const th = sha256(token), now = Date.now();
  return promoteOwner(store.users.find(u => u.emailVerified !== false && (u.sessions || []).some(s => s.tokenHash === th && s.exp > now)) || null);
}
function sanitizeLibrary(lib) {
  const out = {};
  if (!isPlainObject(lib)) return out;
  const now = Date.now();
  for (const [rawId, v] of Object.entries(lib).slice(0, 2000)) {
    const id = clean(rawId, 80);
    // only real work ids (or a legacy bare numeric id) — no invented keys
    if (!ANIME_ID_RE.test(id) && !/^[1-9]\d{0,9}$/.test(id)) continue;
    if (!isPlainObject(v)) continue;
    const status = ['watching','planned','completed','dropped'].includes(v.status) ? v.status : 'planned';
    const episodes = clampInt(v.episodes, 0, 10000);     // total episodes, 0 = unknown
    // progress can never exceed the declared total (when known)
    let progress = clampInt(v.progress, 0, episodes > 0 ? episodes : 10000);
    if (status === 'completed' && episodes > 0) progress = episodes;
    const airingAt = Number(v.nextAiring?.airingAt) || 0;
    out[id] = {
      status,
      rating: Math.max(0, Math.min(5, Number(v.rating) || 0)), fav: !!v.fav,
      title: clean(v.title, 300), cover: cleanUrl(v.cover),
      progress, episodes,
      genres: (Array.isArray(v.genres) ? v.genres : []).map(g => clean(g, 40)).filter(Boolean).slice(0, 8),
      duration: clampInt(v.duration, 0, 600),            // minutes per episode
      nextAiring: airingAt > now / 1000 - 7 * 86400 && airingAt < now / 1000 + 2 * 365 * 86400
        ? { episode: v.nextAiring.episode == null ? null : clampInt(v.nextAiring.episode, 0, 10000), airingAt } : null,
      // timestamps are never trusted into the future (merge-order abuse)
      addedAt: Math.min(Number(v.addedAt) || now, now),
      updatedAt: Math.min(Number(v.updatedAt) || Number(v.addedAt) || now, now)
    };
  }
  return out;
}
function sanitizeSaved(saved) {
  const out = {};
  if (!isPlainObject(saved)) return out;
  for (const [rawId, v] of Object.entries(saved).slice(0, 2000)) {
    const id = clean(rawId, 80);
    if (!id || BAD_KEYS.has(id) || !isPlainObject(v)) continue;
    out[id] = { title: clean(v.title, 300), image: cleanUrl(v.image),
      category: clean(v.category, 40), type: v.type === 'article' ? 'article' : 'news',
      savedAt: Number(v.savedAt) || Date.now() };
  }
  return out;
}
function mergeLibrary(serverLib, clientLib) {
  const out = sanitizeLibrary(serverLib);
  for (const [id, v] of Object.entries(sanitizeLibrary(clientLib))) {
    const cur = out[id];
    if (!cur) { out[id] = v; continue; }
    const newer = (v.updatedAt || 0) >= (cur.updatedAt || 0) ? v : cur;
    const older = newer === v ? cur : v;
    out[id] = { ...newer, fav: !!(cur.fav || v.fav),
      rating: newer.rating || older.rating || 0,
      progress: Math.max(cur.progress || 0, v.progress || 0), // never lose the higher progress
      episodes: Math.max(cur.episodes || 0, v.episodes || 0),
      genres: newer.genres?.length ? newer.genres : (older.genres || []),
      duration: newer.duration || older.duration || 0,
      title: newer.title || older.title, cover: newer.cover || older.cover,
      nextAiring: newer.nextAiring || older.nextAiring || null,
      addedAt: Math.min(cur.addedAt || v.addedAt, v.addedAt || cur.addedAt) };
    if (out[id].episodes > 0) out[id].progress = Math.min(out[id].progress, out[id].episodes);
  }
  return out;
}
function mergeSaved(a, b) {
  const out = sanitizeSaved(a);
  for (const [id, v] of Object.entries(sanitizeSaved(b))) if (!out[id]) out[id] = v;
  return out;
}
async function sendMail(to, subject, text) {
  if (!smtpConfigured()) { mailLog('not-configured', ''); return false; }
  const net = await import('node:net'); const tls = await import('node:tls');
  const fromAddr = (/<([^>]+)>/.exec(SMTP.from) || [])[1] || SMTP.user;
  let sock = SMTP.secure
    ? tls.connect({ host: SMTP.host, port: SMTP.port, servername: SMTP.host })
    : net.connect({ host: SMTP.host, port: SMTP.port });
  let buf = ''; const waiters = [];
  const attach = sk => { sk.on('data', d => { buf += d.toString();
    let i; while ((i = buf.indexOf('\r\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 2);
      if (/^\d{3} /.test(line) && waiters.length) waiters.shift()(line); } });
    sk.on('error', () => { while (waiters.length) waiters.shift()('599 error'); }); };
  attach(sock);
  const reply = () => new Promise(r => { const t = setTimeout(() => r('599 timeout'), 12000);
    waiters.push(l => { clearTimeout(t); r(l); }); });
  const cmd = async c => { sock.write(c + '\r\n'); return reply(); };
  const ok = l => /^[23]/.test(l);
  const step = async (stage, c) => { const r = await cmd(c); if (!ok(r)) mailLog(stage, r); return r; };
  try {
    const greet = await reply();
    if (!ok(greet)) { mailLog('greeting', greet); return false; }
    let ehlo = await cmd('EHLO musashi-anime');
    if (!SMTP.secure) {
      const r = await cmd('STARTTLS');
      if (!ok(r)) { mailLog('starttls', r); return false; } // never AUTH in plaintext
      if (ok(r)) {
        const plain = sock; plain.removeAllListeners('data'); buf = '';
        sock = tls.connect({ socket: plain, servername: SMTP.host });
        await new Promise((res, rej) => { sock.once('secureConnect', res); sock.once('error', rej); });
        attach(sock); ehlo = await cmd('EHLO musashi-anime');
      }
    }
    if (!ok(await step('auth', 'AUTH LOGIN'))) return false;
    if (!ok(await step('auth-user', Buffer.from(SMTP.user).toString('base64')))) return false;
    if (!ok(await step('auth-pass', Buffer.from(SMTP.pass).toString('base64')))) return false;
    if (!ok(await step('mail-from', `MAIL FROM:<${fromAddr}>`))) return false;
    if (!ok(await step('rcpt', `RCPT TO:<${to}>`))) return false;
    const dataR = await cmd('DATA');
    if (!/^3/.test(dataR)) { mailLog('data', dataR); return false; }
    const fromName = (SMTP.from.replace(/<[^>]*>/, '').trim() || 'Musashi');
    const fromHeader = /^\x20-\x7e*$/.test(fromName) ? `${fromName} <${fromAddr}>`
      : `=?UTF-8?B?${Buffer.from(fromName).toString('base64')}?= <${fromAddr}>`;
    const msgId = `<${crypto.randomBytes(12).toString('hex')}@${(fromAddr.split('@')[1] || 'musashi.local')}>`;
    const body64 = Buffer.from(String(text), 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n');
    const msg = `From: ${fromHeader}\r\nTo: ${to}\r\nSubject: =?UTF-8?B?${Buffer.from(subject).toString('base64')}?=` +
      `\r\nDate: ${new Date().toUTCString()}\r\nMessage-ID: ${msgId}\r\nMIME-Version: 1.0` +
      `\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${body64}\r\n.`;
    const sentR = await cmd(msg);
    if (!ok(sentR)) { mailLog('send', sentR); return false; }
    mailLog('sent', sentR);
    await cmd('QUIT'); return true;
  } catch (e) { mailLog('error:' + (e?.code || 'unknown'), ''); return false; }
  finally { try { sock.destroy(); } catch {} }
}
const VERIFY_TTL = 30 * 60_000, VERIFY_RESEND_MS = 60_000;
async function issueVerifyCode(user) {
  const code = String(crypto.randomInt(100000, 1000000));
  user.verify = { codeHash: sha256(code), exp: Date.now() + VERIFY_TTL, attempts: 0, sentAt: Date.now() };
  saveStore();
  if (smtpConfigured()) {
    const sent = await sendMail(user.email, 'رمز تأكيد البريد — MUSASHI ANIME',
      `مرحبًا ${user.name}،\nرمز تأكيد بريدك في موساشي أنمي: ${code}\nينتهي خلال 30 دقيقة. إن لم تنشئ هذا الحساب تجاهل الرسالة.`);
    return sent ? { ok: true } : { ok: false, status: 502, error: 'mail_failed', message: 'تعذّر إرسال رمز التأكيد الآن، حاول إعادة الإرسال بعد قليل.' };
  }
  if (process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test')
    return { ok: true, devCode: code };
  return { ok: false, status: 503, error: 'smtp_not_configured', message: 'إرسال البريد غير مهيأ على هذا الموقع بعد، لا يمكن تأكيد الحساب الآن. تواصل مع الإدارة.' };
}
function deleteMediaFile(url) {
  if (!url || !url.startsWith('/media/')) return;
  const name = path.basename(url);
  if (/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) { try { fs.unlinkSync(path.join(MEDIA_DIR, name)); } catch {} }
}

/* ---------------- admin auth ---------------- */
function isAdmin(req) {
  if (!ADMIN_TOKEN) return false;
  const given = req.headers['x-admin-token'] || '';
  const a = Buffer.from(String(given)), b = Buffer.from(ADMIN_TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function requireAdmin(req, res) {
  if (!ADMIN_TOKEN) { sendJson(res, 503, { error: 'admin_not_configured' }); return false; }
  if (!isAdmin(req)) { sendJson(res, 401, { error: 'unauthorized' }); return false; }
  return true;
}
/* Owner bootstrap: the account whose email matches ANIME_ADMIN_EMAIL (set in
   hosting .env only) is promoted to admin on login/session use, so the owner
   can appoint editors from the UI. No email is hard-coded. */
const ANIME_ADMIN_EMAIL = String(process.env.ANIME_ADMIN_EMAIL || '').trim().toLowerCase();
function promoteOwner(u) {
  if (u && ANIME_ADMIN_EMAIL && String(u.email || '').toLowerCase() === ANIME_ADMIN_EMAIL
      && u.emailVerified !== false && u.role !== 'admin') {
    u.role = 'admin'; saveStore();
    console.log('[anime-admin] owner account promoted to admin via ANIME_ADMIN_EMAIL');
  }
  return u;
}
/* Publishing: owner token, or a verified editor/admin account. Members cannot. */
function publisher(req) {
  if (isAdmin(req)) return { admin: true, user: null };
  const u = authUser(req);
  if (u && !u.banned && u.emailVerified !== false && (u.role === 'editor' || u.role === 'admin'))
    return { admin: u.role === 'admin', user: u };
  return null;
}
const canModerateNews = (pub, item) => !!pub && (pub.admin || (pub.user && item.authorId && item.authorId === pub.user.id));

/* ---------------- Anastasia optional adapter ---------------- */
async function anastasiaNews() {
  if (!ANASTASIA_BASE) return { enabled: false, items: [] };
  // Only an official/authorized endpoint configured by the site owner.
  const j = await fetchJson(`${ANASTASIA_BASE}/news`, {
    headers: { Accept: 'application/json', ...(ANASTASIA_KEY ? { Authorization: `Bearer ${ANASTASIA_KEY}` } : {}) }
  });
  const items = Array.isArray(j) ? j : (j.items || j.data || []);
  return { enabled: true, items };
}

/* ---------------- admin collections ---------------- */
// field spec: [maxLen, kind] kind: str | url | bool | num | tags
const COLLECTIONS = {
  featured: { animeId: [60, 'str'], title: [300, 'str'], cover: [600, 'url'], banner: [600, 'url'], note: [300, 'str'], active: [0, 'bool'] },
  announcements: { text: [300, 'str'], link: [600, 'url'], level: [20, 'str'], active: [0, 'bool'] },
  ads: { title: [200, 'str'], image: [600, 'url'], link: [600, 'url'], active: [0, 'bool'] },
  media: { name: [200, 'str'], url: [600, 'url'], mime: [60, 'str'], size: [0, 'num'] },
  categories: { name: [80, 'str'], slug: [60, 'str'], kind: [20, 'str'] },
  manualEpisodes: { animeId: [60, 'str'], title: [300, 'str'], episode: [0, 'num'], airingAt: [40, 'str'], image: [600, 'url'], note: [300, 'str'] }
};
const COLLECTION_REQUIRED = {
  featured: ['title'], announcements: ['text'], ads: ['title'], media: ['url'],
  categories: ['name'], manualEpisodes: ['title', 'airingAt']
};
function sanitizeRecord(name, b, existing = {}) {
  const spec = COLLECTIONS[name];
  const out = { ...existing };
  for (const [field, [max, kind]] of Object.entries(spec)) {
    if (b[field] === undefined) continue;
    if (kind === 'bool') out[field] = !!b[field];
    else if (kind === 'num') out[field] = Number(b[field]) || 0;
    else if (kind === 'url') out[field] = cleanUrl(b[field], max);
    else out[field] = clean(b[field], max);
  }
  if (name === 'ads' || name === 'announcements' || name === 'featured') {
    if (out.active === undefined) out.active = true;
  }
  if (name === 'categories') {
    if (!out.slug) out.slug = clean(out.name, 60).toLowerCase().replace(/\s+/g, '-');
    if (!out.kind) out.kind = 'news';
  }
  out.updatedAt = Date.now();
  return out;
}
function siteConfig() {
  const builtin = [
    ...NEWS_CATEGORIES.map(slug => ({ slug, name: CATEGORY_LABELS[slug], kind: 'news', builtin: true })),
    ...ARTICLE_CATEGORIES.map(slug => ({ slug, name: CATEGORY_LABELS[slug], kind: 'article', builtin: true }))
  ];
  return {
    ads: store.ads.filter(a => a.active !== false),
    announcements: store.announcements.filter(a => a.active !== false),
    featured: store.featured.filter(f => f.active !== false),
    categories: [...builtin, ...store.categories.map(c => ({ ...c, builtin: false }))],
    manualEpisodes: store.manualEpisodes
  };
}
function visitsByDayLast30() {
  const out = {};
  for (const day of Object.keys(store.visitsByDay || {}).sort().slice(-30)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) out[day] = Math.max(0, Number(store.visitsByDay[day]) || 0);
  }
  return out;
}
function adminOverview() {
  const news = readNews();
  const reported = store.comments.filter(c => (c.reports || []).length);
  return {
    visits: store.visits, pathVisits: store.pathVisits, visitsByDay: visitsByDayLast30(),
    news: {
      count: news.length,
      published: news.filter(n => isPublished(n)).length,
      drafts: news.filter(n => n.status === 'draft').length,
      scheduled: news.filter(n => n.status !== 'draft' && n.publishAt && n.publishAt > Date.now()).length,
      articles: news.filter(n => n.type === 'article').length,
      totalViews: news.reduce((s, n) => s + n.views, 0),
      topViewed: [...news].sort((a, b) => b.views - a.views).slice(0, 5).map(lightNews)
    },
    comments: store.comments.length,
    users: store.users.length,
    counts: {
      users: store.users.length, comments: store.comments.length,
      notifications: store.notifications.length,
      unreadNotifications: store.notifications.filter(n => !n.read).length,
      customLists: store.customLists.length,
      commentReports: reported.reduce((s, c) => s + c.reports.length, 0),
      reportedComments: reported.length,
      hiddenComments: store.comments.filter(c => c.hidden).length
    },
    mail: { configured: smtpConfigured(), host: SMTP.host || null, port: SMTP.port, secure: SMTP.secure,
      fromSet: !!SMTP.from, last: lastMailResult },
    collections: Object.fromEntries(Object.keys(COLLECTIONS).map(k => [k, store[k].length]))
  };
}

/* ---------------- backup export / import ---------------- */
function backupPayload() {
  const users = store.users.map(u => {
    const { passHash, salt, sessions, reset, verify, ...rest } = u; // never export secrets
    return { ...rest, privacy: sanitizePrivacy(u.privacy), following: [...(u.following || [])] };
  });
  return {
    version: '2.3.0', exportedAt: new Date().toISOString(),
    store: {
      visits: store.visits, pathVisits: store.pathVisits, visitsByDay: visitsByDayLast30(),
      comments: store.comments.map(c => publicComment(c, null, true)),
      users, notifications: store.notifications, customLists: store.customLists,
      featured: store.featured, announcements: store.announcements, ads: store.ads,
      media: store.media, categories: store.categories, manualEpisodes: store.manualEpisodes
    },
    news: readNews(),
    translations: {
      entries: translations.entries,
      overrides: translations.overrides
    }
  };
}
function sanitizeImportedUser(raw) {
  if (!isPlainObject(raw)) return null;
  const email = clean(raw.email, 200).toLowerCase();
  const id = clean(raw.id, 80) || crypto.randomUUID();
  if (!email && !raw.id) return null;
  // Credentials/sessions are NEVER taken from an import file.
  return {
    id, name: clean(raw.name, 80) || 'مستخدم', username: USERNAME_RE.test(clean(raw.username, 30)) ? clean(raw.username, 30) : '',
    bio: clean(raw.bio, 300), email, avatar: cleanUrl(raw.avatar), cover: cleanUrl(raw.cover),
    role: ['member', 'editor', 'admin'].includes(raw.role) ? raw.role : 'member',
    banned: !!raw.banned, privacy: sanitizePrivacy(raw.privacy),
    following: Array.isArray(raw.following) ? [...new Set(raw.following.map(x => clean(x, 80)).filter(Boolean))].slice(0, 5000) : [],
    library: sanitizeLibrary(raw.library), savedNews: sanitizeSaved(raw.savedNews),
    sessions: [], emailVerified: raw.emailVerified !== false, createdAt: Number(raw.createdAt) || Date.now(), updatedAt: Date.now()
  };
}
function importBackup(b) {
  const src = isPlainObject(b?.store) ? b : (isPlainObject(b) && (b.comments || b.users || b.news) ? { store: b, news: b.news } : null);
  if (!src || !isPlainObject(src.store)) return null;
  const s = src.store;
  for (const k of STORE_ARRAY_KEYS) if (s[k] !== undefined && !Array.isArray(s[k])) return null;
  if (src.news !== undefined && !Array.isArray(src.news)) return null;
  const next = EMPTY_STORE();
  next.visits = Math.max(0, Number(s.visits) || 0);
  if (isPlainObject(s.pathVisits)) for (const [k, v] of Object.entries(s.pathVisits).slice(0, 500)) {
    const key = clean(k, 200); if (key && !BAD_KEYS.has(key)) next.pathVisits[key] = Math.max(0, Number(v) || 0);
  }
  if (isPlainObject(s.visitsByDay)) for (const [k, v] of Object.entries(s.visitsByDay)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(k)) next.visitsByDay[k] = Math.max(0, Number(v) || 0);
  }
  next.comments = (s.comments || []).slice(0, 20000).map(normalizeComment).filter(Boolean);
  next.notifications = (s.notifications || []).slice(0, 20000).map(normalizeNotification).filter(Boolean);
  next.customLists = (s.customLists || []).slice(0, 5000).map(normalizeCustomList).filter(Boolean);
  for (const name of Object.keys(COLLECTIONS)) {
    next[name] = (s[name] || []).slice(0, 2000).filter(isPlainObject).map(r => {
      const rec = sanitizeRecord(name, r, { id: clean(r.id, 80) || crypto.randomUUID(), createdAt: Number(r.createdAt) || Date.now() });
      rec.updatedAt = Number(r.updatedAt) || rec.updatedAt;
      return rec;
    });
  }
  /* Accounts: imported profiles win, but credentials + live sessions always come
     from the current store (matched by id, else email). Current accounts absent
     from the backup are preserved so nobody is locked out by an import. */
  const currentById = new Map(store.users.map(u => [u.id, u]));
  const currentByEmail = new Map(store.users.map(u => [(u.email || '').toLowerCase(), u]));
  const seen = new Set();
  if (Array.isArray(s.users)) {
    for (const raw of s.users.slice(0, 5000)) {
      const u = sanitizeImportedUser(raw);
      if (!u || seen.has(u.id)) continue;
      seen.add(u.id);
      const cur = currentById.get(u.id) || (u.email ? currentByEmail.get(u.email) : null);
      if (cur) { u.id = cur.id; seen.add(cur.id);
        u.passHash = cur.passHash; u.salt = cur.salt; u.sessions = cur.sessions || [];
        if (cur.reset) u.reset = cur.reset; if (cur.verify) u.verify = cur.verify; u.emailVerified = cur.emailVerified !== false; }
      next.users.push(u);
    }
  }
  for (const cur of store.users) if (!seen.has(cur.id)) next.users.push(cur);
  const news = Array.isArray(src.news) ? src.news.slice(0, 5000).filter(isPlainObject).map(normalizeNews) : null;
  store = next; ensureStoreShape(); saveStore();
  if (news) writeNews(news);
  if (isPlainObject(b?.translations)) {
    const entries = {}, overrides = {};
    if (isPlainObject(b.translations.entries)) {
      for (const [k, v] of Object.entries(b.translations.entries).slice(0, 5000)) {
        if (/^[a-f0-9]{64}$/.test(k) && isPlainObject(v) && clean(v.ar, 6000)) {
          entries[k] = { ar: clean(v.ar, 6000), updatedAt: Number(v.updatedAt) || Date.now() };
        }
      }
    }
    if (isPlainObject(b.translations.overrides)) {
      for (const [k, v] of Object.entries(b.translations.overrides).slice(0, 5000)) {
        const id = clean(k, 80);
        if (id && !BAD_KEYS.has(id) && isPlainObject(v)) {
          overrides[id] = { titleAr: clean(v.titleAr, 300), descriptionAr: clean(v.descriptionAr, 6000), updatedAt: Number(v.updatedAt) || Date.now() };
        }
      }
    }
    translations = { entries, overrides, meta: translations.meta || {} };
    saveTranslations();
  }
  return { news: news ? news.length : readNews().length, users: store.users.length,
    comments: store.comments.length, notifications: store.notifications.length, customLists: store.customLists.length,
    translations: Object.keys(translations.entries).length, overrides: Object.keys(translations.overrides).length };
}
function purgeUserRefs(userId) {
  store.notifications = store.notifications.filter(n => n.userId !== userId);
  store.customLists = store.customLists.filter(l => l.userId !== userId);
  for (const u of store.users) u.following = (u.following || []).filter(id => id !== userId);
}

/* ---------------- HTTP ---------------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon' };
/* CSP: inline scripts/handlers are gone from the frontend (delegated
   listeners + data attributes), so script-src is 'self' only. Residual:
   templates still use inline style *attributes* (layout widths etc.), so
   style-src-attr keeps 'unsafe-inline'; style *elements* are locked to
   'self'/Google Fonts via style-src-elem. style-src stays as the fallback
   for older browsers without -elem/-attr support. */
const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "style-src-elem 'self' https://fonts.googleapis.com",
    "style-src-attr 'unsafe-inline'",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' https: data: blob:",
    "media-src 'self' https: data: blob:",
    "connect-src 'self'",
    "frame-src https://www.youtube-nocookie.com https://www.youtube.com",
    "worker-src 'self'", "manifest-src 'self'",
    "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'self'"
  ].join('; '),
  'X-Frame-Options': 'SAMEORIGIN',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin'
};
/* gzip for JSON/text payloads (home was ~290KB uncompressed = slow on
   mobile). Only when the client accepts it and the body is worth it. */
const gzCache = new Map(); // sha1(body) -> gzipped buffer (bounded)
function sendBody(res, code, buf, headers) {
  const req = res.__req;
  const accept = String(req?.headers?.['accept-encoding'] || '');
  const headOnly = req?.method === 'HEAD';
  if (!headOnly && buf.length > 1024 && /\bgzip\b/.test(accept)) {
    /* gzipSync on every request (336KB home, 289KB app.js) burned the
       same single CPU OPUS translation needs. Cache by content hash:
       static assets and repeated catalog payloads compress once. */
    const key = crypto.createHash('sha1').update(buf).digest('hex');
    let gz = gzCache.get(key);
    if (!gz) {
      gz = zlib.gzipSync(buf, { level: 5 });
      if (gzCache.size >= 48) gzCache.delete(gzCache.keys().next().value);
      gzCache.set(key, gz);
    }
    if (gz.length < buf.length) {
      res.writeHead(code, { ...headers, ...SECURITY_HEADERS,
        'Content-Encoding': 'gzip', 'Content-Length': gz.length, Vary: 'Accept-Encoding' });
      return res.end(gz);
    }
  }
  res.writeHead(code, { ...headers, ...SECURITY_HEADERS,
    'Content-Length': buf.length, Vary: 'Accept-Encoding' });
  return res.end(headOnly ? undefined : buf);
}
/* opts.publicCache (seconds): short shared cache for public catalog GETs
   only. Everything else (auth/admin/user data) stays no-store. */
function sendJson(res, code, obj, opts = {}) {
  const cache = opts.publicCache && code === 200
    ? `public, max-age=${opts.publicCache}, stale-while-revalidate=300`
    : 'no-store';
  sendBody(res, code, Buffer.from(JSON.stringify(obj)),
    { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache });
}
const PUBLIC_SOURCE = {
  anilist: 'catalog', jikan: 'catalog', kitsu: 'catalog',
  'anilist-airing': 'airing', 'anilist-updated': 'updated', 'jikan-airing': 'airing',
};
function hidePublicCatalogMeta(value) {
  if (Array.isArray(value)) return value.map(hidePublicCatalogMeta);
  if (!value || typeof value !== 'object') return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (k === 'provider') continue;
    if (k === 'source' && typeof v === 'string' && PUBLIC_SOURCE[v]) out[k] = PUBLIC_SOURCE[v];
    else out[k] = hidePublicCatalogMeta(v);
  }
  return out;
}
function sendPublicCatalog(res, code, obj, opts = {}) {
  return sendJson(res, code, hidePublicCatalogMeta(obj), opts);
}
function sendText(res, code, body, contentType, extra = {}) {
  sendBody(res, code, Buffer.from(String(body)), { 'Content-Type': contentType, ...extra });
}
function requestOrigin(req) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  if (!/^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(host)) return `http://localhost:${PORT}`;
  return `${proto === 'https' ? 'https' : 'http'}://${host}`;
}
/* CSRF: cookie-authenticated mutations must be same-origin. Bearer and
   x-admin-token are custom headers a cross-site form/fetch cannot set
   silently, so they are exempt (API clients keep working). Host comparison
   uses x-forwarded-host first (the bot proxy rewrites Host to the internal
   port but forwards the public host); scheme is not compared because TLS
   may terminate upstream without x-forwarded-proto. Requests with no
   Origin/Referer/Sec-Fetch-Site at all are non-browser clients and pass —
   browsers always send at least one of them on a mutation. */
function csrfOk(req) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;
  if ((req.headers.authorization || '').startsWith('Bearer ')) return true;
  if (req.headers['x-admin-token']) return true;
  const sfs = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (sfs && sfs !== 'same-origin' && sfs !== 'none') return false;
  const hosts = [req.headers['x-forwarded-host'], req.headers.host]
    .map(h => String(h || '').split(',')[0].trim().toLowerCase()).filter(Boolean);
  for (const raw of [req.headers.origin, req.headers.referer]) {
    if (!raw) continue;
    let host = '';
    try { host = new URL(String(raw)).host.toLowerCase(); } catch { return false; }
    if (!hosts.includes(host)) return false;
    return true; // first present header decides
  }
  return true;
}
/* View/visit dedupe: one count per viewer per item per window, so refresh
   loops cannot inflate news views or visit stats. Viewer = account when
   logged in, else ip+UA hash. In-memory only (counts are approximate). */
const viewSeen = new Map(); // key -> ts
function countOnce(key, windowMs) {
  const now = Date.now();
  if (viewSeen.size > 20000) for (const [k, t] of viewSeen) if (now - t > windowMs) viewSeen.delete(k);
  const last = viewSeen.get(key) || 0;
  if (now - last < windowMs) return false;
  viewSeen.set(key, now);
  return true;
}
const viewerKey = (req, ip) => {
  const u = authUser(req);
  return u ? `u:${u.id}` : `g:${sha256(ip + '|' + (req.headers['user-agent'] || '')).slice(0, 16)}`;
};
/* Image uploads: trust magic bytes, never the declared type. */
function sniffImage(buf) {
  if (!buf || buf.length < 3) return null;
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
      buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  const gif = buf.length >= 6 ? buf.toString('ascii', 0, 6) : '';
  if (gif === 'GIF87a' || gif === 'GIF89a') return 'image/gif';
  return null;
}
/* ---------------- ICS calendar ---------------- */
const icsEscape = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;')
  .replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');
function icsFold(line) { // RFC 5545: fold at 75 octets without splitting UTF-8
  const bytes = Buffer.from(line, 'utf8');
  if (bytes.length <= 75) return line;
  const parts = []; let start = 0, limit = 75;
  while (start < bytes.length) {
    let end = Math.min(start + limit, bytes.length);
    while (end > start && end < bytes.length && (bytes[end] & 0xc0) === 0x80) end--;
    parts.push(bytes.slice(start, end).toString('utf8'));
    start = end; limit = 74; // continuation lines start with a space
  }
  return parts.join('\r\n ');
}
const icsDate = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
function buildIcs(user) {
  const now = Date.now(), from = now - 86400e3;
  const events = [];
  for (const [id, v] of Object.entries(user.library || {})) {
    const at = Number(v?.nextAiring?.airingAt) * 1000;
    if (!at || at < from) continue;
    const ep = v.nextAiring.episode;
    events.push({ uid: `lib-${user.id}-${id}-${ep ?? ''}-${v.nextAiring.airingAt}@musashi-anime`,
      start: at, summary: `${v.title || id}${ep ? ` — الحلقة ${ep}` : ''}`,
      description: 'حلقة قادمة من مكتبتك في MUSASHI ANIME' });
  }
  for (const m of store.manualEpisodes || []) {
    const at = typeof m.airingAt === 'number' ? m.airingAt * 1000 : Date.parse(m.airingAt);
    if (!at || at < from) continue;
    events.push({ uid: `manual-${m.id}@musashi-anime`, start: at,
      summary: `${m.title || 'حلقة'}${m.episode ? ` — الحلقة ${m.episode}` : ''}`,
      description: m.note || 'موعد حلقة من MUSASHI ANIME' });
  }
  events.sort((a, b) => a.start - b.start);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MUSASHI ANIME//Calendar//AR',
    'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:MUSASHI ANIME'];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${icsDate(now)}`,
      `DTSTART:${icsDate(e.start)}`, `DTEND:${icsDate(e.start + 30 * 60e3)}`,
      `SUMMARY:${icsEscape(e.summary)}`, `DESCRIPTION:${icsEscape(e.description)}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(icsFold).join('\r\n') + '\r\n';
}
function readBody(req, limit = 200_000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = []; let settled = false;
    const fail = e => { if (!settled) { settled = true; reject(e); } };
    req.on('data', c => {
      size += c.length;
      if (size > limit) {
        if (!settled) { const e = new Error('body too large'); e.status = 413; fail(e); }
        chunks.length = 0; // drain without buffering so the 413 response can flush
        if (size > limit * 8) req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      if (settled) return; settled = true;
      try {
        const parsed = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
        resolve(isPlainObject(parsed) ? parsed : {}); // handlers always get an object
      } catch { const e = new Error('invalid json'); e.status = 400; reject(e); }
    });
    req.on('error', fail);
  });
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const IMAGE_TYPES = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif' };
const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;

const b64AssetCache = new Map();
function b64AssetBuffer(b64File) {
  if (b64AssetCache.has(b64File)) return b64AssetCache.get(b64File);
  let buf = null;
  try {
    const b64 = fs.readFileSync(b64File, 'utf8').replace(/\s+/g, '');
    if (b64) { const decoded = Buffer.from(b64, 'base64'); if (decoded.length) buf = decoded; }
  } catch { buf = null; }
  b64AssetCache.set(b64File, buf);
  return buf;
}

const server = http.createServer(async (req, res) => {
  res.__req = req;
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname === BASE_PATH ? '/'
    : url.pathname.startsWith(BASE_PATH + '/') ? url.pathname.slice(BASE_PATH.length)
    : url.pathname;
  const ip = req.socket.remoteAddress || 'x';
  try {
    /* uploaded media files (path-traversal safe) */
    if (p.startsWith('/media/') && req.method === 'GET') {
      const name = safeDecode(p.slice('/media/'.length));
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) || name.includes('..')) return sendJson(res, 400, { error: 'bad_path' });
      const full = path.resolve(MEDIA_DIR, name);
      if (!full.startsWith(path.resolve(MEDIA_DIR) + path.sep) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        return sendJson(res, 404, { error: 'not_found' });
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'public, max-age=86400', ...SECURITY_HEADERS
      });
      return res.end(fs.readFileSync(full));
    }

    /* SEO */
    if (p === '/robots.txt' && req.method === 'GET') {
      return sendText(res, 200,
        `User-agent: *\nAllow: ${BASE_PATH}/\nDisallow: ${BASE_PATH}/api/\nSitemap: ${requestOrigin(req)}${BASE_PATH}/sitemap.xml\n`,
        'text/plain; charset=utf-8', { 'Cache-Control': 'public, max-age=3600' });
    }
    if (p === '/sitemap.xml' && req.method === 'GET') {
      const origin = requestOrigin(req);
      const urls = [
        { loc: `${origin}${BASE_PATH}/`, changefreq: 'daily', priority: '1.0' },
        { loc: `${origin}${BASE_PATH}/#/news`, changefreq: 'daily', priority: '0.9' },
        { loc: `${origin}${BASE_PATH}/#/articles`, changefreq: 'daily', priority: '0.8' },
        { loc: `${origin}${BASE_PATH}/#/schedule`, changefreq: 'daily', priority: '0.8' },
        { loc: `${origin}${BASE_PATH}/#/browse`, changefreq: 'weekly', priority: '0.7' },
        ...publishedNews(readNews()).sort((a, b) => b.createdAt - a.createdAt).slice(0, 1000)
          .map(n => ({ loc: `${origin}${BASE_PATH}/#/news/${encodeURIComponent(n.id)}`,
            lastmod: new Date(n.updatedAt || n.createdAt).toISOString().slice(0, 10),
            changefreq: 'weekly', priority: '0.8' }))
      ];
      const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        urls.map(u => `  <url><loc>${xmlEscape(u.loc)}</loc>` +
          (u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : '') +
          `<changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`).join('\n') +
        '\n</urlset>\n';
      return sendText(res, 200, xml, 'application/xml; charset=utf-8', { 'Cache-Control': 'public, max-age=3600' });
    }

    if (p.startsWith('/api/')) {
      if (!csrfOk(req)) return sendJson(res, 403, { error: 'bad_origin', message: 'تعذّر إتمام الطلب، حدّث الصفحة وحاول مجددًا.' });
      if (rateLimited(hits, ip, 300)) return sendJson(res, 429, { error: 'rate_limited' });
      if (await forum.handle(req, res, { p, url, ip })) return; // forum API (forum.js)

      if (p === '/api/health') return sendJson(res, 200, { ok: true, service: 'musashi-anime-news', version: '3.0.5', translationConfigured: translationConfigured(), catalog: sourceStatus('anilist') === 'ok' || sourceStatus('jikan') === 'ok' || sourceStatus('kitsu') === 'ok' ? 'ok' : 'degraded', basePath: BASE_PATH, time: new Date().toISOString() });
      if (p === '/api/sources' && req.method === 'GET') return sendJson(res, 200, isAdmin(req) ? sourcesPayload() : publicSourcesPayload());
      const translateMatch = /^\/api\/anime\/(.+)\/translate$/.exec(p);
      if (translateMatch && req.method === 'POST') {
        // forced (uncached) translation spends real quota: members/admin only,
        // tightly rate-limited per account. Guests still get cached Arabic.
        const tu = authUser(req);
        if ((!tu || tu.banned) && !isAdmin(req))
          return sendJson(res, 401, { error: 'not_logged_in', message: 'سجّل الدخول لطلب الترجمة، أو انتظر ظهورها هنا قريبًا.' });
        if (rateLimited(translateHits, tu ? `u:${tu.id}` : `ip:${ip}`, 10)) return sendJson(res, 429, { error: 'rate_limited', message: 'محاولات ترجمة كثيرة، انتظر قليلًا ثم حاول مجددًا.' });
        const r = await getDetails(safeDecode(translateMatch[1]), { forceTranslate: true });
        return sendPublicCatalog(res, 200, r);
      }
      if (p === '/api/home') return sendPublicCatalog(res, 200, await getHome(), { publicCache: 60 });
      if (p === '/api/search/all') {
        const q = clean(url.searchParams.get('q'), 100);
        if (!q) return sendJson(res, 400, { error: 'q_required' });
        return sendPublicCatalog(res, 200, await getSearchAll(q), { publicCache: 60 });
      }
      if (p === '/api/search') { const r = await getSearch(url.searchParams); return sendPublicCatalog(res, 200, { ...r, items: await applyArabicList(r.items) }, { publicCache: 60 }); }
      if (p === '/api/top') { const r = await getTop(url.searchParams); return sendPublicCatalog(res, 200, { ...r, items: await applyArabicList(r.items) }, { publicCache: 60 }); }
      if (p === '/api/season') { const r = await getSeason(url.searchParams.get('which') === 'upcoming' ? 'upcoming' : 'current'); return sendPublicCatalog(res, 200, { ...r, items: await applyArabicList(r.items) }, { publicCache: 60 }); }
      if (p === '/api/schedule') { const r = await getSchedule(); return sendPublicCatalog(res, 200, { ...r, items: await applyArabicList(r.items) }, { publicCache: 60 }); }
      if (p === '/api/characters' && req.method === 'GET')
        return sendPublicCatalog(res, 200, await getCharacters(clean(url.searchParams.get('q'), 100)), { publicCache: 60 });
      if (p.startsWith('/api/staff/') && req.method === 'GET')
        return sendPublicCatalog(res, 200, await getStaff(safeDecode(p.slice('/api/staff/'.length))), { publicCache: 300 });
      if (p.startsWith('/api/character/') && req.method === 'GET')
        return sendPublicCatalog(res, 200, await getCharacter(safeDecode(p.slice(15))), { publicCache: 300 });
      if (p === '/api/team' && req.method === 'GET') return sendJson(res, 200, teamPayload(), { publicCache: 60 });
      if (p.startsWith('/api/anime/')) return sendPublicCatalog(res, 200, await getDetails(safeDecode(p.slice(11))), { publicCache: 300 });
      if (p === '/api/anastasia/news') return sendJson(res, 200, await anastasiaNews());
      if (p === '/api/site-config' && req.method === 'GET') return sendJson(res, 200, siteConfig(), { publicCache: 60 });

      /* visit tracking */
      if (p === '/api/track' && req.method === 'POST') {
        const b = await readBody(req);
        const pathName = clean(b.path, 200) || '/';
        if (!countOnce(`track:${viewerKey(req, ip)}:${pathName}`, 5 * 60_000))
          return sendJson(res, 200, { ok: true, visits: store.visits, counted: false });
        store.visits += 1;
        if (!BAD_KEYS.has(pathName) && (store.pathVisits[pathName] !== undefined || Object.keys(store.pathVisits).length < 500)) {
          store.pathVisits[pathName] = (Number(store.pathVisits[pathName]) || 0) + 1;
        }
        const day = new Date().toISOString().slice(0, 10); // UTC day
        store.visitsByDay[day] = (Number(store.visitsByDay[day]) || 0) + 1;
        for (const k of Object.keys(store.visitsByDay).sort().slice(0, -30)) delete store.visitsByDay[k];
        saveStore();
        return sendJson(res, 200, { ok: true, visits: store.visits });
      }

      /* accounts */
      if (p === '/api/auth/register' && req.method === 'POST') {
        const b = await readBody(req, 2_000_000);
        const name = clean(b.name, 80), email = clean(b.email, 200).toLowerCase();
        if (authRate(ip, email)) return sendJson(res, 429, { error: 'rate_limited', message: 'محاولات كثيرة، انتظر قليلًا ثم حاول مجددًا.' });
        if (name.length < 2) return sendJson(res, 400, { error: 'name_required', message: 'اكتب اسمك (حرفان على الأقل).' });
        if (!EMAIL_RE.test(email)) return sendJson(res, 400, { error: 'bad_email', message: 'اكتب بريدًا إلكترونيًا صحيحًا.' });
        if (!passwordOk(b.password)) return sendJson(res, 400, { error: 'weak_password', message: 'كلمة المرور: 8 أحرف على الأقل وتضم حرفًا ورقمًا.' });
        if (b.confirm !== undefined && b.confirm !== b.password) return sendJson(res, 400, { error: 'password_mismatch', message: 'كلمتا المرور غير متطابقتين.' });
        cleanupStalePending();
        let existing = store.users.find(u => (u.email || '').toLowerCase() === email);
        if (existing && pendingExpired(existing)) {
          // Old pending registration with an expired code: replace it so the
          // email owner can register fresh and get a new code.
          deleteMediaFile(existing.avatar); deleteMediaFile(existing.cover);
          purgeUserRefs(existing.id);
          store.users = store.users.filter(u => u.id !== existing.id);
          existing = null; saveStore();
        }
        if (existing && existing.emailVerified === false)
          return sendJson(res, 409, { error: 'email_unverified', needsVerification: true, email,
            message: 'هذا البريد مسجل لكنه غير مؤكد بعد. أدخل رمز التأكيد أو اطلب رمزًا جديدًا.' });
        if (existing)
          return sendJson(res, 409, { error: 'email_taken', message: 'هذا البريد مسجل مسبقًا، سجّل الدخول بدلًا من إنشاء حساب.' });
        const { salt, hash } = hashPassword(b.password);
        const user = { id: crypto.randomUUID(), name, username: '', bio: '', email, salt, passHash: hash,
          avatar: '', cover: '', role: 'member', banned: false, sessions: [], emailVerified: false,
          privacy: sanitizePrivacy(), following: [],
          library: sanitizeLibrary(b.library), savedNews: sanitizeSaved(b.savedNews),
          createdAt: Date.now(), updatedAt: Date.now() };
        store.users.push(user); saveStore();
        const issued = await issueVerifyCode(user);
        if (!issued.ok) return sendJson(res, issued.status, { error: issued.error, message: issued.message, needsVerification: true, email });
        return sendJson(res, 201, { ok: true, needsVerification: true, email,
          message: 'أرسلنا رمز تأكيد من 6 أرقام إلى بريدك. أدخله لتفعيل حسابك.',
          ...(issued.devCode ? { devCode: issued.devCode } : {}) });
      }
      if (p === '/api/auth/login' && req.method === 'POST') {
        const b = await readBody(req, 2_000_000);
        const email = clean(b.email, 200).toLowerCase();
        if (authRate(ip, email)) return sendJson(res, 429, { error: 'rate_limited', message: 'محاولات كثيرة، انتظر قليلًا ثم حاول مجددًا.' });
        const user = store.users.find(u => (u.email || '').toLowerCase() === email);
        if (!user || !verifyPassword(b.password, user))
          return sendJson(res, 401, { error: 'bad_credentials', message: 'البريد أو كلمة المرور غير صحيحة.' });
        if (user.banned) return sendJson(res, 403, { error: 'banned', message: 'هذا الحساب محظور، تواصل مع إدارة الموقع.' });
        if (user.emailVerified === false)
          return sendJson(res, 403, { error: 'email_unverified', needsVerification: true, email,
            message: 'بريدك غير مؤكد بعد. أدخل رمز التأكيد المرسل إليك أو اطلب رمزًا جديدًا.' });
        user.library = mergeLibrary(user.library, b.library);
        user.savedNews = mergeSaved(user.savedNews, b.savedNews);
        const token = newSession(user); saveStore();
        return sendJsonCookie(res, 200, { user: publicUser(user, true), sessionToken: token }, sessionCookie(req, token));
      }
      if (p === '/api/auth/logout' && req.method === 'POST') {
        const user = authUser(req);
        if (user) {
          const m = /(?:^|;\s*)man_session=([^;]+)/.exec(req.headers.cookie || '');
          const bearer = (req.headers.authorization || '').startsWith('Bearer ') ? req.headers.authorization.slice(7) : '';
          const th = sha256(bearer || (m ? safeDecode(m[1]) : ''));
          user.sessions = (user.sessions || []).filter(s => s.tokenHash !== th); saveStore();
        }
        return sendJsonCookie(res, 200, { ok: true }, sessionCookie(req, '', true));
      }
      if (p === '/api/auth/me' && req.method === 'GET') {
        const user = authUser(req);
        if (!user || user.banned) return sendJson(res, 401, { error: 'not_logged_in', message: 'غير مسجل الدخول.' });
        return sendJson(res, 200, { user: publicUser(user, true) });
      }
      if (p === '/api/auth/verify' && req.method === 'POST') {
        const b = await readBody(req, 2_000_000);
        const email = clean(b.email, 200).toLowerCase();
        if (authRate(ip, email)) return sendJson(res, 429, { error: 'rate_limited', message: 'محاولات كثيرة، انتظر قليلًا.' });
        const user = store.users.find(u => (u.email || '').toLowerCase() === email);
        if (!user || user.emailVerified !== false || !user.verify || user.verify.exp < Date.now() || user.verify.attempts >= 5)
          return sendJson(res, 400, { error: 'bad_code', message: 'الرمز غير صحيح أو منتهٍ، اطلب رمزًا جديدًا.' });
        if (sha256(clean(b.code, 10)) !== user.verify.codeHash) {
          user.verify.attempts++; saveStore();
          return sendJson(res, 400, { error: 'bad_code', message: 'الرمز غير صحيح.' });
        }
        if (user.banned) return sendJson(res, 403, { error: 'banned', message: 'هذا الحساب محظور، تواصل مع إدارة الموقع.' });
        user.emailVerified = true; delete user.verify;
        user.library = mergeLibrary(user.library, b.library);
        user.savedNews = mergeSaved(user.savedNews, b.savedNews);
        const token = newSession(user); saveStore();
        return sendJsonCookie(res, 200, { user: publicUser(user, true), sessionToken: token }, sessionCookie(req, token));
      }
      if (p === '/api/auth/resend-verify' && req.method === 'POST') {
        const b = await readBody(req);
        const email = clean(b.email, 200).toLowerCase();
        if (authRate(ip, email)) return sendJson(res, 429, { error: 'rate_limited', message: 'محاولات كثيرة، انتظر قليلًا.' });
        const user = store.users.find(u => (u.email || '').toLowerCase() === email);
        const generic = 'إن كان هذا البريد بانتظار التأكيد فسيصلك رمز جديد خلال دقائق.';
        if (!user || user.emailVerified !== false) return sendJson(res, 200, { ok: true, message: generic });
        const waitMs = VERIFY_RESEND_MS - (Date.now() - (user.verify?.sentAt || 0));
        if (waitMs > 0) return sendJson(res, 429, { error: 'resend_cooldown', retryAfter: Math.ceil(waitMs / 1000),
          message: `انتظر ${Math.ceil(waitMs / 1000)} ثانية قبل طلب رمز جديد.` });
        const issued = await issueVerifyCode(user);
        if (!issued.ok) return sendJson(res, issued.status, { error: issued.error, message: issued.message });
        return sendJson(res, 200, { ok: true, message: generic, ...(issued.devCode ? { devCode: issued.devCode } : {}) });
      }
      if (p === '/api/auth/forgot' && req.method === 'POST') {
        const b = await readBody(req);
        const email = clean(b.email, 200).toLowerCase();
        if (authRate(ip, email)) return sendJson(res, 429, { error: 'rate_limited', message: 'محاولات كثيرة، انتظر قليلًا.' });
        const user = store.users.find(u => (u.email || '').toLowerCase() === email);
        const generic = 'إن كان هذا البريد مسجلًا فسيصلك رمز استعادة خلال دقائق.';
        if (!user) return sendJson(res, 200, { ok: true, message: generic });
        const code = String(crypto.randomInt(100000, 1000000));
        user.reset = { codeHash: sha256(code), exp: Date.now() + 30 * 60_000, attempts: 0 };
        saveStore();
        if (smtpConfigured()) {
          const sent = await sendMail(email, 'رمز استعادة كلمة المرور — MUSASHI ANIME',
            `مرحبًا ${user.name}،\nرمز استعادة كلمة المرور: ${code}\nينتهي خلال 30 دقيقة. إن لم تطلب ذلك تجاهل الرسالة.`);
          if (!sent) return sendJson(res, 502, { error: 'mail_failed', message: 'تعذّر إرسال البريد الآن، حاول لاحقًا أو تواصل مع الإدارة.' });
          return sendJson(res, 200, { ok: true, message: generic });
        }
        if (process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test')
          return sendJson(res, 200, { ok: true, message: generic, devCode: code });
        return sendJson(res, 503, { error: 'smtp_not_configured', message: 'إرسال البريد غير مهيأ على هذا الموقع بعد، تواصل مع الإدارة لاستعادة حسابك.' });
      }
      if (p === '/api/auth/reset' && req.method === 'POST') {
        const b = await readBody(req);
        const email = clean(b.email, 200).toLowerCase();
        if (authRate(ip, email)) return sendJson(res, 429, { error: 'rate_limited', message: 'محاولات كثيرة، انتظر قليلًا.' });
        const user = store.users.find(u => (u.email || '').toLowerCase() === email);
        if (!user?.reset || user.reset.exp < Date.now() || user.reset.attempts >= 5)
          return sendJson(res, 400, { error: 'bad_code', message: 'الرمز غير صحيح أو منتهٍ، اطلب رمزًا جديدًا.' });
        if (sha256(clean(b.code, 10)) !== user.reset.codeHash) {
          user.reset.attempts++; saveStore();
          return sendJson(res, 400, { error: 'bad_code', message: 'الرمز غير صحيح.' });
        }
        if (!passwordOk(b.password)) return sendJson(res, 400, { error: 'weak_password', message: 'كلمة المرور: 8 أحرف على الأقل وتضم حرفًا ورقمًا.' });
        const { salt, hash } = hashPassword(b.password);
        user.salt = salt; user.passHash = hash; delete user.reset; delete user.verify; user.emailVerified = true; user.sessions = [];
        const token = newSession(user); saveStore();
        return sendJsonCookie(res, 200, { user: publicUser(user, true), sessionToken: token }, sessionCookie(req, token));
      }
      if (p.startsWith('/api/me')) {
        const user = authUser(req);
        if (!user || user.banned) return sendJson(res, 401, { error: 'not_logged_in', message: 'سجّل الدخول أولًا.' });
        if (p === '/api/me/sync' && req.method === 'POST') {
          if (rateLimited(syncHits, `u:${user.id}`, 60)) return sendJson(res, 429, { error: 'rate_limited' });
          const b = await readBody(req, 2_000_000);
          if (b.mode === 'replace') { user.library = sanitizeLibrary(b.library); user.savedNews = sanitizeSaved(b.savedNews); }
          else { user.library = mergeLibrary(user.library, b.library); user.savedNews = mergeSaved(user.savedNews, b.savedNews); }
          user.updatedAt = Date.now(); saveStore();
          return sendJson(res, 200, { user: publicUser(user, true) });
        }
        if (p === '/api/me/comments' && req.method === 'GET') {
          const items = store.comments.filter(c => c.userId === user.id)
            .sort((a, b) => b.createdAt - a.createdAt).slice(0, 500)
            .map(c => publicComment(c, user));
          return sendJson(res, 200, { items });
        }
        if (p === '/api/me/notifications' && req.method === 'GET') {
          sweepScheduledNews();
          // upcoming-episode alerts from the user's library (next 48h, deduped)
          const nowSec = Math.floor(Date.now() / 1000);
          let created = false;
          for (const [animeId, v] of Object.entries(user.library || {})) {
            const at = Number(v?.nextAiring?.airingAt);
            if (!at || at < nowSec || at > nowSec + 48 * 3600) continue;
            const ep = v.nextAiring.episode;
            const item = notify(user.id, 'episode',
              `حلقة قادمة: ${v.title || animeId}`,
              ep ? `الحلقة ${ep} تُعرض خلال أقل من 48 ساعة.` : 'حلقة جديدة تُعرض خلال أقل من 48 ساعة.',
              `#/anime/${encodeURIComponent(animeId)}`,
              `ep:${animeId}:${ep ?? ''}:${at}`);
            if (item) created = true;
          }
          if (created) saveStore();
          const mine = store.notifications.filter(n => n.userId === user.id)
            .sort((a, b) => b.createdAt - a.createdAt);
          return sendJson(res, 200, { items: mine.slice(0, 50), unread: mine.filter(n => !n.read).length });
        }
        if (p === '/api/me/notifications/read' && req.method === 'POST') {
          const b = await readBody(req);
          if (b.all === true) {
            for (const n of store.notifications) if (n.userId === user.id) n.read = true;
          } else if (b.id) {
            const item = store.notifications.find(n => n.id === clean(b.id, 80) && n.userId === user.id);
            if (!item) return sendJson(res, 404, { error: 'not_found' });
            item.read = true;
          } else return sendJson(res, 400, { error: 'id_or_all_required' });
          saveStore();
          const unread = store.notifications.filter(n => n.userId === user.id && !n.read).length;
          return sendJson(res, 200, { ok: true, unread });
        }
        if (p === '/api/me/calendar.ics' && req.method === 'GET') {
          return sendText(res, 200, buildIcs(user), 'text/calendar; charset=utf-8',
            { 'Content-Disposition': 'attachment; filename="musashi-anime.ics"', 'Cache-Control': 'no-store' });
        }
        /* custom lists (owner only) */
        if (p === '/api/me/lists' && req.method === 'GET') {
          const items = store.customLists.filter(l => l.userId === user.id)
            .sort((a, b) => b.updatedAt - a.updatedAt);
          return sendJson(res, 200, { items });
        }
        if (p === '/api/me/lists' && req.method === 'POST') {
          const b = await readBody(req);
          const name = clean(b.name, 80);
          if (!name) return sendJson(res, 400, { error: 'name_required', message: 'اكتب اسم القائمة.' });
          if (store.customLists.filter(l => l.userId === user.id).length >= 50)
            return sendJson(res, 400, { error: 'list_limit', message: 'وصلت إلى حد القوائم (50).' });
          const list = normalizeCustomList({ id: crypto.randomUUID(), userId: user.id, name,
            desc: b.desc, privacy: b.privacy, items: [], createdAt: Date.now(), updatedAt: Date.now() });
          store.customLists.push(list); saveStore();
          return sendJson(res, 201, { item: list });
        }
        if (p.startsWith('/api/me/lists/')) {
          const rest = p.slice('/api/me/lists/'.length).split('/').map(safeDecode);
          const list = store.customLists.find(l => l.id === rest[0] && l.userId === user.id);
          if (!list) return sendJson(res, 404, { error: 'not_found' });
          if (rest.length === 1 && req.method === 'GET') return sendJson(res, 200, { item: list });
          if (rest.length === 1 && req.method === 'PUT') {
            const b = await readBody(req);
            if (b.name !== undefined) {
              const name = clean(b.name, 80);
              if (!name) return sendJson(res, 400, { error: 'name_required', message: 'اكتب اسم القائمة.' });
              list.name = name;
            }
            if (b.desc !== undefined) list.desc = clean(b.desc, 300);
            if (b.privacy !== undefined) list.privacy = b.privacy === 'private' ? 'private' : 'public';
            list.updatedAt = Date.now(); saveStore();
            return sendJson(res, 200, { item: list });
          }
          if (rest.length === 1 && req.method === 'DELETE') {
            store.customLists = store.customLists.filter(l => l.id !== list.id); saveStore();
            return sendJson(res, 200, { ok: true });
          }
          if (rest[1] === 'items' && rest.length === 2 && req.method === 'POST') {
            const b = await readBody(req);
            const item = sanitizeListItem({ ...b, addedAt: Date.now() });
            if (!item) return sendJson(res, 400, { error: 'item_id_required' });
            const existing = list.items.find(i => i.id === item.id);
            if (existing) {
              if (item.title) existing.title = item.title;
              if (item.cover) existing.cover = item.cover;
              list.updatedAt = Date.now(); saveStore();
              return sendJson(res, 200, { item: list, added: false });
            }
            if (list.items.length >= 500) return sendJson(res, 400, { error: 'item_limit', message: 'القائمة ممتلئة (500).' });
            list.items.push(item); list.updatedAt = Date.now(); saveStore();
            return sendJson(res, 201, { item: list, added: true });
          }
          if (rest[1] === 'items' && (rest.length === 2 || rest.length === 3) && req.method === 'DELETE') {
            let itemId = rest[2] || clean(url.searchParams.get('itemId'), 80);
            if (!itemId) { const b = await readBody(req); itemId = clean(b.id ?? b.itemId, 80); }
            if (!itemId) return sendJson(res, 400, { error: 'item_id_required' });
            const before = list.items.length;
            list.items = list.items.filter(i => i.id !== itemId);
            if (list.items.length === before) return sendJson(res, 404, { error: 'not_found' });
            list.updatedAt = Date.now(); saveStore();
            return sendJson(res, 200, { ok: true, item: list });
          }
          return sendJson(res, 404, { error: 'not_found' });
        }
        if (p === '/api/me/profile' && req.method === 'PUT') {
          const b = await readBody(req);
          const name = b.name !== undefined ? clean(b.name, 80) : user.name;
          const username = b.username !== undefined ? clean(b.username, 30) : (user.username || '');
          const bio = b.bio !== undefined ? clean(b.bio, 300) : (user.bio || '');
          const email = b.email !== undefined ? clean(b.email, 200).toLowerCase() : user.email;
          if (name.length < 2) return sendJson(res, 400, { error: 'name_required', message: 'اكتب اسمك.' });
          if (username && !USERNAME_RE.test(username)) return sendJson(res, 400, { error: 'bad_username', message: 'اسم المستخدم: 3-30 حرفًا إنجليزيًا أو رقمًا أو _ . -' });
          if (username && store.users.some(u => u.id !== user.id && (u.username || '').toLowerCase() === username.toLowerCase()))
            return sendJson(res, 409, { error: 'username_taken', message: 'اسم المستخدم هذا مستخدم من قبل.' });
          if (email && email !== user.email) {
            if (!EMAIL_RE.test(email)) return sendJson(res, 400, { error: 'bad_email', message: 'اكتب بريدًا صحيحًا.' });
            if (!verifyPassword(b.currentPassword, user)) return sendJson(res, 401, { error: 'bad_password', message: 'كلمة المرور الحالية غير صحيحة، لم يتغير البريد.' });
            if (store.users.some(u => u.id !== user.id && (u.email || '').toLowerCase() === email))
              return sendJson(res, 409, { error: 'email_taken', message: 'هذا البريد مستخدم في حساب آخر.' });
            user.email = email;
          }
          user.name = name; user.username = username; user.bio = bio;
          if (b.privacy !== undefined) user.privacy = sanitizePrivacy(b.privacy, user.privacy);
          user.updatedAt = Date.now();
          saveStore();
          return sendJson(res, 200, { user: publicUser(user, true) });
        }
        if ((p === '/api/me/avatar' || p === '/api/me/cover')) {
          const field = p.endsWith('avatar') ? 'avatar' : 'cover';
          if (req.method === 'DELETE') { deleteMediaFile(user[field]); user[field] = ''; saveStore();
            return sendJson(res, 200, { user: publicUser(user, true) }); }
          if (req.method === 'POST') {
            const b = await readBody(req, 4_000_000);
            const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.dataUrl || ''));
            if (!m) return sendJson(res, 400, { error: 'image_required', message: 'اختر صورة صحيحة.' });
            const buf = Buffer.from(m[2], 'base64');
            if (!buf.length || buf.length > 2 * 1024 * 1024) return sendJson(res, 413, { error: 'image_too_large', message: 'الصورة كبيرة جدًا.' });
            if (sniffImage(buf) !== m[1]) return sendJson(res, 400, { error: 'image_required', message: 'اختر صورة صحيحة.' });
            fs.mkdirSync(MEDIA_DIR, { recursive: true });
            const file = `${field}-${user.id.slice(0, 8)}-${crypto.randomUUID().slice(0, 8)}${IMAGE_TYPES[m[1]]}`;
            fs.writeFileSync(path.join(MEDIA_DIR, file), buf);
            deleteMediaFile(user[field]); user[field] = `/media/${file}`; user.updatedAt = Date.now(); saveStore();
            return sendJson(res, 200, { user: publicUser(user, true) });
          }
        }
        if (p === '/api/me/password' && req.method === 'POST') {
          const b = await readBody(req);
          if (!verifyPassword(b.currentPassword, user)) return sendJson(res, 401, { error: 'bad_password', message: 'كلمة المرور الحالية غير صحيحة.' });
          if (!passwordOk(b.password)) return sendJson(res, 400, { error: 'weak_password', message: 'كلمة المرور: 8 أحرف على الأقل وتضم حرفًا ورقمًا.' });
          const { salt, hash } = hashPassword(b.password);
          user.salt = salt; user.passHash = hash;
          const cur = (user.sessions || []).slice(-1); user.sessions = cur; saveStore();
          return sendJson(res, 200, { ok: true, message: 'تم تغيير كلمة المرور.' });
        }
        if (p === '/api/me' && req.method === 'DELETE') {
          const b = await readBody(req);
          if (!verifyPassword(b.password, user)) return sendJson(res, 401, { error: 'bad_password', message: 'كلمة المرور غير صحيحة، لم يُحذف الحساب.' });
          deleteMediaFile(user.avatar); deleteMediaFile(user.cover);
          purgeUserRefs(user.id);
          store.users = store.users.filter(u => u.id !== user.id); saveStore();
          return sendJsonCookie(res, 200, { ok: true }, sessionCookie(req, '', true));
        }
        return sendJson(res, 404, { error: 'not_found' });
      }

      /* public profiles + follow */
      if (p === '/api/users/search' && req.method === 'GET') {
        const q = clean(url.searchParams.get('q'), 40).toLowerCase().replace(/^@/, '');
        const items = store.users
          .filter(u => u.username && !u.banned && (!q ||
            u.username.toLowerCase().includes(q) || u.name.toLowerCase().includes(q)))
          .slice(0, 8)
          .map(u => ({ name: u.name, username: u.username, avatar: u.avatar || '', role: u.role || 'member' }));
        return sendJson(res, 200, { items });
      }
      if (p.startsWith('/api/users/')) {
        const rest = p.slice('/api/users/'.length).split('/').map(safeDecode);
        const username = clean(rest[0], 30).toLowerCase();
        const target = store.users.find(u => (u.username || '').toLowerCase() === username && username);
        if (!target || target.banned) return sendJson(res, 404, { error: 'not_found' });
        const viewer = authUser(req);
        const me = viewer && !viewer.banned ? viewer : null;
        const isOwner = !!me && me.id === target.id;
        const isFollowing = !!me && (me.following || []).includes(target.id);
        if (rest.length === 1 && req.method === 'GET') {
          const privacy = sanitizePrivacy(target.privacy);
          if (!privacy.publicProfile && !isOwner) {
            return sendJson(res, 200, {
              user: { id: target.id, name: target.name, username: target.username || '',
                avatar: target.avatar || '', createdAt: target.createdAt, privacy,
                followingCount: (target.following || []).length,
                followersCount: followersOf(target.id).length },
              isOwner, isFollowing, stats: null, lists: null, customLists: []
            });
          }
          const lib = sanitizeLibrary(target.library);
          const entries = Object.entries(lib).map(([id, v]) => ({ id, ...v }));
          const byStatus = s => entries.filter(e => e.status === s);
          const rated = entries.filter(e => e.rating > 0);
          const stats = (privacy.showStats || isOwner) ? {
            libraryCount: entries.length,
            watching: byStatus('watching').length, planned: byStatus('planned').length,
            completed: byStatus('completed').length, dropped: byStatus('dropped').length,
            favorites: entries.filter(e => e.fav).length,
            episodesWatched: entries.reduce((s, e) => s + (e.progress || 0), 0),
            avgRating: rated.length ? Math.round(rated.reduce((s, e) => s + e.rating, 0) / rated.length * 10) / 10 : 0,
            savedNewsCount: Object.keys(target.savedNews || {}).length,
            commentsCount: store.comments.filter(c => c.userId === target.id && !c.hidden).length,
            customListsCount: store.customLists.filter(l => l.userId === target.id && (isOwner || l.privacy === 'public')).length
          } : null;
          const lists = (privacy.showLists || isOwner) ? {
            watching: byStatus('watching'), planned: byStatus('planned'),
            completed: byStatus('completed'), dropped: byStatus('dropped'),
            favorites: entries.filter(e => e.fav)
          } : null;
          const customLists = (privacy.showLists || isOwner)
            ? store.customLists.filter(l => l.userId === target.id && (isOwner || l.privacy === 'public'))
              .sort((a, b) => b.updatedAt - a.updatedAt)
            : [];
          return sendJson(res, 200, { user: publicUser(target, isOwner), isOwner, isFollowing, stats, lists, customLists });
        }
        if (rest.length === 2 && rest[1] === 'follow' && req.method === 'POST') {
          if (!me) return sendJson(res, 401, { error: 'not_logged_in', message: 'سجّل الدخول أولًا.' });
          if (me.id === target.id) return sendJson(res, 400, { error: 'cannot_follow_self', message: 'لا يمكنك متابعة نفسك.' });
          me.following = me.following || [];
          let following;
          if (me.following.includes(target.id)) {
            me.following = me.following.filter(id => id !== target.id); following = false;
          } else {
            if (me.following.length >= 5000) return sendJson(res, 400, { error: 'follow_limit' });
            me.following.push(target.id); following = true;
            notify(target.id, 'follow', 'متابِع جديد', `${me.name} بدأ بمتابعتك.`,
              me.username ? `#/user/${encodeURIComponent(me.username)}` : '#/profile');
          }
          saveStore();
          return sendJson(res, 200, { ok: true, following, isFollowing: following,
            followersCount: followersOf(target.id).length, myFollowingCount: me.following.length });
        }
        return sendJson(res, 404, { error: 'not_found' });
      }

      /* comments */
      if (p === '/api/comments' && req.method === 'GET') {
        const targetType = url.searchParams.get('targetType');
        const targetId = clean(url.searchParams.get('targetId'), 80);
        if (!['news', 'article', 'anime'].includes(targetType) || !targetId) return sendJson(res, 400, { error: 'targetType_and_targetId_required' });
        const viewer = authUser(req);
        const admin = isAdmin(req);
        const items = store.comments
          .filter(c => c.targetType === targetType && c.targetId === targetId && (admin || !c.hidden))
          .sort((a, b) => b.createdAt - a.createdAt).slice(0, 500)
          .map(c => publicComment(c, viewer && !viewer.banned ? viewer : null, admin));
        return sendJson(res, 200, { items });
      }
      if (p === '/api/comments' && req.method === 'POST') {
        const b = await readBody(req);
        const targetType = b.targetType, targetId = clean(b.targetId, 80);
        const cu = authUser(req);
        if (cu?.banned) return sendJson(res, 403, { error: 'banned', message: 'هذا الحساب محظور.' });
        const name = cu ? cu.name : clean(b.name, 60), text = clean(b.text, 1000);
        if (!['news', 'article', 'anime'].includes(targetType) || !targetId) return sendJson(res, 400, { error: 'targetType_and_targetId_required' });
        if (!name || text.length < 1) return sendJson(res, 400, { error: 'name_and_text_required' });
        let parent = null;
        const parentId = clean(b.parentId, 80);
        if (parentId) {
          if (!cu) return sendJson(res, 401, { error: 'not_logged_in', message: 'سجّل الدخول للرد على التعليقات.' });
          parent = store.comments.find(c => c.id === parentId);
          if (!parent || parent.targetType !== targetType || parent.targetId !== targetId || parent.hidden)
            return sendJson(res, 400, { error: 'bad_parent', message: 'التعليق الأصلي غير موجود على هذا الهدف.' });
        }
        // rate-limit valid posts per account when logged in, per IP for guests
        if (rateLimited(commentHits, cu ? `u:${cu.id}` : ip, 5)) return sendJson(res, 429, { error: 'rate_limited' });
        const comment = normalizeComment({ id: crypto.randomUUID(), targetType, targetId, parentId,
          name, text, userId: cu?.id || '', avatar: cu?.avatar || '', createdAt: Date.now() });
        store.comments.push(comment);
        if (parent?.userId && parent.userId !== cu.id) {
          notify(parent.userId, 'reply', 'رد جديد على تعليقك', `${cu.name}: ${text.slice(0, 120)}`, commentHref(comment));
        }
        // @username mentions in comments/replies: notify mentioned users (deduped, not self/parent twice)
        const mentionedNames = new Set([...text.matchAll(/@([A-Za-z0-9_.-]{3,30})/g)].map(m => m[1].toLowerCase()));
        for (const uname of mentionedNames) {
          const mu = (store.users || []).find(x => (x.username || '').toLowerCase() === uname && !x.banned);
          if (mu && mu.id !== cu?.id && mu.id !== parent?.userId)
            notify(mu.id, 'mention', 'ذُكرت في تعليق', `${name} ذكرك: ${text.slice(0, 120)}`,
              commentHref(comment), `mention-comment:${comment.id}:${mu.id}`);
        }
        saveStore();
        return sendJson(res, 201, { item: publicComment(comment, cu) });
      }
      if (p.startsWith('/api/comments/')) {
        const rest = p.slice('/api/comments/'.length).split('/').map(safeDecode);
        const comment = store.comments.find(c => c.id === rest[0]);
        if (rest.length === 2 && (rest[1] === 'like' || rest[1] === 'report') && req.method === 'POST') {
          const cu = authUser(req);
          if (!cu || cu.banned) return sendJson(res, 401, { error: 'not_logged_in', message: 'سجّل الدخول أولًا.' });
          if (!comment || comment.hidden) return sendJson(res, 404, { error: 'not_found' });
          if (rest[1] === 'like') {
            comment.likes = comment.likes || []; comment.likeNotified = comment.likeNotified || [];
            let liked;
            if (comment.likes.includes(cu.id)) {
              comment.likes = comment.likes.filter(id => id !== cu.id); liked = false;
            } else {
              comment.likes.push(cu.id); liked = true;
              if (comment.userId && comment.userId !== cu.id && !comment.likeNotified.includes(cu.id)) {
                comment.likeNotified.push(cu.id); // notify once per liker, even after unlike/re-like
                notify(comment.userId, 'like', 'إعجاب بتعليقك', `${cu.name} أعجب بتعليقك.`, commentHref(comment));
              }
            }
            saveStore();
            return sendJson(res, 200, { ok: true, liked, likeCount: comment.likes.length,
              item: publicComment(comment, cu) });
          }
          const b = await readBody(req);
          const reason = clean(b.reason, 300);
          if (!reason) return sendJson(res, 400, { error: 'reason_required', message: 'اكتب سبب الإبلاغ.' });
          comment.reports = comment.reports || [];
          const existingReport = comment.reports.find(r => r.userId === cu.id);
          if (existingReport) { existingReport.reason = reason; existingReport.createdAt = Date.now(); }
          else comment.reports.push({ userId: cu.id, reason, createdAt: Date.now() });
          saveStore();
          return sendJson(res, 200, { ok: true, reportCount: comment.reports.length });
        }
        return sendJson(res, 404, { error: 'not_found' });
      }

      /* news / articles */
      if (p === '/api/news' && req.method === 'GET') {
        const category = url.searchParams.get('category');
        const type = url.searchParams.get('type');
        const q = (url.searchParams.get('q') || '').toLowerCase();
        const breaking = url.searchParams.get('breaking');
        const featured = url.searchParams.get('featured');
        const adminAll = url.searchParams.get('admin') === '1';
        const mine = url.searchParams.get('mine') === '1';
        const pub = (adminAll || mine) ? publisher(req) : null;
        if ((adminAll || mine) && !pub) return sendJson(res, 403, { error: 'publish_forbidden', message: 'النشر للمحرّرين والمشرفين فقط.' });
        if (!adminAll && !mine) sweepScheduledNews();
        let items = readNews().sort((a, b) => b.createdAt - a.createdAt);
        if (mine && !pub.admin) items = items.filter(n => n.authorId === pub.user?.id);
        else if (!adminAll && !mine) items = publishedNews(items); // drafts/scheduled are publisher-only
        if (category) items = items.filter(n => n.category === category);
        if (type === 'news' || type === 'article') items = items.filter(n => n.type === type);
        if (breaking === '1' || breaking === 'true') items = items.filter(n => n.breaking);
        if (featured === '1' || featured === 'true') items = items.filter(n => n.featured);
        if (q) items = items.filter(n => `${n.title} ${n.summary} ${n.body} ${n.tags.join(' ')}`.toLowerCase().includes(q));
        let external = { enabled: false, items: [] };
        try { external = await anastasiaNews(); } catch { external = { enabled: !!ANASTASIA_BASE, items: [], error: true }; }
        return sendJson(res, 200, { items: items.map(publicNews), anastasia: external });
      }
      if (p === '/api/news' && req.method === 'POST') {
        const pub = publisher(req);
        if (!pub) return sendJson(res, 403, { error: 'publish_forbidden', message: 'النشر للمحرّرين والمشرفين فقط. اطلب من المشرف العام تعيينك محررًا.' });
        const b = await readBody(req, 500_000);
        if (!clean(b.title, 300) || !clean(b.body, 20000)) return sendJson(res, 400, { error: 'title_and_body_required', message: 'العنوان والنص مطلوبان.' });
        const item = newsFromBody({ ...b,
          author: pub.user ? pub.user.name : (clean(b.author, 80) || 'Musashi'),
          authorId: pub.user ? pub.user.id : '',
          authorAvatar: pub.user ? (pub.user.avatar || '') : '' },
          { id: crypto.randomUUID(), views: 0, createdAt: Date.now() });
        maybeNotifyNews(item); // only when actually published now
        const list = readNews(); list.push(item); writeNews(list); saveStore();
        return sendJson(res, 201, { item: publicNews(item) });
      }
      if (p.startsWith('/api/news/')) {
        const id = safeDecode(p.slice('/api/news/'.length));
        if (req.method === 'GET') {
          const list = readNews();
          const item = list.find(n => n.id === id);
          const admin = isAdmin(req);
          const pub = publisher(req);
          if (!item || (!isPublished(item) && !canModerateNews(pub, item))) return sendJson(res, 404, { error: 'not_found' });
          if (isPublished(item)) {
            if (maybeNotifyNews(item)) saveStore(); // scheduled item just went live
            if (!admin && countOnce(`news:${id}:${viewerKey(req, ip)}`, 30 * 60_000)) {
              item.views += 1; writeNews(list); // one view per viewer per 30 min
            }
          }
          const related = publishedNews(list).filter(n => n.id !== id && (
            n.category === item.category ||
            (item.animeId && n.animeId === item.animeId) ||
            n.tags.some(t => item.tags.includes(t))))
            .sort((a, b) => b.createdAt - a.createdAt).slice(0, 6).map(lightNews);
          return sendJson(res, 200, { item: publicNews(item), related });
        }
        if (req.method === 'PUT') {
          const pub = publisher(req);
          const list = readNews();
          const idx = list.findIndex(n => n.id === id);
          if (idx < 0) return sendJson(res, 404, { error: 'not_found' });
          if (!canModerateNews(pub, list[idx])) return sendJson(res, 403, { error: 'publish_forbidden', message: 'تقدر تعدّل أخبارك فقط، والمشرف العام يعدّل الكل.' });
          const b = await readBody(req, 500_000);
          const updated = newsFromBody(pub.admin ? b : { ...b, author: list[idx].author, authorId: list[idx].authorId, authorAvatar: list[idx].authorAvatar }, list[idx]);
          if (!updated.title || !updated.body) return sendJson(res, 400, { error: 'title_and_body_required' });
          if (!isPublished(updated)) updated.notifiedAt = null; // re-publish later = notify again
          maybeNotifyNews(updated); // draft/scheduled -> published transition
          list[idx] = updated;
          writeNews(list); saveStore();
          return sendJson(res, 200, { item: publicNews(list[idx]) });
        }
        if (req.method === 'DELETE') {
          const pub = publisher(req);
          const target = readNews().find(n => n.id === id);
          if (!target) return sendJson(res, 404, { error: 'not_found' });
          if (!canModerateNews(pub, target)) return sendJson(res, 403, { error: 'publish_forbidden', message: 'تقدر تحذف أخبارك فقط، والمشرف العام يحذف الكل.' });
          writeNews(readNews().filter(n => n.id !== id));
          return sendJson(res, 200, { ok: true });
        }
      }

      if (p === '/api/media/upload' && req.method === 'POST') {
        const pub = publisher(req);
        if (!pub) return sendJson(res, 403, { error: 'publish_forbidden', message: 'رفع الصور للمحرّرين والمشرفين فقط.' });
        const b = await readBody(req, 5_000_000);
        const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.dataUrl || ''));
        if (!m) return sendJson(res, 400, { error: 'image_dataUrl_required', message: 'اختر صورة صحيحة.' });
        const buf = Buffer.from(m[2], 'base64');
        if (!buf.length || buf.length > MAX_UPLOAD_BYTES) return sendJson(res, 413, { error: 'image_too_large', message: 'الصورة كبيرة جدًا.' });
        if (sniffImage(buf) !== m[1]) return sendJson(res, 400, { error: 'image_dataUrl_required', message: 'اختر صورة صحيحة.' });
        fs.mkdirSync(MEDIA_DIR, { recursive: true });
        const file = crypto.randomUUID() + IMAGE_TYPES[m[1]];
        fs.writeFileSync(path.join(MEDIA_DIR, file), buf);
        const record = { id: crypto.randomUUID(), name: clean(b.name, 200) || file,
          url: `/media/${file}`, mime: m[1], size: buf.length, createdAt: Date.now(), updatedAt: Date.now() };
        store.media.push(record); saveStore();
        return sendJson(res, 201, { item: record });
      }

      /* admin */
      if (p.startsWith('/api/admin/')) {
        if (!requireAdmin(req, res)) return;
        if (p === '/api/admin/overview' && req.method === 'GET') return sendJson(res, 200, adminOverview());
        if (p === '/api/admin/backup' && req.method === 'GET') return sendJson(res, 200, backupPayload());
        if (p === '/api/admin/backup/import' && req.method === 'POST') {
          const b = await readBody(req, 10_000_000);
          const counts = importBackup(b);
          if (!counts) return sendJson(res, 400, { error: 'invalid_backup', message: 'ملف النسخة الاحتياطية غير صالح.' });
          return sendJson(res, 200, { ok: true, counts });
        }
        if (p === '/api/admin/comments' && req.method === 'GET') {
          const items = [...store.comments].sort((a, b) => b.createdAt - a.createdAt)
            .slice(0, 1000).map(c => publicComment(c, null, true)); // incl. reports + hidden
          return sendJson(res, 200, { items });
        }
        if (p.startsWith('/api/admin/comments/') && req.method === 'PUT') {
          const id = safeDecode(p.slice('/api/admin/comments/'.length));
          const comment = store.comments.find(c => c.id === id);
          if (!comment) return sendJson(res, 404, { error: 'not_found' });
          const b = await readBody(req);
          if (b.hidden !== undefined) comment.hidden = !!b.hidden;
          saveStore();
          return sendJson(res, 200, { item: publicComment(comment, null, true) });
        }
        if (p.startsWith('/api/admin/comments/') && req.method === 'DELETE') {
          const id = safeDecode(p.slice('/api/admin/comments/'.length));
          store.comments = store.comments.filter(c => c.id !== id); saveStore();
          return sendJson(res, 200, { ok: true });
        }
        if (p === '/api/admin/media/upload' && req.method === 'POST') {
          const b = await readBody(req, 5_000_000);
          const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.dataUrl || ''));
          if (!m) return sendJson(res, 400, { error: 'image_dataUrl_required' });
          const buf = Buffer.from(m[2], 'base64');
          if (!buf.length || buf.length > MAX_UPLOAD_BYTES) return sendJson(res, 413, { error: 'image_too_large', maxBytes: MAX_UPLOAD_BYTES });
          if (sniffImage(buf) !== m[1]) return sendJson(res, 400, { error: 'image_dataUrl_required', message: 'اختر صورة صحيحة.' });
          fs.mkdirSync(MEDIA_DIR, { recursive: true });
          const file = crypto.randomUUID() + IMAGE_TYPES[m[1]];
          fs.writeFileSync(path.join(MEDIA_DIR, file), buf);
          const record = {
            id: crypto.randomUUID(), name: clean(b.name, 200) || file,
            url: `/media/${file}`, mime: m[1], size: buf.length,
            createdAt: Date.now(), updatedAt: Date.now()
          };
          store.media.push(record); saveStore();
          return sendJson(res, 201, { item: record });
        }
        if (p === '/api/admin/users' && req.method === 'GET') {
          const q = (url.searchParams.get('q') || '').toLowerCase();
          let items = store.users.map(u => ({ ...publicUser(u), email: u.email, emailVerified: u.emailVerified !== false,
            libraryCount: Object.keys(u.library || {}).length, savedCount: Object.keys(u.savedNews || {}).length }));
          if (q) items = items.filter(u => `${u.name} ${u.email} ${u.username}`.toLowerCase().includes(q));
          return sendJson(res, 200, { items: items.sort((a, b) => b.createdAt - a.createdAt) });
        }
        if (p === '/api/admin/users/cleanup-pending' && req.method === 'POST') {
          const removed = cleanupStalePending();
          return sendJson(res, 200, { ok: true, removed,
            message: removed ? `حُذف ${removed} حساب غير مؤكد أقدم من 7 أيام.` : 'لا حسابات غير مؤكدة قديمة.' });
        }
        if (p.startsWith('/api/admin/users/')) {
          const id = safeDecode(p.slice('/api/admin/users/'.length));
          const u = store.users.find(x => x.id === id);
          if (!u) return sendJson(res, 404, { error: 'not_found' });
          if (req.method === 'PUT') {
            const b = await readBody(req);
            if (['member','editor','admin'].includes(b.role)) u.role = b.role;
            if (b.banned !== undefined) { u.banned = !!b.banned; if (u.banned) u.sessions = []; }
            u.updatedAt = Date.now(); saveStore();
            return sendJson(res, 200, { item: { ...publicUser(u), email: u.email } });
          }
          if (req.method === 'DELETE') {
            deleteMediaFile(u.avatar); deleteMediaFile(u.cover);
            purgeUserRefs(id);
            store.users = store.users.filter(x => x.id !== id); saveStore();
            return sendJson(res, 200, { ok: true });
          }
        }
        if (p === '/api/admin/sources' && req.method === 'GET') return sendJson(res, 200, sourcesPayload());
        if (p === '/api/admin/overrides' && req.method === 'GET') {
          const items = Object.entries(translations.overrides)
            .map(([animeId, v]) => ({ animeId, titleAr: v.titleAr || '', descriptionAr: v.descriptionAr || '', updatedAt: v.updatedAt || null }))
            .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
          return sendJson(res, 200, { items, translation: sourcesPayload().translation });
        }
        const overrideMatch = /^\/api\/admin\/overrides\/(.+)$/.exec(p);
        if (overrideMatch) {
          const animeId = clean(safeDecode(overrideMatch[1]), 80);
          if (!animeId || BAD_KEYS.has(animeId)) return sendJson(res, 400, { error: 'bad_id' });
          if (req.method === 'PUT' || req.method === 'POST') {
            const b = await readBody(req);
            const titleAr = clean(b.titleAr ?? b.title, 300);
            const descriptionAr = clean(b.descriptionAr ?? b.description, 6000);
            if (!titleAr && !descriptionAr) {
              delete translations.overrides[animeId];
              saveTranslations();
              return sendJson(res, 200, { ok: true, deleted: true, animeId });
            }
            translations.overrides[animeId] = { titleAr, descriptionAr, updatedAt: Date.now() };
            saveTranslations();
            return sendJson(res, 200, { ok: true, item: { animeId, titleAr, descriptionAr, updatedAt: translations.overrides[animeId].updatedAt } });
          }
          if (req.method === 'DELETE') {
            delete translations.overrides[animeId];
            saveTranslations();
            return sendJson(res, 200, { ok: true, deleted: true, animeId });
          }
        }
        const collMatch = /^\/api\/admin\/(featured|announcements|ads|media|categories|manualEpisodes)(?:\/(.+))?$/.exec(p);
        if (collMatch) {
          const [, name, rawId] = collMatch;
          const id = rawId ? safeDecode(rawId) : null;
          if (!id && req.method === 'GET') return sendJson(res, 200, { items: store[name] });
          if (!id && req.method === 'POST') {
            const b = await readBody(req);
            const record = sanitizeRecord(name, b, { id: crypto.randomUUID(), createdAt: Date.now() });
            const missing = COLLECTION_REQUIRED[name].filter(f => !record[f]);
            if (missing.length) return sendJson(res, 400, { error: 'missing_fields', fields: missing });
            store[name].push(record); saveStore();
            return sendJson(res, 201, { item: record });
          }
          if (id && req.method === 'PUT') {
            const idx = store[name].findIndex(r => r.id === id);
            if (idx < 0) return sendJson(res, 404, { error: 'not_found' });
            const b = await readBody(req);
            store[name][idx] = sanitizeRecord(name, b, store[name][idx]);
            saveStore();
            return sendJson(res, 200, { item: store[name][idx] });
          }
          if (id && req.method === 'DELETE') {
            store[name] = store[name].filter(r => r.id !== id); saveStore();
            return sendJson(res, 200, { ok: true });
          }
        }
        return sendJson(res, 404, { error: 'not_found' });
      }

      return sendJson(res, 404, { error: 'not_found' });
    }
    // static — ترويسات كاش + حقن رقم بناء واحد (مصدره package.json +
    // بصمة محتوى ملفات الهيكل، فلا مزامنة يدوية لرقم الإصدار في 4 أماكن
    // وأي إصلاح ساخن يغيّر ?v= واسم كاش SW تلقائيًا).
    const decoded = safeDecode(p);
    if (decoded.endsWith('.b64')) return sendJson(res, 404, { error: 'not_found' });
    const buildInfo = (() => {
      const files = ['index.html', 'app.js', 'styles.css', 'sw.js', 'forum.js', 'forum.css'];
      const key = files.map(f => {
        try { const st = fs.statSync(path.join(PUB, f)); return `${f}:${st.size}:${Math.trunc(st.mtimeMs)}`; }
        catch { return `${f}:missing`; }
      }).join('|');
      const cache = globalThis.__musashiAnimeBuild;
      if (cache && cache.key === key) return cache;
      let version = '0.0.0';
      try { version = String(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version || version); } catch {}
      const hash = crypto.createHash('sha256');
      for (const f of files) {
        try { hash.update(fs.readFileSync(path.join(PUB, f))); } catch { hash.update(f); }
        hash.update('\0');
      }
      const info = { key, version, build: `${version}-${hash.digest('hex').slice(0, 10)}` };
      globalThis.__musashiAnimeBuild = info;
      return info;
    })();
    const injectBuild = (text) => String(text)
      .replace(/\?v=\d+\.\d+\.\d+/g, `?v=${buildInfo.build}`)
      .replace(/(musashi-anime-v\d+-)\d+\.\d+\.\d+/g, `$1${buildInfo.build}`);
    const NO_STORE = {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'CDN-Cache-Control': 'no-store',
      'Cloudflare-CDN-Cache-Control': 'no-store',
    };
    if (decoded === '/version.json' && (req.method === 'GET' || req.method === 'HEAD')) {
      return sendJson(res, 200, { version: buildInfo.version, build: buildInfo.build, service: 'musashi-anime-news' });
    }
    if (decoded === '/favicon.ico') {
      res.writeHead(302, { Location: `${BASE_PATH}/logo.webp?v=${buildInfo.build}`, ...NO_STORE });
      return res.end();
    }
    if (['/login', '/register', '/forgot'].includes(decoded)) {
      res.writeHead(302, { Location: `${BASE_PATH}/#${decoded}`, ...NO_STORE });
      return res.end();
    }
    let file = decoded === '/' ? '/index.html' : decoded;
    const full = path.normalize(path.join(PUB, file));
    const insidePub = full === PUB || full.startsWith(PUB + path.sep);
    /* الصور الثنائية محفوظة في المستودع نصًا (.webp.b64): تُفكّ مرة وتُخزَّن.
       Last-Modified/ETag من ملف .b64 الفعلي — لا «الآن» عند كل طلب. */
    if (insidePub && !fs.existsSync(full)
        && path.extname(full).toLowerCase() === '.webp') {
      const buf = b64AssetBuffer(full + '.b64');
      if (buf) {
        let mtime = null;
        try { mtime = fs.statSync(full + '.b64').mtime; } catch {}
        const etag = `W/"${buf.length}-${mtime ? Math.trunc(mtime.getTime()) : 0}"`;
        if (req.headers['if-none-match'] === etag) {
          res.writeHead(304, { ETag: etag, 'Cache-Control': 'public, max-age=86400', ...SECURITY_HEADERS });
          return res.end();
        }
        res.writeHead(200, { 'Content-Type': MIME['.webp'],
          'Cache-Control': 'public, max-age=86400', ETag: etag,
          ...(mtime ? { 'Last-Modified': mtime.toUTCString() } : {}),
          ...SECURITY_HEADERS });
        return res.end(req.method === 'HEAD' ? undefined : buf);
      }
    }
    if (!insidePub || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      // ملف مفقود بامتداد = 404 صادق؛ مسار بلا امتداد = رابط SPA عميق
      if (/\.[a-z0-9]{2,5}$/i.test(decoded)) return sendJson(res, 404, { error: 'not_found' });
      const idx = path.join(PUB, 'index.html');
      return sendBody(res, 200, Buffer.from(injectBuild(fs.readFileSync(idx, 'utf8'))),
        { 'Content-Type': MIME['.html'], ...NO_STORE });
    }
    const stat = fs.statSync(full);
    const ext = path.extname(full).toLowerCase();
    const isSw = file === '/sw.js';
    const isHtml = ext === '.html';
    const isCode = ['.js', '.css', '.webmanifest'].includes(ext);
    const etag = `W/"${stat.size}-${Math.trunc(stat.mtimeMs)}-${buildInfo.build}"`;
    // إعادة تحقق شرطية للأصول القابلة للتخزين؛ SW/HTML دائمًا 200 جديد
    if (!isSw && !isHtml && req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, ...SECURITY_HEADERS });
      return res.end();
    }
    const staticHeaders = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      ...(isSw || isHtml ? NO_STORE
        : isCode ? { 'Cache-Control': 'no-cache, must-revalidate',
            'CDN-Cache-Control': 'no-store',
            'Cloudflare-CDN-Cache-Control': 'no-store' }
        : { 'Cache-Control': 'public, max-age=86400' }),
      ETag: etag,
      'Last-Modified': stat.mtime.toUTCString(),
      ...(isSw ? { 'Service-Worker-Allowed': `${BASE_PATH}/` } : {})
    };
    if (isHtml || isCode)
      return sendBody(res, 200, Buffer.from(injectBuild(fs.readFileSync(full, 'utf8'))), staticHeaders);
    res.writeHead(200, { ...staticHeaders, ...SECURITY_HEADERS });
    if (req.method === 'HEAD') return res.end();
    return res.end(fs.readFileSync(full));
  } catch (e) {
    if (!e.status || e.status >= 500) console.error(e);
    sendJson(res, e.status || 500, { error: e.status && e.status < 500 ? 'bad_request' : 'upstream_or_server_error',
      message: e.status === 503 ? 'تعذّر جلب البيانات من المصدر الآن، حاول بعد قليل.' : e.status && e.status < 500 ? e.message : 'حدث خطأ في الخادم، حاول لاحقًا.' });
  }
});
if (process.env.NODE_ENV !== 'test') {
  server.listen(PORT, HOST, () => console.log(`Musashi Anime on http://${HOST}:${PORT}${BASE_PATH}/`));
  console.log(`[anime-mail] SMTP configured: ${smtpConfigured() ? 'yes' : 'NO'} (host=${SMTP.host || '-'} port=${SMTP.port} secure=${SMTP.secure})`);
  // Scheduled news goes live by the clock even with no readers.
  try { cleanupStalePending(); } catch {}
  const sweepTimer = setInterval(() => { try { cleanupStalePending(); } catch {} try { sweepScheduledNews(); } catch (e) { console.warn('[anime] scheduled sweep failed', e?.message); } }, 60_000);
  sweepTimer.unref?.();
}
export { server, currentSeason, nextSeason, normAniList, normJikan, translateText, translationConfigured, sourcesPayload };
