/**
 * 🧩 MUSASHI BOT · test/manga-ssr-madara.test.js
 * صفحات Madara العامة SSR بالكامل (View Source) لتطبيقات Mihon/Tachiyomi:
 * - GET /manga (بلا توكن) → فهرس c-tabs-item__content مع item-thumb/item-summary
 *   + listing-chapters_wrap بأول الفصول (بلا AJAX) — من مستودع JSON حر.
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
import { addFreeRepo, resetFreeReposForTests } from "../core/mangaFreeRepos.js";
import fs from "node:fs";
import { setSafeDownloadLookupForTests } from "../lib/downloads/safeDownload.js";
// شبكة مُزوَّرة بالكامل: DNS يعيد عنواناً عاماً ثابتاً بدل حلّ حقيقي
setSafeDownloadLookupForTests(async () => [{ address: "93.184.216.34", family: 4 }]);
test.after(() => setSafeDownloadLookupForTests(null));


const JID = "966500000011@s.whatsapp.net";
const CHAT = "966500000011@s.whatsapp.net";
const PUBLIC_MANGA_JID = "public@musashi.local";
const REPO_URL = "https://cdn.example.com/repos/musashi-arabic.json";
const PAGE1 = "https://cdn.example.com/p/1/1.jpg";
const PAGE2 = "https://cdn.example.com/p/1/2.jpg";

function seedDb() {
  global.db = { users: {}, manga: {}, touch: () => {}, flushSync: () => {} };
}

function repoDoc() {
  return {
    format: "musashi-manga-repo",
    version: 1,
    name: "مكتبة موشاشي العربية",
    manga: [
      {
        id: "musashi-way",
        title: "طريق موشاشي",
        author: "أحمد مجدي",
        cover: "https://cdn.example.com/c/w1.jpg",
        description: "حكاية الساموراي",
        tags: ["ساموراي", "أكشن"],
        chapters: [
          { number: "1", title: "البداية", pages: [PAGE1, PAGE2] },
          { number: "2", title: "السيف", pages: ["https://cdn.example.com/p/2/1.jpg"] },
        ],
      },
    ],
  };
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

/** fetch مُزوَّر يرد وثيقة المستودع الحر (بلا أي اتصال خارجي). */
function mockFreeRepo() {
  const original = global.fetch;
  global.fetch = async (url) => {
    const s = String(url);
    if (s === REPO_URL) {
      return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(repoDoc()) };
    }
    throw new Error("offline-for-test: " + s.slice(0, 90));
  };
  return original;
}

/** زرع مستودع حر في الطبقة العامة وإرجاع معرّفه (fr…). */
async function seedPublicRepo() {
  const added = await addFreeRepo(PUBLIC_MANGA_JID, REPO_URL, {
    validate: async () => ({ ok: true, name: "مكتبة موشاشي العربية", count: 1 }),
  });
  assert.equal(added.ok, true, "زرع المستودع الحر فشل: " + (added.error || ""));
  return added.repo.id;
}

async function resetAll() {
  seedDb();
  resetFreeReposForTests();
  await resetMangaWebForTests();
}

async function teardown(original) {
  global.fetch = original;
  resetFreeReposForTests();
  await resetMangaWebForTests();
}

test("MS1) GET /manga (بلا توكن) → فهرس Madara SSR مع هيكل c-tabs-item__content كامل", async () => {
  await resetAll();
  const original = mockFreeRepo();
  try {
    const repoId = await seedPublicRepo();
    const res = await callManga("GET", "/manga");
    assert.equal(res.statusCode, 200);
    assert.match(res.body, /class="page-item-detail c-tabs-item__content"/);
    assert.match(res.body, /class="item-thumb"/);
    assert.match(res.body, /class="item-summary"/);
    assert.match(res.body, /class="post-title"/);
    assert.match(res.body, new RegExp(`href="/manga/${repoId}~musashi-way/"`));
    // أول الفصول داخل HTML الفهرس نفسه (بلا AJAX) — حل «الفصول مخفية»
    assert.match(res.body, /class="listing-chapters_wrap"/);
    assert.match(res.body, /class="wp-manga-chapter"/);
  } finally {
    await teardown(original);
  }
});

test("MS2) البحث /?s=...&post_type=wp-manga → نتائج + فصول SSR", async () => {
  await resetAll();
  const original = mockFreeRepo();
  try {
    const repoId = await seedPublicRepo();
    const res = fakeRes();
    const url = new URL("http://localhost/?s=" + encodeURIComponent("طريق") + "&post_type=wp-manga");
    await handleMadaraRootSearch(url, res);
    assert.equal(res.statusCode, 200);
    assert.match(res.body, /c-tabs-item__content/);
    assert.match(res.body, new RegExp(`href="/manga/${repoId}~musashi-way/"`));
    assert.match(res.body, /listing-chapters_wrap/);
    assert.match(res.body, /wp-manga-chapter/);
  } finally {
    await teardown(original);
  }
});

test("MS3) GET /manga/{repoId}~musashi-way/ → ul.main.version-chap مع li.wp-manga-chapter", async () => {
  await resetAll();
  const original = mockFreeRepo();
  try {
    const repoId = await seedPublicRepo();
    const slug = `${repoId}~musashi-way`;
    const res = await callManga("GET", `/manga/${encodeURIComponent(slug)}/`);
    assert.equal(res.statusCode, 200);
    assert.match(res.body, /class="listing-chapters_wrap"/);
    assert.match(res.body, /<ul class="main version-chap">/);
    assert.match(res.body, new RegExp(`<li class="wp-manga-chapter"><a href="/manga/${slug}/chapter-1/">`));
    assert.match(res.body, new RegExp(`<li class="wp-manga-chapter"><a href="/manga/${slug}/chapter-2/">`));
  } finally {
    await teardown(original);
  }
});

test("MS4) GET /manga/{slug}/chapter-1/ → reading-content بصور src + data-src", async () => {
  await resetAll();
  const original = mockFreeRepo();
  try {
    const repoId = await seedPublicRepo();
    const slug = `${repoId}~musashi-way`;
    const res = await callManga("GET", `/manga/${encodeURIComponent(slug)}/chapter-1/`);
    assert.equal(res.statusCode, 200);
    assert.match(res.body, /class="reading-content"/);
    assert.match(res.body, new RegExp(`<img class="wp-manga-chapter-img" src="${PAGE1.replace(/\./g, "\\.")}" data-src="${PAGE1.replace(/\./g, "\\.")}"`));
    assert.match(res.body, /p\/1\/2\.jpg/);
  } finally {
    await teardown(original);
  }
});

test("MS5) admin-ajax: manga_get_chapters (POST form) → li.wp-manga-chapter + wp-manga-search-manga → JSON", async () => {
  await resetAll();
  const original = mockFreeRepo();
  try {
    const repoId = await seedPublicRepo();
    const slug = `${repoId}~musashi-way`;
    const ch = await callAjax("POST", "/wp-admin/admin-ajax.php", `action=manga_get_chapters&manga=${encodeURIComponent(slug)}`);
    assert.equal(ch.statusCode, 200);
    assert.match(ch.body, /<ul class="main version-chap">/);
    assert.match(ch.body, new RegExp(`<li class="wp-manga-chapter"><a href="/manga/${slug}/chapter-1/">`));

    const se = await callAjax("POST", "/wp-admin/admin-ajax.php", "action=wp-manga-search-manga&title=" + encodeURIComponent("طريق"));
    assert.equal(se.statusCode, 200);
    let json = null;
    try { json = JSON.parse(se.body); } catch {}
    assert.ok(Array.isArray(json), "البحث عبر AJAX يرد JSON مصفوفة");
    assert.ok(json.some((it) => it.title === "طريق موشاشي" && new RegExp(`/manga/${slug}/`).test(it.url) && it.type === "manga"));

    const bad = await callAjax("GET", "/wp-admin/admin-ajax.php?action=unknown");
    assert.equal(bad.statusCode, 400);
  } finally {
    await teardown(original);
  }
});

test("MS6) GET /manga?t=TOKEN يبقى قارئ الأعضاء SPA (لم يُكسر)", async () => {
  await resetAll();
  assert.ok(fs.existsSync(MANGA_PAGE), "صفحة SPA موجودة");
  const token = signWebToken({ u: JID, c: CHAT });
  const res = await callManga("GET", `/manga?t=${encodeURIComponent(token)}`);
  assert.equal(res.statusCode, 200);
  assert.match(res.headers?.["Content-Type"] || "", /text\/html/);
  // صفحة SPA تختلف عن فهرس Madara — لا تحتوي بطاقات الفهرس العام
  assert.doesNotMatch(res.body, /class="page-item-detail c-tabs-item__content"/);
});

test("MD-ERR) رسائل فشل إضافة موقع Madara تفصّل السبب بالعربية", async (t) => {
  const { testMadaraSite } = await import("../core/mangasources/madara.js");
  const original = global.fetch;
  t.after(() => { global.fetch = original; });

  // DNS: fetch failed + cause ENOTFOUND
  const dnsErr = new Error("fetch failed"); dnsErr.cause = { code: "ENOTFOUND" };
  global.fetch = async () => { throw dnsErr; };
  const rDns = await testMadaraSite("https://no-such-site-xyz.example");
  assert.ok(rDns.error.includes("تعذّر حل عنوانه"), "DNS برسالة عربية واضحة");

  // 404: MADARA_HTTP_404
  global.fetch = async () => ({ ok: false, status: 404, text: async () => "" });
  const r404 = await testMadaraSite("https://gone.example");
  assert.ok(r404.error.includes("404"), "404 مذكور صراحة");

  // عطل مؤقت 502
  global.fetch = async () => ({ ok: false, status: 502, text: async () => "" });
  const r502 = await testMadaraSite("https://broken.example");
  assert.ok(r502.error.includes("502") && r502.error.includes("عطلاً"), "502 عطل مؤقت");
});
