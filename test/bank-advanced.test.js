/**
 * 🔴 MUSASHI BOT · test/bank-advanced.test.js
 * البنك المتقدم (شهادات إيداع · تأمين · حوالة مجدولة · كشف حساب موسّع):
 * - شهادة: شراء ناجح (بنك أولاً) / مبلغ ورصيد ناقص / استرداد مبكر برسوم / استرداد بعد الأجل بالربح الكامل.
 * - تأمين: اشتراك يخصم الرسوم / تعويض تلقائي 80% عند سرقة ناجحة / منع الاشتراك المزدوج.
 * - حوالة مجدولة: جدولة / تنفيذ عند الموعد فقط (lazily) / تكرار يومي / إلغاء.
 * - كشف حساب: عمليات حقيقية + إجماليات + فلترة أيام/نوع.
 * - الويب: توكن مرفوض/مزوّر → 401، عملية ناجحة عبر /api/bank/advanced/* + إشعار واتساب.
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";
process.env.GAMES_URL = "https://bank.example.com";

import { signWebToken, clearBankWebState, ensureBankAccount } from "../lib/bankWeb.js";
import { signScopedWebToken } from "../lib/bank/webToken.js";
import { handleGamesWebRequest } from "../lib/gamesWeb.js";
import {
  certificateBuyShared,
  certificateRedeemShared,
  certificatesListShared,
  insuranceSubscribeShared,
  insuranceStatusShared,
  insuranceCoverTheftLoss,
  transferScheduleShared,
  listScheduledTransfers,
  cancelScheduledTransferShared,
  processDueScheduledTransfers,
  getStatement,
  checkBankAdvRate,
  resetBankAdvRate,
  CERT_MIN,
  CERT_MAX,
  CERT_MAX_ACTIVE,
  CERT_EARLY_FEE_RATE,
  INSURANCE_FEE,
  INSURANCE_PAYOUT_RATE,
  TRANSFER_FEE_RATE,
} from "../core/bankAdvanced.js";
import { clearAllLocks } from "../core/locks.js";

const PLAYER = "966500000031@s.whatsapp.net";
const FRIEND = "966500000032@s.whatsapp.net";
const CHAT = "120363000000000031@g.us";

function setupDb() {
  global.db = {
    users: {
      [PLAYER]: { name: "مختبِر", cookies: 20_000, xp: 1000 },
      [FRIEND]: { name: "صديق", cookies: 100, xp: 0 },
    },
    groups: {},
    settings: {},
    bank: { accounts: {}, stats: { transfers: 0, transferred: 0 }, loans: {} },
    touch: () => {},
    flushSync: () => {},
  };
  ensureBankAccount(PLAYER).balance = 30_000;
  ensureBankAccount(FRIEND).balance = 0;
}

test.afterEach(() => {
  clearBankWebState();
  resetBankAdvRate();
  clearAllLocks();
  global.db = undefined;
  global.__mstNotify = undefined;
});

/* ─────────── شهادات الإيداع ─────────── */

test("B1) شراء شهادة ناجح — البنك أولاً ثم المحفظة + استرداد مبكر برسوم 10%", async () => {
  setupDb();
  const buy = await certificateBuyShared(PLAYER, 10_000, 7);
  assert.equal(buy.ok, true, buy.error);
  assert.equal(buy.certificate.termDays, 7);
  assert.equal(buy.profit, 800, "ربح 8% لآجل 7 أيام");
  assert.equal(buy.bankUsed, 10_000, "الخصم من البنك أولاً");
  assert.equal(Number(ensureBankAccount(PLAYER).balance), 20_000);
  assert.equal(global.db.users[PLAYER].mon, 20_000);

  const list = certificatesListShared(PLAYER);
  assert.equal(list.length, 1);
  assert.equal(list[0].matured, false);

  // استرداد مبكر: أصل - 10% بلا ربح
  const early = await certificateRedeemShared(PLAYER, list[0].id);
  assert.equal(early.ok, true);
  assert.equal(early.matured, false);
  assert.equal(early.fee, Math.floor(10_000 * CERT_EARLY_FEE_RATE));
  assert.equal(early.profit, 0);
  assert.equal(Number(ensureBankAccount(PLAYER).balance), 20_000 + 9000);
  assert.equal(certificatesListShared(PLAYER).length, 0);
});

test("B2) استرداد بعد الأجل = أصل + ربح كامل، ورفض مبالغ/آجال خاطئة", async () => {
  setupDb();
  const bad1 = await certificateBuyShared(PLAYER, CERT_MIN - 1, 3);
  assert.equal(bad1.ok, false);
  const bad2 = await certificateBuyShared(PLAYER, CERT_MAX + 1, 3);
  assert.equal(bad2.ok, false);
  const bad3 = await certificateBuyShared(PLAYER, 1000, 5); // آجل غير موجود
  assert.equal(bad3.ok, false);

  const buy = await certificateBuyShared(PLAYER, 10_000, 3);
  assert.equal(buy.ok, true);
  assert.equal(buy.profit, 500, "ربح 5% لآجل 3 أيام");

  const list = certificatesListShared(PLAYER);
  const balanceBefore = Number(ensureBankAccount(PLAYER).balance);
  const matured = await certificateRedeemShared(PLAYER, list[0].id, { now: Date.now() + 4 * 24 * 3600_000 });
  assert.equal(matured.ok, true);
  assert.equal(matured.matured, true);
  assert.equal(matured.principal, 10_000);
  assert.equal(matured.profit, 500);
  assert.equal(Number(ensureBankAccount(PLAYER).balance), balanceBefore + 10_500);
});

test("B3) سقف 3 شهادات نشطة + رصيد غير كافٍ يرفض ذرياً", async () => {
  setupDb();
  // الرصيد الناقص أولاً (لاعب بلا شهادات) — لا شيء يُخصم ولا تُنشأ شهادة
  const before = Number(ensureBankAccount(PLAYER).balance) + Number(global.db.users[PLAYER].mon);
  global.db.users[PLAYER].mon = 0;
  ensureBankAccount(PLAYER).balance = 0;
  const noFunds = await certificateBuyShared(PLAYER, CERT_MIN, 3);
  assert.equal(noFunds.ok, false);
  assert.match(noFunds.error, /لا يكفي/);
  assert.equal(Number(ensureBankAccount(PLAYER).balance) + Number(global.db.users[PLAYER].mon), 0, "لم يُخصم شيء عند الفشل");
  assert.equal(certificatesListShared(PLAYER).length, 0);
  global.db.users[PLAYER].mon = before;
  ensureBankAccount(PLAYER).balance = before;

  // ثم السقف: 3 شهادات نشطة ترفض الرابعة
  for (let i = 0; i < CERT_MAX_ACTIVE; i++) {
    const r = await certificateBuyShared(PLAYER, CERT_MIN, 3);
    assert.equal(r.ok, true, r.error);
  }
  const fourth = await certificateBuyShared(PLAYER, CERT_MIN, 3);
  assert.equal(fourth.ok, false, "يجب رفض الشهادة الرابعة");
  assert.match(fourth.error, /شهادات/);
});

/* ─────────── التأمين ─────────── */

test("B4) اشتراك تأمين يخصم الرسوم + تعويض 80% عند سرقة ناجحة + منع الازدواج", async () => {
  setupDb();
  const sub = await insuranceSubscribeShared(PLAYER);
  assert.equal(sub.ok, true, sub.error);
  assert.equal(sub.fee, INSURANCE_FEE);
  const before = Number(global.db.users[PLAYER].mon) + Number(ensureBankAccount(PLAYER).balance);
  assert.equal(before, 50_000 - INSURANCE_FEE);
  assert.equal(insuranceStatusShared(PLAYER).active, true);

  const dup = await insuranceSubscribeShared(PLAYER);
  assert.equal(dup.ok, false, "لا اشتراك مزدوج");

  const xpBefore = global.db.users[PLAYER].xp;
  const cover = insuranceCoverTheftLoss(PLAYER, 1000);
  assert.equal(cover.covered, true);
  assert.equal(cover.amount, 800); // 80% من 1000
  assert.equal(global.db.users[PLAYER].xp, xpBefore + 800);
  assert.equal(insuranceStatusShared(PLAYER).claims, 1);

  // غير المؤمَّن لا يُعوَّض
  const noIns = insuranceCoverTheftLoss(FRIEND, 500);
  assert.equal(noIns.covered, false);
});

/* ─────────── الحوالة المجدولة ─────────── */

test("B5) حوالة مجدولة: تنفيذ عند الموعد فقط + تكرار يومي + إلغاء", async () => {
  setupDb();
  // رفض: نفس الشخص، مبلغ خاطئ، تكرار غير معروف
  assert.equal((await transferScheduleShared(PLAYER, PLAYER, 500, 1, "")).ok, false);
  assert.equal((await transferScheduleShared(PLAYER, FRIEND, 50, 1, "")).ok, false);
  assert.equal((await transferScheduleShared(PLAYER, FRIEND, 500, 1, "شهري")).ok, false);

  const sch = await transferScheduleShared(PLAYER, FRIEND, 1000, 1, "يومي");
  assert.equal(sch.ok, true, sch.error);
  assert.equal(sch.transfer.repeat, "daily");
  assert.equal(sch.transfer.fee, Math.ceil(1000 * TRANSFER_FEE_RATE));

  // قبل الموعد: لا تنفيذ
  let done = await processDueScheduledTransfers({ now: Date.now() + 30 * 60_000 });
  assert.equal(done.length, 0, "لا تنفيذ قبل الموعد");
  assert.equal(Number(ensureBankAccount(FRIEND).balance), 0);

  // بعد الموعد: تنفيذ + إعادة جدولة يومية
  const total = 1000 + Math.ceil(1000 * TRANSFER_FEE_RATE);
  const friendBefore = Number(ensureBankAccount(FRIEND).balance);
  done = await processDueScheduledTransfers({ now: Date.now() + 2 * 3600_000 });
  assert.equal(done.length, 1);
  assert.equal(done[0].ok, true, done[0].error);
  assert.equal(Number(ensureBankAccount(FRIEND).balance), friendBefore + 1000);
  assert.equal(Number(ensureBankAccount(PLAYER).balance), 30_000 - total);
  const list = listScheduledTransfers(PLAYER, { now: Date.now() + 2 * 3600_000 });
  assert.equal(list.length, 1, "تكرار يومي = بقيت مجدولة");
  assert.ok(list[0].execAt > Date.now() + 2 * 3600_000 + 23 * 3600_000, "الموعد التالي بعد ~24 ساعة");

  // إلغاء
  const cancel = await cancelScheduledTransferShared(PLAYER, list[0].id);
  assert.equal(cancel.ok, true);
  assert.equal(listScheduledTransfers(PLAYER).length, 0);
});

test("B6) حوالة بدون رصيد كافٍ لحظة التنفيذ تفشل بأمان ولا تُلغى (تكرار)", async () => {
  setupDb();
  ensureBankAccount(PLAYER).balance = 0;
  global.db.users[PLAYER].mon = 0;
  const sch = await transferScheduleShared(PLAYER, FRIEND, 1000, 1, "");
  assert.equal(sch.ok, true);
  const done = await processDueScheduledTransfers({ now: Date.now() + 2 * 3600_000 });
  assert.equal(done.length, 1);
  assert.equal(done[0].ok, false, "فشلت لعدم الرصيد");
  assert.equal(Number(ensureBankAccount(FRIEND).balance), 0, "لم يُخصم من المستلم شيئاً");
  // مرة واحدة فاشلة تبقى في القائمة (lastStatus موثّق) ولا تختفي بيانات
  assert.equal(listScheduledTransfers(PLAYER).length, 1);
});

/* ─────────── كشف الحساب ─────────── */

test("B7) كشف حساب موسّع: عمليات حقيقية + إجماليات + فلترة أيام ونوع", async () => {
  setupDb();
  await certificateBuyShared(PLAYER, 1000, 3);
  await insuranceSubscribeShared(PLAYER);
  insuranceCoverTheftLoss(PLAYER, 1000);

  const st = getStatement(PLAYER, { days: 7 });
  assert.equal(st.ok, true);
  assert.ok(st.totals.count >= 3, `يجب أن يشمل العمليات الثلاث (وجد ${st.totals.count})`);
  assert.ok(st.totals.expense > 0);
  assert.ok(st.totals.income > 0, "تعويض التأمين = دخل");

  const onlyCert = getStatement(PLAYER, { days: 7, type: "certificate" });
  assert.ok(onlyCert.entries.every((e) => e.type === "certificate"));
  assert.ok(onlyCert.totals.count >= 1);

  const empty = getStatement(PLAYER, { days: 7, type: "salary" });
  assert.equal(empty.totals.count, 0);
});

/* ─────────── الويب ─────────── */

function startTestServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://localhost");
    handleGamesWebRequest(req, res).catch(() => {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "خطأ داخلي" }));
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

function request(port, path, { method = "GET", body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, path, method, headers: { Connection: "close", ...(body ? { "Content-Type": "application/json" } : {}) } },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => resolve({ status: res.statusCode, body: data }));
      }
    );
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

test("B8) الويب: توكن مرفوض/مزوّر → 401 + عملية ناجحة عبر /api/bank/advanced/* + إشعار واتساب", async (t) => {
  setupDb();
  const server = await startTestServer();
  t.after(() => server.close());
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;

  // 401: بلا توكن
  const noTok = await request(server.address().port, "/api/bank/advanced/state");
  assert.equal(noTok.status, 401);
  // 401: توكن مزوّر
  const fake = await request(server.address().port, `/api/bank/advanced/state?token=fake.sig`);
  assert.equal(fake.status, 401);
  const fakePost = await request(server.address().port, "/api/bank/advanced/action", {
    method: "POST",
    body: JSON.stringify({ token: "fake.sig", action: "cert_buy", amount: 1000, term: 3 }),
  });
  assert.equal(fakePost.status, 401);

  const token = signScopedWebToken({ u: PLAYER, c: PLAYER, scope: "bank" });
  const notifications = [];
  global.__mstNotify = (jid, text) => notifications.push({ jid, text });

  // حالة البنك المتقدم
  const st = await request(server.address().port, `/api/bank/advanced/state?token=${encodeURIComponent(token)}`);
  assert.equal(st.status, 200);
  const state = JSON.parse(st.body);
  assert.equal(state.ok, true);
  assert.ok(Array.isArray(state.certificates));
  assert.ok(state.limits.certTerms.length === 3);

  // شراء شهادة من الويب
  const buy = await request(server.address().port, "/api/bank/advanced/action", {
    method: "POST",
    body: JSON.stringify({ token, action: "cert_buy", amount: 2000, term: 3 }),
  });
  assert.equal(buy.status, 200);
  const buyRes = JSON.parse(buy.body);
  assert.equal(buyRes.ok, true, buyRes.error);
  assert.equal(certificatesListShared(PLAYER).length, 1);
  assert.ok(notifications.some((n) => n.jid === PLAYER && /شهادة/.test(n.text)), "إشعار واتساب بعد الشراء");

  // اشتراك تأمين من الويب
  const ins = await request(server.address().port, "/api/bank/advanced/action", {
    method: "POST",
    body: JSON.stringify({ token, action: "insurance_buy" }),
  });
  assert.equal(JSON.parse(ins.body).ok, true);
  assert.ok(notifications.some((n) => /تأمين/.test(n.text)));

  // جدولة حوالة من الويب + إلغاؤها
  const sch = await request(server.address().port, "/api/bank/advanced/action", {
    method: "POST",
    body: JSON.stringify({ token, action: "transfer_schedule", to: FRIEND, amount: 500, hours: 2, repeat: "مرة" }),
  });
  assert.equal(JSON.parse(sch.body).ok, true);
  const cancel = await request(server.address().port, "/api/bank/advanced/action", {
    method: "POST",
    body: JSON.stringify({ token, action: "transfer_cancel", transferId: JSON.parse(sch.body).transfer.id }),
  });
  assert.equal(JSON.parse(cancel.body).ok, true);

  // عملية غير معروفة → 400
  const unknown = await request(server.address().port, "/api/bank/advanced/action", {
    method: "POST",
    body: JSON.stringify({ token, action: "hack" }),
  });
  assert.equal(unknown.status, 400);
});

test("B9) rate limit: 10 عمليات/دقيقة → 429 + توكن لاعب آخر لا يصل للاعب الأول", async (t) => {
  setupDb();
  const server = await startTestServer();
  t.after(() => server.close());

  const token = signScopedWebToken({ u: PLAYER, c: PLAYER, scope: "bank" });
  const other = signScopedWebToken({ u: FRIEND, c: FRIEND, scope: "bank" });

  // إغراق الحد
  for (let i = 0; i < 10; i++) {
    const r = await request(server.address().port, "/api/bank/advanced/action", {
      method: "POST",
      body: JSON.stringify({ token, action: "insurance_buy" }),
    });
    assert.ok([200, 400].includes(r.status), `العمليات الأولى تمر (حصل ${r.status})`);
  }
  const flood = await request(server.address().port, "/api/bank/advanced/action", {
    method: "POST",
    body: JSON.stringify({ token, action: "cert_buy", amount: 1000, term: 3 }),
  });
  assert.equal(flood.status, 429, "العملية 11 تُرفض بـ429");

  // توكن لاعب آخر يعمل على حسابه (لا تسريب بين الحسابات)
  resetBankAdvRate();
  const otherState = await request(server.address().port, `/api/bank/advanced/state?token=${encodeURIComponent(other)}`);
  assert.equal(otherState.status, 200);
  const state = JSON.parse(otherState.body);
  assert.equal(state.user.name, "صديق");
});
