import test from "node:test";
import assert from "node:assert/strict";
import {
  giftAttemptState, recordGiftFailure, clearGiftFailures, giftLockMessage,
  GIFT_MAX_FAILS, GIFT_BASE_LOCK_MS, GIFT_FAIL_WINDOW_MS,
} from "../core/giftCodeRateLimit.js";

const A = "111@s.whatsapp.net";
const B = "222@s.whatsapp.net";

test("5 فشل خلال النافذة يقفل 15 دقيقة، والآخر لا يتأثر", () => {
  const db = {};
  const now = 1_000_000;
  for (let i = 0; i < GIFT_MAX_FAILS - 1; i++) {
    assert.equal(recordGiftFailure(db, A, { now: now + i }).locked, false);
  }
  const locked = recordGiftFailure(db, A, { now: now + 10 });
  assert.equal(locked.locked, true);
  assert.equal(locked.retryAfterMs, GIFT_BASE_LOCK_MS);
  assert.equal(giftAttemptState(db, B, { now }).locked, false);
  assert.match(giftLockMessage(locked.retryAfterMs), /15 دقيقة/);
  // أثناء القفل لا يمتد بفشل إضافي
  assert.equal(recordGiftFailure(db, A, { now: now + 60_000 }).retryAfterMs, GIFT_BASE_LOCK_MS - 59_990);
});

test("القفل تصاعدي عند التكرار ويُفك بعد انتهائه", () => {
  const db = {};
  let now = 2_000_000;
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < GIFT_MAX_FAILS; i++) recordGiftFailure(db, A, { now });
    const state = giftAttemptState(db, A, { now });
    assert.equal(state.retryAfterMs, GIFT_BASE_LOCK_MS * 2 ** round);
    now += state.retryAfterMs + 1;
    assert.equal(giftAttemptState(db, A, { now }).locked, false);
  }
});

test("النجاح يصفّر، والفشل القديم خارج النافذة لا يُحتسب، والحالة دائمة", () => {
  const db = {};
  const now = 3_000_000;
  for (let i = 0; i < GIFT_MAX_FAILS - 1; i++) recordGiftFailure(db, A, { now });
  clearGiftFailures(db, A);
  assert.equal(giftAttemptState(db, A, { now }).failsLeft, GIFT_MAX_FAILS);
  recordGiftFailure(db, A, { now });
  const later = now + GIFT_FAIL_WINDOW_MS + 1;
  assert.equal(giftAttemptState(db, A, { now: later }).failsLeft, GIFT_MAX_FAILS);
  for (let i = 0; i < GIFT_MAX_FAILS; i++) recordGiftFailure(db, A, { now: later });
  const revived = JSON.parse(JSON.stringify(db));
  assert.equal(giftAttemptState(revived, A, { now: later }).locked, true);
});
