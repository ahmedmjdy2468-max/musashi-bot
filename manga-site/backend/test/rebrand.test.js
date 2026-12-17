'use strict';
/* اختبارات 8.1.0: هوية Musashi وصفحة المطورين.
 * قواعد وملفات مؤقتة فقط — لا تُمس بيانات الإنتاج. */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.NODE_ENV = 'test';
delete process.env.DEVELOPER_SEARCH_KEY;
delete process.env.DEVELOPER_LINK_DISCORD;
delete process.env.DEVELOPER_LINK_WHATSAPP;
delete process.env.DEVELOPER_LINK_TELEGRAM;
delete process.env.DEVELOPER_LINK_GITHUB;
delete process.env.DEVELOPER_LINK_INSTAGRAM;

const { createApp } = require('../app');
const SITE_DIR = path.join(__dirname, '..', '..');
const html = fs.readFileSync(path.join(SITE_DIR, 'index.html'), 'utf8');

test('الاسم الظاهر Musashi في العنوان والمانيفست والشعار', () => {
  assert.ok(html.includes('<title>Musashi — مانجا عربي</title>'));
  assert.ok(html.includes('property="og:site_name" content="Musashi"'));
  assert.ok(html.includes('property="og:image" content="assets/musashi-og.jpg"'));
  assert.ok(html.includes('assets/musashi-logo.jpg'), 'شعار الصورة في الواجهة');
  assert.ok(html.includes('assets/musashi-display.jpg'), 'صورة الدخول');
  const manifest = JSON.parse(fs.readFileSync(
    path.join(SITE_DIR, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.short_name, 'Musashi');
  assert.ok(manifest.name.startsWith('Musashi'));
  /* Regressor لا يظهر إلا في ملاحظة إعادة التسمية التاريخية */
  const occurrences = html.split('Regressor').length - 1;
  assert.ok(occurrences <= 2, 'بقايا Regressor ظاهرة: ' + occurrences);
  assert.ok(html.includes('أعيدت تسمية الموقع من Regressor إلى Musashi'));
});

test('أصول الصورة والأيقونات موجودة بمقاسات صحيحة', () => {
  for (const name of ['musashi.jpg', 'musashi-logo.jpg',
                      'musashi-display.jpg', 'musashi-og.jpg']) {
    const f = path.join(SITE_DIR, 'assets', name);
    assert.ok(fs.existsSync(f) && fs.statSync(f).size > 5000, name);
  }
  for (const [name, size] of [['icon-192.png', 192],
      ['icon-512.png', 512], ['icon-maskable-512.png', 512],
      ['apple-touch-icon.png', 180], ['favicon-32.png', 32],
      ['favicon-16.png', 16]]) {
    const buf = fs.readFileSync(path.join(SITE_DIR, 'icons', name));
    assert.equal(buf.subarray(1, 4).toString(), 'PNG', name);
    assert.equal(buf.readUInt32BE(16), size, name);
    assert.equal(buf.readUInt32BE(20), size, name);
  }
});

test('صفحة المطورين: بطاقة Musashi بلا روابط أو مفتاح مخترع', () => {
  assert.ok(html.includes("case 'developers':html=vDevelopers()"));
  assert.ok(html.includes("'#/developers'") || html.includes('#/developers') ||
    html.includes("routeToHash"), 'مسار المطورين');
  assert.ok(html.includes('المؤسس ومطوّر الواجهة والخلفية'));
  assert.ok(html.includes('مطوّر API الرئيسي'));
  assert.ok(html.includes('تم بناء Musashi بشغف لقرّاء المانجا والمانهوا العرب'));
  assert.ok(!html.includes('0999') && !html.includes('4145'),
    'لا مفاتيح منسوخة من الصورة');
  assert.ok(html.includes('روابط التواصل غير مضبوطة بعد'));
  assert.ok(html.includes('/api/developer-card'));
});

let server, base, tmpDir;
before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manga-rebrand-'));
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

test('بطاقة المطوّر: فارغة بصدق ثم مضبوطة من البيئة', async () => {
  let card = await (await fetch(base + '/api/developer-card')).json();
  assert.equal(card.name, 'Musashi');
  assert.equal(card.searchKey, null);
  assert.deepEqual(Object.values(card.links), ['', '', '', '', '']);
  process.env.DEVELOPER_SEARCH_KEY = 'test-key-123';
  process.env.DEVELOPER_LINK_GITHUB = 'https://github.com/example';
  process.env.DEVELOPER_LINK_DISCORD = 'not-a-url';
  try {
    card = await (await fetch(base + '/api/developer-card')).json();
    assert.equal(card.searchKey, 'test-key-123');
    assert.equal(card.links.github, 'https://github.com/example');
    assert.equal(card.links.discord, '', 'رابط غير https يُرفض');
  } finally {
    delete process.env.DEVELOPER_SEARCH_KEY;
    delete process.env.DEVELOPER_LINK_GITHUB;
    delete process.env.DEVELOPER_LINK_DISCORD;
  }
  const asset = await fetch(base + '/assets/musashi-logo.jpg');
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('content-type'), /image\/jpeg/);
  await asset.arrayBuffer();
  const bad = await fetch(base + '/assets/..%2Fpackage.json');
  assert.notEqual(bad.status, 200);
  await bad.text();
  const health = await (await fetch(base + '/')).json();
  assert.equal(health.version, '8.2.0');
});
