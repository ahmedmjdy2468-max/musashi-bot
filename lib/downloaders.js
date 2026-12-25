/**
 * 🔱 MUSASHI BOT — طبقة التحميل الموحّدة
 * ------------------------------------------------------------
 * كل أوامر التحميل في البوت تمرّ من هنا، بمزوّدين أو أكثر لكل خدمة
 * مع ترتيب أولوية وfallback تلقائي، وتحقّق من صلاحية الملف قبل الإرسال.
 *
 * المزوّدون المُختبَرون فعلياً (2026-11):
 *   btch-downloader → youtube / mediafire / spotify / facebook / tiktok
 *   azbry           → instagram / youtube / spotify
 *   tikwm           → tiktok
 *   nexray          → youtube (صوت)
 *   fxtwitter       → twitter / x
 *   threadsdownload → threads
 *
 * لا يُستخدم أي مزوّد لم يُختبر، ولا تُرسل روابط ميتة للمستخدم.
 */
import { createRequire } from "node:module";
import crypto from "node:crypto";
import { IDENTITY } from "../core/theme.js";
import {
  cleanupFile,
  setDownloadProgress,
  removeDownloadProgress,
} from "./downloadManager.js";
import { safeDownload, assertPublicUrl, fetchChecked, isPrivateIp, cleanupDownload, DEFAULT_MAX_BYTES } from "./downloads/safeDownload.js";

const require = createRequire(import.meta.url);

/**
 * فحص أن القيمة رابط http(s) نصّي صالح — يحمي من مصائد جافاسكربت مثل
 * المصفوفة الفارغة [] التي «صادقة» لكنها ليست رابطاً (سبب عطل أمر تيك:
 * مكتبة btch ترجع status:true مع video:[] فارغة فتمرّ الفحص ثم فشل fetch
 * برسالة «Failed to parse URL from»).
 */
export function isValidHttpUrl(value) {
  if (typeof value !== "string") return false;
  const v = value.trim();
  if (!/^https?:\/\//i.test(v)) return false;
  try { new URL(v); return true; } catch { return false; }
}

/** يستخرج أول رابط http(s) نصّي صالح من قيمة (نص / مصفوفة / كائن {url}). */
export function firstValidHttpUrl(value) {
  const candidates = Array.isArray(value)
    ? value.flatMap((v) => (v && typeof v === "object" ? [v.url, v.link, v.video_url] : [v]))
    : (value && typeof value === "object" ? [value.url, value.link, value.video_url] : [value]);
  for (const c of candidates) if (isValidHttpUrl(c)) return String(c).trim();
  return null;
}

/** رابط نسبي من مزوّد (مثل /music/.. عند tikwm) → مطلق؛ المطلق يبقى كما هو. */
export function absolutizeUrl(value, base) {
  if (typeof value !== "string" || !value.trim()) return null;
  let u;
  try { u = new URL(value.trim(), base); } catch { return null; }
  // لا javascript:/data:/file: من مزوّد، ولا بيانات اعتماد، ولا مضيف داخلي حرفي
  // (//127.0.0.1 كان يمرّ). فحص DNS الكامل يبقى عند safeDownload/assertPublicUrl.
  if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) return null;
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const ipLiteral = /^[0-9.]+$/.test(host) || host.includes(":");
  if (host === "localhost" || host.endsWith(".localhost") || (ipLiteral && isPrivateIp(host))) return null;
  return u.toString();
}

/** اسم ملف آمن للإرسال: بلا مسارات/محارف تحكّم، وبامتداد واحد صحيح. */
export function safeFileName(name, ext) {
  let base = String(name || "musashi").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "musashi";
  if (ext) {
    const e = ext.startsWith(".") ? ext : "." + ext;
    if (!base.toLowerCase().endsWith(e.toLowerCase())) base = base.replace(/\.[a-z0-9]{2,5}$/i, "") + e;
  }
  return base;
}

let _btch = null;
function btch() {
  if (_btch !== null) return _btch;
  try {
    _btch = require("btch-downloader");
  } catch {
    _btch = false;
  }
  return _btch;
}

export class DownloadError extends Error {
  constructor(message, { provider = null } = {}) {
    super(message);
    this.name = "DownloadError";
    this.provider = provider;
  }
}

/* ────────────────────────── أدوات مساعدة ────────────────────────── */

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

/** جلب JSON مع مهلة وإعادة محاولة */
export async function getJson(url, { timeout = 25000, attempts = 2, headers = {} } = {}) {
  let lastError = null;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, {
        headers: { "user-agent": UA, accept: "application/json,*/*", ...headers },
        signal: AbortSignal.timeout(timeout),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      lastError = err;
      if (i + 1 < attempts) await sleep(600);
    }
  }
  throw lastError || new Error("فشل الطلب");
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** يفكّ تغليف النتائج الشائع في واجهات التحميل */
export function unwrap(data) {
  if (!data || typeof data !== "object") return data;
  return data.result ?? data.data ?? data;
}

/** يحاول المزوّدين بالتتابع ويعيد أول نتيجة صالحة */
export async function tryProviders(providers, label) {
  const errors = [];
  for (const provider of providers) {
    try {
      const result = await provider.run();
      if (provider.isValid ? provider.isValid(result) : result) return result;
      errors.push(`${provider.name}: نتيجة فارغة`);
    } catch (err) {
      const msg = String(err?.message || err || "فشل").slice(0, 120);
      errors.push(`${provider.name}: ${msg}`);
      console.error(`[downloaders] ${label}/${provider.name}:`, msg);
    }
  }
  const details = errors.slice(0, 4).map((e) => `• ${e}`).join("\n");
  throw new DownloadError(
    `❌ تعذّر ${label}.\nكل المصادر فشلت:\n${details}\n\nجرّب رابطاً آخر أو أعد المحاولة بعد قليل.`
  );
}

/** يتأكد أن الرابط يعيد ملفاً حقيقياً (لا صفحة خطأ HTML) */
export async function verifyMediaUrl(url, { timeout = 20000, minBytes = 1024 } = {}) {
  try {
    // كل إعادة توجيه تُفحص (follow كان يقفز لعنوان داخلي بلا فحص SSRF).
    let current = url, res = null;
    for (let hop = 0; hop <= 5; hop++) {
      await assertPublicUrl(current);
      res = await fetch(current, {
        headers: { "user-agent": UA, range: "bytes=0-2047" },
        signal: AbortSignal.timeout(timeout), redirect: "manual",
      });
      if (![301, 302, 303, 307, 308].includes(res.status)) break;
      const loc = res.headers.get("location");
      await res.body?.cancel().catch(() => {});
      if (!loc || hop === 5) return false;
      current = new URL(loc, current).toString();
    }
    if (!res.ok && res.status !== 206) { await res.body?.cancel().catch(() => {}); return false; }
    const type = res.headers.get("content-type") || "";
    const total = Number((res.headers.get("content-range") || "").split("/")[1]) || Number(res.headers.get("content-length")) || 0;
    await res.body?.cancel().catch(() => {});
    if (/text\/html|application\/json/i.test(type)) return false;
    if (total && total < minBytes) return false;
    return true;
  } catch { return false; }
}

/* ────────────────────────── يوتيوب ────────────────────────── */

/**
 * savetube.me — مزوّد مباشر يعيد رابط CDN حقيقياً (يُفكّ تشفيره AES-128-CBC).
 * مستخدم كطبقة أمان ثانية لفيديو يوتيوب.
 */
// مفتاح مزوّد savetube لا يُضمَّن في الكود؛ يُضبط من البيئة فقط، وغيابه يعني تخطي المزوّد بصدق.
const SAVETUBE_KEY = process.env.SAVETUBE_KEY_HEX ? Buffer.from(process.env.SAVETUBE_KEY_HEX, "hex") : null;
const SAVETUBE_HEADERS = {
  "content-type": "application/json",
  origin: "https://yt.savetube.me",
  referer: "https://yt.savetube.me/",
  "user-agent": UA,
};

function decryptSavetube(payload) {
  const encrypted = Buffer.from(payload, "base64");
  const decipher = crypto.createDecipheriv("aes-128-cbc", SAVETUBE_KEY, encrypted.subarray(0, 16));
  const decrypted = Buffer.concat([decipher.update(encrypted.subarray(16)), decipher.final()]);
  return JSON.parse(decrypted.toString());
}

async function savetubeLink(videoId, { type = "video", quality = "720p" } = {}) {
  if (!SAVETUBE_KEY) throw new Error("savetube غير مهيأ (SAVETUBE_KEY_HEX غير مضبوط)");
  const cdnRes = await getJson("https://media.savetube.vip/api/random-cdn", { timeout: 15000 });
  const cdn = cdnRes?.cdn;
  if (!cdn) throw new Error("CDN غير متاح");

  const infoRes = await fetch(`https://${cdn}/v2/info`, {
    method: "POST",
    headers: SAVETUBE_HEADERS,
    body: JSON.stringify({ url: `https://youtube.com/watch?v=${videoId}` }),
    signal: AbortSignal.timeout(20000),
  });
  const info = await infoRes.json();
  if (!info?.data) throw new Error("فشل جلب البيانات");

  const meta = decryptSavetube(info.data);
  const dlRes = await fetch(`https://${cdn}/download`, {
    method: "POST",
    headers: SAVETUBE_HEADERS,
    body: JSON.stringify({
      id: videoId,
      downloadType: type === "audio" ? "audio" : "video",
      quality: type === "audio" ? "128kbps" : quality,
      key: meta.key,
    }),
    signal: AbortSignal.timeout(30000),
  });
  const dl = await dlRes.json();
  const link = dl?.data?.downloadUrl;
  if (!link) throw new Error("لا يوجد رابط");
  return { link, meta };
}

export function youtubeId(url) {
  const s = String(url || "");
  const m = s.match(
    /(?:youtube\.com\/(?:[^/]+\/.+\/|(?:v|e(?:mbed)?)\/|shorts\/|.*[?&]v=)|youtu\.be\/)([^"&?/\s]{11})/
  );
  return m?.[1] || null;
}

export function isYoutubeUrl(text) {
  return /youtube\.com|youtu\.be/i.test(String(text || ""));
}

/** بحث يوتيوب: yt-search أولاً ثم btch */
export async function searchYoutube(query, { limit = 8 } = {}) {
  try {
    const yts = (await import("yt-search")).default;
    const found = await yts(String(query));
    const videos = (found?.videos || []).slice(0, limit).map((v) => ({
      title: v.title,
      url: v.url,
      id: v.videoId,
      thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
      duration: v.timestamp || "",
      author: v.author?.name || "",
      views: v.views || 0,
    }));
    if (videos.length) return videos;
  } catch {}

  const b = btch();
  if (b?.yts) {
    const res = await b.yts(query).catch(() => null);
    const all = res?.result?.all || [];
    return all.slice(0, limit).map((v) => ({
      title: v.title,
      url: v.url,
      id: v.videoId,
      thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
      duration: v.duration || "",
      author: v.author?.name || "",
      views: v.views || 0,
    }));
  }
  return [];
}

/** تحميل يوتيوب (صوت أو فيديو) — ترتيب المزوّدين مبني على قياس سرعة/صلاحية فعلي */
export async function downloadYoutube(inputUrl, { type = "video", quality = null } = {}) {
  const id = youtubeId(inputUrl);
  if (!id) throw new DownloadError("❌ الرابط ليس رابط يوتيوب صالحاً.");
  const url = `https://www.youtube.com/watch?v=${id}`;
  const b = btch();
  const asAudio = type === "audio";
  const thumb = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

  const btchProvider = {
    name: "btch",
    run: async () => {
      if (!b?.youtube) throw new Error("غير متاح");
      const res = await b.youtube(url);
      if (!res?.status) throw new Error(res?.message || "فشل");
      const link = firstValidHttpUrl(asAudio ? res.mp3 : res.mp4);
      if (!link) throw new Error("لا يوجد رابط");
      return {
        title: res.title || "يوتيوب",
        author: res.author || "",
        thumbnail: res.thumbnail || thumb,
        url: link,
        quality: asAudio ? "128kbps" : "720p",
        provider: "btch",
      };
    },
    isValid: (r) => Boolean(r?.url),
  };

  const nexrayProvider = {
    name: "nexray",
    run: async () => {
      if (!asAudio) throw new Error("يدعم الصوت فقط");
      const res = await getJson(`https://api.nexray.web.id/downloader/ytmp3?url=${encodeURIComponent(url)}`);
      const r = res?.result || {};
      if (!res?.status || !r.url) throw new Error("لا يوجد رابط");
      return {
        title: r.title || "يوتيوب",
        author: "",
        thumbnail: thumb,
        url: r.url,
        quality: "128kbps",
        provider: "nexray",
      };
    },
    isValid: (r) => Boolean(r?.url),
  };

  const savetubeProvider = {
    name: "savetube",
    run: async () => {
      // الجودة المطلوبة أولاً ثم الأقل منها (كانت تُتجاهل فيأتي 720 دائماً ويفشل حد الحجم).
      const ladder = ["1080p", "720p", "480p", "360p", "240p", "144p"];
      const want = quality ? (String(quality).endsWith("p") ? String(quality) : `${quality}p`) : "720p";
      const qualities = asAudio ? [null] : ladder.slice(Math.max(0, ladder.indexOf(want)));
      let lastError = null;
      for (const q of qualities) {
        try {
          const { link, meta } = await savetubeLink(id, { type: asAudio ? "audio" : "video", quality: q });
          return {
            title: meta?.title || "يوتيوب",
            author: meta?.channel || "",
            thumbnail: meta?.thumbnail || thumb,
            url: link,
            quality: q || "128kbps",
            provider: "savetube",
          };
        } catch (err) {
          lastError = err;
        }
      }
      throw lastError || new Error("فشل");
    },
    isValid: (r) => Boolean(r?.url),
  };


  const playdlProvider = {
    name: "play-dl",
    run: async () => {
      const play = await import("play-dl");
      const info = await play.default.video_info(url);
      const title = info?.video_details?.title || "يوتيوب";
      const author = info?.video_details?.channel?.name || "";
      const stream = await play.default.stream(url, {
        discordPlayerCompatibility: false,
        quality: asAudio ? 1 : 2,
      });
      // play-dl يعيد stream — نحتاج رابط مباشر؛ إن لم يتوفر نرمي خطأ للانتقال للمزوّد التالي
      const type = stream?.type;
      if (!stream?.stream) throw new Error("لا يوجد ستريم");
      // بعض الإصدارات تعيد URL في stream.url
      const direct = stream.url || stream.stream?.url;
      if (!direct || typeof direct !== "string") {
        throw new Error("play-dl يعيد ستريم محلي غير مدعوم هنا");
      }
      return {
        title,
        author,
        thumbnail: thumb,
        url: direct,
        quality: asAudio ? "audio" : "video",
        provider: "play-dl",
      };
    },
    isValid: (r) => Boolean(r?.url),
  };

  // ترتيب مبني على اختبار 2026-11: savetube و nexray يعملان؛ btch و play-dl احتياطي
  const providers = asAudio
    ? [savetubeProvider, nexrayProvider, btchProvider, playdlProvider]
    : [savetubeProvider, btchProvider, playdlProvider];

  return tryProviders(providers, asAudio ? "تحميل صوت يوتيوب" : "تحميل فيديو يوتيوب");
}

/* ────────────────────────── تيك توك ────────────────────────── */

export function isTiktokUrl(text) {
  return /tiktok\.com|douyin\.com|vt\.tiktok/i.test(String(text || ""));
}

export async function downloadTiktok(url) {
  return tryProviders(
    [
      // ① tikwm — الأكثر استقراراً (مُتحقَّق منه حياً): يعيد روابط مباشرة صالحة
      {
        name: "tikwm",
        run: async () => {
          const res = await getJson(`https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`, { timeout: 35000, attempts: 2 });
          const d = res?.data;
          if (res?.code !== 0 || !d) throw new Error(res?.msg || "فشل");
          const images = Array.isArray(d.images) && d.images.length ? d.images : null;
          if (images) {
            return {
              type: "image",
              images: images.map((i) => absolutizeUrl(i, "https://www.tikwm.com")).filter(Boolean),
              title: d.title || "",
              author: d.author?.nickname || "",
              audioUrl: absolutizeUrl(d.music, "https://www.tikwm.com"),
              provider: "tikwm",
            };
          }
          const rawVideo = d.hdplay || d.play;
          const videoUrl = firstValidHttpUrl(rawVideo) ||
            absolutizeUrl(rawVideo, "https://www.tikwm.com");
          if (!videoUrl) throw new Error("لا يوجد فيديو");
          return {
            type: "video",
            videoUrl,
            audioUrl: absolutizeUrl(d.music, "https://www.tikwm.com"),
            title: d.title || "",
            author: d.author?.nickname || "",
            cover: d.origin_cover || d.cover || "",
            duration: d.duration || 0,
            provider: "tikwm",
          };
        },
        isValid: (r) => Boolean(r?.videoUrl || r?.images?.length),
      },
      // ② azbry
      {
        name: "azbry",
        run: async () => {
          const res = await getJson(
            `https://api.azbry.com/api/download/tiktok?url=${encodeURIComponent(url)}`,
            { timeout: 20000, attempts: 1 }
          );
          const r = res?.result || {};
          const links = Array.isArray(r.links) ? r.links : [];
          const videoUrl = firstValidHttpUrl(links);
          if (!res?.status || !videoUrl) throw new Error("لا يوجد فيديو");
          return {
            type: "video",
            videoUrl,
            audioUrl: firstValidHttpUrl(r.music),
            title: r.title || "",
            author: r.author || "",
            cover: r.thumbnail || "",
            duration: r.duration || 0,
            provider: "azbry",
          };
        },
        isValid: (r) => Boolean(r?.videoUrl),
      },
      // ③ btch — مكتبة btch-downloader قد ترجع status:true مع مصفوفات فارغة
      // video:[] / audio:[] (مصيدة صادق-لكن-فارغ) — لذلك نستخرج رابطاً نصّياً
      // صالحاً صريحاً ونبذّ أي شيء آخر بدلاً من تمريره لمحرك التنزيل.
      {
        name: "btch",
        run: async () => {
          const b = btch();
          if (!b?.ttdl) throw new Error("غير متاح");
          const res = await b.ttdl(url);
          if (!res?.status) throw new Error(res?.message || "فشل");
          const videoUrl = firstValidHttpUrl(res.video);
          if (!videoUrl) throw new Error("لا يوجد فيديو (نتيجة btch فارغة)");
          return {
            type: "video",
            videoUrl,
            audioUrl: firstValidHttpUrl(res.audio),
            title: res.title || "",
            author: "",
            cover: res.thumbnail || "",
            provider: "btch",
          };
        },
        isValid: (r) => Boolean(r?.videoUrl),
      },
    ],
    "تحميل فيديو تيك توك"
  );
}

/* ────────────────────────── إنستغرام ────────────────────────── */

export function isInstagramUrl(text) {
  return /instagram\.com\/(p|reel|reels|tv|stories)\//i.test(String(text || ""));
}

export async function downloadInstagram(url) {
  return tryProviders(
    [
      {
        name: "btch",
        run: async () => {
          const b = btch();
          if (!b?.igdl) throw new Error("غير متاح");
          const res = await b.igdl(url);
          const items = (res?.result || res || [])
            .map((i) => (typeof i === "string" ? i : i?.url))
            .filter((u) => typeof u === "string" && u.startsWith("http"));
          if (!items.length) throw new Error("لا توجد وسائط");
          // روابط CDN بلا امتداد: لا نفترض أنها فيديو (كانت الصور تُرسل كفيديو وتفشل).
          const vids = items.filter((u) => /\.(mp4|mov|webm)(\?|$)/i.test(u));
          const imgs = items.filter((u) => !vids.includes(u));
          return {
            videos: vids,
            images: imgs,
            title: "",
            author: "",
            provider: "btch",
          };
        },
        isValid: (r) => r?.videos?.length || r?.images?.length,
      },
      {
        name: "azbry",
        run: async () => {
          const res = await getJson(
            `https://api.azbry.com/api/download/instagram?url=${encodeURIComponent(url)}`,
            { timeout: 20000, attempts: 1 }
          );
          if (!res?.status) throw new Error(res?.message || "فشل");
          const videos = (res.videos || []).map((v) => firstValidHttpUrl(v)).filter(Boolean);
          const images = (res.images || res.photos || []).map((v) => firstValidHttpUrl(v)).filter(Boolean);
          if (!videos.length && !images.length) throw new Error("لا توجد وسائط");
          return {
            videos,
            images,
            title: res.title || res.caption || "",
            author: res.author || res.username || "",
            provider: "azbry",
          };
        },
        isValid: (r) => r?.videos?.length || r?.images?.length,
      },
    ],
    "تحميل من إنستغرام"
  );
}

/* ────────────────────────── فيسبوك ────────────────────────── */

export function isFacebookUrl(text) {
  return /facebook\.com|fb\.watch|fb\.me/i.test(String(text || ""));
}

export async function downloadFacebook(url) {
  return tryProviders(
    [
      {
        name: "btch",
        run: async () => {
          const b = btch();
          if (!b?.fbdown) throw new Error("غير متاح");
          const res = await b.fbdown(url);
          if (!res?.status) throw new Error(res?.message || "فشل");
          const link = firstValidHttpUrl(res.HD) || firstValidHttpUrl(res.Normal_video) || firstValidHttpUrl(res.SD);
          if (!link) throw new Error("لا يوجد فيديو");
          return {
            url: link,
            quality: res.HD ? "HD" : "SD",
            title: res.title || "",
            provider: "btch",
          };
        },
        isValid: (r) => Boolean(r?.url),
      },
    ],
    "تحميل فيديو فيسبوك"
  );
}

/* ────────────────────────── سبوتيفاي ────────────────────────── */

export function isSpotifyUrl(text) {
  return /open\.spotify\.com\/(track|album|playlist|episode)/i.test(String(text || ""));
}

export async function downloadSpotify(url) {
  return tryProviders(
    [
      {
        name: "btch",
        run: async () => {
          const b = btch();
          if (!b?.spotify) throw new Error("غير متاح");
          const res = await b.spotify(url);
          const r = res?.result || res;
          const link = firstValidHttpUrl(r?.formats) || firstValidHttpUrl(r?.url);
          if (!res?.status || !link) throw new Error("لا يوجد رابط");
          return {
            url: link,
            title: r.title || "Spotify",
            thumbnail: r.thumbnail || "",
            duration: r.duration || 0,
            provider: "btch",
          };
        },
        isValid: (r) => Boolean(r?.url),
      },
      {
        name: "azbry",
        run: async () => {
          const res = await getJson(
            `https://api.azbry.com/api/download/spotify?url=${encodeURIComponent(url)}`
          );
          const link = firstValidHttpUrl(res?.downloadLink) || firstValidHttpUrl(res?.result?.downloadLink);
          if (!res?.status || !link) throw new Error("لا يوجد رابط");
          return {
            url: link,
            title: res.title || "Spotify",
            thumbnail: res.cover || "",
            provider: "azbry",
          };
        },
        isValid: (r) => Boolean(r?.url),
      },
    ],
    "تحميل من سبوتيفاي"
  );
}

/* ────────────────────────── ميديافاير ────────────────────────── */

const MEDIAFIRE_HOST = /^(?:[a-z0-9-]+\.)*mediafire\.com$/i;

export function isMediafireUrl(text) {
  // مضيف حقيقي فقط: mediafire.com.evil وevilmediafire وmediafire.com@evil لا تمرّ.
  const tokens = String(text || "").match(/(?:https?:\/\/)?[^\s<>"']+/gi) || [];
  return tokens.some((token) => {
    try {
      const u = new URL(/^https?:\/\//i.test(token) ? token : `https://${token}`);
      return ["http:", "https:"].includes(u.protocol) && MEDIAFIRE_HOST.test(u.hostname);
    } catch { return false; }
  });
}

/** يستخرج رابط التحميل المباشر من HTML ميديافاير مع تحقق المضيف فعلياً. */
export function parseMediafireDirectLink(html) {
  for (const m of String(html || "").matchAll(/href="([^"]+)"/gi)) {
    let u;
    try { u = new URL(m[1].replace(/&amp;/g, "&")); } catch { continue; }
    if (u.protocol === "https:" && /^download[a-z0-9-]*\.mediafire\.com$/i.test(u.hostname))
      return u.toString();
  }
  return null;
}

export async function downloadMediafire(url, { fetchImpl = fetch, guard = {}, signal = null } = {}) {
  // التحقق من المضيف قبل أي مزوّد: btch يجلب الرابط بنفسه، فتمرير رابط
  // داخلي/مضلّل له كان SSRF رغم أن fallback مفحوص.
  let pageUrl;
  try {
    pageUrl = new URL(String(url).trim());
    if (!MEDIAFIRE_HOST.test(pageUrl.hostname) || pageUrl.username || pageUrl.password)
      throw new Error("host");
    pageUrl.protocol = "https:";
  } catch { throw new DownloadError("❌ رابط ميديافاير غير صالح."); }
  const b = btch();
  if (b?.mediafire) {
    try {
      const res = await b.mediafire(pageUrl.toString());
      const r = res?.result;
      const direct = parseMediafireDirectLink(`<a href="${String(r?.url || "").replace(/"/g, "")}">x</a>`);
      if (res?.status && direct) {
        await assertPublicUrl(direct, guard);
        return {
          url: direct,
          filename: r.filename || "mediafire-file",
          filesize: r.filesizeH || r.filesize || "",
          mimetype: r.mimetype || "application/octet-stream",
          provider: "btch",
        };
      }
    } catch {}
  }

  // fallback: سحب الرابط من صفحة الملف مباشرة. كل redirect يُفحص SSRF قبل
  // طلبه (كان fetch يتبعها تلقائياً لعنوان داخلي محتمل)، وhttps لا تنحدر.
  const timeout = AbortSignal.timeout(25000);
  const res = await fetchChecked(pageUrl.toString(), {
    headers: { "user-agent": UA },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    fetchImpl, allowDowngrade: false,
  }, guard);
  if (!res.ok) { await res.body?.cancel().catch(() => {}); throw new DownloadError("❌ تعذّر الوصول إلى صفحة ميديافاير."); }
  const html = await res.text();
  const direct = parseMediafireDirectLink(html);
  if (!direct) throw new DownloadError("❌ لم يُعثر على رابط التحميل المباشر.");
  await assertPublicUrl(direct, guard);
  const name = html.match(/<div class="filename">([^<]+)<\/div>/i)?.[1] || "mediafire-file";
  return { url: direct, filename: name, filesize: "", mimetype: "application/octet-stream", provider: "scraping" };
}

/* ────────────────────────── تويتر / X ────────────────────────── */

export function isTwitterUrl(text) {
  return /(?:twitter\.com|x\.com)\/\w+\/status\/\d+/i.test(String(text || ""));
}

export async function downloadTwitter(url) {
  const id = String(url).match(/status\/(\d+)/)?.[1];
  if (!id) throw new DownloadError("❌ رابط تغريدة غير صالح.");

  return tryProviders(
    [
      {
        name: "fxtwitter",
        run: async () => {
          const res = await getJson(`https://api.fxtwitter.com/status/${id}`);
          const tweet = res?.tweet;
          if (!tweet) throw new Error("لا توجد تغريدة");
          const videos = tweet.media?.videos || [];
          const photos = tweet.media?.photos || [];
          if (!videos.length && !photos.length) throw new Error("التغريدة بلا وسائط");
          return {
            videos: videos.map((v) => firstValidHttpUrl(v)).filter(Boolean),
            images: photos.map((p) => firstValidHttpUrl(p)).filter(Boolean),
            text: tweet.text || "",
            author: tweet.author?.screen_name || "",
            provider: "fxtwitter",
          };
        },
        isValid: (r) => r?.videos?.length || r?.images?.length,
      },
      {
        name: "btch",
        run: async () => {
          const b = btch();
          if (!b?.twitter) throw new Error("غير متاح");
          const res = await b.twitter(url);
          const items = (res?.url || [])
            .map((u) => u?.url || u?.link)
            .filter((u) => typeof u === "string" && u.startsWith("http"));
          if (!items.length) throw new Error("لا توجد وسائط");
          return { videos: items, images: [], text: res.title || "", author: "", provider: "btch" };
        },
        isValid: (r) => r?.videos?.length,
      },
    ],
    "تحميل من تويتر/X"
  );
}

/* ────────────────────────── ثريدز ────────────────────────── */

export function isThreadsUrl(text) {
  return /threads\.(net|com)\//i.test(String(text || ""));
}

export async function downloadThreads(url) {
  const b = btch();
  if (b?.threads) {
    try {
      const res = await b.threads(url);
      const r = res?.result;
      const items = (r?.video || r?.image || r?.images || r?.media || [])
        .map((i) => firstValidHttpUrl(i))
        .filter(Boolean);
      if (items.length) {
        return { videos: items.filter((u) => /\.mp4|video/i.test(u)), images: items.filter((u) => !/\.mp4|video/i.test(u)), text: r?.title || "", provider: "btch" };
      }
    } catch {}
  }

  // fallback: سحب بيانات الصفحة من threadsdownload.net
  const form = new URLSearchParams({ search: url });
  const res = await fetch("https://threadsdownload.net/ms?fresh-partial=true", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin: "https://threadsdownload.net",
      referer: "https://threadsdownload.net/ms",
      "user-agent": UA,
    },
    body: form.toString(),
    signal: AbortSignal.timeout(30000),
  });
  const html = await res.text();
  const jsonText = html.match(/<script type="application\/json">([\s\S]*?)<\/script>/)?.[1];
  if (!jsonText) throw new DownloadError("❌ تعذّر استخراج بيانات منشور ثريدز.");

  let parsed;
  try {
    parsed = JSON.parse(jsonText.trim());
  } catch {
    throw new DownloadError("❌ استجابة ثريدز غير صالحة.");
  }
  const payload = parsed?.v?.[0]?.[1];
  if (!payload || payload.status === "fail") throw new DownloadError("❌ المنشور غير متاح أو خاص.");

  const images = (payload.images || [])
    .map((group) => firstValidHttpUrl(Array.isArray(group) ? [...group].sort((a, b) => (b.width || 0) - (a.width || 0))[0] : group))
    .filter(Boolean);

  if (!images.length) throw new DownloadError("❌ لا توجد وسائط في هذا المنشور.");

  return {
    videos: images.filter((u) => /\.mp4|video/i.test(u)),
    images: images.filter((u) => !/\.mp4|video/i.test(u)),
    text: payload.caption || payload.text || "",
    provider: "threadsdownload",
  };
}

/* ────────────────────────── أدوات الإرسال ────────────────────────── */

/** توقيع موساشي الموحّد أسفل كل ملف محمّل */
export function downloadSignature(extra = "") {
  return [extra, `> *${IDENTITY.signature}*`].filter(Boolean).join("\n");
}

/** يحذف ملفات مؤقتة بعد الإرسال */
export function scheduleCleanup(cleanupFileFn, filepath, ms = 30000) {
  if (!filepath) return;
  const timer = setTimeout(() => {
    try {
      cleanupFileFn(filepath);
    } catch {}
  }, ms);
  timer.unref?.();
}

/**
 * ينزّل ملفاً ثم يرسله كوسائط، مع تتبّع التقدّم وتنظيف الملف المؤقت.
 * @param {object} conn اتصال موساشي
 * @param {object} m كائن الرسالة (للاكتمال/الاقتباس)
 * @param {object} options { url, kind, caption, filename, mimetype, timeoutMs }
 */
export async function downloadAndSend(conn, m, options = {}) {
  const {
    url,
    kind = "video",
    caption = "",
    filename = `musashi-${Date.now()}`,
    mimetype,
    timeoutMs = 240000,
  } = options;

  if (!isValidHttpUrl(url)) {
    throw new DownloadError("❌ تعذّر الحصول على رابط تحميل صالح من المزوّدين — جرّب مرة أخرى بعد قليل.");
  }

  // ملاحظة: لا نضبط حالة "downloading" هنا يدوياً — downloadWithCache يديرها بنفسه.
  // ضبطها هنا كان يجعل downloadWithCache يظن أن تنزيلاً آخر جارٍ لنفس الرابط
  // فينتظر إلى الأبد ولا يُرسَل الفيديو/الصوت أبداً.
  let file;
  try {
    file = await safeDownload(url, {
      timeoutMs, attempts: 3,
      maxBytes: options.maxBytes || DEFAULT_MAX_BYTES,
      signal: options.signal || null,
      onProgress: (received, total) => {
        const pct = total > 0 ? Math.round((received / total) * 100) : 0;
        setDownloadProgress(url, { status: "downloading", progress: pct, total, received });
        options.onProgress?.(received, total);
      },
    });
  } catch (err) {
    removeDownloadProgress(url);
    throw new DownloadError(`❌ ${err?.message || err}`);
  }
  removeDownloadProgress(url);

  // قراءة الملف كـ Buffer أكثر ثباتاً مع Baileys من { url: مسار محلي }
  let buffer;
  try {
    const fs = await import("node:fs");
    buffer = fs.readFileSync(file.filepath);
  } catch (err) {
    cleanupDownload(file.filepath);
    throw new DownloadError(`❌ تعذّر قراءة الملف المؤقت: ${err?.message || err}`);
  }

  const payload = {};
  const extOf = (file.filepath.match(/\.[a-z0-9]+$/i) || [""])[0];
  const usableMime = (fallback) => (file.mime && file.mime !== "application/octet-stream" ? file.mime : fallback);
  if (kind === "audio") {
    payload.audio = buffer;
    payload.mimetype = mimetype || usableMime("audio/mpeg");
    payload.fileName = safeFileName(filename, extOf && extOf !== ".bin" ? extOf : ".mp3");
    payload.ptt = false;
  } else if (kind === "image") {
    payload.image = buffer;
    payload.caption = caption;
  } else if (kind === "document") {
    payload.document = buffer;
    payload.fileName = safeFileName(filename, extOf && extOf !== ".bin" ? extOf : "");
    payload.mimetype = mimetype || file.mime || "application/octet-stream";
    payload.caption = caption;
  } else {
    payload.video = buffer;
    payload.mimetype = mimetype || usableMime("video/mp4");
    payload.fileName = safeFileName(filename, extOf && extOf !== ".bin" ? extOf : ".mp4");
    payload.caption = caption;
  }

  try {
    const sent = await conn.sendMessage(m.chat, payload, { quoted: m });
    scheduleCleanup(cleanupDownload, file.filepath);
    return sent;
  } catch (err) {
    scheduleCleanup(cleanupDownload, file.filepath);
    throw new DownloadError(`❌ تعذّر إرسال الملف عبر واتساب: ${err?.message || err}`);
  }
}

/** يرسل مجموعة صور/فيديوهات كألبوم أو متسلسلة */
export async function sendMediaCollection(conn, m, items, { caption = "", kinds } = {}) {
  const list = (items || []).filter(Boolean);
  if (!list.length) return;

  if (list.length === 1) {
    const kind = kinds?.[0] || (/(\.mp4|video)/i.test(list[0]) ? "video" : "image");
    return downloadAndSend(conn, m, { url: list[0], kind, caption });
  }

  for (let i = 0; i < list.length; i++) {
    const kind = kinds?.[i] || (/(\.mp4|video)/i.test(list[i]) ? "video" : "image");
    await downloadAndSend(conn, m, {
      url: list[i],
      kind,
      caption: i === 0 ? caption : "",
    }).catch(() => null);
  }
}
