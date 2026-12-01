/**
 * 📡 MUSASHI BOT · core/mangaSourcesUser.js
 * مصادر شخصية يضيفها العضو بنفسه من ويب المانها:
 * - كل مصدر = مرآة متوافقة مع MangaDex API (نفس المسارات) بعنوان HTTPS يختاره العضو.
 * - الحد الأقصى 3 مصادر لكل عضو، لا تكرار، ولا تجاوز لأنظمة أي مصدر (استخدام API الرسمي فقط).
 * - اختبار المصدر قبل الإضافة (/ping) وتسجيل المُحوّل ديناميكياً في محرك المصادر.
 * التخزين: global.db.manga.userSources[jid] = [{id, baseUrl, label, addedAt}] — UltraDB بلا فقدان بيانات.
 */

import { parseManga } from "./mangadex.js";
import { registerCustomAdapter, clearCustomAdapters } from "./mangasources/index.js";

export const USER_SOURCES_MAX = 3;
export const REPO_SOURCES_MAX = 8;
const BASE_MAX_LEN = 120;
const TEST_TIMEOUT_MS = 8000;

function sourcesRoot() {
  if (!global.db) global.db = {};
  if (!global.db.manga || typeof global.db.manga !== "object") global.db.manga = {};
  if (!global.db.manga.userSources || typeof global.db.manga.userSources !== "object") {
    global.db.manga.userSources = {};
  }
  return global.db.manga.userSources;
}

export function normalizeSourceBase(raw) {
  let s = String(raw || "").trim();
  if (!s) return null;
  if (!/^https:\/\//i.test(s)) return null;
  try {
    const u = new URL(s);
    if (!u.hostname || u.hostname.length < 4) return null;
    if (u.pathname && u.pathname !== "/" && !/^\/[A-Za-z0-9\-_/]*$/.test(u.pathname)) return null;
    return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

export function hashSourceId(baseUrl) {
  const s = String(baseUrl || "");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return `um${h.toString(36)}`;
}

export function listUserSources(jid) {
  const arr = sourcesRoot()[jid];
  return Array.isArray(arr) ? arr.map((s) => ({ ...s })) : [];
}

export function addUserSource(jid, rawBaseUrl, { now = Date.now() } = {}) {
  const base = normalizeSourceBase(rawBaseUrl);
  if (!base) return { ok: false, error: "عنوان المصدر يجب أن يكون رابط HTTPS صالحاً (مرآة متوافقة مع MangaDex API)." };
  const store = sourcesRoot();
  const arr = Array.isArray(store[jid]) ? store[jid] : [];
  if (arr.some((s) => s.baseUrl === base)) return { ok: false, error: "هذا المصدر مضاف عندك بالفعل." };
  if (arr.length >= USER_SOURCES_MAX) {
    return { ok: false, error: `الحد الأقصى ${USER_SOURCES_MAX} مصادر شخصية — احذف واحداً أولاً.` };
  }
  const entry = { id: hashSourceId(base), baseUrl: base, label: safeHost(base), addedAt: now };
  arr.push(entry);
  store[jid] = arr;
  global.db.touch?.();
  return { ok: true, source: { ...entry }, sources: arr.map((s) => ({ ...s })) };
}

function repoSourcesRoot() {
  if (!global.db) global.db = {};
  if (!global.db.manga || typeof global.db.manga !== "object") global.db.manga = {};
  if (!global.db.manga.repoSources || typeof global.db.manga.repoSources !== "object") {
    global.db.manga.repoSources = {};
  }
  return global.db.manga.repoSources;
}

export function listRepoSources(jid) {
  const arr = repoSourcesRoot()[jid];
  return Array.isArray(arr) ? arr.map((s) => ({ ...s })) : [];
}

export function addRepoSource(jid, rawBaseUrl, { label = "", lang = "all", repoUrl = "", now = Date.now() } = {}) {
  const base = normalizeSourceBase(rawBaseUrl);
  if (!base) return { ok: false, error: "عنوان المصدر غير صالح — يجب أن يكون HTTPS." };
  const store = repoSourcesRoot();
  const arr = Array.isArray(store[jid]) ? store[jid] : [];
  if (arr.some((s) => s.baseUrl === base)) return { ok: false, error: "هذا المصدر مفعّل عندك بالفعل." };
  if (arr.length >= REPO_SOURCES_MAX) {
    return { ok: false, error: `الحد الأقصى ${REPO_SOURCES_MAX} مصادر من المستودعات — عطّل واحدًا أولًا.` };
  }
  const entry = { id: hashSourceId(base), baseUrl: base, label, lang, repoUrl, addedAt: now };
  arr.push(entry);
  store[jid] = arr;
  global.db.touch?.();
  return { ok: true, source: { ...entry }, repoSources: arr.map((s) => ({ ...s })) };
}

export function removeRepoSource(jid, sourceId) {
  const store = repoSourcesRoot();
  const arr = Array.isArray(store[jid]) ? store[jid] : [];
  const idx = arr.findIndex((s) => s.id === String(sourceId || ""));
  if (idx < 0) return { ok: false, error: "لم أجد هذا المصدر المفعّل في قائمتك." };
  const [removed] = arr.splice(idx, 1);
  store[jid] = arr;
  global.db.touch?.();
  return { ok: true, removed: { ...removed }, repoSources: arr.map((s) => ({ ...s })) };
}

export function removeUserSource(jid, sourceId) {
  const store = sourcesRoot();
  const arr = Array.isArray(store[jid]) ? store[jid] : [];
  const idx = arr.findIndex((s) => s.id === String(sourceId || ""));
  if (idx < 0) return { ok: false, error: "لم أجد هذا المصدر في قائمتك." };
  const [removed] = arr.splice(idx, 1);
  store[jid] = arr;
  global.db.touch?.();
  return { ok: true, removed: { ...removed }, sources: arr.map((s) => ({ ...s })) };
}

function safeHost(base) {
  try { return new URL(base).hostname; } catch { return "مصدر"; }
}

export async function testSource(rawBaseUrl) {
  const base = normalizeSourceBase(rawBaseUrl);
  if (!base) return { ok: false, error: "عنوان غير صالح — يجب أن يكون رابط HTTPS." };
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/ping`, { signal: controller.signal });
    const text = (await res.text().catch(() => "")).trim().toLowerCase();
    if (!res.ok) return { ok: false, error: `المصدر رد بحالة HTTP ${res.status}.` };
    if (text && !text.includes("pong")) return { ok: false, error: "الاستجابة ليست من نقطة MangaDex API متوافقة." };
    return { ok: true, latencyMs: Date.now() - started, baseUrl: base, label: safeHost(base) };
  } catch (e) {
    return { ok: false, error: e?.name === "AbortError" ? "انتهت مهلة الاتصال بالمصدر." : "تعذّر الاتصال بالمصدر." };
  } finally {
    clearTimeout(timer);
  }
}

let lastMirrorCall = 0;

async function mirrorGet(base, path, params = {}) {
  const gap = Date.now() - lastMirrorCall;
  if (gap < 250) await new Promise((r) => setTimeout(r, 250 - gap));
  lastMirrorCall = Date.now();
  const qs = params instanceof URLSearchParams ? params.toString() : new URLSearchParams(params).toString();
  const url = `${base}${path}${qs ? `?${qs}` : ""}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`MIRROR_HTTP_${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function mirrorChapterOf(item) {
  const a = item?.attributes || {};
  if (a.externalUrl) return null;
  return {
    id: item.id,
    key: a.chapter != null ? `ch:${a.chapter}` : `id:${item.id}`,
    chapter: a.chapter != null ? String(a.chapter) : null,
    title: (a.title || "").trim(),
    pages: Number(a.pages || 0),
    lang: a.translatedLanguage || "",
    langRank: a.translatedLanguage === "ar" ? 0 : 1,
    publishAt: a.publishAt || "",
  };
}

export function buildMirrorAdapter(baseUrl, label = "") {
  const base = normalizeSourceBase(baseUrl);
  if (!base) throw new Error("MIRROR_BASE_INVALID");
  const id = hashSourceId(base);
  return {
    id,
    label: label || safeHost(base),
    kind: "api",
    official: false,
    reading: "full",
    search: async (q, { limit = 6 } = {}) => {
      const json = await mirrorGet(base, "/manga", {
        title: String(q).slice(0, 80),
        limit: String(limit),
        "includes[]": "cover_art",
        "contentRating[]": "safe",
        hasAvailableChapters: "true",
      });
      return (json.data || []).map(parseManga);
    },
    details: async (ref) => {
      const uuid = String(ref).replace(new RegExp(`^${id}:`), "");
      const json = await mirrorGet(base, `/manga/${uuid}`, { "includes[]": "cover_art" });
      return json?.data ? parseManga(json.data) : null;
    },
    chapters: async (ref) => {
      const uuid = String(ref).replace(new RegExp(`^${id}:`), "");
      const feedParams = new URLSearchParams();
      feedParams.append("limit", "500");
      feedParams.append("order[chapter]", "desc");
      feedParams.append("contentRating[]", "safe");
      feedParams.append("translatedLanguage[]", "ar");
      feedParams.append("translatedLanguage[]", "en");
      const json = await mirrorGet(base, `/manga/${uuid}/feed`, feedParams);
      const out = [];
      for (const item of json.data || []) {
        const ch = mirrorChapterOf(item);
        if (!ch) continue;
        const existing = out.findIndex((c) => c.key === ch.key);
        if (existing >= 0) {
          if (ch.langRank < out[existing].langRank) out[existing] = ch;
          continue;
        }
        out.push(ch);
      }
      return out;
    },
    chapterPages: async (chapterRef) => {
      const cid = String(chapterRef).replace(new RegExp(`^${id}:`), "");
      const json = await mirrorGet(base, `/at-home/server/${cid}`);
      const h = json?.chapter || {};
      if (!json?.baseUrl || !Array.isArray(h.data) || !h.data.length) throw new Error("NO_PAGES");
      return { baseUrl: json.baseUrl, hash: h.hash, pages: h.data.map((f) => `${json.baseUrl}/data/${h.hash}/${f}`) };
    },
    fetchImageBuffer: async (url) => {
      const gap = Date.now() - lastMirrorCall;
      if (gap < 250) await new Promise((r) => setTimeout(r, 250 - gap));
      lastMirrorCall = Date.now();
      const res = await fetch(url);
      if (!res.ok) throw new Error(`IMAGE_HTTP_${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    },
    officialUrl: (ref) => `${base}/title/${String(ref).replace(new RegExp(`^${id}:`), "")}`,
  };
}

const registered = new Map();

/** يسجّل مُحوّلات كل المصادر الشخصية المحفوظة في UltraDB (يُستدعى قبل أي بحث). */
export function syncUserAdapters() {
  const store = sourcesRoot();
  const repoStore = repoSourcesRoot();
  let added = 0;
  for (const arr of [...Object.values(store), ...Object.values(repoStore)]) {
    if (!Array.isArray(arr)) continue;
    for (const s of arr) {
      if (!s?.baseUrl || registered.has(s.id)) continue;
      try {
        registerCustomAdapter(buildMirrorAdapter(s.baseUrl, s.label));
        registered.set(s.id, s.baseUrl);
        added++;
      } catch {}
    }
  }
  return { registered: registered.size, added };
}

export function unregisterCustomAdapters() {
  clearCustomAdapters();
  registered.clear();
}

export function resetMangaSourcesUserForTests() {
  unregisterCustomAdapters();
  if (global.db?.manga) {
    delete global.db.manga.userSources;
    delete global.db.manga.repoSources;
  }
}
