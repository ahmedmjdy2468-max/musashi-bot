'use strict';
/* واجهة API الموحدة: بحث/قارئ/مكتبة/مصادر رسمية ومصدر مالك.
 * لا شبكة حقيقية: fetch المصادر محقون. بلا مفتاح = غير متاح بصدق. */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.NODE_ENV = 'test';
process.env.ADMIN_EMAIL = 'api-owner@example.com';
delete process.env.SMTP_HOST;
delete process.env.MANGADEX_ENABLED;
delete process.env.MANGADEX_API_KEY;
delete process.env.OWNER_SOURCE_API_URL;
delete process.env.OWNER_SOURCE_API_KEY;

const { createApp } = require('../app');
const { cacheClear } = require('../sources/request-layer');

const PNG_1PX = 'data:image/png;base64,' +
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
const MD_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const CH_ID = '11111111-2222-3333-4444-555555555555';

let server, base, tmpDir, uploadsDir;
const tokens = {};
const calls = [];

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  };
}

async function sourceFetch(url) {
  const u = String(url);
  calls.push(u);
  if (u.includes('api.mangadex.org/manga/' + MD_ID + '/feed')) {
    return jsonResponse(200, {
      data: [{
        id: CH_ID,
        attributes: {
          chapter: '1', title: 'البداية', pages: 2,
          translatedLanguage: 'ar', publishAt: '2026-01-01T00:00:00.000Z',
        },
      }],
    });
  }
  if (u.includes('api.mangadex.org/manga/' + MD_ID)) {
    return jsonResponse(200, {
      data: {
        id: MD_ID,
        attributes: {
          title: { ar: 'عمل رسمي' }, status: 'ongoing', year: 2024,
          description: { ar: 'وصف رسمي' }, lastChapter: '1',
          tags: [],
        },
        relationships: [
          { type: 'author', attributes: { name: 'مؤلف' } },
          { type: 'cover_art', attributes: { fileName: 'cover.jpg' } },
        ],
      },
    });
  }
  if (u.includes('api.mangadex.org/manga')) {
    return jsonResponse(200, {
      total: 1,
      data: [{
        id: MD_ID,
        attributes: {
          title: { en: 'Official Work' }, status: 'ongoing', year: 2024,
          description: { en: 'Official' }, tags: [],
        },
        relationships: [
          { type: 'cover_art', attributes: { fileName: 'cover.jpg' } },
        ],
      }],
    });
  }
  if (u.includes('api.mangadex.org/at-home/server/' + CH_ID)) {
    return jsonResponse(200, {
      baseUrl: 'https://uploads.mangadex.org',
      chapter: { hash: 'abc', data: ['1.png', '2.png'] },
    });
  }
  if (u.includes('owner.example.com/search')) {
    return jsonResponse(200, {
      works: [{ id: 'alpha', title: 'Owner Alpha', chapterCount: 1 }],
      total: 1, hasMore: false,
    });
  }
  if (u.includes('owner.example.com/works/alpha/chapters/1/pages')) {
    return jsonResponse(200, {
      pages: [{ pageNumber: 1, url: 'https://cdn.example.com/p1.jpg' }],
    });
  }
  if (u.includes('owner.example.com/works/alpha/chapters')) {
    return jsonResponse(200, {
      chapters: [{ id: 'c1', number: 1, title: 'One', pageCount: 1 }],
    });
  }
  if (u.includes('owner.example.com/works/alpha')) {
    return jsonResponse(200, {
      work: { id: 'alpha', title: 'Owner Alpha', chapterCount: 1 },
    });
  }
  return jsonResponse(404, { error: 'unexpected ' + u });
}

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

before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manga-api-iface-'));
  uploadsDir = path.join(tmpDir, 'uploads');
  const app = createApp({
    dbPath: path.join(tmpDir, 'test.db'),
    uploadsDir,
    sourceFetch,
  });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = 'http://127.0.0.1:' + server.address().port;

  const admin = await req('POST', '/api/auth/register', {
    email: 'api-owner@example.com', username: 'apiowner',
    password: 'secret-123', displayName: 'المالك',
    gender: 'male', birth: '1990-01-01',
  });
  const verified = await req('POST', '/api/auth/verify-email',
    { email: 'api-owner@example.com', code: admin.json.devCode });
  tokens.admin = verified.json.token;

  const user = await req('POST', '/api/auth/register', {
    email: 'api-reader@example.com', username: 'apireader',
    password: 'secret-123', gender: 'female', birth: '2000-01-01',
  });
  const userVerified = await req('POST', '/api/auth/verify-email',
    { email: 'api-reader@example.com', code: user.json.devCode });
  tokens.user = userVerified.json.token;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmpDir, { recursive: true, force: true });
  delete process.env.MANGADEX_ENABLED;
  delete process.env.OWNER_SOURCE_API_URL;
  delete process.env.OWNER_SOURCE_API_KEY;
  cacheClear();
});

test('الخريطة والمصادر: بلا مفتاح حالة غير متاح ولا تسريب مفتاح', async () => {
  const iface = await req('GET', '/api/interface');
  assert.equal(iface.status, 200);
  const owner = iface.json.sources.filter((s) => s.id === 'owner')[0];
  const md = iface.json.sources.filter((s) => s.id === 'mangadex')[0];
  assert.equal(owner.available, false);
  assert.equal(owner.keyConfigured, false);
  assert.equal(md.available, false);
  assert.equal(iface.json.endpoints.admin[0], 'POST /api/admin/catalog/works');
  const dumped = JSON.stringify(iface.json);
  assert.ok(!/"apiKey"\s*:/.test(dumped));
  assert.equal(owner.keyConfigured, false);

  const beforeCalls = calls.length;
  const mdSearch = await req('GET', '/api/search?source=mangadex&q=x');
  assert.equal(mdSearch.status, 503);
  assert.equal(mdSearch.json.error, 'mangadex_disabled');
  const ownerSearch = await req('GET', '/api/sources/owner/search?q=x');
  assert.equal(ownerSearch.status, 503);
  assert.equal(ownerSearch.json.error, 'source_key_missing');
  assert.equal(calls.length, beforeCalls, 'لا طلب شبكة بلا تفعيل/مفتاح');
});

test('إدخال المشرف يظهر في البحث والقارئ عبر الواجهة الموحدة', async () => {
  const created = await req('POST', '/api/admin/catalog/works', {
    id: 'api-work', title: 'عمل الواجهة', author: 'المالك',
    description: 'محتوى أدخله المشرف.', genres: ['أكشن'],
    status: 'ongoing', year: 2026, coverDataUrl: PNG_1PX,
  }, tokens.admin);
  assert.equal(created.status, 201);
  const chapter = await req('POST', '/api/admin/catalog/works/api-work/chapters', {
    number: 1, title: 'فصل',
    pages: [{ dataUrl: PNG_1PX }, { url: 'https://example.com/p2.jpg' }],
  }, tokens.admin);
  assert.equal(chapter.status, 201);

  const search = await req('GET', '/api/search?q=' + encodeURIComponent('الواجهة'));
  assert.equal(search.status, 200);
  assert.ok(search.json.works.some((w) => w.id === 'api-work'));
  assert.ok(search.json.unavailable.some((s) => s.id === 'owner'));

  const detail = await req('GET', '/api/reader/works/api-work');
  assert.equal(detail.status, 200);
  assert.equal(detail.json.work.title, 'عمل الواجهة');
  assert.equal(detail.json.chapters.length, 1);

  const pages = await req('GET', '/api/reader/works/api-work/chapters/1/pages');
  assert.equal(pages.status, 200);
  assert.equal(pages.json.pages.length, 2);
});

test('المكتبة: مفضلة وتقدم وسجل وقائمة عبر API الحساب', async () => {
  const anon = await req('GET', '/api/library');
  assert.equal(anon.status, 401);

  const fav = await req('PUT', '/api/library/favorites/api-work', {}, tokens.user);
  assert.equal(fav.status, 200);
  const prog = await req('PUT', '/api/library/progress/api-work',
    { chapter: 1, page: 2, pages: 2 }, tokens.user);
  assert.equal(prog.status, 200);
  const hist = await req('POST', '/api/library/history',
    { workId: 'api-work', chapter: 1 }, tokens.user);
  assert.equal(hist.status, 201);
  const list = await req('POST', '/api/library/lists', { name: 'لاحقًا' }, tokens.user);
  assert.equal(list.status, 201);

  const lib = await req('GET', '/api/library', null, tokens.user);
  assert.equal(lib.status, 200);
  assert.deepEqual(lib.json.favorites, ['api-work']);
  assert.equal(lib.json.progress['api-work'].page, 2);
  assert.equal(lib.json.history[0].workId, 'api-work');
  assert.equal(lib.json.lists[0].name, 'لاحقًا');

  const pulled = await req('GET', '/api/sync/pull?since=0', null, tokens.user);
  assert.ok(pulled.json.records.some((r) =>
    r.kind === 'favorite' && r.id === 'api-work' && !r.deleted));

  const removed = await req('DELETE', '/api/library/favorites/api-work',
    null, tokens.user);
  assert.equal(removed.status, 200);
  const after = await req('GET', '/api/library', null, tokens.user);
  assert.deepEqual(after.json.favorites, []);
});

test('MangaDex الرسمي ومصدر المالك يعملان بعد الضبط وبمفتاح', async () => {
  cacheClear();
  process.env.MANGADEX_ENABLED = '1';
  process.env.OWNER_SOURCE_API_URL = 'https://owner.example.com';
  process.env.OWNER_SOURCE_API_KEY = 'owner-secret-key';

  const md = await req('GET', '/api/search?source=mangadex&q=official');
  assert.equal(md.status, 200);
  assert.equal(md.json.works[0].id, 'mdx-' + MD_ID);
  assert.equal(md.json.works[0].source, 'mangadex');

  const detail = await req('GET', '/api/reader/works/mdx-' + MD_ID);
  assert.equal(detail.status, 200);
  assert.equal(detail.json.chapters[0].number, 1);
  const pages = await req('GET',
    '/api/reader/works/mdx-' + MD_ID + '/chapters/1/pages');
  assert.equal(pages.status, 200);
  assert.equal(pages.json.pages.length, 2);
  assert.ok(pages.json.pages[0].url.startsWith('https://uploads.mangadex.org/'));

  const owner = await req('GET', '/api/search?source=owner&q=alpha');
  assert.equal(owner.status, 200);
  assert.equal(owner.json.works[0].id, 'own-alpha');
  const ownerPages = await req('GET',
    '/api/reader/works/own-alpha/chapters/1/pages');
  assert.equal(ownerPages.status, 200);
  assert.equal(ownerPages.json.pages[0].url, 'https://cdn.example.com/p1.jpg');

  const iface = await req('GET', '/api/interface');
  const ownerSrc = iface.json.sources.filter((s) => s.id === 'owner')[0];
  assert.equal(ownerSrc.available, true);
  assert.equal(ownerSrc.keyConfigured, true);
  assert.ok(!JSON.stringify(iface.json).includes('owner-secret-key'));

  const all = await req('GET', '/api/search?source=all&q=');
  assert.equal(all.status, 200);
  assert.ok(all.json.works.some((w) => w.id === 'api-work'));
  assert.ok(all.json.works.some((w) => String(w.id).startsWith('mdx-')));
  assert.ok(all.json.works.some((w) => w.id === 'own-alpha'));
});

test('مصدر غير مرخّص يبقى مرفوضًا بلا كشط', async () => {
  const blocked = await req('GET', '/api/sources/teamx/search?q=x');
  assert.equal(blocked.status, 501);
  assert.equal(blocked.json.error, 'licensed_required');
});

test('رسالة خطأ صفحة القارئ تختفي بعد التحميل الناجح', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'css', 'app.css'), 'utf8');
  const built = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
  const rule = '.page-loading[hidden],.page-error[hidden]{display:none}';
  assert.ok(css.includes(rule), 'المصدر ينقصه إخفاء طبقة الخطأ');
  assert.ok(built.includes(rule), 'index.html المبني ينقصه إخفاء طبقة الخطأ');
});
