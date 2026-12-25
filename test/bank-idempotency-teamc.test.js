import test from "node:test";
import assert from "node:assert/strict";
import {
  checkIdempotent, recordIdempotent, runIdempotent, duplicateMessage,
  idempotencyFingerprint, IDEMPOTENCY_TTL_MS,
} from "../lib/bank/idempotency.js";

const A = "111@s.whatsapp.net";
const B = "222@s.whatsapp.net";
const freshDb = () => ({ users: {}, bank: { accounts: {}, stats: { transfers: 0, transferred: 0 } } });

test("تكرار نفس التحويل: تنفيذ واحد ورد عربي صحيح بالمبلغ والهدف", () => {
  const db = freshDb();
  let executions = 0;
  const opts = { actor: A, key: "msg-1", op: "تحويل_مون", amount: 500, target: "MUS-7K4P-9QX2" };
  const fn = () => { executions++; return { ok: true, amount: 500, fee: 5, toBankId: "MUS-7K4P-9QX2", message: "💸 حوّلت *500 مون*" }; };
  const first = runIdempotent(db, opts, fn);
  const second = runIdempotent(db, opts, fn);
  assert.equal(executions, 1);
  assert.equal(first.ok, true);
  assert.equal(second.duplicate, true);
  assert.match(second.message, /500 مون/);
  assert.equal(second.toBankId, "MUS-7K4P-9QX2");
});

test("نفس المفتاح بمبلغ أو هدف مختلف: تعارض صريح بلا تنفيذ", () => {
  const db = freshDb();
  let executions = 0;
  const base = { actor: A, key: "web-9", op: "transfer", amount: 500, target: "MUS-AAAA-BBBB" };
  runIdempotent(db, base, () => { executions++; return { ok: true, amount: 500, message: "تم" }; });
  for (const changed of [{ ...base, amount: 900 }, { ...base, target: "MUS-CCCC-DDDD" }, { ...base, op: "deposit" }]) {
    const res = runIdempotent(db, changed, () => { executions++; return { ok: true, amount: 900, message: "خطأ" }; });
    assert.equal(res.ok, false);
    assert.equal(res.code, "idempotency_conflict");
    assert.match(res.error, /لم يُخصم شيء/);
  }
  assert.equal(executions, 1);
});

test("المفتاح معزول لكل فاعل، ولا يُحفظ خاماً ولا معرّف الفاعل نصياً", () => {
  const db = freshDb();
  const opts = { actor: A, key: "same-key", op: "deposit", amount: 100, target: "" };
  runIdempotent(db, opts, () => ({ ok: true, amount: 100, message: "تم" }));
  assert.equal(checkIdempotent(db, { ...opts, actor: B }), null);
  const stored = JSON.stringify(db.bank.idempotency);
  assert.ok(!stored.includes("same-key"));
  assert.ok(!stored.includes(A));
});

test("دائم عبر إعادة التشغيل: سجل محفوظ في db يُقرأ من جديد", () => {
  const db = freshDb();
  const opts = { actor: A, key: "k2", op: "withdraw", amount: 250, target: "" };
  recordIdempotent(db, { ...opts, result: { ok: true, amount: 250, message: "👛 سحبت *250 مون*" } });
  const revived = JSON.parse(JSON.stringify(db)); // محاكاة حفظ/تحميل UltraDB
  const prior = checkIdempotent(revived, opts);
  assert.equal(prior.duplicate, true);
  assert.match(prior.result.message, /250 مون/);
});

test("الفشل لا يُحبس، والمنتهي بعد 7 أيام يُقلَّم", () => {
  const db = freshDb();
  const opts = { actor: A, key: "k3", op: "deposit", amount: 100, target: "", now: 1_000 };
  assert.equal(recordIdempotent(db, { ...opts, result: { ok: false, error: "رصيد" } }), false);
  assert.equal(checkIdempotent(db, opts), null);
  recordIdempotent(db, { ...opts, result: { ok: true, amount: 100, message: "تم" } });
  assert.equal(checkIdempotent(db, { ...opts, now: 1_000 + IDEMPOTENCY_TTL_MS + 1 }), null);
});

test("نتيجة داخلية مكررة بلا رسالة تُستكمل برد صحيح، والبصمة حساسة للمبلغ", () => {
  const db = freshDb();
  const res = runIdempotent(db, { actor: A, key: "k4", op: "تحويل_مون", amount: 700, target: B },
    () => ({ ok: true, duplicate: true, amount: 700 }));
  assert.match(res.message, /700 مون/);
  assert.match(duplicateMessage({ amount: 700, toBankId: "MUS-AAAA-BBBB" }), /MUS-AAAA-BBBB/);
  assert.notEqual(
    idempotencyFingerprint({ actor: A, op: "transfer", amount: 1, target: B }),
    idempotencyFingerprint({ actor: A, op: "transfer", amount: 2, target: B }),
  );
});

import {
  reserveIdempotent, completeIdempotent, releaseIdempotent,
  IDEMPOTENCY_PENDING_TTL_MS, IDEMPOTENCY_MAX_PER_ACTOR,
} from "../lib/bank/idempotency.js";
import bankOpsHandler from "../modules/bank/bank_ops.js";
import { handleGamesWebRequest } from "../lib/gamesWeb.js";
import { clearBankWebState } from "../lib/bankWeb.js";
import { signScopedWebToken } from "../lib/bank/webToken.js";

test("حجز pending: متزامن يأخذ pending، وإكماله يحوّله لتكرار، والفشل يحرره", () => {
  const db = freshDb();
  const opts = { actor: A, key: "p1", op: "deposit", amount: 100, target: "", now: 10_000 };
  assert.equal(reserveIdempotent(db, opts).reserved, true);
  const concurrent = reserveIdempotent(db, opts);
  assert.equal(concurrent.pending, true);
  assert.equal(concurrent.code, "idempotency_pending");
  assert.equal(reserveIdempotent(db, { ...opts, amount: 200 }).conflict, true);
  completeIdempotent(db, { ...opts, result: { ok: true, amount: 100, message: "تم" } });
  assert.equal(checkIdempotent(db, opts).duplicate, true);

  const failed = { ...opts, key: "p2" };
  reserveIdempotent(db, failed);
  completeIdempotent(db, { ...failed, result: { ok: false, error: "رصيد" } });
  assert.equal(checkIdempotent(db, failed), null);
  assert.equal(reserveIdempotent(db, failed).reserved, true);
  assert.equal(releaseIdempotent(db, failed), true);
  assert.equal(checkIdempotent(db, failed), null);
});

test("pending عالق ينتهي بعد مهلته ولا يحبس المفتاح", () => {
  const db = freshDb();
  const opts = { actor: A, key: "stale", op: "deposit", amount: 100, target: "", now: 10_000 };
  reserveIdempotent(db, opts);
  const later = { ...opts, now: 10_000 + IDEMPOTENCY_PENDING_TTL_MS + 1 };
  assert.equal(checkIdempotent(db, later), null);
  assert.equal(reserveIdempotent(db, later).reserved, true);
});

test("الإخلاء لكل فاعل مع حد أدنى زمني: نشاط غيرك لا يخلي سجلك الحديث", () => {
  const db = freshDb();
  const base = 1_000_000;
  const victim = { actor: B, key: "victim", op: "deposit", amount: 100, target: "", now: base };
  recordIdempotent(db, { ...victim, result: { ok: true, amount: 100, message: "تم" } });
  for (let i = 0; i < IDEMPOTENCY_MAX_PER_ACTOR + 100; i++) {
    recordIdempotent(db, {
      actor: A, key: `flood-${i}`, op: "deposit", amount: 1, target: "", now: base + i,
      result: { ok: true, amount: 1, message: "تم" },
    });
  }
  // قبل الحد الأدنى الزمني لا يُخلى شيء رغم تجاوز السقف
  assert.ok(Object.keys(db.bank.idempotency).length > IDEMPOTENCY_MAX_PER_ACTOR);
  assert.equal(checkIdempotent(db, { ...victim, now: base + 60_000 }).duplicate, true);
  // بعد 25 ساعة يُقلَّم فاعل الإغراق وحده لسقفه وسجل الضحية باقٍ
  assert.equal(checkIdempotent(db, { ...victim, now: base + 25 * 60 * 60 * 1000 }).duplicate, true);
  assert.ok(Object.keys(db.bank.idempotency).length <= IDEMPOTENCY_MAX_PER_ACTOR + 1);
});

test("معالج واتساب فعلي: رد نجاح صحيح وتكرار بلا خصم ثانٍ", async () => {
  const sender = "96890000001@s.whatsapp.net";
  global.db = {
    users: { [sender]: { mon: 1000 } },
    bank: { accounts: {}, loans: {}, stats: { transfers: 0, transferred: 0 } },
    touch() {},
  };
  const replies = [];
  const m = { id: "msg-handler-1", sender, pushName: "اختبار", reply: async (t) => { replies.push(String(t)); } };
  await bankOpsHandler(m, { conn: {}, args: ["100"], command: "إيداع" });
  await bankOpsHandler(m, { conn: {}, args: ["100"], command: "إيداع" });
  assert.equal(global.db.bank.accounts[sender].balance, 100);
  assert.equal(global.db.users[sender].mon, 900);
  assert.match(replies[0], /أودعت \*100 مون\*/);
  assert.doesNotMatch(replies.join("\n"), /undefined/);
  assert.match(replies[1], /100 مون/);
});

function fakeWebCall(payload) {
  const raw = JSON.stringify(payload);
  const req = {
    method: "POST", url: "/api/bank/action", headers: {},
    on(event, cb) {
      if (event === "data") queueMicrotask(() => cb(Buffer.from(raw)));
      if (event === "end") queueMicrotask(() => cb());
      return this;
    },
    destroy() {},
  };
  const res = {
    status: 0, body: "",
    writeHead(status) { this.status = status; },
    end(chunk) { this.body = chunk ? String(chunk) : ""; },
    once() {},
  };
  return handleGamesWebRequest(req, res).then(() => ({
    status: res.status,
    json: JSON.parse(res.body || "{}"),
  }));
}

function freshWebDb(jid) {
  clearBankWebState();
  global.db = {
    users: { [jid]: { mon: 10000 } },
    bank: { accounts: {}, loans: {}, stats: { transfers: 0, transferred: 0 } },
    touch() {},
  };
}

test("ويب: تزامن بنفس المفتاح تنفيذ واحد، ثم تكرار وتعارض", async () => {
  const jid = "96890000002@s.whatsapp.net";
  freshWebDb(jid);
  const payload = { action: "deposit", amount: 100, idemKey: "web-conc-1", token: signScopedWebToken({ u: jid, c: "chat", scope: "bank" }) };
  const [first, second] = await Promise.all([fakeWebCall(payload), fakeWebCall(payload)]);
  assert.equal(global.db.bank.accounts[jid].balance, 100);
  assert.ok([first, second].some((r) => r.status === 200 && r.json.ok));
  assert.ok([first, second].every((r) =>
    (r.status === 200 && r.json.ok) || (r.status === 409 && r.json.code === "idempotency_pending")));
  const dup = await fakeWebCall(payload);
  assert.equal(dup.status, 200);
  assert.equal(dup.json.duplicate, true);
  assert.equal(global.db.bank.accounts[jid].balance, 100);
  const conflict = await fakeWebCall({ ...payload, amount: 200 });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.json.code, "idempotency_conflict");
  assert.equal(global.db.bank.accounts[jid].balance, 100);
});

test("ويب: حد المعدل يشمل التكرار فلا إغراق بلا حد", async () => {
  const jid = "96890000003@s.whatsapp.net";
  freshWebDb(jid);
  const payload = { action: "deposit", amount: 100, idemKey: "web-rate-1", token: signScopedWebToken({ u: jid, c: "chat", scope: "bank" }) };
  assert.equal((await fakeWebCall(payload)).status, 200);
  let limited = false;
  for (let i = 0; i < 25 && !limited; i++) {
    limited = (await fakeWebCall(payload)).status === 429;
  }
  assert.equal(limited, true);
  assert.equal(global.db.bank.accounts[jid].balance, 100);
});
