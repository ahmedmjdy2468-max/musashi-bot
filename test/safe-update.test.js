/**
 * 🔄 MUSASHI BOT · test/safe-update.test.js
 * سكربت التحديث الآمن (scripts/safe-update.js):
 * - استبدال الكود القديم بالكامل من مجلد المصدر (بعد فك ضغط الحزمة).
 * - حماية مطلقة: state/ و session/ و sub/ و .env و data/ و anime-site/data و node_modules/ و backups/ لا تُمس أبداً.
 * - نسخة احتياطية تلقائية قبل أي تعديل في backups/pre-update-<وقت>/.
 * - رفض مصدر غير صالح + تقارير عربية واضحة.
 * بلا أي أوامر shell — كل شيء fs خالص على مجلدات مؤقتة معزولة.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { runSafeUpdate, PROTECTED, SESSION_DIRS, NESTED_PROTECTED } from "../scripts/safe-update.js";

function makeRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "musashi-update-"));
}

function write(p, content) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
}

function makeSource(root, { withProtected = true } = {}) {
  const src = path.join(root, "musashi-bot");
  write(path.join(src, "package.json"), '{"name":"musashi-bot","version":"new"}');
  write(path.join(src, "core", "UltraDB.js"), "// نسخة الكود الجديدة");
  write(path.join(src, "lib", "bankWeb.js"), "// بنك جديد");
  write(path.join(src, "BUILD_INFO"), "abc1234");
  write(path.join(src, "anime-site", "server.js"), "// خادم أنمي جديد");
  write(path.join(src, "anime-site", "data", "store.json"), '{"users":[]}');
  write(path.join(src, "manga-site", "backend", "data", "app.db"), "قاعدة-فارغة");
  write(path.join(src, "sub", "creds.json"), '{"noiseKey":"يجب ألا يُنسخ"}');
  if (withProtected) {
    write(path.join(src, "state", "database.json"), '{"bad":"يجب ألا يُنسخ"}');
    write(path.join(src, ".env"), "GROQ_API_KEY=سر-خطير");
    write(path.join(src, ".git", "HEAD"), "ref: refs/heads/x");
  }
  return src;
}

function makeLiveBot(root) {
  write(path.join(root, "package.json"), '{"name":"musashi-bot","version":"old"}');
  write(path.join(root, "core", "UltraDB.js"), "// نسخة الكود القديمة");
  write(path.join(root, "core", "oldModule.js"), "// ملف قديم يجب حذفه مع التحديث");
  write(path.join(root, "state", "database.json"), '{"users":{"966500000001@s.whatsapp.net":{"cookies":500}}}');
  write(path.join(root, "session", "creds.json"), '{"noiseKey":"جلسة-حقيقية"}');
  write(path.join(root, "sub", "creds.json"), '{"noiseKey":"جلسة-فرعية"}');
  write(path.join(root, ".env"), "GROQ_API_KEY=gsk_السر_الحقيقي_لا_يُمس");
  write(path.join(root, "data", "cache.bin"), "بيانات تشغيل");
  write(path.join(root, "anime-site", "data", "store.json"), '{"users":["حساب-حي"]}');
  write(path.join(root, "anime-site", "server.js"), "// خادم أنمي قديم");
  write(path.join(root, "manga-site", "backend", "data", "app.db"), "قاعدة-مانجا-حية");
}

test("SU1) الحمايات المطلقة معرفة صحيحة", () => {
  for (const p of ["state", "session", "sub", "data", "node_modules", "backups", ".env", ".git", "tmp"]) {
    assert.ok(PROTECTED.has(p), `محمية مفقودة: ${p}`);
  }
  for (const p of ["anime-site/data", "manga-site/backend/data", "manga-site/backend/uploads"]) {
    assert.ok(NESTED_PROTECTED.includes(p), `حماية متداخلة مفقودة: ${p}`);
  }
  for (const s of ["session", "sub", "auth_info_baileys"]) {
    assert.ok(SESSION_DIRS.has(s), `مجلد جلسات مفقود: ${s}`);
  }
});

test("SU2) التحديث يستبدل الكود ويزيل الملفات القديمة ويحفظ البيانات — الأهم", () => {
  const root = makeRoot();
  makeSource(root);
  makeLiveBot(root);
  const logs = [];
  const report = runSafeUpdate({ root, log: (m) => logs.push(m) });

  assert.equal(report.ok, true, report.error || "فشل التحديث");
  assert.ok(report.updated.includes("core"), "core لم يُحدَّث");
  assert.ok(report.updated.includes("lib"), "lib لم يُحدَّث");
  assert.ok(report.updated.includes("package.json"));

  assert.equal(
    fs.readFileSync(path.join(root, "core", "UltraDB.js"), "utf8"),
    "// نسخة الكود الجديدة",
    "الكود لم يُستبدل"
  );
  assert.ok(!fs.existsSync(path.join(root, "core", "oldModule.js")), "ملف قديم بقي بعد التحديث");
  assert.equal(fs.readFileSync(path.join(root, "package.json"), "utf8"), '{"name":"musashi-bot","version":"new"}');

  assert.equal(
    fs.readFileSync(path.join(root, "state", "database.json"), "utf8"),
    '{"users":{"966500000001@s.whatsapp.net":{"cookies":500}}}',
    "قاعدة البيانات تضررت!"
  );
  assert.equal(fs.readFileSync(path.join(root, "session", "creds.json"), "utf8"), '{"noiseKey":"جلسة-حقيقية"}', "جلسة واتساب تضررت!");
  assert.equal(fs.readFileSync(path.join(root, "sub", "creds.json"), "utf8"), '{"noiseKey":"جلسة-فرعية"}', "جلسات البوتات الفرعية تضررت!");
  assert.equal(fs.readFileSync(path.join(root, ".env"), "utf8"), "GROQ_API_KEY=gsk_السر_الحقيقي_لا_يُمس", ".env تضرر!");
  assert.equal(fs.readFileSync(path.join(root, "data", "cache.bin"), "utf8"), "بيانات تشغيل", "data/ تضرر!");
  assert.equal(fs.readFileSync(path.join(root, "anime-site", "server.js"), "utf8"), "// خادم أنمي جديد", "كود الأنمي لم يُحدَّث");
  assert.equal(fs.readFileSync(path.join(root, "anime-site", "data", "store.json"), "utf8"), '{"users":["حساب-حي"]}', "حسابات الأنمي تضررت!");
  assert.equal(fs.readFileSync(path.join(root, "manga-site", "backend", "data", "app.db"), "utf8"), "قاعدة-مانجا-حية", "قاعدة المانجا تضررت!");

  assert.ok(report.backupPath && report.backupPath.startsWith("backups" + path.sep + "pre-update-"), "لا نسخة احتياطية");
  const backupDb = fs.readFileSync(path.join(root, report.backupPath, "database.json"), "utf8");
  assert.ok(backupDb.includes("966500000001"), "النسخة الاحتياطية لا تحتوي قاعدة البيانات");
  const backupSession = fs.readFileSync(path.join(root, report.backupPath, "session", "creds.json"), "utf8");
  assert.ok(backupSession.includes("جلسة-حقيقية"), "النسخة الاحتياطية لا تحتوي الجلسة");
  const logsText = logs.join("\n");
  assert.ok(logsText.includes("محميّات") || logsText.includes("محمي"), "لا تقرير بالحمايات");
});

test("SU3) محتويات المصدر المحمية لا تُنسخ فوق الحية (لا تسريب سر أو قاعدة وهمية)", () => {
  const root = makeRoot();
  makeSource(root);
  makeLiveBot(root);
  const report = runSafeUpdate({ root });
  assert.equal(report.ok, true);
  assert.deepEqual(report.protected.sort(), [".env", ".git", "state", "sub"]);
  assert.ok(!fs.readFileSync(path.join(root, "state", "database.json"), "utf8").includes("يجب ألا يُنسخ"));
  assert.ok(!fs.readFileSync(path.join(root, ".env"), "utf8").includes("سر-خطير"));
});

test("SU4) مصدر غير صالح مرفوض برسالة عربية ولا شيء يُعدّل", () => {
  const root = makeRoot();
  makeLiveBot(root);
  const before = fs.readFileSync(path.join(root, "core", "UltraDB.js"), "utf8");
  const bad = runSafeUpdate({ source: "مجلد-غير-موجود", root });
  assert.equal(bad.ok, false);
  assert.ok(bad.error.includes("ليس حزمة"), "رسالة غير واضحة");
  assert.equal(fs.readFileSync(path.join(root, "core", "UltraDB.js"), "utf8"), before, "تعديل حدث رغم الفشل");
  const emptyDir = path.join(root, "فارغ");
  fs.mkdirSync(emptyDir);
  const bad2 = runSafeUpdate({ source: "فارغ", root });
  assert.equal(bad2.ok, false);
  assert.equal(fs.readFileSync(path.join(root, "core", "UltraDB.js"), "utf8"), before);
});

test("SU5) سكربت التحديث مذكور في الحزمة وقابل للاستدعاء من سطر الأوامر", () => {
  const repoRoot = path.resolve(import.meta.dirname, "..");
  const content = fs.readFileSync(path.join(repoRoot, "scripts", "safe-update.js"), "utf8");
  assert.ok(content.includes("npm install --omit=dev"), "لا تلميحة التثبيت");
  assert.ok(content.includes("state"), "لا ذكر لمجلد الحماية");
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
  assert.equal(pkg.type, "module", "السكربت ESM");
});
