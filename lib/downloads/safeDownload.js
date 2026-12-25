/**
 * طبقة تحميل آمنة وموثوقة (جديدة) — لا تعتمد على أي مزوّد محتوى.
 * - منع SSRF: رفض المضيفين الداخليين/الخاصين بعد حل DNS، وفحص كل إعادة توجيه.
 * - طابور بحد تزامن، إلغاء، مهلات، إعادة محاولة بتراجع أسي مع اهتزاز.
 * - حد حجم يُفحص قبل البدء (HEAD/Range) وأثناء البث، تقدم حقيقي بالبايت.
 * - تنظيف الملفات المؤقتة عند الفشل/الإلغاء دائماً.
 * الاستخدام للمحتوى الذي يملك المستخدم حق تنزيله فقط.
 */
import fs from "node:fs";
import path from "node:path";
import dns from "node:dns/promises";
import net from "node:net";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_MAX_BYTES = Number(process.env.DOWNLOAD_MAX_BYTES || 64 * 1024 * 1024);
export const DEFAULT_CONCURRENCY = Math.max(1, Number(process.env.DOWNLOAD_CONCURRENCY || 2));

export class SafeDownloadError extends Error {
  constructor(code, message) { super(message); this.name = "SafeDownloadError"; this.code = code; }
}
const ERR = {
  bad_url: "الرابط غير صالح. أرسل رابط http/https كاملاً.",
  blocked_host: "هذا الرابط يشير إلى عنوان داخلي/خاص وتم رفضه لأسباب أمنية.",
  too_large: (mb) => `الملف أكبر من الحد المسموح (${mb}MB). جرّب جودة أقل أو صوتاً فقط.`,
  http: (s) => s === 404 ? "الملف غير موجود عند المصدر (404) — ربما حُذف أو الرابط منتهي."
    : s === 403 ? "المصدر رفض الوصول (403) — المحتوى خاص أو يتطلب تسجيل دخول، ولا نتجاوز ذلك."
    : s === 429 ? "المصدر يقيّد الطلبات الآن (429) — انتظر قليلاً ثم أعد المحاولة."
    : `المصدر ردّ بخطأ HTTP ${s}.`,
  timeout: "انتهت مهلة الاتصال بالمصدر — الشبكة بطيئة أو المصدر لا يستجيب.",
  cancelled: "تم إلغاء التحميل.",
  html: "المصدر أعاد صفحة ويب بدل الملف — الرابط ليس مباشراً أو انتهت صلاحيته.",
  empty: "الملف الناتج فارغ أو تالف.",
  network: "تعذّر الاتصال بالمصدر (خطأ شبكة).",
};

function isPrivateIpv4Parts([a, b, c]) {
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19)) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) || a >= 224;
}

/** يفكّ IPv6 إلى 8 مجموعات 16-بت، بما فيها ذيل IPv4 المنقّط وzone id. */
function parseIpv6(ip) {
  let v = String(ip).toLowerCase().split("%")[0];
  if (v.includes(".")) {
    const cut = v.lastIndexOf(":");
    const tail = v.slice(cut + 1);
    if (!net.isIPv4(tail)) return null;
    const [a, b, c, d] = tail.split(".").map(Number);
    v = `${v.slice(0, cut)}:${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = v.split("::");
  if (halves.length > 2) return null;
  const parse = (part) => part === "" ? [] : part.split(":").map((h) => /^[0-9a-f]{1,4}$/.test(h) ? parseInt(h, 16) : NaN);
  const head = parse(halves[0]);
  const tail = halves.length === 2 ? parse(halves[1]) : [];
  if ([...head, ...tail].some(Number.isNaN)) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;
  if (head.length + tail.length >= 8) return null;
  return [...head, ...Array(8 - head.length - tail.length).fill(0), ...tail];
}

export function isPrivateIp(ip) {
  const clean = String(ip || "").trim().toLowerCase().split("%")[0];
  if (!net.isIP(clean)) return true;
  if (net.isIPv4(clean)) return isPrivateIpv4Parts(clean.split(".").map(Number));
  const g = parseIpv6(clean);
  if (!g) return true;
  const embeddedV4 = [g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff];
  // mapped ::ffff:a.b.c.d بكل صيغه (::ffff:7f00:1) وcompatible ::a.b.c.d (::127.0.0.1):
  // الحكم لعنوان IPv4 المضمّن، لا لشكل كتابته.
  if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0xffff || g[5] === 0))
    return isPrivateIpv4Parts(embeddedV4);
  // NAT64 و6to4 وTeredo تضمّن IPv4 قد يشير لداخلي رغم أن الغلاف يبدو عاماً.
  if (g[0] === 0x0064 && g[1] === 0xff9b && g[2] === 0x0001) return true; // NAT64 local-use
  if (g[0] === 0x0064 && g[1] === 0xff9b) return isPrivateIpv4Parts(embeddedV4);
  if (g[0] === 0x2002) return isPrivateIpv4Parts([g[1] >> 8, g[1] & 0xff, g[2] >> 8, g[2] & 0xff]);
  if (g[0] === 0x2001 && g[1] === 0x0000)
    return isPrivateIpv4Parts([g[2] >> 8, g[2] & 0xff, g[3] >> 8, g[3] & 0xff]);
  // العناوين العامة العالمية فقط داخل 2000::/3؛ ما عداها loopback/private/
  // link-local/multicast/reserved. وداخلها نستثني التوثيق والمقارنة والخاص.
  if ((g[0] & 0xe000) !== 0x2000) return true;
  if (g[0] === 0x2001 && (g[1] === 0x0db8 || g[1] === 0x0002 || (g[1] & 0xfff0) === 0x0020)) return true;
  if (g[0] === 0x3fff && (g[1] & 0xf000) === 0) return true; // 3fff::/20 توثيق
  if (g[0] === 0x5f00) return true; // SRv6 SIDs ليست وجهة تحميل عامة
  return false;
}

let lookupForTests = null;
/** حقن محلّل DNS للاختبارات المعزولة فقط (null يعيد الحقيقي). */
export function setSafeDownloadLookupForTests(fn) { lookupForTests = fn || null; }
let allowPrivateForTests = false;
/** سماح بعناوين خاصة لخادم وهمي محلي في الاختبارات فقط. */
export function setSafeDownloadAllowPrivateForTests(v) { allowPrivateForTests = !!v; }

/** يتحقق أن الرابط عام وآمن. lookup قابل للحقن للاختبارات. */
export async function assertPublicUrl(raw, { lookup = null, allowPrivate = false } = {}) {
  const doLookup = lookup || lookupForTests || dns.lookup;
  let u;
  try { u = new URL(String(raw).trim()); } catch { throw new SafeDownloadError("bad_url", ERR.bad_url); }
  if (!["http:", "https:"].includes(u.protocol) || u.username || u.password)
    throw new SafeDownloadError("bad_url", ERR.bad_url);
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!allowPrivate && !allowPrivateForTests) {
    if (host === "localhost" || host.endsWith(".localhost") || host === "localhost." ||
        host.endsWith(".local") || host.endsWith(".internal"))
      throw new SafeDownloadError("blocked_host", ERR.blocked_host);
    if (net.isIP(host)) {
      if (isPrivateIp(host)) throw new SafeDownloadError("blocked_host", ERR.blocked_host);
    } else {
      let addrs;
      try { addrs = await doLookup(host, { all: true }); }
      catch { throw new SafeDownloadError("network", ERR.network); }
      if (!addrs?.length || addrs.some((a) => isPrivateIp(a.address)))
        throw new SafeDownloadError("blocked_host", ERR.blocked_host);
    }
  }
  return u;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** طابور بسيط بحد تزامن وإلغاء بالمعرّف. */
export class DownloadQueue {
  constructor(concurrency = DEFAULT_CONCURRENCY) {
    this.concurrency = concurrency; this.running = 0; this.waiting = []; this.jobs = new Map();
  }
  enqueue(id, task) {
    const ctrl = new AbortController();
    const job = { id, status: "waiting", progress: 0, received: 0, total: 0, ctrl, createdAt: Date.now() };
    this.jobs.set(id, job);
    // لا تتراكم مهام منتهية للأبد في ذاكرة بوت يعمل أسابيع.
    for (const [k, j] of this.jobs) if (this.jobs.size > 100 && ["done", "failed", "cancelled"].includes(j.status)) this.jobs.delete(k);
    const promise = new Promise((resolve, reject) => {
      const run = async () => {
        // مهمة أُلغيت وهي تنتظر لا تُنفَّذ أصلاً (كانت تستدعي المزوّدين رغم الإلغاء).
        if (ctrl.signal.aborted) { job.status = "cancelled"; reject(new SafeDownloadError("cancelled", ERR.cancelled)); this.waiting.shift()?.(); return; }
        this.running++; job.status = "running";
        try { resolve(await task(ctrl.signal, job)); job.status = ctrl.signal.aborted ? "cancelled" : "done"; }
        catch (e) { job.status = ctrl.signal.aborted ? "cancelled" : "failed"; job.error = e?.message; reject(e); }
        finally { this.running--; this.waiting.shift()?.(); }
      };
      if (this.running < this.concurrency) run(); else this.waiting.push(run);
    });
    return { job, promise };
  }
  cancel(id) { const j = this.jobs.get(id); if (!j || ["done", "failed", "cancelled"].includes(j.status)) return false; j.ctrl.abort(); if (j.status === "waiting") j.status = "cancelled"; return true; }
  get(id) { return this.jobs.get(id) || null; }
  list() { return [...this.jobs.values()].slice(-20); }
}
export const downloadQueue = new DownloadQueue();

const SENSITIVE_HEADERS = new Set(["authorization", "cookie", "proxy-authorization", "host"]);

/**
 * جلب عام يفحص SSRF عند كل إعادة توجيه قبل طلبها (redirect: manual).
 * fetchImpl وguard.lookup قابلان للحقن للاختبارات. الترويسات الحساسة
 * لا تعبر إلى مضيف مختلف، وallowDowngrade=false يمنع https→http.
 */
export async function fetchChecked(url, opts = {}, guard = {}) {
  const { fetchImpl = fetch, allowDowngrade = true, maxRedirects = 5, ...rest } = opts;
  let current = String(url);
  let headers = Object.fromEntries(new Headers(rest.headers || {}).entries());
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const checked = await assertPublicUrl(current, guard);
    const res = await fetchImpl(checked.toString(), { ...rest, headers, redirect: "manual" });
    if (![301, 302, 303, 307, 308].includes(res.status)) return res;
    const loc = res.headers.get("location");
    await res.body?.cancel().catch(() => {});
    if (!loc || hop === maxRedirects)
      throw new SafeDownloadError("http", "إعادات توجيه كثيرة جداً من المصدر.");
    const next = new URL(loc, checked);
    if (!allowDowngrade && checked.protocol === "https:" && next.protocol === "http:")
      throw new SafeDownloadError("blocked_host", ERR.blocked_host);
    if (next.host !== checked.host)
      headers = Object.fromEntries(Object.entries(headers)
        .filter(([k]) => !SENSITIVE_HEADERS.has(k.toLowerCase())));
    current = next.toString();
  }
  throw new SafeDownloadError("http", "إعادات توجيه كثيرة جداً من المصدر.");
}

/** حجم الملف قبل البدء إن أمكن (HEAD ثم Range) — null إن تعذّر. */
export async function probeSize(url, { signal, guard = {}, timeoutMs = 15000 } = {}) {
  for (const method of ["HEAD", "GET"]) {
    let t = null;
    try {
      const ctrl = new AbortController();
      t = setTimeout(() => ctrl.abort(), timeoutMs);
      const sig = signal ? AbortSignal.any([signal, ctrl.signal]) : ctrl.signal;
      const res = await fetchChecked(url, {
        method, signal: sig,
        headers: method === "GET" ? { range: "bytes=0-0" } : {},
      }, guard);
      clearTimeout(t);
      const cr = res.headers.get("content-range");
      const total = cr ? Number(cr.split("/")[1]) : Number(res.headers.get("content-length")) || 0;
      await res.body?.cancel().catch(() => {});
      if (res.ok || res.status === 206) return total > 0 ? total : null;
      // HEAD/Range مرفوض عند كثير من CDN (403/405) بينما GET الكامل يعمل:
      // الفحص استشاري فقط، والحكم للتنزيل الفعلي — لا نقتل التحميل هنا.
    } catch { /* استشاري: أي فشل يعني حجماً مجهولاً فقط */ }
    finally { if (t) clearTimeout(t); }
  }
  return null;
}

const EXT = { "video/mp4": ".mp4", "video/webm": ".webm", "audio/mpeg": ".mp3", "audio/mp4": ".m4a", "audio/ogg": ".ogg", "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };

/**
 * ينزّل ملفاً إلى مجلد مؤقت بأمان. يعيد {filepath,size,mime,url}.
 * onProgress(received,total) — تقدم حقيقي. signal للإلغاء.
 */
export async function safeDownload(url, {
  maxBytes = DEFAULT_MAX_BYTES, timeoutMs = 60000, attempts = 3,
  onProgress = null, signal = null, guard = {}, destDir = null, fetchImpl = null,
} = {}) {
  await assertPublicUrl(url, guard);
  const dir = destDir || path.resolve(__dirname, "..", "..", "tmp", "safe-downloads");
  fs.mkdirSync(dir, { recursive: true });
  const known = await probeSize(url, { signal, guard }).catch(() => null);
  if (known && known > maxBytes) throw new SafeDownloadError("too_large", ERR.too_large(Math.round(maxBytes / 1048576)));
  let lastErr;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (signal?.aborted) throw new SafeDownloadError("cancelled", ERR.cancelled);
    const filepath = path.join(dir, `dl-${crypto.randomUUID()}.part`);
    let timer = null;
    try {
      const ctrl = new AbortController();
      timer = setTimeout(() => ctrl.abort(new Error("timeout")), timeoutMs);
      const sig = signal ? AbortSignal.any([signal, ctrl.signal]) : ctrl.signal;
      const res = fetchImpl
        ? await fetchImpl(url, { signal: sig })
        : await fetchChecked(url, { signal: sig, headers: { "user-agent": "Mozilla/5.0 MusashiBot", accept: "*/*" } }, guard);
      if (!res.ok) { await res.body?.cancel().catch(() => {}); const e = new SafeDownloadError("http", ERR.http(res.status)); e.status = res.status; throw e; }
      const mime = (res.headers.get("content-type") || "application/octet-stream").split(";")[0].trim();
      if (/text\/html/.test(mime)) { await res.body?.cancel().catch(() => {}); throw new SafeDownloadError("html", ERR.html); }
      const total = Number(res.headers.get("content-length")) || known || 0;
      if (total > maxBytes) { await res.body?.cancel().catch(() => {}); throw new SafeDownloadError("too_large", ERR.too_large(Math.round(maxBytes / 1048576))); }
      let received = 0;
      const out = fs.createWriteStream(filepath);
      try {
        for await (const chunk of res.body) {
          clearTimeout(timer); timer = setTimeout(() => ctrl.abort(new Error("timeout")), timeoutMs);
          received += chunk.length;
          if (received > maxBytes) { ctrl.abort(); throw new SafeDownloadError("too_large", ERR.too_large(Math.round(maxBytes / 1048576))); }
          if (!out.write(chunk)) await new Promise((r) => out.once("drain", r));
          onProgress?.(received, total);
        }
      } finally { clearTimeout(timer); await new Promise((r) => out.end(r)); }
      if (received < 64) throw new SafeDownloadError("empty", ERR.empty);
      const fd = fs.openSync(filepath, "r"); const probe = Buffer.alloc(64);
      fs.readSync(fd, probe, 0, 64, 0); fs.closeSync(fd);
      if (/^\s*<(?:!doctype|html)/i.test(probe.toString("utf8"))) throw new SafeDownloadError("html", ERR.html);
      const finalPath = filepath.replace(/\.part$/, EXT[mime] || ".bin");
      fs.renameSync(filepath, finalPath);
      return { filepath: finalPath, size: received, mime, url };
    } catch (e) {
      if (timer) clearTimeout(timer);
      try { fs.unlinkSync(filepath); } catch {}
      if (signal?.aborted) throw new SafeDownloadError("cancelled", ERR.cancelled);
      lastErr = e instanceof SafeDownloadError ? e
        : new SafeDownloadError(/timeout|abort/i.test(e?.message || "") ? "timeout" : "network",
            /timeout|abort/i.test(e?.message || "") ? ERR.timeout : ERR.network);
      if (["too_large", "html", "blocked_host", "bad_url", "empty"].includes(lastErr.code)) throw lastErr;
      if (lastErr.code === "http" && lastErr.status && lastErr.status !== 429 && lastErr.status < 500) throw lastErr; // 403/404 لا تصلحها إعادة المحاولة
      if (attempt < attempts) await sleep(Math.min(8000, 600 * 2 ** attempt) + Math.random() * 300);
    }
  }
  throw lastErr;
}

export function cleanupDownload(filepath) { try { if (filepath) fs.unlinkSync(filepath); } catch {} }

/** اختيار أفضل صيغة ضمن الجودة/الحجم المطلوبين من قائمة مزوّد. */
export function pickFormat(formats = [], { kind = "video", quality = null, maxBytes = DEFAULT_MAX_BYTES } = {}) {
  const list = formats.filter((f) => f?.url && (kind === "audio" ? f.audioOnly || /audio|mp3|m4a/i.test(f.ext || f.mime || "") : !f.audioOnly));
  const q = quality ? parseInt(quality, 10) : null;
  const scored = list.map((f) => {
    const h = Number(f.height) || parseInt(f.quality, 10) || 0;
    const size = Number(f.size) || 0;
    let s = h;
    if (q && h > q) s -= (h - q) * 10;           // تجاوز الجودة المطلوبة يُعاقَب بشدة
    if (size && size > maxBytes) s -= 100000;      // فوق الحد: آخر خيار
    return { f, s };
  }).sort((a, b) => b.s - a.s);
  return scored[0]?.f || null;
}

/** ينظّف رابطاً ملصوقاً داخل نص: يقصّ علامات الترقيم والأقواس الختامية العربية/اللاتينية. */
export function cleanUrl(raw) {
  let u = String(raw || "").trim();
  u = u.replace(/^[<("']+/, "");
  while (/[.,;:!?؟،؛>)"'\]]$/.test(u)) {
    // قوس إغلاق متوازن داخل الرابط (ويكيبيديا مثلاً) يبقى.
    if (u.endsWith(")") && (u.match(/\(/g) || []).length >= (u.match(/\)/g) || []).length) break;
    u = u.slice(0, -1);
  }
  return u;
}

const HOST_SOURCES = [
  ["youtube", /(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be)$/],
  ["tiktok", /(^|\.)(tiktok\.com|douyin\.com)$/],
  ["instagram", /(^|\.)instagram\.com$/],
  ["facebook", /(^|\.)(facebook\.com|fb\.watch|fb\.me)$/],
  ["twitter", /(^|\.)(twitter\.com|x\.com)$/],
  ["threads", /(^|\.)threads\.(net|com)$/],
  ["spotify", /(^|\.)(open\.spotify\.com|spotify\.link)$/],
  ["mediafire", /(^|\.)mediafire\.com$/],
  ["reddit", /(^|\.)(reddit\.com|redd\.it)$/],
];
export function detectSource(url) {
  let u;
  try { u = new URL(cleanUrl(url)); } catch { return null; }
  if (!["http:", "https:"].includes(u.protocol)) return null;
  const host = u.hostname.toLowerCase();
  for (const [name, re] of HOST_SOURCES) {
    if (!re.test(host)) continue;
    if (name === "twitter" && !/^\/\w+\/status\/\d+/.test(u.pathname)) return null;
    return name;
  }
  if (/\.(?:mp4|mov|webm|mp3|m4a|ogg|opus|wav|jpg|jpeg|png|webp|gif|pdf|zip)(?:$)/i.test(u.pathname)) return "direct";
  return null;
}
export const SOURCE_LABELS = { youtube: "يوتيوب", tiktok: "تيك توك", instagram: "إنستغرام", facebook: "فيسبوك", twitter: "تويتر/X", threads: "ثريدز", spotify: "سبوتيفاي", mediafire: "ميديافاير", reddit: "ريديت", direct: "رابط مباشر" };
