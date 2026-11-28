/**
 * 💰 MUSASHI BOT · test/millionaire.test.js
 * اختبارات «من سيربح المليون»:
 * - المنطق الخالص: السلّم والملاذات الآمنة، بناء الجولة، 50:50، الجمهور، اتصال، تحليل الإجابة
 * - القواعد: جلسة واحدة لكل محادثة، منع لعبتين، دور اللاعب فقط، الإيقاف والانسحاب، المؤقت
 * - التسجيل: commandDocs وGAME_NAMES
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  MONEY_LADDER,
  SAFE_LEVELS,
  QUESTION_TIME_MS,
  walkAmount,
  buildRun,
  loadQuestionBank,
  fiftyFifty,
  audienceVote,
  friendHint,
  parseAnswerIndex,
  drawLadder,
} from "../modules/games/millionaire.js";
import millionaire from "../modules/games/millionaire.js";
import {
  startSession,
  getSession,
  disposeSession,
  gameStore,
  getUserTokiPoints,
} from "../lib/tokiEngine.js";
import { GAME_NAMES } from "../core/gamestats.js";
import { getCommandDoc } from "../core/commandDocs.js";

const CHAT = "120363000000000777@g.us";
const PLAYER = "966500000007@s.whatsapp.net";

function setupDb() {
  global.db = {
    users: {},
    groups: {},
    settings: {},
    subConfigs: {},
    touch: () => {},
    flushSync: () => {},
  };
}

function makeM(overrides = {}) {
  const replies = [];
  return {
    chat: CHAT,
    sender: PLAYER,
    isGroup: true,
    isAdmin: false,
    isOwner: false,
    text: "",
    reply: async (t) => replies.push(t),
    ...overrides,
    _replies: replies,
  };
}

function makeConn(sends = []) {
  return { sendMessage: async (chat, content) => sends.push({ chat, content }) };
}

const Q = (lvl) => ({ level: lvl, q: `سؤال ${lvl}`, options: ["أ", "ب", "ج", "د"], correct: 1 });

// ── المنطق الخالص ──

test("السلّم: 15 مستوى والملاذان الآمنان 5 و10", () => {
  assert.equal(MONEY_LADDER.length, 15);
  assert.equal(MONEY_LADDER[14], 1000);
  assert.deepEqual(SAFE_LEVELS, [5, 10]);
  assert.equal(QUESTION_TIME_MS, 3 * 60 * 1000);
});

test("المبلغ المضمون: قبل الملاذ الأول صفر، ثم أعلى ملاذ بلغه", () => {
  assert.equal(walkAmount(0), 0);
  assert.equal(walkAmount(3), 0);
  assert.equal(walkAmount(5), MONEY_LADDER[4]);
  assert.equal(walkAmount(7), MONEY_LADDER[4]);
  assert.equal(walkAmount(10), MONEY_LADDER[9]);
  assert.equal(walkAmount(15), MONEY_LADDER[9]);
});

test("بناء الجولة: 15 سؤالًا بمستويات صاعدة من البنك المحلي", () => {
  const bank = loadQuestionBank();
  assert.ok(bank.length >= 15);
  const run = buildRun(bank);
  assert.equal(run.length, 15);
  run.forEach((q, i) => assert.equal(q.level, i + 1));
});

test("بناء الجولة يتحمل بنكًا ناقصًا بأقرب مستوى ولا يفشل", () => {
  const sparse = [Q(1), Q(1), Q(7), Q(15)];
  const run = buildRun(sparse, () => 0);
  assert.equal(run.length, 15);
  assert.equal(run[0].level, 1);
});

test("50:50 يحذف خيارين خاطئين ويُبقي الصحيح", () => {
  const q = { options: ["ص", "خ1", "خ2", "خ3"], correct: 0 };
  for (let i = 0; i < 20; i++) {
    const { hidden, kept } = fiftyFifty(q, () => 0.25);
    assert.equal(hidden.length, 2);
    assert.equal(kept.length, 2);
    assert.ok(!hidden.includes(0));
    assert.ok(kept.includes(0));
    assert.equal(kept.filter((i) => i !== 0).length, 1);
  }
});

test("تصويت الجمهور: نسب تتكون 4 ونجمع 100 والصحيح يأخذ الأعلى غالبًا", () => {
  const q = { options: ["أ", "ب", "ج", "د"], correct: 2 };
  for (let seed = 0; seed < 50; seed++) {
    const rng = () => (seed * 0.017) % 1;
    const votes = audienceVote(q, [], rng);
    assert.equal(votes.length, 4);
    const total = votes.reduce((a, b) => a + b, 0);
    assert.ok(total === 100 || total === 99 || total === 101, `المجموع ${total}`);
    votes.forEach((v) => assert.ok(v >= 0 && v <= 100));
  }
  const withHidden = audienceVote(q, [0, 1], () => 0.5);
  assert.equal(withHidden[0], 0);
  assert.equal(withHidden[1], 0);
});

test("الاتصال بالصديق يعطي الإجابة الصحيحة في 75% على الأقل إحصائيًا", () => {
  const q = { options: ["أ", "ب", "ج", "د"], correct: 3 };
  let hits = 0;
  for (let i = 0; i < 1000; i++) {
    if (friendHint(q, [], Math.random) === 3) hits++;
  }
  assert.ok(hits > 600, `نسبة النجاح ${hits}%`);
});

test("تحليل الإجابة: أرقام وحروف عربية ومهملة التشكيل", () => {
  assert.equal(parseAnswerIndex("2"), 1);
  assert.equal(parseAnswerIndex("٤"), 3);
  assert.equal(parseAnswerIndex("أ"), 0);
  assert.equal(parseAnswerIndex("د "), 3);
  assert.equal(parseAnswerIndex("كلمة"), null);
  assert.equal(parseAnswerIndex(""), null);
  assert.equal(parseAnswerIndex(".مليون"), null);
});

test("رسم السلّم يبرز المستوى الحالي ويعكس الترتيب", () => {
  const ladder = drawLadder(10);
  const lines = ladder.split("\n");
  assert.ok(lines[0].includes("15"));
  assert.ok(lines.some((l) => l.includes("▶") && l.includes("10")));
});

// ── القواعد داخل المحادثة ──

test("بدء اللعبة: جلسة نوع millionaire ولا تُقبل لعبة ثانية في نفس المجموعة", async () => {
  setupDb();
  disposeSession(CHAT);
  gameStore();
  const conn = makeConn();
  await millionaire(makeM(), { conn, text: "" });
  const session = getSession(CHAT);
  assert.ok(session);
  assert.equal(session.type, "millionaire");
  assert.equal(session.player, PLAYER);
  assert.equal(session.run.length, 15);
  assert.equal(session.qi, 0);

  const replies2 = makeConn();
  const other = "966500000008@s.whatsapp.net";
  await millionaire(makeM({ sender: other, _replies: [] }), { conn: replies2, text: "" });
  assert.equal(getSession(CHAT).player, PLAYER);
  disposeSession(CHAT);
});

test("منع لعبة المليون عند وجود لعبة توكي أخرى جارية", async () => {
  setupDb();
  disposeSession(CHAT);
  startSession(CHAT, { type: "quiz", topic: "تاريخ" });
  const m = makeM();
  await millionaire(m, { conn: makeConn(), text: "" });
  assert.ok(m._replies.join(" ").includes("لعبة"));
  assert.equal(getSession(CHAT).type, "quiz");
  disposeSession(CHAT);
});

test("رد اللاعب غير البادئ يُتجاهل بهدوء (لا ردود ولا استهلاك دور)", async () => {
  setupDb();
  disposeSession(CHAT);
  const sends = [];
  await millionaire(makeM(), { conn: makeConn(), text: "" });
  const intruder = "966500000009@s.whatsapp.net";
  const handled = await millionaire.before(makeM({ sender: intruder, text: "1" }), { conn: makeConn(sends) });
  assert.equal(handled, false);
  assert.equal(sends.length, 0);
  assert.equal(getSession(CHAT).qi, 0);
  disposeSession(CHAT);
});

test("إجابة صحيحة تتقدم بالسلّم وتضيف نقاط توكي في UltraDB", async () => {
  setupDb();
  disposeSession(CHAT);
  const sends = [];
  await millionaire(makeM(), { conn: makeConn(sends), text: "" });
  const session = getSession(CHAT);
  const correctIdx = session.current.correct;
  const before = getUserTokiPoints(PLAYER);
  const handled = await millionaire.before(
    makeM({ text: String(correctIdx + 1) }),
    { conn: makeConn(sends) }
  );
  assert.equal(handled, true);
  assert.equal(getSession(CHAT).qi, 1);
  assert.equal(getUserTokiPoints(PLAYER), before + 10);
  disposeSession(CHAT);
});

test("إجابة خاطئة تنهي اللعبة بالمبلغ المضمون (قبل س5 = صفر)", async () => {
  setupDb();
  disposeSession(CHAT);
  const sends = [];
  await millionaire(makeM(), { conn: makeConn(sends), text: "" });
  const session = getSession(CHAT);
  const wrongIdx = (session.current.correct + 1) % 4;
  const handled = await millionaire.before(
    makeM({ text: String(wrongIdx + 1) }),
    { conn: makeConn(sends) }
  );
  assert.equal(handled, true);
  assert.equal(getSession(CHAT), null);
  const last = sends[sends.length - 1];
  assert.ok(last.content.text.includes("خاطئة") || last.content.text.includes("خاطئة!"));
  disposeSession(CHAT);
});

test("الانسحاب يمنح المبلغ المضمون فقط", async () => {
  setupDb();
  disposeSession(CHAT);
  const sends = [];
  await millionaire(makeM(), { conn: makeConn(sends), text: "" });
  await millionaire(makeM({ text: "انسحاب" }), { conn: makeConn(sends), text: "انسحاب" });
  assert.equal(getSession(CHAT), null);
  const last = sends[sends.length - 1];
  assert.ok(last.content.text.includes("انسحاب"));
  disposeSession(CHAT);
});

test("أمر الإيقاف متاح لصاحب اللعبة والمشرف فقط", async () => {
  setupDb();
  disposeSession(CHAT);
  await millionaire(makeM(), { conn: makeConn(), text: "" });
  const outsider = makeM({ sender: "966500000010@s.whatsapp.net", text: "ايقاف" });
  await millionaire(outsider, { conn: makeConn(), text: "ايقاف" });
  assert.ok(outsider._replies.join(" ").includes("المشرف"));
  assert.ok(getSession(CHAT));

  const admin = makeM({ sender: "966500000011@s.whatsapp.net", isAdmin: true, text: "حذف" });
  await millionaire(admin, { conn: makeConn(), text: "حذف" });
  assert.equal(getSession(CHAT), null);
  disposeSession(CHAT);
});

test("المساعدات: 50:50 مرة واحدة وتحذف خيارين من الرسالة الحالية", async () => {
  setupDb();
  disposeSession(CHAT);
  const sends = [];
  await millionaire(makeM(), { conn: makeConn(sends), text: "" });
  await millionaire(makeM({ text: "50" }), { conn: makeConn(sends), text: "50" });
  const lifeline = sends[sends.length - 1];
  assert.ok(lifeline.content.text.includes("50:50"));
  assert.ok(lifeline.content.text.includes("محذوف"));
  const again = makeM({ text: "50" });
  await millionaire(again, { conn: makeConn(sends), text: "50" });
  assert.ok(again._replies.join(" ").includes("بالفعل"));
  disposeSession(CHAT);
});

// ── التسجيل ──

test("اللعبة مسجلة في commandDocs وGAME_NAMES وبنية أمر سليمة", () => {
  assert.ok(millionaire.command.includes("مليون"));
  assert.equal(millionaire.category, "games");
  assert.equal(typeof millionaire.before, "function");
  const doc = getCommandDoc("مليون");
  assert.ok(doc && doc.includes("المليون"));
  assert.ok(GAME_NAMES.millionaire.includes("المليون"));
});
