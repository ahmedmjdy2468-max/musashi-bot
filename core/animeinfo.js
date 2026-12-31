/**
 * 🔱 MUSASHI BOT · core/animeinfo.js
 * مصدر معلومات الأنمي (مسلسلات وأفلام) — مجاني وبدون مفاتيح.
 * الأساسي: AniList GraphQL (تم التحقق منه حياً — أسرع وأغنى بيانات).
 * البديل: Kitsu JSON:API (تم التحقق منه حياً بقبول application/vnd.api+json).
 * ملاحظة صادقة: Jikan محجوب من بيئة التطوير هذه (فشل شبكة متكرر) ولا يُدّعى أنه يعمل.
 * لا نتائج مُخترَعة — كل ما يُعرض مأخوذ حرفياً من استجابة المصدر.
 */

import { arabicAnimeTitle, animeSearchTerm, genreAr } from "../lib/arabicMedia.js";

const ANILIST_URL = "https://graphql.anilist.co";
const KITSU_URL = "https://kitsu.io/api/edge";

const CACHE_TTL = 5 * 60 * 1000;
let CACHE_TTL_MS = CACHE_TTL;
const cache = new Map();

let fetchImpl = (...args) => fetch(...args);

export function configureAnimeInfo({ fetchImpl: f, cacheTtlMs } = {}) {
  if (typeof f === "function") fetchImpl = f;
  if (Number.isFinite(cacheTtlMs)) CACHE_TTL_MS = cacheTtlMs;
}

export function resetAnimeInfo() {
  fetchImpl = (...args) => fetch(...args);
  CACHE_TTL_MS = CACHE_TTL;
  cache.clear();
}

export function clearAnimeInfoCache() {
  cache.clear();
}

function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(key, value) {
  cache.set(key, { at: Date.now(), value });
  return value;
}

export function stripHtml(text) {
  return String(text || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

const STATUS_AR = {
  FINISHED: "مكتمل",
  RELEASING: "مستمر",
  NOT_YET_RELEASED: "لم يُعرض بعد",
  CANCELLED: "ملغي",
  HIATUS: "متوقف مؤقتاً",
};

const KITSU_STATUS_AR = {
  finished: "مكتمل",
  current: "مستمر",
  upcoming: "لم يُعرض بعد",
  tba: "غير محدد",
  unreleased: "لم يُعرض بعد",
};

const FORMAT_AR = {
  TV: "مسلسل",
  TV_SHORT: "مسلسل قصير",
  MOVIE: "فيلم",
  SPECIAL: "حلقة خاصة",
  OVA: "OVA",
  ONA: "ONA",
  MUSIC: "مقطع موسيقي",
};

const KITSU_FORMAT_AR = {
  TV: "مسلسل",
  TV_SHORT: "مسلسل قصير",
  movie: "فيلم",
  special: "حلقة خاصة",
  OVA: "OVA",
  ONA: "ONA",
  music: "مقطع موسيقي",
};

export function anilistStatusAr(status) {
  return STATUS_AR[status] || null;
}

export function kitsuStatusAr(status) {
  return KITSU_STATUS_AR[status] || null;
}

const ANILIST_MEDIA_FIELDS = `
  id
  idMal
  title { romaji english native }
  episodes
  duration
  genres
  averageScore
  description(asHtml: false)
  coverImage { large }
  status
  format
  seasonYear
  siteUrl
  trailer { id site }
`;

function normalizeAniListMedia(media) {
  if (!media?.id) return null;
  const trailerUrl =
    media.trailer?.id && media.trailer?.site === "youtube"
      ? `https://youtu.be/${media.trailer.id}`
      : null;
  return {
    id: `anilist:${media.id}`,
    title: arabicAnimeTitle(media.title?.english) || arabicAnimeTitle(media.title?.romaji) || media.title?.romaji || media.title?.english || media.title?.native || "بدون عنوان",
    titleAr: arabicAnimeTitle(media.title?.english) || arabicAnimeTitle(media.title?.romaji),
    titleOriginal: media.title?.romaji || media.title?.english || null,
    titleEn: media.title?.english || null,
    cover: media.coverImage?.large || null,
    description: stripHtml(media.description),
    episodes: Number.isFinite(media.episodes) ? media.episodes : null,
    duration: Number.isFinite(media.duration) ? media.duration : null,
    genres: Array.isArray(media.genres) ? media.genres.slice(0, 8).map(genreAr) : [],
    score: Number.isFinite(media.averageScore) ? media.averageScore : null,
    scoreScale: 100,
    status: media.status || null,
    statusAr: anilistStatusAr(media.status) || "غير محدد",
    format: media.format || null,
    formatAr: FORMAT_AR[media.format] || "عمل أنمي",
    year: media.seasonYear || null,
    siteUrl: media.siteUrl || `https://anilist.co/anime/${media.id}`,
    malId: media.idMal || null,
    malUrl: media.idMal ? `https://myanimelist.net/anime/${media.idMal}` : null,
    trailerUrl,
    source: "AniList",
  };
}

function normalizeKitsuItem(item) {
  const attr = item?.attributes || {};
  if (!item?.id && !attr.canonicalTitle) return null;
  return {
    id: `kitsu:${item.id}`,
    title: arabicAnimeTitle(attr.titles?.en) || arabicAnimeTitle(attr.canonicalTitle) || attr.canonicalTitle || attr.titles?.en || attr.titles?.en_jp || "بدون عنوان",
    titleAr: arabicAnimeTitle(attr.titles?.en) || arabicAnimeTitle(attr.canonicalTitle),
    titleOriginal: attr.canonicalTitle || attr.titles?.en || null,
    titleEn: attr.titles?.en || null,
    cover: attr.posterImage?.large || attr.posterImage?.original || null,
    description: stripHtml(attr.synopsis || attr.description),
    episodes: Number.isFinite(attr.episodeCount) ? attr.episodeCount : null,
    duration: Number.isFinite(attr.episodeLength) ? attr.episodeLength : null,
    genres: [],
    score: attr.averageRating != null ? Math.round(Number(attr.averageRating)) : null,
    scoreScale: 100,
    status: attr.status || null,
    statusAr: kitsuStatusAr(attr.status) || "غير محدد",
    format: attr.subtype || null,
    formatAr: KITSU_FORMAT_AR[attr.subtype] || "عمل أنمي",
    year: attr.startDate ? Number(String(attr.startDate).slice(0, 4)) || null : null,
    siteUrl: `https://kitsu.io/anime/${attr.slug || item.id}`,
    malId: null,
    malUrl: null,
    trailerUrl: attr.youtubeVideoId ? `https://youtu.be/${attr.youtubeVideoId}` : null,
    source: "Kitsu",
  };
}

async function anilistQuery(query, variables, timeoutMs) {
  const res = await fetchImpl(ANILIST_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`AniList HTTP ${res.status}`);
  const json = await res.json();
  if (json?.errors?.length) throw new Error(`AniList GraphQL: ${json.errors[0]?.message || "خطأ"}`);
  return json?.data;
}

async function kitsuGet(path, timeoutMs) {
  const res = await fetchImpl(`${KITSU_URL}${path}`, {
    headers: { Accept: "application/vnd.api+json" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Kitsu HTTP ${res.status}`);
  return await res.json();
}

export async function searchAnime(query, { limit = 6, timeoutMs = 15000 } = {}) {
  const q = animeSearchTerm(String(query || "").trim());
  if (!q) throw new Error("❌ اكتب اسم الأنمي بعد الأمر.");
  const key = `search:${q.toLowerCase()}:${limit}`;
  const cached = cacheGet(key);
  if (cached) return cached;

  try {
    const data = await anilistQuery(
      `query ($search: String, $perPage: Int) {
        Page(perPage: $perPage) {
          media(search: $search, type: ANIME, sort: SEARCH_MATCH) { ${ANILIST_MEDIA_FIELDS} }
        }
      }`,
      { search: q, perPage: Math.min(limit, 25) },
      timeoutMs
    );
    const results = (data?.Page?.media || [])
      .map(normalizeAniListMedia)
      .filter(Boolean)
      .slice(0, limit);
    if (!results.length) throw new Error("لا نتائج من AniList");
    return cacheSet(key, { results, source: "AniList", fallback: false });
  } catch (anilistErr) {
    try {
      const json = await kitsuGet(
        `/anime?filter[text]=${encodeURIComponent(q)}&page[limit]=${Math.min(limit, 20)}`,
        timeoutMs
      );
      const results = (json?.data || [])
        .map(normalizeKitsuItem)
        .filter(Boolean)
        .slice(0, limit);
      if (!results.length) throw new Error("لا نتائج من Kitsu");
      return cacheSet(key, { results, source: "Kitsu", fallback: true, primaryError: anilistErr.message });
    } catch (kitsuErr) {
      const err = new Error(
        `❌ تعذّر البحث عن الأنمي حالياً — تعذّر الوصول إلى AniList (${anilistErr.message}) وKitsu (${kitsuErr.message}).`
      );
      err.cause = kitsuErr;
      throw err;
    }
  }
}

export async function getAnimeInfo(ref, { timeoutMs = 15000 } = {}) {
  const r = String(ref || "").trim();
  if (!r) throw new Error("❌ اكتب اسم الأنمي أو رقم العمل.");
  const key = `info:${r.toLowerCase()}`;
  const cached = cacheGet(key);
  if (cached) return cached;

  const kitsuMatch = r.match(/^kitsu:(\d+)$/i);
  if (kitsuMatch) {
    const json = await kitsuGet(`/anime/${kitsuMatch[1]}`, timeoutMs);
    const info = normalizeKitsuItem(json?.data);
    if (!info) throw new Error("❌ لم يتم العثور على هذا العمل في Kitsu.");
    return cacheSet(key, info);
  }

  const anilistMatch = r.match(/^(?:anilist:)?(\d+)$/i);
  if (anilistMatch) {
    const data = await anilistQuery(
      `query ($id: Int) { Media(id: $id, type: ANIME) { ${ANILIST_MEDIA_FIELDS} } }`,
      { id: Number(anilistMatch[1]) },
      timeoutMs
    );
    const info = normalizeAniListMedia(data?.Media);
    if (!info) throw new Error("❌ لم يتم العثور على هذا العمل في AniList.");
    return cacheSet(key, info);
  }

  const { results } = await searchAnime(r, { limit: 1, timeoutMs });
  if (!results.length) throw new Error("❌ لم يتم العثور على نتائج لهذا الاسم.");
  return cacheSet(key, results[0]);
}
