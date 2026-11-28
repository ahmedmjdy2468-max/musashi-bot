import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import handler, { isTrustedApkUrl, parseApkDetails, fetchApkDetails } from "../modules/downloads/apk.js";

const SEARCH_HTML = `
  <html><body>
  <a href="https://apkcombo.com/whatsapp-messenger/com.whatsapp/">WhatsApp</a>
  <a href="https://apkcombo.com/telegram/org.telegram.messenger/">Telegram</a>
  <a href="https://apkcombo.com/feed/some-feed/">feed</a>
  <a href="https://apkcombo.com/search/?q=x">search page</a>
  </body></html>`;

const DETAIL_HTML = `
  <html><body>
  <div>Version: 2.24.24.18</div>
  <span class="developer-name">Meta Platforms</span>
  <div>Size 45.2 MB</div>
  </body></html>`;

beforeEach(() => {
  global.db = { touch: () => {}, flushSync: () => {} };
});

test("K1) التحقق من المصدر: روابط APKCombo https فقط وتُرفض الملفات المباشرة والنطاقات الأخرى", () => {
  assert.equal(isTrustedApkUrl("https://apkcombo.com/whatsapp-messenger/com.whatsapp/download"), true);
  assert.equal(isTrustedApkUrl("https://apkcombo.com/downloader/apk/com.whatsapp/"), true);
  assert.equal(isTrustedApkUrl("http://apkcombo.com/whatsapp/com.whatsapp/download"), false, "http مرفوض");
  assert.equal(isTrustedApkUrl("https://evil.com/whatsapp/com.whatsapp/download"), false, "نطاق آخر مرفوض");
  assert.equal(isTrustedApkUrl("https://apkcombo.com/files/app.apk"), false, "ملف مباشر مرفوض");
  assert.equal(isTrustedApkUrl("https://apkcombo.com/files/app.exe"), false);
  assert.equal(isTrustedApkUrl("javascript:alert(1)"), false);
  assert.equal(isTrustedApkUrl(""), false);
});

test("K2) استخراج الإصدار والمطور والحجم من صفحة التطبيق عند توفرها فقط", () => {
  const d = parseApkDetails(DETAIL_HTML);
  assert.equal(d.version, "2.24.24.18");
  assert.equal(d.developer, "Meta Platforms");
  assert.equal(d.size, "45.2MB");

  assert.deepEqual(parseApkDetails(""), {}, "صفحة فارغة → لا بيانات وهمية");
  assert.deepEqual(parseApkDetails("<html><body>nothing here</body></html>"), {}, "لا مؤشرات → لا بيانات");
});

test("K3) جلب التفاصيل يرفض الرابط غير الموثوق بدون أي طلب شبكة", async () => {
  let called = 0;
  global.fetch = async () => {
    called += 1;
    throw new Error("should not be called");
  };
  const d = await fetchApkDetails("https://evil.com/app/download");
  assert.deepEqual(d, {});
  assert.equal(called, 0, "لم يحدث أي طلب شبكة لمصدر غير موثوق");
  delete global.fetch;
});

test("K4) أمر التطبيق: يعرض صفحة التحميل مع الإصدار والمطور والحجم وتنويه عدم تنفيذ APK", async () => {
  const replies = [];
  const m = { reply: async (t) => { replies.push(String(t)); }, react: async () => {} };
  global.fetch = async (url) => {
    if (String(url).includes("/search/")) {
      return { ok: true, status: 200, text: async () => SEARCH_HTML };
    }
    return { ok: true, status: 200, text: async () => DETAIL_HTML };
  };

  await handler(m, { command: "تطبيق", text: "whatsapp" });
  const out = replies.join("\n");
  assert.ok(out.includes("صفحة التحميل"), "يوضح أن الرابط صفحة تحميل");
  assert.ok(out.includes("الإصدار 2.24.24.18"), "الإصدار معروض");
  assert.ok(out.includes("المطور Meta Platforms"), "المطور معروض");
  assert.ok(out.includes("الحجم 45.2MB"), "الحجم معروض");
  assert.ok(out.includes("لا ينزّل ولا ينفّذ ملفات APK"), "تنويه عدم التنفيذ داخل البوت");
  assert.ok(out.includes("apkcombo.com"), "الروابط من المصدر الموثوق فقط");
  delete global.fetch;
});

test("K5) فشل البحث → رسالة خطأ صريحة بدون بيانات وهمية", async () => {
  const replies = [];
  const m = { reply: async (t) => { replies.push(String(t)); }, react: async () => {} };
  global.fetch = async () => { throw new Error("network down"); };

  await handler(m, { command: "تطبيق", text: "whatsapp" });
  assert.ok(replies.join("\n").includes("تعذّر البحث"), "رسالة الخطأ ظهرت");
  delete global.fetch;
});

test("K6) بدون نص → رسالة الاستخدام فقط", async () => {
  const replies = [];
  const m = { reply: async (t) => { replies.push(String(t)); }, react: async () => {} };
  await handler(m, { command: "تطبيق", text: "" });
  assert.ok(replies.join("\n").includes(".تطبيق"), "رسالة الاستخدام تشرح الأمر");
});
