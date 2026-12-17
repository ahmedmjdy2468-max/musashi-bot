'use strict';
/* اختبارات المرحلة د: تحديثات داخل التطبيق (version.json/ما الجديد/
 * شريط/تأجيل/تجاهل/تطبيق SW آمن) وأداء (lazy/أبعاد محجوزة/مواضع
 * مخزّنة/كاش صور بحدود). قواعد وملفات مؤقتة فقط. */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

process.env.NODE_ENV = 'test';
delete process.env.SMTP_HOST;
delete process.env.VAPID_PUBLIC_KEY;
delete process.env.VAPID_PRIVATE_KEY;

const { createApp } = require('../app');
const SITE_DIR = path.join(__dirname, '..', '..');
const html = fs.readFileSync(path.join(SITE_DIR, 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const pkg = JSON.parse(fs.readFileSync(
  path.join(SITE_DIR, 'package.json'), 'utf8'));

/* ---------- أدوات واجهة ---------- */
function makeElement(tag) {
  const el = {
    tagName: (tag || 'div').toUpperCase(),
    innerHTML: '', textContent: '', className: '', value: '',
    id: '', hidden: false, disabled: false,
    style: { setProperty() {} }, children: [], dataset: {},
    _handlers: {}, _qsAll: {}, _attrs: {},
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); },
      remove(c) { this._set.delete(c); },
      toggle(c, force) {
        if (force) this._set.add(c); else this._set.delete(c);
      },
      contains(c) { return this._set.has(c); },
    },
    setAttribute(k, v) { this._attrs[k] = v; },
    getAttribute(k) {
      return k in this._attrs ? this._attrs[k] : null;
    },
    querySelector() { return makeElement(); },
    querySelectorAll(sel) { return this._qsAll[sel] || []; },
    appendChild(child) {
      child._parent = this; this.children.push(child); return child;
    },
    remove() {
      this._removed = true;
      if (this._parent) {
        const i = this._parent.children.indexOf(this);
        if (i >= 0) this._parent.children.splice(i, 1);
      }
    },
    focus() {}, blur() {},
    click() {
      (this._handlers.click || []).forEach((fn) => fn({}));
    },
    addEventListener(name, fn) {
      (this._handlers[name] = this._handlers[name] || []).push(fn);
    },
    removeEventListener() {},
    scrollTo() {}, setPointerCapture() {},
    closest() { return null; }, scrollIntoView() {},
  };
  return el;
}

function loadFrontend(opts) {
  opts = opts || {};
  const storage = opts.storage || new Map(
    Object.entries(opts.seedStorage || {}));
  const elements = new Map();
  const body = makeElement('body');
  const documentStub = {
    body,
    documentElement: {
      style: { setProperty() {} }, lang: 'ar', dir: 'rtl',
    },
    title: '', activeElement: null,
    querySelector(sel) {
      if (sel === '#updateBanner') {
        return body.children.find((c) => c.id === 'updateBanner') ||
          null;
      }
      if (!elements.has(sel)) elements.set(sel, makeElement());
      return elements.get(sel);
    },
    querySelectorAll() { return []; },
    createElement(tag) { return makeElement(tag); },
    addEventListener() {},
  };
  const fetchCalls = [];
  const versionPayload = opts.versionPayload || {
    version: pkg.version, date: '2026-12-16',
    title: { ar: 'حالي', en: 'Current' },
    notes: { ar: ['ملاحظة'], en: ['Note'] },
  };
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    Promise, JSON, Math, Date, Object, Array, String, Number, Boolean,
    RegExp, Error, Map, Set, Uint8Array, Uint32Array, Blob, URL,
    AbortController, performance, crypto: crypto.webcrypto,
    navigator: { language: 'ar' },
    location: {
      hash: opts.hash || '', hostname: 'example.com',
      href: 'https://example.com/index.html' + (opts.hash || ''),
      protocol: 'https:', reloads: 0,
      reload() { this.reloads++; },
    },
    history: { pushState() {}, replaceState() {}, back() {},
      forward() {} },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
    },
    document: documentStub,
    fetch: (url, fetchOpts) => {
      fetchCalls.push({ url: String(url), opts: fetchOpts || {} });
      if (String(url).includes('version.json')) {
        if (opts.versionFetchError) {
          return Promise.reject(new Error('offline'));
        }
        return Promise.resolve({
          ok: true, status: 200,
          json: async () => versionPayload,
        });
      }
      return Promise.reject(new Error('offline in test'));
    },
    Image: class {
      constructor() { sandbox._imageCount++; }
      set src(v) { this._src = v; }
      get src() { return this._src; }
    },
    FileReader: class {},
    alert() {},
    _imageCount: 0,
    _storage: storage,
    _fetchCalls: fetchCalls,
    _elements: elements,
  };
  Object.assign(sandbox, opts.extra || {});
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.scrollTo = () => {};
  sandbox.addEventListener = () => {};
  sandbox.isSecureContext = true;
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox, { filename: 'index.html-script.js' });
  sandbox.stopTimers();
  return sandbox;
}
const tick = () => new Promise((r) => setTimeout(r, 30));
function bannerOf(ctx) {
  return ctx.document.body.children.find(
    (c) => c.id === 'updateBanner') || null;
}

/* ---------- اتساق الإصدار عبر المشروع ---------- */
test('إصدار واحد متسق: package/releases/version.json/SW/الواجهة', async () => {
  const backendPkg = JSON.parse(fs.readFileSync(
    path.join(SITE_DIR, 'backend', 'package.json'), 'utf8'));
  const releases = JSON.parse(fs.readFileSync(
    path.join(SITE_DIR, 'releases.json'), 'utf8')).releases;
  const versionJson = JSON.parse(fs.readFileSync(
    path.join(SITE_DIR, 'version.json'), 'utf8'));
  const sw = fs.readFileSync(path.join(SITE_DIR, 'sw.js'), 'utf8');
  assert.equal(backendPkg.version, pkg.version);
  assert.equal(releases[0].version, pkg.version,
    'أحدث إدخال releases يطابق package.json');
  assert.equal(versionJson.version, pkg.version);
  assert.equal(versionJson.date, releases[0].date);
  assert.deepEqual(versionJson.notes, releases[0].notes);
  const [maj, min] = pkg.version.split('.');
  assert.ok(sw.includes("var SW_VERSION = 'v" + maj + '.' + min + "';"),
    'SW_VERSION متزامن');
  assert.ok(html.includes('"' + pkg.version + '"'),
    'APP_VERSION محقون في الواجهة المبنية');
  /* ترتيب تنازلي وتواريخ وملاحظات ثنائية اللغة */
  const versions = releases.map((r) => r.version);
  assert.deepEqual(versions, ['8.2.0', '8.1.0', '8.0.0', '7.0.0', '6.0.0', '5.0.0']);
  for (const rel of releases) {
    assert.match(rel.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(rel.title.ar && rel.title.en);
    assert.equal(rel.notes.ar.length, rel.notes.en.length);
    assert.ok(!/[\u0600-\u06FF]/.test(rel.title.en + rel.notes.en.join(' ')),
      'ملاحظات EN بلا عربي: ' + rel.version);
  }
  const { versionJsonText, buildHtml } = await import(
    'file://' + path.join(SITE_DIR, 'tools', 'build.mjs'));
  assert.equal(versionJsonText(SITE_DIR),
    fs.readFileSync(path.join(SITE_DIR, 'version.json'), 'utf8'),
    'version.json مولّد من المصدر');
  assert.equal(buildHtml(SITE_DIR), html);
});

/* ---------- مقارنة إصدار وقرار الشريط ---------- */
test('مقارنة إصدارات وتأجيل/تجاهل محفوظ لكل إصدار', async () => {
  const ctx = loadFrontend();
  await tick();
  assert.equal(ctx.APP_VERSION, pkg.version);
  assert.equal(ctx.compareVersions('8.0.1', '8.0.0'), 1);
  assert.equal(ctx.compareVersions('8.0.0', '8.0.0'), 0);
  assert.equal(ctx.compareVersions('7.9.9', '8.0.0'), -1);
  assert.equal(ctx.compareVersions('v9.0.0', '8.0.0'), 1);
  assert.equal(ctx.compareVersions('x', '8.0.0'), null);
  assert.equal(ctx.isNewerVersion('8.0.0', '8.0.0'), false);
  const nowMs = Date.now();
  assert.equal(ctx.shouldShowUpdateBanner('9.0.0', {}, nowMs), true);
  assert.equal(ctx.shouldShowUpdateBanner('8.0.0', {}, nowMs), false,
    'نفس الإصدار لا شريط');
  assert.equal(ctx.shouldShowUpdateBanner('7.0.0', {}, nowMs), false);
  assert.equal(ctx.shouldShowUpdateBanner('9.0.0',
    { dismissed: '9.0.0' }, nowMs), false, 'متجاهَل لا يظهر');
  assert.equal(ctx.shouldShowUpdateBanner('9.0.1',
    { dismissed: '9.0.0' }, nowMs), true,
    'إصدار أحدث من المتجاهَل يظهر');
  assert.equal(ctx.shouldShowUpdateBanner('9.0.0',
    { snoozedVersion: '9.0.0', snoozedUntil: nowMs + 1000 },
    nowMs), false, 'مؤجل لا يظهر');
  assert.equal(ctx.shouldShowUpdateBanner('9.0.0',
    { snoozedVersion: '9.0.0', snoozedUntil: nowMs - 1000 },
    nowMs), true, 'انتهى التأجيل يظهر');
  ctx.snoozeUpdate('9.0.0');
  const st = JSON.parse(ctx._storage.get('regressor_update_state_v1'));
  assert.equal(st.snoozedVersion, '9.0.0');
  assert.ok(st.snoozedUntil > nowMs);
  ctx.dismissUpdate('9.0.0');
  assert.equal(JSON.parse(
    ctx._storage.get('regressor_update_state_v1')).dismissed, '9.0.0');
  ctx.stopTimers();
});

/* ---------- فحص عند الفتح + شريط + ما الجديد ---------- */
test('فحص version.json عند الفتح: شريط بإصدار أحدث وملاحظاته في ما الجديد', async () => {
  const ctx = loadFrontend({
    versionPayload: {
      version: '9.0.0', date: '2026-12-20',
      title: { ar: 'إصدار تجريبي أحدث', en: 'Newer test release' },
      notes: { ar: ['ميزة جديدة حقيقية'], en: ['A real new feature'] },
    },
  });
  await tick();
  const versionCalls = ctx._fetchCalls.filter(
    (c) => c.url.includes('version.json'));
  assert.equal(versionCalls.length, 1, 'فحص واحد عند الفتح');
  assert.equal(versionCalls[0].opts.cache, 'no-store',
    'فحص بلا كاش');
  const bar = bannerOf(ctx);
  assert.ok(bar, 'شريط التحديث ظاهر');
  assert.ok(bar.innerHTML.includes('9.0.0'));
  assert.ok(bar.innerHTML.includes('id="updateNowBtn"'));
  assert.ok(bar.innerHTML.includes('id="updateWhatsNewBtn"'));
  assert.ok(bar.innerHTML.includes('id="updateLaterBtn"'));
  assert.ok(bar.innerHTML.includes('id="updateDismissBtn"'));
  assert.equal(ctx.whatsNewUnread(), true, 'شارة غير مقروء');
  /* فحص ثانٍ بلا force لا يكرر الطلب ولا الشريط */
  const again = await ctx.checkForAppUpdate();
  assert.equal(again.cached, true);
  assert.equal(ctx._fetchCalls.filter(
    (c) => c.url.includes('version.json')).length, 1);
  /* صفحة ما الجديد: ملاحظات الأحدث أولًا ثم السجل، وتزيل الشارة */
  ctx.view = 'whatsNew'; ctx.render();
  const out = ctx.document.querySelector('#app').innerHTML;
  assert.ok(out.indexOf('الإصدار 9.0.0') <
    out.indexOf('الإصدار 8.2.0'), 'بطاقة الأحدث أولًا');
  assert.ok(out.includes('ميزة جديدة حقيقية'));
  assert.ok(out.includes('المرحلة ج'), 'سجل الإصدارات السابق حاضر');
  assert.equal(ctx.whatsNewUnread(), false, 'قُرئت الملاحظات');
  /* تأجيل من الشريط يحفظ ويخفي، وفحص قسري لا يعيده */
  ctx.document.querySelector('#updateLaterBtn').click();
  assert.equal(bannerOf(ctx), null, 'الشريط أُخفي بالتأجيل');
  const st = JSON.parse(ctx._storage.get('regressor_update_state_v1'));
  assert.equal(st.snoozedVersion, '9.0.0');
  await ctx.checkForAppUpdate({ force: true });
  assert.equal(bannerOf(ctx), null, 'المؤجل لا يعود بالإزعاج');
  ctx.stopTimers();
});

test('تجاهل إصدار يبقى محفوظًا بعد إعادة فتح الموقع', async () => {
  const payload = {
    version: '9.0.0', date: '2026-12-20',
    title: { ar: 'أحدث', en: 'Newer' },
    notes: { ar: ['ملاحظة'], en: ['Note'] },
  };
  const first = loadFrontend({ versionPayload: payload });
  await tick();
  assert.ok(bannerOf(first));
  first.document.querySelector('#updateDismissBtn').click();
  assert.equal(bannerOf(first), null);
  first.stopTimers();
  const second = loadFrontend({
    versionPayload: payload, storage: first._storage,
  });
  await tick();
  assert.equal(bannerOf(second), null,
    'المتجاهَل لا يظهر في الفتح التالي');
  assert.equal(second.ui.remoteVersion, '9.0.0',
    'الفحص ما زال يعرف الأحدث للشارة/الصفحة');
  second.stopTimers();
});

test('لا شريط عند أحدث إصدار أو فشل فحص أو file://', async () => {
  const upToDate = loadFrontend();
  await tick();
  assert.equal(bannerOf(upToDate), null);
  assert.equal(upToDate.ui.updateCheckState, 'uptodate');
  upToDate.stopTimers();

  const offline = loadFrontend({ versionFetchError: true });
  await tick();
  assert.equal(bannerOf(offline), null, 'فشل صامت بلا شريط');
  assert.equal(offline.ui.updateCheckState, 'error');
  offline.stopTimers();

  const fileCtx = loadFrontend();
  fileCtx.location.protocol = 'file:';
  const before = fileCtx._fetchCalls.length;
  const res = await fileCtx.checkForAppUpdate({ force: true });
  assert.equal(res.status, 'unsupported');
  assert.equal(fileCtx._fetchCalls.length, before,
    'لا طلب version.json من file://');
  fileCtx.stopTimers();
});

/* ---------- تطبيق SW المنتظر بأمان ---------- */
test('تطبيق تحديث SW: SKIP_WAITING وإعادة تحميل مرة واحدة بلا فقد حالة', async () => {
  const swHandlers = {};
  const posted = [];
  const waiting = {
    state: 'installed',
    postMessage(msg) { posted.push(msg); },
    addEventListener() {},
  };
  const reg = {
    waiting, installing: null,
    addEventListener() {},
    update: async () => {},
  };
  const seedState = JSON.stringify({
    favorites: ['alpha'],
    offlineQueue: [{ kind: 'favorite', id: 'alpha', at: 1 }],
    progress: { alpha: { chapter: 3, page: 5 } },
    settings: { lang: 'ar' },
  });
  const ctx = loadFrontend({
    seedStorage: {
      regressor_manga_v1: seedState,
      regressor_auth_v1: JSON.stringify({
        token: 'tok', expiresAt: Date.now() + 86400000,
        user: { id: 'u1', username: 'reader', name: 'قارئ' },
      }),
    },
    extra: {
      navigator: {
        language: 'ar',
        serviceWorker: {
          controller: {},
          register: async () => reg,
          addEventListener(name, fn) { swHandlers[name] = fn; },
        },
      },
    },
  });
  await tick();
  assert.equal(ctx.ui._swWaiting, true, 'كُشف SW منتظر');
  assert.ok(bannerOf(ctx), 'شريط التحديث الجاهز ظاهر');
  /* controllerchange بلا طلب مستخدم لا يعيد التحميل */
  swHandlers.controllerchange();
  assert.equal(ctx.location.reloads, 0);
  ctx.document.querySelector('#updateNowBtn').click();
  assert.deepEqual(posted, [{ type: 'SKIP_WAITING' }]);
  assert.equal(bannerOf(ctx), null);
  swHandlers.controllerchange();
  swHandlers.controllerchange();
  assert.equal(ctx.location.reloads, 1, 'إعادة تحميل مرة واحدة فقط');
  const saved = JSON.parse(ctx._storage.get('regressor_manga_v1'));
  assert.deepEqual(saved.favorites, ['alpha'], 'الحالة المحلية محفوظة');
  assert.equal(saved.offlineQueue.length, 1, 'طابور المزامنة محفوظ');
  assert.equal(saved.progress.alpha.page, 5);
  assert.ok(ctx._storage.get('regressor_auth_v1').includes('tok'),
    'الجلسة محفوظة');
  ctx.stopTimers();
});

/* ---------- صفحة ما الجديد والمداخل ---------- */
test('ما الجديد عربي/إنجليزي ومسار ودرج وإعدادات بشارة', async () => {
  const ctx = loadFrontend({ hash: '#/whats-new' });
  await tick();
  assert.equal(ctx.view, 'whatsNew', 'رابط مباشر يفتح الصفحة');
  assert.equal(ctx.routeToHash({ view: 'whatsNew' }), '#/whats-new');
  assert.equal(ctx.parseHash('#/whats-new').view, 'whatsNew');
  let out = ctx.document.querySelector('#app').innerHTML;
  for (const v of ['8.2.0', '8.1.0', '8.0.0', '7.0.0', '6.0.0', '5.0.0']) {
    assert.ok(out.includes(v), 'إصدار حاضر: ' + v);
  }
  assert.ok(out.indexOf('8.2.0') < out.indexOf('8.1.0') &&
    out.indexOf('7.0.0') < out.indexOf('6.0.0'),
    'أحدث أولًا');
  assert.ok(out.includes('data-action="check-updates"'));
  /* EN بلا عربي واجهة أو ملاحظات */
  ctx.S.settings.lang = 'en';
  ctx.view = 'whatsNew'; ctx.render();
  out = ctx.document.querySelector('#app').innerHTML;
  assert.ok(out.includes("What&#39;s New?"));
  assert.ok(!/[\u0600-\u06FF]/.test(out), 'EN بلا عربي');
  /* مدخل الإعدادات والدرج */
  ctx.S.settings.lang = 'ar';
  ctx.view = 'settings'; ctx.render();
  out = ctx.document.querySelector('#app').innerHTML;
  assert.ok(out.includes('data-id="whatsNew"'), 'مدخل إعدادات');
  assert.ok(out.includes('8.2.0'), 'رقم الإصدار في الإعدادات');
  ctx.renderDrawer();
  const drawer = ctx.document.querySelector('#drawer').innerHTML;
  assert.ok(drawer.includes('data-id="whatsNew"'), 'مدخل درج');
  ctx.stopTimers();

  /* شارة جديد قبل فتح الصفحة */
  const fresh = loadFrontend();
  await tick();
  assert.equal(fresh.whatsNewUnread(), true);
  fresh.renderDrawer();
  assert.ok(fresh.document.querySelector('#drawer').innerHTML
    .includes('جديد'), 'شارة في الدرج');
  fresh.view = 'whatsNew'; fresh.render();
  assert.equal(fresh.whatsNewUnread(), false);
  fresh.stopTimers();
});

/* ---------- أداء الواجهة ---------- */
test('أداء: lazy وأبعاد محجوزة وأولويات وتجهيز بلا طلب مكرر', async () => {
  const ctx = loadFrontend();
  await tick();
  const cover = ctx.coverHTML(
    { title: 'Alpha', coverUrl: '/uploads/a.png', c: [], sym: 'A',
      chapters: 3, latestChapter: 3 }, false);
  assert.ok(cover.includes('loading="lazy"'));
  assert.ok(cover.includes('decoding="async"'));
  assert.ok(cover.includes('width="300" height="410"'));
  const avatar = ctx.avatarHTML('قارئ', 1, '', '', '/uploads/p.png');
  assert.ok(avatar.includes('loading="lazy"'));
  assert.ok(avatar.includes('width="96" height="96"'));

  ctx.ui.reader = {
    workId: 'alpha', chapter: 1, page: 1, state: 'ready',
    pages: [1, 2, 3, 4, 5].map((n) => ({
      pageNumber: n, url: '/uploads/p' + n + '.png',
    })),
    pageRatios: { 4: 0.5 },
  };
  const pagesHtml = ctx.readerPageImagesHTML(ctx.ui.reader);
  const imgs = pagesHtml.match(/<img [^>]+>/g);
  assert.equal(imgs.length, 5);
  assert.ok(imgs[0].includes('loading="eager"') &&
    imgs[0].includes('fetchpriority="high"'), 'أول صفحة أولوية');
  assert.ok(imgs[2].includes('loading="lazy"'), 'خارج الشاشة كسول');
  assert.ok(imgs[4].includes('fetchpriority="low"'));
  for (const img of imgs) {
    assert.ok(img.includes('decoding="async"'));
    assert.ok(/width="\d+" height="\d+"/.test(img),
      'أبعاد محجوزة لكل صفحة');
  }
  assert.ok(pagesHtml.includes('aspect-ratio:0.5'),
    'نسبة فعلية معروفة تُحجز');
  /* تجهيز التالي يرفع عنصر الصورة القائم بلا Image منفصلة */
  const target = makeElement('img');
  target.loading = 'lazy'; target.complete = false;
  ctx.document.querySelector = (sel) =>
    (sel.includes('data-page-img') ? target : makeElement());
  const imagesBefore = ctx._imageCount;
  ctx.preloadReaderPages(1);
  assert.equal(target.loading, 'eager');
  assert.equal(ctx._imageCount, imagesBefore, 'لا طلب صورة مكرر');
  ctx.stopTimers();
});

test('أداء قارئ: مواضع مخزّنة وبحث ثنائي بلا قراءة تخطيط متكررة', async () => {
  const ctx = loadFrontend();
  await tick();
  const pageEls = [0, 1000, 2000, 3000].map((top, i) => {
    const el = makeElement();
    el.offsetTop = top; el.offsetHeight = 1000; el.offsetWidth = 400;
    el.getAttribute = (k) => (k === 'data-page' ? String(i + 1) : null);
    return el;
  });
  const sc = makeElement();
  sc.clientWidth = 420; sc.clientHeight = 800; sc.scrollTop = 1200;
  sc._qsAll['.page'] = pageEls;
  ctx.document.querySelector = (sel) =>
    (sel === '#readerScroll' ? sc : makeElement());
  ctx.ui.reader = {
    workId: 'alpha', chapter: 1, page: 1,
    pages: pageEls.map((_, i) => ({ pageNumber: i + 1, url: 'x' })),
  };
  ctx.S.settings.readerMode = 'vertical';
  assert.equal(ctx.currentReaderPage(), 2,
    'منتصف الشاشة داخل الصفحة الثانية');
  const cached = ctx.readerPageOffsets(sc);
  pageEls[1].offsetTop = 99999;
  assert.equal(ctx.readerPageOffsets(sc), cached,
    'المواضع من الذاكرة لا من التخطيط');
  assert.equal(ctx.currentReaderPage(), 2);
  ctx.invalidateReaderOffsets();
  assert.notEqual(ctx.readerPageOffsets(sc), cached,
    'الإبطال يعيد الحساب عند تحميل صورة/تغيّر عرض');
  ctx.stopTimers();
});

/* ---------- Service Worker: كاش ذكي ---------- */
function loadServiceWorker(fetchImpl) {
  const handlers = {};
  const cachesStore = new Map();
  function makeCache(name) {
    if (!cachesStore.has(name)) cachesStore.set(name, new Map());
    const map = cachesStore.get(name);
    return {
      add: async (url) => { map.set(String(url), { url: String(url) }); },
      put: async (req, res) => {
        map.set(typeof req === 'string' ? req : req.url, res);
      },
      match: async (req) => map.get(
        typeof req === 'string' ? req : req.url),
      keys: async () => [...map.keys()].map((url) => ({ url })),
      delete: async (req) => map.delete(
        typeof req === 'string' ? req : req.url),
    };
  }
  const self = {
    location: { origin: 'https://example.com' },
    registration: {
      scope: 'https://example.com/',
      showNotification: async () => {},
      pushManager: { subscribe: async () => ({}) },
    },
    clients: {
      claim: async () => {}, matchAll: async () => [],
      openWindow: async () => {},
    },
    skipWaiting: () => { self._skipped = true; },
    addEventListener: (name, fn) => { handlers[name] = fn; },
  };
  const sandbox = {
    self, console, URL, Promise, Response, JSON, Date, Error,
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
  return { handlers, cachesStore, self };
}
function swEvent(extra) {
  return Object.assign({
    _waited: null, _responded: null,
    waitUntil(p) { this._waited = p; },
    respondWith(p) { this._responded = p; },
  }, extra || {});
}
function swReq(url, opts) {
  return Object.assign({
    url, method: 'GET', mode: 'cors', destination: '',
    headers: { get: () => null },
  }, opts || {});
}

test('SW مرحلة د: version/API بلا كاش وصور صفحات بحدود وانتهاء', async () => {
  let fetchCount = 0;
  let fetchFails = false;
  let dateHeader = new Date().toUTCString();
  let lengthHeader = '3';
  const sw = loadServiceWorker(async () => {
    fetchCount++;
    if (fetchFails) throw new Error('offline');
    return new Response('img', {
      headers: {
        'content-type': 'image/png',
        'content-length': lengthHeader,
        date: dateHeader,
      },
    });
  });
  /* تجاوز كامل: لا respondWith أصلًا */
  for (const [label, req] of [
    ['version', swReq('https://example.com/version.json')],
    ['releases', swReq('https://example.com/releases.json')],
    ['api', swReq('https://example.com/api/catalog/works')],
    ['auth', swReq('https://example.com/uploads/a.png', {
      destination: 'image',
      headers: { get: (h) => (h === 'authorization' ? 'Bearer x' : null) },
    })],
    ['cross-origin', swReq('https://other.example/uploads/a.png', {
      destination: 'image',
    })],
    ['programmatic-upload', swReq('https://example.com/uploads/a.png')],
  ]) {
    const ev = swEvent({ request: req });
    sw.handlers.fetch(ev);
    assert.equal(ev._responded, null, label + ': شبكة فقط');
  }
  /* صورة صفحة: أول مرة شبكة + كاش، ثاني مرة من الكاش */
  const imgReq = () => swReq('https://example.com/uploads/p1.png', {
    destination: 'image',
  });
  let ev = swEvent({ request: imgReq() });
  sw.handlers.fetch(ev);
  assert.equal(await (await ev._responded).text(), 'img');
  assert.equal(fetchCount, 1);
  fetchFails = true;
  ev = swEvent({ request: imgReq() });
  sw.handlers.fetch(ev);
  assert.equal(await (await ev._responded).text(), 'img',
    'من الكاش دون شبكة');
  assert.equal(fetchCount, 1, 'لا طلب شبكة للطازجة');
  /* منتهية (Date قديم): تُعاد من الشبكة */
  fetchFails = false;
  dateHeader = new Date(Date.now() - 8 * 86400000).toUTCString();
  const staleReq = () => swReq('https://example.com/uploads/p2.png', {
    destination: 'image',
  });
  ev = swEvent({ request: staleReq() });
  sw.handlers.fetch(ev);
  await ev._responded;
  const afterFirst = fetchCount;
  dateHeader = new Date().toUTCString();
  ev = swEvent({ request: staleReq() });
  sw.handlers.fetch(ev);
  await ev._responded;
  assert.equal(fetchCount, afterFirst + 1, 'المنتهية أُعيد جلبها');
  /* صورة أكبر من الحد لا تُخزَّن */
  lengthHeader = String(9 * 1024 * 1024);
  ev = swEvent({
    request: swReq('https://example.com/uploads/big.png', {
      destination: 'image',
    }),
  });
  sw.handlers.fetch(ev);
  await ev._responded;
  const imageCache = [...sw.cachesStore.entries()]
    .find(([name]) => name.startsWith('regressor-images-'))[1];
  assert.ok(![...imageCache.keys()].some((k) => k.includes('big.png')),
    'الكبيرة فوق الحد لا تُخزَّن');
  /* تقليم العدد إلى 120 */
  lengthHeader = '3';
  for (let i = 0; i < 125; i++) {
    imageCache.set('https://example.com/uploads/fill' + i + '.png',
      new Response('x'));
  }
  ev = swEvent({
    request: swReq('https://example.com/uploads/new.png', {
      destination: 'image',
    }),
  });
  sw.handlers.fetch(ev);
  await ev._responded;
  assert.ok(imageCache.size <= 120,
    'كاش الصور مقلّم لحد العدد: ' + imageCache.size);
  /* activate: هيكل قديم يُحذف وكاش الصور الحالي يبقى */
  sw.cachesStore.set('regressor-shell-v7.0', new Map());
  sw.cachesStore.set('regressor-images-v0', new Map());
  const activate = swEvent();
  sw.handlers.activate(activate);
  await activate._waited;
  assert.ok(!sw.cachesStore.has('regressor-shell-v7.0'));
  assert.ok(!sw.cachesStore.has('regressor-images-v0'));
  assert.ok([...sw.cachesStore.keys()]
    .some((n) => n.startsWith('regressor-images-')),
    'كاش الصور الحالي باقٍ بعد تحديث الهيكل');
  assert.ok(!sw.self._skipped, 'لا skipWaiting تلقائيًا');
});

/* ---------- باكند: version.json بلا كاش ---------- */
let server, base, tmpDir;
before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manga-phaseD-'));
  const app = createApp({
    dbPath: path.join(tmpDir, 'test.db'),
    uploadsDir: path.join(tmpDir, 'uploads'),
  });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('باكند: version.json/releases.json بلا كاش وهيكل no-cache', async () => {
  const version = await fetch(base + '/version.json');
  assert.equal(version.status, 200);
  assert.match(version.headers.get('cache-control'), /no-store/);
  assert.match(version.headers.get('cache-control'), /no-cache/);
  const versionBody = await version.json();
  assert.equal(versionBody.version, pkg.version);
  assert.ok(versionBody.notes.ar.length > 0);
  assert.ok(versionBody.notes.en.length > 0);

  const releases = await fetch(base + '/releases.json');
  assert.equal(releases.status, 200);
  assert.match(releases.headers.get('cache-control'), /no-store/);
  assert.equal((await releases.json()).releases[0].version, pkg.version);

  const appRes = await fetch(base + '/app');
  assert.equal(appRes.status, 200);
  assert.equal(appRes.headers.get('cache-control'), 'no-cache');
  await appRes.text();

  const health = await (await fetch(base + '/')).json();
  assert.equal(health.version, pkg.version);
  assert.ok(health.endpoints.some((e) => e.includes('/version.json')));

  const spec = await (await fetch(base + '/api/openapi.json')).json();
  assert.equal(spec.info.version, pkg.version);
  assert.ok(spec.paths['/version.json']);
  assert.ok(spec.paths['/releases.json']);
});
