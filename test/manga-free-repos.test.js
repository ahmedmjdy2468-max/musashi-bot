/**
 * 🏪 MUSASHI BOT · test/manga-free-repos.test.js
 * مستودعات موساشي الحرة — إضافي بالكامل (بلا شبكة؛ الجلب عبر fetchImpl محقون):
 * - FR1) تطبيع الروابط: HTTPS فقط + حجب المحلي/الخاص (SSRF) + حجب بيانات الدخول.
 * - FR2) الإضافة/الازدواج/الحد الأقصى/الحذف عبر validate محقون (بلا شبكة).
 * - FR3) الفهرس والتفاصيل وصفحات الفصول من مستودع صحيح + البحث + رفض المستودعات السيئة.
 * - FR4) الويب: state يضم freeRepos، freerepo_add برابط سيء → 400، free-index بلا توكن → 401.
 * - FR5) الواجهة: تبويب «مستودعاتي» + مسارات free-index/free-manga في manga.html.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";

import {
  normalizeFreeRepoUrl, listFreeRepos, addFreeRepo, removeFreeRepo,
  getFreeRepoIndex, findFreeManga, freeRepoChapterPages, fetchFreeRepoDoc,
  FREE_REPOS_MAX, resetFreeReposForTests,
} from "../core/mangaFreeRepos.js";
import { handleMangaWebRequest, resetMangaWebForTests } from "../lib/mangaWeb.js";
import { signWebToken } from "../lib/bankWeb.js";
import fs from "node:fs";
import path from "node:path";

const JID = "966500000009@s.whatsapp.net";
const URL_OK = "https://cdn.example.com/repos/musashi-arabic.json";

function seedDb() {
  global.db = { users: {}, manga: {}, touch: () => {}, flushSync: () => {} };
}

function goodDoc() {
  return {
    format: "musashi-manga-repo",
    version: 1,
    name: "مكتبة موساشي العربية",
    manga: [
      {
        id: "musashi-way",
        title: "طريق موساشي",
        author: "أحمد مجدي",
        cover: "https://cdn.example.com/c/w1.jpg",
        description: "حكاية الساموراي",
        tags: ["ساموراي", "أكشن"],
        chapters: [
          { number: "1", title: "البداية", pages: ["https://cdn.example.com/p/1/1.jpg", "https://cdn.example.com/p/1/2.jpg"] },
          { number: "2", title: "السيف", pages: ["https://cdn.example.com/p/2/1.jpg"] },
        ],
      },
      {
        id: "arabian-knight",
        title: "فارس الجزيرة",
        cover: "https://cdn.example.com/c/w2.jpg",
        chapters: [{ number: "1", pages: ["https://cdn.example.com/p/k/1.jpg"] }],
      },
    ],
  };
}

function fakeFetchDoc(doc) {
  return async () => JSON.stringify(doc);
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
    statusCode: null, headers: null, body: "",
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

test("FR1) تطبيع الروابط: HTTPS فقط + حجب المحلي/الخاص + حجب بيانات الدخول", () => {
  assert.equal(normalizeFreeRepoUrl("http://cdn.example.com/r.json"), null, "يُرفض HTTP");
  assert.equal(normalizeFreeRepoUrl("ftp://cdn.example.com/r.json"), null);
  assert.equal(normalizeFreeRepoUrl(""), null);
  assert.equal(normalizeFreeRepoUrl("https://localhost/r.json"), null, "يُرفض localhost");
  assert.equal(normalizeFreeRepoUrl("https://myhost.local/r.json"), null);
  assert.equal(normalizeFreeRepoUrl("https://127.0.0.1/r.json"), null);
  assert.equal(normalizeFreeRepoUrl("https://10.0.0.5/r.json"), null);
  assert.equal(normalizeFreeRepoUrl("https://192.168.1.10/r.json"), null);
  assert.equal(normalizeFreeRepoUrl("https://172.16.3.4/r.json"), null);
  assert.equal(normalizeFreeRepoUrl("https://169.254.10.10/r.json"), null);
  assert.equal(normalizeFreeRepoUrl("https://[::1]/r.json"), null);
  assert.equal(normalizeFreeRepoUrl("https://user:pass@cdn.example.com/r.json"), null, "يُرفض user:pass");
  assert.equal(normalizeFreeRepoUrl("https://cdn.example.com/repos/r.json"), "https://cdn.example.com/repos/r.json");
  assert.equal(normalizeFreeRepoUrl("https://cdn.example.com/repos/r.json/"), "https://cdn.example.com/repos/r.json");
});

test("FR2) الإضافة/الازدواج/الحد الأقصى/الحذف (validate محقون — بلا شبكة)", async () => {
  seedDb();
  resetFreeReposForTests();
  const validate = async () => ({ ok: true, name: "مستودع أحمد", count: 12 });
  const bad = async () => ({ ok: false, error: "الرابط لا يُعيد JSON صالحًا — تأكد من صيغة مستودع موساشي." });

  assert.equal(normalizeFreeRepoUrl(URL_OK) ? true : false, true);
  const added = await addFreeRepo(JID, URL_OK, { validate });
  assert.equal(added.ok, true);
  assert.match(added.repo.id, /^fr/);
  assert.equal(added.repo.name, "مستودع أحمد");
  assert.equal(added.count, 12);
  assert.equal(listFreeRepos(JID).length, 1);

  const dup = await addFreeRepo(JID, URL_OK, { validate });
  assert.equal(dup.ok, false);
  assert.match(dup.error, /مضاف عندك بالفعل/);

  const failing = await addFreeRepo(JID, "https://other.example.com/bad.json", { validate: bad });
  assert.equal(failing.ok, false);
  assert.match(failing.error, /فشل اختبار المستودع/);

  for (let i = 2; i <= FREE_REPOS_MAX; i++) {
    const r = await addFreeRepo(JID, `https://host${i}.example.com/r.json`, { validate });
    assert.equal(r.ok, true);
  }
  const cap = await addFreeRepo(JID, "https://overflow.example.com/r.json", { validate });
  assert.equal(cap.ok, false);
  assert.match(cap.error, /الحد الأقصى/);

  const removed = removeFreeRepo(JID, added.repo.id);
  assert.equal(removed.ok, true);
  assert.equal(removed.removed.url, URL_OK);
  const gone = removeFreeRepo(JID, added.repo.id);
  assert.equal(gone.ok, false);
  assert.match(gone.error, /لم أجد/);
});

test("FR3) الفهرس والتفاصيل وصفحات الفصول + البحث + رفض المستودعات السيئة", async () => {
  seedDb();
  resetFreeReposForTests();
  const opts = { fetchImpl: fakeFetchDoc(goodDoc()) };
  const added = await addFreeRepo(JID, URL_OK, { validate: async () => ({ ok: true, name: "مكتبة موساشي العربية", count: 2 }) });
  assert.equal(added.ok, true);
  const repoId = added.repo.id;

  // مستودع غير موجود
  const missing = await getFreeRepoIndex(JID, "fr404", opts);
  assert.equal(missing.ok, false);
  assert.match(missing.error, /لم أجد/);

  const idx = await getFreeRepoIndex(JID, repoId, opts);
  assert.equal(idx.ok, true);
  assert.equal(idx.total, 2);
  assert.equal(idx.items[0].sourceLabel, "مكتبة موساشي العربية");
  assert.match(idx.items[0].id, new RegExp(`^${repoId}:musashi-way$`));

  const searched = await getFreeRepoIndex(JID, repoId, { ...opts, q: "فارس" });
  assert.equal(searched.ok, true);
  assert.equal(searched.total, 1);
  assert.match(searched.items[0].id, /arabian-knight$/);

  const det = await findFreeManga(JID, repoId, "musashi-way", opts);
  assert.equal(det.ok, true);
  assert.equal(det.details.title, "طريق موساشي");
  assert.equal(det.details.sourceLabel, "مكتبة موساشي العربية");
  assert.equal(det.chapters.length, 2);
  assert.equal(det.chapters[0].pages, 2);
  assert.match(det.chapters[0].id, new RegExp(`^${repoId}:musashi-way:1$`));

  const noManga = await findFreeManga(JID, repoId, "nope", opts);
  assert.equal(noManga.ok, false);
  assert.match(noManga.error, /لم أجد هذا العمل/);

  const pages = await freeRepoChapterPages(`${repoId}:musashi-way:2`, opts);
  assert.deepEqual(pages, ["https://cdn.example.com/p/2/1.jpg"]);
  assert.equal(await freeRepoChapterPages(`${repoId}:musashi-way:999`, opts), null);
  assert.equal(await freeRepoChapterPages("mdx:abc:1", opts), null, "معرّفات غير حرّة تُرفض");

  // مستودعات سيئة: format خاطئ، manga مفقود، صفحات ليست HTTPS، معرفات سيئة
  const badFormat = await fetchFreeRepoDoc(URL_OK, { fetchImpl: fakeFetchDoc({ format: "other", manga: [] }) });
  assert.equal(badFormat.ok, false);
  assert.match(badFormat.error, /صيغة المستودع/);
  const noList = await fetchFreeRepoDoc(URL_OK, { fetchImpl: fakeFetchDoc({ format: "musashi-manga-repo" }) });
  assert.equal(noList.ok, false);
  assert.match(noList.error, /قائمة أعمال/);
  const httpPages = await fetchFreeRepoDoc(URL_OK, { fetchImpl: fakeFetchDoc({ format: "musashi-manga-repo", name: "x", manga: [{ id: "a", title: "ب", chapters: [{ number: "1", pages: ["http://insecure.example.com/p.jpg"] }] }] }) });
  assert.equal(httpPages.ok, false);
  assert.match(httpPages.error, /لا يوجد عمل صالح/);
  const notJson = await fetchFreeRepoDoc(URL_OK, { fetchImpl: async () => "not json" });
  assert.equal(notJson.ok, false);
  assert.match(notJson.error, /JSON/);
});

test("FR4) الويب: state يضم freeRepos + freerepo_add برابط سيء → 400 + free-index بلا توكن → 401", async () => {
  seedDb();
  await resetMangaWebForTests();
  process.env.GAMES_URL = "https://musashi.example.com";
  const token = signWebToken({ u: JID, c: JID });

  const st = await call("GET", `/api/manga/state?t=${encodeURIComponent(token)}`);
  assert.equal(st.res.statusCode, 200);
  assert.ok(Array.isArray(st.json.freeRepos));

  const badAdd = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "freerepo_add", url: "http://insecure.example.com/r.json" }) });
  assert.equal(badAdd.res.statusCode, 400);

  const noTok = await call("GET", "/api/manga/free-index?repoId=frx");
  assert.equal(noTok.res.statusCode, 401);

  const unknownOp = await call("POST", "/api/manga/action", { body: JSON.stringify({ token, op: "freerepo_nope" }) });
  assert.equal(unknownOp.res.statusCode, 400);
});

test("FR5) الواجهة: تبويب «مستودعاتك» ومجموعات التنقل + مسارات المستودعات الحرة", () => {
  const html = fs.readFileSync(path.join(process.cwd(), "lib", "webgames", "manga.html"), "utf8");
  assert.ok(html.includes('data-scope="freerepos"'), "التبويب مفقود");
  assert.ok(html.includes("مستودعاتك"));
  assert.ok(html.includes('aria-label="اكتشاف الأعمال"'));
  assert.ok(html.includes('aria-label="قوائم القراءة والملف الشخصي"'));
  assert.ok(html.includes("/api/manga/free-index"));
  assert.ok(html.includes("/api/manga/free-manga"));
  assert.ok(html.includes("openFreeDetails"));
  assert.ok(html.includes("openFreeRepo"));
  assert.ok(html.includes("@keyframes mstFadeUp"), "حركة الظهور أصبحت معرّفة");
});

/* ─── تحسينات تشخيص الأخطاء وقبول الروابط الشائعة ───
 * شكوى ميدانية: «لا أستطيع إضافة مستودعات ولا روابط — أخطاء كل مرة».
 * الأسباب الشائعة: لصق رابط صفحة GitHub (blob) بدل ملف raw، إهمال https://،
 * ورسائل خطأ مبهمة لا توضح السبب (fetch failed / HTTP 404). */
test("FR-U1) روابط GitHub blob/raw تتحول تلقائياً إلى raw.githubusercontent", () => {
  const blob = normalizeFreeRepoUrl("https://github.com/ahmed/mangas/blob/main/repo.json");
  assert.equal(blob, "https://raw.githubusercontent.com/ahmed/mangas/main/repo.json", "blob → raw");
  const raw = normalizeFreeRepoUrl("https://github.com/ahmed/mangas/raw/main/repo.json");
  assert.equal(raw, "https://raw.githubusercontent.com/ahmed/mangas/main/repo.json", "raw → raw");
  const www = normalizeFreeRepoUrl("https://www.github.com/ahmed/mangas/blob/main/a/b.json");
  assert.equal(www, "https://raw.githubusercontent.com/ahmed/mangas/main/a/b.json", "www + مسار متعدد");
});

test("FR-U2) الروابط بلا بروتوكول تأخذ https تلقائياً", () => {
  assert.equal(
    normalizeFreeRepoUrl("raw.githubusercontent.com/u/r/main/repo.json"),
    "https://raw.githubusercontent.com/u/r/main/repo.json",
  );
  // ما زال يرفض HTTP الصريح وغير الروابط
  assert.equal(normalizeFreeRepoUrl("http://cdn.example.com/r.json"), null, "يُرفض HTTP");
  assert.equal(normalizeFreeRepoUrl("لا رابط هنا"), null);
});

test("FR-U3) رسائل الخطأ تفصّل السبب الحقيقي (404/403/5xx/DNS/HTML)", async () => {
  const host = "https://cdn.example.com/repo.json";
  const e404 = await fetchFreeRepoDoc(host, { fetchImpl: async () => { const x = new Error("HTTP 404"); throw x; } });
  assert.ok(e404.error.includes("404") && e404.error.includes(".json"), "404 يوضّح أن الرابط يجب أن يشير لملف json");
  const e403 = await fetchFreeRepoDoc(host, { fetchImpl: async () => { throw new Error("HTTP 403"); } });
  assert.ok(e403.error.includes("403"), "403 مذكور صراحة");
  const e5xx = await fetchFreeRepoDoc(host, { fetchImpl: async () => { throw new Error("HTTP 502"); } });
  assert.ok(e5xx.error.includes("502") && e5xx.error.includes("عطلاً"), "502 عطل مؤقت");
  const dns = new Error("fetch failed"); dns.cause = { code: "ENOTFOUND" };
  const edns = await fetchFreeRepoDoc(host, { fetchImpl: async () => { throw dns; } });
  assert.ok(edns.error.includes("cdn.example.com") && /حل عنوان|ENOTFOUND|الرابط/.test(edns.error), "DNS يذكر الموقع");
  const html = await fetchFreeRepoDoc(host, { fetchImpl: async () => "<!DOCTYPE html><html><body>صفحة</body></html>" });
  assert.ok(html.error.includes("HTML") && html.error.includes("Raw"), "HTML يوجّه لزر Raw");
  const bom = await fetchFreeRepoDoc(host, {
    fetchImpl: async () => "\uFEFF" + JSON.stringify({
      name: "بوم", manga: [{ id: "m1", title: "عنوان", chapters: [{ id: "c1", title: "فصل", pages: ["https://img.example.com/1.jpg"] }] }],
    }),
  });
  assert.ok(bom.ok && bom.name === "بوم", "BOM يُتجاهل ويُقبل الملف");
});
