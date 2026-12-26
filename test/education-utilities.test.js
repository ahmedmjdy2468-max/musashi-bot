/**
 * Batch 1: تعليم وأدوات — آيلتس/نحو/رياضيات/عادات/قائمة مشتركة/مصاريف/تركيز جماعي.
 * بيانات معزولة في global.db وهمي.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  ieltsBandOverall, ieltsWordOfDay, startQuiz, answerQuiz, startMath, answerMath,
  addHabit, doneHabit, listHabits, sharedTodoAdd, sharedTodoDone, sharedTodoList,
  splitExpense, expenseAdd, expenseSummary, groupFocusStart, groupFocusStatus,
  groupFocusEnd, awardEduPoints, EDU_DAILY_POINT_CAP,
} from "../core/educationUtilities.js";
import { getCommandDoc } from "../core/commandDocs.js";
import handler from "../modules/tools/education_utilities.js";

const JID = "user1@s.whatsapp.net";
const CHAT = "group1@g.us";
const NOW = Date.UTC(2026, 11, 27, 10, 0, 0);
function seed() { global.db = { users: {}, chats: {}, touch: () => {} }; }

test("band calculator uses IELTS .25/.75 rounding", () => {
  assert.equal(ieltsBandOverall(6, 5.5, 5, 6).overall, 5.5); // avg 5.625
  assert.equal(ieltsBandOverall(6.5, 6.5, 6, 6).overall, 6.5); // avg 6.25 -> up
  assert.equal(ieltsBandOverall(7, 7, 6.5, 6.5).overall, 7); // avg 6.75 -> up
  assert.equal(ieltsBandOverall(5, 5, 5, 5).overall, 5);
  assert.equal(ieltsBandOverall(10, 5, 5, 5), null);
  assert.equal(ieltsBandOverall("x", 5, 5, 5), null);
});

test("word of day is deterministic per day", () => {
  assert.deepEqual(ieltsWordOfDay(NOW), ieltsWordOfDay(NOW + 3600e3));
  assert.ok(ieltsWordOfDay(NOW).word.length > 2);
});

test("quiz: correct answer scores once, replay does not", () => {
  seed();
  const q = startQuiz(JID, "ielts", () => 0);
  assert.equal(q.options.length, 4);
  const r = answerQuiz(JID, 3, NOW); // first question correct = 3
  assert.equal(r.right, true); assert.equal(r.gained, 5);
  const replay = answerQuiz(JID, 3, NOW);
  assert.equal(replay.ok, false); // session consumed — idempotent
});

test("grammar quiz wrong answer explains, no points", () => {
  seed();
  startQuiz(JID, "grammar", () => 0);
  const r = answerQuiz(JID, 1, NOW);
  assert.equal(r.right, false); assert.equal(r.gained, 0); assert.ok(r.why);
});

test("daily point cap is enforced", () => {
  seed();
  let total = 0;
  for (let i = 0; i < 30; i++) total += awardEduPoints(JID, 5, NOW);
  assert.equal(total, EDU_DAILY_POINT_CAP);
});

test("math drill generates and grades, Arabic numerals accepted", () => {
  seed();
  const q = startMath(JID, 1, () => 0.1);
  const expected = q.op === "+" ? q.a + q.b : q.a - q.b;
  const r = answerMath(JID, String(expected).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]), NOW);
  assert.equal(r.right, true);
  assert.equal(answerMath(JID, expected, NOW).ok, false);
});

test("habits: add, done is idempotent per day, streak counts", () => {
  seed();
  assert.equal(addHabit(JID, "قراءة", NOW).ok, true);
  assert.equal(addHabit(JID, "قراءة", NOW).ok, false); // duplicate
  const d1 = doneHabit(JID, 1, NOW);
  assert.equal(d1.already, false); assert.equal(d1.streak, 1);
  const d2 = doneHabit(JID, 1, NOW);
  assert.equal(d2.already, true); assert.equal(d2.streak, 1);
  const next = doneHabit(JID, 1, NOW + 24 * 3600e3);
  assert.equal(next.streak, 2);
  assert.equal(listHabits(JID, NOW)[0].doneToday, true);
});

test("shared todo is per-chat and done is idempotent", () => {
  seed();
  sharedTodoAdd(CHAT, "حليب", "أحمد");
  sharedTodoAdd("other@g.us", "خبز", "سارة");
  assert.equal(sharedTodoList(CHAT).length, 1);
  assert.equal(sharedTodoDone(CHAT, 1).already, false);
  assert.equal(sharedTodoDone(CHAT, 1).already, true);
});

test("expense split and ledger summary balance out", () => {
  seed();
  assert.deepEqual(splitExpense(90, 3), { total: 90, people: 3, each: 30 });
  assert.equal(splitExpense(-5, 3), null);
  expenseAdd(CHAT, "أحمد", 60, "عشاء");
  expenseAdd(CHAT, "سارة", 30, "قهوة");
  const s = expenseSummary(CHAT);
  assert.equal(s.total, 90); assert.equal(s.share, 45);
  assert.equal(s.perPayer.find((p) => p.name === "أحمد").balance, 15);
  assert.equal(s.perPayer.find((p) => p.name === "سارة").balance, -15);
});

test("group focus: one session at a time, status and end", () => {
  seed();
  assert.equal(groupFocusStart(CHAT, 25, NOW).ok, true);
  assert.equal(groupFocusStart(CHAT, 25, NOW).ok, false);
  assert.equal(groupFocusStatus(CHAT, NOW + 10 * 60000).remainingMinutes, 15);
  const end = groupFocusEnd(CHAT, NOW + 26 * 60000);
  assert.equal(end.elapsedMinutes, 25); // capped at planned
  assert.equal(groupFocusStatus(CHAT, NOW).active, false);
});

test("handler wiring: commands registered, docs present, replies Arabic", async () => {
  seed();
  for (const c of ["ايلتس", "نحو", "رياضيات", "عادات", "قائمة_مشتركة", "مصاريف", "تركيز_جماعي"]) {
    assert.ok(handler.command.includes(c), c);
    assert.ok(getCommandDoc(c).length > 20, `doc: ${c}`);
  }
  const replies = [];
  const m = { sender: JID, chat: CHAT, pushName: "أحمد", reply: async (t) => replies.push(t) };
  await handler(m, { command: "ايلتس", text: "باند 6 5.5 5 6" });
  assert.match(replies.at(-1), /5\.5/);
  await handler(m, { command: "مصاريف", text: "قسم 90 3" });
  assert.match(replies.at(-1), /30/);
  await handler(m, { command: "عادات", text: "أضف قراءة" });
  await handler(m, { command: "عادات", text: "تم 1" });
  assert.match(replies.at(-1), /سلسلة 1/);
  assert.ok(!replies.join(" ").match(/\d{9,}/), "no phone numbers in replies");
});
