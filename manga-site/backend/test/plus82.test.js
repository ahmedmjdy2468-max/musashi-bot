'use strict';
/* اختبارات 8.2.0: نسخ احتياطي/استعادة، نسخ تلقائي (تقليم 3)،
 * استيراد/تصدير ZIP-CBZ، حالة التثبيت، ورسائل مهمة (مشرف فقط).
 * قواعد وسيرفرات محلية مؤقتة فقط — لا بيانات إنتاج ولا محتوى خارجي. */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

process.env.ADMIN_EMAIL = 'plus82-admin@example.com';
process.env.NODE_ENV = 'test';
delete process.env.SMTP_HOST;

const { createApp } = require('../app');
const SITE_DIR = path.join(__dirname, '..', '..');
const html = fs.readFileSync(path.join(SITE_DIR, 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];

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
function loadFrontend() {
  const storage = new Map();
  const elements = new Map();
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    Promise, JSON, Math, Date, Object, Array, String, Number, Boolean,
    RegExp, Error, Map, Set, Uint8Array, Uint32Array, Blob, URL,
    TextEncoder, TextDecoder, DecompressionStream, Response,
    AbortController, performance, crypto: crypto.webcrypto,
    navigator: { language: 'ar', userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/120' },
    location: { hash: '', hostname: 'example.com', origin: '',
      href: 'https://example.com/manga', protocol: 'https:' },
    history: { pushState() {}, replaceState() {}, back() {}, forward() {} },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
    },
    document: {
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
    },
    fetch: () => Promise.reject(new Error('offline in test')),
    Image: class { set src(v) { this._src = v; } get src() { return this._src; } },
    FileReader: class {},
    alert() {},
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.scrollTo = () => {};
  sandbox.addEventListener = () => {};
  sandbox.matchMedia = () => ({ matches: false });
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox, { filename: 'index.html-script.js' });
  sandbox.stopTimers();
  return sandbox;
}

test('نسخة احتياطية: إنشاء وتحقق صيغة/إصدار ودمج واستبدال', () => {
  const sb = loadFrontend();
  sb.S.favorites = ['w1'];
  sb.S.lists = [{ id: 'l1', name: 'قائمتي', items: ['w1'] }];
  sb.S.history = [{ id: 'h1', workId: 'w1', chapter: 3, at: 1000 }];
  sb.S.progress = { w1: { chapter: 3, page: 5, at: 1000 } };
  const backup = sb.makeBackup();
  assert.equal(backup.schema, 'musashi-manga-backup');
  assert.equal(backup.version, 1);
  const checked = sb.validateBackupSafe(backup);
  assert.equal(checked.ok, true);
  assert.equal(checked.counts.favorites, 1);
  assert.equal(checked.counts.lists, 1);

  assert.equal(sb.validateBackupSafe(null).ok, false);
  assert.equal(sb.validateBackupSafe({ schema: 'x', version: 1, data: {} }).ok, false);
  assert.equal(sb.validateBackupSafe(
    { schema: 'musashi-manga-backup', version: 99, data: {} }).ok, false);
  assert.equal(sb.validateBackupSafe(
    { schema: 'musashi-manga-backup', version: 1,
      data: { lists: [{ id: 'x', items: 'no' }] } }).ok, false);
  assert.equal(sb.validateBackupSafe(
    { schema: 'musashi-manga-backup', version: 1,
      data: { favorites: 'no' } }).ok, false);

  /* دمج: لا يحذف الحالي ويضيف الجديد، والتقدم الأحدث يفوز */
  sb.S.favorites = ['w2'];
  sb.S.progress = { w1: { chapter: 9, page: 1, at: 5000 } };
  sb.applyBackup(checked.data, 'merge');
  assert.deepEqual([...sb.S.favorites].sort(), ['w1', 'w2']);
  assert.equal(sb.S.progress.w1.chapter, 9);
  assert.equal(sb.S.lists.length, 1);

  /* استبدال: المكتبة كما في النسخة تمامًا */
  sb.applyBackup(checked.data, 'replace');
  assert.deepEqual([...sb.S.favorites], ['w1']);
  assert.equal(sb.S.progress.w1.chapter, 3);
});

test('نسخ تلقائي: تقليم أحدث 3 ومهلة اليومين', () => {
  const sb = loadFrontend();
  const mk = (at) => ({ id: 'bk-' + at, at, size: 1, counts: {}, data: {} });
  const pruned = sb.pruneAutoBackups([mk(1), mk(5), mk(3), mk(4), mk(2)]);
  assert.deepEqual(pruned.map((b) => b.at), [5, 4, 3]);

  sb.S.settings.autoBackup = true;
  const first = sb.maybeAutoBackup(false);
  assert.ok(first, 'أول نسخة تلقائية تُحفظ فورًا');
  assert.equal(sb.maybeAutoBackup(false), null,
    'لا نسخة ثانية قبل مرور يومين');
  for (let i = 0; i < 4; i++) sb.storeAutoBackup(sb.makeBackup(), Date.now() + i + 1);
  assert.equal(sb.listAutoBackups().length, 3, 'يبقى أحدث 3 فقط');
});

test('ZIP: تصدير stored ثم قراءة واستيراد صور مرتبة طبيعيًا', async () => {
  const sb = loadFrontend();
  const blob = sb.makeZipBlob([
    { name: '010.jpg', data: new Uint8Array([10, 10, 10]) },
    { name: '002.jpg', data: new Uint8Array([2, 2]) },
    { name: 'readme.txt', data: new Uint8Array([9]) },
  ]);
  const buffer = await blob.arrayBuffer();
  const entries = sb.parseZipEntries(buffer);
  assert.equal(entries.length, 3);
  const checked = sb.validateZipEntries(entries);
  assert.equal(checked.ok, true);
  assert.equal(checked.images.length, 2);
  const images = await sb.extractZipImages(buffer);
  assert.deepEqual(images.map((i) => i.name), ['002.jpg', '010.jpg']);
  assert.deepEqual([...images[0].data], [2, 2]);

  /* أرشيف بلا صور وملف ليس ZIP يُرفضان بوضوح */
  const noImages = await sb.makeZipBlob([
    { name: 'a.txt', data: new Uint8Array([1]) }]).arrayBuffer();
  await assert.rejects(() => sb.extractZipImages(noImages), /لا صور/);
  await assert.rejects(
    () => sb.extractZipImages(new Uint8Array([1, 2, 3]).buffer), /مضغوط/);
});

test('ZIP deflate: فك ضغط فصل CBZ مضغوط فعليًا', async () => {
  const sb = loadFrontend();
  /* بناء أرشيف deflate يدويًا بنفس صيغة ZIP القياسية */
  const name = Buffer.from('001.png');
  const raw = Buffer.alloc(500, 7);
  const deflated = zlib.deflateRawSync(raw);
  const crc = sb.crc32(new Uint8Array(raw));
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8); local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(deflated.length, 18);
  local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(deflated.length, 20);
  central.writeUInt32LE(raw.length, 24);
  central.writeUInt16LE(name.length, 28);
  const cdOffset = local.length + name.length + deflated.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + name.length, 12);
  end.writeUInt32LE(cdOffset, 16);
  const zip = Buffer.concat([local, name, deflated, central, name, end]);
  const images = await sb.extractZipImages(
    zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.length));
  assert.equal(images.length, 1);
  assert.equal(images[0].data.length, 500);
  assert.equal(images[0].data[0], 7);
});

test('استيراد فصل محلي يصبح عملًا قابلًا للقراءة وتصدير ZIP', async () => {
  const sb = loadFrontend();
  const store = sb.createMemoryDownloadStore();
  sb._dlStore = store;
  const zipBlob = sb.makeZipBlob([
    { name: '001.jpg', data: new Uint8Array([1, 2, 3]) },
    { name: '002.jpg', data: new Uint8Array([4, 5]) },
  ]);
  const file = {
    name: 'عملي.zip', size: zipBlob.size,
    arrayBuffer: () => zipBlob.arrayBuffer(),
  };
  const res = await sb.importChapterFile(file, 'عمل الاختبار', 2);
  assert.equal(res.pages, 2);
  assert.equal(res.chapter, 2);
  assert.ok(sb.work(res.workId), 'العمل المحلي مسجل في الكتالوج المحلي');
  assert.equal(sb.CATALOG_DETAIL[res.workId].chapters[0].number, 2);
  const pages = await sb.getDownloadedPages(res.workId, 2, { store });
  assert.equal(pages.length, 2);
  const entry = sb.downloadEntry(res.workId, 2);
  assert.equal(entry.status, 'complete');
});

test('حالة التثبيت: مثبّت/قابل/يدوي وواتساب وأندرويد', () => {
  const sb = loadFrontend();
  assert.equal(sb.installState(
    { standalone: true, canPrompt: true, userAgent: 'Android' }).state,
    'installed');
  assert.equal(sb.installState(
    { standalone: false, canPrompt: true, userAgent: 'Android' }).state,
    'promptable');
  const manual = sb.installState({
    standalone: false, canPrompt: false,
    userAgent: 'Mozilla/5.0 (Linux; Android 14) WhatsApp/2.24' });
  assert.equal(manual.state, 'manual');
  assert.equal(manual.whatsapp, true);
  assert.equal(manual.android, true);
  assert.equal(sb.isWhatsAppWebview('Mozilla/5.0 Chrome/120'), false);
});

test('نطاقات مانجا ليك الخمسة لفحص الصحة فقط', () => {
  const sb = loadFrontend();
  const lek = sb.S.sources.filter((s) => s.id === 'lek')[0];
  assert.deepEqual([...sb.sourceDomains(lek)], [
    'mangaleknet.com', 'lekmanga.online', 'like-manga.net',
    'lekmanga.site', 'manga-leko.site']);
  const htmlOut = sb.sourceDomainHTML(lek);
  assert.ok(!htmlOut.includes('lekmanga.online'));
  assert.ok(!htmlOut.includes('mangaleknet.com'));
  assert.ok(htmlOut.includes('لا يجلب أي محتوى') || htmlOut.includes('لا يُجلب أي محتوى'));
});

/* ---------- رسائل مهمة: API ---------- */
let server, base, tmpDir;
const tokens = {};
async function req(method, url, body, token) {
  const res = await fetch(base + url, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: 'Bearer ' + token } : {}),
    },
    body: body == null ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch (e) { /* بلا جسم */ }
  return { status: res.status, json };
}
async function register(email, username) {
  const reg = await req('POST', '/api/auth/register', {
    email, username, password: 'plus82-password-1',
    gender: 'male', birth: '2000-01-01',
  });
  assert.equal(reg.status, 201, JSON.stringify(reg.json));
  const verified = await req('POST', '/api/auth/verify-email',
    { email, code: reg.json.devCode });
  assert.equal(verified.status, 200);
  return verified.json.token;
}
before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manga-plus82-test-'));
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

test('رسائل مهمة: قائمة فارغة صادقة وإنشاء للمشرف فقط', async () => {
  const empty = await req('GET', '/api/announcements');
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.json.announcements, []);

  const anon = await req('POST', '/api/admin/announcements',
    { title: 'x', body: 'y' });
  assert.equal(anon.status, 401);

  /* المشرف ببريد ADMIN_EMAIL المضبوط في هذا الاختبار (لا أول مسجّل) */
  tokens.admin = await register('plus82-admin@example.com', 'plus82admin');
  tokens.user = await register('plus82-user@example.com', 'plus82user');
  const forbidden = await req('POST', '/api/admin/announcements',
    { title: 'x', body: 'y' }, tokens.user);
  assert.equal(forbidden.status, 403);

  const invalid = await req('POST', '/api/admin/announcements',
    { title: '', body: '' }, tokens.admin);
  assert.equal(invalid.status, 400);
  const badImage = await req('POST', '/api/admin/announcements',
    { title: 'عنوان', body: 'نص', imageUrl: 'javascript:alert(1)' },
    tokens.admin);
  assert.equal(badImage.status, 400);

  const created = await req('POST', '/api/admin/announcements',
    { title: 'صيانة مجدولة', body: 'سيتوقف الموقع ساعة يوم الجمعة.' },
    tokens.admin);
  assert.equal(created.status, 201);
  assert.equal(created.json.announcement.title, 'صيانة مجدولة');
  assert.equal(created.json.announcement.imageUrl, null);

  const list = await req('GET', '/api/announcements');
  assert.equal(list.json.announcements.length, 1);

  const delForbidden = await req('DELETE',
    '/api/admin/announcements/' + created.json.announcement.id,
    null, tokens.user);
  assert.equal(delForbidden.status, 403);
  const deleted = await req('DELETE',
    '/api/admin/announcements/' + created.json.announcement.id,
    null, tokens.admin);
  assert.equal(deleted.status, 200);
  const afterDelete = await req('GET', '/api/announcements');
  assert.deepEqual(afterDelete.json.announcements, []);
});

test('رسائل مهمة: رفع صورة data URL يُحفظ في uploads', async () => {
  const png1x1 = 'data:image/png;base64,' +
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
  const created = await req('POST', '/api/admin/announcements',
    { title: 'مع صورة', body: 'نص الرسالة', imageDataUrl: png1x1 },
    tokens.admin);
  assert.equal(created.status, 201, JSON.stringify(created.json));
  assert.match(created.json.announcement.imageUrl, /^\/uploads\//);
  const img = await fetch(base + created.json.announcement.imageUrl);
  assert.equal(img.status, 200);
  await req('DELETE',
    '/api/admin/announcements/' + created.json.announcement.id,
    null, tokens.admin);
});

test('بطاقة مصدر: أزرار الإجراءات تلتف داخل الشاشة على الجوال', () => {
  assert.ok(html.includes('.src-foot{flex-wrap:wrap'),
    'src-foot يجب أن يلتف بدل قص زر فحص الاستجابة');
  assert.ok(html.includes('.ping-btn{flex:0 1 auto;max-width:100%;min-height:44px}'),
    'زر فحص الاستجابة داخل العرض وبارتفاع لمس 44');
  assert.ok(html.includes('.src-card{overflow:hidden;max-width:100%'),
    'لا تجاوز أفقي من بطاقة المصدر');
});

/* ---------- التنزيل إلى الجهاز أولًا (CBZ) ---------- */
test('جهاز: اسم ملف CBZ منقّى بصيغة العمل - الفصل', () => {
  const sb = loadFrontend();
  assert.equal(sb.sanitizeDeviceFileName('عمل: الاختبار/الأول?', 3),
    'عمل الاختبار الأول - الفصل 3.cbz');
  assert.equal(sb.sanitizeDeviceFileName('  ...  ', 'x'),
    'عمل - الفصل 1.cbz');
  assert.equal(sb.sanitizeDeviceFileName('A*B"C<D>E|F\\G', 12.5),
    'A B C D E F G - الفصل 12.5.cbz');
  const long = sb.sanitizeDeviceFileName('ع'.repeat(300), 1);
  assert.ok(long.endsWith(' - الفصل 1.cbz') && long.length < 140);
});

test('جهاز: تنزيل فصل يبني CBZ ويسجّل على الجهاز بلا حفظ داخل الموقع', async () => {
  const sb = loadFrontend();
  sb._dlStore = sb.createMemoryDownloadStore();
  let saved = null;
  const res = await sb.downloadChapterToDevice('w-dev', 2, {
    title: 'عمل الجهاز',
    pages: [
      { pageNumber: 2, url: '/p2.png' },
      { pageNumber: 1, url: '/p1.jpg' },
    ],
    fetchImpl: (url) => Promise.resolve({
      ok: true,
      blob: () => Promise.resolve(new Blob(
        [new Uint8Array([url.includes('p1') ? 1 : 2, 9])],
        { type: url.includes('p1') ? 'image/jpeg' : 'image/png' })),
    }),
    saveImpl: (blob, filename) => {
      saved = { blob, filename };
      return Promise.resolve({ where: 'downloads' });
    },
  });
  assert.equal(res.filename, 'عمل الجهاز - الفصل 2.cbz');
  assert.equal(saved.filename, res.filename);
  assert.equal(res.where, 'downloads');
  assert.equal(res.pages, 2);
  const entries = sb.parseZipEntries(await saved.blob.arrayBuffer());
  assert.deepEqual(entries.map((e) => e.name), ['001.jpg', '002.png']);
  /* سجل على الجهاز كامل، ولا نسخة داخل الموقع أُنشئت */
  const rec = sb.deviceExportEntry('w-dev', 2);
  assert.equal(rec.title, 'عمل الجهاز');
  assert.equal(rec.filename, res.filename);
  assert.equal(rec.sizeBytes, saved.blob.size);
  assert.ok(rec.at > 0);
  assert.equal(sb.downloadEntry('w-dev', 2), null,
    'التنزيل للجهاز لا يستهلك مساحة الموقع');
  /* إعادة التنزيل تستبدل السجل لا تكرره */
  sb.upsertDeviceExport(sb.makeDeviceExportRecord({
    workId: 'w-dev', chapter: 2, title: 'عمل الجهاز',
    filename: res.filename, sizeBytes: 5, pages: 2,
    where: 'folder', folderName: 'مانجا' }));
  assert.equal(sb.S.deviceExports.length, 1);
  assert.equal(sb.deviceExportEntry('w-dev', 2).where, 'folder');
});

test('جهاز: كشف File System Access وخطة الرجوع لتنزيلات المتصفح', async () => {
  const sb = loadFrontend();
  assert.equal(sb.fsAccessSupported({}), false);
  assert.equal(sb.fsAccessSupported(null), false);
  assert.equal(sb.fsAccessSupported(
    { showDirectoryPicker: () => {} }), true);
  assert.equal(sb.deviceSavePlan({}, true), 'browser-download',
    'أندرويد بلا دعم: مجلد التنزيلات حتى مع مقبض قديم');
  assert.equal(sb.deviceSavePlan(
    { showDirectoryPicker: () => {} }, false), 'browser-download');
  assert.equal(sb.deviceSavePlan(
    { showDirectoryPicker: () => {} }, true), 'folder');
  /* فشل إذن/كتابة المجلد يرجع لتنزيل المتصفح ولا يفقد الملف */
  let downloaded = null;
  const badHandle = {
    name: 'مجلد',
    queryPermission: () => Promise.resolve('denied'),
    requestPermission: () => Promise.resolve('denied'),
  };
  const out = await sb.saveBlobToDevice(
    new Blob(['x']), 'a.cbz', {
      env: { showDirectoryPicker: () => {} },
      handle: badHandle,
      downloadImpl: (blob, filename) => { downloaded = filename; },
    });
  assert.equal(out.where, 'downloads');
  assert.equal(out.folderFallback, true);
  assert.equal(downloaded, 'a.cbz');
  /* مجلد سليم: كتابة فعلية عبر المقبض */
  const written = {};
  const goodHandle = {
    name: 'مانجا',
    queryPermission: () => Promise.resolve('granted'),
    getFileHandle: (name) => Promise.resolve({
      createWritable: () => Promise.resolve({
        write: (blob) => { written[name] = blob.size; return Promise.resolve(); },
        close: () => Promise.resolve(),
      }),
    }),
  };
  const out2 = await sb.saveBlobToDevice(
    new Blob(['xyz']), 'b.cbz', {
      env: { showDirectoryPicker: () => {} },
      handle: goodHandle,
      downloadImpl: () => { throw new Error('must not download'); },
    });
  assert.equal(out2.where, 'folder');
  assert.equal(out2.folderName, 'مانجا');
  assert.equal(written['b.cbz'], 3);
});

test('تخزين عندي: المحفوظة أولًا والتصدير ثانوي', async () => {
  const sb = loadFrontend();
  sb._dlStore = sb.createMemoryDownloadStore();
  const zipBlob = sb.makeZipBlob([
    { name: '001.jpg', data: new Uint8Array([1, 2]) }]);
  const imp = await sb.importChapterFile(
    { name: 'مستورد.zip', size: zipBlob.size,
      arrayBuffer: () => zipBlob.arrayBuffer() }, 'عمل مستورد', 1);
  assert.equal(sb.downloadEntry(imp.workId, 1).imported, true);
  sb.S.downloads.push({ workId: 'w-site', chapter: 4, title: 'عمل موقع',
    status: 'complete', pageCount: 10, totalPages: 10,
    sizeBytes: 2048, at: Date.now() });
  sb.upsertDeviceExport(sb.makeDeviceExportRecord({
    workId: 'w-dev', chapter: 2, title: 'عمل الجهاز',
    filename: 'عمل الجهاز - الفصل 2.cbz', sizeBytes: 4096,
    pages: 12, where: 'downloads' }));
  const page = sb.downloadsPageHTML();
  for (const s of ['التخزين عندي', 'الفصول المحفوظة على جهازك',
    'يُحفظ على جهازك — لا يُرفع إلى الخادم',
    'المساحة المستخدمة تقريبًا', 'اقرأ', 'تصدير ملف الفصل', 'حذف',
    'استيراد فصل من ملفك المضغوط', 'تصدير ملف الفصل (اختياري)',
    'عمل الجهاز - الفصل 2.cbz']) {
    assert.ok(page.includes(s), 'التخزين عندي يشمل: ' + s);
  }
  assert.ok(page.indexOf('الفصول المحفوظة على جهازك') <
    page.indexOf('تصدير ملف الفصل (اختياري)'), 'المحفوظة قبل التصدير الاختياري');
  const storage = sb.plusStorageHTML();
  for (const s of ['التخزين عندي — الفصول المحفوظة',
    'محفوظ ✓ — اقرأ بدون نت', 'اقرأ', 'تصدير ملف الفصل', 'حذف']) {
    assert.ok(storage.includes(s), 'تخزين يشمل: ' + s);
  }
  /* خيارات ما بعد الحفظ: قراءة ثم تصدير ثانوي، لا ورقة أول ضغط */
  const sheet = sb.downloadOptionsHTML('w-site', 4);
  assert.ok(sheet.includes('محفوظ ✓ — اقرأ بدون نت'));
  assert.ok(sheet.indexOf('اقرأ') < sheet.indexOf('تصدير ملف الفصل'));
  assert.ok(sheet.includes('يُحفظ على جهازك — لا يُرفع إلى الخادم'));
  assert.ok(!sheet.includes('اختر مجلد الحفظ'));
  sb.window.showDirectoryPicker = () => Promise.resolve(null);
  assert.ok(sb.downloadOptionsHTML('w-site', 4).includes('اختر مجلد الحفظ'));
  delete sb.window.showDirectoryPicker;
});

test('حفظ بضغطة: زر واحد مباشر وحالة محفوظ وقائمة صغيرة', async () => {
  const sb = loadFrontend();
  sb._dlStore = sb.createMemoryDownloadStore();
  const unsaved = sb.downloadButtonHTML('w-one', 1);
  assert.ok(unsaved.includes('احفظ للقراءة'));
  assert.ok(unsaved.includes('data-action="download"'));
  assert.ok(!unsaved.includes('download-device'));
  assert.ok(!unsaved.includes('تصدير ملف الفصل'));
  /* فعل الزر يحفظ مباشرة بلا openDownloadOptions */
  const src = require('node:fs').readFileSync(
    require('node:path').join(SITE_DIR, 'src/js/80-actions-reader.js'), 'utf8');
  const action = src.slice(src.indexOf("'download':function"),
    src.indexOf("'saved-menu':function"));
  assert.ok(action.includes('startChapterDownload(id,ch)'));
  assert.ok(!action.includes('openDownloadOptions'));
  /* محرك IndexedDB نفسه: صفحات تُحفظ وتُقرأ محليًا */
  const res = await sb.downloadChapter('w-one', 1, {
    title: 'عمل واحد',
    pages: [{ pageNumber: 1, url: '/p1.jpg' }],
    fetchImpl: () => Promise.resolve({ ok: true,
      blob: () => Promise.resolve(new Blob([new Uint8Array([7, 8, 9])],
        { type: 'image/jpeg' })) }),
  });
  assert.equal(res.status, 'complete');
  assert.equal(sb.downloadEntry('w-one', 1).status, 'complete');
  const local = await sb.getDownloadedPages('w-one', 1);
  assert.equal(local.length, 1);
  assert.equal(local[0].size, 3);
  const saved = sb.downloadButtonHTML('w-one', 1);
  assert.ok(saved.includes('محفوظ ✓ — اقرأ بدون نت'));
  assert.ok(saved.includes('data-action="saved-menu"'));
  assert.ok(!saved.includes('saved-menu" role="menu"'),
    'القائمة مخفية حتى الضغط');
  sb.ui.savedMenuKey = sb.dlKey('w-one', 1);
  const menu = sb.downloadButtonHTML('w-one', 1);
  for (const s of ['اقرأ', 'تصدير ملف الفصل', 'حذف',
    'data-action="read"', 'data-action="export-chapter"',
    'data-action="del-download"']) {
    assert.ok(menu.includes(s), 'قائمة محفوظ تشمل: ' + s);
  }
  /* عائم القارئ: يظهر لغير المحفوظ فقط */
  assert.equal(sb.readerSaveButtonHTML({ workId: 'w-one', chapter: 1 }), '');
  const floating = sb.readerSaveButtonHTML({ workId: 'w-one', chapter: 2 });
  assert.ok(floating.includes('احفظ هذا الفصل على جهازك'));
  assert.ok(floating.includes('يُحفظ على جهازك — لا يُرفع إلى الخادم'));
  assert.ok(floating.includes('data-action="download"'));
  /* إنجليزي */
  sb.S.settings.lang = 'en';
  assert.ok(sb.downloadButtonHTML('w-en', 1).includes('Save to read'));
  assert.ok(sb.readerSaveButtonHTML({ workId: 'w-en', chapter: 1 })
    .includes('Save this chapter on your device'));
  assert.ok(sb.downloadsPageHTML().includes('My storage'));
  assert.ok(sb.downloadsPageHTML()
    .includes('Saved on your device — not uploaded to the server'));
});

test('لا endpoint رفع فصول مستخدم في الباكند', () => {
  const fs2 = require('node:fs');
  const path2 = require('node:path');
  const app = fs2.readFileSync(
    path2.join(SITE_DIR, 'backend/app.js'), 'utf8');
  assert.ok(!/user[-_ ]?chapter|chapter[-_ ]?upload|upload[-_ ]?chapter/i.test(app),
    'لا مسار رفع فصول مستخدم');
  const src90 = fs2.readFileSync(
    path2.join(SITE_DIR, 'src/js/90-features-init.js'), 'utf8');
  assert.ok(src90.includes('downloadStore()'));
  assert.ok(src90.includes('createIdbDownloadStore'));
});
