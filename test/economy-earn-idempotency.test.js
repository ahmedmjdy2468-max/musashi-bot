import test from "node:test";
import assert from "node:assert/strict";
import { earnMon, getMon } from "../core/economy.js";

const A = "966500000101@s.whatsapp.net";
const B = "966500000201@s.whatsapp.net";

function setup({ flushResults = [] } = {}) {
  const snapshots = [];
  global.db = {
    users: {}, clans: {}, transactions: {}, recentTransactions: [],
    touch() {},
    flushSync() {
      snapshots.push(structuredClone({
        users: this.users, earnIdempotency: this.earnIdempotency,
        transactions: this.transactions,
      }));
      return flushResults.length ? flushResults.shift() : true;
    },
  };
  return snapshots;
}

test("earnMon idempotency: duplicate, conflict, no-key compatibility", () => {
  setup();
  const opts = { type: "clan_war_reward", idempotencyKey: "clanwar:w1:" + A };
  assert.deepEqual(earnMon(A, 300, opts), { ok: true, amount: 300, balance: 300 });
  const dup = earnMon(A, 300, opts);
  assert.equal(dup.ok, true); assert.equal(dup.duplicate, true);
  assert.equal(getMon(A), 300);
  assert.equal(earnMon(A, 301, opts).conflict, true);
  assert.equal(earnMon(B, 300, opts).conflict, true);
  assert.equal(getMon(A), 300); assert.equal(getMon(B), 0);
  assert.equal(earnMon(A, 50, { type: "gift" }).ok, true);
  assert.equal(earnMon(A, 50, { type: "gift" }).ok, true);
  assert.equal(getMon(A), 400);
});

test("crash after reserve: pending snapshot resumes exactly once", () => {
  const snapshots = setup();
  const opts = { type: "clan_war_reward", idempotencyKey: "clanwar:w2:" + A };
  assert.equal(earnMon(A, 120, opts).ok, true);
  // أول flush هو حجز pending قبل الائتمان: استعادته تحاكي انهيارًا قبل إكماله.
  const disk = snapshots[0];
  assert.equal(Object.values(disk.earnIdempotency)[0].status, "pending");
  global.db.users = disk.users;
  global.db.earnIdempotency = disk.earnIdempotency;
  global.db.transactions = disk.transactions;
  assert.equal(getMon(A), 0);
  assert.equal(earnMon(A, 120, opts).ok, true);
  assert.equal(earnMon(A, 120, opts).duplicate, true);
  assert.equal(getMon(A), 120);
});

test("reserve flush failure credits nothing; invalid key rejected", () => {
  setup({ flushResults: [false] });
  const r = earnMon(A, 10, { idempotencyKey: "k1" });
  assert.equal(r.ok, false); assert.equal(getMon(A), 0);
  assert.equal(earnMon(A, 10, { idempotencyKey: 42 }).ok, false);
  assert.equal(getMon(A), 0);
});
