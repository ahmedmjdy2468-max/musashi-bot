/**
 * 🔴 MUSASHI BOT · test/bank-savings-loans-safety.test.js
 * سلامة اقتصاد الادخار والقروض والشهادات:
 * - فائدة الوديعة تُسوَّى على الرصيد القديم قبل كل إيداع/سحب (لا فائدة
 *   أيام ماضية على مبلغ أُودع اليوم، ولا فائدة عن فترة الرصيد الصفري).
 * - رسوم تأخير القرض المستحقة = المحسوبة − المدفوعة سابقاً (لا تُدفع مراراً).
 * - لا شراء شهادة أثناء قرض قائم (منع مراجحة مضمونة)، وسقف شراء يومي
 *   لا يُتجاوز بتكرار الشراء/الاسترداد في اليوم نفسه.
 * تشغيل منفرد: node --test test/bank-savings-loans-safety.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import {
  ensureAccount,
  savingsDeposit,
  savingsWithdraw,
  accrueSavingsInterest,
  activeLoan,
  takeLoan,
  repayLoan,
} from "../lib/bank/bankCore.js";
import { depositSavings, withdrawSavings, clearBankWebState } from "../lib/bankWeb.js";
import {
  certificateBuyShared,
  certificateRedeemShared,
  certificatesListShared,
  resetBankAdvRate,
  CERT_MAX,
  CERT_MAX_ACTIVE,
  CERT_DAILY_BUY_CAP,
} from "../core/bankAdvanced.js";
import { clearAllLocks } from "../core/locks.js";

const PLAYER = "966500000041@s.whatsapp.net";
const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 1, 12, 0, 0);

function setupDb({ mon = 0, balance = 0, level = 0 } = {}) {
  global.db = {
    users: { [PLAYER]: { name: "مختبر", mon, level, xp: 0 } },
    groups: {},
    settings: {},
    bank: { accounts: {}, stats: { transfers: 0, transferred: 0 }, loans: {} },
    touch: () => {},
    flushSync: () => {},
  };
  const acc = ensureAccount(global.db, PLAYER, { now: T0 - 30 * DAY });
  acc.balance = balance;
  return acc;
}

test.afterEach(() => {
  clearBankWebState();
  resetBankAdvRate();
  clearAllLocks();
  global.db = undefined;
});

test("SL1) وديعة صغيرة قديمة ثم إيداع كبير اليوم — الفائدة للصغير عن المدة الماضية فقط", () => {
  const acc = setupDb({ balance: 100_000 });
  const r1 = savingsDeposit(global.db, PLAYER, 1000, { now: T0 });
  assert.equal(r1.ok, true, r1.error);

  // بعد 10 أيام: إيداع كبير — التسوية على 1000 فقط (3/يوم × 10 = 30)
  const r2 = savingsDeposit(global.db, PLAYER, 29_000, { now: T0 + 10 * DAY });
  assert.equal(r2.ok, true, r2.error);
  assert.equal(r2.interestSettled, 30, "فائدة رجعية على مبلغ اليوم!");
  assert.equal(acc.savings, 1000 + 30 + 29_000);

  // اليوم التالي: فائدة يوم واحد على الرصيد الكامل (شرائح: 30 + 30 = 60)
  const r3 = accrueSavingsInterest(global.db, PLAYER, { now: T0 + 11 * DAY });
  assert.equal(r3.interest, 60);
  assert.equal(acc.savings, 30_030 + 60);
});

test("SL2) سحب كامل ثم إيداع جديد — لا فائدة عن فترة الصفر (نواة + ويب كلاسيكي)", async () => {
  const acc = setupDb({ balance: 100_000 });
  savingsDeposit(global.db, PLAYER, 10_000, { now: T0 });
  const out = savingsWithdraw(global.db, PLAYER, "الكل", { now: T0 + 2 * DAY });
  assert.equal(out.ok, true, out.error);
  assert.equal(out.amount, 10_060, "السحب الكامل يشمل فائدة اليومين (30×2)");
  assert.equal(acc.savings, 0);

  // 10 أيام بصفر، ثم إيداع جديد — يوم واحد بعده = 30 فقط
  savingsDeposit(global.db, PLAYER, 10_000, { now: T0 + 12 * DAY });
  const r = accrueSavingsInterest(global.db, PLAYER, { now: T0 + 13 * DAY });
  assert.equal(r.interest, 30, "فائدة عن فترة الصفر!");
  assert.equal(acc.savings, 10_030);

  // المسار الكلاسيكي (depositSavings/withdrawSavings) نفس القاعدة
  setupDb({ mon: 50_000 });
  await depositSavings(PLAYER, "10000", { now: T0 });
  const w1 = await withdrawSavings(PLAYER, { now: T0 + 2 * DAY });
  assert.equal(w1.withdrawn, 10_060);
  await depositSavings(PLAYER, "10000", { now: T0 + 12 * DAY });
  const w2 = await withdrawSavings(PLAYER, { now: T0 + 13 * DAY });
  assert.equal(w2.withdrawn, 10_030, "المسار الكلاسيكي دفع فائدة عن فترة الصفر!");
});

test("SL2b) إيداع كلاسيكي كبير اليوم لا يربح عن أيام وديعة صغيرة سابقة", async () => {
  setupDb({ mon: 100_000 });
  await depositSavings(PLAYER, "1000", { now: T0 });
  const r = await depositSavings(PLAYER, "29000", { now: T0 + 10 * DAY });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.savings, 1000 + 30 + 29_000, "فائدة رجعية في المسار الكلاسيكي!");
});

test("SL3) قرض متأخر بسدادين — المجموع أصل وفائدة ورسم تأخير واحد فقط", () => {
  setupDb({ mon: 20_000 });
  global.db.bank.loans[PLAYER] = [{
    id: "Ltest1", principal: 10_000, total: 10_700, paid: 0, lateFeesPaid: 0,
    rate: 0.07, termDays: 14, takenAt: T0 - 14 * DAY, dueAt: T0, status: "active",
  }];
  // تأخير 10 أيام: رسم = min(10% من الأصل=1000, 0.5%×10700×10=535) = 535
  const view = activeLoan(global.db, PLAYER, { now: T0 + 10 * DAY });
  assert.equal(view.lateFeeGross, 535);
  assert.equal(view.lateFee, 535);
  assert.equal(view.remaining, 10_700 + 535);

  const p1 = repayLoan(global.db, PLAYER, 535, { now: T0 + 10 * DAY });
  assert.equal(p1.ok, true, p1.error);
  assert.equal(p1.lateFeePaid, 535);
  assert.equal(p1.remaining, 10_700, "الرسم المدفوع ظهر من جديد في المتبقي!");

  const view2 = activeLoan(global.db, PLAYER, { now: T0 + 10 * DAY });
  assert.equal(view2.lateFee, 0, "رسم التأخير ما زال مستحقاً بعد دفعه!");
  assert.equal(view2.lateFeesPaid, 535);

  const p2 = repayLoan(global.db, PLAYER, "الكل", { now: T0 + 10 * DAY });
  assert.equal(p2.ok, true, p2.error);
  assert.equal(p2.cleared, true);
  // المجموع المدفوع = 10,000 أصل + 700 فائدة + 535 رسم تأخير واحد فقط
  assert.equal(20_000 - global.db.users[PLAYER].mon, 11_235);
  assert.equal(activeLoan(global.db, PLAYER, { now: T0 + 10 * DAY }), null);
});

test("SL4) اقتراض ثم محاولة شراء شهادة — تُرفض، ولا ربح مضمون من المراجحة", async () => {
  setupDb({ mon: 10_000, level: 20 });
  const loan = takeLoan(global.db, PLAYER, 10_000, 7, { now: T0 });
  assert.equal(loan.ok, true, loan.error);
  assert.equal(loan.total, 10_400, "قرض 7 أيام بفائدة 4%");
  assert.equal(global.db.users[PLAYER].mon, 20_000);

  // شهادة 7 أيام بعائد 8% بمال القرض كانت ستربح 800 مقابل تكلفة 400
  const buy = await certificateBuyShared(PLAYER, 10_000, 7, { now: T0 });
  assert.equal(buy.ok, false, "شراء شهادة أثناء قرض قائم لم يُرفض!");
  assert.match(buy.error, /قرض/);
  assert.equal(certificatesListShared(PLAYER, { now: T0 }).length, 0);
  assert.equal(global.db.users[PLAYER].mon, 20_000, "خُصم شيء رغم الرفض!");

  const repay = repayLoan(global.db, PLAYER, "الكل", { now: T0 });
  assert.equal(repay.ok, true, repay.error);
  assert.equal(repay.cleared, true);
  assert.equal(global.db.users[PLAYER].mon, 9_600, "النتيجة خسارة تكلفة القرض فقط — لا ربح مراجحة");
});

test("SL5) حدود الشهادات والسقف اليومي لا تُتجاوز بتكرار الشراء", async () => {
  setupDb({ mon: 200_000 });
  for (let i = 0; i < CERT_MAX_ACTIVE; i++) {
    const r = await certificateBuyShared(PLAYER, CERT_MAX, 3, { now: T0 });
    assert.equal(r.ok, true, r.error);
  }
  assert.equal(CERT_DAILY_BUY_CAP, CERT_MAX * CERT_MAX_ACTIVE);

  const fourth = await certificateBuyShared(PLAYER, 500, 3, { now: T0 });
  assert.equal(fourth.ok, false, "الشهادة الرابعة النشطة لم تُرفض");

  // استرداد مبكر يحرّر خانة نشطة، لكن السقف اليومي يمنع إعادة الشراء اليوم
  const list = certificatesListShared(PLAYER, { now: T0 });
  const early = await certificateRedeemShared(PLAYER, list[0].id, { now: T0 });
  assert.equal(early.ok, true, early.error);
  const rebuy = await certificateBuyShared(PLAYER, 500, 3, { now: T0 });
  assert.equal(rebuy.ok, false, "السقف اليومي تُجاوز بإعادة الشراء بعد الاسترداد!");
  assert.match(rebuy.error, /اليومي/);

  // في اليوم التالي الشراء مسموح مجدداً ضمن الحدود
  const nextDay = await certificateBuyShared(PLAYER, 500, 3, { now: T0 + DAY });
  assert.equal(nextDay.ok, true, nextDay.error);
});
