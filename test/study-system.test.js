/**
 * 🔱 MUSASHI BOT · test/study-system.test.js
 * نظام «مذاكرة موساشي»: مهام + بطاقات مراجعة متباعدة + جلسات تركيز،
 * في core/studySystem.js وصفحة الويب lib/studyWeb.js وأمر .مذاكرة.
 * بيانات معزولة في global.db وهمي — بلا .env/session/بيانات حقيقية.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";

import {
  studySummary, addStudyTask, completeStudyTask, deleteStudyTask,
  addStudyCard, reviewStudyCard, dueStudyCards,
  startFocusSession, finishFocusSession, studyDayKey,
} from "../core/studySystem.js";
import { studyLink, studyPageHtml, handleStudyWebRequest } from "../lib/studyWeb.js";
import { signWebToken } from "../lib/bankWeb.js";
import { verifyScopedWebToken } from "../lib/bank/webToken.js";
import { getCommandDoc } from "../core/commandDocs.js";
import studyHandler from "../modules/tools/study.js";

const JID = "966500000021@s.whatsapp.net";
const NOW = Date.UTC(2026, 11, 25, 10, 0, 0); // 14:00 بتوقيت +04

function seedDb() {
  global.db = { users: {}, touch: () => {}, flushSync: () => {} };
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
  await handleStudyWebRequest(fakeReq(method, body), res, url, parts);
  let json = null;
  try { json = JSON.parse(res.body); } catch {}
  return { res, json };
}

test("ST1) حساب جديد فارغ تمامًا — بلا بيانات وهمية", () => {
  seedDb();
  const s = studySummary(JID, { now: NOW });
  assert.equal(s.tasks.length, 0);
  assert.equal(s.cards.length, 0);
  assert.equal(s.focus.totalMinutes, 0);
  assert.equal(s.focus.active, null);
});

test("ST2) المهام: إضافة وإنجاز بالرقم وحذف ورفض الفارغ", () => {
  seedDb();
  assert.equal(addStudyTask(JID, "   ", { now: NOW }).ok, false);
  const a = addStudyTask(JID, "مراجعة كلمات الوحدة الأولى", { now: NOW });
  const b = addStudyTask(JID, "حل اختبار استماع", { now: NOW + 1 });
  assert.equal(a.ok && b.ok, true);
  const done = completeStudyTask(JID, 1, { now: NOW + 2 });
  assert.equal(done.ok, true);
  assert.equal(done.remaining, 1);
  assert.equal(completeStudyTask(JID, a.task.id, { now: NOW + 3 }).ok, false); // منجزة أصلًا
  assert.equal(deleteStudyTask(JID, 99, { now: NOW }).ok, false);
  const del = deleteStudyTask(JID, b.task.id, { now: NOW + 4 });
  assert.equal(del.ok, true);
  assert.equal(studySummary(JID, { now: NOW }).tasks.length, 1);
});

test("ST3) البطاقات: تكرار متباعد — نسيت يعيدها اليوم وتذكرت يباعدها", () => {
  seedDb();
  assert.equal(addStudyCard(JID, "abundant", "", { now: NOW }).ok, false);
  const c = addStudyCard(JID, "abundant", "وفير", { now: NOW });
  assert.equal(c.ok, true);
  assert.equal(dueStudyCards(JID, { now: NOW }).length, 1); // مستحقة فورًا
  const good = reviewStudyCard(JID, c.card.id, "تذكرت", { now: NOW });
  assert.equal(good.ok, true);
  assert.equal(good.nextInDays, 1);
  assert.equal(dueStudyCards(JID, { now: NOW }).length, 0);
  const again = reviewStudyCard(JID, c.card.id, "نسيت", { now: NOW + 1000 });
  assert.equal(again.nextInDays, 0);
  assert.equal(dueStudyCards(JID, { now: NOW + 1000 }).length, 1);
  assert.equal(reviewStudyCard(JID, c.card.id, "ربما", { now: NOW }).ok, false);
  const easy = reviewStudyCard(JID, c.card.id, "سهلة", { now: NOW + 2000 });
  assert.equal(easy.nextInDays, 3);
});

test("ST4) التركيز: حدود المدة، لا جلستان، احتساب المنقضي بسقف المخطط", () => {
  seedDb();
  assert.equal(startFocusSession(JID, 2, { now: NOW }).ok, false);
  assert.equal(startFocusSession(JID, 999, { now: NOW }).ok, false);
  const started = startFocusSession(JID, 25, { now: NOW });
  assert.equal(started.ok, true);
  assert.equal(startFocusSession(JID, 25, { now: NOW + 60000 }).ok, false); // جارية
  const finished = finishFocusSession(JID, { now: NOW + 40 * 60000 }); // تأخر الإنهاء
  assert.equal(finished.creditedMinutes, 25); // بسقف المخطط لا 40
  assert.equal(finished.focus.streak, 1);
  assert.equal(finishFocusSession(JID, { now: NOW }).ok, false); // لا جلسة
});

test("ST5) التركيز: جلسة قصيرة لا تُحتسب والإلغاء لا يحتسب والسلسلة تتتابع", () => {
  seedDb();
  startFocusSession(JID, 25, { now: NOW });
  const short = finishFocusSession(JID, { now: NOW + 30000 });
  assert.equal(short.tooShort, true);
  assert.equal(short.focus.totalMinutes, 0);
  startFocusSession(JID, 25, { now: NOW });
  const cancelled = finishFocusSession(JID, { now: NOW + 10 * 60000, cancel: true });
  assert.equal(cancelled.creditedMinutes, 0);
  // يومان متتاليان (+04) → سلسلة 2، ثم فجوة → ترجع 1
  startFocusSession(JID, 25, { now: NOW });
  finishFocusSession(JID, { now: NOW + 25 * 60000 });
  const nextDay = NOW + 24 * 3600000;
  startFocusSession(JID, 25, { now: nextDay });
  const day2 = finishFocusSession(JID, { now: nextDay + 25 * 60000 });
  assert.equal(day2.focus.streak, 2);
  const gapDay = NOW + 4 * 24 * 3600000;
  startFocusSession(JID, 25, { now: gapDay });
  const afterGap = finishFocusSession(JID, { now: gapDay + 25 * 60000 });
  assert.equal(afterGap.focus.streak, 1);
  assert.equal(afterGap.focus.bestStreak, 2);
  assert.equal(studyDayKey(Date.UTC(2026, 11, 25, 21, 30)), "2026-12-26"); // +04 يعبر منتصف الليل
});

test("ST6) الويب: رابط موقّع، صفحة RTL، حالة وإجراء بتوكن، ورفض بلا توكن", async () => {
  seedDb();
  delete process.env.GAMES_URL;
  delete process.env.PUBLIC_WEB_URL;
  assert.equal(studyLink("chat", JID), null);
  process.env.GAMES_URL = "https://musashi.example.com";
  const link = studyLink("chat", JID, "أحمد");
  assert.ok(link.startsWith("https://musashi.example.com/study?"));
  const parsed = new URL(link);
  assert.equal(parsed.searchParams.get("u"), null, "لا رقم في الرابط");
  assert.equal(parsed.searchParams.get("c"), null, "لا محادثة في الرابط");
  const linkToken = parsed.searchParams.get("t");
  const v = verifyScopedWebToken(linkToken);
  assert.equal(v.ok, true);
  assert.equal(v.payload.scope, "study");
  assert.equal(v.payload.u, JID);
  // المعالج مباشرة يستقبل التوكن الداخلي الذي تبدّله البوابة من المقيّد
  const token = signWebToken({ u: JID, c: "chat" });
  delete process.env.GAMES_URL;

  const html = studyPageHtml();
  assert.match(html, /lang="ar" dir="rtl"/);
  assert.match(html, /#16a34a/); // زر CTA أخضر
  assert.ok(html.includes("مذاكرة موساشي"));

  const page = await callWeb("GET", "/study");
  assert.equal(page.res.statusCode, 200);
  assert.match(String(page.res.headers["Content-Type"] || ""), /text\/html/);

  const noAuth = await callWeb("GET", "/api/study/state?t=bogus.token");
  assert.equal(noAuth.res.statusCode, 401);

  const state = await callWeb("GET", `/api/study/state?t=${encodeURIComponent(token)}`);
  assert.equal(state.res.statusCode, 200);
  assert.equal(state.json.summary.tasks.length, 0);

  const added = await callWeb("POST", "/api/study/action", { t: token, op: "addTask", text: "مهمة من الويب" });
  assert.equal(added.res.statusCode, 200);
  assert.equal(added.json.summary.activeTasks, 1);
  // نفس البيانات في منطق واتساب
  assert.equal(studySummary(JID).tasks[0].text, "مهمة من الويب");

  const badOp = await callWeb("POST", "/api/study/action", { t: token, op: "hack" });
  assert.equal(badOp.res.statusCode, 400);
  const unknown = await callWeb("GET", "/api/study/nope");
  assert.equal(unknown.res.statusCode, 404);
});

test("ST7) أمر .مذاكرة: مسجل وموثّق ويعمل من واتساب إلى نفس البيانات", async () => {
  seedDb();
  assert.deepEqual(studyHandler.command, ["مذاكرة", "مذاكرتي"]);
  for (const name of studyHandler.command) assert.ok(getCommandDoc(name), `commandDocs missing: ${name}`);
  const replies = [];
  const m = {
    sender: JID, chat: JID, pushName: "أحمد",
    reply: async (t) => { replies.push(String(t)); },
  };
  const conn = { sendMessage: async () => {} };
  await studyHandler(m, { conn, text: "مهمة مراجعة قواعد الكتابة" });
  assert.match(replies.at(-1), /أُضيفت المهمة/);
  await studyHandler(m, { conn, text: "مهامي" });
  assert.match(replies.at(-1), /مراجعة قواعد الكتابة/);
  await studyHandler(m, { conn, text: "بطاقة scarce | نادر" });
  assert.match(replies.at(-1), /أُضيفت البطاقة/);
  await studyHandler(m, { conn, text: "راجع" });
  assert.match(replies.at(-1), /scarce/);
  await studyHandler(m, { conn, text: "تركيز 25" });
  assert.match(replies.at(-1), /بدأت جلسة تركيز/);
  await studyHandler(m, { conn, text: "الغاء" });
  assert.match(replies.at(-1), /أُلغيت/);
  assert.equal(studySummary(JID).tasks.length, 1);
  assert.equal(studySummary(JID).cards.length, 1);
});

test("ST8) التوصيل: موجّه الويب يصل /study و run-tests يشغّل هذا الملف", () => {
  const router = readFileSync(new URL("../lib/gamesWeb.js", import.meta.url), "utf8");
  assert.ok(router.includes("handleStudyWebRequest"), "gamesWeb router must route /study");
  const runner = readFileSync(new URL("../scripts/run-tests.js", import.meta.url), "utf8");
  assert.ok(runner.includes("test/study-system.test.js"), "run-tests must include study tests");
});
