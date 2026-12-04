/**
 * اختبارات حماية التحميلات من الروابط الفاسدة (عطل أمر تيك «صح دون تحميل»).
 *
 * العطل الأصلي: مكتبة btch-downloader تُرجع status:true مع video:[] فارغة —
 * والمصفوفة الفارغة «صادقة» في جافاسكربت فتمرّ من الفحوصات ثم يفشل fetch
 * برسالة «Failed to parse URL from» ويصل المستخدم تفاعل ✅ دون فيديو.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  isValidHttpUrl,
  firstValidHttpUrl,
  downloadAndSend,
  DownloadError,
} from "../lib/downloaders.js";

test("T1) isValidHttpUrl يرفض القيم الفاسدة التي كانت تمرّ سابقاً", () => {
  assert.equal(isValidHttpUrl([]), false, "المصفوفة الفارغة [] ليست رابطاً");
  assert.equal(isValidHttpUrl(["https://x.com/v.mp4"]), false, "المصفوفة حتى مع رابط داخلها ليست رابطاً");
  assert.equal(isValidHttpUrl(""), false);
  assert.equal(isValidHttpUrl(null), false);
  assert.equal(isValidHttpUrl(undefined), false);
  assert.equal(isValidHttpUrl("[object Object]"), false);
  assert.equal(isValidHttpUrl("ftp://x.com/f"), false, "غير http(s) مرفوض");
  assert.equal(isValidHttpUrl("not a url"), false);
  assert.equal(isValidHttpUrl("https://v16m.tiktokcdn-us.com/a/b/video.mp4"), true);
  assert.equal(isValidHttpUrl("http://localhost:3000/x"), true);
});

test("T2) firstValidHttpUrl يستخرج الرابط من الأشكال المختلفة ويرفض الفارغ", () => {
  assert.equal(firstValidHttpUrl([]), null, "المصفوفة الفارغة من btch → null (الإصلاح الجذري)");
  assert.equal(firstValidHttpUrl(undefined), null);
  assert.equal(
    firstValidHttpUrl(["https://cdn.example.com/v.mp4"]),
    "https://cdn.example.com/v.mp4"
  );
  assert.equal(
    firstValidHttpUrl([{ url: "https://cdn.example.com/v.mp4" }]),
    "https://cdn.example.com/v.mp4"
  );
  assert.equal(
    firstValidHttpUrl({ url: "https://cdn.example.com/v.mp4" }),
    "https://cdn.example.com/v.mp4"
  );
  assert.equal(firstValidHttpUrl([{ junk: true }]), null, "كائن بلا رابط → null");
});

test("T3) downloadAndSend يرفض الروابط الفاسدة برسالة عربية واضحة قبل أي محاولة تنزيل", async () => {
  for (const bad of [[], "", null, "not-a-url", { url: 1 }]) {
    await assert.rejects(
      () => downloadAndSend({}, {}, { url: bad }),
      (err) => err instanceof DownloadError && /رابط تحميل صالح/.test(err.message),
      `يجب رفض ${JSON.stringify(bad)} برسالة DownloadError عربية`
    );
  }
});

test("T4) downloadAndSend لا يقبل رابطاً صالحاً بشكل خاطئ (يحاول التنزيل فعلاً)", async () => {
  // رابط صالح لكنه غير موجود — الخطأ يجب أن يكون من التنزيل وليس من فحص الرابط
  await assert.rejects(
    () => downloadAndSend({}, {}, { url: "https://invalid.invalid/no-file.mp4", timeoutMs: 3000, maxRetries: 1 }),
    (err) => err instanceof DownloadError && !/Failed to parse URL/.test(err.message),
    "الخطأ من الشبكة/التنزيل وليس من تحليل الرابط"
  );
});
