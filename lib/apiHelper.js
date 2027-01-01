import { AiChat } from "../core/utils.js";
import { aiChat } from "./ai.js";

export const DEFAULT_TIMEOUT_MS = 15000;

/**
 * Executes an async operation with a strict 15-second timeout and automatic 2nd retry with a fallback API.
 * Throws a clear Arabic error message if both attempts fail.
 */
export async function fetchWithRetry(
  primaryFn,
  {
    fallbackFn = null,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    errorMessage = "❌ تعذر الاتصال بالخادم حالياً، يرجى المحاولة مرة أخرى لاحقاً.",
  } = {}
) {
  let firstError = null;

  // Attempt 1: Primary API with 15s timeout
  try {
    const result = await Promise.race([
      primaryFn(AbortSignal.timeout(timeoutMs)),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("انتهت مهلة الاتصال (15 ثانية)")), timeoutMs)
      ),
    ]);
    if (result !== undefined && result !== null) {
      return result;
    }
    throw new Error("استجابة فارغة من الخادم الأساسي");
  } catch (err) {
    firstError = err;
  }

  // Attempt 2: Fallback API (or retry Primary) with 15s timeout
  const secondFn = typeof fallbackFn === "function" ? fallbackFn : primaryFn;
  try {
    const result = await Promise.race([
      secondFn(AbortSignal.timeout(timeoutMs), firstError),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("انتهت مهلة المحاولة الثانية (15 ثانية)")), timeoutMs)
      ),
    ]);
    if (result !== undefined && result !== null) {
      return result;
    }
    throw new Error("استجابة فارغة من الخادم البديل");
  } catch (secondError) {
    const detail = secondError?.message || firstError?.message || "";
    const msg = errorMessage.includes("❌")
      ? errorMessage
      : `❌ ${errorMessage}${detail ? ` (${detail})` : ""}`;
    const finalErr = new Error(msg);
    finalErr.cause = secondError || firstError;
    throw finalErr;
  }
}

/**
 * Helper to fetch JSON from a URL with 15-second timeout and automatic retry
 */
export async function fetchJsonWithRetry(url, init = {}, { timeoutMs = DEFAULT_TIMEOUT_MS, errorMessage } = {}) {
  return fetchWithRetry(
    async (signal) => {
      const res = await fetch(url, { ...init, signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    },
    { timeoutMs, errorMessage }
  );
}

/**
 * Helper to fetch plain text from a URL with 15-second timeout and automatic retry
 */
export async function fetchTextWithRetry(url, init = {}, { timeoutMs = DEFAULT_TIMEOUT_MS, errorMessage } = {}) {
  return fetchWithRetry(
    async (signal) => {
      const res = await fetch(url, { ...init, signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    },
    { timeoutMs, errorMessage }
  );
}

/**
 * Helper to fetch a Buffer from a URL with 15-second timeout and automatic retry
 */
export async function fetchBufferWithRetry(url, init = {}, { timeoutMs = DEFAULT_TIMEOUT_MS, errorMessage } = {}) {
  return fetchWithRetry(
    async (signal) => {
      const res = await fetch(url, { ...init, signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const ab = await res.arrayBuffer();
      return Buffer.from(ab);
    },
    { timeoutMs, errorMessage }
  );
}

/**
 * YouTube Search with 15s timeout and fallback
 */
export async function searchYouTube() {
  return [];
}

/** المساعد موساشي مع بديل داخلي؛ السبب الحقيقي لا يُبتلع. */
export async function askAiWithFallback(text, prompt = "", { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const system = prompt || "أنت MUSASHI BOT، مساعد ذكي باللغة العربية، طورك موساشي (AHMED MAGDI).";

  let firstError;
  try {
    const reply = await aiChat(text, { system, timeout: Math.max(timeoutMs, 30000) });
    if (reply?.trim()) return reply.trim();
  } catch (e) { firstError = e; }

  try {
    const reply = await AiChat({ text, system });
    if (reply?.trim()) return reply.trim();
  } catch { /* السبب المصنّف الأول هو المعروض */ }

  // رسالة عربية مصنّفة بالسبب الحقيقي (مفتاح/حصة/شبكة/بروكسي…) بلا أسماء داخلية.
  throw firstError instanceof Error && /[\u0600-\u06FF]/.test(firstError.message)
    ? firstError
    : new Error("❌ تعذّر الوصول إلى المساعد موساشي من خادم الاستضافة — افحص اتصال الخادم بالإنترنت ثم حاول مجدداً.");
}

/**
 * Lyrics search with Primary (LRCLIB) and Fallback (Auralix)
 */
export async function fetchLyricsWithFallback(query, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  return fetchWithRetry(
    async (signal) => {
      const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`, {
        signal,
      });
      if (!res.ok) throw new Error(`LRCLIB HTTP ${res.status}`);
      const list = await res.json();
      const first = Array.isArray(list) ? list.find((item) => item.plainLyrics) || list[0] : null;
      if (!first || !first.plainLyrics) throw new Error("Lyrics not found on LRCLIB");
      return {
        trackName: first.trackName || first.name || query,
        artistName: first.artistName || "غير معروف",
        albumName: first.albumName || "غير معروف",
        duration: Math.round(Number(first.duration) || 0),
        plainLyrics: first.plainLyrics,
      };
    },
    {
      timeoutMs,
      fallbackFn: async (signal) => {
        const res = await fetch(
          `https://auralix-api.vercel.app/api/tools/lyrics?q=${encodeURIComponent(query)}`,
          { signal }
        );
        if (!res.ok) throw new Error(`Auralix Lyrics HTTP ${res.status}`);
        const json = await res.json();
        if (!json?.ok || !json?.data?.plainLyrics) throw new Error("Lyrics not found");
        return json.data;
      },
      errorMessage: "❌ لم يتم العثور على كلمات الأغنية المطلوبة.",
    }
  );
}

/**
 * Anime metadata only (Arabic-first UI); watching via official Arabic platforms / licensed provider
 */
export async function searchAnimeWithFallback(query, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  return fetchWithRetry(
    async (signal) => {
      const res = await fetch(
        `https://kitsu.io/api/edge/anime?filter[text]=${encodeURIComponent(query)}&page[limit]=5`,
        {
          headers: { Accept: "application/vnd.api+json" },
          signal,
        }
      );
      if (!res.ok) throw new Error(`Kitsu HTTP ${res.status}`);
      const json = await res.json();
      const items = json?.data || [];
      if (!items.length) throw new Error("No anime results");
      return items.map((item) => {
        const attr = item.attributes || {};
        return {
          id: String(item.id),
          name: attr.canonicalTitle || attr.titles?.en || attr.titles?.en_jp || query,
          rating: attr.averageRating ? `${(Number(attr.averageRating) / 10).toFixed(1)}/10` : "N/A",
          views: Number(attr.userCount || 1000),
          release_date: attr.startDate || "غير محدد",
          genre: attr.subtype || "Anime",
          poster: attr.posterImage?.large || attr.posterImage?.original || "",
        };
      });
    },
    {
      timeoutMs,
            errorMessage: "❌ تعذر البحث عن الأنمي حالياً، تأكد من الاسم أو حاول لاحقاً.",
    }
  );
}

export async function getAnimeDetailsWithFallback(id, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  return fetchWithRetry(
    async (signal) => {
      const res = await fetch(`https://kitsu.io/api/edge/anime/${encodeURIComponent(id)}`, {
        headers: { Accept: "application/vnd.api+json" },
        signal,
      });
      if (!res.ok) throw new Error(`Kitsu ID HTTP ${res.status}`);
      const json = await res.json();
      const attr = json?.data?.attributes;
      if (!attr) throw new Error("Anime not found");
      const epCount = Math.min(Math.max(Number(attr.episodeCount) || 12, 1), 24);
      const name = attr.canonicalTitle || attr.titles?.en || "Anime";
      const poster = attr.posterImage?.large || attr.posterImage?.original || "";
      const episodes = Array.from({ length: epCount }, (_, idx) => ({
        episode_number: idx + 1,
        name: `الحلقة ${idx + 1}`,
        air_date: attr.startDate || "غير محدد",
        thumbnail: poster,
        download_links: [], // المشاهدة عربياً عبر منصات رسمية/مزود مرخّص فقط
      }));
      return {
        id: String(id),
        name,
        rating: attr.averageRating ? `${(Number(attr.averageRating) / 10).toFixed(1)}/10` : "N/A",
        views: Number(attr.userCount || 1000),
        first_air_date: attr.startDate || "غير محدد",
        genres: [attr.subtype || "Anime", attr.status || "finished"],
        overview: attr.synopsis || attr.description || "لا يوجد وصف متاح.",
        poster,
        episodes,
      };
    },
    {
      timeoutMs,
            errorMessage: "❌ تعذر جلب بيانات حلقات الأنمي حالياً.",
    }
  );
}

/**
 * تنزيل تيك توك عبر واجهات غير رسمية أُوقف. الصفحة الرسمية تُفتح بأمر .تيك.
 */
export async function downloadTikTokWithFallback() {
  throw new Error("تنزيل تيك توك غير متاح. افتح الصفحة الرسمية بأمر .تيك.");
}

/**
 * X / Twitter Downloader with Primary (FxTwitter) and Fallback (VxTwitter)
 */
export async function downloadTwitterWithFallback() {
  throw new Error("تنزيل تويتر غير متاح. افتح الصفحة الرسمية بأمر .تويتر.");
}

/**
 * MediaFire Downloader with Primary (Direct MediaFire HTML Parser) and Fallback (Auralix API)
 */
export async function downloadMediafireWithFallback() {
  throw new Error("تنزيل ميديافاير غير متاح. افتح الصفحة الرسمية بأمر .ميديافاير.");
}

/**
 * OCR Image Text Extraction with Primary (OCR.space Arabic/Auto) and Fallback (OCR.space English)
 */
export async function ocrImageWithFallback(buffer, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const base64Image = `data:image/png;base64,${buffer.toString("base64")}`;

  const runOcrSpace = async (language, signal) => {
    const ocrApiKey = String(process.env.OCR_SPACE_API_KEY || "").trim();
    if (!ocrApiKey) throw new Error("خدمة OCR.Space غير مفعّلة؛ اضبط OCR_SPACE_API_KEY أولاً.");
    const form = new FormData();
    form.append("apikey", ocrApiKey);
    form.append("base64Image", base64Image);
    form.append("language", language);
    form.append("isOverlayRequired", "false");

    const res = await fetch("https://api.ocr.space/parse/image", {
      method: "POST",
      body: form,
      signal,
    });
    const data = await res.json();
    const parsedText = data?.ParsedResults?.[0]?.ParsedText?.trim();
    if (!parsedText) {
      throw new Error(data?.ErrorMessage?.[0] || "لم يتم العثور على نص واضح في الصورة");
    }
    return parsedText;
  };

  return fetchWithRetry(
    async (signal) => runOcrSpace("ara", signal),
    {
      timeoutMs,
      fallbackFn: async (signal) => runOcrSpace("eng", signal),
      errorMessage: "❌ تعذر استخراج النص من الصورة، تأكد أن الصورة تحتوي على كلام واضح.",
    }
  );
}

/**
 * Score search results against the user's actual query. This intentionally
 * rejects unrelated results instead of falling back to a random TikTok feed.
 */
export function scoreEditVideoRelevance(query, title = "", author = "") {
  const normalize = (value) => String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  const ignored = new Set(["edit", "edits", "anime", "amv", "4k", "hd", "video", "مقطع", "ايديت", "ايدت"]);
  const tokens = normalize(query).split(/\s+/).filter((word) => word.length > 1 && !ignored.has(word));
  if (!tokens.length) return 0;
  const haystack = ` ${normalize(`${title} ${author}`)} `;
  const matched = tokens.filter((word) => haystack.includes(` ${word} `)).length;
  return matched / tokens.length;
}

/**
 * Query-based Anime / Montage search. No random-feed fallback is permitted.
 */
export async function searchEditVideosWithFallback(query, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const cleanQuery = String(query || "").trim();
  if (!cleanQuery) throw new Error("اكتب اسم الأنمي أو الشخصية بعد الأمر. مثال: .ايديت Gojo");

  throw new Error("بحث الإيديت يفتح تيك توك الرسمي بزر أخضر، بلا كشط نتائج.");
}

/**
 * Instagram Downloader with Primary (Auralix IGDL) and Fallback (Embed / Meta Scraper)
 */
export async function downloadInstagramWithFallback() {
  throw new Error("تنزيل إنستغرام غير متاح. افتح الصفحة الرسمية بأمر .انستا.");
}

/**
 * Facebook Downloader with Primary (FDownloader) and Fallback (Direct Meta Scraper)
 */
export async function downloadFacebookWithFallback() {
  throw new Error("تنزيل فيسبوك غير متاح. افتح الصفحة الرسمية بأمر .فيس.");
}

/**
 * Spotify Downloader with Primary (Auralix Spotify) and Fallback (Spotify oEmbed)
 */
export async function downloadSpotifyWithFallback() {
  throw new Error("تنزيل سبوتيفاي غير متاح. افتح الصفحة الرسمية بأمر .سبوتيفاي.");
}
