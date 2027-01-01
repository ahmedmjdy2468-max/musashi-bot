'use strict';
/* اختبارات منطق الواجهة وانحدار الصفحات (المرحلة 2):
 * تحميل سكربت index.html فعليًا في Node ببدائل DOM خفيفة.
 * التشغيل: npm test (من مجلد backend) */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const HTML_PATH = path.join(__dirname, '..', '..', 'index.html');
const html = fs.readFileSync(HTML_PATH, 'utf8');
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];

function makeElement() {
  const el = {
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
  return el;
}

function loadFrontend(seedStorage, fetchImpl) {
  const storage = new Map(Object.entries(seedStorage || {}));
  const elements = new Map();
  const documentStub = {
    body: makeElement(),
    documentElement: { style: { setProperty() {} }, lang: 'ar', dir: 'rtl' },
    title: '',
    activeElement: null,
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
    AbortController, performance, crypto: require('node:crypto').webcrypto,
    navigator: { language: 'ar' },
    location: { hash: '', hostname: 'example.com', href: 'https://example.com/' },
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
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.scrollTo = () => {};
  sandbox.addEventListener = () => {};
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox, { filename: 'index.html-script.js' });
  sandbox.stopTimers();
  return sandbox;
}

test('لا بذور وهمية ولا كتالوج ثابت في الواجهة (مرحلة 3)', () => {
  for (const banned of ['READERS_SEED', 'seedComments', 'rec-seed-',
    'BASE_READ_MIN', 'completedBaseline:268', 'streakAttempts:3',
    'var WORKS', 'readerPages', 'PAGE_LINES', 'PAGE_SFX']) {
    assert.ok(!html.includes(banned), 'وجدت بذرة/بيانات وهمية: ' + banned);
  }
  assert.ok(html.includes("registerLicensed('catalog'"),
    'محوّل كتالوج الموقع المرخّص مسجّل');
  assert.ok(html.includes('vAdminCatalog'), 'صفحة إدارة المشرف موجودة');
  assert.ok(html.includes('SOURCE_BACKEND_URL'), 'إعداد رابط الخادم موجود');
});

test('ضيف جديد: حالة فارغة صادقة وإحصائيات صفرية', () => {
  const ctx = loadFrontend();
  assert.equal(ctx.S.favorites.length, 0);
  assert.equal(ctx.S.lists.length, 0);
  assert.equal(ctx.S.history.length, 0);
  assert.equal(ctx.S.profile.username, '');
  assert.equal(ctx.isLoggedIn(), false);
  assert.equal(ctx.backendUrl(), ''); /* example.com: لا باكند افتراضي */
  assert.equal(ctx.totalReadMin(), 0);
  assert.equal(ctx.completedChapters(), 0);
  assert.equal(ctx.streakDays(), 0);
  assert.equal(ctx.myRank(), null);
});

test('انحدار: كل الصفحات تُرسم بلا باكند (تدهور رشيق)', () => {
  const ctx = loadFrontend();
  const views = ['home', 'search', 'library', 'downloads', 'settings',
    'suggestions', 'recommendations', 'sources', 'leaderboard', 'profile',
    'editProfile', 'stats', 'updates', 'lists', 'storage', 'notifications',
    'auth', 'adminCatalog'];
  for (const v of views) {
    ctx.view = v; ctx.viewParam = null;
    ctx.render();
    const out = ctx.document.querySelector('#app').innerHTML;
    assert.ok(out.length > 50, 'صفحة فارغة: ' + v);
  }
  /* بلا باكند: لا عمل وهمي، حالة صادقة */
  ctx.view = 'home'; ctx.render();
  assert.ok(ctx.document.querySelector('#app').innerHTML
    .includes('الكتالوج يحتاج الخادم'));
  ctx.view = 'detail'; ctx.viewParam = 'hunter'; ctx.render();
  assert.ok(ctx.document.querySelector('#app').innerHTML
    .includes('الكتالوج يحتاج الخادم'));
  ctx.view = 'comments'; ctx.viewParam = 'hunter'; ctx.render();
  const comments = ctx.document.querySelector('#app').innerHTML;
  assert.ok(comments.includes('التعليقات تحتاج الخادم'));
  ctx.view = 'leaderboard'; ctx.render();
  assert.ok(ctx.document.querySelector('#app').innerHTML.includes('الترتيب يحتاج الخادم'));
  ctx.view = 'recommendations'; ctx.render();
  assert.ok(ctx.document.querySelector('#app').innerHTML.includes('التوصيات تحتاج الخادم'));
  ctx.stopTimers();
});

test('إنجليزية كاملة: لا عربي واجهة في الصفحات الجديدة والفارغة', () => {
  const ctx = loadFrontend();
  ctx.S.settings.lang = 'en';
  const views = ['home', 'search', 'library', 'downloads', 'settings',
    'suggestions', 'recommendations', 'sources', 'leaderboard', 'profile',
    'editProfile', 'stats', 'updates', 'lists', 'storage', 'notifications',
    'auth', 'adminCatalog'];
  const arabic = /[\u0600-\u06FF]/;
  for (const v of views) {
    ctx.view = v; ctx.viewParam = null; ctx.render();
    const out = ctx.document.querySelector('#app').innerHTML;
    const m = out.match(/.{0,40}[\u0600-\u06FF].{0,40}/);
    assert.ok(!arabic.test(out), 'عربي باقٍ في EN/' + v + ': ' + (m && m[0]));
  }
  for (const [v, param] of [['detail', 'hunter'], ['comments', 'hunter']]) {
    ctx.view = v; ctx.viewParam = param; ctx.render();
    const out = ctx.document.querySelector('#app').innerHTML;
    const m = out.match(/.{0,40}[\u0600-\u06FF].{0,40}/);
    assert.ok(!arabic.test(out), 'عربي باقٍ في EN/' + v + ': ' + (m && m[0]));
  }
  ctx.stopTimers();
});

test('نشاط حقيقي يحسب الوقت والستريك وXP', () => {
  const ctx = loadFrontend();
  const today = ctx.dayKey(Date.now());
  ctx.S.activityLog.push({ id: 'a1', workId: 'hunter', seconds: 1800, day: today, at: Date.now() });
  ctx.S.completedKeys['hunter:1'] = 1;
  assert.equal(ctx.totalReadMin(), 30);
  assert.equal(ctx.todayReadMin(), 30);
  assert.equal(ctx.streakDays(), 1);
  assert.equal(ctx.longestSessionMin(), 30);
  const info = ctx.myXpInfo();
  assert.equal(info.xp, 10 + 6);
  assert.ok(info.badge.includes('Lv'));
  assert.deepEqual(ctx.mostReadWorks(), [['hunter', 30]]);
});

test('مزامنة: دمج ضيف بلا فقد وآخر تحديث يفوز لكل سجل', () => {
  const ctx = loadFrontend();
  const t0 = Date.now() + 100000;
  ctx.S.favorites = ['hunter'];
  ctx.S.progress = { hunter: { chapter: 5, page: 2, pages: 9, at: t0 } };
  ctx.S.syncMeta.stamps['progress:hunter'] = t0;
  ctx.save();
  /* سجلات قادمة من الحساب (جهاز آخر) */
  const applied = ctx.applySyncRecords([
    { kind: 'favorite', id: 'witch', data: { workId: 'witch' }, updatedAt: t0 + 1000, deleted: false },
    { kind: 'progress', id: 'hunter', data: { workId: 'hunter', chapter: 9, page: 1, pages: 9, at: t0 + 2000 }, updatedAt: t0 + 2000, deleted: false },
    { kind: 'progress', id: 'witch', data: { workId: 'witch', chapter: 3, page: 1, pages: 8, at: t0 }, updatedAt: t0, deleted: false },
    { kind: 'list', id: 'l-srv', data: { id: 'l-srv', name: 'من الجهاز الآخر', items: ['witch'] }, updatedAt: t0 + 3000, deleted: false },
  ]);
  assert.equal(applied, 4);
  assert.deepEqual(ctx.S.favorites.slice().sort(), ['hunter', 'witch']); /* اتحاد بلا فقد */
  assert.equal(ctx.S.progress.hunter.chapter, 9); /* الأحدث يفوز */
  assert.equal(ctx.S.progress.witch.chapter, 3);
  assert.equal(ctx.S.lists.length, 1);
  /* نسخة أقدم لا تطغى */
  ctx.applySyncRecords([
    { kind: 'progress', id: 'hunter', data: { workId: 'hunter', chapter: 5, page: 2, pages: 9, at: t0 }, updatedAt: t0, deleted: false },
  ]);
  assert.equal(ctx.S.progress.hunter.chapter, 9);
  /* حذف من جهاز آخر ينتقل */
  ctx.applySyncRecords([
    { kind: 'favorite', id: 'witch', data: {}, updatedAt: t0 + 9000, deleted: true },
  ]);
  assert.deepEqual(ctx.S.favorites, ['hunter']);
  const push = ctx.collectPushRecords(true);
  assert.ok(push.some((r) => r.kind === 'favorite' && r.id === 'hunter'));
  assert.ok(push.some((r) => r.kind === 'favorite' && r.id === 'witch' && r.deleted));
});

test('اسم مستخدم: كلمات النظام محجوزة وأسماء القراء الوهميين متاحة', () => {
  const ctx = loadFrontend();
  assert.equal(ctx.checkUsernameLocal('admin').state, 'taken');
  assert.equal(ctx.checkUsernameLocal('sara').state, 'available');
  assert.equal(ctx.checkUsernameLocal('musashi').state, 'available');
  assert.equal(ctx.checkUsernameLocal('ab').state, 'invalid');
  assert.equal(ctx.checkUsernameLocal('Bad Name').state, 'invalid');
});

test('ترحيل مرحلة 1: حذف البذور وتحويل وقت القراءة الفعلي لنشاط', () => {
  const t = Date.now();
  const phase1 = {
    favorites: [], hiddenSugg: [], searchHistory: [], downloads: [],
    comments: { hunter: [{ name: 'ليان', text: 'بذرة', at: t }] },
    lists: [
      { id: 'l1', name: 'أقرأها حاليًا', items: ['aristocrat', 'hunter'] },
      { id: 'l2', name: 'للقراءة لاحقًا', items: ['witch'] },
      { id: 'l3', name: 'أعمال مكتملة', items: ['northern'] },
      { id: 'l4', name: 'الأفضل عندي', items: ['loop7', 'estate'] },
    ],
    history: [
      { workId: 'aristocrat', chapter: 85, at: t - 1 },
      { workId: 'swordgod', chapter: 51, at: t - 2 },
      { workId: 'years30', chapter: 28, at: t - 3 },
      { workId: 'years30', chapter: 25, at: t - 4 },
      { workId: 'hunter', chapter: 97, at: t - 5 },
      { workId: 'loop7', chapter: 41, at: t - 6 },
    ],
    progress: { aristocrat: { chapter: 85, page: 8, pages: 8, at: t } },
    completedKeys: { 'aristocrat:85': 1, 'hunter:1': 1 },
    completedBaseline: 268, readerSeedId: 'musashi',
    extraReadSec: 600, todayReadMin: 14, streakAttempts: 3,
    recommendations: [{ id: 'rec-seed-1', from: 'runaway', to: 'villainfamily' }],
    recVotes: {}, notifications: [{ id: 'n1', text: 'بذرة', at: t, read: false }],
    profile: { name: 'Musashi', username: 'musashi', bio: 'بذرة', avatarGrad: 6, coverGrad: 1 },
    ownerId: 'u-old', loggedOut: false,
    privacy: { showEmail: false, showLibrary: true, showComments: true },
    settings: { theme: 'amoled', accent: 'sky', lang: 'ar' },
    sources: [],
  };
  const ctx = loadFrontend({
    regressor_manga_v1: JSON.stringify(phase1),
  });
  assert.equal(ctx.S.lists.length, 0);
  assert.equal(ctx.S.history.length, 0);
  assert.equal(ctx.S.notifications.length, 0);
  assert.equal(ctx.S.recommendations, undefined);
  assert.equal(ctx.S.comments, undefined);
  assert.equal(ctx.S.profile.username, '');
  assert.equal(ctx.completedChapters(), 1); /* hunter:1 الحقيقي فقط، لا 268 */
  assert.equal(ctx.totalReadMin(), 10); /* 600 ثانية فعلية */
  assert.equal(ctx.S.phase2Migrated, true);
});

/* ===== المرحلة 3: كتالوج حقيقي وقارئ صور ===== */
function catalogFetchStub() {
  const worksPage1 = [1, 2].map((i) => ({
    id: 'work-' + i, title: 'Licensed Work ' + i, author: 'Owner',
    description: 'A licensed title.', genres: ['Action'],
    status: 'ongoing', year: 2026, coverUrl: '/uploads/cover' + i + '.png',
    chapterCount: 1, latestChapter: 1,
    createdAt: Date.now(), updatedAt: Date.now(),
  }));
  const work3 = { ...worksPage1[0], id: 'work-3', title: 'Licensed Work 3' };
  return (url) => {
    const u = String(url);
    const json = (obj) => Promise.resolve({
      ok: true, status: 200, json: () => Promise.resolve(obj),
    });
    if (u.includes('/api/reader/works?ids=') || u.includes('/api/catalog/works?ids=')) {
      return json({ works: worksPage1, total: 2, page: 1, limit: 2, hasMore: false });
    }
    if (u.includes('/api/search?') || u.includes('/api/catalog/works?')) {
      if (u.includes('page=2')) {
        return json({ works: [work3], total: 3, page: 2, limit: 2, hasMore: false });
      }
      return json({ works: worksPage1, total: 3, page: 1, limit: 2, hasMore: true });
    }
    if (u.includes('/chapters/1/pages')) {
      return json({
        work: { id: 'work-1', title: 'Licensed Work 1' },
        chapter: { id: 'ch-1', number: 1, pageCount: 3 },
        pages: [1, 2, 3].map((n) => ({
          id: 'pg-' + n, pageNumber: n, url: '/uploads/p' + n + '.png',
        })),
      });
    }
    if (u.endsWith('/chapters')) {
      return json({ chapters: [{ id: 'ch-1', workId: 'work-1', number: 1, title: 'Start', pageCount: 3 }] });
    }
    if (u.includes('/api/reader/works/work-1') || u.includes('/api/catalog/works/work-1')) {
      return json({
        work: worksPage1[0],
        chapters: [{ id: 'ch-1', workId: 'work-1', number: 1, title: 'Start', pageCount: 3 }],
      });
    }
    if (u.includes('/api/interface')) {
      return json({ sources: [
        { id: 'catalog', available: true },
        { id: 'mangadex', available: false, unavailableDetail: 'المصدر الرسمي MangaDex غير مفعّل.' },
        { id: 'owner', available: false, unavailableDetail: 'مصدر المالك غير متاح: لا مفتاح.' },
      ] });
    }
    if (u.includes('/api/catalog/genres')) {
      return json({ genres: [{ genre: 'Action', count: 3 }] });
    }
    return Promise.reject(new Error('unexpected fetch ' + u));
  };
}

test('مرحلة 3: كتالوج فارغ/بلا باكند حالة صادقة في كل القوائم', () => {
  const ctx = loadFrontend();
  for (const v of ['home', 'suggestions', 'updates']) {
    ctx.view = v; ctx.render();
    const out = ctx.document.querySelector('#app').innerHTML;
    assert.ok(out.includes('الكتالوج يحتاج الخادم'), v);
    assert.ok(!out.includes('SSS-Class'), 'لا عمل وهمي في ' + v);
  }
  ctx.ui.searchQ = 'anything'; ctx.ui.searchChip = 'all';
  assert.ok(ctx.searchResultsHTML().includes('الكتالوج يحتاج الخادم'));
  ctx.ui.searchChip = 'teamx';
  assert.ok(ctx.searchResultsHTML().includes('لا أعمال من هذا المصدر بعد'));
  ctx.stopTimers();
});

test('مرحلة 3: ترقيم وتمرير لا نهائي منطقيًا + بحث + أغلفة حقيقية', async () => {
  const ctx = loadFrontend(
    { regressor_backend_url: 'http://localhost:8787' }, catalogFetchStub());
  const list = await ctx.fetchCatalogList('home', { sort: 'updated', limit: 24 });
  assert.equal(list.state, 'ok');
  assert.equal(list.items.length, 2);
  assert.equal(list.total, 3);
  assert.equal(list.hasMore, true);
  assert.ok(list.items[0].coverUrl.endsWith('/uploads/cover1.png'));
  assert.ok(ctx.workCard(list.items[0]).includes('cover-photo'));
  assert.ok(ctx.workCard(list.items[0]).includes('loading="lazy"'));
  await ctx.fetchCatalogList('home', { sort: 'updated', limit: 24 }, { append: true });
  const after = ctx.catalogList('home');
  assert.equal(after.items.length, 3);
  assert.equal(after.hasMore, false);
  assert.equal(new Set(after.items.map((w) => w.id)).size, 3);
  ctx.view = 'home'; ctx.render();
  const home = ctx.document.querySelector('#app').innerHTML;
  assert.ok(home.includes('Licensed Work 1'));
  assert.ok(home.includes('3 عمل'));
  ctx.stopTimers();
});

test('مرحلة 3: قارئ صور حقيقية وإعادة محاولة وبلاغ وموضع وتكبير', async () => {
  const ctx = loadFrontend(
    { regressor_backend_url: 'http://localhost:8787' }, catalogFetchStub());
  ctx.openChapter('work-1', 1);
  /* انتظر تحميل الفصل من الباكند الوهمي في الاختبار */
  for (let i = 0; i < 20 && ctx.ui.reader.state === 'loading'; i++) {
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.equal(ctx.ui.reader.state, 'ok');
  assert.equal(ctx.readerPageCount(), 3);
  const htmlPages = ctx.readerPageImagesHTML(ctx.ui.reader);
  assert.ok(htmlPages.includes('data-page-img="1"'));
  assert.ok(htmlPages.includes('loading="lazy"'), 'صور لاحقة كسولة');
  assert.ok(htmlPages.includes('loading="eager"'), 'أول صفحتين فوريتان');
  assert.ok(htmlPages.includes('data-action="page-retry"'));
  assert.ok(htmlPages.includes('تبليغ عن صفحة معطوبة'));
  assert.ok(htmlPages.includes('/uploads/p1.png'));
  /* موضع دقيق: صفحة + نسبة تمرير يُحفظ ويُستعاد في التقدم */
  ctx.ui.reader.page = 2;
  ctx.ui.reader.scrollRatio = 0.42;
  ctx.saveReaderProgress();
  assert.equal(ctx.S.progress['work-1'].page, 2);
  assert.equal(ctx.S.progress['work-1'].scrollRatio, 0.42);
  assert.equal(ctx.S.progress['work-1'].pages, 3);
  /* تكبير نقر مزدوج ثم إعادة */
  ctx.toggleReaderZoom(2, 100, 100);
  assert.equal(ctx.ui.reader.zoom.scale, 2);
  ctx.toggleReaderZoom(2, 100, 100);
  assert.equal(ctx.ui.reader.zoom.scale, 1);
  ctx.stopTimers();
});

test('مرحلة 3: إنجليزية بلا عربي واجهة مع عمل كتالوج وإدارة ضيف', () => {
  const ctx = loadFrontend();
  ctx.S.settings.lang = 'en';
  ctx.normalizeWork({
    id: 'en-work', title: 'English Title', author: 'Owner',
    description: 'Desc', genres: ['Action'], status: 'ongoing',
    year: 2026, coverUrl: '', chapterCount: 2, latestChapter: 2,
    updatedAt: Date.now(),
  });
  ctx.CATALOG_DETAIL['en-work'] = {
    state: 'ok',
    chapters: [{ id: 'c1', number: 1, title: '', pageCount: 5 },
      { id: 'c2', number: 2, title: '', pageCount: 5 }],
  };
  const arabic = /[\u0600-\u06FF]/;
  for (const [v, param] of [['detail', 'en-work'], ['adminCatalog', null],
    ['home', null], ['suggestions', null], ['updates', null]]) {
    ctx.view = v; ctx.viewParam = param; ctx.render();
    const out = ctx.document.querySelector('#app').innerHTML;
    const m = out.match(/.{0,40}[\u0600-\u06FF].{0,40}/);
    assert.ok(!arabic.test(out), 'عربي باقٍ في EN/' + v + ': ' + (m && m[0]));
  }
  ctx.ui.reader = {
    workId: 'en-work', chapter: 1, page: 1, state: 'ok',
    pages: [{ id: 'p1', pageNumber: 1, url: '/uploads/p1.png' }],
    chapters: [], zoom: { scale: 1, tx: 0, ty: 0, page: 1 },
  };
  const readerOut = ctx.readerPageImagesHTML(ctx.ui.reader);
  assert.ok(!arabic.test(readerOut), 'عربي باقٍ في قارئ EN');
  ctx.stopTimers();
});

test('كلمة المرور: العين لا تتداخل مع النقاط وعدّاد القوة عربي واضح', () => {
  assert.ok(html.includes('.field .pass-wrap input{direction:ltr;text-align:left;padding-left:58px;padding-right:16px}'));
  assert.ok(html.includes('.pass-toggle{position:absolute;left:4px;'));
  assert.ok(html.includes('width:44px;height:44px'));
  assert.ok(html.includes('قوة كلمة المرور: {score} من 4'));
  assert.ok(!html.includes('"passwordCriteriaCount":"{score} من 4"'));
});

test('أنيميشن تحميل موساشي: عملة مون وكاتانا وهياكل وتقليل حركة', () => {
  assert.match(html, /musashi-loader/);
  assert.match(html, /mon-coin/);
  assert.match(html, /katanaSlash/);
  assert.match(html, /prefers-reduced-motion:reduce\)\{\.musashi-loader/);
  const ctx = loadFrontend();
  assert.match(ctx.skeletonGridHTML(2), /musashi-loader/);
  assert.match(ctx.skeletonRowsHTML(2), /musashi-loader/);
  ctx.stopTimers();
});

test('أحجام التخزين بالعربية: الرقم قبل الوحدة ولا تنكسر القيمة', () => {
  assert.ok(html.includes('.kv .v{font-weight:800;white-space:nowrap}'));
  const ctx = loadFrontend();
  assert.equal(ctx.fmtBytes(0), '0 بايت');
  assert.equal(ctx.fmtBytes(4608), '4.5 كيلوبايت');
  assert.equal(ctx.fmtBytes(1.19 * 1048576), '1.19 ميغابايت');
  assert.equal(ctx.fmtBytes(10 * 1073741824), '10.00 غيغابايت');
  ctx.S.settings.lang = 'en';
  assert.equal(ctx.fmtBytes(4608), '4.5 KB');
  ctx.stopTimers();
});

test('نصوص التخزين والاستيراد عربية بلا وحدات أو صيغ ظاهرة للمستخدم', () => {
  assert.ok(html.includes('أكثر من 15 ميغابايت'));
  assert.ok(!html.includes('أكثر من 15MB'));
  assert.ok(html.includes('استيراد فصل من ملفك المضغوط'));
  assert.ok(html.includes('تصدير ملف الفصل (اختياري)'));
  assert.ok(!html.includes('استيراد فصل من ملفك (ZIP/CBZ)'));
  assert.ok(!html.includes('تصدير CBZ (ثانوي)'));
  assert.ok(!html.includes("tt('تصدير CBZ'"));
  assert.ok(!html.includes('مجلد التنزيلات (Downloads)'));
});
