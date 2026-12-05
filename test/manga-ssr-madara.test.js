/**
 * 🧩 MUSASHI BOT · test/manga-ssr-madara.test.js
 * صفحات Madara العامة SSR بالكامل (View Source) لتطبيقات Mihon/Tachiyomi:
 * - GET /manga (بلا توكن) → فهرس c-tabs-item__content مع item-thumb/item-summary
 *   + listing-chapters_wrap بأول الفصول (بلا AJAX) — والمصدر الحر ناتو مانجا يظهر.
 * - GET /manga/{slug}/ → listing-chapters_wrap > ul.main.version-chap > li.wp-manga-chapter.
 * - GET /manga/{slug}/chapter-N/ → reading-content > img.wp-manga-chapter-img (src + data-src).
 * - POST /wp-admin/admin-ajax.php: manga_get_chapters → قائمة li.wp-manga-chapter،
 *   وwp-manga-search-manga → JSON مصفوفة [{title, url, type}].
 * - GET /manga?t=TOKEN يبقى قارئ الأعضاء SPA دون كسر.
 * كل الشبكة مُزوَّرة — لا اتصال خارجي.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";

import {
  handleMangaWebRequest, handleMadaraRootSearch, handleMadaraAjax,
  resetMangaWebForTests, MANGA_PAGE,
} from "../lib/mangaWeb.js";
import { signWebToken } from "../lib/bankWeb.js";
import { resetFreeReposForTests } from "../core/mangaFreeRepos.js";
import fs from "node:fs";

const JID = "966500000011@s.whatsapp.net";
const CHAT = "966500000011@s.whatsapp.net";
const NATO_DETAILS_HTML = `<div class="manga-info-text"><li><h1>One Piece</h1></li></div>
<div class="manga-info-pic"><img src="https://img-r1.2xstorage.com/thumb/one-piece.webp" alt="op"></div>
<p class="description">Summary:</p>`;

function seedDb() {
  global.db = { users: {}, manga: {}, touch: () => {}, flushSync: () => {} };
}

function fakeReq(method, url, body) {
  const req = new EventEmitter();
  req.method = method;
  req.url = url;
  process.nextTick(() => {
    if (body) req.emit("data", Buffer.from(body));
    req.emit("end");
  });
  return req;
}

function fakeRes() {
  return {
    statusCode: null,
    headers: null,
    body: "",
    writeHead(code, headers) { this.statusCode = code; this.headers = headers; },
    end(chunk) { if (chunk) this.body += String(chunk); this.ended = true; },
  };
}

async function callManga(method, path2, { body } = {}) {
  const res = fakeRes();
  const url = new URL("http://localhost" + path2);
  const parts = url.pathname.split("/").filter(Boolean);
  await handleMangaWebRequest(fakeReq(method, path2, body), res, url, parts);
  return res;
}

async function callAjax(method, path2, body) {
  const res = fakeRes();
  const url = new URL("http://localhost" + path2);
  await handleMadaraAjax(fakeReq(method, path2, body), res, url);
  return res;
}

/** fetch مُزوَّر يرد تفاصيل/فصول/صفحات ناتو مانجا (بلا MangaDex). */
function mockNato() {
  const original = global.fetch;
  global.fetch = async (url) => {
    const s = String(url);
    if (/natomanga\.com\/manga\/[^/]+\/?$/.test(s) && !s.includes("/api/")) {
      return { ok: true, status: 200, text: async () => NATO_DETAILS_HTML };
    }
    if (s.includes("natomanga.com/api/manga/one-piece/chapters")) {
      return {
        ok: true, status: 200,
        json: async () => ({ data: { chapters: [
          { chapter_slug: "chapter-2", chapter_num: 2, chapter_name: "Chapter 2" },
          { chapter_slug: "chapter-1", chapter_num: 1, chapter_name: "Chapter 1" },
        ] } }),
      };
    }
    if (s.includes("saiyanmanga.com/manga/one-piece/chapter-")) {
      return {
        ok: true, status: 200,
        text: async () => `<div class="reading-content"><img data-src="https://img-r1.2xstorage.com/one-piece/p1.webp"><img data-src="https://img-r1.2xstorage.com/one-piece/p2.webp"></div>`,
      };
    }
    if (s.includes("natomanga.com/search/story/")) {
      return {
        ok: true, status: 200,
        text: async () => `<div class="story_item"><a href="https://www.natomanga.com/manga/one-piece" title="One Piece"><h3><a>One Piece</a></h3></a><img src="https://img-r1.2xstorage.com/thumb/one-piece.webp" alt="One Piece"></div>`,
      };
    }
    throw new Error("offline-for-test: " + s.slice(0, 90));
  };
  return original;
}

test("MS1) GET /manga (بلا توكن) → فهرس Madara SSR مع هيكل c-tabs-item__content كامل", async () => {
  seedDb();
  resetFreeReposForTests();
  await resetMangaWebForTests();
  const original = mockNato();
  try {
    const res = await callManga("GET", "/manga");
    assert.equal(res.statusCode, 200);
    assert.match(res.body, /class="page-item-detail c-tabs-item__content"/);
    assert.match(res.body, /class="item-thumb"/);
    assert.match(res.body, /class="item-summary"/);
    assert.match(res.body, /class="post-title"/);
    assert.match(res.body, /href="\/manga\/nato~/);
    // أول الفصول داخل HTML الفهرس نفسه (بلا AJAX) — حل «الفصول مخفية»
    assert.match(res.body, /class="listing-chapters_wrap"/);
    assert.match(res.body, /class="wp-manga-chapter"/);
  } finally {
    global.fetch = original;
    resetFreeReposForTests();
    await resetMangaWebForTests();
  }
});

test("MS2) البحث /?s=...&post_type=wp-manga → نتائج + فصول SSR", async () => {
  seedDb();
  resetFreeReposForTests();
  await resetMangaWebForTests();
  const original = mockNato();
  try {
    const res = fakeRes();
    const url = new URL("http://localhost/?s=one%20piece&post_type=wp-manga");
    await handleMadaraRootSearch(url, res);
    assert.equal(res.statusCode, 200);
    assert.match(res.body, /c-tabs-item__content/);
    assert.match(res.body, /href="\/manga\/nato~one-piece\//);
    assert.match(res.body, /listing-chapters_wrap/);
    assert.match(res.body, /wp-manga-chapter/);
  } finally {
    global.fetch = original;
    resetFreeReposForTests();
    await resetMangaWebForTests();
  }
});

test("MS3) GET /manga/nato~one-piece/ → ul.main.version-chap مع li.wp-manga-chapter", async () => {
  seedDb();
  resetFreeReposForTests();
  await resetMangaWebForTests();
  const original = mockNato();
  try {
    const res = await callManga("GET", "/manga/nato~one-piece/");
    assert.equal(res.statusCode, 200);
    assert.match(res.body, /class="listing-chapters_wrap"/);
    assert.match(res.body, /<ul class="main version-chap">/);
    assert.match(res.body, /<li class="wp-manga-chapter"><a href="\/manga\/nato~one-piece\/chapter-1\/">/);
    assert.match(res.body, /<li class="wp-manga-chapter"><a href="\/manga\/nato~one-piece\/chapter-2\/">/);
  } finally {
    global.fetch = original;
    resetFreeReposForTests();
    await resetMangaWebForTests();
  }
});

test("MS4) GET /manga/nato~one-piece/chapter-1/ → reading-content بصور src + data-src", async () => {
  seedDb();
  resetFreeReposForTests();
  await resetMangaWebForTests();
  const original = mockNato();
  try {
    const res = await callManga("GET", "/manga/nato~one-piece/chapter-1/");
    assert.equal(res.statusCode, 200);
    assert.match(res.body, /class="reading-content"/);
    assert.match(res.body, /<img class="wp-manga-chapter-img" src="https:\/\/img-r1\.2xstorage\.com\/one-piece\/p1\.webp" data-src="https:\/\/img-r1\.2xstorage\.com\/one-piece\/p1\.webp"/);
    assert.match(res.body, /p2\.webp/);
  } finally {
    global.fetch = original;
    resetFreeReposForTests();
    await resetMangaWebForTests();
  }
});

test("MS5) admin-ajax: manga_get_chapters (POST form) → li.wp-manga-chapter + wp-manga-search-manga → JSON", async () => {
  seedDb();
  resetFreeReposForTests();
  await resetMangaWebForTests();
  const original = mockNato();
  try {
    const ch = await callAjax("POST", "/wp-admin/admin-ajax.php", "action=manga_get_chapters&manga=nato~one-piece");
    assert.equal(ch.statusCode, 200);
    assert.match(ch.body, /<ul class="main version-chap">/);
    assert.match(ch.body, /<li class="wp-manga-chapter"><a href="\/manga\/nato~one-piece\/chapter-1\/">/);

    const se = await callAjax("POST", "/wp-admin/admin-ajax.php", "action=wp-manga-search-manga&title=one%20piece");
    assert.equal(se.statusCode, 200);
    let json = null;
    try { json = JSON.parse(se.body); } catch {}
    assert.ok(Array.isArray(json), "البحث عبر AJAX يرد JSON مصفوفة");
    assert.ok(json.some((it) => it.title === "One Piece" && /\/manga\/nato~one-piece\//.test(it.url) && it.type === "manga"));

    const bad = await callAjax("GET", "/wp-admin/admin-ajax.php?action=unknown");
    assert.equal(bad.statusCode, 400);
  } finally {
    global.fetch = original;
    resetFreeReposForTests();
    await resetMangaWebForTests();
  }
});

test("MS6) GET /manga?t=TOKEN يبقى قارئ الأعضاء SPA (لم يُكسر)", async () => {
  seedDb();
  await resetMangaWebForTests();
  assert.ok(fs.existsSync(MANGA_PAGE), "صفحة SPA موجودة");
  const token = signWebToken({ u: JID, c: CHAT });
  const res = await callManga("GET", `/manga?t=${encodeURIComponent(token)}`);
  assert.equal(res.statusCode, 200);
  assert.match(res.headers?.["Content-Type"] || "", /text\/html/);
  // صفحة SPA تختلف عن فهرس Madara — لا تحتوي بطاقات الفهرس العامة
  assert.doesNotMatch(res.body, /class="page-item-detail c-tabs-item__content"/);
});
