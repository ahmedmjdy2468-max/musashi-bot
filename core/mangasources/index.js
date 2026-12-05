/**
 * 🔱 MUSASHI BOT · core/mangasources/index.js
 * محرك المصادر الموحّد: بحث في عدة مصادر، توحيد النتائج، إزالة التكرار،
 * مراقبة صحة كل مصدر، استمرار البحث عند تعطل أي مصدر، وذاكرة مؤقتة.
 *
 * مراجع الأعمال: mdx:<uuid> (MangaDex) · nato:<slug> · mu:<id> · onma:<slug>
 * مراجع الفصول: <مرجع العمل>:<مرجع الفصل> أو mdx يبقى uuid خام (توافق قديم).
 */

import * as mangadex from "../mangadex.js";
import {
  searchNato, natoDetails, natoChapters, natoChapterPages, natoFetchImageBuffer,
  configureNato, resetNatoConfig,
} from "./nato.js";
import {
  searchMangaUpdates, mangaUpdatesDetails, configureMangaUpdates, resetMangaUpdatesConfig,
} from "./mangaupdates.js";
import { searchOnma, onmaDetails, configureOnma, resetOnmaConfig } from "./onma.js";

const DEFAULT_ADAPTERS = [
  {
    id: "mdx",
    label: "MangaDex",
    kind: "api",
    official: true,
    reading: "full",
    search: (q, o) => mangadex.searchManga(q, o),
    details: (ref) => mangadex.getMangaDetails(String(ref).replace(/^mdx:/, "")),
    chapters: (ref) => mangadex.getChapters(String(ref).replace(/^mdx:/, "")),
    chapterPages: (chapterRef) => mangadex.getChapterPages(chapterRef),
    fetchImageBuffer: (url) => mangadex.fetchImageBuffer(url),
    officialUrl: (ref) => `https://mangadex.org/title/${String(ref).replace(/^mdx:/, "")}`,
  },
  {
    id: "nato",
    label: "NatoManga",
    kind: "scrape",
    official: false,
    reading: "full",
    search: (q, o) => searchNato(q, o),
    details: (ref) => natoDetails(ref),
    chapters: (ref) => natoChapters(ref),
    chapterPages: (chapterRef) => natoChapterPages(chapterRef),
    fetchImageBuffer: (url) => natoFetchImageBuffer(url),
    officialUrl: (ref) => `https://www.natomanga.com/manga/${String(ref).replace(/^nato:/, "")}`,
  },
  {
    id: "mu",
    label: "MangaUpdates",
    kind: "api",
    official: true,
    reading: "link-only",
    search: (q, o) => searchMangaUpdates(q, o),
    details: (ref) => mangaUpdatesDetails(ref),
    chapters: () => Promise.resolve([]),
    chapterPages: () => Promise.reject(new Error("NO_PAGES")),
    fetchImageBuffer: () => Promise.reject(new Error("NO_PAGES")),
    officialUrl: (ref) => `https://www.mangaupdates.com/series.html?id=${String(ref).replace(/^mu:/, "")}`,
  },
  {
    id: "onma",
    label: "اونما (عربي)",
    kind: "scrape",
    official: false,
    reading: "link-only",
    search: (q, o) => searchOnma(q, o),
    details: (ref) => onmaDetails(ref),
    chapters: () => Promise.resolve([]),
    chapterPages: () => Promise.reject(new Error("NO_PAGES")),
    fetchImageBuffer: () => Promise.reject(new Error("NO_PAGES")),
    officialUrl: (ref) => `https://onma.me/manga/${String(ref).replace(/^onma:/, "")}`,
  },
];

let ADAPTERS = DEFAULT_ADAPTERS;

let CUSTOM_ADAPTERS = [];

/** تسجيل مصدر شخصي ديناميكي (مرآة MangaDex متوافقة أضافها عضو) — إضافي ولا يمس المحوّلات الرسمية. */
export function registerCustomAdapter(adapter) {
  if (!adapter?.id || typeof adapter.search !== "function") throw new Error("ADAPTER_INVALID");
  if (ADAPTERS.some((a) => a.id === adapter.id)) return false;
  CUSTOM_ADAPTERS.push(adapter);
  ADAPTERS = [...CUSTOM_ADAPTERS, ...DEFAULT_ADAPTERS];
  refreshRefRe();
  return true;
}

/** إزالة كل المُحوّلات الشخصية المسجلة (تُعاد بناؤها من UltraDB عند الحاجة). */
export function clearCustomAdapters() {
  CUSTOM_ADAPTERS = [];
  ADAPTERS = DEFAULT_ADAPTERS;
  refreshRefRe();
}

/** خطّاف للاختبارات فقط: يستبدل المحوّلات بمحاكيات محلية. */
export function setAdaptersForTests(list) {
  if (!Array.isArray(list) || !list.length) throw new Error("ADAPTERS_LIST_REQUIRED");
  for (const a of list) {
    if (!a?.id || typeof a.search !== "function") throw new Error("ADAPTER_INVALID");
  }
  ADAPTERS = list;
}

export function resetAdapters() {
  ADAPTERS = DEFAULT_ADAPTERS;
  refreshRefRe();
}

export const SOURCES_INFO = [
  { id: "mdx", label: "MangaDex", official: true, reading: "كامل", note: "API رسمي مفتوح — قراءة وتحميل" },
  { id: "nato", label: "NatoManga", official: false, reading: "كامل", note: "قراءة وتحميل CBZ (صفحات WebP)" },
  { id: "mu", label: "MangaUpdates", official: true, reading: "بيانات", note: "API رسمي — بيانات وروابط رسمية" },
  { id: "onma", label: "اونما", official: false, reading: "رابط فقط", note: "عربي — القراءة عبر JS/كابتشا فلن نتجاوزها" },
  { id: "webtoon", label: "WEBTOON", official: true, reading: "رابط فقط", note: "بحث غير متاح برمجياً — الرابط الرسمي" },
  { id: "mangaplus", label: "Manga Plus", official: true, reading: "رابط فقط", note: "رسمي من شويشا — الروابط مباشرة" },
  { id: "reaper", label: "Reaper Scans", official: false, reading: "غير مدعوم", note: "Cloudflare — لن نتجاوز الحماية" },
  { id: "manhwatop", label: "ManhwaTop", official: false, reading: "غير مدعوم", note: "Cloudflare — لن نتجاوز الحماية" },
  { id: "bato", label: "Bato.to", official: false, reading: "مغلق", note: "الموقع أُغلق رسمياً" },
];

const health = new Map();

function markHealth(id, ok, error = null) {
  const prev = health.get(id) || { ok: true, consecutiveFails: 0, lastError: null, lastOkAt: null, lastErrorAt: null };
  prev.ok = ok;
  if (ok) {
    prev.consecutiveFails = 0;
    prev.lastError = null;
    prev.lastOkAt = Date.now();
  } else {
    prev.consecutiveFails += 1;
    prev.lastError = String(error || "غير معروف").slice(0, 60);
    prev.lastErrorAt = Date.now();
  }
  health.set(id, prev);
}

export function getSourceHealth() {
  const base = new Map(ADAPTERS.map((a) => [a.id, { ...a, hasSearch: typeof a.search === "function" }]));
  for (const info of SOURCES_INFO) {
    if (!base.has(info.id)) base.set(info.id, { id: info.id, label: info.label, hasSearch: false, info });
  }
  return [...base.values()].map((a) => ({
    id: a.id,
    label: a.info?.label || a.label,
    searchable: a.hasSearch,
    note: a.info?.note || (a.official ? "API رسمي" : "موقع غير رسمي"),
    reading: a.info?.reading || a.reading,
    status: health.get(a.id) || { ok: true, consecutiveFails: 0, lastError: null, lastOkAt: null, lastErrorAt: null },
  }));
}

export function resetHealth() {
  health.clear();
}

function buildRefRe() {
  return new RegExp("^(" + ADAPTERS.map((a) => a.id).join("|") + "):[^\\s]+$");
}

let REF_RE = buildRefRe();

function refreshRefRe() {
  REF_RE = buildRefRe();
}

export function adapterFor(ref) {
  const raw = String(ref || "");
  const m = raw.match(REF_RE);
  if (!m) {
    // مرجع عادي بلا بادئة (UUID قديم) = MangaDex؛ أي بادئة غير معروفة = مصدر مجهول.
    return /^[\w-]+$/.test(raw) ? ADAPTERS.find((a) => a.id === "mdx") : null;
  }
  return ADAPTERS.find((a) => a.id === m[1]) || null;
}

export function normalizeTitleKey(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .trim();
}

const cache = new Map();
const CACHE_CAP = 200;

function cacheGet(key, ttlMs) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value;
  if (hit) cache.delete(key);
  return null;
}

function cacheSet(key, value) {
  if (cache.size >= CACHE_CAP) {
    const first = cache.keys().next().value;
    cache.delete(first);
  }
  cache.set(key, { at: Date.now(), value });
}

export function clearMangaSourcesCache() {
  cache.clear();
}

let searchTtlMs = 5 * 60 * 1000;

export function configureSources(overrides = {}) {
  if (overrides.searchTtlMs) searchTtlMs = overrides.searchTtlMs;
  if (overrides.nato) configureNato(overrides.nato);
  if (overrides.mangaupdates) configureMangaUpdates(overrides.mangaupdates);
  if (overrides.onma) configureOnma(overrides.onma);
  if (overrides.mangadex) mangadex.configure(overrides.mangadex);
}

export function resetSourcesConfig() {
  searchTtlMs = 5 * 60 * 1000;
  resetNatoConfig();
  resetMangaUpdatesConfig();
  resetOnmaConfig();
  mangadex.resetConfig();
}

async function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label}_TIMEOUT`)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** يوحّد نتيجة أي محول لشكل موحّد يحمل اسم المصدر. */
function tagResult(result, adapter) {
  if (!result) return null;
  return {
    ...result,
    ref: result.ref || `${adapter.id}:${result.id || ""}`,
    sourceId: adapter.id,
    sourceLabel: adapter.label,
    sourceOfficial: adapter.official,
    sourceReading: adapter.reading,
  };
}

/**
 * بحث موحّد في كل المصادر مع تجاهل المتعطل (allSettled) وإزالة التكرار.
 * @returns {Promise<{results: Array, sourcesTried: Array, sourcesFailed: Array}>}
 */
export async function searchAll(query, { limitPerSource = 6, timeoutMs = 12000, sourceIds } = {}) {
  const sourcesTried = [];
  const sourcesFailed = [];

  const allowed = Array.isArray(sourceIds) ? new Set(sourceIds.map(String)) : null;
  const adapters = ADAPTERS.filter((adapter) => !allowed || allowed.has(adapter.id));
  const settled = await Promise.allSettled(
    adapters.map(async (adapter) => {
      const res = await withTimeout(adapter.search(query, { limit: limitPerSource }), timeoutMs, adapter.id.toUpperCase());
      return res;
    })
  );

  const merged = [];
  const byKey = new Map();
  settled.forEach((s, i) => {
    const adapter = adapters[i];
    sourcesTried.push(adapter.id);
    if (s.status === "rejected") {
      markHealth(adapter.id, false, s.reason?.message || s.reason);
      sourcesFailed.push(adapter.id);
      return;
    }
    markHealth(adapter.id, true);
    for (const r of (s.value || []).slice(0, limitPerSource)) {
      const tagged = tagResult(r, adapter);
      if (!tagged?.title) continue;
      const key = normalizeTitleKey(tagged.titleEn || tagged.title);
      const existing = byKey.get(key);
      if (existing) {
        existing.alsoOn.push({ sourceId: tagged.sourceId, sourceLabel: tagged.sourceLabel, ref: tagged.ref });
      } else {
        tagged.alsoOn = [];
        byKey.set(key, tagged);
        merged.push(tagged);
      }
    }
  });

  return { results: merged.slice(0, 12), sourcesTried, sourcesFailed };
}

export async function getDetails(ref) {
  const adapter = adapterFor(ref);
  if (!adapter) throw new Error("SOURCE_UNKNOWN");
  const key = `details:${ref}`;
  const cached = cacheGet(key, searchTtlMs);
  if (cached) return cached;
  try {
    const d = tagResult(await adapter.details(ref), adapter);
    cacheSet(key, d);
    markHealth(adapter.id, true);
    return d;
  } catch (e) {
    markHealth(adapter.id, false, e?.message);
    throw e;
  }
}

export async function getChapters(ref) {
  const adapter = adapterFor(ref);
  if (!adapter) throw new Error("SOURCE_UNKNOWN");
  const key = `chapters:${ref}`;
  const cached = cacheGet(key, searchTtlMs);
  if (cached) return cached;
  try {
    const chs = await adapter.chapters(ref);
    cacheSet(key, chs);
    markHealth(adapter.id, true);
    return chs;
  } catch (e) {
    markHealth(adapter.id, false, e?.message);
    throw e;
  }
}

export async function getChapterPages(chapterRef) {
  const raw = String(chapterRef || "");
  const isNato = /^nato:/.test(raw);
  const isMadara = /^madara[_a-z0-9]+:/i.test(raw);
  let adapter;
  let arg = raw;
  if (isNato) {
    adapter = adapterFor("nato:x");
    arg = raw;
  } else if (isMadara) {
    // madara_<id>:<slug>:<chapter> — adapter id is first segment
    const id = raw.split(":")[0];
    adapter = ADAPTERS.find((a) => a.id === id) || adapterFor(raw);
    arg = raw;
  } else {
    adapter = adapterFor(raw);
    arg = raw.replace(/^nato:[^:]+:/, "");
  }
  if (!adapter) throw new Error("SOURCE_UNKNOWN");
  try {
    const pages = await adapter.chapterPages(arg);
    markHealth(adapter.id, true);
    return pages;
  } catch (e) {
    markHealth(adapter.id, false, e?.message);
    throw e;
  }
}

function adapterForImageUrl(url) {
  const u = String(url || "");
  if (/2xstorage\.com|natomanga|saiyanmanga/.test(u)) return adapterFor("nato:x");
  // Prefer a Madara adapter whose origin matches the image host
  try {
    const host = new URL(u).hostname;
    const madara = ADAPTERS.find((a) => a.id?.startsWith("madara") && a.origin && host && u.includes(new URL(a.origin).hostname));
    if (madara) return madara;
  } catch {}
  const anyMadara = ADAPTERS.find((a) => a.id?.startsWith("madara") && typeof a.fetchImageBuffer === "function");
  if (anyMadara && !/mangadex\.org|mgdex/i.test(u)) return anyMadara;
  return adapterFor("mdx:x");
}

export async function fetchImageBuffer(url) {
  return adapterForImageUrl(url).fetchImageBuffer(url);
}

/** جلب متسلسل لصفحات فصل عبر المحوّل المطابق لرابط كل صورة. */
export async function fetchPageBuffers(urls, { onProgress } = {}) {
  const buffers = [];
  for (let i = 0; i < urls.length; i++) {
    buffers.push(await fetchImageBuffer(urls[i]));
    if (onProgress) onProgress(i + 1, urls.length);
  }
  return buffers;
}

export function officialUrlFor(ref) {
  const adapter = adapterFor(ref);
  return adapter ? adapter.officialUrl(ref) : null;
}

export function sourceLabelFor(ref) {
  const adapter = adapterFor(ref);
  return adapter ? adapter.label : "غير معروف";
}

export function isReadableSource(ref) {
  const adapter = adapterFor(ref);
  return adapter ? adapter.reading === "full" : false;
}

/** يضع وسم مصدر موحّد على نتيجة خام من محوّل معروف (مثل قوائم الشعبية/الجديدة من MangaDex). */
export function tagAs(result, sourceId) {
  const adapter = ADAPTERS.find((a) => a.id === sourceId);
  return adapter ? tagResult(result, adapter) : null;
}
