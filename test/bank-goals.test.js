/**
 * 🎯 MUSASHI BOT · test/bank-goals.test.js
 * أهداف الادخار — البنك المتقدم:
 * - إنشاء هدف بحدود صحيحة + سقف 3 أهداف نشطة.
 * - إيداع من المحفظة ثم البنك + اكتمال الهدف تلقائياً.
 * - إغلاق الهدف يسحب الادّخار للمحفظة.
 * - رفض الهدف غير الموجود/المكتمل ورصيد غير كافٍ.
 * - بيانات UltraDB الحقيقية (global.db.bank.accounts[jid].goals) — بلا فقدان بيانات.
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  listGoals, goalCreate, goalDeposit, goalClose, resetBankGoalsForTests,
  GOAL_MAX_ACTIVE, GOAL_TARGET_MAX,
} from "../core/bankGoals.js";

const JID = "966500000001@s.whatsapp.net";
const NOW = 1_700_000_000_000;

function seedDb({ wallet = 10_000, bank = 10_000 } = {}) {
  global.db = {
    users: { [JID]: { cookies: wallet } },
    bank: { accounts: { [JID]: { number: "MUS-TEST", balance: bank, createdAt: NOW } } },
    touch: () => {},
    flushSync: () => {},
  };
}

test("BG1) إنشاء هدف: حدود المبلغ والاسم + قائمة الأهداف", async () => {
  seedDb();
  const bad1 = await goalCreate(JID, "", 5000, { now: NOW });
  assert.equal(bad1.ok, false);
  const bad2 = await goalCreate(JID, "هدف", 100, { now: NOW });
  assert.equal(bad2.ok, false);
  const bad3 = await goalCreate(JID, "هدف", GOAL_TARGET_MAX + 1, { now: NOW });
  assert.equal(bad3.ok, false);
  const ok = await goalCreate(JID, "سيف ساموراي", 5000, { now: NOW });
  assert.equal(ok.ok, true);
  assert.equal(ok.goal.saved, 0);
  assert.equal(ok.goal.target, 5000);
  const goals = listGoals(JID, { now: NOW });
  assert.equal(goals.length, 1);
  assert.equal(goals[0].name, "سيف ساموراي");
});

test("BG2) سقف 3 أهداف نشطة", async () => {
  seedDb();
  for (let i = 0; i < GOAL_MAX_ACTIVE; i++) {
    const r = await goalCreate(JID, `هدف ${i + 1}`, 1000 + i, { now: NOW + i });
    assert.equal(r.ok, true);
  }
  const extra = await goalCreate(JID, "هدف رابع", 1000, { now: NOW + 9 });
  assert.equal(extra.ok, false);
});

test("BG3) الإيداع يسحب من المحفظة ثم البنك ويُكمل الهدف تلقائياً", async () => {
  seedDb({ wallet: 3000, bank: 4000 });
  const g = await goalCreate(JID, "درع", 5000, { now: NOW });
  const r1 = await goalDeposit(JID, 1, 2000, { now: NOW + 1 });
  assert.equal(r1.ok, true);
  assert.equal(r1.completed, false);
  assert.equal(r1.wallet, 1000);
  assert.equal(r1.bank, 4000);
  const r2 = await goalDeposit(JID, 1, 4500, { now: NOW + 2 });
  assert.equal(r2.ok, true);
  assert.equal(r2.completed, true);
  assert.equal(r2.goal.saved, 5000);
  assert.equal(r2.wallet, 0);
  assert.equal(r2.bank, 2000);
});

test("BG4) أخطاء الإيداع: هدف غير موجود/رصيد لا يكفي/هدف مكتمل", async () => {
  seedDb({ wallet: 500, bank: 0 });
  const g = await goalCreate(JID, "هدف", 5000, { now: NOW });
  const unknown = await goalDeposit(JID, "g_nope", 200, { now: NOW + 1 });
  assert.equal(unknown.ok, false);
  const poor = await goalDeposit(JID, 1, 1000, { now: NOW + 1 });
  assert.equal(poor.ok, false);
  const small = await goalDeposit(JID, 1, 50, { now: NOW + 1 });
  assert.equal(small.ok, false);
});

test("BG5) الإغلاق يسحب الادّخار للمحفظة ويحذف الهدف", async () => {
  seedDb({ wallet: 0, bank: 6000 });
  await goalCreate(JID, "خوذة", 5000, { now: NOW });
  const dep = await goalDeposit(JID, 1, 5000, { now: NOW + 1 });
  assert.equal(dep.completed, true);
  const closeAttempt = await goalDeposit(JID, 1, 100, { now: NOW + 2 });
  assert.equal(closeAttempt.ok, false);
  const close = await goalClose(JID, 1, { now: NOW + 3 });
  assert.equal(close.ok, true);
  assert.equal(close.payout, 5000);
  assert.equal(close.wallet, 5000);
  assert.equal(listGoals(JID, { now: NOW + 3 }).length, 0);
  resetBankGoalsForTests();
});
