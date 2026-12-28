import test from "node:test";
import assert from "node:assert/strict";
import {
  giftAttemptState, recordGiftFailure, clearGiftFailures, giftLockMessage,
  GIFT_MAX_FAILS, GIFT_BASE_LOCK_MS, GIFT_FAIL_WINDOW_MS,
} from "../core/giftCodeRateLimit.js";
import { createGiftCode, redeemGiftCode } from "../core/giftCodes.js";

const A = "111@s.whatsapp.net";
const B = "222@s.whatsapp.net";

function freshDb() {
  let flushes = 0;
  global.db = {
    users: {}, giftCodes: {}, giftCodeAttempts: {},
    touch() {}, flushSync() { flushes++; return true; },
  };
  return () => flushes;
}

test("5 فشل خلال النافذة يقفل 15 دقيقة، والآخر لا يتأثر، والحفظ فوري", () => {
  let flushes = 0;
  const db = { touch() {}, flushSync() { flushes++; return true; } };
  const now = 1_000_000;
  for (let i = 0; i < GIFT_MAX_FAILS - 1; i++) {
    assert.equal(recordGiftFailure(db, A, { now: now + i }).locked, false);
  }
  const locked = recordGiftFailure(db, A, { now: now + 10 });
  assert.equal(locked.locked, true);
  assert.equal(locked.retryAfterMs, GIFT_BASE_LOCK_MS);
  assert.equal(giftAttemptState(db, B, { now }).locked, false);
  assert.match(giftLockMessage(locked.retryAfterMs), /15 دقيقة/);
  assert.equal(recordGiftFailure(db, A, { now: now + 60_000 }).retryAfterMs, GIFT_BASE_LOCK_MS - 59_990);
  assert.ok(flushes >= GIFT_MAX_FAILS, "كل فشل محتسب يُحفظ فوراً");
  clearGiftFailures(db, A);
  assert.ok(flushes > GIFT_MAX_FAILS, "التصفير يُحفظ فوراً");
});

test("القفل تصاعدي، والفشل القديم خارج النافذة، وطوابع مستقبلية تُسقط", () => {
  const db = {};
  let now = 2_000_000;
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < GIFT_MAX_FAILS; i++) recordGiftFailure(db, A, { now });
    const state = giftAttemptState(db, A, { now });
    assert.equal(state.retryAfterMs, GIFT_BASE_LOCK_MS * 2 ** round);
    now += state.retryAfterMs + 1;
    assert.equal(giftAttemptState(db, A, { now }).locked, false);
  }
  db.giftCodeAttempts[A] = { fails: [now + 999_999, "x", -5], lockedUntil: "bad", lockCount: 99 };
  const clean = giftAttemptState(db, A, { now });
  assert.equal(clean.locked, false);
  assert.equal(clean.failsLeft, GIFT_MAX_FAILS);
  recordGiftFailure(db, A, { now });
  assert.equal(giftAttemptState(db, A, { now: now + GIFT_FAIL_WINDOW_MS + 1 }).failsLeft, GIFT_MAX_FAILS);
});

test("الإخلاء لا يمحو قفلاً نشطاً ويفشل مغلقاً عند الامتلاء بالمحمي", () => {
  const now = 5_000_000;
  const db = { giftCodeAttempts: {} };
  for (let i = 0; i < 5000; i++) {
    db.giftCodeAttempts[`u${i}@s.whatsapp.net`] = { fails: [], lockedUntil: now + 600_000, lockCount: 1 };
  }
  const state = giftAttemptState(db, "new@s.whatsapp.net", { now });
  assert.equal(state.locked, true);
  assert.equal(state.capacity, true);
  assert.equal(Object.keys(db.giftCodeAttempts).length, 5000);
  assert.equal(giftAttemptState(db, "u0@s.whatsapp.net", { now }).locked, true);
});

test("انفجار متزامن بأكواد مختلفة لا يتجاوز عدّاد الهوية", async () => {
  freshDb();
  const now = 10_000_000;
  const results = await Promise.all(
    Array.from({ length: 20 }, (_, i) => redeemGiftCode(A, `WRONG-CODE-${i}-XYZ`, { now }))
  );
  const generic = results.filter((r) => !r.ok && !r.code);
  const locked = results.filter((r) => r.code === "gift_locked");
  assert.equal(generic.length, GIFT_MAX_FAILS - 1);
  assert.equal(locked.length, 20 - (GIFT_MAX_FAILS - 1));
  assert.equal(giftAttemptState(global.db, A, { now }).locked, true);
});

test("رسالة عامة واحدة: غير موجود/ملغي/مخصص لغيره/صيغة، بلا إعادة طباعة", async () => {
  freshDb();
  const now = 20_000_000;
  await createGiftCode({ code: "SECRET-GIFT-2026", reward: { kind: "cookies", amount: 10 }, singleUser: B });
  const errors = [];
  errors.push((await redeemGiftCode(A, "NOPE-CODE-1234", { now })).error);
  errors.push((await redeemGiftCode(A, "SECRET-GIFT-2026", { now })).error);
  const longBad = "!!!".repeat(50);
  const bad = await redeemGiftCode(A, longBad, { now });
  errors.push(bad.error);
  assert.ok(!bad.error.includes(longBad));
  assert.equal(new Set(errors).size, 1);
});

test("نجاح يصفّر الفشل، وكود مخصص قصير يُرفض عند الإنشاء", async () => {
  freshDb();
  const now = 30_000_000;
  assert.equal((await createGiftCode({ code: "AB12", reward: { kind: "cookies", amount: 10 } })).ok, false);
  assert.equal((await createGiftCode({ code: "WELCOME-GIFT-2026", reward: { kind: "cookies", amount: 10 }, maxUses: 5 })).ok, true);
  for (let i = 0; i < 4; i++) await redeemGiftCode(A, `WRONG-${i}-CODE-99`, { now });
  const ok = await redeemGiftCode(A, "WELCOME-GIFT-2026", { now });
  assert.equal(ok.ok, true);
  assert.equal(giftAttemptState(global.db, A, { now }).failsLeft, GIFT_MAX_FAILS);
});

test("بدائل موثقة فقط: LID مع PN موثق يستبدل مرة واحدة لا مرتين", async () => {
  freshDb();
  const now = 40_000_000;
  const lid = "123456789012345@lid";
  const pn = "966500000001@s.whatsapp.net";
  await createGiftCode({ code: "ALIAS-GIFT-2026", reward: { kind: "cookies", amount: 10 }, singleUser: pn, maxUses: 5 });
  // بلا بدائل موثقة: LID وحده لا يطابق الاستهداف
  assert.equal((await redeemGiftCode(lid, "ALIAS-GIFT-2026", { now })).ok, false);
  const ok = await redeemGiftCode(lid, "ALIAS-GIFT-2026", { now, aliases: [pn, lid] });
  assert.equal(ok.ok, true);
  const again = await redeemGiftCode(pn, "ALIAS-GIFT-2026", { now, aliases: [pn, lid] });
  assert.equal(again.ok, false);
});

test("chatScope بلا محادثة رفض محتسب، وبالمحادثة الصحيحة ينجح", async () => {
  freshDb();
  const now = 50_000_000;
  await createGiftCode({ code: "GROUP-GIFT-2026", reward: { kind: "cookies", amount: 10 }, chatScope: "123@g.us" });
  assert.equal((await redeemGiftCode(A, "GROUP-GIFT-2026", { now })).ok, false);
  assert.equal(giftAttemptState(global.db, A, { now }).failsLeft, GIFT_MAX_FAILS - 1);
  assert.equal((await redeemGiftCode(A, "GROUP-GIFT-2026", { now, chatJid: "999@g.us" })).ok, false);
  assert.equal((await redeemGiftCode(A, "GROUP-GIFT-2026", { now, chatJid: "123@g.us" })).ok, true);
});
