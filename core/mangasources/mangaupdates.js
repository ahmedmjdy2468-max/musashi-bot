/**
 * 🔱 MUSASHI BOT · core/mangasources/mangaupdates.js
 * محوّل MangaUpdates — API رسمي عام (api.mangaupdates.com) لبيانات الأعمال والروابط الرسمية.
 * لا يوفر قراءة صفحات — النتائج تُعرض مع رابط القراءة الرسمي.
 */

const config = {
  apiBase: "https://api.mangaupdates.com",
  timeoutMs: 15000,
  minIntervalMs: 900,
};

export function configureMangaUpdates(overrides = {}) {
  Object.assign(config, overrides);
}

export function resetMangaUpdatesConfig() {
  config.apiBase = "https://api.mangaupdates.com";
  config.timeoutMs = 15000;
  config.minIntervalMs = 900;
}

let lastCall = 0;

async function respectInterval() {
  const wait = lastCall + config.minIntervalMs - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}

async function apiRequest(path, { method = "GET", body } = {}) {
  await respectInterval();
  lastCall = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const res = await fetch(`${config.apiBase}${path}`, {
      method,
      headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    if (res.status === 429) throw new Error("RATE_LIMITED");
    if (!res.ok) throw new Error(`MANGAUPDATES_HTTP_${res.status}`);
    return res.json();
  } finally {
    clearTimeout(timer);
  }
}

export function parseSeriesItem(item) {
  const title = item?.title || "";
  const ref = item?.series_id ? `mu:${item.series_id}` : null;
  if (!ref || !title) return null;
  return {
    ref,
    title,
    titleEn: title,
    cover: item?.image?.url?.url || item?.image?.url || null,
    statusLabel: item?.status || "",
    lastChapter: item?.last_updated?.chapter || null,
    lang: "en",
  };
}

export async function searchMangaUpdates(query, { limit = 6 } = {}) {
  const json = await apiRequest("/v1/series/search", { method: "POST", body: { search: query } });
  const items = (json?.results || []).slice(0, limit);
  return items.map((r) => parseSeriesItem(r?.record)).filter(Boolean);
}

export function parseSeriesDetail(json) {
  const id = json?.series_id;
  if (!id) throw new Error("MANGAUPDATES_NOT_FOUND");
  return {
    ref: `mu:${id}`,
    title: json.title || "",
    titleEn: json.title || "",
    cover: json?.image?.url?.url || json?.image?.url || null,
    author: json?.authors?.filter((a) => a.type === "Author").map((a) => a.name).join(", "),
    artist: json?.authors?.filter((a) => a.type === "Artist").map((a) => a.name).join(", "),
    statusLabel: json?.status || "",
    description: (json?.description || "").slice(0, 900),
    tags: (json?.genres || []).map((g) => g.genre).slice(0, 8),
    lang: "en",
    officialUrl: `https://www.mangaupdates.com/series.html?id=${id}`,
  };
}

export async function mangaUpdatesDetails(ref) {
  const id = String(ref).replace(/^mu:/, "");
  const json = await apiRequest(`/v1/series/${encodeURIComponent(id)}`);
  return parseSeriesDetail(json);
}
