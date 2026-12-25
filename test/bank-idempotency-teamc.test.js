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
