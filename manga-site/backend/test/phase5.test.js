'use strict';
/* اختبارات المرحلة 5: بحث مطبّع وتصفية وترتيب، وصولية، i18n بمفاتيح،
 * معالجة أخطاء وهياكل تحميل، وبناء الوحدات المنفصلة.
 * قواعد وملفات مؤقتة/ذاكرة فقط — لا تُمس بيانات الإنتاج.
 * التشغيل: npm test (من مجلد backend) */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

process.env.NODE_ENV = 'test';
delete process.env.SMTP_HOST;

const ROOT = path.join(__dirname, '..', '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const catalogLib = require('../lib/catalog');
const { openDb } = require('../lib/db');
const { createApp } = require('../app');

/* ---------- باكند: تطبيع وتصفية وترتيب ---------- */

test('تطبيع عربي خادمي: ألفات وتاء مربوطة وياء وتشكيل وتطويل وأرقام', () => {
  const n = catalogLib.normalizeArabic;
  assert.equal(n('الإمبراطُورِيَّة'), 'الامبراطوريه');
  assert.equal(n('آفاقٌ جديدةـــ'), 'افاق جديده');
  assert.equal(n('موسى'), n('موسي'));
  assert.equal(n('الفصل ١٢٣ و۴۵'), 'الفصل 123 و45');
  assert.equal(n('  Solo   Leveling '), 'solo leveling');
  assert.equal(n(null), '');
});

function seedCatalog(db) {
  const ins = db.prepare(`INSERT INTO catalog_works
    (id,title,author,description,genres_json,status,year,cover_url,
     published,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,1,?,?)`);
  ins.run('empire', 'إمبراطورية الظلال', 'كاتب أول', 'قصة أكشن',
    JSON.stringify(['أكشن', 'خيال']), 'ongoing', 2024, '', 1000, 5000);
  ins.run('moon', 'قمرٌ موسى', 'كاتبة', 'دراما هادئة',
    JSON.stringify(['دراما']), 'completed', 2020, '', 2000, 3000);
  ins.run('alpha', 'Alpha Tale', 'Owner', 'English desc',
    JSON.stringify(['Action']), 'ongoing', 2024, '', 3000, 4000);
  ins.run('draft', 'مسودة مخفية', '', '', '[]', 'ongoing', 2024, '', 4000, 9000);
  db.prepare('UPDATE catalog_works SET published = 0 WHERE id = ?')
    .run('draft');
  const ch = db.prepare(`INSERT INTO catalog_chapters
    (id,work_id,number,title,published,created_at,updated_at)
    VALUES (?,?,?,'',1,?,?)`);
  for (let i = 1; i <= 5; i++) ch.run('e' + i, 'empire', i, 1000, 6000);
  for (let i = 1; i <= 2; i++) ch.run('m' + i, 'moon', i, 2000, 3000);
  ch.run('a1', 'alpha', 1, 3000, 4000);
}

test('listWorks: بحث مطبّع وتصفية تصنيف/حالة/سنة وترتيب وترقيم', () => {
  const db = openDb(':memory:');
  seedCatalog(db);
  const ids = (out) => out.works.map((w) => w.id);
  /* بحث بلا همزات/تشكيل وبالتاء المربوطة هاءً */
  assert.deepEqual(ids(catalogLib.listWorks(db, { q: 'امبراطوريه الظلال' })),
    ['empire']);
  assert.deepEqual(ids(catalogLib.listWorks(db, { q: 'قمر موسي' })), ['moon']);
  assert.deepEqual(ids(catalogLib.listWorks(db, { q: 'alpha' })), ['alpha']);
  /* تصفية */
  assert.deepEqual(ids(catalogLib.listWorks(db, { genre: 'اكشن' })), ['empire']);
  assert.deepEqual(ids(catalogLib.listWorks(db, { status: 'completed' })),
    ['moon']);
  assert.deepEqual(
    ids(catalogLib.listWorks(db, { year: 2024, sort: 'title' })).sort(),
    ['alpha', 'empire']);
  assert.deepEqual(ids(catalogLib.listWorks(db,
    { year: 2024, status: 'completed' })), []);
  /* المسودة لا تظهر للقراء */
  assert.ok(!ids(catalogLib.listWorks(db, {})).includes('draft'));
  /* ترتيب */
  assert.deepEqual(ids(catalogLib.listWorks(db, { sort: 'newest' })),
    ['alpha', 'moon', 'empire']);
  assert.deepEqual(ids(catalogLib.listWorks(db, { sort: 'oldest' })),
    ['empire', 'moon', 'alpha']);
  assert.deepEqual(ids(catalogLib.listWorks(db, { sort: 'chapters' })),
    ['empire', 'moon', 'alpha']);
  assert.deepEqual(ids(catalogLib.listWorks(db, { sort: 'title' })),
    ['empire', 'moon', 'alpha']); /* ترتيب أبجدي عربي: عربي قبل لاتيني */
  assert.deepEqual(ids(catalogLib.listWorks(db, { sort: 'updated' })),
    ['empire', 'alpha', 'moon']);
  assert.deepEqual(ids(catalogLib.listWorks(db, { sort: 'bogus' })),
    ids(catalogLib.listWorks(db, { sort: 'updated' })));
  /* ترقيم */
  const page1 = catalogLib.listWorks(db, { sort: 'oldest', page: 1, limit: 2 });
  assert.equal(page1.total, 3);
  assert.equal(page1.totalPages, 2);
  assert.equal(page1.hasMore, true);
  const page2 = catalogLib.listWorks(db, { sort: 'oldest', page: 2, limit: 2 });
  assert.deepEqual(ids(page2), ['alpha']);
  assert.equal(page2.hasMore, false);
});

let server, base, tmpDir;
before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manga-phase5-test-'));
  const db = openDb(':memory:');
  seedCatalog(db);
  const app = createApp({ db, uploadsDir: path.join(tmpDir, 'uploads') });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('API بحث: q مطبّع + genre/status/year/sort + ترقيم، وCSP للواجهة', async () => {
  const q = encodeURIComponent('امبراطوريه');
  let res = await fetch(base + '/api/catalog/works?q=' + q);
  let json = await res.json();
  assert.deepEqual(json.works.map((w) => w.id), ['empire']);
  res = await fetch(base +
    '/api/catalog/search?year=2024&status=ongoing&sort=chapters&limit=1&page=1');
  json = await res.json();
  assert.deepEqual(json.works.map((w) => w.id), ['empire']);
  assert.equal(json.total, 2);
  assert.equal(json.hasMore, true);
  res = await fetch(base + '/api/catalog/works?genre=' +
    encodeURIComponent('دراما'));
  json = await res.json();
  assert.deepEqual(json.works.map((w) => w.id), ['moon']);
  res = await fetch(base + '/app');
  assert.equal(res.status, 200);
  const csp = res.headers.get('content-security-policy') || '';
  assert.ok(csp.includes("frame-ancestors 'self'"), 'CSP فيها frame-ancestors');
  assert.ok(csp.includes("object-src 'none'"));
  await res.text();
});

/* ---------- واجهة: بيئة تحميل خفيفة ---------- */

function makeElement(doc) {
  const el = {
    innerHTML: '', textContent: '', className: '', value: '',
    style: {}, children: [], dataset: {}, hidden: false,
    _attrs: {}, _focusables: null,
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); },
      remove(c) { this._set.delete(c); },
      toggle(c, force) { if (force) this._set.add(c); else this._set.delete(c); },
      contains(c) { return this._set.has(c); },
    },
    setAttribute(k, v) { this._attrs[k] = v; },
    getAttribute(k) { return this._attrs[k] == null ? null : this._attrs[k]; },
    querySelector() { return makeElement(doc); },
    querySelectorAll() { return this._focusables || []; },
    appendChild() {}, remove() {}, click() {},
    focus() { if (doc) doc.activeElement = this; },
    blur() {},
    addEventListener() {}, removeEventListener() {},
    scrollTo() {}, setPointerCapture() {},
    closest() { return null; }, scrollIntoView() {},
  };
  return el;
}

function loadFrontend(opts) {
  opts = opts || {};
  const storage = new Map(Object.entries(opts.storage || {}));
  const elements = new Map();
  const docListeners = {};
  const winListeners = {};
  const documentStub = {
    body: null,
    documentElement: { style: { setProperty() {} }, lang: 'ar', dir: 'rtl' },
    title: '', activeElement: null,
    querySelector(sel) {
      if (!elements.has(sel)) elements.set(sel, makeElement(documentStub));
      return elements.get(sel);
    },
    querySelectorAll() { return []; },
    createElement() { return makeElement(documentStub); },
    addEventListener(type, fn) {
      (docListeners[type] = docListeners[type] || []).push(fn);
    },
    contains() { return true; },
  };
  documentStub.body = makeElement(documentStub);
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    Promise, JSON, Math, Date, Object, Array, String, Number, Boolean,
    RegExp, Error, Map, Set, Uint8Array, Uint32Array, Blob, URL,
    AbortController, performance, crypto: require('node:crypto').webcrypto,
    navigator: { language: opts.lang || 'ar' },
    location: { hash: '', hostname: 'example.com',
      href: 'https://example.com/', reload() {} },
    history: { pushState() {}, replaceState() {}, back() {}, forward() {} },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
    },
    document: documentStub,
    fetch: opts.fetch || (() => Promise.reject(new Error('offline in test'))),
    Image: class { set src(v) { this._src = v; } get src() { return this._src; } },
    FileReader: class {},
    alert() {},
    matchMedia: (q) => ({
      matches: !!opts.reducedMotion && q.includes('prefers-reduced-motion'),
      media: q, addEventListener() {},
    }),
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.scrollTo = () => {};
  sandbox.addEventListener = (type, fn) => {
    (winListeners[type] = winListeners[type] || []).push(fn);
  };
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox, { filename: 'index.html-script.js' });
  sandbox.stopTimers();
  sandbox._docListeners = docListeners;
  sandbox._winListeners = winListeners;
  sandbox._storage = storage;
  return sandbox;
}

/* ---------- i18n بمفاتيح ---------- */

test('i18n: قاموسان مكتملان بنفس المفاتيح، EN بلا عربي، ولا مترجم نصي قديم', () => {
  const ctx = loadFrontend();
  const arKeys = Object.keys(ctx.STRINGS_AR).sort();
  const enKeys = Object.keys(ctx.STRINGS_EN).sort();
  assert.deepEqual(enKeys, arKeys);
  assert.ok(arKeys.length > 500, 'عدد المفاتيح: ' + arKeys.length);
  for (const k of enKeys) {
    assert.ok(!/[\u0600-\u06FF]/.test(ctx.STRINGS_EN[k]),
      'عربي في قيمة EN للمفتاح ' + k);
  }
  /* كل t('key') حرفي في المصدر موجود في القاموسين */
  const srcDir = path.join(ROOT, 'src', 'js');
  let used = 0;
  for (const name of fs.readdirSync(srcDir)) {
    const code = fs.readFileSync(path.join(srcDir, name), 'utf8');
    assert.ok(!code.includes('tr' + 'Text'), 'مترجم قديم باقٍ في ' + name);
    for (const m of code.matchAll(/\bt\('([A-Za-z0-9_.]+)'\)/g)) {
      used++;
      assert.ok(ctx.STRINGS_AR[m[1]] != null && ctx.STRINGS_EN[m[1]] != null,
        'مفتاح مفقود: ' + m[1] + ' في ' + name);
    }
  }
  assert.ok(used > 500, 'استخدامات t(): ' + used);
  assert.ok(!html.includes('tr' + 'Text'), 'مترجم قديم باقٍ في index.html المبني');
  /* استبدال المعاملات وتبديل اللغة */
  ctx.S.settings.lang = 'ar';
  assert.equal(ctx.t('notif.newChapter', { title: 'X', chapter: 3 }),
    'فصل جديد من X: الفصل 3');
  ctx.S.settings.lang = 'en';
  assert.equal(ctx.t('notif.newChapter', { title: 'X', chapter: 3 }),
    'New chapter of X: Chapter 3');
  assert.equal(ctx.t('missing.key'), 'missing.key');
  ctx.stopTimers();
});

test('بحث الواجهة: فلاتر ظاهرة، وEN نظيفة وAR كاملة في صفحة البحث', () => {
  const ctx = loadFrontend();
  ctx.view = 'search'; ctx.render();
  let out = ctx.document.querySelector('#app').innerHTML;
  for (const f of ['genre', 'status', 'year', 'sort']) {
    assert.ok(out.includes('data-search-filter="' + f + '"'),
      'فلتر مفقود: ' + f);
  }
  assert.ok(out.includes('كل التصنيفات') && out.includes('الأكثر فصولًا'));
  ctx.S.settings.lang = 'en';
  ctx.render();
  out = ctx.document.querySelector('#app').innerHTML;
  assert.ok(out.includes('All genres') && out.includes('Most chapters'));
  assert.ok(!/[\u0600-\u06FF]/.test(out),
    'عربي باقٍ في بحث EN: ' +
    (out.match(/.{0,40}[\u0600-\u06FF].{0,40}/) || [])[0]);
  ctx.stopTimers();
});

test('بحث محلي محمّل: تطبيع عربي + تصفية + ترتيب', () => {
  const ctx = loadFrontend();
  ctx.normalizeWork({ id: 'w1', title: 'إمبراطورية الظلال', author: 'أ',
    genres: ['أكشن'], status: 'ongoing', year: 2024, chapterCount: 3,
    latestChapter: 3, createdAt: 100, updatedAt: 300 });
  ctx.normalizeWork({ id: 'w2', title: 'قمر موسى', author: 'ب',
    genres: ['دراما'], status: 'completed', year: 2020, chapterCount: 9,
    latestChapter: 9, createdAt: 200, updatedAt: 200 });
  ctx.S.downloads = [{ workId: 'w1', chapter: 1 }, { workId: 'w2', chapter: 1 }];
  ctx.ui.searchQ = 'امبراطوريه';
  assert.deepEqual(
    ctx.searchDownloadedResults().map((w) => w.id), ['w1']);
  ctx.ui.searchQ = '';
  ctx.ui.searchGenre = 'اكشن';
  assert.deepEqual(ctx.searchDownloadedResults().map((w) => w.id), ['w1']);
  ctx.ui.searchGenre = ''; ctx.ui.searchStatus = 'completed';
  assert.deepEqual(ctx.searchDownloadedResults().map((w) => w.id), ['w2']);
  ctx.ui.searchStatus = ''; ctx.ui.searchYear = '2024';
  assert.deepEqual(ctx.searchDownloadedResults().map((w) => w.id), ['w1']);
  ctx.ui.searchYear = ''; ctx.ui.searchSort = 'chapters';
  assert.deepEqual(ctx.searchDownloadedResults().map((w) => w.id),
    ['w2', 'w1']);
  assert.equal(ctx.normalizeArabicSearch('الإمبراطُورِيَّةــ'),
    'الامبراطوريه');
  ctx.stopTimers();
});

test('محوّل الكتالوج في الواجهة يمرّر year/status/genre/sort في الرابط', async () => {
  const urls = [];
  const ctx = loadFrontend({
    storage: { regressor_backend_url: 'http://localhost:8787' },
    fetch: async (url) => {
      urls.push(String(url));
      return { ok: true, status: 200,
        json: async () => ({ works: [], page: 1, total: 0, hasMore: false }) };
    },
  });
  await ctx.SOURCE_ADAPTER.search('catalog', 'قمر',
    { page: 2, limit: 10, genre: 'دراما', status: 'completed',
      year: 2020, sort: 'chapters' });
  const url = urls.filter((u) => u.includes('sort=chapters'))[0] || '';
  for (const part of ['page=2', 'limit=10', 'status=completed',
                      'year=2020', 'sort=chapters']) {
    assert.ok(url.includes(part), 'الرابط ينقصه ' + part + ': ' + url);
  }
  assert.ok(url.includes('genre=' + encodeURIComponent('دراما')));
  ctx.stopTimers();
});

/* ---------- وصولية ---------- */

function luminance(hex) {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
function contrast(a, b) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

test('وصولية: alt لكل صورة، أيقونات زخرفية، تبويبات ومفاتيح، تباين كافٍ', () => {
  const srcDir = path.join(ROOT, 'src', 'js');
  let imgs = 0;
  for (const name of fs.readdirSync(srcDir)) {
    const code = fs.readFileSync(path.join(srcDir, name), 'utf8');
    for (const m of code.matchAll(/<img[^>]*>/g)) {
      imgs++;
      const around = code.slice(m.index, m.index + 160);
      assert.ok(m[0].includes('alt=') || around.includes("t('alt"),
        'صورة بلا alt في ' + name + ': ' + m[0]);
    }
  }
  assert.ok(imgs >= 5, 'صور مفحوصة: ' + imgs);
  const ctx = loadFrontend();
  assert.ok(ctx.ic('search').includes('aria-hidden="true"'));
  const sw = ctx.switchHTML(true, 'toggle-x', '', 'الوضع الليلي');
  assert.ok(sw.includes('role="switch"') && sw.includes('aria-checked="true"') &&
    sw.includes('aria-label="الوضع الليلي"'));
  ctx.view = 'library'; ctx.render();
  const lib = ctx.document.querySelector('#app').innerHTML;
  assert.ok(lib.includes('role="tablist"') && lib.includes('aria-selected='));
  const cover = ctx.coverHTML(ctx.normalizeWork({
    id: 'cv', title: 'T', coverUrl: 'https://example.com/c.png',
    genres: [], chapterCount: 1 }), false);
  assert.ok(cover.includes('alt="غلاف عمل T"'));
  /* تباين: فاتح وداكن */
  const css = fs.readFileSync(path.join(ROOT, 'src', 'css', 'app.css'), 'utf8');
  const light = css.match(/body\.theme-light\{([^}]*)\}/)[1];
  const varOf = (block, name) =>
    block.match(new RegExp(name + ':(#[0-9a-fA-F]{6})'))[1];
  assert.ok(contrast(varOf(light, '--faint'), '#f4f6f9') >= 4.5,
    'faint فاتح: ' + contrast(varOf(light, '--faint'), '#f4f6f9'));
  assert.ok(contrast(varOf(light, '--muted'), '#ffffff') >= 4.5);
  assert.ok(contrast(varOf(light, '--text'), '#f4f6f9') >= 4.5);
  const rootBlock = css.match(/:root\{([^}]*)\}/)[1];
  assert.ok(contrast(varOf(rootBlock, '--faint'), '#000000') >= 4.5,
    'faint داكن: ' + contrast(varOf(rootBlock, '--faint'), '#000000'));
  assert.ok(contrast(varOf(rootBlock, '--muted'), '#161616') >= 4.5);
  assert.ok(css.includes(':focus-visible'), 'مؤشر تركيز مرئي');
  ctx.stopTimers();
});

test('focus trap وEsc واستعادة التركيز في النافذة والدرج', () => {
  const ctx = loadFrontend();
  const doc = ctx.document;
  const opener = makeElement(doc);
  const btn1 = makeElement(doc); btn1.tagName = 'BUTTON';
  const btn2 = makeElement(doc); btn2.tagName = 'BUTTON';
  const modalBox = doc.querySelector('#modalBox');
  modalBox.querySelector = () => null;
  modalBox.querySelectorAll = () => [btn1, btn2];
  doc.activeElement = opener;
  ctx.openModal('<h3>عنوان</h3>');
  assert.equal(doc.activeElement, btn1, 'التركيز يدخل النافذة');
  assert.ok(doc.querySelector('#modalWrap').classList.contains('open'));
  /* Tab من الأخير يعود للأول، وShift+Tab من الأول يذهب للأخير */
  doc.activeElement = btn2;
  let prevented = false;
  ctx.trapTab(modalBox, { shiftKey: false,
    preventDefault() { prevented = true; } });
  assert.equal(doc.activeElement, btn1);
  assert.ok(prevented);
  ctx.trapTab(modalBox, { shiftKey: true, preventDefault() {} });
  assert.equal(doc.activeElement, btn2);
  /* Esc يغلق النافذة أولًا ويعيد التركيز */
  const keydowns = ctx._docListeners.keydown || [];
  assert.ok(keydowns.length >= 1);
  keydowns.forEach((fn) => fn({ key: 'Escape' }));
  assert.ok(!doc.querySelector('#modalWrap').classList.contains('open'));
  assert.equal(doc.activeElement, opener, 'التركيز استُعيد لزر الفتح');
  ctx.stopTimers();
});

test('prefers-reduced-motion: CSS وJS (كاروسيل/تمرير ناعم/تلقائي)', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src', 'css', 'app.css'), 'utf8');
  assert.ok(css.includes('@media(prefers-reduced-motion:reduce)'));
  const ctx = loadFrontend({ reducedMotion: true });
  assert.equal(ctx.prefersReducedMotion(), true);
  assert.equal(ctx.scrollBehavior(), 'auto');
  ctx.startCarousel();
  assert.equal(ctx.timers.carousel, null, 'لا كاروسيل تلقائي');
  ctx.ui.reader = { auto: true };
  ctx.startAutoScroll();
  assert.equal(ctx.ui.reader.auto, false, 'لا تمرير تلقائي');
  ctx.stopTimers();
  const ctx2 = loadFrontend({ reducedMotion: false });
  assert.equal(ctx2.prefersReducedMotion(), false);
  assert.equal(ctx2.scrollBehavior(), 'smooth');
  ctx2.stopTimers();
});

/* ---------- أخطاء وهياكل تحميل ---------- */

test('معالج أخطاء عام: تنبيه واضح بلا تسريب تفاصيل، وإعادة/رئيسية', () => {
  const ctx = loadFrontend();
  const box = ctx.document.querySelector('#appError');
  const errHandlers = ctx._winListeners.error || [];
  const rejHandlers = ctx._winListeners.unhandledrejection || [];
  assert.ok(errHandlers.length >= 1, 'window.onerror مسجّل');
  assert.ok(rejHandlers.length >= 1, 'unhandledrejection مسجّل');
  errHandlers.forEach((fn) => fn({ message: 'secret-db-detail-xyz' }));
  assert.equal(box.hidden, false);
  assert.ok(box.innerHTML.includes('data-action="error-reload"'));
  assert.ok(box.innerHTML.includes('data-action="error-home"'));
  assert.ok(!box.innerHTML.includes('secret-db-detail-xyz'),
    'لا تسريب تفاصيل حساسة');
  ctx.hideAppError();
  assert.equal(box.hidden, true);
  ctx._appErrorShownAt = 0;
  rejHandlers.forEach((fn) => fn({ reason: new Error('another-secret') }));
  assert.equal(box.hidden, false);
  assert.ok(!box.innerHTML.includes('another-secret'));
  ctx.stopTimers();
});

test('هياكل تحميل Skeleton للقوائم أثناء الجلب', () => {
  const ctx = loadFrontend({
    storage: { regressor_backend_url: 'http://localhost:8787' },
    fetch: () => new Promise(() => {}),
  });
  const rows = ctx.skeletonRowsHTML(3);
  assert.ok(rows.includes('skeleton-row') && rows.includes('aria-busy="true"'));
  assert.ok(ctx.skeletonGridHTML(2).includes('skeleton-grid'));
  ctx.ui.recs = { state: 'loading', list: [], at: Date.now() };
  ctx.view = 'recommendations'; ctx.render();
  assert.ok(ctx.document.querySelector('#app').innerHTML
    .includes('skeleton-rows'), 'توصيات skeleton');
  ctx.ui.leaderboard = { state: 'loading', list: [], at: Date.now() };
  ctx.view = 'leaderboard'; ctx.render();
  assert.ok(ctx.document.querySelector('#app').innerHTML
    .includes('skeleton-rows'), 'ترتيب skeleton');
  ctx.stopTimers();
});

/* ---------- حالة وتخزين وبناء ---------- */

test('حالة وتخزين: حفظ محلي يبقى، وتطبيع عمل الكتالوج', () => {
  const ctx = loadFrontend();
  ctx.S.favorites = ['w1'];
  ctx.save();
  const raw = ctx._storage.get('regressor_manga_v1');
  assert.ok(raw && JSON.parse(raw).favorites.includes('w1'));
  const w = ctx.normalizeWork({ id: 'w9', title: 'T', genres: ['أكشن'],
    status: 'completed', year: 2022, chapterCount: 7, latestChapter: 7,
    coverUrl: '/uploads/x.png', updatedAt: 123 });
  assert.equal(w.chapters, 7);
  assert.equal(ctx.statusLabel(w), 'مكتمل');
  ctx.S.settings.lang = 'en';
  assert.equal(ctx.statusLabel(w), 'Completed');
  ctx.stopTimers();
});

test('بناء الوحدات: src منفصلة تنتج index.html الحالي المطابق للنسخ', async () => {
  for (const rel of ['src/index.html', 'src/css/app.css',
                     'src/js/00-i18n.js', 'tools/build.mjs']) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), 'مفقود: ' + rel);
  }
  const template = fs.readFileSync(path.join(ROOT, 'src/index.html'), 'utf8');
  assert.ok(template.includes('/*__BUILD_CSS__*/'));
  assert.ok(template.includes('/*__BUILD_JS__*/'));
  const { buildHtml } = await import(
    'file://' + path.join(ROOT, 'tools', 'build.mjs'));
  const built = buildHtml(ROOT);
  assert.equal(built, html, 'الناتج مطابق index.html');
  assert.equal(built,
    fs.readFileSync(path.join(ROOT, 'manga-site.html'), 'utf8'),
    'نسخة manga-site.html مطابقة');
  assert.ok(built.includes('manifest.webmanifest') &&
    built.includes('STRINGS_AR') && built.includes('STRINGS_EN'));
});
