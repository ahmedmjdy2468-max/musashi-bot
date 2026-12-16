import test from "node:test";
import assert from "node:assert/strict";
import { ensureAccount, accountView, deposit, withdraw, transfer, savingsDeposit,
  accrueSavingsInterest, vaultLock, vaultWithdraw, takeLoan, repayLoan, activeLoan, walletOf } from "../lib/bank/bankCore.js";
import { BANK } from "../lib/economy/balance.js";

const A = "111@s.whatsapp.net", B = "222@s.whatsapp.net";
const T0 = Date.UTC(2026, 0, 1);
function freshDb() {
  return { users: { [A]: { mon: 50_000, level: 5, name: "أ" }, [B]: { mon: 100, level: 1, name: "ب" } },
    bank: { accounts: {}, loans: {}, stats: { transfers: 0, transferred: 0 } } };
}

test("إيداع/سحب وحدود يومية", () => {
  const db = freshDb();
  assert.equal(deposit(db, A, 5000, { now: T0 }).ok, true);
  assert.equal(walletOf(db.users[A]), 45_000);
  assert.equal(deposit(db, A, 20_000, { now: T0 }).ok, false); // تجاوز حد 20k اليومي
  assert.equal(deposit(db, A, -5, { now: T0 }).ok, false);
  assert.equal(deposit(db, A, 10.5, { now: T0 }).ok, false);
  assert.equal(withdraw(db, A, 2000, { now: T0 }).ok, true);
  assert.equal(withdraw(db, A, 9000, { now: T0 }).ok, false); // حد سحب 10k
  assert.equal(accountView(db, A, { now: T0 }).balance, 3000);
});

test("رصيد قديم cookies يُدمج بلا فقد", () => {
  const db = { users: { [A]: { cookies: 700 } }, bank: { accounts: {}, loans: {} } };
  assert.equal(walletOf(db.users[A]), 700);
  deposit(db, A, 200, { now: T0 });
  assert.equal(db.users[A].mon, 500);
  assert.equal("cookies" in db.users[A], false);
});

test("تحويل: رسوم وحد يومي ومنع ذاتي وتكرار", () => {
  const db = freshDb();
  const r = transfer(db, A, B, 1000, { now: T0 });
  assert.equal(r.ok, true); assert.equal(r.fee, 30);
  assert.equal(walletOf(db.users[B]), 1100);
  assert.equal(transfer(db, A, A, 100, { now: T0 }).ok, false);
  assert.equal(transfer(db, A, B, 1000, { now: T0 + 1000 }).code, "duplicate");
  assert.equal(transfer(db, A, B, 999_999, { now: T0 + 60_000 }).ok, false);
});

test("idempotency: نفس المفتاح لا يخصم مرتين", () => {
  const db = freshDb();
  const r1 = deposit(db, A, 1000, { now: T0, idemKey: "msg-1" });
  const r2 = deposit(db, A, 1000, { now: T0, idemKey: "msg-1" });
  assert.equal(r1.ok, true); assert.equal(r2.duplicate, true);
  assert.equal(accountView(db, A, { now: T0 }).balance, 1000);
});

test("velocity: أكثر من 8 عمليات/دقيقة تُحجب", () => {
  const db = freshDb();
  let last;
  for (let i = 0; i < 10; i++) last = deposit(db, A, 10, { now: T0 + i * 100 });
  assert.equal(last.ok, false); assert.equal(last.code, "velocity");
});

test("وديعة: فائدة شرائح بسقف، لا 3% قديمة", () => {
  const db = freshDb();
  deposit(db, A, 20_000, { now: T0 });
  savingsDeposit(db, A, 20_000, { now: T0 });
  const acc = ensureAccount(db, A, { now: T0 });
  acc.savings = 100_000; acc.savingsSince = T0; // أقصى حالة
  const r = accrueSavingsInterest(db, A, { now: T0 + 10 * 864e5 });
  assert.equal(r.days, 10);
  assert.ok(r.interest <= BANK.savingsDailyInterestCap * 10);
  assert.ok(r.interest < 1000, `فائدة 10 أيام على 100k = ${r.interest} (القديمة كانت 30,000)`);
});

test("خزنة: قفل ونضج بمكافأة وكسر مبكر برسوم", () => {
  const db = freshDb();
  deposit(db, A, 10_000, { now: T0 });
  const lock = vaultLock(db, A, 4000, 10, { now: T0 });
  assert.equal(lock.ok, true); assert.equal(lock.bonus, 60);
  assert.equal(vaultWithdraw(db, A, { now: T0 + 864e5 }).code, "vault_locked");
  const mature = vaultWithdraw(db, A, { now: T0 + 10 * 864e5 });
  assert.equal(mature.ok, true); assert.equal(mature.bonus, 60); assert.equal(mature.fee, 0);
  vaultLock(db, A, 2000, 30, { now: T0 + 11 * 864e5 });
  const broken = vaultWithdraw(db, A, { now: T0 + 12 * 864e5, breakEarly: true });
  assert.equal(broken.fee, 100); // 5%
});

test("قرض: حد ائتماني، فائدة حسب أجل، سداد مبكر، تهدئة، ائتمان يرتفع", () => {
  const db = freshDb();
  ensureAccount(db, A, { now: T0 - 30 * 864e5 }); // حساب قديم
  const cap = accountView(db, A, { now: T0 }).limits.loanCap;
  assert.equal(takeLoan(db, A, cap + 1, 14, { now: T0 }).ok, false);
  const loan = takeLoan(db, A, 2000, 14, { now: T0 });
  assert.equal(loan.ok, true); assert.equal(loan.total, 2140); // 7%
  assert.equal(takeLoan(db, A, 500, 7, { now: T0 }).ok, false); // قرض قائم
  const repaid = repayLoan(db, A, "الكل", { now: T0 + 864e5 });
  assert.equal(repaid.cleared, true); assert.equal(repaid.creditScore, 10);
  assert.equal(takeLoan(db, A, 500, 7, { now: T0 + 2 * 864e5 }).ok, false); // تهدئة 3 أيام
  assert.equal(takeLoan(db, A, 500, 7, { now: T0 + 5 * 864e5 }).ok, true);
});

test("قرض حساب جديد محدود + رسوم تأخير بسقف", () => {
  const db = freshDb();
  const loan = takeLoan(db, B, 500, 7, { now: T0 }); // حساب جديد: سقف 500
  assert.equal(loan.ok, true);
  assert.equal(takeLoan(db, B, 100, 7, { now: T0 }).ok, false);
  const late = activeLoan(db, B, { now: T0 + 60 * 864e5 });
  assert.ok(late.lateFee <= Math.floor(500 * BANK.loanLateFeeCapRate));
  assert.ok(late.remaining <= loan.total + 50);
});

test("سجل معاملات يُكتب ويُقصّ", () => {
  const db = freshDb();
  deposit(db, A, 1000, { now: T0 });
  transfer(db, A, B, 500, { now: T0 + 1000 });
  const view = accountView(db, A, { now: T0 });
  assert.ok(view.log.length >= 2);
  assert.equal(view.log[0].type, "transfer_out");
  const viewB = accountView(db, B, { now: T0 });
  assert.equal(viewB.log[0].type, "transfer_in");
});

test("ثروة صافية تخصم الدين (لا تضخيم بالاقتراض)", () => {
  const db = freshDb();
  ensureAccount(db, A, { now: T0 - 30 * 864e5 });
  const before = accountView(db, A, { now: T0 }).netWorth;
  takeLoan(db, A, 3000, 30, { now: T0 });
  const after = accountView(db, A, { now: T0 }).netWorth;
  assert.equal(after, before - 360); // نقص بمقدار الفائدة فقط
});
