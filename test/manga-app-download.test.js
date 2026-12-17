/**
 * تطبيق مانجا موساشي: أوامر .مانجا_ويب/.ويب_مانجا → صفحة تحميل APK،
 * ومسارا /manga/download و/manga/download/apk يخدمان فعليًا.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("الأمران يوجّهان لصفحة تحميل التطبيق بزر CTA بلا رابط مكشوف", async () => {
  const handler = (await import("../modules/manga/manga_web.js")).default;
  assert.ok(handler.command.includes("مانجا_ويب"));
  assert.ok(handler.command.includes("ويب_مانجا"));
  assert.ok(handler.command.includes("المانها_الويب"));
  const src = read("modules/manga/manga_web.js");
  assert.match(src, /mangaAppDownloadLink/);
  assert.match(src, /ctaUrlButton\("📱 حمّل تطبيق مانجا موساشي"/);
  assert.doesNotMatch(src, /mangaLink|signWebToken/);
});

test("صفحة التحميل تعرض الإصدار والحجم الفعلي وخطوات التثبيت وبديل الموقع", async () => {
  const { renderMangaDownloadPage, mangaAppApkBuffer, mangaAppMeta } =
    await import("../lib/mangaAppDownload.js");
  const html = renderMangaDownloadPage();
  const apk = mangaAppApkBuffer();
  assert.ok(apk && apk.length > 10000, "APK موجود وحجمه معقول");
  assert.equal(apk.subarray(0, 2).toString(), "PK", "APK أرشيف ZIP صالح البنية");
  assert.match(html, /مانجا موساشي/);
  assert.ok(html.includes(mangaAppMeta().versionName));
  assert.ok(html.includes((apk.length / (1024 * 1024)).toFixed(2)));
  assert.match(html, /href="\/manga\/download\/apk"/);
  assert.match(html, /السماح من هذا المصدر/);
  assert.match(html, /href="\/manga"/);
  assert.doesNotMatch(html, /\{\{[A-Z_]+\}\}/);
});

test("مسار APK يرد بالمايم والاسم الصحيحين ومسار الصفحة 200", async () => {
  const { handleMangaAppDownloadRequest, mangaAppApkBuffer } =
    await import("../lib/mangaAppDownload.js");
  const fakeRes = () => ({
    status: 0, headers: {}, body: null,
    writeHead(status, headers) { this.status = status; this.headers = headers; },
    end(body) { this.body = body; },
  });

  let res = fakeRes();
  assert.equal(handleMangaAppDownloadRequest(
    { method: "GET" }, res, new URL("https://x/manga/download"), ["manga", "download"]), true);
  assert.equal(res.status, 200);
  assert.match(res.headers["Content-Type"], /text\/html/);

  res = fakeRes();
  assert.equal(handleMangaAppDownloadRequest(
    { method: "GET" }, res, new URL("https://x/manga/download/apk"),
    ["manga", "download", "apk"]), true);
  assert.equal(res.status, 200);
  assert.equal(res.headers["Content-Type"], "application/vnd.android.package-archive");
  assert.match(res.headers["Content-Disposition"], /attachment; filename="musashi-manga-.+\.apk"/);
  assert.equal(Number(res.headers["Content-Length"]), mangaAppApkBuffer().length);
  assert.equal(res.body.length, mangaAppApkBuffer().length);

  // مسارات أخرى لا تُبتلع
  res = fakeRes();
  assert.equal(handleMangaAppDownloadRequest(
    { method: "GET" }, res, new URL("https://x/manga"), ["manga"]), false);
});

test("gamesWeb يفحص مسار التحميل قبل بروكسي الموقع والقارئ القديم", () => {
  const src = read("lib/gamesWeb.js");
  const dl = src.indexOf("handleMangaAppDownloadRequest(req, res, url, parts)");
  const proxy = src.indexOf("isMangaSiteRequest(parts, req)");
  const legacy = src.indexOf("handleMangaWebRequest(req, res, url, parts)");
  assert.ok(dl > 0 && proxy > dl && legacy > dl);
});

test("مشروع أندرويد: اسم وحزمة وإصدار وعنوان خدمة قابل للتغيير", () => {
  assert.match(read("android-app/app/src/main/res/values/strings.xml"), /مانجا موساشي/);
  const gradle = read("android-app/app/build.gradle");
  assert.match(gradle, /applicationId "com\.musashi\.manga"/);
  assert.match(gradle, /versionName "1\.0\.0"/);
  assert.match(read("android-app/app/src/main/res/values/strings.xml"), /musashi\.cc\.cd\/manga/);
  const main = read("android-app/app/src/main/java/com/musashi/manga/MainActivity.java");
  assert.match(main, /onShowFileChooser/);
  assert.match(main, /setDownloadListener/);
  assert.match(main, /canGoBack/);
  assert.match(main, /إعادة المحاولة/);
});
