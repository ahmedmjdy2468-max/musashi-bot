/**
 * 📚 MUSASHI BOT · test/manga-repo-enable.test.js
 * إصلاح «رد غير صالح» في تفعيل مصادر المانجا:
 * - repo_enable: النجاح والفشل كلاهما يردّان JSON دائماً (ليس HTML).
 * - fetchRepoIndex يجلب index.json وindex.min.json بالتوازي مع تراجع سليم
 *   (سقف الزمن 8 ثوانٍ بدل 20 — حتى لا يقطع بروكسي الاستضافة الطلب).
 * - api() في صفحة الويب: مهلة عميل (AbortController) ورسالة خطأ تُظهر HTTP status
 *   بدل «رد غير صالح» الغامضة.
 * - الخادم: مسار action مغلّف بـ try/catch دفاعي يرد JSON عند أي استثناء.
 * بلا أي طلب شبكة خارجي — كل شيء عبر fetch مُزوَّر.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";

import { handleMangaWebRequest, resetMangaWebForTests } from "../lib/mangaWeb.js";
import { signWebToken } from "../lib/bankWeb.js";
import { setMangaHostResolverForTests, setMangaHttpGetForTests } from "../core/mangaSourcesUser.js";
import { fetchRepoIndex, addUserRepo, resetMangaReposForTests, REPO_INDEX_TIMEOUT_MS } from "../core/mangaRepos.js";
import { setSafeDownloadLookupForTests } from "../lib/downloads/safeDownload.js";
// شبكة مُزوَّرة بالكامل: DNS يعيد عنواناً عاماً ثابتاً بدل حلّ حقيقي
setSafeDownloadLookupForTests(async () => [{ address: "93.184.216.34", family: 4 }]);
test.after(() => setSafeDownloadLookupForTests(null));


const JID = "966500000009@s.whatsapp.net";
const CHAT = "966500000009@s.whatsapp.net";
const ROOT = process.cwd();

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

async function call(method, path2, { body } = {}) {
  const res = fakeRes();
  const url = new URL("http://localhost" + path2);
  const parts = url.pathname.split("/").filter(Boolean);
  await handleMangaWebRequest(fakeReq(method, path2, body), res, url, parts);
  let json = null;
  try { json = JSON.parse(res.body); } catch {}
  return { res, json };
}

const REPO_URL = "https://repo-mock.example.com";
const SOURCE_BASE = "https://mirror-mock.example.com";
const ENTRIES = [{
  name: "امتداد اختبار",
  pkg: "test.pkg",
  lang: "ar",
  nsfw: 0,
  sources: [{ name: "مصدر اختبار", id: "mock.src", baseUrl: SOURCE_BASE, lang: "ar" }],
}];

/** fetch مُزوَّر: فهرس المستودع من REPO_URL، وping من أي مصدر آخر. */
function mockFetch({ indexJson, pingBody }) {
  const original = global.fetch;
  global.fetch = async (url) => {
    const s = String(url);
    if (s.startsWith(REPO_URL)) {
      const file = s.slice(REPO_URL.length + 1);
      if (file === "index.json" && indexJson) return { ok: true, status: 200, text: async () => JSON.stringify(indexJson) };
      if (file === "index.min.json") return { ok: true, status: 200, text: async () => JSON.stringify(indexJson) };
      return { ok: false, status: 404, text: async () => "nf" };
    }
    return { ok: true, status: 200, text: async () => pingBody };
  };
  setMangaHttpGetForTests(async (u, o) => {
    const response = await global.fetch(u, o);
    return { status: response.status, body: await response.text() };
  });
  return original;
}

test("MR1) repo_enable ناجح يرد JSON 200 مع المصدر المفعّل", async () => {
  seedDb();
  resetMangaReposForTests();
  await resetMangaWebForTests();
  const token = signWebToken({ u: JID, c: CHAT });
  const original = mockFetch({ indexJson: ENTRIES, pingBody: "pong" });
  setMangaHostResolverForTests(async () => [{ address: "93.184.216.34", family: 4 }]);
  try {
    addUserRepo(JID, REPO_URL);
    const r = await call("POST", "/api/manga/action", {
      body: JSON.stringify({ token, op: "repo_enable", repoId: REPO_URL, baseUrl: SOURCE_BASE, label: "مصدر تجربة" }),
    });
    assert.equal(r.res.statusCode, 200);
    assert.equal(r.json.ok, true);
    assert.equal(r.json.source.baseUrl, SOURCE_BASE);
    assert.ok(typeof r.json.latencyMs === "number");
  } finally {
    global.fetch = original;
    resetMangaReposForTests();
    await resetMangaWebForTests();
  }
});

test("MR2) repo_enable بفشل التوافق يرد JSON 503 برسالة إرشادية (وليس HTML)", async () => {
  seedDb();
  resetMangaReposForTests();
  await resetMangaWebForTests();
  const token = signWebToken({ u: JID, c: CHAT });
  const original = mockFetch({ indexJson: ENTRIES, pingBody: "<html>not a mirror</html>" });
  setMangaHostResolverForTests(async () => [{ address: "93.184.216.34", family: 4 }]);
  try {
    addUserRepo(JID, REPO_URL);
    const r = await call("POST", "/api/manga/action", {
      body: JSON.stringify({ token, op: "repo_enable", repoId: REPO_URL, baseUrl: SOURCE_BASE }),
    });
    assert.equal(r.res.statusCode, 503);
    assert.equal(r.json.ok, false);
    assert.match(r.json.error, /مرآة MangaDex/);
  } finally {
    global.fetch = original;
    resetMangaReposForTests();
    await resetMangaWebForTests();
  }
});

test("MR3) fetchRepoIndex: index.json مفقود → تراجع إلى index.min.json بالتوازي", async () => {
  seedDb();
  resetMangaReposForTests();
  const original = mockFetch({ indexJson: null, pingBody: "pong" });
  // في الـ mock أعلاه index.json يرد 404 وindex.min.json يرد ENTRIES عبر مسار null؟ لا —
  // نعيد التعريف بدقة: index.json = 404، index.min.json = بيانات.
  global.fetch = async (url) => {
    const s = String(url);
    if (s === `${REPO_URL}/index.min.json`) return { ok: true, status: 200, text: async () => JSON.stringify(ENTRIES) };
    if (s.startsWith(REPO_URL)) return { ok: false, status: 404, text: async () => "nf" };
    return { ok: true, status: 200, text: async () => "pong" };
  };
  try {
    const r = await fetchRepoIndex(REPO_URL);
    assert.equal(r.ok, true);
    assert.equal(r.entries.length, 1);
    assert.equal(r.entries[0].sources[0].baseUrl, SOURCE_BASE);
  } finally {
    global.fetch = original;
    resetMangaReposForTests();
  }
});

test("MR4) مهلة الفهرس ≤ 8000ms (سقف repo_enable ≈ 16ث — دون حد بروكسي 30ث)", () => {
  assert.ok(REPO_INDEX_TIMEOUT_MS <= 8000, `REPO_INDEX_TIMEOUT_MS=${REPO_INDEX_TIMEOUT_MS} يجب أن يكون ≤ 8000`);
});

test("MR5) صفحة الويب: مهلة عميل + رسالة خطأ تُظهر HTTP بدل «رد غير صالح»", () => {
  const src = fs.readFileSync(path.join(ROOT, "lib/webgames/manga.html"), "utf8");
  assert.ok(src.includes("AbortController"), "api() يجب أن تستخدم AbortController لمهلة العميل");
  assert.ok(src.includes("تعذّر قراءة رد الخادم"), "رسالة الخطأ يجب أن تُظهر فشل قراءة الرد مع الحالة");
  assert.ok(src.includes("r.status"), "يجب إظهار رقم حالة HTTP في رسالة الخطأ");
  assert.ok(src.includes("انتهت مهلة الطلب"), "رسالة مهلة العميل يجب أن تكون واضحة");
  assert.doesNotMatch(src, /رد غير صالح/, "لا تبقى أي رسالة «رد غير صالح» غامضة");
});

test("MR6) الخادم: مسار action مغلّف بـ try/catch دفاعي يرد JSON عند الاستثناء", () => {
  const src = fs.readFileSync(path.join(ROOT, "lib/mangaWeb.js"), "utf8");
  const idx = src.lastIndexOf("handleAction(payload, url, res)");
  assert.ok(idx > 0, "استدعاء handleAction موجود");
  const around = src.slice(Math.max(0, idx - 300), idx + 300);
  assert.match(around, /try\s*\{/, "استدعاء handleAction داخل try");
  assert.match(around, /catch/, "مع catch دفاعي");
  // رسالة ألطف قصدًا (تدقيق PR32: لا «غير متوقع» غامضة) مع بقاء JSON+500
  assert.match(around, /sendJson\(res, 500/, "الاستثناء يرد JSON بحالة 500");
  assert.match(around, /تعذّر إتمام العملية في المانجا الآن/, "رسالة عربية إرشادية");
  assert.doesNotMatch(around, /error: "[^"]*غير متوقع/, "لا رسالة غامضة للمستخدم (التعليق الداخلي لا يُحتسب)");
});

test("MR7) البحث في الويب يعرض نتائج المستودعات الحرة موسومة بمصدرها", async () => {
  seedDb();
  await resetMangaWebForTests();
  resetMangaReposForTests();
  const token = signWebToken({ u: JID, c: CHAT });
  const doc = {
    format: "musashi-manga-repo", version: 1, name: "مكتبة أحمد",
    manga: [{ id: "one-piece", title: "One Piece", cover: "https://cdn.example.com/op.jpg",
      chapters: [{ number: "1", title: "البداية", pages: ["https://cdn.example.com/p1.jpg"] }] }],
  };
  const repoUrl = "https://cdn.example.com/repos/mr7.json";
  const original = global.fetch;
  global.fetch = async (url) => {
    const s2 = String(url);
    if (s2 === repoUrl) return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(doc) };
    throw new Error("offline-for-test");
  };
  try {
    const { addFreeRepo } = await import("../core/mangaFreeRepos.js");
    const added = await addFreeRepo(JID, repoUrl, { validate: async () => ({ ok: true, name: "مكتبة أحمد", count: 1 }) });
    assert.equal(added.ok, true);
    const r = await call("GET", `/api/manga/browse?scope=search&q=${encodeURIComponent("one piece")}&t=${encodeURIComponent(token)}`);
    assert.equal(r.res.statusCode, 200);
    assert.ok(r.json.results.some((it) => String(it.id || it.ref || "").includes("one-piece")), "نتائج من المستودع الحر");
    const repoState = r.json.sources.find((s2) => s2.id === added.repo.id);
    assert.ok(repoState, "حالة المستودع الحر تظهر للمستخدم");
    assert.equal(repoState.ok, true);
    assert.ok(r.json.results.some((it) => it.sourceLabel === "مكتبة أحمد"), "النتيجة تحمل هوية المستودع");
  } finally {
    global.fetch = original;
    resetMangaReposForTests();
    await resetMangaWebForTests();
  }
});
