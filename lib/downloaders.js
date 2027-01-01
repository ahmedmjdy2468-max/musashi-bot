/**
 * 🔱 MUSASHI BOT — طبقة التحميل الموحّدة
 * ------------------------------------------------------------
 * كل أوامر التحميل في البوت تمرّ من هنا، بمزوّدين أو أكثر لكل خدمة
 * مع ترتيب أولوية وfallback تلقائي، وتحقّق من صلاحية الملف قبل الإرسال.
 *
 * المزوّدون المُختبَرون فعلياً (2026-11):
 *   btch-downloader → youtube / mediafire / spotify / facebook / tiktok
 *   azbry           → instagram / youtube / spotify
 *   tikwm           → أُوقف: تيك توك يُفتح من صفحته الرسمية فقط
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

/** البحث القديم كان يكشط نتائج يوتيوب. الآن لا نتائج مخترعة. */
export async function searchYoutube() {
  return [];
}

/** تنزيل يوتيوب عبر واجهات غير رسمية أُوقف. الصفحة الرسمية تُفتح بأمر .يوتيوب. */
export async function downloadYoutube() {
  throw new DownloadError("تنزيل يوتيوب غير متاح. افتح الصفحة الرسمية بأمر .يوتيوب.");
}

/* ────────────────────────── تيك توك ────────────────────────── */

export function isTiktokUrl(text) {
  try {
    const host = new URL(String(text || "").trim()).hostname;
    return /^(?:www\.|m\.|vm\.|vt\.)?tiktok\.com$/i.test(host);
  } catch {
    return false;
  }
}

export async function downloadTiktok() {
  throw new Error("تنزيل تيك توك غير متاح. افتح الصفحة الرسمية بأمر .تيك.");
}

/* ────────────────────────── إنستغرام ────────────────────────── */

export function isInstagramUrl(text) {
  return /instagram\.com\/(p|reel|reels|tv|stories)\//i.test(String(text || ""));
}

export async function downloadInstagram() {
  throw new DownloadError("تنزيل إنستغرام غير متاح. افتح الصفحة الرسمية بأمر .انستا.");
}

/* ────────────────────────── فيسبوك ────────────────────────── */

export function isFacebookUrl(text) {
  return /facebook\.com|fb\.watch|fb\.me/i.test(String(text || ""));
}

export async function downloadFacebook() {
  throw new DownloadError("تنزيل فيسبوك غير متاح. افتح الصفحة الرسمية بأمر .فيس.");
}

/* ────────────────────────── سبوتيفاي ────────────────────────── */

export function isSpotifyUrl(text) {
  return /open\.spotify\.com\/(track|album|playlist|episode)/i.test(String(text || ""));
}

export async function downloadSpotify() {
  throw new DownloadError("تنزيل سبوتيفاي غير متاح. افتح الصفحة الرسمية بأمر .سبوتيفاي.");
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

export async function downloadMediafire(url) {
  let pageUrl;
  try {
    pageUrl = new URL(String(url).trim());
    if (!MEDIAFIRE_HOST.test(pageUrl.hostname) || pageUrl.username || pageUrl.password)
      throw new Error("host");
    pageUrl.protocol = "https:";
  } catch { throw new DownloadError("❌ رابط ميديافاير غير صالح."); }
  throw new DownloadError("تنزيل ميديافاير غير متاح. افتح الصفحة الرسمية بأمر .ميديافاير.");
}

/* ────────────────────────── تويتر / X ────────────────────────── */

export function isTwitterUrl(text) {
  return /(?:twitter\.com|x\.com)\/\w+\/status\/\d+/i.test(String(text || ""));
}

export async function downloadTwitter() {
  throw new DownloadError("تنزيل تويتر غير متاح. افتح الصفحة الرسمية بأمر .تويتر.");
}

/* ────────────────────────── ثريدز ────────────────────────── */

export function isThreadsUrl(text) {
  return /threads\.(net|com)\//i.test(String(text || ""));
}

export async function downloadThreads() {
  throw new DownloadError("تنزيل ثريدز غير متاح. افتح الصفحة الرسمية بأمر .ثريدز.");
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
