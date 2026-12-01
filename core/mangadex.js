/**
 * 🔱 MUSASHI BOT · core/mangadex.js
 * عميل MangaDex API الرسمي المفتوح — مصدر قانوني يوفر API عاماً للبحث والقراءة.
 * https://api.mangadex.org/docs/
 *
 * الالتزامات:
 *  - حدود المعدل الرسمية: ~5 طلبات/ثانية للـ API، و~40 صورة/دقيقة (ننحدر تحتها بهامش أمان).
 *  - تخزين مؤقت للاستعلامات لتقليل الطلبات (البحث/التفاصيل 10 دقائق، الفصول 10، روابط الصور 4).
 *  - محتوى آمن فقط (contentRating[]=safe) — لا نتجاوز أنظمة المصدر ولا الاشتراكات المدفوعة.
 *  - الفصول ذات externalUrl تعود لموقع الناشر الرسمي: نعرض رابط القراءة الرسمي ولا ننسخها.
 */

const DEFAULTS = Object.freeze({
  apiBase: "https://api.mangadex.org",
  uploadsBase: "https://uploads.mangadex.org/covers",
  timeoutMs: 15000,
  apiMinIntervalMs: 230,
  imageMinIntervalMs: 1650,
  searchTtlMs: 10 * 60 * 1000,
  feedTtlMs: 10 * 60 * 1000,
  atHomeTtlMs: 4 * 60 * 1000,
});

const config = { ...DEFAULTS };

export function configure(overrides = {}) {
  Object.assign(config, DEFAULTS, overrides || {});
}

export function resetConfig() {
  Object.assign(config, DEFAULTS);
}

const cache = new Map();
let lastApiCall = 0;
let lastImageCall = 0;

export function clearMangaCache() {
  cache.clear();
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function respectInterval(lastMark, minMs) {
  const wait = minMs - (Date.now() - lastMark);
  if (wait > 0) await sleep(wait);
}

function cacheGet(key, ttl) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value;
  if (hit) cache.delete(key);
  return null;
}

function cacheSet(key, value) {
  if (cache.size > 200) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
  cache.set(key, { at: Date.now(), value });
}

async function apiGetOnce(path, qs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const res = await fetch(`${config.apiBase}${path}${qs ? `?${qs}` : ""}`, {
      headers: { "User-Agent": "MUSASHI-Bot/5.0 (WhatsApp bot; personal use)", Accept: "application/json" },
      signal: controller.signal,
    });
    if (res.status === 429) throw new Error("RATE_LIMITED");
    if (res.status === 403) throw new Error("SOURCE_CHALLENGE");
    if (!res.ok) throw new Error(`MANGADEX_HTTP_${res.status}`);
    return res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function apiGet(path, params = {}, { ttl = config.searchTtlMs } = {}) {
  const qs = new URLSearchParams(params).toString();
  const key = `${path}?${qs}`;
  const cached = cacheGet(key, ttl);
  if (cached) return cached;

  let json;
  try {
    await respectInterval(lastApiCall, config.apiMinIntervalMs);
    lastApiCall = Date.now();
    json = await apiGetOnce(path, qs);
  } catch (e) {
    if (String(e?.message) !== "SOURCE_CHALLENGE") throw e;
    await new Promise((r) => setTimeout(r, 3000));
    await respectInterval(lastApiCall, config.apiMinIntervalMs);
    lastApiCall = Date.now();
    try {
      json = await apiGetOnce(path, qs);
    } catch (e2) {
      if (String(e2?.message) === "SOURCE_CHALLENGE") throw new Error("MANGADEX_CHALLENGE");
      throw e2;
    }
  }
  cacheSet(key, json);
  return json;
}

export function pickDisplayTitle(title, altTitles = []) {
  if (typeof title === "string" && title.trim()) return title;
  if (title?.ar) return title.ar;
  const ar = altTitles.find((t) => t && typeof t.ar === "string");
  if (ar) return ar.ar;
  if (title?.en) return title.en;
  const en = altTitles.find((t) => t && typeof t.en === "string");
  if (en) return en.en;
  const first = title && Object.values(title)[0];
  if (first) return first;
  const firstAlt = altTitles[0] && Object.values(altTitles[0])[0];
  return firstAlt || "بدون اسم";
}

export function pickEnglishTitle(title, altTitles = []) {
  if (title?.en) return title.en;
  const en = altTitles.find((t) => t && typeof t.en === "string");
  if (en) return en.en;
  return "";
}

export function normalizeStatus(status) {
  return { ongoing: "مستمر", completed: "مكتمل", hiatus: "متوقف مؤقتاً", cancelled: "ملغي" }[status] || "غير معروف";
}

export function coverUrlOf(item, { size = "512" } = {}) {
  try {
    const cover = (item.relationships || []).find((r) => r.type === "cover_art");
    const fileName = cover?.attributes?.fileName;
    const id = item.id;
    if (!id || !fileName) return null;
    return `${config.uploadsBase}/${id}/${fileName}.${size}.jpg`;
  } catch {
    return null;
  }
}

export function parseManga(item) {
  const a = item?.attributes || {};
  const altTitles = Array.isArray(a.altTitles) ? a.altTitles : [];
  return {
    id: item.id,
    title: pickDisplayTitle(a.title, altTitles),
    titleEn: pickEnglishTitle(a.title, altTitles),
    altTitles: altTitles.slice(0, 4).map((t) => Object.values(t)[0]).filter(Boolean),
    status: a.status || "unknown",
    statusLabel: normalizeStatus(a.status),
    tags: (a.tags || []).map((t) => t?.attributes?.name?.ar || t?.attributes?.name?.en).filter(Boolean).slice(0, 6),
    lastChapter: a.lastChapter || null,
    description: (a.description?.ar || a.description?.en || "").trim(),
    coverUrl: coverUrlOf(item),
    originalLanguage: a.originalLanguage || "",
    year: a.year || null,
    externalUrl: a.externalUrl || null,
  };
}

function authorNames(items) {
  const author = items.find((r) => r.type === "author");
  const artist = items.find((r) => r.type === "artist");
  const name = (r) => r?.attributes?.name || "";
  return { author: name(author), artist: name(artist) };
}

export async function searchManga(query, { limit = 8 } = {}) {
  const json = await apiGet("/manga", {
    title: String(query).slice(0, 80),
    limit: String(limit),
    "includes[]": "cover_art",
    "contentRating[]": "safe",
    hasAvailableChapters: "true",
  });
  return (json.data || []).map(parseManga);
}

export async function listPopular({ limit = 8 } = {}) {
  const json = await apiGet("/manga", {
    limit: String(limit),
    "includes[]": "cover_art",
    "contentRating[]": "safe",
    hasAvailableChapters: "true",
    "order[followedCount]": "desc",
  });
  return (json.data || []).map(parseManga);
}

export async function listLatest({ limit = 8 } = {}) {
  const json = await apiGet("/manga", {
    limit: String(limit),
    "includes[]": "cover_art",
    "contentRating[]": "safe",
    hasAvailableChapters: "true",
    "order[latestUploadedChapter]": "desc",
  });
  return (json.data || []).map(parseManga);
}

export async function getMangaDetails(id) {
  const json = await apiGet(`/manga/${id}`, {
    "includes[]": ["cover_art", "author", "artist"],
  }, { ttl: config.searchTtlMs });
  if (!json?.data) return null;
  const parsed = parseManga(json.data);
  const { author, artist } = authorNames(json.data.relationships || []);
  return { ...parsed, author, artist };
}

/** قائمة الفصول المتاحة (مرتبة من الأحدث للأقدم) مع تفضيل الترجمة العربية. */
export async function getChapters(id, { langs = ["ar", "en"], limit = 500 } = {}) {
  const params = {
    limit: String(Math.min(limit, 500)),
    "order[chapter]": "desc",
    "contentRating[]": "safe",
  };
  for (const l of langs) params["translatedLanguage[]"] = l;
  const json = await apiGet(`/manga/${id}/feed`, params, { ttl: config.feedTtlMs });
  const seen = new Set();
  const out = [];
  for (const item of json.data || []) {
    const a = item.attributes || {};
    if (a.externalUrl) continue;
    const key = a.chapter != null ? `ch:${a.chapter}` : `id:${item.id}`;
    const rank = a.translatedLanguage === "ar" ? 0 : 1;
    const existingIdx = out.findIndex((c) => c.key === key);
    if (existingIdx >= 0) {
      if (rank < out[existingIdx].langRank) out[existingIdx] = makeChapter(item, key, rank);
      continue;
    }
    out.push(makeChapter(item, key, rank));
    seen.add(key);
  }
  return out;
}

function makeChapter(item, key, langRank) {
  const a = item.attributes || {};
  return {
    id: item.id,
    key,
    chapter: a.chapter != null ? String(a.chapter) : null,
    title: (a.title || "").trim(),
    pages: Number(a.pages || 0),
    lang: a.translatedLanguage || "",
    langRank,
    publishAt: a.publishAt || "",
  };
}

/** روابط صفحات الفصل (روابط مؤقتة من API@Home الرسمي — تُستهلك فوراً ولا تُخزن في DB). */
export async function getChapterPages(chapterId) {
  const json = await apiGet(`/at-home/server/${chapterId}`, {}, { ttl: config.atHomeTtlMs });
  const h = json?.chapter || {};
  const base = json?.baseUrl;
  if (!base || !Array.isArray(h.data) || !h.data.length) throw new Error("NO_PAGES");
  return {
    baseUrl: base,
    hash: h.hash,
    pages: h.data.map((f) => `${base}/data/${h.hash}/${f}`),
  };
}

export async function fetchImageBuffer(url) {
  await respectInterval(lastImageCall, config.imageMinIntervalMs);
  lastImageCall = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs * 2);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "MUSASHI-Bot/5.0 (personal reader)" },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`IMAGE_HTTP_${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

/** تنزيل صفحات متعددة بالتسلسل مع احترام حدود الصور. */
export async function fetchPageBuffers(urls, { onProgress } = {}) {
  const buffers = [];
  for (let i = 0; i < urls.length; i++) {
    buffers.push(await fetchImageBuffer(urls[i]));
    if (onProgress) onProgress(i + 1, urls.length);
  }
  return buffers;
}
