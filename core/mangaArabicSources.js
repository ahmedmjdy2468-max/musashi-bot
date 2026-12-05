/**
 * Arabic web manga discovery feeds.
 * Fetches public listing/search pages with caching and strict per-host pacing.
 * Results are metadata + links; this module does not copy chapter pages or bypass challenges.
 */
export const ARABIC_MANGA_SOURCES = Object.freeze([
  { id:"mangalek", label:"مانجا ليك", origin:"https://mangalik.net", popular:"/", latest:"/", search:(q) => `/?s=${encodeURIComponent(q)}` },
  { id:"mangarabi", label:"مانجا عربي", origin:"https://mangarabi.com", popular:"/popular", latest:"/latest", search:(q) => `/search?q=${encodeURIComponent(q)}` },
  { id:"mangatek", label:"مانجاتك", origin:"https://mangatek.com", apiOrigin:"https://api.mangatek.com", popular:"/", latest:"/latest" },
  { id:"arabicmangaa", label:"Arabic Mangaa", origin:"https://arabicmangaa.com", popular:"/", latest:"/", search:(q) => `/catalog?q=${encodeURIComponent(q)}` },
  { id:"mangaarabia", label:"مانجا العربية", origin:"https://www.mangaarabia.com", popular:"/ar", latest:"/ar", search:() => "/ar" },
]);

const CACHE_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;
const MAX_HTML_BYTES = 3 * 1024 * 1024;
const PER_HOST_INTERVAL_MS = 1400;
const cache = new Map();
const lastHostRequest = new Map();
const hostQueues = new Map();
let testFetchHtml = null;

function decode(text) {
  return String(text || "")
    .replace(/&#x([\da-f]{1,6});/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/gi, " ");
}

function textOf(html) {
  return decode(String(html || "").replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ").trim());
}

function attr(tag, name) {
  const re = new RegExp(`\\b${name}\\s*=\\s*(["'])([\\s\\S]*?)\\1`, "i");
  return decode(tag.match(re)?.[2] || "").trim();
}

function toPublicUrl(raw, base) {
  try {
    const url = new URL(raw, base);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.href;
  } catch { return null; }
}

function titleFromAnchor(attrs, inner) {
  const title = attr(`<a ${attrs}>`, "title") || attr(`<a ${attrs}>`, "aria-label");
  if (title) return textOf(title).slice(0, 140);
  const contentTitle = inner.match(/<(?:strong|h[1-6])\b[^>]*data-content[^>]*>([\s\S]*?)<\/(?:strong|h[1-6])>/i)?.[1];
  if (contentTitle && textOf(contentTitle)) return textOf(contentTitle).slice(0, 100);
  const image = inner.match(/<img\b[^>]*>/i)?.[0] || "";
  const alt = attr(image, "alt") || attr(image, "title");
  if (alt) return textOf(alt).slice(0, 140);
  const heading = inner.match(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i)?.[1] || "";
  if (textOf(heading)) return textOf(heading).slice(0, 140);
  let text = textOf(inner).replace(/(?:الفصل|chapter)\s*[\d.]+.*$/i, "").trim();
  text = text.replace(/\s+(?:مكتمل|مستمر|منتهي|مانجا يابانية|مانهوا كورية|مانجا كورية|فانتازيا|أكشن|اكشن|مغامرات|رومانسي|دراما|كوميديا|شريحة من الحياة)\b[\s\S]*$/iu, "").trim();
  return text.slice(0, 100);
}

function isMangaPath(url, source) {
  const path = new URL(url).pathname.toLowerCase();
  if (source.id === "mangalek") return /\/manga\/[^/]+\/?$/.test(path);
  if (source.id === "mangatek") return /\/manga\/[^/]+\/?$/.test(path);
  if (source.id === "arabicmangaa") return /\/(?:manga|manhwa|webtoon)\/[^/]+\/?$/.test(path);
  if (source.id === "mangarabi") return /\/(?:manga|manhwa|webtoon|series)\/[^/]+\/?$/.test(path);
  if (source.id === "mangaarabia") return false;
  return false;
}

function extractItems(html, source, limit = 12) {
  if (source.id === "mangaarabia") {
    const out = [];
    const cards = String(html || "").split(/<div class="card titles-card">/i).slice(1);
    for (let i = 0; i < cards.length && out.length < limit; i++) {
      const card = cards[i].split(/<\/li>/i, 1)[0];
      const title = textOf(card.match(/<div class="card__title h5"[^>]*>([\s\S]*?)<\/div>/i)?.[1] || "");
      if (!title) continue;
      const img = card.match(/<img\b[^>]*>/i)?.[0] || "";
      const coverUrl = toPublicUrl(attr(img, "src"), source.origin);
      const slug = `official-${i + 1}`;
      out.push({ id:`ext:${source.id}:${slug}`, ref:`ext:${source.id}:${slug}`, title, coverUrl, sourceId:source.id, sourceLabel:source.label, sourceReading:"external", externalUrl:`${source.origin}/ar#s_titles` });
    }
    return out;
  }
  const out = [];
  const seen = new Set();
  const re = /<a\b([^>]*\bhref\s*=\s*(["'])([\s\S]*?)\2[^>]*)>([\s\S]*?)<\/a\s*>/gi;
  let match;
  while ((match = re.exec(String(html || ""))) && out.length < limit) {
    const href = toPublicUrl(match[3], source.origin);
    if (!href || new URL(href).hostname !== new URL(source.origin).hostname || !isMangaPath(href, source)) continue;
    const title = titleFromAnchor(match[1], match[4]);
    if (!title || title.length < 2 || /^(?:اقرأ|عرض|المزيد|التفاصيل|الفصل\s*\d+)$/i.test(title)) continue;
    const key = href.replace(/\/$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    const img = match[4].match(/<img\b[^>]*>/i)?.[0] || "";
    const rawCover = attr(img, "data-src") || attr(img, "data-lazy-src") || attr(img, "src");
    const coverUrl = rawCover && !/^data:/i.test(rawCover) ? toPublicUrl(rawCover, source.origin) : null;
    const slug = new URL(href).pathname.split("/").filter(Boolean).pop() || key;
    out.push({
      id:`ext:${source.id}:${slug}`, ref:`ext:${source.id}:${slug}`, title,
      coverUrl, sourceId:source.id, sourceLabel:source.label,
      sourceReading:"external", externalUrl:href,
    });
  }
  return out;
}

async function fetchHtml(url, source) {
  if (testFetchHtml) return testFetchHtml(url, source);
  const host = new URL(source.origin).host;
  const previous = hostQueues.get(host) || Promise.resolve();
  const queued = previous.catch(() => {}).then(async () => {
    const wait = (lastHostRequest.get(host) || 0) + PER_HOST_INTERVAL_MS - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastHostRequest.set(host, Date.now());
  });
  hostQueues.set(host, queued);
  await queued;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers:{ "User-Agent":"MUSASHI-Bot/5.0 (Arabic manga discovery)", Accept:"text/html,application/xhtml+xml", "Accept-Language":"ar,en;q=0.8" },
      signal:controller.signal, redirect:"follow",
    });
    if (response.status === 403 || response.status === 429 || response.status === 503) throw new Error("SOURCE_BLOCKED");
    if (!response.ok) throw new Error(`SOURCE_HTTP_${response.status}`);
    const declared = Number(response.headers.get("content-length") || 0);
    if (declared > MAX_HTML_BYTES) throw new Error("SOURCE_TOO_LARGE");
    const reader = response.body?.getReader();
    if (!reader) return await response.text();
    const chunks = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_HTML_BYTES) { await reader.cancel(); throw new Error("SOURCE_TOO_LARGE"); }
      chunks.push(value);
    }
    return new TextDecoder().decode(Buffer.concat(chunks));
  } finally { clearTimeout(timer); }
}

function cached(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) { cache.delete(key); return null; }
  return hit.value;
}

function cacheSet(key, value) {
  if (!cache.has(key) && cache.size >= 160) cache.delete(cache.keys().next().value);
  cache.set(key, { at:Date.now(), value });
}

async function requestSource(source, path, key, limit) {
  const cacheKey = `${source.id}:${key}`;
  const hit = cached(cacheKey);
  if (hit) return { source:source.id, label:source.label, ok:true, results:hit };
  try {
    const url = new URL(path, source.origin).href;
    const html = await fetchHtml(url, source);
    const results = extractItems(html, source, limit);
    cacheSet(cacheKey, results);
    return { source:source.id, label:source.label, ok:true, results };
  } catch (error) {
    return { source:source.id, label:source.label, ok:false, error:String(error?.message || "SOURCE_ERROR").slice(0,50), results:[] };
  }
}

async function requestSearchSource(source, query, limit) {
  const key = `search:${query.toLowerCase()}`;
  if (!source.searchApi && !source.apiOrigin) {
    const result = await requestSource(source, source.search(query), key, limit);
    if (source.id !== "mangaarabia" || !result.ok) return result;
    const q = query.toLocaleLowerCase("ar");
    return { ...result, results:result.results.filter((item) => item.title.toLocaleLowerCase("ar").includes(q)) };
  }
  const cacheKey = `${source.id}:${key}`;
  const hit = cached(cacheKey);
  if (hit) return { source:source.id, label:source.label, ok:true, results:hit };
  try {
    if (testFetchHtml) {
      const html = await testFetchHtml(source.search ? source.search(query) : `/api/manga?search=${encodeURIComponent(query)}`, source);
      const results = extractItems(html, source, limit);
      cacheSet(cacheKey, results);
      return { source:source.id, label:source.label, ok:true, results };
    }
    const apiOrigin = source.apiOrigin;
    const apiHost = new URL(apiOrigin).host;
    const previous = hostQueues.get(apiHost) || Promise.resolve();
    const queued = previous.catch(() => {}).then(async () => {
      const wait = (lastHostRequest.get(apiHost) || 0) + PER_HOST_INTERVAL_MS - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      lastHostRequest.set(apiHost, Date.now());
    });
    hostQueues.set(apiHost, queued);
    await queued;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let json;
    try {
      const apiPath = `/api/manga?search=${encodeURIComponent(query)}&limit=${Math.min(limit, 8)}`;
      const url = new URL(apiPath, apiOrigin);
      const response = await fetch(url, { headers:{"User-Agent":"MUSASHI-Bot/5.0 (Arabic manga discovery)", Accept:"application/json"}, signal:controller.signal, redirect:"error" });
      if (response.status === 403 || response.status === 429 || response.status === 503) throw new Error("SOURCE_BLOCKED");
      if (!response.ok) throw new Error(`SOURCE_HTTP_${response.status}`);
      const declared = Number(response.headers.get("content-length") || 0);
      if (declared > MAX_HTML_BYTES) throw new Error("SOURCE_TOO_LARGE");
      json = await response.json();
    } finally { clearTimeout(timer); }
    let results = [];
    const mangas = Array.isArray(json?.data?.mangas) ? json.data.mangas : [];
    results = mangas.slice(0, limit).flatMap((manga) => {
      const slug = String(manga?.slug || "").replace(/[^a-z0-9-]/gi, "");
      if (!slug || !manga?.title) return [];
      const externalUrl = new URL(`/manga/${slug}`, source.origin).href;
      return [{ id:`ext:${source.id}:${slug}`, ref:`ext:${source.id}:${slug}`, title:String(manga.title_ar || manga.title).slice(0,140), coverUrl:toPublicUrl(manga.cover_image, source.origin), sourceId:source.id, sourceLabel:source.label, sourceReading:"external", externalUrl }];
    });
    cacheSet(cacheKey, results);
    return { source:source.id, label:source.label, ok:true, results };
  } catch (error) {
    return { source:source.id, label:source.label, ok:false, error:String(error?.message || "SOURCE_ERROR").slice(0,50), results:[] };
  }
}

function mergeRoundRobin(sourceResults, limit) {
  const out = [];
  const max = Math.max(0, ...sourceResults.map((entry) => entry.results.length));
  for (let i = 0; i < max && out.length < limit; i++) {
    for (const entry of sourceResults) {
      if (entry.results[i]) out.push(entry.results[i]);
      if (out.length >= limit) break;
    }
  }
  return out;
}

export async function browseArabicManga(scope = "popular", { limit = 20 } = {}) {
  const safeLimit = Math.max(1, Math.min(40, Number(limit) || 20));
  const settled = await Promise.all(ARABIC_MANGA_SOURCES.map((source) =>
    requestSource(source, scope === "latest" ? source.latest : source.popular, scope === "latest" ? "latest" : "popular", safeLimit)
  ));
  const results = mergeRoundRobin(settled, safeLimit);
  return { results, sources:settled.map(({ source,label,ok,error,results:list }) => ({ source,label,ok,error,count:list.length })) };
}

export async function searchArabicManga(query, { limit = 20 } = {}) {
  const q = String(query || "").trim().slice(0, 80);
  if (!q) return { results:[], sources:[] };
  const safeLimit = Math.max(1, Math.min(40, Number(limit) || 20));
  const settled = await Promise.all(ARABIC_MANGA_SOURCES.map((source) => requestSearchSource(source, q, Math.min(safeLimit, 8))));
  const results = mergeRoundRobin(settled, safeLimit);
  return { results, sources:settled.map(({ source,label,ok,error,results:list }) => ({ source,label,ok,error,count:list.length })) };
}

export function setArabicMangaSourceFetcherForTests(fetcher) { testFetchHtml = fetcher; }
export function resetArabicMangaSourcesForTests() { cache.clear(); lastHostRequest.clear(); hostQueues.clear(); testFetchHtml = null; }
