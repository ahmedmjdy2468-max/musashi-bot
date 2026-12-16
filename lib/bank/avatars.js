/**
 * 🖼️ MUSASHI BOT · lib/bank/avatars.js
 * صور واتساب الشخصية لقائمة top — بالأسماء فقط وبلا أرقام أبدًا.
 * - الجلب عبر conn.profilePictureUrl(jid, "image") بمهلة، وتزامن محدود.
 * - كاش ذاكرة: نجاح 6 ساعات / فشل 30 دقيقة، وبحدّ حجم (الأقدم يخرج أولًا).
 * - لا يُقبل إلا رابط https لا يحتوي رقم الهاتف الكامل (containsFullPhone)،
 *   وإلا null فيعرض الواجهة حرفًا بديلًا. الـjid نفسه لا يغادر الخادم.
 * - avatarDataUri: نسخة مضمّنة لبطاقة SVG (sharp/librsvg لا يجلب https خارجيًا)،
 *   ولا تُجلب إلا من نطاقات واتساب وبحدّ حجم/مهلة.
 * conn قابل للحقن للاختبار؛ الافتراضي global.__musashiSock (يضبطه index.js).
 */
import { containsFullPhone } from "../../core/privacy.js";

export const AVATAR_TIMEOUT_MS = 2500;
export const AVATAR_TOTAL_TIMEOUT_MS = 4000;
export const AVATAR_OK_TTL_MS = 6 * 60 * 60 * 1000;
export const AVATAR_FAIL_TTL_MS = 30 * 60 * 1000;
export const AVATAR_CACHE_MAX = 500;
export const AVATAR_CONCURRENCY = 4;
export const AVATAR_MAX_BYTES = 512 * 1024;

const isUserJid = (jid) =>
  typeof jid === "string" && jid.includes("@") && !/@(g\.us|newsletter|broadcast)$/.test(jid);

/** رابط صورة آمن للعرض: https فقط، بلا بيانات دخول، وبلا رقم الهاتف الكامل (خامًا أو مرمّزًا). */
export function safeAvatarUrl(url, jid) {
  if (typeof url !== "string" || !url || url.length > 2048) return null;
  let parsed;
  try { parsed = new URL(url); } catch { return null; }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
  if (containsFullPhone(url, [jid])) return null;
  try {
    if (containsFullPhone(decodeURIComponent(url), [jid])) return null;
  } catch { return null; }
  return url;
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(null), ms); });
  // لا رفض غير مُعالج إن تأخرت العملية بعد المهلة
  const guarded = Promise.resolve(promise).catch(() => null);
  return Promise.race([guarded, timeout]).finally(() => clearTimeout(timer));
}

export function createAvatarService({
  conn = null,
  timeoutMs = AVATAR_TIMEOUT_MS,
  okTtlMs = AVATAR_OK_TTL_MS,
  failTtlMs = AVATAR_FAIL_TTL_MS,
  cacheMax = AVATAR_CACHE_MAX,
  concurrency = AVATAR_CONCURRENCY,
  now = () => Date.now(),
  fetchImpl = null,
  maxBytes = AVATAR_MAX_BYTES,
} = {}) {
  const cache = new Map(); // jid -> { url: string|null, expiresAt } (ترتيب الإدخال = الأقدم أولًا)
  const dataCache = new Map(); // jid -> { uri: string|null, expiresAt }
  const inflight = new Map(); // jid -> Promise<string|null>
  let active = 0;
  const queue = [];

  function cacheSet(map, key, value, ttl) {
    map.delete(key);
    map.set(key, { value, expiresAt: now() + ttl });
    while (map.size > cacheMax) map.delete(map.keys().next().value);
  }
  function cacheGet(map, key) {
    const hit = map.get(key);
    if (!hit) return undefined;
    if (hit.expiresAt <= now()) { map.delete(key); return undefined; }
    return hit.value;
  }

  function acquire() {
    if (active < concurrency) { active += 1; return Promise.resolve(); }
    return new Promise((resolve) => queue.push(resolve));
  }
  function release() {
    const next = queue.shift();
    if (next) next(); // الخانة تنتقل مباشرة للمنتظر التالي
    else active -= 1;
  }

  async function fetchUrl(jid, connOverride, perCallTimeoutMs) {
    const sock = connOverride ?? conn ?? global.__musashiSock;
    // بلا اتصال لا نخزّن فشلًا: قد يتصل البوت بعد لحظات فتظهر الصور فورًا.
    if (!sock || typeof sock.profilePictureUrl !== "function") return null;
    await acquire();
    try {
      const raw = await withTimeout(
        Promise.resolve().then(() => sock.profilePictureUrl(jid, "image")),
        perCallTimeoutMs,
      );
      const url = safeAvatarUrl(raw, jid);
      cacheSet(cache, jid, url, url ? okTtlMs : failTtlMs);
      return url;
    } finally {
      release();
    }
  }

  /** رابط صورة jid أو null — لا يرمي أبدًا. */
  async function getAvatarUrl(jid, { conn: connOverride, timeoutMs: t } = {}) {
    if (!isUserJid(jid)) return null;
    const hit = cacheGet(cache, jid);
    if (hit !== undefined) return hit;
    if (!inflight.has(jid)) {
      const p = fetchUrl(jid, connOverride, t ?? timeoutMs)
        .catch(() => null)
        .finally(() => inflight.delete(jid));
      inflight.set(jid, p);
    }
    return inflight.get(jid);
  }

  /**
   * خريطة jid -> url|null لمجموعة، بمهلة إجمالية لا تعلّق الطلب:
   * ما لم يصل قبل المهلة يعود null (والجلب يكمل في الخلفية فيملأ الكاش).
   */
  async function getAvatarUrls(jids, { conn: connOverride, timeoutMs: t, totalTimeoutMs = AVATAR_TOTAL_TIMEOUT_MS } = {}) {
    const unique = [...new Set((jids || []).filter(isUserJid))];
    const out = new Map(unique.map((jid) => [jid, null]));
    const all = Promise.all(unique.map(async (jid) => {
      out.set(jid, await getAvatarUrl(jid, { conn: connOverride, timeoutMs: t }));
    })).catch(() => {});
    await withTimeout(all, Math.max(0, totalTimeoutMs));
    return new Map(out); // لقطة — إكمال الخلفية لا يغيّر ما أُعيد
  }

  /**
   * صورة مضمّنة data URI لبطاقة SVG/واتساب. الجلب الخادمي من نطاقات
   * واتساب فقط (لا SSRF عبر رابط مُدخَل)، بنوع صورة وحجم ومهلة محدودة.
   */
  async function avatarDataUri(jid, { conn: connOverride, timeoutMs: t } = {}) {
    if (!isUserJid(jid)) return null;
    const hit = cacheGet(dataCache, jid);
    if (hit !== undefined) return hit;
    const url = await getAvatarUrl(jid, { conn: connOverride, timeoutMs: t });
    let uri = null;
    if (url) {
      try {
        const host = new URL(url).hostname;
        if (host === "whatsapp.net" || host.endsWith(".whatsapp.net")) {
          const doFetch = fetchImpl ?? globalThis.fetch;
          uri = await withTimeout((async () => {
            const res = await doFetch(url, { redirect: "error" });
            const type = String(res?.headers?.get?.("content-type") || "").split(";")[0].trim();
            const declared = Number(res?.headers?.get?.("content-length") || 0);
            if (!res?.ok || !/^image\/(jpeg|png|webp|gif)$/.test(type) || declared > maxBytes) return null;
            const buf = Buffer.from(await res.arrayBuffer());
            return buf.length && buf.length <= maxBytes
              ? `data:${type};base64,${buf.toString("base64")}` : null;
          })(), t ?? timeoutMs);
        }
      } catch { uri = null; }
    }
    cacheSet(dataCache, jid, uri, uri ? okTtlMs : failTtlMs);
    return uri;
  }

  /** خريطة jid -> data URI|null بمهلة إجمالية (لبطاقة «توب صورة»). */
  async function avatarDataUris(jids, { conn: connOverride, timeoutMs: t, totalTimeoutMs = 6000 } = {}) {
    const unique = [...new Set((jids || []).filter(isUserJid))];
    const out = new Map(unique.map((jid) => [jid, null]));
    const all = Promise.all(unique.map(async (jid) => {
      out.set(jid, await avatarDataUri(jid, { conn: connOverride, timeoutMs: t }));
    })).catch(() => {});
    await withTimeout(all, Math.max(0, totalTimeoutMs));
    return new Map(out);
  }

  return {
    getAvatarUrl,
    getAvatarUrls,
    avatarDataUri,
    avatarDataUris,
    clearCache: () => { cache.clear(); dataCache.clear(); },
    cacheSize: () => cache.size,
  };
}

const defaultService = createAvatarService();
export const getAvatarUrl = defaultService.getAvatarUrl;
export const getAvatarUrls = defaultService.getAvatarUrls;
export const avatarDataUri = defaultService.avatarDataUri;
export const avatarDataUris = defaultService.avatarDataUris;
export const clearAvatarCache = defaultService.clearCache;

export default defaultService;
