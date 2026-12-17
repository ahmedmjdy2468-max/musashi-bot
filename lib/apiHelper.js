import crypto from "node:crypto";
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
export async function searchYouTube(query, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  return fetchWithRetry(
    async (signal) => {
      const res = await fetch(
        `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
        {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            "Accept-Language": "en-US,en;q=0.9",
          },
          signal,
        }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      const match = html.match(/var ytInitialData = (\{.*?\});<\/script>/);
      if (!match) throw new Error("Failed to parse YouTube results");
      const data = JSON.parse(match[1]);
      const contents =
        data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
          ?.contents?.[0]?.itemSectionRenderer?.contents || [];

      const videos = [];
      for (const item of contents) {
        const v = item.videoRenderer;
        if (!v?.videoId) continue;
        videos.push({
          videoId: v.videoId,
          title: v.title?.runs?.[0]?.text || "YouTube Video",
          url: `https://www.youtube.com/watch?v=${v.videoId}`,
          image:
            v.thumbnail?.thumbnails?.[v.thumbnail.thumbnails.length - 1]?.url ||
            `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
          timestamp: v.lengthText?.simpleText || "غير محدد",
          author: v.ownerText?.runs?.[0]?.text || "YouTube",
        });
        if (videos.length >= 5) break;
      }
      if (!videos.length) throw new Error("No videos found");
      return videos;
    },
    {
      timeoutMs,
      fallbackFn: async (signal) => {
        const res = await fetch(
          `https://pipedapi.kavin.rocks/search?q=${encodeURIComponent(query)}&filter=videos`,
          { signal }
        );
        if (!res.ok) throw new Error(`Piped HTTP ${res.status}`);
        const json = await res.json();
        const items = (json?.items || []).filter((i) => i.url?.includes("watch?v="));
        if (!items.length) throw new Error("No fallback videos");
        return items.slice(0, 5).map((i) => {
          const vid = i.url.split("v=")[1]?.split("&")[0];
          return {
            videoId: vid,
            title: i.title || "YouTube Video",
            url: `https://www.youtube.com/watch?v=${vid}`,
            image: i.thumbnail || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
            timestamp: i.duration
              ? `${Math.floor(i.duration / 60)}:${String(i.duration % 60).padStart(2, "0")}`
              : "غير محدد",
            author: i.uploaderName || "YouTube",
          };
        });
      },
      errorMessage: "❌ تعذر البحث في يوتيوب حالياً، يرجى المحاولة بعد قليل.",
    }
  );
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
 * Anime search & details with Primary (Kitsu API) and Fallback (Auralix Witanime)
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
      fallbackFn: async (signal) => {
        const res = await fetch(
          `https://auralix-api.vercel.app/api/anime/witanime-search?q=${encodeURIComponent(query)}&key=venianime`,
          { signal }
        );
        if (!res.ok) throw new Error(`Witanime HTTP ${res.status}`);
        const json = await res.json();
        if (!Array.isArray(json?.data) || !json.data.length) throw new Error("No Witanime results");
        return json.data;
      },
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
        download_links: [
          {
            quality: "1080p FHD",
            url: `https://kitsu.io/anime/${attr.slug || id}/episodes/${idx + 1}`,
          },
          {
            quality: "720p HD",
            url: `https://kitsu.io/anime/${attr.slug || id}`,
          },
        ],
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
      fallbackFn: async (signal) => {
        const res = await fetch(
          `https://auralix-api.vercel.app/api/anime/witanime-download?id=${encodeURIComponent(id)}&key=venianime`,
          { signal }
        );
        if (!res.ok) throw new Error(`Witanime ID HTTP ${res.status}`);
        const json = await res.json();
        if (!json?.data) throw new Error("No Witanime details");
        return json.data;
      },
      errorMessage: "❌ تعذر جلب بيانات حلقات الأنمي حالياً.",
    }
  );
}

/**
 * TikTok Downloader with Primary (TikWM API) and Fallback (SSSTik scraper)
 */
export async function downloadTikTokWithFallback(url, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  return fetchWithRetry(
    async (signal) => {
      const apiUrl = `https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`;
      const res = await fetch(apiUrl, {
        headers: { "User-Agent": "Mozilla/5.0" },
        signal,
      });
      if (!res.ok) throw new Error(`TikWM HTTP ${res.status}`);
      const json = await res.json();
      const d = json?.data;
      if (!d || (!d.play && !d.wmplay && !d.music)) {
        throw new Error(json?.msg || "No media found on TikWM");
      }
      return {
        author: d.author?.nickname || d.author?.unique_id || "TikTok",
        description: d.title || "مقطع تيك توك",
        videoUrl: d.play || d.wmplay,
        audioUrl: d.music,
        hdVideo: d.hdplay || d.play,
      };
    },
    {
      timeoutMs,
      fallbackFn: async (signal) => {
        const body = new URLSearchParams({
          id: url,
          locale: "en",
          tt: crypto.randomBytes(8).toString("hex"),
        }).toString();
        const res = await fetch("https://ssstik.io/abc?url=dl", {
          method: "POST",
          headers: {
            "User-Agent": "Mozilla/5.0",
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body,
          signal,
        });
        const html = await res.text();
        const videoMatch = html.match(/href="(https:\/\/[^"]*tikcdn\.io[^"]*)"/i);
        const audioMatch = html.match(/class="[^"]*download_link\s+music[^"]*"\s+href="([^"]+)"/i);
        if (!videoMatch && !audioMatch) throw new Error("SSSTik no media");
        return {
          author: "TikTok",
          description: "مقطع تيك توك",
          videoUrl: videoMatch?.[1],
          audioUrl: audioMatch?.[1],
        };
      },
      errorMessage: "❌ تعذر تحميل مقطع التيك توك، تأكد من صحة الرابط أو حاول لاحقاً.",
    }
  );
}

/**
 * X / Twitter Downloader with Primary (FxTwitter) and Fallback (VxTwitter)
 */
export async function downloadTwitterWithFallback(url, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const cleanUrl = url.trim().split("?")[0];
  return fetchWithRetry(
    async (signal) => {
      const fxUrl = cleanUrl.replace(
        /https?:\/\/(www\.|mobile\.)?(twitter\.com|x\.com)/i,
        "https://api.fxtwitter.com"
      );
      const res = await fetch(fxUrl, {
        headers: { "User-Agent": "Mozilla/5.0" },
        signal,
      });
      if (!res.ok) throw new Error(`FxTwitter HTTP ${res.status}`);
      const json = await res.json();
      const tweet = json?.tweet;
      const mediaAll = tweet?.media?.all || [];
      if (!mediaAll.length) throw new Error("No media in FxTwitter response");
      return {
        user_name: tweet.author?.name || "",
        user_screen_name: tweet.author?.screen_name || "",
        text: tweet.text || "",
        media_extended: mediaAll.map((m) => ({
          type: m.type === "photo" ? "image" : m.type,
          url: m.url,
        })),
      };
    },
    {
      timeoutMs,
      fallbackFn: async (signal) => {
        const vxUrl = cleanUrl.replace(
          /https?:\/\/(www\.|mobile\.)?(twitter\.com|x\.com)/i,
          "https://api.vxtwitter.com"
        );
        const res = await fetch(vxUrl, {
          headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
          signal,
        });
        if (!res.ok) throw new Error(`VxTwitter HTTP ${res.status}`);
        const data = await res.json();
        if (!data?.media_extended?.length) throw new Error("No media in VxTwitter response");
        return data;
      },
      errorMessage: "❌ تعذر استخراج الوسائط من منشور X (تويتر). تأكد أن المنشور عام ويحتوي على فيديو أو صورة.",
    }
  );
}

/**
 * MediaFire Downloader with Primary (Direct MediaFire HTML Parser) and Fallback (Auralix API)
 */
export async function downloadMediafireWithFallback(url, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  return fetchWithRetry(
    async (signal) => {
      const res = await fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        },
        signal,
      });
      if (!res.ok) throw new Error(`MediaFire page HTTP ${res.status}`);
      const html = await res.text();
      const dlMatch =
        html.match(/id="downloadButton"[^>]*href="([^"]+)"/i) ||
        html.match(/href="(https?:\/\/download\d+\.mediafire\.com\/[^"]+)"/i);
      const downloadUrl = dlMatch?.[1];
      if (!downloadUrl || !downloadUrl.startsWith("http")) {
        throw new Error("Direct download link not found on MediaFire page");
      }
      const filename = decodeURIComponent(downloadUrl.split("/").pop() || "file");
      const ext = filename.includes(".") ? filename.split(".").pop().toLowerCase() : "bin";
      return {
        downloadUrl,
        filename,
        type: ext,
        mimetype: "application/octet-stream",
      };
    },
    {
      timeoutMs,
      fallbackFn: async (signal) => {
        const res = await fetch(
          `https://auralix-api.vercel.app/api/download/mediafire?url=${encodeURIComponent(url)}`,
          { signal }
        );
        if (!res.ok) throw new Error(`Auralix MediaFire HTTP ${res.status}`);
        const json = await res.json();
        const d = json?.data || json?.result;
        if (!d?.download && !d?.downloadUrl && !d?.url) {
          throw new Error("No MediaFire fallback link");
        }
        return {
          downloadUrl: d.download || d.downloadUrl || d.url,
          filename: d.filename || d.name || "file",
          type: d.filetype || d.ext || "",
          mimetype: d.mimetype || "application/octet-stream",
        };
      },
      errorMessage: "❌ تعذر التحميل من MediaFire، تأكد من أن الرابط صالح ومباشر.",
    }
  );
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

  const results = await searchYouTube(`${cleanQuery} anime edit AMV`, { timeoutMs });
  const ranked = (results || [])
    .map((video) => ({
      video,
      score: scoreEditVideoRelevance(cleanQuery, video.title, video.author),
    }))
    .filter((item) => item.score >= 0.5)
    .sort((a, b) => b.score - a.score);

  if (!ranked.length) {
    throw new Error(`لم أجد إيديت مطابقاً لـ "${cleanQuery}". جرّب كتابة اسم الأنمي أو الشخصية بالإنجليزية.`);
  }

  const picked = ranked[0].video;
  return {
    title: picked.title,
    videoUrl: picked.url,
    isYouTubeFallback: true,
    relevance: ranked[0].score,
  };
}

/**
 * Instagram Downloader with Primary (Auralix IGDL) and Fallback (Embed / Meta Scraper)
 */
export async function downloadInstagramWithFallback(url, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  return fetchWithRetry(
    async (signal) => {
      const res = await fetch(
        `https://auralix-api.vercel.app/api/download/igdl?url=${encodeURIComponent(url)}`,
        { signal }
      );
      if (!res.ok) throw new Error(`Auralix IG HTTP ${res.status}`);
      const json = await res.json();
      const d = json?.data || json?.result;
      if (!json?.ok || !d) throw new Error(json?.error || "IGDL failed");
      const items = Array.isArray(d) ? d : [d];
      const video = items.find((i) => i.type === "video" || i.video)?.url || d.video || d.url;
      const thumbnail =
        items.find((i) => i.type === "thumbnail" || i.image)?.url || d.thumbnail || d.image;
      if (!video && !thumbnail) throw new Error("No media in IGDL response");
      return { video, thumbnail };
    },
    {
      timeoutMs,
      fallbackFn: async (signal) => {
        const cleanUrl = url.trim().split("?")[0].replace(/\/$/, "");
        const embedUrl = `${cleanUrl}/embed/captioned/`;
        const res = await fetch(embedUrl, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          },
          signal,
        });
        if (!res.ok) throw new Error(`IG Embed HTTP ${res.status}`);
        const html = await res.text();
        const videoMatch = html.match(/"video_url":"([^"]+)"/);
        const imgMatch =
          html.match(/class="EmbeddedMediaImage"[^>]+src="([^"]+)"/) ||
          html.match(/"display_url":"([^"]+)"/);
        const video = videoMatch ? JSON.parse(`"${videoMatch[1]}"`) : null;
        const thumbnail = imgMatch ? imgMatch[1].replace(/&amp;/g, "&") : null;
        if (!video && !thumbnail) throw new Error("No media found in Instagram embed");
        return { video, thumbnail };
      },
      errorMessage: "❌ تعذر التحميل من إنستغرام، تأكد أن الرابط عام وصحيح.",
    }
  );
}

/**
 * Facebook Downloader with Primary (FDownloader) and Fallback (Direct Meta Scraper)
 */
export async function downloadFacebookWithFallback(url, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  return fetchWithRetry(
    async (signal) => {
      const verifyRes = await fetch("https://fdownloader.net/api/userverify", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "X-Requested-With": "XMLHttpRequest",
          "User-Agent": "Mozilla/5.0 (X11; Linux x86_64)",
          Referer: "https://fdownloader.net/id",
        },
        body: new URLSearchParams({ url }).toString(),
        signal,
      });
      const verifyData = await verifyRes.json();
      const { k_token, k_exp, token } = verifyData || {};
      const searchRes = await fetch("https://v3.fdownloader.net/api/ajaxSearch", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "User-Agent": "Mozilla/5.0 (X11; Linux x86_64)",
          Referer: "https://fdownloader.net/id",
        },
        body: new URLSearchParams({
          k_exp: k_exp || "",
          k_token: k_token || "",
          q: url,
          lang: "id",
          web: "fdownloader.net",
          v: "v2",
          w: "",
          cftoken: token || "",
        }).toString(),
        signal,
      });
      const searchData = await searchRes.json();
      const html = searchData?.data || "";
      const dlMatch = html.match(/class="[^"]*download-link-fb[^"]*"[^>]*href="([^"]+)"/i);
      if (!dlMatch?.[1]) throw new Error("No downloadable video in FDownloader");
      return { quality: "HD", url: dlMatch[1].replace(/&amp;/g, "&") };
    },
    {
      timeoutMs,
      fallbackFn: async (signal) => {
        const res = await fetch(url, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Linux; Android 12; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
          },
          signal,
        });
        if (!res.ok) throw new Error(`FB page HTTP ${res.status}`);
        const html = await res.text();
        const hdMatch =
          html.match(/"playable_url_quality_hd":"([^"]+)"/) || html.match(/hd_src:"([^"]+)"/);
        const sdMatch =
          html.match(/"playable_url":"([^"]+)"/) || html.match(/sd_src:"([^"]+)"/);
        const ogMatch = html.match(/property="og:video"\s+content="([^"]+)"/);
        const rawUrl = hdMatch?.[1] || sdMatch?.[1] || ogMatch?.[1];
        if (!rawUrl) throw new Error("No direct video found on Facebook page");
        return {
          quality: hdMatch ? "HD" : "SD",
          url: rawUrl.replace(/\\u0025/g, "%").replace(/\\\//g, "/").replace(/&amp;/g, "&"),
        };
      },
      errorMessage: "❌ تعذر تحميل فيديو فيسبوك، تأكد أن الرابط عام وصحيح.",
    }
  );
}

/**
 * Spotify Downloader with Primary (Auralix Spotify) and Fallback (Spotify oEmbed)
 */
export async function downloadSpotifyWithFallback(url, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  return fetchWithRetry(
    async (signal) => {
      const res = await fetch(
        `https://auralix-api.vercel.app/api/download/spotify?url=${encodeURIComponent(url)}`,
        { signal }
      );
      if (!res.ok) throw new Error(`Spotify API HTTP ${res.status}`);
      const json = await res.json();
      if (!json?.data?.download) throw new Error("No Spotify download link");
      return json.data;
    },
    {
      timeoutMs,
      fallbackFn: async (signal) => {
        const oembedRes = await fetch(
          `https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`,
          { signal }
        );
        if (!oembedRes.ok) throw new Error("Invalid Spotify URL");
        const meta = await oembedRes.json();
        const { Scrapy } = await import("#meowsab");
        const ytResults = await searchYouTube(meta.title || "Spotify Track", { timeoutMs });
        if (!ytResults?.length) throw new Error("Track not found on fallback");
        const mp3 = await Scrapy.ytmp3(ytResults[0].url);
        if (!mp3?.downloadUrl) throw new Error("Fallback audio conversion failed");
        return {
          name: meta.title || ytResults[0].title,
          download: mp3.downloadUrl,
          image: meta.thumbnail_url || ytResults[0].image,
        };
      },
      errorMessage: "❌ تعذر تحميل المقطع من سبوتيفاي، تأكد من صحة الرابط.",
    }
  );
}
