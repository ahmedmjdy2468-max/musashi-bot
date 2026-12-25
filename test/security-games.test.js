/**
 * 🔱 MUSASHI BOT · test/security-games.test.js
 * انحدار أمان الألعاب/الكازينو (بيانات تجريبية فقط):
 * SG1) مواقع الألغام لا تُرسل أثناء الجولة — فقط عند الانفجار/السحب.
 * SG2) سرقة مقعد شطرنج بالاسم المعروض عبر reclaim ممنوعة — يلزم سر المقعد.
 * SG3) مكافآت نتائج ملفقة وفوز شطرنج وهمي لا يمنحان مون/تصنيفًا بلا جلسة لعب.
 * SG4) أكواد انضمام الغرف لا تُكشف لغير الأعضاء ولا في اللوبي العلني.
 * SG5) مبالغ بأنواع شاذة ([100]، -100) تُرفض لا تُحوَّل.
 * SG6) /health بالحد الأدنى: لا pid/منافذ/حالة اتصال.
 */
process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";

import {
  handleGamesWebRequest, startPlaySession, resetWebScoresRuntime,
  GAME_REWARD_MAX_PER_SCORE,
} from "../lib/gamesWeb.js";
import { signWebToken } from "../lib/bankWeb.js";
import { signScopedWebToken } from "../lib/bank/webToken.js";
import {
  normalizeBetAmount, minesStartShared, minesRevealShared, minesCashoutShared,
  rouletteSpinShared, resetCasinoRate,
} from "../core/casino.js";
import { resetGameRoomsForTests } from "../core/gameRooms.js";
import { getChessProfile, resetChessProfilesForTests } from "../core/chessProfile.js";
import { getBalance } from "../lib/economy/currency.js";

const tok = (u, scope = "games") => signScopedWebToken({ u, c: "chat-sec@g.us", scope });

function setupDb(users = {}) {
  global.db = { users, bank: { accounts: {} }, games: {}, touch: () => {}, flushSync: () => {} };
  resetWebScoresRuntime();
  resetGameRoomsForTests();
  resetCasinoRate();
  resetChessProfilesForTests();
}

async function call(method, url, body) {
  const req = new EventEmitter();
  req.method = method;
  req.url = url;
  req.headers = {};
  req.pipe = () => {};
  const res = {
    statusCode: null, body: "", headers: null,
    writeHead(code, headers) { this.statusCode = code; this.headers = headers; },
    end(chunk) { if (chunk) this.body += String(chunk); },
  };
  const done = handleGamesWebRequest(req, res);
  process.nextTick(() => {
    if (body !== undefined) req.emit("data", Buffer.from(JSON.stringify(body)));
    req.emit("end");
  });
  await done;
  let json = null;
  try { json = JSON.parse(res.body); } catch {}
  return { status: res.statusCode, body: res.body, json };
}

/* ── SG1: الألغام ── */
test("SG1) مواقع الألغام لا تتسرب أثناء الجولة وتُكشف عند السحب/الانفجار فقط", async () => {
  const P = "sg1@s.whatsapp.net";
  setupDb({ [P]: { name: "لاعب", cookies: 10_000 } });

  const started = await minesStartShared(P, 100, { rng: () => 0.42 });
  assert.equal(started.ok, true);
  assert.equal("mines" in started, false, "رد البدء لا يحمل مواقع الألغام");
  const minePositions = [...global.db.games.mines[P].mines];
  assert.equal(minePositions.length, 3);

  const state = await call("GET", `/api/casino/state?token=${encodeURIComponent(tok(P, "casino"))}`);
  assert.equal(state.status, 200);
  assert.equal(state.json.mines.active, true, "الجولة نشطة في الحالة");
  assert.equal("lastMines" in state.json, false, "لا lastMines في حالة الكازينو");
  assert.equal("mines" in state.json.mines, false, "لا مواقع ألغام داخل حالة الجولة");

  // اللعب والسحب يعملان: كشف خانة آمنة ثم سحب يكشف المواقع بعد الإغلاق
  const safeTile = Array.from({ length: 25 }, (_, i) => i).find((i) => !minePositions.includes(i)) + 1;
  const revealed = await minesRevealShared(P, safeTile);
  assert.equal(revealed.ok, true);
  assert.equal(revealed.exploded, false);
  assert.equal("mines" in revealed, false, "الكشف الآمن لا يكشف بقية الألغام");
  const cashed = await minesCashoutShared(P);
  assert.equal(cashed.ok, true);
  assert.deepEqual([...cashed.mines].sort((a, b) => a - b), minePositions, "السحب يكشف المواقع بعد انتهاء الجولة");

  // الانفجار يكشف المواقع في رده فقط
  await minesStartShared(P, 100, { rng: () => 0.9 });
  const mines2 = [...global.db.games.mines[P].mines];
  const boom = await minesRevealShared(P, mines2[0] + 1);
  assert.equal(boom.exploded, true);
  assert.deepEqual([...boom.mines].sort((a, b) => a - b), mines2);
  const after = await call("GET", `/api/casino/state?token=${encodeURIComponent(tok(P, "casino"))}`);
  assert.equal(after.json.mines.active, false);
  assert.equal("lastMines" in after.json, false);
});

/* ── SG2: سرقة المقعد ── */
test("SG2) reclaim بالاسم المعروض وحده لا يسرق مقعد شطرنج — سر المقعد يلزم ويُدوَّر", async () => {
  setupDb({});
  const A = "sg2a@s.whatsapp.net", B = "sg2b@s.whatsapp.net", C = "sg2c@s.whatsapp.net", A2 = "sg2a2@lid";
  const made = await call("POST", "/api/rooms", { op: "create", game: "chess", token: tok(A), name: "Art" });
  assert.equal(made.status, 200);
  assert.ok(made.json.seatSecret, "صاحب المقعد يستلم سر مقعده");
  const roomId = made.json.roomId;
  const joined = await call("POST", "/api/rooms", { op: "join", roomId, token: tok(B), name: "Salem" });
  assert.equal(joined.status, 200);

  // غريب ينتحل الاسم المعروض بلا سر — كان يسرق المقعد قبل الإصلاح
  const steal = await call("POST", "/api/rooms", { op: "join", roomId, token: tok(C), name: "Art", reclaim: true });
  assert.equal(steal.status, 400, "الاسم وحده لا يكفي لاستعادة المقعد");
  const stealWrong = await call("POST", "/api/rooms", {
    op: "join", roomId, token: tok(C), name: "Art", reclaim: true, seatSecret: "f".repeat(48),
  });
  assert.equal(stealWrong.status, 400, "سر خاطئ يُرفض");

  // صاحب المقعد بهوية مكافئة جديدة + السر الصحيح يستعيد مقعده ولو باسم مختلف
  const back = await call("POST", "/api/rooms", {
    op: "join", roomId, token: tok(A2), name: "اسم آخر", reclaim: true, seatSecret: made.json.seatSecret,
  });
  assert.equal(back.status, 200, "السر الصحيح يعيد المقعد لصاحبه");
  assert.equal(back.json.reclaimed, true);
  assert.equal(back.json.room.myIndex, 0);
  assert.ok(back.json.seatSecret && back.json.seatSecret !== made.json.seatSecret, "السر يُدوَّر بعد الاستعادة");

  // السر القديم مات بالتدوير
  const reuse = await call("POST", "/api/rooms", {
    op: "join", roomId, token: tok(C), name: "Art", reclaim: true, seatSecret: made.json.seatSecret,
  });
  assert.equal(reuse.status, 400, "السر القديم لا يعمل بعد التدوير");
});

/* ── SG3: نتائج ملفقة ── */
test("SG3) نتيجتان ملفقتان بلا جلسة لعب لا تمنحان مون، والجلسة الحقيقية تكافئ بسقف", async () => {
  const P = "sg3@s.whatsapp.net";
  setupDb({ [P]: { name: "لاعب", cookies: 0 } });

  for (const score of [3000, 4000]) {
    const fake = await call("POST", "/api/score", { game: "doom", name: "لاعب", score, token: tok(P) });
    assert.equal(fake.status, 200);
    assert.equal(fake.json.reward, 0, "نتيجة بلا جلسة لعب بلا مكافأة");
    assert.equal(fake.json.rewardEligible, false);
  }
  assert.equal(getBalance(global.db.users[P]), 0, "لا مون من نتائج ملفقة (كانت 300)");

  // جلسة فورية (أصغر من أقل زمن لعب) لا تكفي أيضًا
  const young = startPlaySession(P, "xo");
  const tooYoung = await call("POST", "/api/score", {
    game: "xo", name: "لاعب", score: 50, token: tok(P), sessionId: young.sessionId,
  });
  assert.equal(tooYoung.json.reward, 0, "جلسة لم تعش زمن لعب معقولًا بلا مكافأة");

  // جلسة بعمر لعب حقيقي: مكافأة بسقف النتيجة الواحدة، والنتيجة الشاذة تُقصّ لسقف اللعبة
  const aged = startPlaySession(P, "xo", { now: Date.now() - 60_000 });
  const legit = await call("POST", "/api/score", {
    game: "xo", name: "لاعب", score: 99_999, token: tok(P), sessionId: aged.sessionId,
  });
  assert.equal(legit.json.capped, true, "نتيجة فوق سقف اللعبة تُقصّ");
  assert.ok(legit.json.reward > 0 && legit.json.reward <= GAME_REWARD_MAX_PER_SCORE);
  assert.equal(getBalance(global.db.users[P]), legit.json.reward);

  // الجلسة أحادية الاستخدام
  const reuse = await call("POST", "/api/score", {
    game: "snake", name: "لاعب", score: 5000, token: tok(P), sessionId: aged.sessionId,
  });
  assert.equal(reuse.json.reward, 0, "إعادة استخدام الجلسة لا تكافئ");
});

test("SG3b) فوز شطرنج وهمي بلا جلسة لا يرفع التصنيف، وبجلسة مستوى مطابق يُصنَّف مرة واحدة", async () => {
  const P = "sg3b@s.whatsapp.net";
  setupDb({ [P]: { name: "لاعب", cookies: 0 } });
  const before = getChessProfile(P).points;

  for (let i = 0; i < 3; i++) {
    const fake = await call("POST", "/api/chess/result", {
      token: tok(P), result: "win", level: 10, moves: 40, reason: "checkmate", checkmate: true,
    });
    assert.equal(fake.status, 400, "فوز بلا جلسة لعب يُرفض");
  }
  assert.equal(getChessProfile(P).points, before, "لا +132 من نتائج ملفقة");

  // جلسة مستوى مختلف لا تُقبل لنتيجة مستوى 10
  const wrongLevel = startPlaySession(P, "chess", { level: 2, now: Date.now() - 300_000 });
  const mismatched = await call("POST", "/api/chess/result", {
    token: tok(P), result: "win", level: 10, moves: 40, reason: "checkmate", checkmate: true,
    sessionId: wrongLevel.sessionId,
  });
  assert.equal(mismatched.status, 400, "مستوى الجلسة يجب أن يطابق مستوى النتيجة");

  const aged = startPlaySession(P, "chess", { level: 10, now: Date.now() - 300_000 });
  const legit = await call("POST", "/api/chess/result", {
    token: tok(P), result: "win", level: 10, moves: 40, reason: "checkmate", checkmate: true,
    sessionId: aged.sessionId,
  });
  assert.equal(legit.status, 200);
  assert.equal(legit.json.delta, 44);
  const again = await call("POST", "/api/chess/result", {
    token: tok(P), result: "win", level: 10, moves: 40, reason: "checkmate", checkmate: true,
    sessionId: aged.sessionId,
  });
  assert.equal(again.status, 400, "الجلسة لا تُستخدم مرتين");

  // سقف الصعود اليومي ضد البوت
  const d = new Date();
  const day = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  global.db.users[P].webGames = { chessBotDay: day, chessBotGain: 60 };
  const cappedSession = startPlaySession(P, "chess", { level: 10, now: Date.now() - 300_000 });
  const capped = await call("POST", "/api/chess/result", {
    token: tok(P), result: "win", level: 10, moves: 40, reason: "checkmate", checkmate: true,
    sessionId: cappedSession.sessionId,
  });
  assert.equal(capped.status, 400, "تجاوز سقف الصعود اليومي يُرفض");
});

/* ── SG4: أكواد الغرف ── */
test("SG4) أكواد الغرف لا تظهر في اللوبي ولا لغير الأعضاء، والانضمام بالكود يعمل", async () => {
  setupDb({});
  const A = "sg4a@s.whatsapp.net", B = "sg4b@s.whatsapp.net", C = "sg4c@s.whatsapp.net";
  const made = await call("POST", "/api/rooms", { op: "create", game: "xo", token: tok(A), name: "أحمد" });
  assert.equal(made.status, 200);
  const { roomId, code } = made.json;
  assert.ok(code, "العضو المنشئ يرى كود غرفته");

  const anon = await call("GET", "/api/rooms?game=xo");
  assert.equal(anon.status, 401, "اللوبي بلا توكن مرفوض");
  const lobby = await call("GET", `/api/rooms?game=xo&t=${encodeURIComponent(tok(C))}`);
  assert.equal(lobby.status, 200);
  assert.ok(lobby.json.rooms.length >= 1, "اللوبي يعرض الغرف العامة للمصادَقين");
  for (const room of lobby.json.rooms) assert.equal("code" in room, false, "لا كود في اللوبي");
  assert.equal(lobby.body.includes(code), false, "الكود لا يتسرب في جسم اللوبي");

  const strangerSnap = await call("GET", `/api/rooms/${roomId}?t=${encodeURIComponent(tok(C))}`);
  assert.equal(strangerSnap.status, 200);
  assert.equal(strangerSnap.json.room.code, undefined, "لقطة غير العضو بلا كود");
  const memberSnap = await call("GET", `/api/rooms/${roomId}?t=${encodeURIComponent(tok(A))}`);
  assert.equal(memberSnap.json.room.code, code, "العضو يرى الكود لدعوة صديقه");

  const lookup = await call("POST", "/api/rooms", { op: "lookup", code, token: tok(C), name: "مشاهد" });
  assert.equal(lookup.status, 200, "المشاهدة بالكود تعمل لمن يعرفه");
  assert.equal(lookup.json.roomId, roomId);
  assert.equal(lookup.json.room.code, undefined, "رد المشاهدة لا يعيد الكود لغير العضو");

  const joined = await call("POST", "/api/rooms", { op: "join", code, token: tok(B), name: "سالم" });
  assert.equal(joined.status, 200, "الانضمام بالكود ما يزال يعمل");
  assert.equal(joined.json.room.code, code, "المنضم صار عضوًا فيرى الكود");
});

/* ── SG5: أنواع المبالغ ── */
test("SG5) مبالغ بأنواع شاذة تُرفض في الكازينو والنقاط ولا تُحوَّل بصمت", async () => {
  const P = "sg5@s.whatsapp.net";
  setupDb({ [P]: { name: "لاعب", cookies: 10_000 } });

  for (const bad of [[100], -100, "-100", "+100", "1e3", 100.5, true, {}, null, "100 مون"]) {
    assert.equal(normalizeBetAmount(bad).ok, false, `رهان ${JSON.stringify(bad)} يجب أن يُرفض`);
  }
  assert.equal(normalizeBetAmount(100).amount, 100);
  assert.equal(normalizeBetAmount("100").amount, 100, "مبلغ المحادثة النصي يعمل");
  assert.equal(normalizeBetAmount("١٠٠").amount, 100, "الأرقام العربية تعمل");

  const spin = await rouletteSpinShared(P, { ok: true, type: "red", value: null }, [100]);
  assert.equal(spin.ok, false, "رهان روليت [100] مرفوض");
  const mines = await minesStartShared(P, -100);
  assert.equal(mines.ok, false, "رهان ألغام -100 مرفوض لا يصير 100");
  assert.equal(getBalance(global.db.users[P]), 10_000, "لا خصم من مبالغ مرفوضة");

  await minesStartShared(P, 100, { rng: () => 0.42 });
  const tile = await minesRevealShared(P, [5]);
  assert.equal(tile.ok, false, "خانة [5] مرفوضة");
  await minesCashoutShared(P).catch(() => {});

  const score = await call("POST", "/api/score", { game: "doom", score: [100], token: tok(P) });
  assert.equal(score.status, 400, "نتيجة [100] مرفوضة");
  const roulette = await call("POST", "/api/casino/roulette", {
    token: tok(P, "casino"), betType: "number", betValue: [7], amount: 100,
  });
  assert.equal(roulette.status, 400, "رقم روليت [7] مرفوض");
});

/* ── SG6: /health ── */
test("SG6) /health بالحد الأدنى بلا pid أو منافذ أو حالة اتصال", async () => {
  setupDb({});
  global.__musashiConnHealth = { pid: 123, memory: 456 };
  const health = await call("GET", "/health");
  delete global.__musashiConnHealth;
  assert.equal(health.status, 200);
  assert.equal(health.json.ok, true);
  assert.equal(health.json.bot, "MUSASHI");
  for (const leaked of ["pid", "port", "restarts", "lastError", "conn", "games", "memory"]) {
    assert.equal(health.body.includes(`"${leaked}"`), false, `/health لا يكشف ${leaked}`);
  }
  assert.deepEqual(Object.keys(health.json.manga).sort(), ["enabled", "healthy"]);
  assert.deepEqual(Object.keys(health.json.anime).sort(), ["enabled", "healthy"]);
});
