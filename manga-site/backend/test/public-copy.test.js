'use strict';
/* الواجهة العامة لا تكشف أسماء متغيرات البيئة ولا رابط الخادم،
 * والزائر يرى التطبيق من الجذر، والأصول النسبية تحت /app/ تعمل. */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

process.env.NODE_ENV = 'test';
delete process.env.MANGADEX_ENABLED;
delete process.env.OWNER_SOURCE_API_URL;
delete process.env.OWNER_SOURCE_API_KEY;

const { createApp } = require('../app');
const { mangadexConfig, ownerSourceConfig } = require('../lib/source-config');

const SITE = path.join(__dirname, '..', '..');
const html = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');

let server, base, tmpDir;
before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manga-public-'));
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

test('رسائل المصادر العامة بلا أسماء متغيرات البيئة', () => {
  const md = mangadexConfig();
  const owner = ownerSourceConfig();
  assert.equal(md.available, false);
  assert.equal(owner.available, false);
  for (const text of [md.unavailableDetail, owner.unavailableDetail]) {
    assert.ok(text && text.length > 8);
    assert.ok(!/MANGADEX_|OWNER_SOURCE_API_/.test(text), text);
  }
});

test('الواجهة المبنية تخفي رمز المشرف ورابط الخادم عن الزائر', () => {
  assert.ok(html.includes('ownerSetupVisible'));
  assert.ok(html.includes("ctaDefault='#2ecc71'"));
  assert.ok(!html.includes('الخادم المربوط:'));
  assert.ok(!html.includes('Connected server:'));
  assert.ok(html.includes('الحساب يُحفظ على خادم الموقع'));
  assert.ok(!html.includes('MANGADEX_ENABLED=1'));
  assert.ok(!html.includes('OWNER_SOURCE_API_URL'));
  assert.ok(html.includes('النطاق مخفي'));
  assert.ok(!html.includes('مصدر رسمي متاح'));
  assert.ok(html.includes('حالة المصدر تظهر بعد فحص الاستجابة'));
});

test('الجذر يعيد التطبيق للمتصفح وJSON لعميل الفحص', async () => {
  const page = await fetch(base + '/', { headers: { accept: 'text/html' } });
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  const body = await page.text();
  assert.ok(body.includes('Musashi'));

  const health = await (await fetch(base + '/')).json();
  assert.equal(health.ok, true);
  assert.equal(health.service, 'manga-site-backend');
});

test('أصول /app/ النسبية تُخدم', async () => {
  const appSlash = await fetch(base + '/app/');
  assert.equal(appSlash.status, 200);
  assert.match(appSlash.headers.get('content-type'), /text\/html/);
  await appSlash.text();

  const icon = await fetch(base + '/app/icons/favicon-32.png');
  assert.equal(icon.status, 200);
  assert.match(icon.headers.get('content-type'), /image\/png/);
  await icon.arrayBuffer();

  const logo = await fetch(base + '/app/assets/musashi-logo.jpg');
  assert.equal(logo.status, 200);
  assert.match(logo.headers.get('content-type'), /image\/jpeg/);
  await logo.arrayBuffer();
});

function loadFrontend(search) {
  const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
  const storage = new Map();
  const makeElement = () => ({
    innerHTML: '', textContent: '', className: '', value: '', style: {},
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute() {}, getAttribute() { return null; },
    querySelector() { return makeElement(); },
    querySelectorAll() { return []; },
    appendChild() {}, remove() {}, focus() {}, blur() {}, click() {},
    addEventListener() {}, removeEventListener() {},
    closest() { return null; },
  });
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    Promise, JSON, Math, Date, Object, Array, String, Number, Boolean,
    RegExp, Error, Map, Set, Uint8Array, Uint32Array, Blob, URL,
    AbortController, performance, crypto: require('node:crypto').webcrypto,
    navigator: { language: 'ar' },
    location: {
      hash: '', search: search || '', hostname: '127.0.0.1',
      href: 'http://127.0.0.1/' + (search || ''),
    },
    history: { pushState() {}, replaceState() {}, back() {}, forward() {} },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
    },
    document: {
      documentElement: { style: { setProperty() {} }, lang: 'ar', dir: 'rtl' },
      body: { className: '', classList: { add() {}, remove() {}, toggle() {} } },
      querySelector() { return makeElement(); },
      querySelectorAll() { return []; },
      getElementById() { return makeElement(); },
      createElement() { return makeElement(); },
      addEventListener() {},
    },
    fetch: () => Promise.reject(new Error('offline')),
    Image: class { set src(v) { this._src = v; } get src() { return this._src; } },
    FileReader: class {},
    alert() {},
    scrollTo() {},
    addEventListener() {},
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox);
  if (typeof sandbox.stopTimers === 'function') sandbox.stopTimers();
  return sandbox;
}

test('شاشة التسجيل العامة بلا حقل إعداد المشرف', () => {
  const guestCtx = loadFrontend('');
  guestCtx.ui.authTab = 'register';
  const guest = guestCtx.vAuth();
  assert.ok(guest.includes('reg-avatar-pic'));
  assert.ok(!guest.includes('regAdminSetup'));
  assert.ok(!guest.includes('127.0.0.1'));
  assert.ok(guest.includes('الحساب يُحفظ على خادم الموقع'));

  const ownerCtx = loadFrontend('?setup=1');
  ownerCtx.ui.authTab = 'register';
  assert.ok(ownerCtx.vAuth().includes('regAdminSetup'));
});
