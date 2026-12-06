// حارس مصدري للتغليف: ملف .env الخاص بالمالك ممنوع أن يُضمَّن في الحزم.
// قديماً كانت الحزمة تحمل .env بنسخة ناقصة (بلا GAMES_PORT/WEB_SECRET/
// SESSION_SECRET/DEV_PASSWORD_HASH) — فك الضغط بـ unzip -o كان يطمس ملف
// البيئة الحقيقي على السيرفر فيتعطل الموقع بـ EADDRINUSE وتنطفئ اللوحات.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("حارس التغليف: .env مستثنى من الحزم ولا يُطمس ملف البيئة الحقيقي (PA-ENV)", async () => {
  const src = readFileSync(new URL("../scripts/package-archive.js", import.meta.url), "utf8");
  assert.ok(
    src.includes('SKIP_FILES = new Set([".gitignore", ".npmrc", ".dockerignore", ".env"])'),
    "يجب أن يتضمن SKIP_FILES استثناء .env",
  );
  assert.ok(
    src.includes("state/database.json"),
    "استثناء قاعدة البيانات الحية يجب أن يبقى",
  );
  assert.ok(
    src.includes("لا يتضمن .env إطلاقاً"),
    "التوثيق يجب أن يوضح استثناء .env",
  );
});
