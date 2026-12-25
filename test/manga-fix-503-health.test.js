/**
 * إصلاحات قسم المانجا: 503 JSON بدل 502، صحة المشرف، أمان صور المرآة،
 * سقوف المكتبة، وتنزيل blob/أخطاء HTTP في تطبيق الأندرويد.
 * بلا شبكة خارجية — خوادم محلية ومحقونات فقط.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.NODE_ENV = "test";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("MF1) لا 502 في مسارات أخطاء المانجا — 503 JSON بدلها", () => {
  for (const rel of [
    "lib/mangaWeb.js",
    "manga-site/backend/app.js",
    "manga-site/backend/sources/source-catalog.js",
  ]) {
    assert.equal(read(rel).includes("502"), false, `${rel} بلا 502`);
  }
  assert.equal((read("lib/mangaWeb.js").match(/503/g) || []).length >= 6, true);
});

test("MF2) صور المرآة: HTTPS عام فقط عبر الطبقة المثبتة، وbaseUrl غير الآمن مرفوض", async () => {
  const {
    buildMirrorAdapter, setMangaHostResolverForTests,
    setMangaHttpGetForTests, resetMangaSourcesUserForTests,
  } = await import("../core/mangaSourcesUser.js");
  global.db = { manga: {}, touch: () => {} };
  setMangaHostResolverForTests(async (host) => [
    { address: host.includes("internal") ? "127.0.0.1" : "93.184.216.34", family: 4 },
  ]);
  const calls = [];
  setMangaHttpGetForTests(async (url, opts) => {
    calls.push({ url, opts });
    if (url.includes("/at-home/")) {
      return { status: 200, body: JSON.stringify({
        baseUrl: "http://127.0.0.1:9999", chapter: { hash: "h", data: ["1.jpg"] },
      }) };
    }
    return { status: 200, body: Buffer.from([0xff, 0xd8, 0xff]) };
  });
  try {
    const adapter = buildMirrorAdapter("https://mirror.example.com", "مرآة");
    await assert.rejects(() => adapter.chapterPages("ch1"), /NO_PAGES/);
    await assert.rejects(
      () => adapter.fetchImageBuffer("http://mirror.example.com/1.jpg"),
      /IMAGE_URL_INVALID/);
    await assert.rejects(
      () => adapter.fetchImageBuffer("https://internal.example.com/1.jpg"),
      /MIRROR_HOST_BLOCKED/);
    const buf = await adapter.fetchImageBuffer("https://cdn.example.com/1.jpg");
    assert.deepEqual([...buf], [0xff, 0xd8, 0xff]);
    const imgCall = calls.at(-1);
    assert.equal(imgCall.opts.binary, true);
    assert.equal(imgCall.opts.target.address, "93.184.216.34");
    assert.ok(imgCall.opts.maxBytes > 0 && imgCall.opts.timeoutMs > 0);
  } finally {
    resetMangaSourcesUserForTests();
  }
});

test("MF3) المكتبة: سقف 200 وتقييد صفحة التقدم داخل إجمالي الصفحات", async () => {
  const { toggleFavorite, toggleFollow, saveProgress, listFavorites, listFollowing, getProgress } =
    await import("../core/mangalib.js");
  global.db = { manga: {}, touch: () => {} };
  const jid = "966500000006@s.whatsapp.net";
  for (let i = 0; i < 205; i++) toggleFavorite(jid, `m${i}`, { title: `عمل ${i}` });
  for (let i = 0; i < 205; i++) toggleFollow(jid, `m${i}`, { title: `عمل ${i}` });
  assert.equal(listFavorites(jid).length, 200);
  assert.equal(listFollowing(jid).length, 200);
  assert.equal(listFavorites(jid)[0].id, "m204", "الأحدث يبقى");
  const p = saveProgress(jid, "m1", { chapter: "3", page: 999, totalPages: 20, title: "س" });
  assert.equal(p.page, 20);
  const p2 = saveProgress(jid, "m1", { chapter: "3", page: -5, totalPages: -1, title: "س" });
  assert.equal(p2.page, 0);
  assert.equal(p2.totalPages, 0);
  assert.equal(getProgress(jid, "m1").page, 0);
});

test("MF4) المشرف لا يتبنّى خدمة غريبة على المنفذ (404 ليست صحة)", async () => {
  const { ensureMangaSite, stopMangaSite, mangaSiteStatus } =
    await import("../lib/mangaSiteSupervisor.js");
  const foreign = http.createServer((req, res) => { res.writeHead(404); res.end("{}"); });
  await new Promise((r) => foreign.listen(0, "127.0.0.1", r));
  const port = foreign.address().port;
  try {
    await ensureMangaSite({ force: true, port, entry: path.join(ROOT, "manga-site/backend/server.js"), cwd: ROOT });
    await sleep(300);
    assert.equal(mangaSiteStatus().adopted, false);
    assert.equal(mangaSiteStatus().healthy, false);
  } finally {
    stopMangaSite();
    await new Promise((r) => foreign.close(r));
    await sleep(300);
  }
});

test("MF5) المشرف يعيد تشغيل باكند معلّق لا يرد على فحص الصحة", async () => {
  const { ensureMangaSite, stopMangaSite, mangaSiteStatus } =
    await import("../lib/mangaSiteSupervisor.js");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "manga-hung-"));
  const hungEntry = path.join(tmp, "hung.cjs");
  fs.writeFileSync(hungEntry, "setInterval(() => {}, 1000);\n"); // حي ولا يستمع
  const probeServer = http.createServer();
  await new Promise((r) => probeServer.listen(0, "127.0.0.1", r));
  const port = probeServer.address().port;
  await new Promise((r) => probeServer.close(r));
  try {
    await ensureMangaSite({
      force: true, port, entry: hungEntry, cwd: tmp,
      healthIntervalMs: 200, maxHealthFailures: 2,
    });
    assert.ok(mangaSiteStatus().pid, "الابن المعلّق يعمل");
    const t0 = Date.now();
    while (Date.now() - t0 < 8000 && mangaSiteStatus().restarts < 1) await sleep(200);
    assert.ok(mangaSiteStatus().restarts >= 1, "أُعيد تشغيل المعلّق");
  } finally {
    stopMangaSite();
    await sleep(300);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("MF6) الأندرويد: خطأ HTTP رئيسي لصندوق المحاولة وجسر حفظ blob", () => {
  const java = read("android-app/app/src/main/java/com/musashi/manga/MainActivity.java");
  assert.match(java, /onReceivedHttpError/);
  assert.match(java, /isForMainFrame\(\) && errorResponse\.getStatusCode\(\) >= 500/);
  assert.match(java, /addJavascriptInterface\(new DownloadBridge\(\), "MusashiAndroid"\)/);
  assert.match(java, /saveBase64File/);
  assert.match(java, /startsWith\("blob:"\)/);
  const plus = read("manga-site/src/js/95-plus.js");
  assert.match(plus, /MusashiAndroid\.saveBase64File/);
  assert.match(read("manga-site/index.html"), /MusashiAndroid\.saveBase64File/,
    "النسخة المبنية محدّثة");
});
