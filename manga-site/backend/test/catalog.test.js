'use strict';
/* اختبارات المرحلة 3: كتالوج مرخّص + إدارة مشرف + قارئ + بلاغات.
 * قاعدة وملفات مؤقتة فقط — لا تُمس بيانات الإنتاج (data/app.db).
 * التشغيل: npm test (من مجلد backend) */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.ADMIN_EMAIL = 'owner@example.com';
process.env.PAGE_REPORT_RATE_PER_HOUR = '2';
process.env.MAX_PAGE_IMAGE_MB = '1';
delete process.env.SMTP_HOST;
process.env.NODE_ENV = 'test';

const { createApp } = require('../app');

let server, base, tmpDir, uploadsDir;
const tokens = {};
const PNG_1PX = 'data:image/png;base64,' +
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';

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
  return { status: res.status, json, headers: res.headers };
}

before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manga-catalog-test-'));
  uploadsDir = path.join(tmpDir, 'uploads');
  const app = createApp({
    dbPath: path.join(tmpDir, 'test.db'), uploadsDir,
  });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = 'http://127.0.0.1:' + server.address().port;
  const admin = await req('POST', '/api/auth/register', {
    email: 'owner@example.com', username: 'owner1',
    password: 'secret-123', displayName: 'المالك',
    gender: 'male', birth: '1990-01-01',
  });
  assert.equal(admin.json.user.role, 'admin');
  const adminVerified = await req('POST', '/api/auth/verify-email',
    { email: 'owner@example.com', code: admin.json.devCode });
  tokens.admin = adminVerified.json.token;
  const user = await req('POST', '/api/auth/register', {
    email: 'reader@example.com', username: 'reader9',
    password: 'secret-123', gender: 'female', birth: '2000-01-01',
  });
  assert.equal(user.json.user.role, 'user');
  const userVerified = await req('POST', '/api/auth/verify-email',
    { email: 'reader@example.com', code: user.json.devCode });
  tokens.user = userVerified.json.token;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('الكتالوج يبدأ فارغًا بحالة واضحة وصحة المحوّل صادقة', async () => {
  const list = await req('GET', '/api/catalog/works');
  assert.equal(list.status, 200);
  assert.deepEqual(list.json.works, []);
  assert.equal(list.json.total, 0);
  assert.equal(list.json.hasMore, false);
  const genres = await req('GET', '/api/catalog/genres');
  assert.deepEqual(genres.json.genres, []);
  const health = await req('GET', '/api/sources/catalog/health?force=1');
  assert.equal(health.json.ok, true);
  assert.equal(health.json.status, 'working');
  assert.equal(health.json.works, 0);
  assert.ok(health.json.detail.includes('فارغ'));
  const missing = await req('GET', '/api/catalog/works/nope');
  assert.equal(missing.status, 404);
});

test('إدارة الكتالوج للمشرف فقط: ضيف 401 ومستخدم عادي 403', async () => {
  const guest = await req('POST', '/api/admin/catalog/works',
    { title: 'عمل ضيف' });
  assert.equal(guest.status, 401);
  const user = await req('POST', '/api/admin/catalog/works',
    { title: 'عمل مستخدم' }, tokens.user);
  assert.equal(user.status, 403);
  const userList = await req('GET', '/api/admin/catalog/works',
    null, tokens.user);
  assert.equal(userList.status, 403);
  const userReports = await req('GET', '/api/admin/page-reports',
    null, tokens.user);
  assert.equal(userReports.status, 403);
});

test('CRUD عمل: إنشاء بغلاف مرفوع وتعديل ومسودة مخفية وتكرار مرفوض', async () => {
  const created = await req('POST', '/api/admin/catalog/works', {
    id: 'licensed-alpha', title: 'Licensed Alpha', author: 'Owner',
    description: 'عمل مرخّص تجريبي في قاعدة اختبار مؤقتة فقط.',
    genres: ['أكشن', 'خيال'], status: 'ongoing', year: 2026,
    coverDataUrl: PNG_1PX,
  }, tokens.admin);
  assert.equal(created.status, 201);
  assert.equal(created.json.work.id, 'licensed-alpha');
  assert.ok(created.json.work.coverUrl.startsWith('/uploads/'));
  assert.equal(created.json.work.published, true);
  /* الغلاف يُقدَّم فعليًا من uploads */
  const cover = await fetch(base + created.json.work.coverUrl);
  assert.equal(cover.status, 200);
  assert.equal(cover.headers.get('content-type'), 'image/png');
  await cover.arrayBuffer();
  const traversal = await req('GET', '/uploads/..%2fapp.js');
  assert.equal(traversal.status, 404);

  const dupe = await req('POST', '/api/admin/catalog/works',
    { id: 'licensed-alpha', title: 'مكرر' }, tokens.admin);
  assert.equal(dupe.status, 409);

  const patched = await req('PATCH',
    '/api/admin/catalog/works/licensed-alpha',
    { status: 'completed', genres: 'أكشن، دراما' }, tokens.admin);
  assert.equal(patched.status, 200);
  assert.equal(patched.json.work.status, 'completed');
  assert.deepEqual(patched.json.work.genres, ['أكشن', 'دراما']);

  const draft = await req('POST', '/api/admin/catalog/works', {
    id: 'draft-work', title: 'Draft Work', published: false,
  }, tokens.admin);
  assert.equal(draft.status, 201);
  const publicList = await req('GET', '/api/catalog/works');
  assert.ok(!publicList.json.works.some((w) => w.id === 'draft-work'));
  const publicDraft = await req('GET', '/api/catalog/works/draft-work');
  assert.equal(publicDraft.status, 404);
  const adminList = await req('GET', '/api/admin/catalog/works',
    null, tokens.admin);
  assert.ok(adminList.json.works.some((w) => w.id === 'draft-work'));
});

test('رفع صورة غير صالحة أو كبيرة يُرفض بتحقق النوع والحجم', async () => {
  const fake = await req('POST', '/api/admin/catalog/works', {
    title: 'غلاف مزيف',
    coverDataUrl: 'data:image/png;base64,' +
      Buffer.from('not an image at all').toString('base64'),
  }, tokens.admin);
  assert.equal(fake.status, 400);
  assert.equal(fake.json.error, 'invalid_image');

  const bigBuf = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(1100 * 1024),
  ]);
  const big = await req('POST',
    '/api/admin/catalog/works/licensed-alpha/chapters', {
      number: 99,
      pages: [{ dataUrl: 'data:image/png;base64,' + bigBuf.toString('base64') }],
    }, tokens.admin);
  assert.equal(big.status, 400);
  assert.equal(big.json.error, 'image_too_large');
});

test('فصول وصفحات: رفع وربط وgetPages وإعادة ترتيب وتعديل وحذف', async () => {
  const chapter = await req('POST',
    '/api/admin/catalog/works/licensed-alpha/chapters', {
      number: 1, title: 'البداية',
      pages: [
        { dataUrl: PNG_1PX },
        { url: 'https://example.com/licensed/page-2.jpg' },
        { dataUrl: PNG_1PX },
      ],
    }, tokens.admin);
  assert.equal(chapter.status, 201);
  assert.equal(chapter.json.chapter.pageCount, 3);
  const chapterId = chapter.json.chapter.id;
  const pageIds = chapter.json.pages.map((p) => p.id);

  const dupeChapter = await req('POST',
    '/api/admin/catalog/works/licensed-alpha/chapters',
    { number: 1 }, tokens.admin);
  assert.equal(dupeChapter.status, 409);

  /* getPages عبر نقطة الكتالوج وعبر واجهة المحوّل المرخّص */
  const pages = await req('GET',
    '/api/catalog/works/licensed-alpha/chapters/1/pages');
  assert.equal(pages.status, 200);
  assert.equal(pages.json.pages.length, 3);
  assert.ok(pages.json.pages[0].url.startsWith('/uploads/'));
  assert.equal(pages.json.pages[1].url,
    'https://example.com/licensed/page-2.jpg');
  const adapterPages = await req('GET',
    '/api/sources/catalog/chapters/' +
    encodeURIComponent('licensed-alpha:1') + '/pages');
  assert.equal(adapterPages.status, 200);
  assert.equal(adapterPages.json.pages.length, 3);
  const adapterSearch = await req('GET',
    '/api/sources/catalog/search?q=Alpha');
  assert.equal(adapterSearch.json.works.length, 1);
  const unlicensed = await req('GET', '/api/sources/teamx/search?q=x');
  assert.equal(unlicensed.status, 501);
  assert.equal(unlicensed.json.error, 'licensed_required');

  /* إضافة صفحات ثم إعادة ترتيب */
  const added = await req('POST',
    '/api/admin/catalog/chapters/' + chapterId + '/pages',
    { pages: [{ url: 'https://example.com/licensed/page-4.jpg' }] },
    tokens.admin);
  assert.equal(added.status, 201);
  assert.equal(added.json.pages.length, 4);
  const allIds = added.json.pages.map((p) => p.id);
  const reversed = allIds.slice().reverse();
  const reordered = await req('PUT',
    '/api/admin/catalog/chapters/' + chapterId + '/pages/order',
    { order: reversed }, tokens.admin);
  assert.equal(reordered.status, 200);
  assert.deepEqual(reordered.json.pages.map((p) => p.id), reversed);
  assert.deepEqual(reordered.json.pages.map((p) => p.pageNumber),
    [1, 2, 3, 4]);

  /* تعديل صفحة لرابط جديد ثم حذفها */
  const patchedPage = await req('PATCH',
    '/api/admin/catalog/pages/' + pageIds[0],
    { url: 'https://example.com/licensed/replaced.jpg' }, tokens.admin);
  assert.equal(patchedPage.status, 200);
  assert.equal(patchedPage.json.page.url,
    'https://example.com/licensed/replaced.jpg');
  const deletedPage = await req('DELETE',
    '/api/admin/catalog/pages/' + pageIds[0], null, tokens.admin);
  assert.equal(deletedPage.status, 200);
  const afterDelete = await req('GET',
    '/api/catalog/works/licensed-alpha/chapters/1/pages');
  assert.equal(afterDelete.json.pages.length, 3);

  /* فصل ثانٍ ثم حذف فصل */
  const ch2 = await req('POST',
    '/api/admin/catalog/works/licensed-alpha/chapters',
    { number: 2, pages: [{ dataUrl: PNG_1PX }] }, tokens.admin);
  assert.equal(ch2.status, 201);
  const detail = await req('GET', '/api/catalog/works/licensed-alpha');
  assert.equal(detail.json.work.chapterCount, 2);
  assert.equal(detail.json.work.latestChapter, 2);
  assert.equal(detail.json.chapters.length, 2);
  const delCh2 = await req('DELETE',
    '/api/admin/catalog/chapters/' + ch2.json.chapter.id,
    null, tokens.admin);
  assert.equal(delCh2.status, 200);
});

test('ترقيم وبحث وتصنيف في الكتالوج', async () => {
  for (let i = 1; i <= 4; i++) {
    const r = await req('POST', '/api/admin/catalog/works', {
      id: 'beta-' + i, title: 'Beta Title ' + i,
      genres: i % 2 ? ['رومانسي'] : ['أكشن'],
    }, tokens.admin);
    assert.equal(r.status, 201);
  }
  const page1 = await req('GET', '/api/catalog/works?page=1&limit=2');
  assert.equal(page1.json.works.length, 2);
  assert.equal(page1.json.total, 5); /* alpha + 4 beta، المسودة مخفية */
  assert.equal(page1.json.hasMore, true);
  const page3 = await req('GET', '/api/catalog/works?page=3&limit=2');
  assert.equal(page3.json.works.length, 1);
  assert.equal(page3.json.hasMore, false);
  const ids1 = page1.json.works.map((w) => w.id);
  const page2 = await req('GET', '/api/catalog/works?page=2&limit=2');
  assert.ok(!page2.json.works.some((w) => ids1.includes(w.id)));

  const search = await req('GET', '/api/catalog/search?q=' +
    encodeURIComponent('Beta Title 3'));
  assert.equal(search.json.works.length, 1);
  assert.equal(search.json.works[0].id, 'beta-3');
  const byGenre = await req('GET', '/api/catalog/works?genre=' +
    encodeURIComponent('رومانسي'));
  assert.equal(byGenre.json.total, 2);
  const genres = await req('GET', '/api/catalog/genres');
  assert.ok(genres.json.genres.some((g) => g.genre === 'أكشن'));
  const byIds = await req('GET',
    '/api/catalog/works?ids=beta-1,licensed-alpha,missing-one');
  assert.equal(byIds.json.works.length, 2);
});

test('بلاغ صفحة معطوبة: ضيف بحد معدل وتكرار وقائمة مشرف وحل', async () => {
  const first = await req('POST', '/api/catalog/page-reports', {
    workId: 'licensed-alpha', chapterNumber: 1, pageNumber: 1,
    reason: 'الصورة لا تظهر',
  });
  assert.equal(first.status, 201);
  assert.equal(first.json.alreadyReported, false);
  const dupe = await req('POST', '/api/catalog/page-reports', {
    workId: 'licensed-alpha', chapterNumber: 1, pageNumber: 1,
  });
  assert.equal(dupe.status, 200);
  assert.equal(dupe.json.alreadyReported, true);
  const second = await req('POST', '/api/catalog/page-reports', {
    workId: 'licensed-alpha', chapterNumber: 1, pageNumber: 2,
  });
  assert.equal(second.status, 201);
  /* حد الضيف في الاختبار بلاغان/ساعة */
  const limited = await req('POST', '/api/catalog/page-reports', {
    workId: 'licensed-alpha', chapterNumber: 1, pageNumber: 3,
  });
  assert.equal(limited.status, 429);
  /* المسجّل حدّه أعلى */
  const logged = await req('POST', '/api/catalog/page-reports', {
    workId: 'licensed-alpha', chapterNumber: 1, pageNumber: 3,
  }, tokens.user);
  assert.equal(logged.status, 201);
  const badPage = await req('POST', '/api/catalog/page-reports', {
    workId: 'licensed-alpha', chapterNumber: 1, pageNumber: 99,
  }, tokens.user);
  assert.equal(badPage.status, 404);

  const reports = await req('GET', '/api/admin/page-reports?status=open',
    null, tokens.admin);
  assert.equal(reports.json.reports.length, 3);
  assert.ok(reports.json.reports.some((r) => r.guest));
  const resolved = await req('PATCH',
    '/api/admin/page-reports/' + first.json.id,
    { status: 'resolved' }, tokens.admin);
  assert.equal(resolved.status, 200);
  const openAfter = await req('GET',
    '/api/admin/page-reports?status=open', null, tokens.admin);
  assert.equal(openAfter.json.reports.length, 2);
});

test('حذف عمل يحذف ملفاته المرفوعة من uploads', async () => {
  const beforeFiles = fs.readdirSync(uploadsDir)
    .filter((f) => f !== 'README.md');
  assert.ok(beforeFiles.length >= 1);
  const del = await req('DELETE', '/api/admin/catalog/works/beta-1',
    null, tokens.admin);
  assert.equal(del.status, 200);
  const gone = await req('GET', '/api/catalog/works/beta-1');
  assert.equal(gone.status, 404);
  const delAlpha = await req('DELETE',
    '/api/admin/catalog/works/licensed-alpha', null, tokens.admin);
  assert.equal(delAlpha.status, 200);
  const afterFiles = fs.readdirSync(uploadsDir)
    .filter((f) => f !== 'README.md');
  assert.equal(afterFiles.length, 0,
    'ملفات العمل المحذوف يجب أن تُحذف: ' + afterFiles.join(','));
});
