'use strict';
/*
 * كتالوج مصادر بعيد (SourceCatalog) — تعريفات JSON فقط.
 *
 * حدّ صارم غير قابل للتفاوض: هذا الملف لا يجلب محتوى مانجا من أي
 * موقع خارجي، ولا يحلّل HTML، ولا يمرّر Referer/Cookie/Authorization،
 * ولا يتجاوز Cloudflare. أنواع MAD/Them (Madara/MangaThemesia) وأي
 * sExt غير معروف تُعرَف للعرض وفحص الصحة فقط وترفض كل عمليات
 * المحتوى بسبب عربي واضح. المحتوى الوحيد المسموح هو كتالوج
 * الموقع المرخّص (sExt: "Licensed") عبر API الباكند نفسه.
 */
const dns = require('node:dns').promises;
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');

const SOURCE_FIELDS = ['id', 'name', 'baseUrl', 'sExt', 'headers', 'sorts',
  'sortUrls', 'listUrl', 'tagPrefix', 'genre', 'genreUrls', 'olds'];
const KNOWN_SEXT = ['MAD', 'Them', 'Licensed'];
const UNLICENSED_MSG =
  'مصدر خارجي غير مرخّص: التعريف معروف لفحص الصحة والعرض فقط، ' +
  'ولا يُجلب منه أي محتوى (لا كشط ولا تجاوز حماية). ' +
  'المحتوى المتاح من كتالوج موساشي المرخّص فقط.';
const SENSITIVE_HEADERS = ['referer', 'cookie', 'authorization',
  'proxy-authorization', 'x-api-key'];
const CATALOG_HOST = 'raw.githubusercontent.com';
const DEFAULT_TTL_MS = 6 * 60 * 60 * 1000; // 6 ساعات

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
function isStringArray(v) {
  return Array.isArray(v) && v.every((x) => typeof x === 'string');
}
/* إزالة أي ترويسات حساسة من تعريف المصدر قبل أي استخدام/عرض. */
function stripSensitiveHeaders(headers) {
  const out = {};
  if (!isPlainObject(headers)) return out;
  for (const [k, v] of Object.entries(headers)) {
    if (SENSITIVE_HEADERS.includes(String(k).toLowerCase())) continue;
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}
function isLocalhost(host) {
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}
/* baseUrl: HTTPS فقط، مع استثناء localhost للتطوير (نفس نمط المشروع). */
function validBaseUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  let u;
  try { u = new URL(value); } catch (_) { return null; }
  if (u.username || u.password) return null;
  if (u.protocol === 'https:') return u;
  if (u.protocol === 'http:' && isLocalhost(u.hostname)) return u;
  return null;
}
/*
 * تحقق مخطط دقيق: مصفوفة عناصر بالحقول الأحد عشر بالضبط.
 * العنصر غير الصالح يُتخطى مع تشخيص، والمعرّف المكرر يُتخطى ويُبلَّغ.
 * sExt غير المعروف: يُعرَف كـ«غير مرخّص» (لا يُرفض التعريف) حتى
 * يظهر في القائمة بحالة واضحة، ويرفض المحتوى مثل MAD/Them.
 */
function validateSources(input) {
  const diagnostics = [];
  const sources = [];
  if (!Array.isArray(input)) {
    return { sources, diagnostics: [{ index: -1, id: null,
      errors: ['الجذر يجب أن يكون مصفوفة JSON من تعريفات المصادر.'] }] };
  }
  const seen = new Set();
  input.forEach((item, index) => {
    const errors = [];
    const id = isPlainObject(item) && typeof item.id === 'string'
      ? item.id : null;
    if (!isPlainObject(item)) {
      diagnostics.push({ index, id, errors: ['العنصر يجب أن يكون كائنًا.'] });
      return;
    }
    for (const f of SOURCE_FIELDS) {
      if (!(f in item)) errors.push('الحقل المطلوب مفقود: ' + f);
    }
    for (const k of Object.keys(item)) {
      if (!SOURCE_FIELDS.includes(k)) errors.push('حقل غير معروف: ' + k);
    }
    if (typeof item.id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(item.id || '')) {
      errors.push('id يجب أن يكون نصًا (حروف/أرقام/-/_ حتى 64).');
    }
    if (typeof item.name !== 'string' || !item.name.trim() || item.name.length > 120) {
      errors.push('name يجب أن يكون نصًا غير فارغ (حتى 120 حرفًا).');
    }
    const base = validBaseUrl(item.baseUrl);
    if (!base) errors.push('baseUrl يجب أن يكون رابط HTTPS صالحًا (أو http://localhost للتطوير).');
    if (typeof item.sExt !== 'string' || !item.sExt.trim()) {
      errors.push('sExt يجب أن يكون نصًا غير فارغ.');
    }
    if (!isPlainObject(item.headers) ||
        !Object.values(item.headers || {}).every((v) => typeof v === 'string')) {
      errors.push('headers يجب أن يكون كائنًا قيمه نصوص.');
    }
    for (const f of ['sorts', 'sortUrls', 'genre', 'genreUrls', 'olds']) {
      if (!isStringArray(item[f])) errors.push(f + ' يجب أن يكون مصفوفة نصوص.');
    }
    if (isStringArray(item.sorts) && isStringArray(item.sortUrls) &&
        item.sorts.length !== item.sortUrls.length) {
      errors.push('sorts وsortUrls يجب أن يتساوى طولاهما (أزواج مرتبطة).');
    }
    if (isStringArray(item.genre) && isStringArray(item.genreUrls) &&
        item.genre.length !== item.genreUrls.length) {
      errors.push('genre وgenreUrls يجب أن يتساوى طولاهما (أزواج مرتبطة).');
    }
    if (typeof item.listUrl !== 'string') errors.push('listUrl يجب أن يكون نصًا.');
    if (typeof item.tagPrefix !== 'string') errors.push('tagPrefix يجب أن يكون نصًا.');
    if (isStringArray(item.olds)) {
      for (const old of item.olds) {
        if (!validBaseUrl(old)) {
          errors.push('olds يحتوي رابطًا غير HTTPS صالح: ' + old);
          break;
        }
      }
    }
    if (errors.length) { diagnostics.push({ index, id, errors }); return; }
    if (seen.has(item.id)) {
      diagnostics.push({ index, id, errors: ['معرّف مكرر — تُخطّي هذا التعريف: ' + item.id] });
      return;
    }
    seen.add(item.id);
    const licensed = item.sExt === 'Licensed';
    sources.push({
      id: item.id, name: item.name.trim(),
      baseUrl: base.href.replace(/\/+$/, ''),
      sExt: item.sExt,
      headers: stripSensitiveHeaders(item.headers),
      sorts: item.sorts.slice(), sortUrls: item.sortUrls.slice(),
      listUrl: item.listUrl, tagPrefix: item.tagPrefix,
      genre: item.genre.slice(), genreUrls: item.genreUrls.slice(),
      olds: item.olds.map((o) => validBaseUrl(o).href.replace(/\/+$/, '')),
      licensed,
      recognized: KNOWN_SEXT.includes(item.sExt),
      contentAllowed: licensed,
      reason: licensed ? null : UNLICENSED_MSG,
    });
  });
  return { sources, diagnostics };
}

/* رابط الكتالوج البعيد: HTTPS على raw.githubusercontent.com فقط. */
function validateCatalogUrl(value) {
  if (typeof value !== 'string' || !value.trim()) {
    return { ok: false, error: 'رابط كتالوج المصادر فارغ.' };
  }
  let u;
  try { u = new URL(value.trim()); } catch (_) {
    return { ok: false, error: 'رابط كتالوج المصادر غير صالح.' };
  }
  if (u.protocol !== 'https:' || u.hostname !== CATALOG_HOST ||
      u.username || u.password) {
    return { ok: false,
      error: 'رابط الكتالوج يجب أن يكون HTTPS على raw.githubusercontent.com فقط.' };
  }
  return { ok: true, url: u.href };
}

/* مطابقة baseUrl/olds للتعرّف فقط — لا تُستخدم لجلب أي محتوى. */
function matchSourceUrl(sources, rawUrl) {
  let u;
  try { u = new URL(String(rawUrl || '')); } catch (_) { return null; }
  const host = u.hostname.toLowerCase();
  for (const s of sources || []) {
    const candidates = [s.baseUrl].concat(s.olds || []);
    for (const c of candidates) {
      try {
        if (new URL(c).hostname.toLowerCase() === host) {
          return { source: s, matched: c === s.baseUrl ? 'baseUrl' : 'olds' };
        }
      } catch (_) { /* تجاهل */ }
    }
  }
  return null;
}

/* ---------- حماية SSRF لفحص الصحة ---------- */
function isPrivateIpv4Parts([a, b, c]) {
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19)) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113) ||
    a >= 224;
}
function parseIpv6(ip) {
  let v = String(ip).toLowerCase().split('%')[0];
  if (v.includes('.')) {
    const cut = v.lastIndexOf(':');
    const tail = v.slice(cut + 1);
    if (!net.isIPv4(tail)) return null;
    const [a, b, c, d] = tail.split('.').map(Number);
    v = v.slice(0, cut) + ':' + ((a << 8) | b).toString(16) + ':' +
      ((c << 8) | d).toString(16);
  }
  const halves = v.split('::');
  if (halves.length > 2) return null;
  const parse = (part) => part === '' ? [] : part.split(':')
    .map((h) => /^[0-9a-f]{1,4}$/.test(h) ? parseInt(h, 16) : NaN);
  const head = parse(halves[0]);
  const tail = halves.length === 2 ? parse(halves[1]) : [];
  if ([...head, ...tail].some(Number.isNaN)) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;
  if (head.length + tail.length >= 8) return null;
  return [...head, ...Array(8 - head.length - tail.length).fill(0), ...tail];
}
/* كامل: ::ffff:7f00:1 و::7f00:1 وNAT64/6to4/Teredo بالـIPv4 المضمّن،
   والعامة فقط داخل 2000::/3 (نفس حكم lib/downloads/safeDownload). */
function isPrivateIp(ip) {
  const clean = String(ip || '').trim().toLowerCase()
    .replace(/^\[|\]$/g, '').split('%')[0];
  if (!net.isIP(clean)) return true; // غير معروف = محظور احتياطًا
  if (net.isIPv4(clean)) return isPrivateIpv4Parts(clean.split('.').map(Number));
  const g = parseIpv6(clean);
  if (!g) return true;
  const embedded = [g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff];
  if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0xffff || g[5] === 0))
    return isPrivateIpv4Parts(embedded);
  if (g[0] === 0x0064 && g[1] === 0xff9b && g[2] === 0x0001) return true;
  if (g[0] === 0x0064 && g[1] === 0xff9b) return isPrivateIpv4Parts(embedded);
  if (g[0] === 0x2002)
    return isPrivateIpv4Parts([g[1] >> 8, g[1] & 0xff, g[2] >> 8, g[2] & 0xff]);
  if (g[0] === 0x2001 && g[1] === 0x0000)
    return isPrivateIpv4Parts([g[2] >> 8, g[2] & 0xff, g[3] >> 8, g[3] & 0xff]);
  if ((g[0] & 0xe000) !== 0x2000) return true;
  if (g[0] === 0x2001 && (g[1] === 0x0db8 || g[1] === 0x0002 ||
      (g[1] & 0xfff0) === 0x0020)) return true;
  if (g[0] === 0x3fff && (g[1] & 0xf000) === 0) return true;
  if (g[0] === 0x5f00) return true;
  return false;
}
async function assertPublicHost(rawHostname, lookup) {
  const hostname = String(rawHostname || '').toLowerCase()
    .replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (isLocalhost(hostname) || hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw Object.assign(new Error('مضيف خاص/محلي محظور لفحص الصحة.'),
      { code: 'ssrf_blocked' });
  }
  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw Object.assign(new Error('عنوان IP خاص محظور لفحص الصحة.'),
        { code: 'ssrf_blocked' });
    }
    return;
  }
  const records = await (lookup || ((h) => dns.lookup(h, { all: true })))(hostname);
  const list = Array.isArray(records) ? records : [records];
  if (!list.length || list.some((r) => isPrivateIp(r.address || r))) {
    throw Object.assign(new Error('المضيف يحلّ إلى عنوان خاص — محظور.'),
      { code: 'ssrf_blocked' });
  }
}
/*
 * فحص صحة فقط: GET لجذر baseUrl المعرّف في الكتالوج، بمهلة،
 * وتحويلات يدوية (حتى 3) يُعاد فحص كل وجهة ضد SSRF، وبلا أي
 * ترويسات من التعريف (حساسة أو غيرها) — User-Agent فحص فقط.
 * يعيد رمز الحالة فقط؛ لا يقرأ جسم المحتوى ولا يحلّله.
 */
async function probeHealth(def, opts = {}) {
  const fetchImpl = opts.fetchImpl || fetch;
  const timeoutMs = opts.timeoutMs || 8000;
  const start = Date.now();
  let url = def.baseUrl;
  for (let hop = 0; hop <= 3; hop++) {
    const u = new URL(url);
    if (u.protocol !== 'https:' && !isLocalhost(u.hostname)) {
      return healthResult(def, 'down', null, start, 'رابط غير HTTPS.');
    }
    try { await assertPublicHost(u.hostname, opts.lookup); }
    catch (e) {
      return healthResult(def, 'down', null, start, e.message);
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res;
    try {
      res = await fetchImpl(url, {
        method: 'GET', redirect: 'manual', signal: ctrl.signal,
        headers: { 'user-agent': 'MusashiMangaHealthCheck/1.0' },
      });
    } catch (e) {
      clearTimeout(timer);
      const err = new Error('تعذّر الاتصال: ' + (e && e.message || 'شبكة'));
      err.retryable = true;
      throw err;
    }
    clearTimeout(timer);
    if (res.body && res.body.cancel) { try { await res.body.cancel(); } catch (_) {} }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers && res.headers.get
        ? res.headers.get('location') : null;
      if (!loc || hop === 3) {
        return healthResult(def, 'partial', res.status, start,
          'تحويل بلا وجهة صالحة أو تجاوز حد التحويلات.');
      }
      url = new URL(loc, url).href; // تُفحص الوجهة في اللفة التالية
      continue;
    }
    if (res.status === 403 || res.status === 429) {
      return healthResult(def, 'protected', res.status, start,
        'الحماية ترد ' + res.status + '؛ تُبلَّغ الحالة كما هي دون تجاوز.');
    }
    if (res.status >= 500) {
      const err = new Error('http ' + res.status);
      err.httpStatus = res.status; err.retryable = true;
      throw err;
    }
    if (res.status >= 200 && res.status < 300) {
      return healthResult(def, def.licensed ? 'working' : 'partial',
        res.status, start, def.licensed
          ? 'كتالوج موساشي المرخّص يرد.'
          : 'الموقع يرد؛ فحص صحة فقط بلا محتوى مرخّص.');
    }
    return healthResult(def, 'down', res.status, start,
      'الموقع يرد ' + res.status + '.');
  }
  return healthResult(def, 'down', null, start, 'تجاوز حد التحويلات.');
}
function healthResult(def, status, httpStatus, start, detail) {
  return {
    id: def.id, name: def.name, sExt: def.sExt,
    ok: status === 'working' || status === 'partial',
    status, httpStatus: httpStatus || null,
    responseMs: Date.now() - start, lastChecked: Date.now(),
    licensed: !!def.licensed, contentAllowed: !!def.licensed,
    reason: def.licensed ? null : UNLICENSED_MSG, detail,
  };
}
const STATUS_AR = { working: 'يعمل', partial: 'جزئي',
  down: 'متوقف', protected: 'محمي' };

/* ---------- واجهة المحلّل (Parser) ---------- */
function unlicensedParser(def) {
  const reject = () => Promise.reject(Object.assign(
    new Error(UNLICENSED_MSG),
    { code: 'unlicensed_source', httpStatus: 501, sourceId: def.id }));
  return {
    id: def.id, name: def.name, sExt: def.sExt, licensed: false,
    search: reject, popular: reject, latest: reject,
    details: reject, chapters: reject, pageImage: reject,
  };
}
/* محلّل الكتالوج المرخّص فوق محوّل كتالوج الموقع نفسه. */
function licensedCatalogParser(catalogAdapter) {
  return {
    id: 'catalog', name: 'كتالوج موساشي المرخّص', sExt: 'Licensed',
    licensed: true,
    search: (query, page) => catalogAdapter.search(query || '',
      { page: page || 1 }),
    popular: (page) => catalogAdapter.search('', { page: page || 1, sort: 'chapters' }),
    latest: (page) => catalogAdapter.search('', { page: page || 1, sort: 'updated' }),
    details: (idOrUrl) => catalogAdapter.getManga(idOrUrl),
    chapters: (idOrUrl) => catalogAdapter.getChapters(idOrUrl),
    pageImage: (chapterIdOrUrl) => catalogAdapter.getPages(chapterIdOrUrl),
  };
}
function parserFor(def, catalogAdapter) {
  if (def && def.licensed && catalogAdapter) {
    return licensedCatalogParser(catalogAdapter);
  }
  return unlicensedParser(def || { id: 'unknown', name: 'غير معروف', sExt: '?' });
}

/* تعريفات افتراضية مدمجة (sources.arabic.json بجانب manga-site):
   تظهر وتُفحص صحتها بلا رابط بعيد. رابط صريح أو SOURCE_CATALOG_URL
   يتجاوزها. نفس حد المحتوى: Licensed فقط. */
function loadDefaultSources(file) {
  const target = file || path.join(__dirname, '..', '..',
    'sources.arabic.json');
  try {
    const raw = JSON.parse(fs.readFileSync(target, 'utf8'));
    return validateSources(raw);
  } catch (_) {
    return { sources: [], diagnostics: [] };
  }
}

/* ---------- كتالوج بعيد مع كاش TTL + إعادة محاولة + احتياط ---------- */
function createRemoteCatalog(opts = {}) {
  const fetchImpl = opts.fetchImpl || fetch;
  const now = opts.now || Date.now;
  const sleep = opts.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const ttlMs = opts.ttlMs != null ? opts.ttlMs : DEFAULT_TTL_MS;
  const defaults = opts.defaultSources
    ? validateSources(opts.defaultSources)
    : (opts.noDefaults ? { sources: [], diagnostics: [] }
      : loadDefaultSources(opts.defaultSourcesFile));
  let cache = null; // {url, sources, diagnostics, fetchedAt}
  async function fetchOnce(url) {
    const res = await fetchImpl(url, {
      method: 'GET', redirect: 'manual',
      headers: { 'user-agent': 'MusashiSourceCatalog/1.0',
        accept: 'application/json' },
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers && res.headers.get
        ? res.headers.get('location') : null;
      const check = loc ? validateCatalogUrl(new URL(loc, url).href) : { ok: false };
      if (!check.ok) {
        throw Object.assign(new Error('تحويل الكتالوج خارج raw.githubusercontent.com مرفوض.'),
          { httpStatus: 503 });
      }
      return fetchOnce(check.url);
    }
    if (!res.ok) {
      throw Object.assign(new Error('http ' + res.status),
        { httpStatus: res.status });
    }
    return res.json();
  }
  async function refresh(url, force) {
    if (!url) {
      return { url: null, sources: defaults.sources,
        diagnostics: defaults.diagnostics, fetchedAt: null,
        cached: false, stale: false, isDefault: true };
    }
    const check = validateCatalogUrl(url);
    if (!check.ok) throw Object.assign(new Error(check.error),
      { httpStatus: 400, code: 'invalid_catalog_url' });
    if (!force && cache && cache.url === check.url &&
        now() - cache.fetchedAt < ttlMs) {
      return { ...cache, cached: true, stale: false };
    }
    let lastErr;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const raw = await fetchOnce(check.url);
        const { sources, diagnostics } = validateSources(raw);
        cache = { url: check.url, sources, diagnostics, fetchedAt: now() };
        return { ...cache, cached: false, stale: false };
      } catch (e) {
        lastErr = e;
        const retryable = !e.httpStatus || e.httpStatus >= 500;
        if (!retryable || attempt === 3) break; // لا إعادة عند 4xx
        await sleep(500 * Math.pow(2, attempt - 1));
      }
    }
    if (cache && cache.url === check.url) {
      return { ...cache, cached: true, stale: true,
        error: String(lastErr && lastErr.message || lastErr) };
    }
    throw lastErr;
  }
  return {
    refresh,
    listSources: () => (cache ? cache.sources.slice()
      : defaults.sources.slice()),
    getSource: (id) => (cache
      ? cache.sources.find((s) => s.id === id) || null
      : defaults.sources.find((s) => s.id === id) || null),
    state: () => cache
      ? { url: cache.url, fetchedAt: cache.fetchedAt,
          count: cache.sources.length, diagnostics: cache.diagnostics,
          ttlMs, fresh: now() - cache.fetchedAt < ttlMs, isDefault: false }
      : { url: null, fetchedAt: null, count: defaults.sources.length,
          diagnostics: defaults.diagnostics, ttlMs, fresh: false,
          isDefault: true },
    _setCacheForTest(c) { cache = c; },
  };
}

module.exports = {
  SOURCE_FIELDS, KNOWN_SEXT, UNLICENSED_MSG, STATUS_AR, DEFAULT_TTL_MS,
  validateSources, validateCatalogUrl, matchSourceUrl,
  stripSensitiveHeaders, isPrivateIp, assertPublicHost, probeHealth,
  unlicensedParser, licensedCatalogParser, parserFor, createRemoteCatalog,
  loadDefaultSources,
};
