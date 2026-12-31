/**
 * 🔱 MUSASHI BOT · lib/arabicMedia.js
 * مصادر عربية رسمية/مرخّصة للحلقات والأفلام والمسلسلات — عربي أولاً.
 *
 * الحقيقة الصادقة: منصات شاهد/OSN+/STARZPLAY/TOD/Crunchyroll/سبيستون غو
 * لا توفر API عاماً موثقاً للمطورين لتشغيل الحلقات داخل بوت. لذلك:
 *  - نعرضها كأزرار رسمية (CTA أخضر) تفتح المنصة نفسها، بلا كشط ولا روابط مقرصنة.
 *  - بيانات الأفلام/المسلسلات بالعربية من TMDB (language=ar-SA) عند ضبط مفتاحه.
 *  - المشاهدة داخل البوت عبر مزود مرخّص عربي فقط يضبطه المالك
 *    (ARABIC_MEDIA_PROVIDER_URL أو ANIME_PROVIDER_URL) — بدونه «غير مهيأ».
 * العناوين العربية منتقاة يدوياً (لا ترجمة آلية لأسماء الأعمال).
 */

export const ARABIC_PLATFORMS = [
  { id: "shahid", nameAr: "شاهد", kinds: ["movie", "series"], url: "https://shahid.mbc.net/ar", noteAr: "مسلسلات وأفلام عربية من MBC" },
  { id: "osnplus", nameAr: "OSN+", kinds: ["movie", "series"], url: "https://osnplus.com", noteAr: "أفلام ومسلسلات بدبلجة وترجمة عربية" },
  { id: "starzplay", nameAr: "STARZPLAY", kinds: ["movie", "series"], url: "https://starzplay.com", noteAr: "أفلام ومسلسلات للمنطقة العربية" },
  { id: "tod", nameAr: "TOD", kinds: ["movie", "series"], url: "https://www.tod.tv", noteAr: "أفلام ومسلسلات عربية وتركية من beIN" },
  { id: "crunchyroll", nameAr: "Crunchyroll", kinds: ["anime"], url: "https://www.crunchyroll.com", noteAr: "أنمي رسمي بترجمة عربية" },
  { id: "spacetoongo", nameAr: "سبيستون غو", kinds: ["anime"], url: "https://spacetoongo.com", noteAr: "أنمي مدبلج بالعربية" },
];

export function arabicPlatformsFor(kind) {
  return ARABIC_PLATFORMS.filter((p) => p.kinds.includes(kind));
}

/** أزرار CTA خضراء للمنصات العربية الرسمية (تفتح المنصة، لا رابط خام في النص). */
export function arabicPlatformButtons(kind, ctaUrlButton) {
  return arabicPlatformsFor(kind).map((p) => ctaUrlButton(`▶️ ${p.nameAr}`, p.url));
}

export function arabicPlatformsText(kind) {
  return arabicPlatformsFor(kind).map((p) => `• *${p.nameAr}* — ${p.noteAr}`).join("\n");
}

/* عناوين أنمي عربية منتقاة يدوياً — لا ترجمة آلية للأسماء. */
const ARABIC_ANIME_TITLES = {
  "naruto": "ناروتو", "naruto shippuden": "ناروتو شيبودن", "boruto": "بوروتو",
  "one piece": "ون بيس", "attack on titan": "هجوم العمالقة", "shingeki no kyojin": "هجوم العمالقة",
  "demon slayer": "قاتل الشياطين", "kimetsu no yaiba": "قاتل الشياطين",
  "jujutsu kaisen": "جوجوتسو كايسن", "dragon ball": "دراغون بول", "dragon ball z": "دراغون بول زد",
  "dragon ball super": "دراغون بول سوبر", "hunter x hunter": "القناص", "death note": "مذكرة الموت",
  "fullmetal alchemist": "الخيميائي الفولاذي", "bleach": "بليتش", "fairy tail": "فيري تيل",
  "black clover": "البرسيم الأسود", "my hero academia": "أكاديمية بطلي", "boku no hero academia": "أكاديمية بطلي",
  "tokyo ghoul": "غول طوكيو", "one punch man": "رجل اللكمة الواحدة", "spy x family": "عائلة الجاسوس",
  "chainsaw man": "رجل المنشار", "solo leveling": "الارتقاء منفرداً", "vinland saga": "ملحمة فينلاند",
  "detective conan": "المحقق كونان", "case closed": "المحقق كونان", "pokemon": "بوكيمون",
  "yu-gi-oh": "يوغي يو", "digimon": "أبطال الديجيتال", "captain tsubasa": "الكابتن ماجد",
  "doraemon": "دورايمون", "slam dunk": "سلام دانك", "haikyuu": "هايكيو",
  "mob psycho 100": "موب سايكو 100", "re:zero": "ري زيرو", "sword art online": "فن السيف عبر الإنترنت",
  "the promised neverland": "نيفرلاند الموعودة", "dr. stone": "دكتور ستون", "fire force": "قوة النار",
  "mashle": "ماشل", "frieren": "فريرين", "kaiju no. 8": "كايجو رقم 8",
};

function normTitle(t) {
  return String(t || "").toLowerCase().replace(/[:\-–—]/g, " ").replace(/\s+/g, " ").trim();
}

/** الاسم العربي المنتقى إن وُجد، وإلا null (يبقى الاسم الأصلي كما هو). */
export function arabicAnimeTitle(title) {
  return ARABIC_ANIME_TITLES[normTitle(title)] || null;
}

/** بحث عربي → الاسم الأصلي للبحث في قواعد البيانات (ناروتو → naruto). */
export function animeSearchTerm(query) {
  const q = String(query || "").trim();
  for (const [en, ar] of Object.entries(ARABIC_ANIME_TITLES)) {
    if (ar === q) return en;
  }
  return q;
}

const GENRE_AR = {
  Action: "أكشن", Adventure: "مغامرات", Comedy: "كوميديا", Drama: "دراما",
  Fantasy: "خيال", Horror: "رعب", Mystery: "غموض", Romance: "رومانسية",
  "Sci-Fi": "خيال علمي", "Slice of Life": "شريحة من الحياة", Sports: "رياضة",
  Supernatural: "خارق للطبيعة", Thriller: "إثارة", Psychological: "نفسي",
  Mecha: "ميكا", Music: "موسيقى", "Mahou Shoujo": "فتاة ساحرة",
};

export function genreAr(genre) {
  return GENRE_AR[genre] || genre;
}

/* ===== TMDB: بيانات أفلام/مسلسلات بالعربية (ar-SA) ===== */

export function tmdbConfigured(env = process.env) {
  return Boolean(String(env.TMDB_API_KEY || env.TMDB_READ_TOKEN || "").trim());
}

/**
 * بحث TMDB بالعربية. بلا مفتاح يرجع {configured:false} بصدق — لا بيانات مخترعة.
 * النتيجة: {configured:true, results:[{id,title,titleOriginal,overview,year,rating,poster}]}
 */
export async function tmdbSearchArabic(query, { type = "movie", env = process.env, fetchImpl = globalThis.fetch, limit = 5 } = {}) {
  if (!tmdbConfigured(env)) return { configured: false, results: [] };
  const kind = type === "series" ? "tv" : "movie";
  const params = new URLSearchParams({
    query: String(query || ""),
    language: "ar-SA",
    region: "OM",
    include_adult: "false",
    page: "1",
  });
  const headers = { Accept: "application/json" };
  const token = String(env.TMDB_READ_TOKEN || "").trim();
  if (token) headers.Authorization = `Bearer ${token}`;
  else params.set("api_key", String(env.TMDB_API_KEY).trim());
  const res = await fetchImpl(`https://api.themoviedb.org/3/search/${kind}?${params}`, {
    headers,
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`TMDB HTTP ${res.status}`);
  const json = await res.json();
  const results = (Array.isArray(json?.results) ? json.results : []).slice(0, limit).map((r) => ({
    id: r.id,
    title: r.title || r.name || r.original_title || r.original_name || "بدون عنوان",
    titleOriginal: r.original_title || r.original_name || null,
    overview: String(r.overview || "").trim(),
    year: String(r.release_date || r.first_air_date || "").slice(0, 4) || null,
    rating: Number.isFinite(r.vote_average) ? Math.round(r.vote_average * 10) / 10 : null,
    poster: r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : null,
    originalLanguage: r.original_language || null,
  }));
  return { configured: true, results };
}

/* ===== مزود مرخّص عربي (مشاهدة داخل البوت) ===== */

export function arabicProviderUrl(env = process.env) {
  return String(env.ARABIC_MEDIA_PROVIDER_URL || env.ANIME_PROVIDER_URL || "").trim().replace(/\/$/, "");
}

export function arabicProviderConfigured(env = process.env) {
  return Boolean(arabicProviderUrl(env));
}

/** سيرفرات المزود المرخّص الصالحة فقط: HTTPS من المزود نفسه، عربي أولاً. */
export function validArabicServers(servers) {
  return (Array.isArray(servers) ? servers : [])
    .filter((s) => {
      try { return new URL(String(s?.url || "")).protocol === "https:"; } catch { return false; }
    })
    .sort((a, b) => Number(b?.arabic === true) - Number(a?.arabic === true))
    .slice(0, 10)
    .map((s) => ({
      name: String(s.name || "سيرفر عربي").slice(0, 40),
      quality: String(s.quality || "").slice(0, 20),
      sizeMb: Number(s.sizeMb) > 0 ? Number(s.sizeMb) : null,
      arabic: s.arabic === true || /arab|عرب/i.test(`${s.name || ""} ${s.lang || ""}`),
      url: String(s.url),
    }));
}

/**
 * جلب سيرفرات حلقة/فيلم من المزود المرخّص العربي.
 * بلا مزود: {configured:false, servers:[]} — الواجهة تقول «غير مهيأ» وتعرض المنصات الرسمية.
 */
export async function fetchArabicServers({ kind = "anime", id, ep = 1, season = 1, env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const base = arabicProviderUrl(env);
  if (!base) return { configured: false, servers: [] };
  const params = new URLSearchParams({ id: String(id || ""), ep: String(ep), season: String(season), lang: "ar" });
  const res = await fetchImpl(`${base}/${kind}?${params}`, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`provider HTTP ${res.status}`);
  const data = await res.json();
  return { configured: true, servers: validArabicServers(data?.servers) };
}
