/**
 * 🎮 MUSASHI BOT · test/game-rooms.test.js
 * قاعة الألعاب الجماعية (غرف أونلاين) — محرك الغرف + واجهة /api/rooms:
 * - GR1) غرف اكس او: إنشاء/انضمام/تحقق الدور/الخلية المشغولة/الفوز/إعادة المباراة مع حفظ النقاط.
 * - GR2) غرف كونكت فور: الجاذبية/العمود الممتلئ/فوز أفقي وقطري.
 * - GR3) غرف حجر ورقة مقص: اختيارات مخفية حتى الكشف/النقاط/بداية جولة تلقائية.
 * - GR4) الترافيا الجماعية: حد 8 لاعبين/إعادة الانضمام/الخاطئ يُسجَّل/الكشف لا يسرّب جواب السؤال التالي/البنك سليم.
 * - GR5) تكامل handleGamesWebRequest: صفحات الألعاب الجديدة + مسارات /api/rooms كاملة بمصادقة التوكِن.
 */
process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";

import {
  createGameRoom, joinGameRoom, leaveGameRoom, listPublicRooms,
  roomSnapshot, applyRoomMove, nextTriviaQuestion,
  ROOM_GAMES, TRIVIA_ROUNDS, TRIVIA_POINTS, TRIVIA_BANK, resetGameRoomsForTests,
} from "../core/gameRooms.js";
import { handleGamesWebRequest, WEB_GAMES } from "../lib/gamesWeb.js";
import { signWebToken } from "../lib/bankWeb.js";
import { signScopedWebToken } from "../lib/bank/webToken.js";

const A = "playerA@s.whatsapp.net";
const B = "playerB@s.whatsapp.net";
const WEBGAMES_DIR = path.join(process.cwd(), "lib", "webgames");

function fakeReq(method, url, body) {
  const req = new EventEmitter();
  req.method = method;
  req.url = url;
  req.pipe = () => {};
  process.nextTick(() => {
    if (body) req.emit("data", Buffer.from(body));
    req.emit("end");
  });
  return req;
}

function fakeRes() {
  return {
    statusCode: null,
    headers: null,
    body: "",
    writeHead(code, headers) { this.statusCode = code; this.headers = headers; },
    end(chunk) { if (chunk) this.body += String(chunk); this.ended = true; },
  };
}

async function call(method, url, body) {
  const res = fakeRes();
  await handleGamesWebRequest(fakeReq(method, url, body), res);
  return res;
}

test("GR1) غرف اكس او — إنشاء وانضمام ودور صارم وفوز وإعادة مباراة تحفظ النقاط", () => {
  resetGameRoomsForTests();
  const made = createGameRoom("xo", { jid: A, name: "أحمد" });
  assert.ok(made.ok, "فشل إنشاء الغرفة");
  assert.ok(made.roomId.startsWith("r"), "معرّف غرفة غير متوقع");
  assert.equal(made.room.status, "waiting", "غرفة لاعب واحد يجب أن تنتظر");
  assert.equal(made.room.players[0].me, true, "المضيف لم يُعرَّف كـ me");

  const bad = joinGameRoom("r-nonexistent", { jid: B, name: "ب" });
  assert.equal(bad.ok, false, "انضمام لغرفة غير موجودة يجب أن يفشل");

  const joined = joinGameRoom(made.roomId, { jid: B, name: "سالم" });
  assert.ok(joined.ok, "فشل الانضمام");
  assert.equal(joined.room.status, "playing", "لم تتحول الغرفة إلى playing");
  assert.deepEqual(joined.room.players.map((p) => p.name), ["أحمد", "سالم"]);

  const again = joinGameRoom(made.roomId, { jid: A, name: "أحمد" });
  assert.ok(again.ok && again.rejoined, "إعادة الانضمام يجب أن تكون آمنة");

  const waiting = createGameRoom("xo", { jid: "w@x.whatsapp.net", name: "w" });
  assert.equal(applyRoomMove(waiting.roomId, "w@x.whatsapp.net", { pos: 0 }).ok, false, "لعب قبل اكتمال اللاعبين يجب أن يُرفض (waiting)");

  assert.equal(applyRoomMove(made.roomId, B, { pos: 0 }).ok, false, "لعب خارج الدور يجب أن يُرفض");
  assert.equal(applyRoomMove(made.roomId, A, { pos: 99 }).ok, false, "خانة خارج اللوحة يجب أن تُرفض");
  assert.equal(applyRoomMove(made.roomId, A, { pos: 0 }).ok, true, "المضيف (الدور الأول) يلعب");
  assert.equal(applyRoomMove(made.roomId, A, { pos: 1 }).ok, false, "خانة مشغولة يجب أن تُرفض");

  for (const [who, pos] of [[B, 3], [A, 1], [B, 4], [A, 2]]) {
    const mv = applyRoomMove(made.roomId, who, { pos });
    assert.ok(mv.ok, `حركة ${pos} رُفضت`);
    if (pos === 2) {
      assert.equal(mv.room.state.winner, "X", "الفائز يجب أن يكون X");
      assert.deepEqual(mv.room.state.winLine, [0, 1, 2], "خط الفوز غير صحيح");
      assert.equal(mv.room.status, "ended-round", "حالة الجولة بعد الفوز");
    }
  }
  const after = roomSnapshot(made.roomId, A).room;
  assert.deepEqual(after.state.scores, [1, 0], "النقاط بعد الفوز");

  const rem = applyRoomMove(made.roomId, A, { rematch: true });
  assert.ok(rem.ok, "إعادة المباراة فشلت");
  assert.equal(rem.room.state.winner, null, "اللوحة لم تُصفَّر");
  assert.equal(rem.room.state.round, 2, "رقم الجولة بعد إعادة المباراة");
  assert.equal(rem.room.state.turn, (rem.room.state.round - 1 + 1) % 2, "دور الجولة الثانية حسب صيغة (round+1)%2");
  assert.deepEqual(rem.room.state.scores, [1, 0], "النقاط يجب أن تبقى بعد إعادة المباراة");

  const left = leaveGameRoom(made.roomId, B);
  assert.ok(left.ok && left.closed === false, "مغادرة لاعب يجب أن تُبقي الغرفة");
  assert.equal(leaveGameRoom(made.roomId, B).ok, false, "مغادرة من غير موجود يجب أن تفشل");
  assert.equal(leaveGameRoom(made.roomId, A).closed, true, "مغادرة آخر لاعب تغلق الغرفة");
});

test("GR2) غرف كونكت فور — جاذبية وعمود ممتلئ وفوز أفقي وقطري", () => {
  resetGameRoomsForTests();
  const id = createGameRoom("connect4", { jid: A, name: "أ" }).roomId;
  joinGameRoom(id, { jid: B, name: "ب" });

  const seq = [
    [A, 0], [B, 0], [A, 1], [B, 1], [A, 2], [B, 2], [A, 3],
  ];
  let last = null;
  for (const [who, col] of seq) {
    last = applyRoomMove(id, who, { col });
    assert.ok(last.ok, `عمود ${col} رُفض`);
  }
  assert.equal(last.room.state.winner, 1, "أفقي 0..3 للاعب 1 يجب أن يفوز");
  assert.ok(last.room.state.winLine.length === 4, "خط الفوز يجب أن يكون 4 خلايا");
  assert.deepEqual(last.room.state.scores, [1, 0], "نقاط كونكت فور بعد الفوز");

  resetGameRoomsForTests();
  const id2 = createGameRoom("connect4", { jid: A, name: "أ" }).roomId;
  joinGameRoom(id2, { jid: B, name: "ب" });
  const cols = [[A, 6], [B, 5], [A, 5], [B, 6], [A, 6], [B, 5], [A, 5], [B, 6], [A, 6], [B, 5], [A, 5], [B, 6]];
  for (const [who, col] of cols) {
    const mv = applyRoomMove(id2, who, { col });
    assert.ok(mv.ok, `إسقاط في ${col} رُفض`);
  }
  const full = applyRoomMove(id2, A, { col: 6 });
  assert.equal(full.ok, false, "العمود الممتلئ يجب أن يُرفض");
  assert.match(full.error, /ممتلئ/, "رسالة العمود الممتلئ");

  resetGameRoomsForTests();
  const id3 = createGameRoom("connect4", { jid: A, name: "أ" }).roomId;
  joinGameRoom(id3, { jid: B, name: "ب" });
  const diag = [
    [A, 0], [B, 1], [A, 1], [B, 2], [A, 2], [B, 3], [A, 3], [B, 6],
    [A, 2], [B, 6], [A, 3], [B, 5], [A, 3],
  ];
  let lastDiag = null;
  for (const [who, col] of diag) {
    lastDiag = applyRoomMove(id3, who, { col });
    assert.ok(lastDiag.ok, `قطري ${col} رُفض`);
  }
  assert.equal(lastDiag.room.state.winner, 1, "قطر لاعب 1 يجب أن يفوز");
});

test("GR3) غرف حجر ورقة مقص — اختيارات مخفية ثم كشف وجولة تالية تلقائية", () => {
  resetGameRoomsForTests();
  const id = createGameRoom("rps", { jid: A, name: "أ" }).roomId;
  joinGameRoom(id, { jid: B, name: "ب" });
  assert.equal(roomSnapshot(id, A).room.status, "playing");

  const bad = applyRoomMove(id, A, { choice: "bomb" });
  assert.equal(bad.ok, false, "اختيار غير صالح يجب أن يُرفض");

  applyRoomMove(id, A, { choice: "rock" });
  const snapB = roomSnapshot(id, B).room.state;
  assert.equal(snapB.choices[0], null, "اختيار A يجب أن يكون مخفيًا عن B");
  assert.equal(snapB.myChoice, null, "B لم يختر بعد");
  assert.equal(applyRoomMove(id, A, { choice: "paper" }).ok, false, "تغيير الاختيار قبل النتيجة يجب أن يُرفض");

  const mv = applyRoomMove(id, B, { choice: "scissors" });
  assert.ok(mv.ok, "اكتمال الجولة فشل");
  assert.deepEqual(mv.room.state.result.choices, ["rock", "scissors"], "الكشف يجب أن يظهر الاختيارين");
  assert.equal(mv.room.state.result.winner, 0, "حجر يهزم مقص — الفائز A");
  assert.deepEqual(mv.room.state.scores, [1, 0], "نقاط RPS");
  assert.deepEqual(roomSnapshot(id, B).room.state.result.choices, ["rock", "scissors"], "الكشف يُرى للطرفين");

  const next = applyRoomMove(id, A, { choice: "paper" });
  assert.ok(next.ok, "جولة جديدة تلقائية فشلت");
  assert.equal(next.room.state.round, 2, "رقم الجولة لم يتقدم");
  assert.equal(next.room.state.result, null, "نتيجة الجولة السابقة لم تُمسح");
  assert.deepEqual(roomSnapshot(id, B).room.state.choices, [null, null], "الاختيارات لم تُصفَّر من منظور B");
  assert.equal(next.room.state.scores[0], 1, "النقاط التراكمية يجب أن تبقى");
});

test("GR4) الترافيا الجماعية — 8 لاعبين كحد أقصى، تتبع الأخطاء، لا تسريب جواب السؤال التالي، البنك سليم", () => {
  resetGameRoomsForTests();
  const made = createGameRoom("trivia", { jid: A, name: "مضيف" });
  assert.ok(made.ok, "فشل إنشاء غرفة ترافيا");
  assert.equal(made.room.status, "playing", "الترافيا تبدأ حتى لاعب واحد");
  const id = made.roomId;

  let joined = 0;
  for (let i = 0; i < ROOM_GAMES.trivia.maxPlayers - 1; i++) {
    const j = joinGameRoom(id, { jid: `p${i}@x.whatsapp.net`, name: `لاعب${i + 1}` });
    if (j.ok && !j.rejoined) joined++;
  }
  assert.equal(joined, 7, "يجب أن يكمل 8 لاعبين");
  const over = joinGameRoom(id, { jid: "extra@x.whatsapp.net", name: "زائد" });
  assert.equal(over.ok, false, "اللاعب التاسع يجب أن يُرفض");
  assert.match(over.error, /مكتملة/, "رسالة امتلاء الغرفة");

  const s0 = roomSnapshot(id, A).room.state;
  assert.equal(s0.qi, 0, "يجب أن يبدأ من السؤال الأول");
  assert.equal(s0.total, TRIVIA_ROUNDS, "عدد الجولات");
  assert.equal(s0.question.a, null, "جواب السؤال يجب أن يكون مخفيًا قبل الكشف");
  assert.equal(s0.finished, false);

  // الجواب مخفي قبل الكشف — نستكشفه بأربعة لاعبين (0..3) واحدٌ منهم صحيح حتمًا
  const s0b = roomSnapshot(id, A).room.state;
  const wrongBefore = [];
  let revealed = null;
  for (let guess = 0; guess < 4; guess++) {
    const jid = guess === 0 ? A : `p${guess - 1}@x.whatsapp.net`;
    const mv = applyRoomMove(id, jid, { answer: guess });
    assert.ok(mv.ok, `جواب ${guess} يجب أن يُقبل حركةً`);
    if (mv.room.state.revealed != null) { revealed = mv.room.state; break; }
    assert.equal(mv.correct, false, `يجب أن يُعلَم أن الجواب ${guess} خاطئ`);
    wrongBefore.push(mv.room.myIndex);
    assert.deepEqual(mv.room.state.wrong, wrongBefore, "الأخطاء تُسجَّل على أصحابها");
  }
  assert.ok(revealed, "أحد الأجوبة 0..3 يجب أن يكون صحيحًا");
  const correctIdx = revealed.revealed.correct;
  const revealedAnswer = revealed.revealed.answer;
  assert.equal(revealed.scores[correctIdx], TRIVIA_POINTS, "10 نقاط للإجابة الصحيحة");
  assert.equal(revealed.qi, 0, "الكشف يجب ألا يقدّم qi — وإلا تسرّب جواب السؤال التالي");
  assert.equal(revealed.question.a, revealedAnswer, "الجواب المكشوف يجب أن يكون لسؤال الكشف نفسه");
  assert.equal(applyRoomMove(id, B, { answer: 0 }).ok, false, "بعد الكشف لا تُقبل أجوبة حتى «التالي»");

  const nx = nextTriviaQuestion(id, A);
  assert.ok(nx.ok, "الانتقال للسؤال التالي فشل");
  assert.equal(nx.room.state.qi, 1, "qi لم يتقدم عند «التالي»");
  assert.equal(nx.room.state.question.a, null, "جواب السؤال التالي يجب أن يكون مخفيًا");
  assert.deepEqual(nx.room.state.wrong, [], "قائمة الأخطاء لم تُصفَّر");

  const nx2 = nextTriviaQuestion(id, A);
  assert.equal(nx2.ok, false, "«التالي» بدون كشف يجب أن يُرفض");

  assert.ok(TRIVIA_BANK.length >= 40, "بنك الأسئلة يجب أن يكون 40+ سؤالًا");
  for (const q2 of TRIVIA_BANK) {
    assert.equal(typeof q2.q, "string", "سؤال غير نصي");
    assert.equal(q2.c.length, 4, "كل سؤال يجب أن يكون له 4 اختيارات");
    assert.ok(Number.isInteger(q2.a) && q2.a >= 0 && q2.a <= 3, "فهرس الجواب غير صالح");
  }
});

test("GR5) تكامل handleGamesWebRequest — صفحات الألعاب الجديدة ومسارات /api/rooms بمصادقة", async () => {
  const savedProxy = process.env.SITE_PROXY;
  process.env.SITE_PROXY = "0";
  resetGameRoomsForTests();
  try {
    for (const g of ["connect4", "rps", "trivia"]) {
      assert.ok(WEB_GAMES[g], `اللعبة ${g} غير مسجلة في WEB_GAMES`);
      const res = await call("GET", `/games/${g}`);
      assert.equal(res.statusCode, 200, `صفحة ${g} لم تُقدَّم`);
      const html = String(res.body);
      assert.ok(html.includes('lang="ar" dir="rtl"'), `${g}: ليست عربية RTL`);
      assert.match(html, /<script src="\/ui\/musashi-ui\.js(\?v=[^"]+)?" defer><\/script>/, `${g}: الواجهة الموحدة مفقودة`);
      assert.ok(html.includes("typeof MusashiUI"), `${g}: خطافات MusashiUI غير محمية`);
      const filePath = path.join(WEBGAMES_DIR, WEB_GAMES[g].file);
      assert.ok(fs.existsSync(filePath), `ملف ${g} مفقود على القرص`);
    }

    const tokenA = signScopedWebToken({ u: A, c: "chat1@g.us", ttlMs: 3_600_000 , scope: "games"});
    const tokenB = signScopedWebToken({ u: B, c: "chat1@g.us", ttlMs: 3_600_000 , scope: "games"});

    let res = await call("POST", "/api/rooms", JSON.stringify({ op: "create", game: "xo", token: tokenA, name: "أحمد" }));
    assert.equal(res.statusCode, 200, "إنشاء غرفة عبر الـ API فشل");
    const roomId = JSON.parse(res.body).roomId;
    assert.ok(roomId.startsWith("r"), "معرّف الغرفة عبر الـ API");

    res = await call("POST", "/api/rooms", JSON.stringify({ op: "create", game: "notagame", token: tokenA }));
    assert.equal(res.statusCode, 400, "لعبة غرف غير معروفة يجب أن تُرفض");

    res = await call("POST", "/api/rooms", JSON.stringify({ op: "create", game: "xo", token: "invalid.token" }));
    assert.equal(res.statusCode, 401, "توكن فاسد يجب أن يُرفض");

    res = await call("POST", "/api/rooms", JSON.stringify({ op: "join", roomId, token: tokenB, name: "سالم" }));
    assert.equal(res.statusCode, 200, "انضمام عبر الـ API فشل");
    assert.equal(JSON.parse(res.body).room.status, "playing");

    res = await call("GET", "/api/rooms?game=xo");
    assert.equal(res.statusCode, 401, "اللوبي بلا توكن يُرفض (أكواد الغرف سرية)");
    res = await call("GET", `/api/rooms?game=xo&t=${encodeURIComponent(tokenA)}`);
    assert.equal(res.statusCode, 200, "قائمة الغرف فشلت");
    const lobby = JSON.parse(res.body).rooms;
    assert.ok(lobby.some((r) => r.id === roomId), "الغرفة غير ظاهرة في اللوبي");

    const seq = [[tokenA, 0], [tokenB, 3], [tokenA, 1], [tokenB, 4], [tokenA, 2]];
    for (const [token, pos] of seq) {
      res = await call("POST", "/api/rooms", JSON.stringify({ op: "move", roomId, token, move: { pos } }));
      assert.equal(res.statusCode, 200, `حركة ${pos} عبر الـ API رُفضت`);
    }
    assert.equal(JSON.parse(res.body).room.state.winner, "X", "فوز عبر الـ API");

    res = await call("GET", `/api/rooms/${roomId}?t=${encodeURIComponent(tokenA)}`);
    assert.equal(res.statusCode, 200, "لقطة الغرفة بمصادقة فشلت");
    assert.equal(JSON.parse(res.body).room.state.winner, "X");

    res = await call("GET", `/api/rooms/${roomId}`);
    assert.equal(res.statusCode, 401, "لقطة بدون توكن يجب أن تُرفض");

    res = await call("GET", `/api/rooms/r-missing?t=${encodeURIComponent(tokenA)}`);
    assert.equal(res.statusCode, 404, "غرفة غير موجودة عبر الـ API");

    res = await call("POST", "/api/rooms", JSON.stringify({ op: "bogus", roomId, token: tokenA }));
    assert.equal(res.statusCode, 400, "عملية غير معروفة يجب أن تُرفض");

    res = await call("POST", "/api/rooms", JSON.stringify({ op: "leave", roomId, token: tokenB }));
    assert.equal(res.statusCode, 200, "مغادرة عبر الـ API فشلت");
  } finally {
    if (savedProxy === undefined) delete process.env.SITE_PROXY;
    else process.env.SITE_PROXY = savedProxy;
  }
});
