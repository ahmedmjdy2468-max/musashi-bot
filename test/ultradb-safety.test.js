/**
 * 🛡️ سلامة قاعدة البيانات (core/UltraDB.js) — مجلدات مؤقتة وبيانات وهمية فقط:
 * 1) حفظ واسترجاع طبيعي متوافق مع الصيغة الحالية.
 * 2) JSON مقطوع: الأصل يُعزل ولا يُمس، والاحتياطي .bak يُحمل ويُستعاد.
 * 3) تلف الأصل والاحتياطي معًا: خطأ واضح، لا قاعدة فارغة ولا كتابة فوقهما.
 * 4) حقل أساسي بنوع خاطئ يعامل كتلف، لا يُصفَّر صامتًا.
 * 5) نشاط مستمر: الحفظ يحدث عند سقف التأجيل لا بعده بلا حد.
 * 6) عملية أخرى على نفس الملف تُرفض، وبعد خروجها تفتح بأمان.
 * 10) إعادة فتح داخل نفس العملية تسليم آمن: القديمة تُغلق ولا تكتب بعدها.
 * 7) قفل قديم لعملية ميتة يُنقل جانبًا ولا يمنع الإقلاع.
 * 8) علامة تلف دائمة: إقلاع ثانٍ بعد تلف بلا احتياطي ما زال يرفض ولا
 *    ينشئ قاعدة فارغة، ولا يبدأ جديد إلا بعد إزالة العلامة يدويًا.
 * 9) علامة موجودة مع ملف رئيسي صالح مسترجع يدويًا: ما زال يرفض حتى
 *    الإزالة اليدوية الصريحة، ثم يفتح بالبيانات المسترجعة.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

import UltraDB from "../core/UltraDB.js";

function makeDbPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-ultradb-"));
  return { dir, dbPath: path.join(dir, "database.json") };
}

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function validDb(marker) {
  return JSON.stringify({
    groups: {},
    users: { "968900000001@s.whatsapp.net": { name: "تجريبي", mon: 1234 } },
    settings: { marker },
    _meta: { version: 3, createdAt: 1, updatedAt: 1 },
  }, null, 2);
}

function quarantined(dir, prefix) {
  // The corruption marker (database.json.corrupt-marker) shares the
  // quarantine prefix; it is not a quarantined database file.
  return fs.readdirSync(dir).filter(
    (name) => name.startsWith(prefix) && name !== "database.json.corrupt-marker",
  );
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("DB1) حفظ واسترجاع طبيعي متوافق مع الصيغة الحالية", () => {
  const { dbPath } = makeDbPath();
  const db = new UltraDB(dbPath, { backupIntervalMs: 0 });
  db.settings.marker = "حفظ-طبيعي";
  db.users["968900000001@s.whatsapp.net"].mon = 777;
  assert.equal(db.flushSync(), true);
  db.close();

  const onDisk = JSON.parse(fs.readFileSync(dbPath, "utf-8"));
  assert.equal(onDisk.settings.marker, "حفظ-طبيعي");
  assert.equal(onDisk.users["968900000001@s.whatsapp.net"].mon, 777);
  assert.equal(onDisk._meta.version, 3);

  const reopened = new UltraDB(dbPath, { backupIntervalMs: 0 });
  assert.equal(reopened.settings.marker, "حفظ-طبيعي");
  assert.equal(reopened.users["968900000001@s.whatsapp.net"].mon, 777);
  reopened.close();
});

test("DB2) JSON مقطوع: الأصل يُعزل والاحتياطي يُحمل ويُستعاد", () => {
  const { dir, dbPath } = makeDbPath();
  const truncated = '{"users":{"968900000001@s.whatsapp.net":{"mon":99';
  write(dbPath, truncated);
  write(`${dbPath}.bak`, validDb("من-الاحتياطي"));

  const db = new UltraDB(dbPath, { backupIntervalMs: 0 });
  assert.equal(db.settings.marker, "من-الاحتياطي");
  assert.equal(db.users["968900000001@s.whatsapp.net"].mon, 1234);
  db.close();

  // الأصل التالف محفوظ كما هو في ملف العزل، ولم يُكتب فوقه
  const corrupt = quarantined(dir, "database.json.corrupt-");
  assert.equal(corrupt.length, 1);
  assert.equal(fs.readFileSync(path.join(dir, corrupt[0]), "utf-8"), truncated);
  // الملف الرئيسي استُعيد من الاحتياطي وصار JSON صالحًا
  const restored = JSON.parse(fs.readFileSync(dbPath, "utf-8"));
  assert.equal(restored.settings.marker, "من-الاحتياطي");
  // الاسترجاع الناجح لا يترك علامة تلف مانعة
  assert.equal(fs.existsSync(`${dbPath}.corrupt-marker`), false);
});

test("DB3) تلف الأصل والاحتياطي معًا: خطأ واضح ولا قاعدة فارغة", () => {
  const { dir, dbPath } = makeDbPath();
  write(dbPath, "{ليس json");
  write(`${dbPath}.bak`, "{ولا هذا");

  assert.throws(
    () => new UltraDB(dbPath, { backupIntervalMs: 0 }),
    /both unreadable|refusing to start/,
  );

  // لا ملف رئيسي ولا احتياطي جديد كُتب فوق التالفين، والمحتوى محفوظ معزولًا
  assert.equal(fs.existsSync(dbPath), false);
  assert.equal(fs.existsSync(`${dbPath}.bak`), false);
  assert.equal(quarantined(dir, "database.json.corrupt-").length, 1);
  assert.equal(quarantined(dir, "database.json.bak.corrupt-").length, 1);
  assert.equal(fs.existsSync(`${dbPath}.corrupt-marker`), true, "علامة التلف باقية");
  assert.equal(fs.existsSync(`${dbPath}.lock`), false, "القفل تحرر بعد فشل الإقلاع");
});

test("DB4) حقل أساسي بنوع خاطئ يعامل كتلف لا تصفير صامت", () => {
  const { dir, dbPath } = makeDbPath();
  write(dbPath, JSON.stringify({ users: [], settings: { marker: "تالف" } }));
  write(`${dbPath}.bak`, validDb("سليم"));

  const db = new UltraDB(dbPath, { backupIntervalMs: 0 });
  assert.equal(db.settings.marker, "سليم");
  assert.equal(db.users["968900000001@s.whatsapp.net"].mon, 1234);
  db.close();
  assert.equal(quarantined(dir, "database.json.corrupt-").length, 1);
});

test("DB5) ملف فارغ بلا احتياطي: خطأ واضح بدل قاعدة فارغة", () => {
  const { dir, dbPath } = makeDbPath();
  write(dbPath, "   \n");
  assert.throws(
    () => new UltraDB(dbPath, { backupIntervalMs: 0 }),
    /unreadable|refusing to start/,
  );
  assert.equal(quarantined(dir, "database.json.corrupt-").length, 1);
  assert.equal(fs.existsSync(`${dbPath}.corrupt-marker`), true, "علامة التلف باقية");
});

test("DB6) نشاط مستمر: الحفظ يحدث عند سقف التأجيل", async () => {
  const { dbPath } = makeDbPath();
  const db = new UltraDB(dbPath, {
    backupIntervalMs: 0,
    saveDelayMs: 50,
    maxSaveDelayMs: 150,
  });
  try {
    let savedDuringActivity = false;
    for (let i = 1; i <= 16; i++) {
      db.settings.seq = i;
      db.touch();
      await sleep(25);
      if (i === 12) {
        // مرّ أكثر من سقف التأجيل والنشاط لم يتوقف بعد
        const onDisk = JSON.parse(fs.readFileSync(dbPath, "utf-8"));
        savedDuringActivity = Number(onDisk.settings.seq) >= 1;
      }
    }
    assert.equal(savedDuringActivity, true, "الحفظ لم ينتظر توقف النشاط");
  } finally {
    db.close();
  }
  const final = JSON.parse(fs.readFileSync(dbPath, "utf-8"));
  assert.equal(final.settings.seq, 16);
});

test("DB7) عملية أخرى على نفس الملف تُرفض وبعد خروجها تفتح", async () => {
  const { dir, dbPath } = makeDbPath();
  // عملية ابنة حقيقية تمسك القاعدة، فالرفض هنا بين عمليتين لا داخل واحدة
  const readyPath = path.join(dir, "child-ready");
  const ultraDbUrl = new URL("../core/UltraDB.js", import.meta.url).href;
  const childScript = [
    `import UltraDB from ${JSON.stringify(ultraDbUrl)};`,
    'import fs from "node:fs";',
    `const db = new UltraDB(${JSON.stringify(dbPath)}, { backupIntervalMs: 0 });`,
    'db.settings.marker = "من-الابنة";',
    "db.flushSync();",
    `fs.writeFileSync(${JSON.stringify(readyPath)}, "ready");`,
    "setTimeout(() => {}, 30_000);",
  ].join("\n");
  const child = spawn(process.execPath, ["--input-type=module", "-e", childScript], {
    stdio: "ignore",
  });
  try {
    for (let i = 0; i < 200 && !fs.existsSync(readyPath); i++) await sleep(25);
    assert.equal(fs.existsSync(readyPath), true, "العملية الابنة فتحت القاعدة");
    assert.throws(
      () => new UltraDB(dbPath, { backupIntervalMs: 0 }),
      /already in use/,
    );
  } finally {
    child.kill();
    await new Promise((resolve) => child.once("exit", resolve));
  }
  const db = new UltraDB(dbPath, { backupIntervalMs: 0 });
  assert.equal(db.settings.marker, "من-الابنة");
  db.close();
  assert.equal(fs.existsSync(`${dbPath}.lock`), false, "القفل تحرر عند الإغلاق");
});

test("DB11) إعادة فتح داخل نفس العملية: تسليم آمن والقديمة لا تكتب بعدها", async () => {
  const { dbPath } = makeDbPath();
  const first = new UltraDB(dbPath, { backupIntervalMs: 0 });
  first.settings.marker = "قبل-التسليم";
  first.users["968900000001@s.whatsapp.net"].mon = 555;
  // لا flushSync صريح: إغلاق التسليم نفسه يجب أن يحفظ المعلّق

  const second = new UltraDB(dbPath, { backupIntervalMs: 0 });
  assert.equal(second.settings.marker, "قبل-التسليم", "المعلّق حُفظ عند التسليم");
  assert.equal(second.users["968900000001@s.whatsapp.net"].mon, 555);

  // النسخة القديمة خاملة: لا touch ولا flushSync ولا كتابة متأخرة
  first.settings.marker = "كتابة-قديمة-يجب-ألا-تصل";
  first.users["968900000001@s.whatsapp.net"].mon = 999;
  first.touch();
  assert.equal(first.flushSync(), false, "flushSync على نسخة مغلقة لا يكتب");
  await sleep(1200);
  const onDisk = JSON.parse(fs.readFileSync(dbPath, "utf-8"));
  assert.equal(onDisk.settings.marker, "قبل-التسليم");
  assert.equal(onDisk.users["968900000001@s.whatsapp.net"].mon, 555);

  second.settings.marker = "بعد-التسليم";
  assert.equal(second.flushSync(), true);
  second.close();
  assert.equal(fs.existsSync(`${dbPath}.lock`), false, "القفل تحرر عند إغلاق الجديدة");
  assert.equal(
    JSON.parse(fs.readFileSync(dbPath, "utf-8")).settings.marker,
    "بعد-التسليم",
  );
});

test("DB8) قفل قديم لعملية ميتة يُنقل جانبًا ولا يمنع الإقلاع", () => {
  const { dir, dbPath } = makeDbPath();
  write(dbPath, validDb("بعد-قفل-قديم"));
  const dead = spawnSync(process.execPath, ["-e", ""]);
  write(`${dbPath}.lock`, JSON.stringify({
    pid: dead.pid,
    token: "old-token",
    startedAt: new Date(Date.now() - 60_000).toISOString(),
  }));

  const db = new UltraDB(dbPath, { backupIntervalMs: 0 });
  assert.equal(db.settings.marker, "بعد-قفل-قديم");
  db.close();

  assert.equal(quarantined(dir, "database.json.lock.stale-").length, 1);
});

test("DB9) علامة تلف دائمة: إقلاع ثانٍ يرفض ولا يبدأ فارغًا حتى إزالتها يدويًا", () => {
  const { dir, dbPath } = makeDbPath();
  write(dbPath, '{"users":{"968900000001@s.whatsapp.net":{"mon":99');

  // إقلاع أول: يعزل التالف، يترك علامة، ويرفض
  assert.throws(
    () => new UltraDB(dbPath, { backupIntervalMs: 0 }),
    /refusing to start/,
  );
  assert.equal(fs.existsSync(dbPath), false);
  assert.equal(fs.existsSync(`${dbPath}.corrupt-marker`), true);
  assert.equal(fs.existsSync(`${dbPath}.lock`), false, "القفل تحرر بعد الرفض");

  // إقلاع ثانٍ دون استرجاع يدوي: ما زال يرفض، ولا ملف رئيسي فارغ ينشأ
  assert.throws(
    () => new UltraDB(dbPath, { backupIntervalMs: 0 }),
    /Corruption marker present/,
  );
  assert.equal(fs.existsSync(dbPath), false, "لم تُنشأ قاعدة فارغة");
  assert.equal(fs.existsSync(`${dbPath}.lock`), false, "القفل تحرر بعد الرفض الثاني");
  assert.equal(quarantined(dir, "database.json.corrupt-").length, 1);

  // بعد إزالة العلامة يدويًا صراحة فقط يبدأ جديد
  fs.unlinkSync(`${dbPath}.corrupt-marker`);
  const db = new UltraDB(dbPath, { backupIntervalMs: 0 });
  db.settings.marker = "بداية-جديدة-مقصودة";
  assert.equal(db.flushSync(), true);
  db.close();
  const onDisk = JSON.parse(fs.readFileSync(dbPath, "utf-8"));
  assert.equal(onDisk.settings.marker, "بداية-جديدة-مقصودة");
});

test("DB10) علامة مع رئيسي صالح مسترجع يدويًا: رفض حتى الإزالة الصريحة", () => {
  const { dbPath } = makeDbPath();
  write(dbPath, "{تالف");
  assert.throws(
    () => new UltraDB(dbPath, { backupIntervalMs: 0 }),
    /refusing to start/,
  );
  assert.equal(fs.existsSync(`${dbPath}.corrupt-marker`), true);

  // المشغّل استرجع ملفًا صالحًا يدويًا لكنه لم يزل العلامة بعد
  write(dbPath, validDb("مسترجع-يدويًا"));
  assert.throws(
    () => new UltraDB(dbPath, { backupIntervalMs: 0 }),
    /Corruption marker present/,
  );
  // الملف المسترجع لم يُمس أثناء الرفض
  assert.equal(JSON.parse(fs.readFileSync(dbPath, "utf-8")).settings.marker, "مسترجع-يدويًا");
  assert.equal(fs.existsSync(`${dbPath}.lock`), false, "القفل تحرر بعد الرفض");

  fs.unlinkSync(`${dbPath}.corrupt-marker`);
  const db = new UltraDB(dbPath, { backupIntervalMs: 0 });
  assert.equal(db.settings.marker, "مسترجع-يدويًا");
  assert.equal(db.users["968900000001@s.whatsapp.net"].mon, 1234);
  db.close();
});
