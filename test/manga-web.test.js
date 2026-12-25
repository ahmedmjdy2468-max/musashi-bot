/**
 * 📚 MUSASHI BOT · test/manga-web.test.js
 * قارئ المانها الداخلي (نمط Tachiyomi):
 * - الرابط الموقّع (mangaLink) بلا GAMES_URL → null، ومعه → رابط /manga بتوكّن صالح.
 * - الحالة (state) بدون توكن → 401، ومع توكن → مكتبة العضو.
 * - الإجراءات: مفضلة/متابعة/تقدم قراءة/وضع ليلي عبر POST موقّع.
 * - مسار مجهول → 404 + صفحة القارئ تُخدَّم text/html.
 * بلا أي طلب شبكة — كل شيء عبر توقيع UltraDB المحلي.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";

import { mangaLink, handleMangaWebRequest, resetMangaWebForTests, MANGA_LINK_TTL_MS, serveMangaPage } from "../lib/mangaWeb.js";
import { signWebToken, verifyWebToken } from "../lib/bankWeb.js";
import { setMangaHostResolverForTests, setMangaHttpGetForTests, USER_SOURCES_MAX, REPO_SOURCES_MAX, addUserSource, addRepoSource } from "../core/mangaSourcesUser.js";

const JID = "966500000005@s.whatsapp.net";
const CHAT = "966500000005@s.whatsapp.net";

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

async function call(method, path, { body } = {}) {
  const res = fakeRes();
  const url = new URL("http://localhost" + path);
  const parts = url.pathname.split("/").filter(Boolean);
  await handleMangaWebRequest(fakeReq(method, path, body), res, url, parts);
  let json = null;
  try { json = JSON.parse(res.body); } catch {}
  return { res, json };
}

function useFetchAsMangaHttp() {
  setMangaHttpGetForTests(async (url, options) => {
    const response = await global.fetch(url, options);
    return { status: response.status, body: await response.text() };
  });
}

test("MW1) الرابط الموقّع: null بلا GAMES_URL وصحيح معه", () => {
  delete process.env.GAMES_URL;
  delete process.env.PUBLIC_WEB_URL;
  assert.equal(mangaLink(CHAT, JID, "أحمد"), null);
  process.env.GAMES_URL = "https://musashi.example.com";
  const link = mangaLink(CHAT, JID, "أحمد");
  assert.ok(link.startsWith("https://musashi.example.com/manga?"));
  const parsed = new URL(link);
  assert.equal(parsed.searchParams.get("u"), null, "لا رقم في الرابط");
  assert.equal(parsed.searchParams.get("c"), null, "لا محادثة في الرابط");
  assert.equal(parsed.searchParams.get("n"), null, "لا اسم في الرابط");
  const token = parsed.searchParams.get("t");
  const v = verifyWebToken(token, { u: JID, c: CHAT, allowManga: true });
  assert.equal(v.ok, true);
  assert.equal(verifyWebToken(token, { u: JID, c: CHAT }).ok, false, "توكن المانجا لا يفتح أسطح البوت");
  assert.ok(v.payload.exp - Date.now() <= MANGA_LINK_TTL_MS);
  delete process.env.GAMES_URL;
});

test("MW2) الحالة بدون توكن → 401 ومع توكن → مكتبة العضو", async () => {
  seedDb();
  const noTok = await call("GET", "/api/manga/state");
  assert.equal(noTok.res.statusCode, 401);
  const token = signWebToken({ u: JID, c: CHAT });
  const ok = await call("GET", `/api/manga/state?t=${encodeURIComponent(token)}`);
  assert.equal(ok.res.statusCode, 200);
  assert.equal(ok.json.ok, true);
  assert.ok(Array.isArray(ok.json.favorites));
  assert.ok(Array.isArray(ok.json.following));
  assert.equal("featuredSites" in ok.json, false);
  assert.equal(typeof ok.json.night, "boolean");
});

test("MW2b) التصفح: popular/latest/search بلا مصادر ومستودعات → 0 نتائج ورسالة إرشادية", async () => {
  seedDb();
  const token = signWebToken({ u:JID, c:CHAT });
  const originalFetch = global.fetch;
  // قفل الشبكة: لا اتصال خارجي نهائياً (للحتمية)
  global.fetch = async () => { throw new Error("offline-for-test"); };
  try {
    const anonymous = await call("GET", "/api/manga/browse?scope=popular");
    assert.equal(anonymous.res.statusCode, 401);
    const popular = await call("GET", `/api/manga/browse?scope=popular&t=${encodeURIComponent(token)}`);
    assert.equal(popular.res.statusCode, 200);
    assert.equal(popular.json.results.length, 0);
    assert.equal(popular.json.sources.length, 0);
    assert.match(popular.json.emptyMessage, /أضف مصدراً/);
    const latest = await call("GET", `/api/manga/browse?scope=latest&t=${encodeURIComponent(token)}`);
    assert.equal(latest.json.scope, "latest");
    assert.equal(latest.json.results.length, 0);
    const search = await call("GET", `/api/manga/browse?scope=search&q=${encodeURIComponent("مانجا")}&t=${encodeURIComponent(token)}`);
    // البحث يشمل المصدر العربي المدمج دائماً — يفشل بدون شبكة ويعيد 0 نتائج
    assert.equal(search.json.results.length, 0);
    const builtin = search.json.sources.find((s) => s.id === "madara_mangalik");
    assert.ok(builtin, "المصدر العربي المدمج يظهر في حالة المصادر");
    assert.equal(builtin.ok, false, "المصدر المدمج غير متاح بدون شبكة");
    assert.match(search.json.emptyMessage, /مانجا ليك/);
  } finally {
    global.fetch = originalFetch;
  }
});

test("MW3) مفضلة ومتابعة عبر POST موقّع وتظهر في الحالة", async () => {
  seedDb();
  const token = signWebToken({ u: JID, c: CHAT });
  const body = JSON.stringify({ token, op: "fav", mangaId: "mdx:abc", title: "ون بيس", coverUrl: "https://x/c.jpg" });
  const r1 = await call("POST", "/api/manga/action", { body });
  assert.equal(r1.json.ok, true);
  assert.equal(r1.json.favorited, true);
  const r2 = await call("POST", "/api/manga/action", { body });
  assert.equal(r2.json.favorited, false);
  const bodyFollow = JSON.stringify({ token, op: "follow", mangaId: "mdx:abc", title: "ون بيس" });
  const r3 = await call("POST", "/api/manga/action", { body: bodyFollow });
  assert.equal(r3.json.following, true);
  const st = await call("GET", `/api/manga/state?t=${encodeURIComponent(token)}`);
  assert.equal(st.json.favorites.length, 0);
  assert.equal(st.json.following.length, 1);
  assert.equal(st.json.following[0].id, "mdx:abc");
});

test("MW4) حفظ تقدم القراءة والوضع الليلي", async () => {
  seedDb();
  const token = signWebToken({ u: JID, c: CHAT });
  const prog = JSON.stringify({ token, op: "progress", mangaId: "mdx:xyz", chapter: "1044", page: 3, totalPages: 15, title: "ون بيس" });
  const r = await call("POST", "/api/manga/action", { body: prog });
  assert.equal(r.json.ok, true);
  const night = JSON.stringify({ token, op: "night" });
  const r2 = await call("POST", "/api/manga/action", { body: night });
  assert.equal(r2.json.ok, true);
  assert.equal(r2.json.night, true);
  const r3 = await call("POST", "/api/manga/action", { body: night });
  assert.equal(r3.json.night, false);
  const st = await call("GET", `/api/manga/state?t=${encodeURIComponent(token)}`);
  assert.equal(st.json.lastRead.id, "mdx:xyz");
  assert.equal(st.json.lastRead.chapter, "1044");
  assert.equal(st.json.resumeProgress.page, 3);
  assert.equal(st.json.resumeProgress.totalPages, 15);
});

test("MW5) مسار مجهول → 404 وصفحة القارئ تُخدَّم HTML", async () => {
  seedDb();
  const unknown = await call("GET", "/api/manga/whatever");
  assert.equal(unknown.res.statusCode, 404);
  const token5 = signWebToken({ u: JID, c: CHAT });
  const page = await call("GET", `/manga?t=${encodeURIComponent(token5)}`);
  assert.equal(page.res.statusCode, 200);
  assert.match(String(page.res.headers["Content-Type"] || ""), /text\/html/);
  assert.ok(page.res.body.includes("مكتبة المانجا"));
  assert.match(page.res.body, /class="tab active" data-scope="popular"/);
  assert.doesNotMatch(page.res.body, /مواقع مانجا عربية جاهزة/);
  assert.match(page.res.body, /شائع/);
  assert.match(page.res.body, /الأحدث/);
  assert.match(page.res.body, /#grid\.profile-view\{display:block\}/);
  assert.match(page.res.body, /min-height:48px/);
  assert.match(page.res.body, /aria-pressed=/);
  assert.match(page.res.body, /profIdentity/);
  assert.match(page.res.body, /لا توجد مواقع جاهزة مفروضة/);
  assert.doesNotMatch(page.res.body, /window\.open\(|target="_blank"/);
  assert.match(page.res.body, /لا تفتح المكتبة أي موقع خارجي/);
  assert.match(page.res.body, /data-catalog-only/);
  await resetMangaWebForTests();
});

test("MW6) مصادر شخصية: إضافة مع اختبار ping ثم تكرار ثم سقف آمن ثم حذف", async () => {
  seedDb();
  await resetMangaWebForTests();
  const token = signWebToken({ u: JID, c: CHAT });
  const originalFetch = global.fetch;
  setMangaHostResolverForTests(async () => [{ address: "93.184.216.34", family: 4 }]);
  global.fetch = async () => ({ ok: true, status: 200, text: async () => "pong" });
  useFetchAsMangaHttp();
  try {
    const add1 = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "src_add", baseUrl: "https://mirror-a.example.com" }) });
    assert.equal(add1.json.ok, true);
    assert.match(add1.json.source.id, /^um/);
    assert.equal(add1.json.sources.length, 1);
    assert.equal(typeof add1.json.latencyMs, "number");

    const dup = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "src_add", baseUrl: "https://mirror-a.example.com" }) });
    assert.equal(dup.res.statusCode, 400);

    for (let i = 2; i <= USER_SOURCES_MAX; i++) {
      assert.equal(addUserSource(JID, `https://mirror-${i}.example.com`).ok, true);
    }
    assert.equal(addUserSource(JID, `https://mirror-${USER_SOURCES_MAX + 1}.example.com`).ok, false);

    const st = await call("GET", `/api/manga/state?t=${encodeURIComponent(token)}`);
    assert.equal(st.json.sources.length, USER_SOURCES_MAX);

    const { adapterFor } = await import("../core/mangasources/index.js");
    assert.ok(adapterFor(`${add1.json.source.id}:some-uuid`));

    const rm = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "src_remove", sourceId: add1.json.source.id }) });
    assert.equal(rm.json.ok, true);
    assert.equal(rm.json.sources.length, USER_SOURCES_MAX - 1);
    const rmAgain = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "src_remove", sourceId: add1.json.source.id }) });
    assert.equal(rmAgain.res.statusCode, 400);
  } finally {
    global.fetch = originalFetch;
    await resetMangaWebForTests();
  }
});

test("MW7) أرفف شخصية: إنشاء وإضافة عمل وإزالة وحذف", async () => {
  seedDb();
  await resetMangaWebForTests();
  const token = signWebToken({ u: JID, c: CHAT });

  const created = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "shelf_create", name: "المفضلة للقراءة" }) });
  assert.equal(created.json.ok, true);
  assert.equal(created.json.shelves.length, 1);
  const shelfId = created.json.shelves[0].id;

  const dup = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "shelf_create", name: "المفضلة للقراءة" }) });
  assert.equal(dup.res.statusCode, 400);

  const add = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "shelf_add", shelfId, mangaId: "mdx:solo", title: "سولو ليفلنغ", coverUrl: "https://x/s.jpg" }) });
  assert.equal(add.json.ok, true);
  assert.equal(add.json.shelves[0].items.length, 1);
  assert.equal(add.json.shelves[0].items[0].id, "mdx:solo");

  const dupItem = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "shelf_add", shelfId, mangaId: "mdx:solo", title: "سولو ليفلنغ" }) });
  assert.equal(dupItem.res.statusCode, 400);

  const st = await call("GET", `/api/manga/state?t=${encodeURIComponent(token)}`);
  assert.equal(st.json.shelves[0].items[0].title, "سولو ليفلنغ");

  const rem = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "shelf_remove", shelfId, mangaId: "mdx:solo" }) });
  assert.equal(rem.json.ok, true);
  assert.equal(rem.json.shelves[0].items.length, 0);

  const del = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "shelf_delete", shelfId }) });
  assert.equal(del.json.ok, true);
  assert.equal(del.json.shelves.length, 0);
  await resetMangaWebForTests();
});

test("MW8) مسارات تحقّق: http مرفوض واختبار فاشل مع تراجع وأسماء مفقودة", async () => {
  seedDb();
  await resetMangaWebForTests();
  const token = signWebToken({ u: JID, c: CHAT });
  const originalFetch = global.fetch;
  try {
    const insecure = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "src_add", baseUrl: "http://insecure.example.com" }) });
    assert.equal(insecure.res.statusCode, 400);

    global.fetch = async () => { throw new Error("network down"); };
    useFetchAsMangaHttp();
    const deadPing = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "src_add", baseUrl: "https://dead.example.com" }) });
    assert.equal(deadPing.res.statusCode, 503);
    const st = await call("GET", `/api/manga/state?t=${encodeURIComponent(token)}`);
    assert.equal(st.json.sources.length, 0);

    const badTest = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "src_test", baseUrl: "not a url" }) });
    assert.equal(badTest.json.ok, false);

    const noName = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "shelf_create", name: "   " }) });
    assert.equal(noName.res.statusCode, 400);

    const unknownShelf = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "shelf_add", shelfId: "s404", mangaId: "mdx:x", title: "س" }) });
    assert.equal(unknownShelf.res.statusCode, 400);

    const unknownRemove = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "src_remove", sourceId: "um404" }) });
    assert.equal(unknownRemove.res.statusCode, 400);
  } finally {
    global.fetch = originalFetch;
    await resetMangaWebForTests();
  }
});

test("MW9) التعليقات والاقتراحات ونبض القراءة يحترمون التوثيق والحدود", async () => {
  seedDb();
  await resetMangaWebForTests();
  const token = signWebToken({ u: JID, c: CHAT });
  const post = (payload) => call("POST", "/api/manga/action", { body: JSON.stringify({ token, ...payload }) });
  const badLink = await post({ op: "comment_add", mangaId: "mdx:abc", text: "اقرأ هنا https://bad.example" });
  assert.equal(badLink.res.statusCode, 400);
  const badLanguage = await post({ op: "comment_add", mangaId: "mdx:abc", text: "يا قحبة" });
  assert.equal(badLanguage.res.statusCode, 400);
  const first = await post({ op: "comment_add", mangaId: "mdx:abc", title: "ون بيس", text: "عمل ممتع" });
  assert.equal(first.json.ok, true);
  const list = await call("GET", `/api/manga/comments?id=mdx%3Aabc&t=${encodeURIComponent(token)}`);
  assert.equal(list.json.comments[0].text, "عمل ممتع");
  assert.equal("author" in list.json.comments[0], false);
  const noOwner = await post({ op: "comment_delete", mangaId: "mdx:abc", commentId: first.json.comment.id });
  assert.equal(noOwner.res.statusCode, 403);
  global.db.settings = { ownerJid: JID };
  const deleted = await post({ op: "comment_delete", mangaId: "mdx:abc", commentId: first.json.comment.id });
  assert.equal(deleted.json.ok, true);
  assert.equal(deleted.json.comments.length, 0);
  const suggested = await post({ op: "suggest", recipient: "966511111111", mangaId: "mdx:abc", title: "ون بيس" });
  assert.equal(suggested.json.ok, true);
  const recipientToken = signWebToken({ u: "966511111111@s.whatsapp.net", c: CHAT });
  const recipientState = await call("GET", `/api/manga/state?t=${encodeURIComponent(recipientToken)}`);
  assert.equal(recipientState.json.suggestions[0].title, "ون بيس");
  const invalidRecipient = await post({ op: "suggest", recipient: "abc", mangaId: "mdx:abc" });
  assert.equal(invalidRecipient.res.statusCode, 400);
  const status = await post({ op: "reading_status", mangaId: "mdx:abc", title: "ون بيس", status: "reading" });
  assert.equal(status.json.readingLists.reading[0].id, "mdx:abc");
  const movedStatus = await post({ op: "reading_status", mangaId: "mdx:abc", title: "ون بيس", status: "completed" });
  assert.equal(movedStatus.json.readingLists.reading.length, 0);
  assert.equal(movedStatus.json.readingLists.completed[0].id, "mdx:abc");

  const originalNow = Date.now;
  try {
    let now = 1_800_000_000_000;
    Date.now = () => now;
    const firstPing = await post({ op: "reading_time" });
    assert.equal(firstPing.json.added, 0);
    now += 30_000;
    const secondPing = await post({ op: "reading_time" });
    assert.equal(secondPing.json.added, 30);
    now += 120_000;
    const stalePing = await post({ op: "reading_time" });
    assert.equal(stalePing.json.added, 0);
  } finally {
    Date.now = originalNow;
    await resetMangaWebForTests();
  }
});

test("MW10) مانع SSRF يمنع المصادر التي تحل إلى عنوان داخلي", async () => {
  seedDb();
  await resetMangaWebForTests();
  const token = signWebToken({ u: JID, c: CHAT });
  const originalFetch = global.fetch;
  setMangaHostResolverForTests(async () => [{ address: "127.0.0.1", family: 4 }]);
  global.fetch = async () => ({ ok: true, status: 200, text: async () => "pong" });
  useFetchAsMangaHttp();
  try {
    const r = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "src_add", baseUrl: "https://private.example.com" }) });
    assert.equal(r.res.statusCode, 503);
    const state = await call("GET", `/api/manga/state?t=${encodeURIComponent(token)}`);
    assert.equal(state.json.sources.length, 0);
  } finally {
    global.fetch = originalFetch;
    await resetMangaWebForTests();
  }
});

test("MW11) كل قارئ يحفظ روابط مواقع HTTPS الخاصة به دون جلبها", async () => {
  seedDb();
  await resetMangaWebForTests();
  const token = signWebToken({ u: JID, c: CHAT });
  const post = (payload) => call("POST", "/api/manga/action", { body: JSON.stringify({ token, ...payload }) });
  const add = await post({ op:"site_link_add", url:"https://reader.example.org/series/one", label:"موقعي" });
  assert.equal(add.json.ok, true);
  assert.equal(add.json.links[0].label, "موقعي");
  const dup = await post({ op:"site_link_add", url:"https://reader.example.org/series/one" });
  assert.equal(dup.res.statusCode, 400);
  const local = await post({ op:"site_link_add", url:"https://127.0.0.1/admin" });
  assert.equal(local.res.statusCode, 400);
  const state = await call("GET", `/api/manga/state?t=${encodeURIComponent(token)}`);
  assert.equal(state.json.siteLinks.length, 1);
  const removed = await post({ op:"site_link_remove", linkId:add.json.link.id });
  assert.equal(removed.json.links.length, 0);
  await resetMangaWebForTests();
});

const REPO_INDEX = [
  { name: "MirrorAR", pkg: "a.b", lang: "ar", nsfw: 0, sources: [{ name: "مرآة عربية", id: "1001", baseUrl: "https://mirror-ar.example.com", lang: "ar" }] },
  { name: "AdultExt", pkg: "a.c", lang: "ja", nsfw: 1, sources: [{ name: "Adult", id: "1002", baseUrl: "https://adult.example.com", lang: "ja" }] },
  { name: "BrokenExt", pkg: "a.d", lang: "en", nsfw: 0, sources: [{ name: "Broken", id: "1003", baseUrl: "https://broken.example.com", lang: "en" }] },
];

function mockRepoFetch({ brokenText = "hello" } = {}) {
  return async (url) => {
    const u = String(url);
    if (u === "https://raw.githubusercontent.com/user/repo/main/index.json") {
      const v2 = { extensionList: { extensions: [
        { name: "V2Mirror", packageName: "x.v2mirror", contentWarning: null, sources: [{ id: "2001", name: "مرآة V2", language: "ar", homeUrl: "https://v2mirror.example.com" }] },
        { name: "V2Nsfw", packageName: "x.v2nsfw", contentWarning: "CONTENT_WARNING_NSFW", sources: [{ id: "2002", name: "V2 Adult", language: "ja", homeUrl: "https://v2adult.example.com" }] },
      ] } };
      return { ok: true, status: 200, text: async () => JSON.stringify(v2) };
    }
    if (u.endsWith("/index.min.json")) {
      return { ok: true, status: 200, text: async () => JSON.stringify(REPO_INDEX) };
    }
    if (u.includes("/ping")) {
      const bad = u.startsWith("https://broken.");
      return { ok: true, status: 200, text: async () => (bad ? brokenText : "pong") };
    }
    return { ok: false, status: 404, text: async () => "" };
  };
}

test("MW9) مستودعات تاتشيومي: يضيف المستخدم مستودعه ثم يستعرض ويفعّل مصدراً", async () => {
  seedDb();
  await resetMangaWebForTests();
  const token = signWebToken({ u: JID, c: CHAT });
  const originalFetch = global.fetch;
  setMangaHostResolverForTests(async () => [{ address: "93.184.216.34", family: 4 }]);
  global.fetch = mockRepoFetch();
  useFetchAsMangaHttp();
  try {
    const addedRepo = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_add", url: "https://raw.githubusercontent.com/user/first/main" }) });
    assert.equal(addedRepo.json.ok, true);
    assert.equal(addedRepo.json.repos.length, 1);
    const repoId = addedRepo.json.repos[0].id;
    const st = await call("GET", `/api/manga/state?t=${encodeURIComponent(token)}`);
    assert.equal(st.json.ok, true);
    assert.ok(Array.isArray(st.json.repos));
    assert.equal(st.json.repos.some((r) => r.builtin), false, "لا توجد مستودعات جاهزة مفروضة");
    assert.ok(Array.isArray(st.json.repoSources));

    const browse = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_browse", repoId }) });
    assert.equal(browse.json.ok, true);
    assert.equal(browse.json.total, 3);
    assert.equal(browse.json.items[0].lang, "ar");
    assert.ok(Array.isArray(browse.json.enabled));

    const en = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_enable", repoId, baseUrl: "https://mirror-ar.example.com", label: "مرآة عربية" }) });
    assert.equal(en.json.ok, true);
    assert.match(en.json.source.id, /^um/);
    assert.equal(en.json.repoSources.length, 1);

    const { adapterFor } = await import("../core/mangasources/index.js");
    assert.ok(adapterFor(`${en.json.source.id}:uuid-x`));

    const dupEn = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_enable", repoId, baseUrl: "https://mirror-ar.example.com" }) });
    assert.equal(dupEn.res.statusCode, 400);

    const st2 = await call("GET", `/api/manga/state?t=${encodeURIComponent(token)}`);
    assert.equal(st2.json.repoSources.length, 1);
    assert.equal(st2.json.repoSources[0].label, "مرآة عربية");

    const dis = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_disable", sourceId: en.json.source.id }) });
    assert.equal(dis.json.ok, true);
    assert.equal(dis.json.repoSources.length, 0);

    const add = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_add", url: "https://raw.githubusercontent.com/user/repo/main" }) });
    assert.equal(add.json.ok, true);
    assert.equal(add.json.repos.length, 2);
    const dupAdd = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_add", url: "https://raw.githubusercontent.com/user/repo/main" }) });
    assert.equal(dupAdd.res.statusCode, 400);

    const browse2 = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_browse", repoId: add.json.repo.id }) });
    assert.equal(browse2.json.ok, true);
    assert.equal(browse2.json.total, 2);
    const v2Safe = browse2.json.items.find((i) => i.label === "مرآة V2");
    assert.ok(v2Safe, "مصدر الصيغة الجديدة v2 ظاهر");
    assert.equal(v2Safe.lang, "ar");
    assert.ok(browse2.json.items.find((i) => i.label === "V2 Adult").nsfw);
  } finally {
    global.fetch = originalFetch;
    await resetMangaWebForTests();
  }
});

test("MW10) مستودعات: http مرفوض + 18+ محظور + غير متوافق + حد المصادر", async () => {
  seedDb();
  await resetMangaWebForTests();
  const token = signWebToken({ u: JID, c: CHAT });
  const originalFetch = global.fetch;
  setMangaHostResolverForTests(async () => [{ address: "93.184.216.34", family: 4 }]);
  global.fetch = mockRepoFetch();
  useFetchAsMangaHttp();
  try {
    const addedRepo = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_add", url: "https://raw.githubusercontent.com/user/first/main" }) });
    const repoId = addedRepo.json.repo.id;
    const insecure = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_add", url: "http://repo.example.com" }) });
    assert.equal(insecure.res.statusCode, 400);

    const unknownBrowse = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_browse", repoId: "mr404" }) });
    assert.equal(unknownBrowse.res.statusCode, 400);
    const unknownEnable = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_enable", repoId: "mr404", baseUrl: "https://x.example.com" }) });
    assert.equal(unknownEnable.res.statusCode, 400);

    const nsfw = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_enable", repoId, baseUrl: "https://adult.example.com" }) });
    assert.equal(nsfw.res.statusCode, 403);

    const broken = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_enable", repoId, baseUrl: "https://broken.example.com" }) });
    assert.equal(broken.res.statusCode, 503);
    const st = await call("GET", `/api/manga/state?t=${encodeURIComponent(token)}`);
    assert.equal(st.json.repoSources.length, 0);

    const { resetMangaReposForTests } = await import("../core/mangaRepos.js");
    for (let i = 0; i < 10; i++) {
      resetMangaReposForTests();
      global.fetch = (function make(i2) {
        const inner = mockRepoFetch();
        const base = `https://src${i2}.example.com`;
        return async (url) => {
          const u = String(url);
          if (u === "https://raw.githubusercontent.com/user/first/main/index.min.json") {
            const idx = [{ name: `E${i2}`, pkg: "p", lang: "en", nsfw: 0, sources: [{ name: `S${i2}`, id: `9${i2}`, baseUrl: base, lang: "en" }] }];
            return { ok: true, status: 200, text: async () => JSON.stringify(idx) };
          }
          return inner(url);
        };
      })(i);
      useFetchAsMangaHttp();
      const r = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_enable", repoId, baseUrl: `https://src${i}.example.com` }) });
      assert.equal(r.json.ok, true, `تفعيل المصدر ${i}`);
    }
    resetMangaReposForTests();
    global.fetch = (function () {
      const inner = mockRepoFetch();
      return async (url) => {
        const u = String(url);
      if (u === "https://raw.githubusercontent.com/user/first/main/index.min.json") {
          const idx = [{ name: "E9", pkg: "p", lang: "en", nsfw: 0, sources: [{ name: "S9", id: "99", baseUrl: "https://src9.example.com", lang: "en" }] }];
          return { ok: true, status: 200, text: async () => JSON.stringify(idx) };
        }
        return inner(url);
      };
    })();
    for (let i = 10; i < REPO_SOURCES_MAX; i++) {
      assert.equal(addRepoSource(JID, `https://cap${i}.example.com`, { repoUrl: "https://repo.example.com" }).ok, true);
    }
    assert.equal(addRepoSource(JID, "https://cap-over.example.com", { repoUrl: "https://repo.example.com" }).ok, false);

    const rmUnknown = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_remove", repoId: "mr404" }) });
    assert.equal(rmUnknown.res.statusCode, 400);
  } finally {
    global.fetch = originalFetch;
    await resetMangaWebForTests();
  }
});

/* ─── الرابط الدائم + هوية صفحة المانجا (MW-FOREVER) ─── */

test("MW-F1) رابط ويب المانجا دائم بلا تاريخ انتهاء (100 سنة)", () => {
  process.env.GAMES_URL = "https://musashi.example.com";
  try {
    const link = mangaLink(CHAT, JID, "أحمد");
    const token = new URL(link).searchParams.get("t");
    const v = verifyWebToken(token, { u: JID, c: CHAT, allowManga: true });
    assert.equal(v.ok, true);
    const years = (v.payload.exp - Date.now()) / (365 * 24 * 3600 * 1000);
    assert.ok(years >= 99, `الرابط يجب أن يكون عملياً دائماً (العمر ${years.toFixed(0)} سنة)`);
    // وصلاحيته تُقبل حتى بعد 99 سنة
    const in99y = Date.now() + 99 * 365 * 24 * 3600 * 1000;
    assert.equal(verifyWebToken(token, { u: JID, c: CHAT, now: in99y, allowManga: true }).ok, true);
  } finally {
    delete process.env.GAMES_URL;
  }
});

test("MW-F2) صفحة المانجا: اسم محسّن + favicon + معاينة og:image بلا أيقونة بيضاء", () => {
  process.env.GAMES_URL = "https://musahi.example.com";
  try {
    let html = "";
    const res = {
      writeHead: () => {},
      end: (h) => { html = h; },
    };
    serveMangaPage(res);
    assert.ok(html.includes("<title>مكتبة المانجا MUSASHI</title>"), "العنوان المحسّن");
    assert.ok(html.includes('og:title" content="📚 مكتبة المانجا MUSASHI'), "og:title للمعاينة");
    assert.ok(html.includes("og:image\" content=\"https://musahi.example.com/assets/musashi/musashi3.webp"), "og:image بانر");
    assert.ok(html.includes("data:image/svg+xml"), "favicon مدمج");
    assert.ok(html.includes('name="theme-color"'), "theme-color");
  } finally {
    delete process.env.GAMES_URL;
  }
});

test("MW-F3) رسالة بوابة المانجا: لا «30 يوماً» — دائم بلا انتهاء", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../modules/manga/manga_web.js", import.meta.url), "utf8");
  assert.ok(!src.includes("30 يوماً"), "رجع نص انتهاء 30 يوماً!");
  assert.ok(!src.includes("ينتهي") && !src.includes("انتهاء"), "بطاقة المانجا لا تدّعي انتهاءً أصلًا (زر موقع/تطبيق بلا توكن)");
  const web = readFileSync(new URL("../lib/mangaWeb.js", import.meta.url), "utf8");
  assert.ok(web.includes("بلا تاريخ انتهاء"), "نص الدوام مفقود من lib/mangaWeb.js");
  const ttl = Number(web.match(/MANGA_LINK_TTL_MS = ([0-9* ]+);/)?.[1]?.split("*").reduce((a, b) => a * Number(b), 1));
  assert.ok(ttl >= 50 * 365 * 24 * 60 * 60 * 1000, "عمر رابط المانجا عمليًا دائم (≥50 سنة)");
});
