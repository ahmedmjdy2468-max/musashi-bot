/**
 * 🔴 MUSASHI BOT · test/bank-savings.test.js
 * الوديعة بأرباح + سجل عمليات البنك:
 * - إيداع من المحفظة (والبنك عند الحاجة) + سقف 100k.
 * - السحب يعيد كامل الوديعة + الفائدة للمحفظة.
 * - الفائدة 3% تُحتسب مرة واحدة بعد 24 ساعة — تُرفض قبلها.
 * - سجل العمليات (آخر 30) + الملخص الأسبوعي.
 */
import test from "node:test";
import assert from "node:assert/strict";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import {
  ensureBankAccount,
  depositSavings,
  withdrawSavings,
  savingsInfo,
  pushBankLog,
  getBankLog,
  weeklySummary,
  clearBankWebState,
  SAVINGS_CAP,
  SAVINGS_INTEREST_RATE,
} from "../lib/bankWeb.js";

const PLAYER = "966500000021@s.whatsapp.net";

function setupDb() {
  global.db = {
    users: { [PLAYER]: { name: "مختبر", cookies: 50000 } },
    groups: {},
    settings: {},
    bank: { accounts: {}, stats: { transfers: 0, transferred: 0 }, loans: {} },
    touch: () => {},
    flushSync: () => {},
  };
}

test.afterEach(() => {
  clearBankWebState();
  global.db = undefined;
});

test("S1) إيداع وديعة من المحفظة + السقف 100k", async () => {
  setupDb();
  const r1 = await depositSavings(PLAYER, "10000");
  assert.equal(r1.ok, true, r1.error);
  assert.equal(r1.deposited, 10000);
  assert.equal(r1.savings, 10000);
  assert.equal(global.db.users[PLAYER].cookies, 40000, "لم تُخصم من المحفظة");

  // سقف: إيداع يرفع فوق 100k → يُقلَّص (نرفع المحفظة كي لا يفشل على «الرصيد لا يكفي»)
  global.db.users[PLAYER].cookies = 200000;
  const r2 = await depositSavings(PLAYER, "95000");
  assert.equal(r2.ok, true);
  assert.equal(r2.deposited, 90000, "لم يُقلَّص عند السقف");
  assert.equal(r2.savings, SAVINGS_CAP);
  assert.equal(r2.cappedByLimit, true);
  assert.equal(savingsInfo(PLAYER).savings, SAVINGS_CAP);
  assert.equal(savingsInfo(PLAYER).cap, SAVINGS_CAP);
});

test("S2) الفائدة 3% تُرفض قبل 24 ساعة وتُحتسب بعد", async () => {
  setupDb();
  await depositSavings(PLAYER, "10000", { now: Date.now() });

  // قبل 24 ساعة: لا فائدة
  await withdrawSavings(PLAYER, { now: Date.now() + 3600_000 });
  const info = savingsInfo(PLAYER);
  // السحب يجمع الوديعة+الفائدة للمحفظة — نتأكد أن الفائدة صفر (10k فقط عادت)
  assert.equal(global.db.users[PLAYER].cookies, 50000, "فائدة احتُسبت قبل 24 ساعة!");

  // وديعة جديدة، ننتظر 25 ساعة → أول عملية تحتسب 3%
  await depositSavings(PLAYER, "10000", { now: Date.now() });
  const t = Date.now() + 25 * 3600_000;
  await withdrawSavings(PLAYER, { now: t });
  // 10000 + 300 = 10300 عادت → المحفظة = (50000 - 10000) + 10300 = 50300
  assert.equal(global.db.users[PLAYER].cookies, 50300, "الفائدة 3% لم تُحتسب بعد 24 ساعة");
});

test("S3) سحب وديعة فارغة يُرفض", async () => {
  setupDb();
  const r = await withdrawSavings(PLAYER);
  assert.equal(r.ok, false);
  assert.match(r.error || "", /وديعة/u);
});

test("S4) سجل العمليات (آخر 30) + الملخص الأسبوعي", () => {
  setupDb();
  for (let i = 1; i <= 35; i++) {
    pushBankLog(PLAYER, { type: i % 2 ? "deposit" : "withdraw", amount: i % 2 ? 100 : -50, note: "اختبار" });
  }
  const log = getBankLog(PLAYER);
  assert.equal(log.length, 30, "السجل تجاوز حد 30");
  assert.equal(log[0].amount, 100, "الترتيب الأحدث أولاً مكسور");

  const w = weeklySummary(PLAYER);
  // آخر 30 عملية: 15 دخل × 100 + 15 مصروف × 50
  assert.equal(w.income, 1500);
  assert.equal(w.expense, 750);
});

test("S5) مدفوعات شاملة: دخل ومصروف بالسالب تُصنَّف صح", () => {
  setupDb();
  pushBankLog(PLAYER, { type: "salary", amount: 200, note: "راتب" });
  pushBankLog(PLAYER, { type: "loan_pay", amount: -100, note: "سداد" });
  const w = weeklySummary(PLAYER);
  assert.equal(w.income, 200);
  assert.equal(w.expense, 100);
});
