/**
 * 🛡️ انحدار أمان البنك/المتجر — بيانات تجريبية فقط:
 * 1) تحويل كلاسيكي بنفس مفتاح idempotency لا ينفّذ إلا مرة.
 * 2) حد تحويل يومي موحّد: الأساسي + الكلاسيكي + المجدول في عدّاد واحد.
 * 3) معرّف شهادة/حوالة وهمي يُرفض ولا يصيب العنصر الأول.
 * 4) سعر المتجر المعروض = المخصوم (مصدر واحد).
 * 5) مبالغ بأنواع شاذة ([100]/سالب/كسري) تُرفض.
 * 6) قروض وأرصدة الآخرين لا تظهر في البنك الكلاسيكي.
 * 7) mon/cookies: المجموع دائماً بلا فقد ولو تساويا.
 */
import test from "node:test";
import assert from "node:assert/strict";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import {
  signWebToken, handleBankWebRequest, runClassicBankAction,
  ensureBankAccount, dailyPrice, classicTransfer, depositSavings, clearBankWebState,
} from "../lib/bankWeb.js";
import { handleBankTopWebRequest, buildUnifiedBankView } from "../lib/bank/bankTopWeb.js";
import {
  transfer, walletOf, ensureAccount, strictAmount, transferDailyState,
} from "../lib/bank/bankCore.js";
import { SHOP_ITEMS, getItemPrice } from "../core/shop.js";
import { clearAllLocks } from "../core/locks.js";
import advancedHandler from "../modules/bank/advanced.js";
import { runDueScheduledTransfers } from "../modules/auto/00-bank-transfers.js";

const A = "968900000021@s.whatsapp.net";
const B = "968900000022@s.whatsapp.net";
const CHAT = "120363000000000021@g.us";

function setup({ level = 0, wallet = 500_000 } = {}) {
  global.db = {
    users: {
      [A]: { name: "أحمد", mon: wallet, xp: 5000, level, inventory: {} },
      [B]: { name: "صديق", mon: 0, xp: 500, level: 0, inventory: {} },
    },
    groups: {}, settings: {},
    bank: { accounts: {}, loans: {}, certificates: {}, scheduled: {}, stats: { transfers: 0, transferred: 0 } },
    touch: () => {},
  };
  ensureBankAccount(A);
  ensureBankAccount(B);
  return global.db;
}
test.afterEach(() => { clearBankWebState(); clearAllLocks(); global.db = undefined; });

function fakeRes() {
  return { status: 0, headers: {}, body: "",
    writeHead(status, headers) { this.status = status; this.headers = headers || {}; },
    end(body) { this.body = body ? String(body) : ""; } };
}
function fakeReq(method, bodyObj) {
  const chunks = bodyObj ? [Buffer.from(JSON.stringify(bodyObj))] : [];
  return { method, headers: {},
    on(ev, fn) { if (ev === "data") chunks.forEach(fn); if (ev === "end") fn(); },
    destroy() {} };
}
async function callTopOp(body) {
  const token = signWebToken({ u: A, c: CHAT });
  const url = new URL(`http://localhost/api/bank/op?t=${encodeURIComponent(token)}`);
  const res = fakeRes();
  await handleBankTopWebRequest(fakeReq("POST", body), res, url, ["api", "bank", "op"]);
  return { status: res.status, json: res.body ? JSON.parse(res.body) : null };
}
async function classicState() {
  const token = signWebToken({ u: A, c: CHAT });
  const url = new URL(`http://localhost/api/bank/state?token=${encodeURIComponent(token)}`);
  const res = fakeRes();
  await handleBankWebRequest(fakeReq("GET"), res, url);
  return JSON.parse(res.body);
}
function chatMsg(text) {
  const replies = [];
  return { m: { sender: A, chat: CHAT, id: `msg-${Math.random()}`, mentionedJid: [],
      reply: async (t) => { replies.push(String(t)); } }, replies };
}

test("S1) تحويل كلاسيكي بنفس المفتاح 3 مرات = تنفيذ واحد", async () => {
  setup();
  const bid = global.db.bank.accounts[B].bankId;
  const results = [];
  for (let i = 0; i < 3; i++)
    results.push(await runClassicBankAction(A, "transfer", { to: bid, amount: 100, idemKey: "k1" }));
  assert.equal(results[0].ok, true, JSON.stringify(results[0]));
  assert.equal(results[1].duplicate, true);
  assert.equal(results[2].duplicate, true);
  assert.equal(global.db.users[A].mon, 500_000 - 100, "خصم واحد فقط");
  assert.equal(global.db.users[B].mon, 95, "وصول واحد فقط (ضريبة 5%)");
  // ومفتاح مختلف ينفّذ من جديد (الميزة لم تُعطَّل)
  const again = await runClassicBankAction(A, "transfer", { to: bid, amount: 100, idemKey: "k2" });
  assert.equal(again.ok, true);
  assert.equal(global.db.users[B].mon, 190);
});

test("S2) حد يومي موحّد: الأساسي والكلاسيكي في عدّاد واحد", async () => {
  setup({ level: 0 }); // الحد 5,000
  const core = transfer(global.db, A, B, 4000, { idemKey: "c1" });
  assert.equal(core.ok, true, core.error);
  const bid = global.db.bank.accounts[B].bankId;
  const over = await runClassicBankAction(A, "transfer", { to: bid, amount: 2000, idemKey: "x1" });
  assert.equal(over.ok, false, "كلاسيكي فوق المتبقي الموحّد يُرفض");
  assert.match(over.error, /الموحّد/);
  const fits = await runClassicBankAction(A, "transfer", { to: bid, amount: 1000, idemKey: "x2" });
  assert.equal(fits.ok, true, fits.error);
  assert.equal(transferDailyState(global.db, A).used, 5000);
  const coreOver = transfer(global.db, A, B, 100, { idemKey: "c2" });
  assert.equal(coreOver.ok, false, "الأساسي بعد امتلاء العدّاد بالكلاسيكي يُرفض");
});

test("S2b) عدّاد كلاسيكي قديم اليوم يُطوى في الموحّد ولا يمنح حداً إضافياً", () => {
  setup({ level: 0 });
  const d = new Date();
  const today = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  global.db.users[A].samurai = { transferDay: today, transferredToday: 4500 };
  assert.equal(transfer(global.db, A, B, 1000, { idemKey: "old1" }).ok, false);
  assert.equal(transfer(global.db, A, B, 500, { idemKey: "old2" }).ok, true);
  assert.equal(transferDailyState(global.db, A).used, 5000, "لا طيّ مزدوج");
});

test("S2c) حوالات مجدولة 5×20,000 لا تتجاوز الحد الموحّد عند التنفيذ", async () => {
  setup({ level: 15 }); // الحد 20,000
  global.db.bank.accounts[A].balance = 200_000;
  const now = Date.now();
  global.db.bank.scheduled[A] = Array.from({ length: 5 }, (_, i) => ({
    id: `Ttest${i}`, to: B, amount: 20_000, fee: 400, repeat: "once",
    createdAt: now - 1000, execAt: now - 1000, lastStatus: "pending",
  }));
  const { deferred } = await runDueScheduledTransfers({ now });
  assert.equal(global.db.bank.accounts[B].balance, 20_000, "واحدة فقط نُفّذت ضمن الحد");
  assert.equal(deferred.length, 4, "الأربع الباقية مؤجلة لا منفّذة فوق الحد");
  assert.equal(global.db.bank.scheduled[A].length, 4);
  assert.ok(global.db.bank.scheduled[A].every((t) => t.execAt > now), "مؤجلة ليوم لاحق");
  assert.equal(transferDailyState(global.db, A, { now }).used, 20_000);
  // وأي تحويل آخر اليوم يُرفض
  assert.equal(transfer(global.db, A, B, 100, { now, idemKey: "after-sched" }).ok, false);
});

test("S2d) جدولة حوالة فوق حد المستوى تُرفض من الأساس", async () => {
  setup({ level: 0 }); // الحد 5,000
  const bid = global.db.bank.accounts[B].bankId;
  const res = await callTopOp({ action: "remittance_schedule", to: bid, amount: 20_000, hours: 24, idemKey: "sch1" });
  assert.equal(res.json.ok, false);
  assert.match(res.json.error, /الموحّد/);
  assert.equal((global.db.bank.scheduled[A] || []).length, 0);
});

test("S3) معرّف شهادة/حوالة وهمي يُرفض ولا يصيب الأول (ويب + محادثة)", async () => {
  setup();
  const now = Date.now();
  global.db.bank.accounts[A].balance = 10_000;
  global.db.bank.certificates[A] = [
    { id: "Creal1", amount: 1000, termDays: 7, rate: 0.08, boughtAt: now, maturesAt: now + 7 * 86_400_000 },
    { id: "Creal2", amount: 2000, termDays: 7, rate: 0.08, boughtAt: now, maturesAt: now + 7 * 86_400_000 },
  ];
  global.db.bank.scheduled[A] = [
    { id: "Treal1", to: B, amount: 500, fee: 10, repeat: "once", createdAt: now, execAt: now + 86_400_000 },
    { id: "Treal2", to: B, amount: 700, fee: 14, repeat: "once", createdAt: now, execAt: now + 86_400_000 },
  ];
  const fakeCert = await callTopOp({ action: "cert_redeem", certId: "Cfake999", idemKey: "fc1" });
  assert.equal(fakeCert.json.ok, false);
  assert.equal(global.db.bank.certificates[A].length, 2, "لا شهادة استُردت بالمعرّف الوهمي");
  assert.equal(global.db.bank.accounts[A].balance, 10_000);

  const fakeRemit = await callTopOp({ action: "remittance_cancel", transferId: "Tfake999", idemKey: "fr1" });
  assert.equal(fakeRemit.json.ok, false);
  assert.equal(global.db.bank.scheduled[A].length, 2, "لا حوالة أُلغيت بالمعرّف الوهمي");

  // محادثة: رقم خارج النطاق
  const c1 = chatMsg("استرداد 99");
  await advancedHandler(c1.m, { conn: {}, command: "شهاداتي", text: "استرداد 99" });
  assert.match(c1.replies[0], /غير موجودة/);
  assert.equal(global.db.bank.certificates[A].length, 2);
  const c2 = chatMsg("الغاء وهمي");
  await advancedHandler(c2.m, { conn: {}, command: "حوالاتي", text: "الغاء وهمي" });
  assert.match(c2.replies[0], /غير موجودة/);
  assert.equal(global.db.bank.scheduled[A].length, 2);

  // الصحيح يعمل: ترتيبي 2 يلغي الثانية فقط، ومعرّف حقيقي يسترد شهادته
  const cancel2 = await callTopOp({ action: "remittance_cancel", transferId: "2", idemKey: "fr2" });
  assert.equal(cancel2.json.ok, true, JSON.stringify(cancel2.json));
  assert.deepEqual(global.db.bank.scheduled[A].map((t) => t.id), ["Treal1"]);
  const redeem = await callTopOp({ action: "cert_redeem", certId: "Creal2", idemKey: "fc2" });
  assert.equal(redeem.json.ok, true, JSON.stringify(redeem.json));
  assert.deepEqual(global.db.bank.certificates[A].map((c) => c.id), ["Creal1"]);
});

test("S4) سعر المتجر المعروض = المخصوم لكل العناصر وعند الشراء فعلياً", async () => {
  setup({ wallet: 50_000 });
  const now = Date.now();
  for (const item of SHOP_ITEMS)
    assert.equal(dailyPrice(item, now), getItemPrice(item, now), item.id);
  const view = buildUnifiedBankView(global.db, A, { now });
  const shown = view.shop.find((i) => i.id === "theft_shield").price;
  const before = global.db.users[A].mon;
  const buy = await runClassicBankAction(A, "buy", { itemId: "theft_shield", idemKey: "buy1" });
  assert.equal(buy.ok, true, JSON.stringify(buy));
  assert.equal(before - global.db.users[A].mon, shown, "المخصوم = المعروض");
});

test("S5) مبالغ شاذة الأنواع تُرفض في كل المسارات بلا أي خصم", async () => {
  setup();
  const bid = global.db.bank.accounts[B].bankId;
  for (const bad of [[100], -100, "-100", 100.5, true, { amount: 100 }, "1e3", ""]) {
    assert.equal(strictAmount(bad), null, JSON.stringify(bad));
    assert.equal(transfer(global.db, A, B, bad, { idemKey: `bad-${String(bad)}` }).ok, false);
    assert.equal((await classicTransfer(A, B, bad, {})).ok, false);
  }
  assert.equal(global.db.users[A].mon, 500_000);
  assert.equal(global.db.users[B].mon, 0);

  const dep = await callTopOp({ action: "deposit", amount: [100], idemKey: "bd1" });
  assert.equal(dep.json.ok, false);
  const depNeg = await callTopOp({ action: "deposit", amount: -100, idemKey: "bd2" });
  assert.equal(depNeg.json.ok, false);
  const cert = await callTopOp({ action: "cert_buy", amount: [1000], term: 7, idemKey: "bc1" });
  assert.equal(cert.json.ok, false);
  const remit = await callTopOp({ action: "remittance_schedule", to: bid, amount: [-100], hours: 24, idemKey: "br1" });
  assert.equal(remit.json.ok, false);
  assert.equal((await depositSavings(A, [100])).ok, false);
  assert.equal((await depositSavings(A, -100)).ok, false);
  assert.equal(global.db.users[A].mon, 500_000, "لا خصم من أي مبلغ شاذ");
  assert.equal(global.db.bank.accounts[A].balance, 0);
  // الصحيح ما زال يعمل، وبالأرقام العربية أيضاً
  assert.equal(strictAmount("١٠٠"), 100);
  assert.equal(transfer(global.db, A, B, "١٠٠", { idemKey: "ok-ar" }).ok, true);
});

test("S6) البنك الكلاسيكي: قروض وأرصدة الآخرين لصاحبها فقط", async () => {
  setup();
  global.db.users[B] = { name: "اسم-سري-للآخر", mon: 98_765, xp: 10, level: 1, inventory: {} };
  ensureBankAccount(B).balance = 54_321;
  global.db.bank.loans[B] = [{ id: "Lother", principal: 7777, total: 7777, paid: 0, status: "active" }];
  global.db.bank.loans[A] = [{ id: "Lmine", principal: 1111, total: 1111, paid: 0, status: "active" }];
  global.db.bank.accounts[A].loanId = "Lmine";
  const state = await classicState();
  const raw = JSON.stringify(state);
  assert.ok(!raw.includes("اسم-سري-للآخر"), "اسم الآخر لا يظهر");
  assert.ok(!raw.includes("98765") && !raw.includes("54321"), "أرصدة الآخر لا تظهر");
  assert.ok(!raw.includes("7777"), "قرض الآخر لا يظهر");
  assert.equal(state.loans.rows.length, 1);
  assert.equal(state.loans.rows[0].amount, 1111, "قرضي أنا يظهر لي");
  assert.ok(state.rich.every((r) => r.name === "أحمد"), "صف الأغنياء الكلاسيكي لصاحب التوكن فقط");
});

test("S7) mon/cookies: المجموع دائماً ولو تساويا", () => {
  assert.equal(walletOf({ mon: 500, cookies: 500 }), 1000, "تساوٍ = رصيدان مستقلان يُجمعان");
  assert.equal(walletOf({ cookies: 700 }), 700);
  const db = { users: { [A]: { mon: 3000, cookies: 2000 } }, bank: { accounts: {}, loans: {} } };
  ensureAccount(db, A);
  assert.equal(db.users[A].mon, 5000, "جمع بلا فقد");
  assert.equal("cookies" in db.users[A], false, "مصدر واحد بعد اللمسة البنكية");
  ensureAccount(db, A);
  assert.equal(db.users[A].mon, 5000, "لمسة ثانية لا تضاعف");
});
