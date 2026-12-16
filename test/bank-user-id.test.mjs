import test from "node:test";
import assert from "node:assert/strict";
import {
  BANK_ID_RE, normalizeBankId, ensureAccount, accountView, migrateBankIds,
  resolveBankTarget, transfer, transferByTarget, walletOf,
} from "../lib/bank/bankCore.js";
import { bankCardText, bankHelpText } from "../lib/bank/messages.js";

const A = "96890000001@s.whatsapp.net", B = "96890000002@s.whatsapp.net", C = "96890000003@s.whatsapp.net";
const T0 = Date.UTC(2026, 0, 1);
const freshDb = () => ({
  users: { [A]: { mon: 50_000, level: 5, name: "أ" }, [B]: { mon: 100, level: 1, name: "ب" } },
  bank: { accounts: {}, loans: {}, stats: { transfers: 0, transferred: 0 } },
});

test("Bank ID: صيغة وثبات وفرادة ولا يكشف الرقم", () => {
  const db = freshDb();
  const a = ensureAccount(db, A, { now: T0 }), b = ensureAccount(db, B, { now: T0 });
  assert.match(a.bankId, BANK_ID_RE); assert.match(b.bankId, BANK_ID_RE);
  assert.notEqual(a.bankId, b.bankId);
  assert.equal(a.number, a.bankId);
  assert.ok(!a.bankId.includes("9689"));
  db.users[A].name = "اسم جديد";
  assert.equal(ensureAccount(db, A, { now: T0 + 999 }).bankId, a.bankId); // ثابت
  assert.equal(normalizeBankId(a.bankId.toLowerCase().replaceAll("-", "")), a.bankId);
  assert.equal(normalizeBankId("MUS-0000-0000"), null);
});

test("هجرة مستخدم قديم برقم قصير: ID جديد بلا فقد رصيد، وتصادم يُحل", () => {
  const db = freshDb();
  db.bank.accounts[A] = { number: "MUS-AB12", balance: 777, savings: 55, createdAt: T0 };
  db.bank.accounts[B] = { number: "MUS-AB12", balance: 10, createdAt: T0 };
  db.users[C] = { mon: 42, level: 1 };
  migrateBankIds(db, { now: T0 });
  assert.match(db.bank.accounts[A].bankId, BANK_ID_RE);
  assert.notEqual(db.bank.accounts[A].bankId, db.bank.accounts[B].bankId);
  assert.equal(db.bank.accounts[A].balance, 777);
  assert.equal(db.bank.accounts[A].savings, 55);
  assert.match(db.bank.accounts[C].bankId, BANK_ID_RE); // كل مستخدم
  assert.equal(walletOf(db.users[C]), 42);
});

test("تحويل بـBank ID وبالرقم وبالمنشن (jid) — رسوم ووصول", () => {
  const db = freshDb();
  const bId = ensureAccount(db, B, { now: T0 }).bankId;
  const r1 = transferByTarget(db, A, bId.toLowerCase(), 1000, { now: T0, idemKey: "t1" });
  assert.equal(r1.ok, true); assert.equal(r1.toBankId, bId);
  assert.equal(walletOf(db.users[B]), 1100);
  assert.ok(!r1.message.includes("96890000002")); // لا رقم كامل
  const dup = transferByTarget(db, A, bId, 1000, { now: T0, idemKey: "t1" });
  assert.equal(dup.duplicate, true); assert.equal(walletOf(db.users[B]), 1100);
  const r2 = transferByTarget(db, A, "+968 9000 0002", 500, { now: T0 + 60_000, idemKey: "t2" });
  assert.equal(r2.ok, true); assert.equal(walletOf(db.users[B]), 1600);
  const r3 = transfer(db, A, B, 100, { now: T0 + 120_000, idemKey: "t3" }); // مسار المنشن
  assert.equal(r3.ok, true); assert.equal(walletOf(db.users[B]), 1700);
});

test("ID خاطئ/غير موجود/تحويل للنفس: رسالة عربية بلا خصم", () => {
  const db = freshDb();
  const before = walletOf(db.users[A]);
  const bad = transferByTarget(db, A, "MUS-XXXX", 100, { now: T0 });
  assert.equal(bad.ok, false); assert.equal(bad.code, "bank_id_format");
  const missing = transferByTarget(db, A, "MUS-ZZZZ-ZZZZ", 100, { now: T0 });
  assert.equal(missing.ok, false); assert.equal(missing.code, "bank_id_not_found");
  const myId = ensureAccount(db, A, { now: T0 }).bankId;
  const self = transferByTarget(db, A, myId, 100, { now: T0 });
  assert.equal(self.ok, false); assert.equal(self.code, "self");
  assert.equal(walletOf(db.users[A]), before);
  assert.equal(resolveBankTarget(db, "hello").ok, false);
});

test("العرض: .حسابي والمساعدة والسجل بلا رقم هاتف", () => {
  const db = freshDb();
  const view = accountView(db, A, { now: T0 });
  transferByTarget(db, A, ensureAccount(db, B, { now: T0 }).bankId, 100, { now: T0, idemKey: "x1" });
  const card = bankCardText(accountView(db, A, { now: T0 }), { name: "أ" });
  assert.ok(card.includes(view.bankId));
  assert.ok(!card.includes("96890000001"));
  const help = bankHelpText();
  assert.ok(help.includes("@عضو") && help.includes("MUS-7K4P-9QX2") && help.includes("9689XXXXXX"));
  const logJson = JSON.stringify(accountView(db, A, { now: T0 }).log);
  assert.ok(!logJson.includes("96890000002") && !logJson.includes("@s.whatsapp.net"));
});
