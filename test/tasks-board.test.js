/**
 * 🔱 MUSASHI BOT · test/tasks-board.test.js
 * «لوحة موساشي الموحدة»: مهام شخصية بأولوية/تصنيف/موعد + تجميع قراءة
 * للمذاكرة ومهام اللعب والتذكيرات، في core/tasksBoard.js وصفحة الويب
 * lib/tasksBoardWeb.js وأمر .لوحتي. بيانات معزولة في global.db وهمي.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";

import {
  boardSummary, addBoardTask, completeBoardTask, reopenBoardTask,
  deleteBoardTask, setBoardTaskPriority, setBoardTaskDue, clearDoneBoardTasks,
  parseBoardAddInput, parseDueInput, boardDayKey,
} from "../core/tasksBoard.js";
import { addStudyTask } from "../core/studySystem.js";
import { boardLink, boardPageHtml, handleBoardWebRequest } from "../lib/tasksBoardWeb.js";
import { signWebToken } from "../lib/bankWeb.js";
import { verifyScopedWebToken } from "../lib/bank/webToken.js";
import { getCommandDoc } from "../core/commandDocs.js";
import boardHandler from "../modules/tools/tasks_board.js";

const JID = "966500000022@s.whatsapp.net";
const OTHER = "966500000023@s.whatsapp.net";
const NOW = Date.UTC(2026, 11, 25, 10, 0, 0); // 14:00 بتوقيت +04 → 2026-12-25

function seedDb() {
  global.db = { users: {}, reminders: [], touch: () => {}, flushSync: () => {} };
}

function fakeReq(method, body) {
  const req = new EventEmitter();
  req.method = method;
  req.url = "/";
  process.nextTick(() => {
    if (body !== undefined) req.emit("data", Buffer.from(JSON.stringify(body)));
    req.emit("end");
  });
  return req;
}

function fakeRes() {
  return {
    statusCode: null, headers: null, body: "",
    writeHead(code, headers) { this.statusCode = code; this.headers = headers; },
    end(chunk) { if (chunk) this.body += String(chunk); this.ended = true; },
  };
}

async function callWeb(method, path, body) {
  const res = fakeRes();
  const url = new URL("http://localhost" + path);
  const parts = url.pathname.split("/").filter(Boolean);
  await handleBoardWebRequest(fakeReq(method, body), res, url, parts);
  let json = null;
  try { json = JSON.parse(res.body); } catch {}
  return { res, json };
}

test("TB1) حساب جديد فارغ تمامًا — بلا بيانات وهمية", () => {
  seedDb();
  const s = boardSummary(JID, { now: NOW });
  assert.equal(s.today, "2026-12-25");
  assert.deepEqual(s.tasks, []);
  assert.equal(s.stats.active, 0);
  assert.equal(s.stats.completionRate, 0);
  assert.equal(s.study.activeTasks, 0);
  assert.deepEqual(s.reminders, []);
  assert.equal(s.quests.daily.length, 4);
});

test("TB2) تحليل الإضافة: أولوية وتصنيف وموعد عربي بأي ترتيب", () => {
  seedDb();
  assert.deepEqual(parseBoardAddInput("!عاجل #دراسة @غدًا مراجعة الفصل الثالث", { now: NOW }), {
    text: "مراجعة الفصل الثالث", priority: "high", category: "دراسة", due: "2026-12-26", dueInvalid: false,
  });
  assert.equal(parseBoardAddInput("@بعد3 تسليم الواجب", { now: NOW }).due, "2026-12-28");
  assert.equal(parseBoardAddInput("#بيت_العائلة زيارة", { now: NOW }).category, "بيت العائلة");
  assert.equal(parseBoardAddInput("مهمة عادية", { now: NOW }).priority, "normal");
  assert.equal(parseDueInput("اليوم", { now: NOW }), "2026-12-25");
  assert.equal(parseDueInput("2026-12-30", { now: NOW }), "2026-12-30");
  assert.equal(parseDueInput("2026-12-20", { now: NOW }), ""); // ماضٍ
  assert.equal(parseDueInput("2027-02-31", { now: NOW }), ""); // تاريخ مستحيل
  assert.equal(parseDueInput("30/12", { now: NOW }), "2026-12-30");
  assert.equal(parseDueInput("كلام", { now: NOW }), "");
  const bad = addBoardTask(JID, "@أمس مهمة", { now: NOW });
  assert.equal(bad.ok, false);
  assert.equal(addBoardTask(JID, "   ", { now: NOW }).ok, false);
});

test("TB3) دورة حياة المهمة: إضافة/إنجاز/إعادة/حذف/تنظيف وعزل المستخدمين", () => {
  seedDb();
  const a = addBoardTask(JID, "!عاجل #دراسة @اليوم مراجعة", { now: NOW });
  const b = addBoardTask(JID, "شراء أغراض", { now: NOW + 1000 });
  assert.ok(a.ok && b.ok);
  assert.equal(boardSummary(OTHER, { now: NOW }).tasks.length, 0);

  const done = completeBoardTask(JID, 1, { now: NOW + 2000 });
  assert.ok(done.ok);
  assert.equal(done.task.text, "مراجعة");
  assert.equal(done.doneToday, 1);
  assert.equal(completeBoardTask(JID, done.task.id, { now: NOW }).ok, false); // مكرر

  assert.ok(reopenBoardTask(JID, done.task.id, { now: NOW }).ok);
  assert.ok(completeBoardTask(JID, done.task.id, { now: NOW + 3000 }).ok);
  assert.deepEqual(clearDoneBoardTasks(JID, { now: NOW }), { ok: true, removed: 1 });
  assert.equal(clearDoneBoardTasks(JID, { now: NOW }).ok, false);
  assert.ok(deleteBoardTask(JID, b.task.id, { now: NOW }).ok);
  assert.equal(deleteBoardTask(JID, 9, { now: NOW }).ok, false);
});

test("TB4) الترتيب: متأخرة ثم اليوم ثم الأقرب ثم بلا موعد ثم المنجزة", () => {
  seedDb();
  const old = addBoardTask(JID, { text: "قديمة", due: "2026-12-25" }, { now: NOW - 3 * 86400000 });
  // نحاكي مهمة أُضيفت بموعد ثم تأخرت: نعدّل الموعد مباشرة في البيانات المعزولة
  global.db.users[JID].board.tasks.find((t) => t.id === old.task.id).due = "2026-12-24";
  addBoardTask(JID, "@اليوم مهمة اليوم", { now: NOW });
  addBoardTask(JID, "@بعد5 مهمة قادمة", { now: NOW });
  addBoardTask(JID, "بلا موعد", { now: NOW });
  const s = boardSummary(JID, { now: NOW });
  assert.deepEqual(s.tasks.map((t) => t.text), ["قديمة", "مهمة اليوم", "مهمة قادمة", "بلا موعد"]);
  assert.equal(s.stats.overdue, 1);
  assert.equal(s.stats.dueToday, 1);
  assert.equal(s.tasks[0].overdue, true);
});

test("TB5) أولوية وموعد بعد الإضافة + حد النشطة", () => {
  seedDb();
  const t = addBoardTask(JID, "مهمة", { now: NOW }).task;
  assert.equal(setBoardTaskPriority(JID, t.id, "عاجلة", { now: NOW }).task.priority, "high");
  assert.equal(setBoardTaskPriority(JID, t.id, "خارقة", { now: NOW }).ok, false);
  assert.equal(setBoardTaskDue(JID, t.id, "غدًا", { now: NOW }).task.due, "2026-12-26");
  assert.equal(setBoardTaskDue(JID, t.id, "بدون", { now: NOW }).task.due, "");
  assert.equal(setBoardTaskDue(JID, t.id, "2020-01-01", { now: NOW }).ok, false);
});

test("TB6) التجميع الموحد: مذاكرة + تذكيراتي فقط + مهام لعب قراءة فقط", () => {
  seedDb();
  addStudyTask(JID, "مراجعة كلمات", { now: NOW });
  global.db.reminders = [
    { id: "r1", sender: JID, chat: JID, message: "صلاة العصر", dueAt: NOW + 3600000 },
    { id: "r2", sender: OTHER, chat: OTHER, message: "ليست لي", dueAt: NOW + 3600000 },
    { id: "r3", sender: JID, chat: JID, message: "منتهية", dueAt: NOW - 1000 },
  ];
  const s = boardSummary(JID, { now: NOW });
  assert.equal(s.study.activeTasks, 1);
  assert.equal(s.study.tasks[0].text, "مراجعة كلمات");
  assert.deepEqual(s.reminders.map((r) => r.message), ["صلاة العصر"]);
  assert.ok(s.quests.daily.every((q) => q.claimable === false));
  // لا رقم هاتف يتسرب في الملخص
  assert.ok(!JSON.stringify(s).includes("966500000022"));
});

test("TB7) الويب: صفحة RTL + حالة وإجراءات بتوكن، ورفض بلا توكن", async () => {
  seedDb();
  const html = boardPageHtml();
  assert.ok(html.includes('dir="rtl"'));
  assert.ok(html.includes("لوحة موساشي الموحدة"));
  assert.ok(!html.includes("innerHTML"), "لا innerHTML لبيانات المستخدم");

  const noAuth = await callWeb("GET", "/api/board/state");
  assert.equal(noAuth.res.statusCode, 401);

  const token = signWebToken({ u: JID, c: JID });
  const added = await callWeb("POST", "/api/board/action", {
    t: token, op: "add", text: "<b>مهمة ويب</b>", priority: "high", category: "عمل", due: "2999-01-01",
  });
  assert.equal(added.res.statusCode, 200);
  assert.equal(added.json.summary.stats.active, 1);
  assert.ok(!added.json.summary.tasks[0].text.includes("<"), "تُنظّف وسوم HTML من النص");

  const id = added.json.summary.tasks[0].id;
  const done = await callWeb("POST", "/api/board/action", { t: token, op: "complete", id });
  assert.equal(done.json.summary.stats.done, 1);
  const unknown = await callWeb("POST", "/api/board/action", { t: token, op: "hack" });
  assert.equal(unknown.res.statusCode, 400);
  const page = await callWeb("GET", "/board");
  assert.equal(page.res.statusCode, 200);
  assert.ok(String(page.res.headers["Content-Security-Policy"] || "").length > 0);
});

test("TB8) أمر واتساب: إضافة وقائمة وإنجاز عبر المعالج نفسه", async () => {
  seedDb();
  const replies = [];
  const m = {
    chat: JID, sender: JID, pushName: "ساموراي",
    reply: async (t) => { replies.push(String(t)); },
  };
  const conn = { sendMessage: async () => {} };
  await boardHandler(m, { conn, text: "أضف !عاجل #دراسة @غدًا مراجعة الفصل" });
  assert.ok(replies.at(-1).includes("أُضيفت إلى لوحتك"));
  await boardHandler(m, { conn, text: "قائمة" });
  assert.ok(replies.at(-1).includes("مراجعة الفصل"));
  await boardHandler(m, { conn, text: "أنجز 1" });
  assert.ok(replies.at(-1).includes("🎉 أنجزت"));
  await boardHandler(m, { conn, text: "مساعدة" });
  assert.ok(replies.at(-1).includes(".لوحتي أضف"));
  assert.deepEqual(boardHandler.command, ["لوحتي", "لوحة_مهامي"]);
});

test("TB9) التوصيل: موجّه الويب + توثيق الأمر + رابط بلا رقم ظاهر", () => {
  const router = readFileSync(new URL("../lib/gamesWeb.js", import.meta.url), "utf8");
  assert.ok(router.includes("handleBoardWebRequest"), "gamesWeb router must route /board");
  assert.ok(getCommandDoc("لوحتي").includes("لوحة موساشي الموحدة"));
  assert.ok(getCommandDoc("لوحة_مهامي").includes(".لوحتي"));
  process.env.GAMES_URL = "https://musashi.example.com";
  const link = boardLink(JID, JID, "ساموراي");
  delete process.env.GAMES_URL;
  assert.ok(link, "رابط اللوحة يُبنى مع GAMES_URL");
  assert.ok(!link.includes("966500000022"), "لا رقم هاتف في الرابط");
  const parsed = new URL(link);
  assert.equal(parsed.searchParams.get("u"), null);
  assert.equal(parsed.searchParams.get("c"), null);
  assert.equal(parsed.searchParams.get("n"), null);
  const v = verifyScopedWebToken(parsed.searchParams.get("t"));
  assert.equal(v.ok, true);
  assert.equal(v.payload.scope, "board");
  assert.equal(v.payload.u, JID);
  assert.equal(boardDayKey(NOW), "2026-12-25");
});
