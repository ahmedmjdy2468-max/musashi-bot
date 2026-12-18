'use strict';
/*
 * طبقة طلبات مشتركة للباكند: كاش TTL + Rate Limit لكل مصدر +
 * Retry بتراجع أسي + مهلة لكل طلب.
 *
 * تُستخدم لفحص صحة المصادر، ولمحوّل كتالوج الموقع المرخّص،
 * ولأي محوّل مرخّص خارجي يُسجَّل لاحقًا.
 * لا يوجد هنا أي تجاوز حماية أو إعادة استخدام cookies/tokens.
 */

const cache = new Map();      // key -> { value, updatedAt }
const queues = new Map();     // sourceId -> Promise (طابور تسلسلي)
const lastStart = new Map();  // sourceId -> آخر وقت بدء طلب

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cacheGet(key, ttlMs) {
  const entry = cache.get(key);
  if (entry && Date.now() - entry.updatedAt < ttlMs) return entry;
  return null;
}

function cacheSet(key, value) {
  const entry = { value, updatedAt: Date.now() };
  cache.set(key, entry);
  return entry;
}

/* طابور لكل مصدر + حد أدنى بين بدايات الطلبات (Rate Limit). */
function enqueue(sourceId, minIntervalMs, task) {
  const prev = queues.get(sourceId) || Promise.resolve();
  const run = prev.then(async () => {
    const wait = Math.max(0, (lastStart.get(sourceId) || 0) + minIntervalMs - Date.now());
    if (wait > 0) await sleep(wait);
    lastStart.set(sourceId, Date.now());
    return task();
  });
  queues.set(sourceId, run.then(() => {}, () => {}));
  return run;
}

/*
 * إعادة محاولة بتراجع أسي: 500ms ثم 1000ms (+ اهتزاز بسيط).
 * تُعاد المحاولة عند أخطاء الشبكة/المهلة أو 5xx فقط، لا عند 4xx
 * (403 من حماية مثلًا نتيجة نهائية تُبلَّغ كما هي، لا تُقاوَم).
 */
async function withRetry(producer, attempts = 3) {
  let lastErr;
  for (let n = 1; n <= attempts; n++) {
    try {
      return await producer();
    } catch (err) {
      lastErr = err;
      const retryable = !err || !err.httpStatus || err.httpStatus >= 500;
      if (n >= attempts || !retryable) throw err;
      await sleep(500 * Math.pow(2, n - 1) + Math.random() * 200);
    }
  }
  throw lastErr;
}

/*
 * request(sourceId, cacheKey, producer, opts)
 * يعيد من الكاش إن كان حديثًا (إلا مع force)، وإلا ينفّذ عبر
 * الطابور والحد وإعادة المحاولة ثم يخزّن النتيجة مع تاريخ تحديثها.
 */
function withCacheMeta(value, cached, updatedAt) {
  /* النتائج قد تكون مصفوفة (بحث/فصول/صفحات) أو كائنًا (صحة/عمل) */
  const out = Array.isArray(value) ? value.slice() : { ...value };
  out.cached = cached;
  out.cacheUpdatedAt = updatedAt;
  return out;
}

async function request(sourceId, cacheKey, producer, opts = {}) {
  const ttlMs = opts.ttlMs != null ? opts.ttlMs : 5 * 60 * 1000;
  if (!opts.force) {
    const hit = cacheGet(cacheKey, ttlMs);
    if (hit) return withCacheMeta(hit.value, true, hit.updatedAt);
  }
  const value = await enqueue(sourceId, opts.minIntervalMs || 1500, () =>
    withRetry(producer, opts.attempts || 3)
  );
  const entry = cacheSet(cacheKey, value);
  return withCacheMeta(value, false, entry.updatedAt);
}

/* إبطال الكاش: كله، أو ما يبدأ ببادئة (مثل 'catalog:' بعد تعديل مشرف) */
function cacheClear(prefix) {
  if (!prefix) { cache.clear(); return; }
  for (const key of [...cache.keys()]) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}

/* fetch بمهلة، يعيد رمز الحالة فقط دون قراءة جسم المحتوى. */
async function fetchStatus(url, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { 'user-agent': 'MusashiMangaHealthCheck/1.0' },
    });
    if (res.body) {
      try { await res.body.cancel(); } catch (_) { /* تجاهل */ }
    }
    return res.status;
  } finally {
    clearTimeout(timer);
  }
}

/*
 * فحص API فعلي: لا يكفي رمز 200 — صفحات فحص البوت (Cloudflare
 * «One moment, please...») ترد 200 HTML فتبدو API شغالة وهي محجوبة.
 * نقرأ أول جزء من الجسم ونتحقق أنه JSON فعلي، ونكشف علامات التحدي.
 * لا تجاوز حماية هنا: التحدي يُبلَّغ protected كما هو.
 */
const CHALLENGE_MARKERS = [
  'one moment, please', 'attention required', 'cf-chl', 'challenge-platform',
  'just a moment', 'verify you are human',
];

function looksLikeChallenge(text) {
  const head = String(text || '').slice(0, 4000).toLowerCase();
  return CHALLENGE_MARKERS.some((m) => head.includes(m));
}

async function fetchApiProbe(url, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { 'user-agent': 'MusashiMangaHealthCheck/1.0', accept: 'application/json' },
    });
    const contentType = String(res.headers.get('content-type') || '').toLowerCase();
    let text = '';
    try { text = (await res.text()).slice(0, 8192); } catch (_) { /* جسم غير مقروء */ }
    let isJson = contentType.includes('json');
    if (!isJson && text) {
      try { JSON.parse(text); isJson = true; } catch (_) { isJson = false; }
    }
    return {
      status: res.status,
      contentType,
      isJson,
      challenge: looksLikeChallenge(text),
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { request, cacheGet, cacheSet, cacheClear, withRetry, enqueue, fetchStatus, fetchApiProbe, looksLikeChallenge, sleep };
