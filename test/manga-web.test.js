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

import { mangaLink, handleMangaWebRequest, resetMangaWebForTests } from "../lib/mangaWeb.js";
import { signWebToken, verifyWebToken } from "../lib/bankWeb.js";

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

test("MW1) الرابط الموقّع: null بلا GAMES_URL وصحيح معه", () => {
  delete process.env.GAMES_URL;
  delete process.env.PUBLIC_WEB_URL;
  assert.equal(mangaLink(CHAT, JID, "أحمد"), null);
  process.env.GAMES_URL = "https://musashi.example.com";
  const link = mangaLink(CHAT, JID, "أحمد");
  assert.ok(link.startsWith("https://musashi.example.com/manga?"));
  const token = new URL(link).searchParams.get("t");
  const v = verifyWebToken(token, { u: JID, c: CHAT });
  assert.equal(v.ok, true);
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
  assert.equal(typeof ok.json.night, "boolean");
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
});

test("MW5) مسار مجهول → 404 وصفحة القارئ تُخدَّم HTML", async () => {
  seedDb();
  const unknown = await call("GET", "/api/manga/whatever");
  assert.equal(unknown.res.statusCode, 404);
  const page = await call("GET", "/manga");
  assert.equal(page.res.statusCode, 200);
  assert.match(String(page.res.headers["Content-Type"] || ""), /text\/html/);
  assert.ok(page.res.body.includes("مكتبة المانها"));
  await resetMangaWebForTests();
});

test("MW6) مصادر شخصية: إضافة مع اختبار ping ثم تكرار ثم حد أقصى ثم حذف", async () => {
  seedDb();
  await resetMangaWebForTests();
  const token = signWebToken({ u: JID, c: CHAT });
  const originalFetch = global.fetch;
  global.fetch = async () => ({ ok: true, status: 200, text: async () => "pong" });
  try {
    const add1 = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "src_add", baseUrl: "https://mirror-a.example.com" }) });
    assert.equal(add1.json.ok, true);
    assert.match(add1.json.source.id, /^um/);
    assert.equal(add1.json.sources.length, 1);
    assert.equal(typeof add1.json.latencyMs, "number");

    const dup = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "src_add", baseUrl: "https://mirror-a.example.com" }) });
    assert.equal(dup.res.statusCode, 400);

    for (const host of ["mirror-b", "mirror-c"]) {
      const r = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "src_add", baseUrl: `https://${host}.example.com` }) });
      assert.equal(r.json.ok, true);
    }
    const cap = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "src_add", baseUrl: "https://mirror-d.example.com" }) });
    assert.equal(cap.res.statusCode, 400);

    const st = await call("GET", `/api/manga/state?t=${encodeURIComponent(token)}`);
    assert.equal(st.json.sources.length, 3);

    const { adapterFor } = await import("../core/mangasources/index.js");
    assert.ok(adapterFor(`${add1.json.source.id}:some-uuid`));

    const rm = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "src_remove", sourceId: add1.json.source.id }) });
    assert.equal(rm.json.ok, true);
    assert.equal(rm.json.sources.length, 2);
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
    const deadPing = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "src_add", baseUrl: "https://dead.example.com" }) });
    assert.equal(deadPing.res.statusCode, 502);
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

test("MW9) مستودعات تاتشيومي: جاهز + استعراض + تفعيل مصدر متوافق + تعطيل", async () => {
  seedDb();
  await resetMangaWebForTests();
  const token = signWebToken({ u: JID, c: CHAT });
  const originalFetch = global.fetch;
  global.fetch = mockRepoFetch();
  try {
    const st = await call("GET", `/api/manga/state?t=${encodeURIComponent(token)}`);
    assert.equal(st.json.ok, true);
    assert.ok(Array.isArray(st.json.repos));
    const ready = st.json.repos.find((r) => r.builtin);
    assert.ok(ready, "يوجد مستودع جاهز مدمج");
    assert.equal(ready.id, "mr-keiyoushi");
    assert.ok(Array.isArray(st.json.repoSources));

    const browse = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_browse", repoId: "mr-keiyoushi" }) });
    assert.equal(browse.json.ok, true);
    assert.equal(browse.json.total, 3);
    assert.equal(browse.json.items[0].lang, "ar");
    assert.ok(Array.isArray(browse.json.enabled));

    const en = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_enable", repoId: "mr-keiyoushi", baseUrl: "https://mirror-ar.example.com", label: "مرآة عربية" }) });
    assert.equal(en.json.ok, true);
    assert.match(en.json.source.id, /^um/);
    assert.equal(en.json.repoSources.length, 1);

    const { adapterFor } = await import("../core/mangasources/index.js");
    assert.ok(adapterFor(`${en.json.source.id}:uuid-x`));

    const dupEn = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_enable", repoId: "mr-keiyoushi", baseUrl: "https://mirror-ar.example.com" }) });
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

    const browse2 = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_browse", repoId: add.json.repos.find((r) => !r.builtin).id }) });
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

test("MW10) مستودعات: http مرفوض + 18+ محظور + غير متوافق + حد 8 مصادر", async () => {
  seedDb();
  await resetMangaWebForTests();
  const token = signWebToken({ u: JID, c: CHAT });
  const originalFetch = global.fetch;
  global.fetch = mockRepoFetch();
  try {
    const insecure = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_add", url: "http://repo.example.com" }) });
    assert.equal(insecure.res.statusCode, 400);

    const unknownBrowse = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_browse", repoId: "mr404" }) });
    assert.equal(unknownBrowse.res.statusCode, 400);
    const unknownEnable = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_enable", repoId: "mr404", baseUrl: "https://x.example.com" }) });
    assert.equal(unknownEnable.res.statusCode, 400);

    const nsfw = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_enable", repoId: "mr-keiyoushi", baseUrl: "https://adult.example.com" }) });
    assert.equal(nsfw.res.statusCode, 403);

    const broken = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_enable", repoId: "mr-keiyoushi", baseUrl: "https://broken.example.com" }) });
    assert.equal(broken.res.statusCode, 502);
    const st = await call("GET", `/api/manga/state?t=${encodeURIComponent(token)}`);
    assert.equal(st.json.repoSources.length, 0);

    const { resetMangaReposForTests } = await import("../core/mangaRepos.js");
    for (let i = 0; i < 8; i++) {
      resetMangaReposForTests();
      global.fetch = (function make(i2) {
        const inner = mockRepoFetch();
        const base = `https://src${i2}.example.com`;
        return async (url) => {
          const u = String(url);
          if (u === "https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.min.json") {
            const idx = [{ name: `E${i2}`, pkg: "p", lang: "en", nsfw: 0, sources: [{ name: `S${i2}`, id: `9${i2}`, baseUrl: base, lang: "en" }] }];
            return { ok: true, status: 200, text: async () => JSON.stringify(idx) };
          }
          return inner(url);
        };
      })(i);
      const r = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_enable", repoId: "mr-keiyoushi", baseUrl: `https://src${i}.example.com` }) });
      assert.equal(r.json.ok, true, `تفعيل المصدر ${i}`);
    }
    resetMangaReposForTests();
    global.fetch = (function () {
      const inner = mockRepoFetch();
      return async (url) => {
        const u = String(url);
        if (u === "https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.min.json") {
          const idx = [{ name: "E9", pkg: "p", lang: "en", nsfw: 0, sources: [{ name: "S9", id: "99", baseUrl: "https://src9.example.com", lang: "en" }] }];
          return { ok: true, status: 200, text: async () => JSON.stringify(idx) };
        }
        return inner(url);
      };
    })();
    const cap = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_enable", repoId: "mr-keiyoushi", baseUrl: "https://src9.example.com" }) });
    assert.equal(cap.res.statusCode, 400);

    const rmUnknown = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "repo_remove", repoId: "mr404" }) });
    assert.equal(rmUnknown.res.statusCode, 400);
  } finally {
    global.fetch = originalFetch;
    await resetMangaWebForTests();
  }
});
