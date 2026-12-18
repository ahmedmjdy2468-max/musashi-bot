import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  CURRENCY, formatMon, monWord, getBalance, setBalance, addBalance,
  migrateUser, migrateDb, migrateDatabaseFile, resolveCommandAlias, COMMAND_ALIASES,
} from "../lib/economy/currency.js";
import { transformText } from "../scripts/rename-cookies-to-mon.mjs";

test("هوية العملة: مون 文 🪙 بمفتاح mon", () => {
  assert.equal(CURRENCY.name, "مون");
  assert.equal(CURRENCY.symbol, "文");
  assert.equal(CURRENCY.key, "mon");
  assert.equal(CURRENCY.legacyKey, "cookies");
  assert.equal(CURRENCY.rate, 1);
});

test("تنسيق عربي: مفرد/مثنى/جمع وتجميع آلاف", () => {
  assert.equal(monWord(1), "مون");
  assert.equal(monWord(2), "مونان");
  assert.equal(monWord(5), "مونات");
  assert.equal(monWord(10), "مونات");
  assert.equal(monWord(11), "مون");
  assert.equal(monWord(1500), "مون");
  assert.match(formatMon(1), /^1 مون 🪙$/);
  assert.match(formatMon(2), /^2 مونان 🪙$/);
  assert.match(formatMon(5), /^5 مونات 🪙$/);
  assert.match(formatMon(1500), /1.500 مون 🪙/); // فاصل آلاف عربي
  assert.equal(formatMon(3000, { icon: false, word: false }).replace(/\D/g, ""), "3000");
  assert.match(formatMon(-50), /^-50 مون 🪙$/);
  assert.match(formatMon(0), /^0 مون 🪙$/);
});

test("قراءة رصيد: جديد/قديم/مختلط/فارغ", () => {
  assert.equal(getBalance({ mon: 700 }), 700);
  assert.equal(getBalance({ cookies: 700 }), 700);
  // جمع دائمًا ولو تساوت القيمتان: المفتاحان كُتبا مستقلًا (بنك/متجر في mon،
  // غاتشا/مبارزات في القديم) فالتساوي ليس نسخة مكررة — حذفه يبتلع نصف الرصيد.
  assert.equal(getBalance({ mon: 700, cookies: 700 }), 1400);
  assert.equal(getBalance({ mon: 100, cookies: -50 }), 100); // مكوّن سالب تالف لا يبتلع السليم
  assert.equal(getBalance({ mon: 700, cookies: 300 }), 1000); // مختلفان يُجمعان
  assert.equal(getBalance({}), 0);
  assert.equal(getBalance(null), 0);
  assert.equal(getBalance({ cookies: "abc" }), 0);
});

test("كتابة رصيد تنقل للمفتاح الجديد وتحذف القديم", () => {
  const u = { cookies: 500 };
  assert.equal(addBalance(u, 250), 750);
  assert.deepEqual(u, { mon: 750 });
  setBalance(u, 0);
  assert.deepEqual(u, { mon: 0 });
});

test("هجرة مستخدم قديم فقط", () => {
  const u = { cookies: 1234, samurai: { dailyBonusCookies: 90 } };
  const r = migrateUser(u);
  assert.equal(r.wallet.action, "moved");
  assert.deepEqual(u, { mon: 1234, samurai: { dailyBonusMon: 90 } });
});

test("هجرة مستخدم جديد فقط: لا تغيير", () => {
  const u = { mon: 42, samurai: { dailyBonusMon: 3 } };
  assert.equal(migrateUser(u), null);
  assert.deepEqual(u, { mon: 42, samurai: { dailyBonusMon: 3 } });
});

test("هجرة مختلط متساوٍ: جمع دائمًا بلا فقد (لا حذف تكرار)", () => {
  const u = { mon: 800, cookies: 800 };
  const r = migrateUser(u);
  assert.equal(r.wallet.action, "merged-sum");
  assert.deepEqual(u, { mon: 1600 });
});

test("هجرة مختلط مختلف: جمع بلا فقد + توثيق تعارض", () => {
  const db = { users: { "1@s.whatsapp.net": { mon: 800, cookies: 200 } } };
  const report = migrateDb(db, { now: 1000 });
  assert.equal(db.users["1@s.whatsapp.net"].mon, 1000);
  assert.equal("cookies" in db.users["1@s.whatsapp.net"], false);
  assert.equal(report.conflicts.length, 1);
  assert.equal(report.conflicts[0].jid, "1@s.whatsapp.net");
  assert.equal(report.walletTotalBefore, report.walletTotalAfter);
});

test("هجرة قاعدة كاملة مختلطة + تكرار idempotent + بنك/عشيرة لا يُمسان", () => {
  const db = {
    users: {
      "a@s.whatsapp.net": { cookies: 1000, gacha: { characters: [{ uid: "ch_1", id: "luffy" }], starDust: 55, pullTickets: 2 }, weapons: [{ uid: "wpn_1", id: "steel_katana", level: 3, refinement: 2 }], materials: { essence: 4, spiritStone: 2, dragonCore: 0 } },
      "b@s.whatsapp.net": { mon: 500 },
      "c@s.whatsapp.net": { cookies: 0 },
      "d@s.whatsapp.net": { name: "بلا رصيد" },
    },
    bank: { accounts: { "a@s.whatsapp.net": { balance: 2000, savings: 300 } }, loans: {} },
    clans: { clan_x: { id: "clan_x", name: "الفجر", treasury: 4500, points: 120 } },
    _meta: { version: 3 },
  };
  const snapshotBankClan = JSON.stringify({ bank: db.bank, clans: db.clans });
  const gachaBefore = JSON.stringify(db.users["a@s.whatsapp.net"].gacha);

  const r1 = migrateDb(db, { now: 2000 });
  assert.equal(r1.usersScanned, 4);
  assert.equal(r1.walletTotalBefore, 1500);
  assert.equal(r1.walletTotalAfter, 1500);
  assert.equal(r1.bankTotal, 2300);
  assert.equal(r1.clanTreasuryTotal, 4500);
  assert.equal(db.users["a@s.whatsapp.net"].mon, 1000);
  assert.equal(db._meta.currency.id, "mon");
  assert.equal(JSON.stringify({ bank: db.bank, clans: db.clans }), snapshotBankClan);
  assert.equal(JSON.stringify(db.users["a@s.whatsapp.net"].gacha), gachaBefore);

  const afterFirst = JSON.stringify(db);
  const r2 = migrateDb(db, { now: 3000 });
  assert.equal(r2.changed, false);
  assert.equal(r2.usersMigrated, 0);
  assert.equal(JSON.stringify(db), afterFirst); // تكرار = صفر تغيير
});

test("قيم تالفة وكسرية تُوثَّق ولا تكسر الهجرة", () => {
  const db = { users: {
    "x@s.whatsapp.net": { cookies: "abc" },
    "y@s.whatsapp.net": { cookies: 99.9 },
    "z@s.whatsapp.net": { cookies: -50 },
  } };
  const r = migrateDb(db);
  assert.equal(db.users["x@s.whatsapp.net"].mon, 0);
  assert.equal(db.users["y@s.whatsapp.net"].mon, 99);
  assert.equal(db.users["z@s.whatsapp.net"].mon, 0); // السالب التالف يُقصّ عند الصفر — لا رصيد سالب قابل للصرف/الاستغلال
  assert.equal(r.invalid.length, 1);
  assert.ok(Math.abs(r.fractionalDropped - 0.9) < 1e-9);
});

test("هجرة ملف: نسخة احتياطية + dry-run لا يكتب + تكرار آمن", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mon-test-"));
  const file = path.join(dir, "database.json");
  fs.writeFileSync(file, JSON.stringify({ users: { "a@s.whatsapp.net": { cookies: 777 } } }));

  const dry = migrateDatabaseFile(file, { dryRun: true, now: 111 });
  assert.equal(dry.changed, true);
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).users["a@s.whatsapp.net"].cookies, 777);

  const done = migrateDatabaseFile(file, { now: 222 });
  assert.ok(done.backupPath && fs.existsSync(done.backupPath));
  assert.equal(JSON.parse(fs.readFileSync(done.backupPath, "utf8")).users["a@s.whatsapp.net"].cookies, 777);
  const after = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(after.users["a@s.whatsapp.net"].mon, 777);
  assert.equal("cookies" in after.users["a@s.whatsapp.net"], false);

  const again = migrateDatabaseFile(file, { now: 333 });
  assert.equal(again.changed, false);
  assert.equal(again.backupPath, null);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("مرادفات الأوامر: القديم يعمل والجديد رسمي", () => {
  assert.equal(resolveCommandAlias("تحويل_كوكيز"), "تحويل_مون");
  assert.equal(resolveCommandAlias("تحويل_مون"), "تحويل_مون");
  assert.equal(resolveCommandAlias("كوكيز"), "رصيدي");
  assert.equal(resolveCommandAlias("مون"), "رصيدي");
  assert.equal(resolveCommandAlias("بنك"), "بنك"); // غير معروف يمر كما هو
  assert.equal(COMMAND_ALIASES["تحويل_كوكيز"], "تحويل_مون");
});

test("سكربت الاستبدال: نصوص ومفاتيح ومعرّفات، دون مساس بـ parseCookies", () => {
  const src = [
    'user.cookies = balance - cost; // 🍪 رصيدك *${cost}* كوكيز والكوكيز وكوكيزك',
    'grantReward(jid, { xp: 10, cookies: 100 });',
    'const r = { remainingCookies: 5, cookiesAdded: 3, dailyBonusCookies: 1 };',
    'earnCookies(jid, 5); handler.command = ["تحويل_كوكيز"];',
    'const c = parseCookies(req.headers.cookie);',
    'data.cookies + sam.cookies',
  ].join("\n");
  const { text, count } = transformText(src);
  assert.ok(count >= 10);
  assert.match(text, /user\.mon = balance - cost/);
  assert.match(text, /🪙 رصيدك/);
  assert.match(text, /مون والالمون|مون والمون/);
  assert.match(text, /مونك/);
  assert.match(text, /\{ xp: 10, mon: 100 \}/);
  assert.match(text, /remainingMon: 5/);
  assert.match(text, /monAdded: 3/);
  assert.match(text, /dailyBonusMon: 1/);
  assert.match(text, /earnMon\(jid, 5\)/);
  assert.match(text, /"تحويل_مون"/);
  assert.match(text, /parseCookies\(req\.headers\.cookie\)/); // HTTP لا يُلمس
  assert.doesNotMatch(text, /كوكيز|🍪|\.cookies\b/);
});
