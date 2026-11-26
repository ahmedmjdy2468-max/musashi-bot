/**
 * 🔱 MUSASHI BOT · test/games-toki.test.js
 * اختبارات قسم الألعاب بنمط Toki:
 * - تسجيل الأوامر العربية الجديدة + الشروحات
 * - المحرك المشترك: جلسة واحدة لكل محادثة، حفظ النقاط، انتهاء الصلاحية
 * - مسار كامل: تاريخ (أسئلة)، مزمار/دراجه (سرعة)، دوم (معركة)،
 *   احجار (ضد البوت)، فكك، هربان، ريكس، ليفل، بنج (SERVER LIVE)، alias xo
 * - حقوق AHMED MAGDI
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  startSession,
  getSession,
  disposeSession,
  addScore,
  gameStore,
  getUserTokiPoints,
  normalizeText,
} from "../lib/tokiEngine.js";
import tokiQuiz from "../modules/games/toki_quiz.js";
import speedGames from "../modules/games/speed_games.js";
import doom from "../modules/games/doom.js";
import rexgame from "../modules/games/rexgame.js";
import hirban from "../modules/games/hirban.js";
import rps from "../modules/games/rps.js";
import fakkak from "../modules/games/fakkak.js";
import lefel from "../modules/games/lefel.js";
import xo from "../modules/games/xo.js";
import ping from "../modules/system/ping.js";
import { getCommandDoc } from "../core/commandDocs.js";

const CHAT = "120363000000000001@g.us";
const PLAYER = "966500000002@s.whatsapp.net";
const FRIEND = "966500000004@s.whatsapp.net";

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
  const reacts = [];
  return {
    replies,
    reacts,
    chat: overrides.chat || CHAT,
    sender: overrides.sender || PLAYER,
    pushName: overrides.pushName || "أحمد",
    isGroup: overrides.isGroup ?? true,
    isOwner: overrides.isOwner || false,
    isAdmin: overrides.isAdmin || false,
    args: overrides.args || [],
    text: overrides.text || "",
    command: overrides.command || "",
    mentionedJid: overrides.mentionedJid || [],
    reply: async (t) => {
      replies.push(t);
      return { key: { id: "reply" } };
    },
    react: async (e) => {
      reacts.push(e);
    },
  };
}

function makeConn() {
  const sent = [];
  return {
    sent,
    sendMessage: async (chat, payload, opts) => {
      sent.push({ chat, payload, opts });
      return { key: { id: "msg" } };
    },
  };
}

test.afterEach(() => {
  for (const chatId of Object.keys(gameStore())) disposeSession(chatId);
  delete global.tokiGames;
});

test("G1) الألعاب الجديدة مسجلة بأوامر عربية فقط مع شروحات وحقوق AHMED MAGDI", () => {
  const modules = [
    ["toki_quiz", tokiQuiz],
    ["speed_games", speedGames],
    ["doom", doom],
    ["rexgame", rexgame],
    ["hirban", hirban],
    ["rps", rps],
    ["fakkak", fakkak],
    ["lefel", lefel],
  ];
  for (const [name, mod] of modules) {
    assert.ok(Array.isArray(mod.command) && mod.command.length > 0, `${name} بدون أوامر`);
    assert.equal(mod.category, "games", `${name} فئته ليست games`);
    for (const cmd of mod.command) {
      assert.doesNotMatch(cmd, /[a-z]/i, `${name} يحتوي أمرًا لاتينيًا: ${cmd}`);
      assert.notEqual(getCommandDoc(cmd), "تنفيذ أمر.", `${name} الأمر ${cmd} بدون شرح`);
      assert.ok(mod.command.includes(mod.usage[0]), `${name} usage ليس ضمن أوامره`);
    }
  }
  assert.deepEqual(xo.aliases, ["xo"], "xo alias مفقود");
  assert.notEqual(getCommandDoc("اكس"), "تنفيذ أمر.");
});

test("G2) المحرك: جلسة واحدة لكل محادثة + حفظ النقاط الدائمة + انتهاء الصلاحية", () => {
  setupDb();
  const s = startSession(CHAT, { type: "test" });
  assert.ok(s, "لم تُبدأ الجلسة");
  assert.equal(startSession(CHAT, { type: "test2" }), null, "قبلت جلسة ثانية!");
  assert.equal(getSession(CHAT).type, "test");

  assert.equal(addScore(s, PLAYER, 10), 10);
  assert.equal(addScore(s, PLAYER, 5), 15);
  assert.equal(getUserTokiPoints(PLAYER), 15, "النقاط الدائمة لم تُحفظ");
  assert.equal(global.db.users[PLAYER].tokiPoints, 15);

  s.expiresAt = Date.now() - 1000;
  assert.equal(getSession(CHAT), null, "الجلسة المنتهية لم تُحذف");
  assert.equal(getSession(CHAT), null);
});

test("G3) لعبة تاريخ: بدء + إجابة صحيحة تُسجّل + إجابة خاطئة تُرفض + الغاء", async () => {
  setupDb();
  const conn = makeConn();
  const m = makeM({ command: "تاريخ" });
  await tokiQuiz(m, { conn, command: "تاريخ", text: "" });
  const session = getSession(CHAT);
  assert.ok(session && session.type === "quiz", "لم تبدأ جلسة الأسئلة");

  const correctLetter = ["أ", "ب", "ج", "د"][session.current.correct];
  const wrongLetter = correctLetter === "د" ? "أ" : "د";
  const before = conn.sent.length;
  const consumed = await tokiQuiz.before(
    makeM({ text: correctLetter }),
    { conn }
  );
  assert.equal(consumed, true, "الإجابة الصحيحة لم تُستهلك");
  assert.ok(getUserTokiPoints(PLAYER) === 10, "لم تُمنح النقاط");
  assert.ok(conn.sent.length > before, "لم يُعلن عن الفوز");

  const newCorrect = ["أ", "ب", "ج", "د"][getSession(CHAT).current.correct];
  const wrongLetter2 = wrongLetter === newCorrect ? (newCorrect === "د" ? "أ" : "د") : wrongLetter;
  const wrong = await tokiQuiz.before(makeM({ text: wrongLetter2 }), { conn });
  assert.equal(wrong, true, "الإجابة الخاطئة لم تُستهلك");
  assert.equal(getUserTokiPoints(PLAYER), 10, "الإجابة الخاطئة منحت نقاطًا");

  const m2 = makeM({ command: "تاريخ" });
  await tokiQuiz(m2, { conn, command: "تاريخ", text: "الغاء" });
  assert.equal(getSession(CHAT), null, "لم تُلغَ الجلسة");
  assert.match(m2.replies[0] || "", /الغاء|ألغيت|إلغاء/);
});

test("G4) ألعاب السرعة: مزمار بالكلمة الصحيحة ودراجه تتطلب إشارة الانطلاق", async () => {
  setupDb();
  const conn = makeConn();

  const m = makeM({ command: "مزمار" });
  await speedGames(m, { conn, command: "مزمار", text: "" });
  const session = getSession(CHAT);
  assert.ok(session && session.type === "speed", "لم تبدأ المزمار");
  assert.ok(session.answer, "لا توجد كلمة للمزمار");

  const ignored = await speedGames.before(makeM({ text: "كلمة_خاطئة" }), { conn });
  assert.equal(ignored, false, "رد غير مطابق استُهلك");
  assert.equal(getUserTokiPoints(PLAYER) || 0, 0);

  const hit = await speedGames.before(makeM({ text: session.answer }), { conn });
  assert.equal(hit, true, "الكلمة الصحيحة لم تُستهلك");
  assert.equal(getUserTokiPoints(PLAYER), 10, "لم تُمنح نقاط المزمار");
  disposeSession(CHAT);

  const m2 = makeM({ command: "دراجه" });
  await speedGames(m2, { conn, command: "دراجه", text: "" });
  const s2 = getSession(CHAT);
  assert.ok(s2 && s2.type === "speed" && s2.game === "دراجه", "لم يبدأ سباق الدراجات");
  assert.equal(s2.phase, "countdown", "سباق الدراجات يجب أن يبدأ بالعد التنازلي");
  const early = await speedGames.before(makeM({ text: "ووش" }), { conn });
  assert.equal(early, false, "قبِل الانطلاق قبل إشارة GO");
  s2.phase = "go";
  s2.answer = "ووش";
  const go = await speedGames.before(makeM({ text: "ووش" }), { conn });
  assert.equal(go, true, "إشارة الانطلاق لم تُقبل");
  assert.equal(getUserTokiPoints(PLAYER), 20, "نقاط الدراجة لم تُحفظ");
});

test("G5) دوم: ضرب يقلل دم البوت ويدور الدور + الغاء", async () => {
  setupDb();
  const conn = makeConn();
  const m = makeM({ command: "دوم", args: ["بوت"] });
  await doom(m, { conn, args: ["بوت"] });
  const session = getSession(CHAT);
  assert.ok(session && session.type === "doom", "لم تبدأ معركة دوم");
  assert.equal(session.mode, "bot");

  const botHpBefore = session.hp.get("بوت-دوم");
  const used = await doom.before(makeM({ text: "اضرب" }), { conn });
  assert.equal(used, true, "أمر الضرب لم يُستهلك");
  const botHpAfter = session.hp.get("بوت-دوم");
  assert.ok(botHpAfter < botHpBefore, "الضرب لم يقلل دم البوت");
  assert.equal(session.turn, "بوت-دوم", "الدور لم ينتقل للبوت");

  const notTurn = await doom.before(makeM({ text: "اضرب", sender: FRIEND }), { conn });
  assert.equal(notTurn, true, "حركة اللاعب الآخر في دوره البوت لم تُستهلك");
  assert.equal(session.hp.get("بوت-دوم"), botHpAfter, "تغيّر الدم خارج الدور!");

  const m2 = makeM({ command: "دوم", args: ["الغاء"] });
  await doom(m2, { conn, args: ["الغاء"] });
  assert.equal(getSession(CHAT), null, "لم تُلغَ المعركة");
  assert.match(m2.replies[0] || "", /إلغاء|ألغيت|الغاء/);
});

test("G6) دوم بالمنشن: تحدي صديق وأدوار متبادلة", async () => {
  setupDb();
  const conn = makeConn();
  const m = makeM({ command: "دوم", args: ["@صديق"], mentionedJid: [FRIEND] });
  await doom(m, { conn });
  const session = getSession(CHAT);
  assert.ok(session && session.mode === "duel", "لم تبدأ معركة التحدي");
  assert.deepEqual(session.players, [PLAYER, FRIEND]);

  const used = await doom.before(makeM({ text: "اضرب" }), { conn });
  assert.equal(used, true);
  assert.equal(session.turn, FRIEND, "الدور لم ينتقل للصديق");
  assert.ok(session.hp.get(FRIEND) < 100, "الضربة لم تؤثر على المدافع");
});

test("G7) احجار: ضد البوت يرد بنتيجة + في المجموعة يفتح تحدي جماعي", async () => {
  setupDb();
  const conn = makeConn();
  const m = makeM({ command: "احجار", args: ["حجر"] });
  await rps(m, { conn, args: ["حجر"] });
  assert.ok(m.replies.length === 1, "لعبة ضد البوت لم ترُد بنتيجة");
  assert.match(m.replies[0], /فزت|خسرت|تعادل/);
  assert.equal(getSession(CHAT), null, "جلسة ضد البوت لم تُنظف");

  const m2 = makeM({ command: "احجار", args: [] });
  await rps(m2, { conn, args: [] });
  const session = getSession(CHAT);
  assert.ok(session && session.type === "rps" && session.mode === "duel", "لم يبدأ التحدي الجماعي");

  await rps(makeM({ command: "احجار", args: ["حجر"], sender: PLAYER }), { conn, args: ["حجر"] });
  assert.ok(session.picks.has(PLAYER), "اختيار اللاعب الأول لم يُحفظ");

  await rps(makeM({ command: "احجار", args: ["ورقه"], sender: FRIEND }), { conn, args: ["ورقه"] });
  assert.equal(getSession(CHAT), null, "لم تُنظف الجلسة بعد اكتمال الاثنين");
  assert.ok(conn.sent.some((x) => /الفائز|تعادل/.test(x.payload?.text || "")), "لم يُعلن الفائز");
});

test("G8) فكك: الكلمة المفككة الصحيحة تفوز وتنتقل للكلمة التالية", async () => {
  setupDb();
  const conn = makeConn();
  await fakkak(makeM({ command: "فكك" }), { conn, args: [] });
  const session = getSession(CHAT);
  assert.ok(session && session.type === "fakkak", "لم تبدأ فكك");
  assert.ok(session.word && session.word.merged && session.word.answer);

  const used = await fakkak.before(makeM({ text: session.word.answer }), { conn });
  assert.equal(used, true, "الإجابة الصحيحة لم تُستهلك");
  assert.equal(getUserTokiPoints(PLAYER), 10);
  assert.equal(session.round, 1, "لم تنتقل للكلمة التالية");

  const wrong = await fakkak.before(makeM({ text: "كلمة عشوائية" }), { conn });
  assert.equal(wrong, false, "رد عشوائي استُهلك");
});

test("G9) هربان: رقم الشبح الصحيح يفوز وخطأ يُرفض", async () => {
  setupDb();
  const conn = makeConn();
  await hirban(makeM({ command: "هربان" }), { conn, args: [] });
  const session = getSession(CHAT);
  assert.ok(session && session.type === "hirban", "لم تبدأ هربان");
  assert.equal(session.grid.length, 16);
  assert.equal(session.grid[session.ghostIndex], "👻");

  const used = await hirban.before(makeM({ text: String(session.ghostIndex + 1) }), { conn });
  assert.equal(used, true, "الرقم الصحيح لم يُستهلك");
  assert.equal(getUserTokiPoints(PLAYER), 10);

  const wrong = await hirban.before(makeM({ text: "99" }), { conn });
  assert.equal(wrong, false, "رقم خارج النطاق استُهلك");
});

test("G10) ريكس: الحركة الصحيحة تمنح نقاط والخاطئة تكلّف قلبًا", async () => {
  setupDb();
  const conn = makeConn();
  await rexgame(makeM({ command: "ريكس" }), { conn, args: [] });
  const session = getSession(CHAT);
  assert.ok(session && session.type === "rex", "لم يبدأ سباق ريكس");

  const used = await rexgame.before(makeM({ text: "قفز" }), { conn });
  assert.equal(used, true, "الحركة الصحيحة لم تُستهلك");
  assert.equal(getUserTokiPoints(PLAYER), 5, "لم تُمنح نقاط العقبة");
  const s = getSession(CHAT) || session;
  assert.equal(s.round, 1, "لم تنتقل للعقبة التالية");

  const wrong = await rexgame.before(makeM({ text: "قفز", sender: FRIEND }), { conn });
  assert.equal(wrong, true, "حركة اللاعب لم تُستهلك");
  const s2 = getSession(CHAT) || s;
  assert.equal(s2.hearts.get(FRIEND), 2, "القلوب لم تُخصم من الخطأ");
  assert.equal(s2.hearts.get(PLAYER), 3, "قلوب اللاعب الصحيح خُصمت خطأً");
});

test("G11) ليفل: بطاقة اللفل تعرض الرتبة والنقاط وحقوق AHMED MAGDI", async () => {
  setupDb();
  global.db.users[PLAYER] = { xp: 520, cookies: 12, samurai: { gamesWon: 4 } };
  const conn = makeConn();
  await lefel(makeM({ command: "ليفل" }), { conn });
  assert.ok(conn.sent.length >= 1, "لم تُرسل بطاقة اللفل");
  const text = conn.sent[0].payload.text;
  assert.match(text, /بطاقة اللفل/);
  assert.match(text, /الرتبة/);
  assert.match(text, /نقاط الألعاب/);
  assert.match(text, /AHMED MAGDI/);

  conn.sent.length = 0;
  await lefel(makeM({ command: "ليفل", mentionedJid: [FRIEND] }), { conn });
  assert.ok(conn.sent[0].payload.text.includes(FRIEND.split("@")[0]), "بطاقة الصديق لم تظهر");
});

test("G12) بنج: SERVER LIVE مع مدة التشغيل والرام والمعالج وNode", async () => {
  setupDb();
  const conn = makeConn();
  const m = makeM({ isGroup: false, chat: PLAYER, command: "بنج" });
  await ping(m, { conn });
  const sent = conn.sent[conn.sent.length - 1];
  const text = [...conn.sent.map((x) => x.payload?.text || x.payload?.caption || ""), ...m.replies].join("\n");
  assert.ok(text.length > 0, "لم تُرسل رسالة بنج");
  assert.match(text, /SERVER LIVE/);
  assert.match(text, /تشغيل البوت/);
  assert.match(text, /الرام/);
  assert.match(text, /المعالج/);
  assert.match(text, /Node/);
  assert.match(text, /AHMED MAGDI/);
});

test("G13) normalizeText يوحّد الهمزات والتاء المربوطة", () => {
  assert.equal(normalizeText("أحمد إسلام"), normalizeText("احمد اسلام"));
  assert.equal(normalizeText("مدرسة"), "مدرسه");
  assert.equal(normalizeText("  كونان   "),
    "كونان");
});
