/**
 * 🔱 MUSASHI BOT · test/weekly-ranking.test.js
 * التصنيف الأسبوعي: نقاط النشاط · لوحة الأسبوع · مكافآت بداية الأسبوع (مرة واحدة) · أوسمة الأبطال.
 */
import test from "node:test";
import assert from "node:assert/strict";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import {
  recordWeeklyPoints,
  getWeeklyLeaderboard,
  getUserWeeklyStanding,
  getLastWeekChampions,
  payWeeklyRewards,
  resetWeeklyRanking,
  ENGAGEMENT_POINTS,
  WEEKLY_REWARDS,
} from "../core/weeklyRanking.js";
import { recordQuestProgress } from "../core/quests.js";
import { ensureUserRecord } from "../core/samurai.js";
import { ACHIEVEMENTS } from "../core/samurai.js";
import { getBalance, setBalance } from "../lib/economy/currency.js";

const PLAYER = "966500000041@s.whatsapp.net";
const RIVAL = "966500000042@s.whatsapp.net";
const THIRD = "966500000043@s.whatsapp.net";
const WEEK_MS = 7 * 24 * 3600_000;

function setupDb() {
  global.db = {
    users: {},
    groups: {},
    settings: {},
    bank: { accounts: {}, stats: {}, loans: {} },
    touch: () => {},
    flushSync: () => {},
  };
}

test.afterEach(() => {
  resetWeeklyRanking();
  global.db = undefined;
  global.__mstNotify = undefined;
});

test("W1) نقاط النشاط: الأنواع المعروفة تُسجَّل والمجهولة تُرفض", () => {
  setupDb();
  assert.equal(recordWeeklyPoints(PLAYER, "duel_win").ok, true);
  assert.equal(recordWeeklyPoints(PLAYER, "duel_win").ok, true);
  assert.equal(recordWeeklyPoints(PLAYER, "duel").ok, true);
  assert.equal(recordWeeklyPoints(PLAYER, "hack_event").ok, false);
  const standing = getUserWeeklyStanding(PLAYER);
  assert.equal(standing.points, ENGAGEMENT_POINTS.duel_win * 2 + ENGAGEMENT_POINTS.duel);
  assert.equal(standing.duels, 3);
});

test("W2) لوحة الأسبوع: ترتيب تنازلي + ترتيبك الشخصي", () => {
  setupDb();
  recordWeeklyPoints(PLAYER, "duel_win");
  recordWeeklyPoints(PLAYER, "duel_win");
  recordWeeklyPoints(RIVAL, "duel_win");
  recordWeeklyPoints(RIVAL, "duel_win");
  recordWeeklyPoints(RIVAL, "duel_win");
  recordWeeklyPoints(THIRD, "game");
  const board = getWeeklyLeaderboard(10);
  assert.equal(board.length, 3);
  assert.equal(board[0].jid, RIVAL);
  assert.equal(board[2].jid, THIRD);
  assert.equal(getUserWeeklyStanding(PLAYER).rank, 2);
  assert.equal(getUserWeeklyStanding(PLAYER).totalPlayers, 3);
});

test("W3) التكامل مع المهام: recordQuestProgress يمنح نقاط التصنيف تلقائياً", async () => {
  setupDb();
  recordQuestProgress(PLAYER, "duel_win", 1);
  // dynamic import داخل recordQuestProgress — ننتظر دورة microtask
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.equal(getUserWeeklyStanding(PLAYER).points, ENGAGEMENT_POINTS.duel_win);
});

test("W4) مكافآت بداية الأسبوع: تُدفع مرة واحدة للأبطال الثلاثة + وسامان + إشعارات", async () => {
  setupDb();
  ensureUserRecord(PLAYER, "بطل");
  ensureUserRecord(RIVAL, "وصيف");
  ensureUserRecord(THIRD, "ثالث");
  const oldWeek = Date.now() - WEEK_MS;
  recordWeeklyPoints(PLAYER, "duel_win", 5, { now: oldWeek }); // 75 نقطة
  recordWeeklyPoints(RIVAL, "duel_win", 3, { now: oldWeek }); // 45
  recordWeeklyPoints(THIRD, "duel_win", 2, { now: oldWeek }); // 30

  const notifications = [];
  global.__mstNotify = (jid, text) => notifications.push({ jid, text });

  const pay = await payWeeklyRewards({ now: Date.now() });
  assert.equal(pay.paid, true, "يجب دفع مكافآت الأسبوع المنقضي");
  assert.equal(pay.results.length, 3);
  assert.equal(pay.results[0].jid, PLAYER);
  assert.equal(pay.results[0].cookies, WEEKLY_REWARDS[0].cookies);
  assert.equal(getBalance(global.db.users[PLAYER]), WEEKLY_REWARDS[0].cookies);
  assert.ok(global.db.users[PLAYER].samurai.achievements.includes("weekly_champion"), "وسام بطل الأسبوع");
  assert.ok(global.db.users[RIVAL].samurai.achievements.includes("weekly_runner"), "وسام وصيف الأسبوع");
  assert.ok(notifications.some((n) => n.jid === PLAYER && /المركز \*1\*/.test(n.text)), "إشعار الخاص للأبطال");

  // الدفع مرة واحدة فقط
  const again = await payWeeklyRewards({ now: Date.now() });
  assert.equal(again.paid, false);
  assert.equal(getBalance(global.db.users[PLAYER]), WEEKLY_REWARDS[0].cookies, "لا دفع مزدوج");
});

test("W5) أبطال الأسبوع السابق تُعرض قبل الدفع وبعده بلا تكرار", async () => {
  setupDb();
  const oldWeek = Date.now() - WEEK_MS;
  recordWeeklyPoints(PLAYER, "duel_win", 2, { now: oldWeek });
  const before = getLastWeekChampions();
  assert.equal(before.champions.length, 1);
  await payWeeklyRewards({ now: Date.now() });
  const after = getLastWeekChampions();
  assert.equal(after.weekKey, before.weekKey, "نفس الأسبوع يظل معروضاً كأبطال");
  assert.equal(after.champions.length, 1);
});

test("W6) أوسمة جديدة مسجلة في الكتالوج (لا كسر لشاشة الإنجازات)", () => {
  setupDb();
  assert.ok(ACHIEVEMENTS.weekly_champion);
  assert.ok(ACHIEVEMENTS.weekly_runner);
});
