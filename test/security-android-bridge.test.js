import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const java = fs.readFileSync(path.join(ROOT,
  "android-app/app/src/main/java/com/musashi/manga/MainActivity.java"), "utf8");

test("Android bridge: أصل دقيق + تأكيد مستخدم قبل كتابة Downloads", () => {
  assert.match(java, /private boolean isAppOrigin\(String url\)/);
  assert.match(java, /appHost\.equalsIgnoreCase\(u\.getHost\(\)\)/);
  assert.match(java, /if \(!isAppOrigin\(webView\.getUrl\(\)\)\)/);
  assert.match(java, /new AlertDialog\.Builder/);
  assert.match(java, /setPositiveButton\("حفظ"/);
  // الكتابة لا تحدث إلا من زر التأكيد
  const bridge = java.slice(java.indexOf("class DownloadBridge"),
    java.indexOf("private void writeDownloadFile"));
  assert.doesNotMatch(bridge, /MediaStore\.Downloads|FileOutputStream/);
});

test("Android bridge: امتدادات مسموحة فقط وكوكيز لا تتسرب", () => {
  assert.match(java, /mimeForAllowedExt/);
  assert.doesNotMatch(java, /endsWith\("\.apk"\)|endsWith\("\.html"\)|endsWith\("\.js"\)/);
  assert.match(java, /setAcceptThirdPartyCookies\(webView, false\)/);
  assert.match(java, /if \(isAppOrigin\(url\)\) \{\s*\n\s*String cookies/);
  assert.match(java, /"https"\.equalsIgnoreCase\(downloadUri\.getScheme\(\)\)/);
});
