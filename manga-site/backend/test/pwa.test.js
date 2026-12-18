'use strict';
/* اختبارات المرحلة 4: PWA + تحميل دون إنترنت + Web Push + مشاركة.
 * قواعد وملفات وسيرفرات محلية مؤقتة فقط — لا تُمس بيانات الإنتاج.
 * التشغيل: npm test (من مجلد backend) */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');
const crypto = require('node:crypto');

process.env.ADMIN_EMAIL = 'pwa-owner@example.com';
process.env.NODE_ENV = 'test';
delete process.env.VAPID_PUBLIC_KEY;
delete process.env.VAPID_PRIVATE_KEY;
delete process.env.SMTP_HOST;

const { createApp } = require('../app');
const pushLib = require('../lib/push');

const SITE_DIR = path.join(__dirname, '..', '..');
const html = fs.readFileSync(path.join(SITE_DIR, 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];

/* ---------- أدوات واجهة (نفس بدائل frontend.test.js) ---------- */
function makeElement() {
  return {
    innerHTML: '', textContent: '', className: '', value: '',
    style: {}, children: [], dataset: {},
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); },
      remove(c) { this._set.delete(c); },
      toggle(c, force) { if (force) this._set.add(c); else this._set.delete(c); },
      contains(c) { return this._set.has(c); },
    },
    setAttribute() {}, getAttribute() { return null; },
    querySelector() { return makeElement(); },
    querySelectorAll() { return []; },
    appendChild() {}, remove() {}, focus() {}, blur() {}, click() {},
    addEventListener() {}, removeEventListener() {},
    scrollTo() {}, setPointerCapture() {},
    closest() { return null; }, scrollIntoView() {},
  };
}
function loadFrontend(seedStorage, fetchImpl, extra) {
  const storage = new Map(Object.entries(seedStorage || {}));
  const elements = new Map();
  const documentStub = {
    body: makeElement(),
    documentElement: { style: { setProperty() {} }, lang: 'ar', dir: 'rtl' },
    title: '', activeElement: null,
    querySelector(sel) {
      if (!elements.has(sel)) elements.set(sel, makeElement());
      return elements.get(sel);
    },
    querySelectorAll() { return []; },
    createElement() { return makeElement(); },
    addEventListener() {},
  };
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    Promise, JSON, Math, Date, Object, Array, String, Number, Boolean,
    RegExp, Error, Map, Set, Uint8Array, Uint32Array, Blob, URL,
    AbortController, performance, crypto: crypto.webcrypto,
    navigator: { language: 'ar' },
    location: { hash: '', hostname: 'example.com',
      href: 'https://example.com/index.html', protocol: 'https:' },
    history: { pushState() {}, replaceState() {}, back() {}, forward() {} },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
    },
    document: documentStub,
    fetch: fetchImpl || (() => Promise.reject(new Error('offline in test'))),
    Image: class { set src(v) { this._src = v; } get src() { return this._src; } },
    FileReader: class {},
    alert() {},
  };
  Object.assign(sandbox, extra || {});
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.scrollTo = () => {};
  sandbox.addEventListener = () => {};
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox, { filename: 'index.html-script.js' });
  sandbox.stopTimers();
  return sandbox;
}

/* ---------- PWA: مانيفست وأيقونات وmeta ---------- */
test('مانيفست صالح RTL وأيقونات PNG حقيقية بمقاساتها', () => {
  const manifest = JSON.parse(fs.readFileSync(
    path.join(SITE_DIR, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.dir, 'rtl');
  assert.equal(manifest.lang, 'ar');
  assert.ok(manifest.name.includes('Musashi'));
  assert.ok(manifest.description.length > 20);
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.start_url.includes('index.html'));
  assert.equal(manifest.theme_color, '#000000');
  const bySize = {};
  for (const icon of manifest.icons) {
    const file = path.join(SITE_DIR, icon.src);
    assert.ok(fs.existsSync(file), 'أيقونة مفقودة: ' + icon.src);
    const buf = fs.readFileSync(file);
    assert.equal(buf.subarray(1, 4).toString(), 'PNG');
    const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
    assert.equal(icon.sizes, w + 'x' + h, 'مقاس معلن غير فعلي: ' + icon.src);
    assert.ok(buf.length > 500, 'أيقونة شبه فارغة: ' + icon.src);
    bySize[icon.sizes + ':' + icon.purpose] = icon.src;
  }
  assert.ok(bySize['192x192:any'], 'أيقونة 192 مطلوبة للتثبيت');
  assert.ok(bySize['512x512:any'], 'أيقونة 512 مطلوبة للتثبيت');
  assert.ok(bySize['512x512:maskable'], 'أيقونة maskable موجودة');
  for (const name of ['favicon-32.png', 'favicon-16.png',
                      'apple-touch-icon.png']) {
    assert.ok(fs.existsSync(path.join(SITE_DIR, 'icons', name)), name);
  }
  /* meta/OG/favicon حقيقي لا data: */
  assert.ok(html.includes('rel="manifest" href="manifest.webmanifest"'));
  assert.ok(html.includes('name="description"'));
  assert.ok(html.includes('property="og:title"'));
  assert.ok(html.includes('property="og:image" content="assets/musashi-og.jpg"'));
  assert.ok(html.includes('rel="icon" type="image/png" sizes="32x32" ' +
    'href="icons/favicon-32.png"'));
  assert.ok(!html.includes('rel="icon" href="data:,"'));
  assert.ok(html.includes("worker-src 'self'"));
});

/* ---------- Service Worker: محاكاة آلية ---------- */
function loadServiceWorker(fetchImpl) {
  const handlers = {};
  const cachesStore = new Map();
  function makeCache(name) {
    if (!cachesStore.has(name)) cachesStore.set(name, new Map());
    const map = cachesStore.get(name);
    return {
      add: async (url) => { map.set(String(url), { url: String(url) }); },
      put: async (req, res) => {
        map.set(typeof req === 'string' ? req : req.url, res); },
      match: async (req) => map.get(
        typeof req === 'string' ? req : req.url),
    };
  }
  const notifications = [];
  const opened = [];
  const self = {
    location: { origin: 'https://example.com' },
    registration: {
      scope: 'https://example.com/',
      showNotification: async (title, options) => {
        notifications.push({ title, options }); },
      pushManager: { subscribe: async () => ({}) },
    },
    clients: {
      claim: async () => {},
      matchAll: async () => [],
      openWindow: async (url) => { opened.push(url); },
    },
    skipWaiting: () => { self._skipped = true; },
    addEventListener: (name, fn) => { handlers[name] = fn; },
  };
  const sandbox = {
    self, console, URL, Promise, Response, JSON,
    fetch: fetchImpl,
    caches: {
      open: async (name) => makeCache(name),
      keys: async () => [...cachesStore.keys()],
      delete: async (name) => cachesStore.delete(name),
      match: async (req) => {
        for (const cache of cachesStore.values()) {
          const hit = cache.get(typeof req === 'string' ? req : req.url);
          if (hit) return hit;
        }
        return undefined;
      },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(
    fs.readFileSync(path.join(SITE_DIR, 'sw.js'), 'utf8'), sandbox);
  return { handlers, cachesStore, notifications, opened, self };
}
function swEvent(extra) {
  return Object.assign({
    _waited: null, _responded: null,
    waitUntil(p) { this._waited = p; },
    respondWith(p) { this._responded = p; },
  }, extra || {});
}

test('SW: تثبيت هيكل + تنظيف كاش قديم + تحديث آمن', async () => {
  const sw = loadServiceWorker(async () => { throw new Error('offline'); });
  sw.cachesStore.set('regressor-shell-v0.1', new Map());
  const install = swEvent();
  sw.handlers.install(install);
  await install._waited;
  const names = [...sw.cachesStore.keys()];
  const shell = names.find((n) => n.startsWith('regressor-shell-') &&
    n !== 'regressor-shell-v0.1');
  assert.ok(shell, 'كاش هيكل مرقّم النسخة');
  const assets = [...sw.cachesStore.get(shell).keys()];
  for (const a of ['./index.html', './manifest.webmanifest',
                   './icons/icon-192.png', './icons/icon-512.png']) {
    assert.ok(assets.includes(a), 'هيكل ناقص: ' + a);
  }
  const activate = swEvent();
  sw.handlers.activate(activate);
  await activate._waited;
  assert.ok(!sw.cachesStore.has('regressor-shell-v0.1'),
    'الكاش القديم حُذف');
  assert.ok(sw.self._skipped,
    'skipWaiting تلقائيًا عند التثبيت (تحديث فوري مقصود — لا انتظار بانر)');
  sw.handlers.message({ data: { type: 'SKIP_WAITING' } });
  assert.ok(sw.self._skipped, 'SKIP_WAITING بالرسالة يبقى يعمل أيضًا');
});

test('SW: API/مصادقة/POST لا تُخزَّن، وتنقّل دون إنترنت من الهيكل', async () => {
  const sw = loadServiceWorker(async () => { throw new Error('offline'); });
  const install = swEvent();
  sw.handlers.install(install);
  await install._waited;
  function req(url, opts) {
    return Object.assign({
      url, method: 'GET', mode: 'cors',
      headers: { get: () => null },
    }, opts || {});
  }
  for (const [label, r] of [
    ['api', req('https://example.com/api/catalog/works')],
    ['uploads', req('https://example.com/uploads/x.png')],
    ['post', req('https://example.com/index.html', { method: 'POST' })],
    ['auth', req('https://example.com/icons/icon-192.png', {
      headers: { get: (h) => (h === 'authorization' ? 'Bearer x' : null) },
    })],
    ['cross-origin', req('https://other.example/icons/icon-192.png')],
  ]) {
    const ev = swEvent({ request: r });
    sw.handlers.fetch(ev);
    assert.equal(ev._responded, null, label + ': يجب أن يمر للشبكة فقط');
  }
  const nav = swEvent({
    request: req('https://example.com/app', { mode: 'navigate' }) });
  sw.handlers.fetch(nav);
  const res = await nav._responded;
  assert.ok(res, 'تنقّل دون إنترنت يقدّم الهيكل المخزّن');
  const icon = swEvent({
    request: req('https://example.com/icons/icon-192.png') });
  sw.handlers.fetch(icon);
  assert.ok(icon._responded, 'الأيقونة stale-while-revalidate');
  await icon._responded;
});

test('SW: Push يعرض إشعارًا والنقر يفتح العمل', async () => {
  const sw = loadServiceWorker(async () => { throw new Error('offline'); });
  const push = swEvent({
    data: { json: () => ({
      title: 'فصل جديد', body: 'Alpha — الفصل 7',
      url: './index.html#/work/alpha' }) },
  });
  sw.handlers.push(push);
  await push._waited;
  assert.equal(sw.notifications.length, 1);
  assert.equal(sw.notifications[0].title, 'فصل جديد');
  assert.ok(sw.notifications[0].options.body.includes('الفصل 7'));
  const click = swEvent({
    notification: {
      close() {}, data: { url: './index.html#/work/alpha' } },
  });
  sw.handlers.notificationclick(click);
  await click._waited;
  assert.deepEqual(sw.opened, ['https://example.com/index.html#/work/alpha']);
});

/* ---------- باكند: أصول PWA + Push ---------- */
let server, base, tmpDir, adminToken;
const pushKeys = pushLib.generateVapidKeys();
const sentPushes = [];
let pushFetchStatus = 201;

function makeReceiver() {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    ecdh,
    subscription: {
      endpoint: 'https://push.example.com/sub/' +
        crypto.randomBytes(6).toString('hex'),
      keys: {
        p256dh: ecdh.getPublicKey().toString('base64url'),
        auth: crypto.randomBytes(16).toString('base64url'),
      },
    },
  };
}
function decryptPush(receiver, body) {
  const salt = body.subarray(0, 16);
  const senderPub = body.subarray(21, 86);
  const ciphertext = body.subarray(86);
  const shared = receiver.ecdh.computeSecret(senderPub);
  const receiverPub = Buffer.from(
    receiver.subscription.keys.p256dh, 'base64url');
  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0'), receiverPub, senderPub]);
  const ikm = pushLib._internals.hkdfExpand(
    pushLib._internals.hkdfExtract(
      Buffer.from(receiver.subscription.keys.auth, 'base64url'), shared),
    keyInfo, 32);
  const prk = pushLib._internals.hkdfExtract(salt, ikm);
  const cek = pushLib._internals.hkdfExpand(
    prk, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = pushLib._internals.hkdfExpand(
    prk, Buffer.from('Content-Encoding: nonce\0'), 12);
  const decipher = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
  const plain = Buffer.concat([
    decipher.update(ciphertext.subarray(0, ciphertext.length - 16)),
    decipher.final(),
  ]);
  assert.equal(plain[plain.length - 1], 0x02, 'فاصل الحشو RFC 8291');
  return JSON.parse(plain.subarray(0, plain.length - 1).toString('utf8'));
}

async function req(method, url, body, token, raw) {
  const res = await fetch(base + url, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: 'Bearer ' + token } : {}),
    },
    body: body == null ? undefined : JSON.stringify(body),
  });
  if (raw) return { status: res.status, headers: res.headers,
    buffer: Buffer.from(await res.arrayBuffer()) };
  let json = null;
  try { json = await res.json(); } catch (e) { /* بلا جسم */ }
  return { status: res.status, json, headers: res.headers };
}

before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manga-pwa-test-'));
  const app = createApp({
    dbPath: path.join(tmpDir, 'test.db'),
    uploadsDir: path.join(tmpDir, 'uploads'),
    push: {
      publicKey: pushKeys.publicKey,
      privateKey: pushKeys.privateKey,
      subject: 'mailto:pwa-owner@example.com',
      fetchImpl: async (endpoint, opts) => {
        sentPushes.push({ endpoint, opts });
        return { status: pushFetchStatus };
      },
    },
  });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = 'http://127.0.0.1:' + server.address().port;
  const admin = await req('POST', '/api/auth/register', {
    email: 'pwa-owner@example.com', username: 'pwaowner',
    password: 'secret-pass-1', gender: 'male', birth: '1990-01-01',
  });
  assert.equal(admin.json.user.role, 'admin');
  const adminVerified = await req('POST', '/api/auth/verify-email',
    { email: 'pwa-owner@example.com', code: admin.json.devCode });
  adminToken = adminVerified.json.token;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('الباكند يقدّم manifest/SW/أيقونات بترويسات صحيحة', async () => {
  const manifest = await req('GET', '/manifest.webmanifest', null, null, true);
  assert.equal(manifest.status, 200);
  assert.match(manifest.headers.get('content-type'),
    /application\/manifest\+json/);
  assert.equal(JSON.parse(manifest.buffer.toString()).dir, 'rtl');
  const sw = await req('GET', '/sw.js', null, null, true);
  assert.equal(sw.status, 200);
  assert.match(sw.headers.get('content-type'), /javascript/);
  assert.equal(sw.headers.get('cache-control'),
    'no-store, no-cache, must-revalidate');
  assert.equal(sw.headers.get('service-worker-allowed'), '/');
  assert.ok(sw.buffer.toString().includes('regressor-shell-'));
  const icon = await req('GET', '/icons/icon-192.png', null, null, true);
  assert.equal(icon.status, 200);
  assert.equal(icon.headers.get('content-type'), 'image/png');
  assert.equal(icon.buffer.readUInt32BE(16), 192);
  const favicon = await req('GET', '/favicon.png', null, null, true);
  assert.equal(favicon.buffer.readUInt32BE(16), 32);
  const index = await req('GET', '/index.html', null, null, true);
  assert.equal(index.status, 200);
  assert.ok(index.buffer.toString().includes('manifest.webmanifest'));
  const traversal = await req('GET', '/icons/..%2fapp.js', null, null, true);
  assert.equal(traversal.status, 404);
  const missing = await req('GET', '/icons/nope.png', null, null, true);
  assert.equal(missing.status, 404);
});

test('تشفير Push aes128gcm يُفك عند المستقبِل وتوقيع VAPID صحيح', async () => {
  const receiver = makeReceiver();
  const cfg = pushLib.pushConfig({
    publicKey: pushKeys.publicKey, privateKey: pushKeys.privateKey,
    subject: 'mailto:pwa-owner@example.com',
  });
  const payload = { title: 'فصل جديد', body: 'Alpha — الفصل 3',
    url: './index.html#/work/alpha' };
  const body = pushLib.encryptPayload({
    p256dh: receiver.subscription.keys.p256dh,
    auth: receiver.subscription.keys.auth,
  }, Buffer.from(JSON.stringify(payload)));
  assert.deepEqual(decryptPush(receiver, body), payload);
  const jwt = pushLib.vapidJwt(cfg, receiver.subscription.endpoint);
  const [h, p, sig] = jwt.split('.');
  const pub = Buffer.from(pushKeys.publicKey, 'base64url');
  const pubKey = crypto.createPublicKey({
    key: { kty: 'EC', crv: 'P-256',
      x: pub.subarray(1, 33).toString('base64url'),
      y: pub.subarray(33, 65).toString('base64url') },
    format: 'jwk',
  });
  assert.ok(crypto.verify('sha256', Buffer.from(h + '.' + p),
    { key: pubKey, dsaEncoding: 'ieee-p1363' },
    Buffer.from(sig, 'base64url')), 'توقيع ES256 صالح');
  assert.equal(JSON.parse(Buffer.from(p, 'base64url')).aud,
    'https://push.example.com');
  /* بلا مفاتيح: غير مهيأ بصراحة */
  assert.equal(pushLib.pushConfig({}), null);
  assert.equal(pushLib.validateSubscription(
    { endpoint: 'http://evil.example/x', keys: {} }), null);
});

test('اشتراك/إلغاء Push ونشر فصل يرسل للمفضّلة فقط وينظّف 410', async () => {
  const cfg = await req('GET', '/api/push/config');
  assert.equal(cfg.json.configured, true);
  assert.equal(cfg.json.publicKey, pushKeys.publicKey);
  const bad = await req('POST', '/api/push/subscribe',
    { subscription: { endpoint: 'https://push.example.com/x', keys: {} } });
  assert.equal(bad.status, 400);

  const fan = makeReceiver();
  const other = makeReceiver();
  let r = await req('POST', '/api/push/subscribe', {
    subscription: fan.subscription, favorites: ['alpha'] });
  assert.equal(r.status, 201);
  r = await req('POST', '/api/push/subscribe', {
    subscription: other.subscription, favorites: ['beta'] });
  assert.equal(r.status, 201);

  /* عمل وفصل مسودة: لا إرسال */
  r = await req('POST', '/api/admin/catalog/works',
    { id: 'alpha', title: 'Alpha' }, adminToken);
  assert.equal(r.status, 201);
  const beforeDraft = sentPushes.length;
  r = await req('POST', '/api/admin/catalog/works/alpha/chapters',
    { number: 1, published: false, pages: [] }, adminToken);
  assert.equal(r.status, 201);
  const draftChapterId = r.json.chapter.id;
  await new Promise((res) => setTimeout(res, 30));
  assert.equal(sentPushes.length, beforeDraft, 'المسودة لا تُشعر أحدًا');

  /* نشر المسودة: إشعار واحد للمفضّلة فقط، حمولته قابلة للفك */
  pushFetchStatus = 201;
  r = await req('PATCH', '/api/admin/catalog/chapters/' + draftChapterId,
    { published: true }, adminToken);
  assert.equal(r.status, 200);
  await new Promise((res) => setTimeout(res, 50));
  assert.equal(sentPushes.length, beforeDraft + 1);
  const sent = sentPushes[sentPushes.length - 1];
  assert.equal(sent.endpoint, fan.subscription.endpoint);
  assert.match(sent.opts.headers.authorization, /^vapid t=.+, k=/);
  assert.equal(sent.opts.headers['content-encoding'], 'aes128gcm');
  const payload = decryptPush(fan, sent.opts.body);
  assert.equal(payload.title, 'فصل جديد');
  assert.ok(payload.body.includes('Alpha') &&
    payload.body.includes('الفصل 1'));
  assert.equal(payload.url, './index.html#/work/alpha');

  /* فصل جديد منشور مباشرة وخدمة Push ترد 410: الاشتراك يُحذف */
  pushFetchStatus = 410;
  r = await req('POST', '/api/admin/catalog/works/alpha/chapters',
    { number: 2, published: true, pages: [] }, adminToken);
  assert.equal(r.status, 201);
  await new Promise((res) => setTimeout(res, 50));
  pushFetchStatus = 201;
  const countAfter410 = sentPushes.length;
  r = await req('POST', '/api/admin/catalog/works/alpha/chapters',
    { number: 3, published: true, pages: [] }, adminToken);
  assert.equal(r.status, 201);
  await new Promise((res) => setTimeout(res, 50));
  assert.equal(sentPushes.length, countAfter410,
    'اشتراك 410 حُذف فلا إرسال بعده');

  /* إلغاء اشتراك صريح */
  r = await req('POST', '/api/push/unsubscribe',
    { endpoint: other.subscription.endpoint });
  assert.equal(r.json.removed, 1);
  r = await req('DELETE', '/api/push/subscribe',
    { endpoint: other.subscription.endpoint });
  assert.equal(r.json.removed, 0);
});

test('Push بلا مفاتيح VAPID: config صادق واشتراك 503', async () => {
  const app = createApp({
    dbPath: ':memory:',
    uploadsDir: path.join(tmpDir, 'uploads2'),
    push: {},
  });
  const srv = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s)); });
  try {
    const b = 'http://127.0.0.1:' + srv.address().port;
    const cfg = await (await fetch(b + '/api/push/config')).json();
    assert.deepEqual(cfg, { configured: false, publicKey: null });
    const receiver = makeReceiver();
    const res = await fetch(b + '/api/push/subscribe', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ subscription: receiver.subscription }),
    });
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error, 'push_not_configured');
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
});

/* ---------- تحميل فصول حقيقي من سيرفر محلي ---------- */
function startPageServer() {
  const state = { hits: {}, failPages: new Set(), delayMs: 0 };
  const pageBytes = {
    1: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      Buffer.alloc(1000, 1)]),
    2: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      Buffer.alloc(2000, 2)]),
    3: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      Buffer.alloc(3000, 3)]),
  };
  const srv = http.createServer((req2, res) => {
    const m = /\/page-(\d)\.png/.exec(req2.url);
    const n = m ? Number(m[1]) : 0;
    state.hits[n] = (state.hits[n] || 0) + 1;
    const respond = () => {
      if (!pageBytes[n] || state.failPages.has(n)) {
        res.writeHead(500); res.end('err'); return;
      }
      res.writeHead(200, { 'content-type': 'image/png' });
      res.end(pageBytes[n]);
    };
    if (state.delayMs) setTimeout(respond, state.delayMs);
    else respond();
  });
  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => resolve({
      srv, state, pageBytes,
      base: 'http://127.0.0.1:' + srv.address().port,
    }));
  });
}

test('تحميل فصل: حجم فعلي وتقدم وقراءة دون شبكة وحذف يحرّر', async () => {
  const pages = await startPageServer();
  try {
    const ctx = loadFrontend(null, fetch);
    const store = ctx.createMemoryDownloadStore();
    const list = [1, 2, 3].map((n) => ({
      pageNumber: n, url: pages.base + '/page-' + n + '.png' }));
    const progress = [];
    const res = await ctx.downloadChapter('alpha', 5, {
      store, pages: list, title: 'Alpha', retryDelayMs: 1,
      onProgress: (p) => progress.push(p.done + '/' + p.total),
    });
    const expected = [1, 2, 3]
      .reduce((a, n) => a + pages.pageBytes[n].length, 0);
    assert.equal(res.status, 'complete');
    assert.equal(res.done, 3);
    assert.equal(res.sizeBytes, expected, 'الحجم من البايتات المخزّنة');
    assert.ok(progress.includes('3/3'), 'شريط تقدم وصل للنهاية');
    const entry = ctx.downloadEntry('alpha', 5);
    assert.equal(entry.status, 'complete');
    assert.equal(entry.sizeBytes, expected);
    assert.equal(entry.pageCount, 3);
    assert.ok(ctx.downloadsSizeText().includes(ctx.fmtBytes(expected)));
    assert.ok(!ctx.downloadsSizeText().includes('غير معروف'));

    /* قراءة دون شبكة: من التخزين فقط وبنفس البايتات */
    const offline = await ctx.getDownloadedPages('alpha', 5, { store });
    assert.equal(offline.length, 3);
    for (const p of offline) {
      const buf = Buffer.from(await p.blob.arrayBuffer());
      assert.ok(buf.equals(pages.pageBytes[p.pageNumber]),
        'صفحة ' + p.pageNumber + ' مطابقة للأصل');
      assert.ok(p.url.startsWith('blob:'));
    }
    /* القارئ يفضّل المحمّل حتى بلا باكند */
    ctx._dlStore = store;
    ctx.ui.reader = { workId: 'alpha', chapter: 5, page: 1,
      scrollRatio: 0, state: 'loading', pages: [], chapters: [],
      zoom: { scale: 1, tx: 0, ty: 0, page: 1 } };
    assert.equal(await ctx.loadReaderChapter(), true);
    assert.equal(ctx.ui.reader.offline, true);
    assert.equal(ctx.ui.reader.pages.length, 3);
    assert.ok(ctx.ui.reader.pages.every(
      (p) => p.url.startsWith('blob:')));

    /* حذف يحرّر المساحة فعليًا */
    const freed = await ctx.deleteChapterDownload('alpha', 5, { store });
    assert.equal(freed, expected);
    assert.equal(ctx.downloadEntry('alpha', 5), null);
    assert.deepEqual(
      await ctx.getDownloadedPages('alpha', 5, { store }), []);
    ctx.stopTimers();
  } finally {
    await new Promise((r) => pages.srv.close(r));
  }
});

test('تحميل: فشل صفحة ثم استئناف يكمل الناقص فقط، وإلغاء يحفظ الجزئي', async () => {
  const pages = await startPageServer();
  try {
    const ctx = loadFrontend(null, fetch);
    const store = ctx.createMemoryDownloadStore();
    const list = [1, 2, 3].map((n) => ({
      pageNumber: n, url: pages.base + '/page-' + n + '.png' }));
    pages.state.failPages.add(2);
    let res = await ctx.downloadChapter('beta', 1, {
      store, pages: list, title: 'Beta', attempts: 2, retryDelayMs: 1 });
    assert.equal(res.status, 'partial');
    assert.deepEqual([...res.failedPages], [2]);
    assert.equal(res.done, 2);
    assert.equal(ctx.downloadEntry('beta', 1).status, 'partial');
    const hitsBefore = { ...pages.state.hits };
    pages.state.failPages.clear();
    res = await ctx.downloadChapter('beta', 1, {
      store, pages: list, title: 'Beta', retryDelayMs: 1 });
    assert.equal(res.status, 'complete');
    assert.equal(pages.state.hits[1], hitsBefore[1],
      'الاستئناف لا يعيد جلب الصفحات المخزّنة');
    assert.equal(pages.state.hits[3], hitsBefore[3]);

    /* إلغاء أثناء التحميل: جزئي محفوظ وقابل للإكمال */
    pages.state.delayMs = 60;
    const controller = new AbortController();
    const promise = ctx.downloadChapter('beta', 2, {
      store, pages: list, title: 'Beta', retryDelayMs: 1,
      signal: controller.signal,
      onProgress: (p) => { if (p.done === 1) controller.abort(); },
    });
    res = await promise;
    assert.equal(res.cancelled, true);
    assert.ok(res.done >= 1 && res.done < 3);
    assert.equal(ctx.downloadEntry('beta', 2).status, 'partial');
    pages.state.delayMs = 0;
    res = await ctx.downloadChapter('beta', 2, {
      store, pages: list, title: 'Beta', retryDelayMs: 1 });
    assert.equal(res.status, 'complete');

    /* تحميل قديم بلا صفحات يُعلَّم بصراحة عند المطابقة */
    ctx.S.downloads.push({ workId: 'old', chapter: 9, at: Date.now(),
      sizeBytes: null });
    await ctx.reconcileDownloads({ store });
    assert.equal(ctx.downloadEntry('old', 9).status, 'legacy');
    assert.ok(ctx.vDownloads().includes('بلا صفحات مخزّنة'));
    assert.ok(!ctx.vDownloads().includes('الحجم غير معروف'));
    ctx.stopTimers();
  } finally {
    await new Promise((r) => pages.srv.close(r));
  }
});

/* ---------- مشاركة + فحص دوري + تثبيت ---------- */
test('مشاركة navigator.share برابط #hash وبديل النسخ', async () => {
  const ctx = loadFrontend();
  const shared = [];
  ctx.navigator.share = async (data) => { shared.push(data); };
  ctx.normalizeWork({ id: 'alpha', title: 'Alpha', latestChapter: 7,
    chapterCount: 7, genres: [], status: 'ongoing' });
  ctx.ACTIONS['share-work']('alpha');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(shared.length, 1);
  assert.ok(shared[0].url.endsWith('#/work/alpha'));
  assert.ok(shared[0].text.includes('الفصل 7'));
  ctx.ACTIONS['share-stats']();
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(shared[1].url.endsWith('#/stats'));
  /* بلا navigator.share: نسخ الرابط */
  delete ctx.navigator.share;
  let copied = '';
  ctx.navigator.clipboard = {
    writeText: async (t) => { copied = t; } };
  const how = await ctx.shareContent({
    title: 'T', text: 'نص', url: 'https://example.com/#/work/alpha',
    copyMsg: 'تم النسخ' });
  assert.equal(how, 'copied');
  assert.ok(copied.includes('#/work/alpha'));
  /* إلغاء المستخدم للمشاركة لا ينسخ */
  ctx.navigator.share = async () => {
    const e = new Error('cancel'); e.name = 'AbortError'; throw e; };
  copied = '';
  assert.equal(await ctx.shareContent({ url: 'x' }), 'cancelled');
  assert.equal(copied, '');
  ctx.stopTimers();
});

test('فحص دوري: خط أساس صامت ثم إشعار داخلي حقيقي بلا تكرار', async () => {
  let latest = 3;
  const fetchImpl = async (url) => ({
    ok: true, status: 200,
    json: async () => (String(url).includes('ids=')
      ? { works: [{
          id: 'alpha', title: 'Alpha', latestChapter: latest,
          chapterCount: latest, genres: [], status: 'ongoing' }] }
      : { works: [], page: 1, total: 0, hasMore: false }),
  });
  const ctx = loadFrontend(
    { regressor_backend_url: 'http://localhost:8787' }, fetchImpl);
  ctx.S.favorites = ['alpha'];
  ctx.S.settings.notifChapters = true;
  assert.equal(await ctx.checkNewChapters({ force: true }), 0,
    'أول فحص خط أساس بلا إشعار');
  assert.equal(ctx.S.notifications.length, 0);
  latest = 4;
  assert.equal(await ctx.checkNewChapters({ force: true }), 1);
  assert.equal(ctx.S.notifications.length, 1);
  assert.ok(ctx.S.notifications[0].text.includes('الفصل 4'));
  assert.equal(ctx.S.notifications[0].kind, 'chapters');
  assert.equal(await ctx.checkNewChapters({ force: true }), 0,
    'لا تكرار لنفس الفصل');
  assert.equal(ctx.S.notifications.length, 1);
  /* دع طلبات الإقلاع تستقر ثم أوقف مؤقتات الواجهة */
  await new Promise((r) => setTimeout(r, 80));
  ctx.stopTimers();
});

test('تثبيت PWA: بانر وزر، وSW فقط في سياق آمن', async () => {
  const ctx = loadFrontend();
  assert.equal(ctx.installBannerHTML(), '');
  let prompted = false;
  ctx.ui.installPrompt = {
    prompt() { prompted = true; },
    userChoice: Promise.resolve({ outcome: 'accepted' }),
  };
  const banner = ctx.installBannerHTML();
  assert.ok(banner.includes('data-action="install-app"'));
  assert.ok(banner.includes('ثبّت تطبيق Musashi'));
  ctx.ACTIONS['install-app']();
  assert.ok(prompted);
  /* file:// لا يسجّل SW */
  ctx.location.protocol = 'file:';
  ctx.navigator.serviceWorker = {
    register: async () => { throw new Error('must not register'); },
    addEventListener() {},
  };
  assert.equal(await ctx.registerServiceWorker(), null);
  /* https يسجّل /sw.js المطلق بنطاق صريح وتحديث بلا كاش HTTP */
  ctx.location.protocol = 'https:';
  let registered = '';
  let regOpts = null;
  ctx.navigator.serviceWorker = {
    register: async (url, opts) => {
      registered = url;
      regOpts = opts;
      return { addEventListener() {}, waiting: null, update: async () => {} };
    },
    addEventListener() {}, controller: null,
  };
  await ctx.registerServiceWorker();
  assert.equal(registered, '/sw.js');
  assert.deepEqual({ ...regOpts }, { scope: '/', updateViaCache: 'none' });
  /* داخل البوت تحت /manga/: المسار والنطاق معًا /manga/ (لا نطاق جذر يسمّم) */
  ctx.location.pathname = '/manga/';
  await ctx.registerServiceWorker();
  assert.equal(registered, '/manga/sw.js');
  assert.deepEqual({ ...regOpts },
    { scope: '/manga/', updateViaCache: 'none' });
  ctx.stopTimers();
});

test('لا محاكاة إشعارات ولا تحميل وهمي متبقٍ', () => {
  const sw = fs.readFileSync(path.join(SITE_DIR, 'sw.js'), 'utf8');
  const appJs = fs.readFileSync(
    path.join(__dirname, '..', 'app.js'), 'utf8');
  for (const [label, text] of [['index.html', html], ['sw.js', sw],
                               ['app.js', appJs]]) {
    assert.ok(!text.includes('محاكاة'), label + ': بقايا محاكاة');
    assert.ok(!/simulate/i.test(text), label + ': simulate متبقٍ');
  }
  assert.ok(!html.includes(
    'S.downloads.unshift({workId:id,chapter:ch,at:now(),sizeBytes:null})'),
    'التحميل الوهمي القديم أُزيل');
  assert.ok(html.includes('downloadChapter'), 'محرك تحميل حقيقي');
  assert.ok(html.includes('beforeinstallprompt'), 'زر تثبيت حقيقي');
  assert.ok(html.includes('navigator.share'), 'مشاركة حقيقية');
});

test('إنجليزية بلا عربي: تحميلات/إعدادات/إشعارات/رئيسية بالحالات الجديدة', () => {
  const ctx = loadFrontend();
  ctx.S.settings.lang = 'en';
  ctx.S.downloads = [
    { workId: 'alpha', chapter: 2, at: Date.now(), title: 'Alpha',
      sizeBytes: 123456, pageCount: 10, totalPages: 10, status: 'complete' },
    { workId: 'beta', chapter: 1, at: Date.now(), title: 'Beta',
      sizeBytes: 5000, pageCount: 3, totalPages: 9, status: 'partial' },
    { workId: 'old', chapter: 9, at: Date.now(), title: 'Old',
      sizeBytes: null, pageCount: 0, status: 'legacy' },
  ];
  ctx.ui.installPrompt = { prompt() {}, userChoice: Promise.resolve({}) };
  const arabic = /[\u0600-\u06FF]/;
  for (const v of ['home', 'downloads', 'settings', 'notifications',
                   'storage', 'stats']) {
    ctx.view = v; ctx.viewParam = null; ctx.render();
    const out = ctx.document.querySelector('#app').innerHTML;
    const m = out.match(/.{0,40}[\u0600-\u06FF].{0,40}/);
    assert.ok(!arabic.test(out), 'عربي باقٍ في EN/' + v + ': ' +
      (m && m[0]));
  }
  ctx.stopTimers();
});
