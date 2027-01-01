import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("طبقة التحميل لا تبقي مسار savetube ولا تحمّل btch", () => {
  const src = readFileSync(new URL("../lib/downloaders.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /savetube|btch-downloader|SAVETUBE_KEY/i);
  assert.match(src, /downloadAndSend/);
});

test("أوامر التحميل لا تستورد مكتبات يوتيوب غير الرسمية", () => {
  const files = [
    "modules/downloads/yt.js",
    "modules/downloads/unified.js",
    "lib/downloaders.js",
  ];
  for (const file of files) {
    const src = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /play-dl|yt-search|btch-downloader/i, file);
  }
});
