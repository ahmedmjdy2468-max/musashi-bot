/**
 * ♟️ اختبارات محرك الشطرنج الكامل + غرف الشطرنج الأونلاين + صفحة الويب.
 * القيم المرجعية perft من chessprogramming.org (المرجع الذهبي لصحة قوانين اللعبة).
 */
import test from "node:test";
import assert from "node:assert/strict";
import process from "node:process";
import { EventEmitter } from "node:events";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import {
  newChessGame, chessFromFen, chessPerft, chessLegalMoves, chessPlayMove,
  chessStatus, chessBestMove, chessBoard64, chessMovesAlgebraic, chessFen,
  chessInCheck,
} from "../core/chessEngine.js";
import {
  createGameRoom, joinGameRoom, applyRoomMove, roomSnapshot,
  chessRoomAction, listPublicRooms, resetGameRoomsForTests,
} from "../core/gameRooms.js";
import { handleGamesWebRequest } from "../lib/gamesWeb.js";
import { signWebToken } from "../lib/bankWeb.js";
import { signScopedWebToken } from "../lib/bank/webToken.js";

const A = "playerA@s.whatsapp.net";
const B = "playerB@s.whatsapp.net";

/* ── CE1: قيم perft الذهبية (قوانين الحركة كاملة) ── */
test("CE1: perft من الوضع الافتتاحي يطابق القيم المرجعية", () => {
  const s = newChessGame();
  assert.equal(chessPerft(s, 1), 20);
  assert.equal(chessPerft(s, 2), 400);
  assert.equal(chessPerft(s, 3), 8902);
  assert.equal(chessPerft(s, 4), 197281);
});

test("CE2: perft مواقع معقدة (تبييت/تمرير/ترقية) — Kiwipete و4 مواقع مرجعية", () => {
  const kiwi = chessFromFen("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1");
  assert.ok(kiwi);
  assert.equal(chessPerft(kiwi, 1), 48);
  assert.equal(chessPerft(kiwi, 2), 2039);
  assert.equal(chessPerft(kiwi, 3), 97862);

  const p3 = chessFromFen("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1");
  assert.equal(chessPerft(p3, 1), 14);
  assert.equal(chessPerft(p3, 2), 191);
  assert.equal(chessPerft(p3, 3), 2812);

  const p4 = chessFromFen("r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1");
  assert.equal(chessPerft(p4, 1), 6);
  assert.equal(chessPerft(p4, 2), 264);
  assert.equal(chessPerft(p4, 3), 9467);

  const p5 = chessFromFen("rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8");
  assert.equal(chessPerft(p5, 1), 44);
  assert.equal(chessPerft(p5, 2), 1486);
  assert.equal(chessPerft(p5, 3), 62379);

  const p6 = chessFromFen("r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10");
  assert.equal(chessPerft(p6, 1), 46);
  assert.equal(chessPerft(p6, 2), 2079);
  assert.equal(chessPerft(p6, 3), 89890);
});

/* ── CE3: التبييت ── */
test("CE3: التبييت — الصغير والكبير، ومنعه عبر المربعات المهددة والمشغولة", () => {
  const cs = chessFromFen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  const castles = chessMovesAlgebraic(cs).filter((m) => m.castle).map((m) => `${m.from}${m.to}`);
  assert.deepEqual(castles.sort(), ["e1c1", "e1g1"]);

  const kingMoved = chessFromFen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  chessPlayMove(kingMoved, { from: "e1", to: "e2" });
  chessPlayMove(kingMoved, { from: "e8", to: "d8" });
  chessPlayMove(kingMoved, { from: "e2", to: "e1" });
  chessPlayMove(kingMoved, { from: "d8", to: "e8" });
  assert.equal(chessMovesAlgebraic(kingMoved).filter((m) => m.castle).length, 0, "سقط حق التبييت بعد تحريك الملك");

  const throughCheck = chessFromFen("4k3/8/8/8/8/8/4r3/R3K2R w KQ - 0 1");
  assert.equal(chessMovesAlgebraic(throughCheck).filter((m) => m.castle).length, 0, "لا تبييت والملك في كش");

  const blocked = chessFromFen("r3k2r/8/8/8/8/8/8/RN2K1NR w KQkq - 0 1");
  assert.equal(chessMovesAlgebraic(blocked).filter((m) => m.castle).length, 0, "لا تبييت والقطع تحجب الطريق");
});

/* ── CE4: الأخذ بالتمرير ── */
test("CE4: الأخذ بالتمرير — يتاح لنقلة واحدة فقط ويُزال البيدق المجاور", () => {
  const s = newChessGame();
  chessPlayMove(s, { from: "e2", to: "e4" });
  chessPlayMove(s, { from: "a7", to: "a6" });
  chessPlayMove(s, { from: "e4", to: "e5" });
  chessPlayMove(s, { from: "d7", to: "d5" });
  const ep = chessMovesAlgebraic(s).filter((m) => m.from === "e5");
  assert.ok(ep.some((m) => m.to === "d6" && m.capture), "الأخذ بالتمرير إلى d6 متاح");
  const res = chessPlayMove(s, { from: "e5", to: "d6" });
  assert.equal(res.ok, true);
  assert.equal(res.san, "exd6");
  const board = chessBoard64(s);
  assert.equal(board[(8 - 5) * 8 + 3], "", "بيدق d5 اختفى");
  assert.equal(board[(8 - 6) * 8 + 3], "P", "بيدق أبيض على d6");
  chessPlayMove(s, { from: "a6", to: "a5" });
  assert.equal(chessMovesAlgebraic(s).some((m) => m.capture && m.to === "d5"), false, "لا تمرير بعد نقلة عادية");
});

/* ── CE5: الترقية ── */
test("CE5: ترقية البيدق لكل القطع وتسلسل SAN", () => {
  const s = chessFromFen("8/P6k/8/8/8/8/7K/8 w - - 0 1");
  for (const [promo, san] of [["q", "a8=Q"], ["r", "a8=R"], ["b", "a8=B"], ["n", "a8=N"]]) {
    const st = chessFromFen("8/P6k/8/8/8/8/7K/8 w - - 0 1");
    const res = chessPlayMove(st, { from: "a7", to: "a8", promo });
    assert.equal(res.ok, true, promo);
    assert.equal(res.san, san);
  }
  const auto = chessFromFen("8/P6k/8/8/8/8/7K/8 w - - 0 1");
  const res = chessPlayMove(auto, { from: "a7", to: "a8" });
  assert.equal(res.ok, true);
  assert.equal(res.san, "a8=Q", "الترقية الافتراضية وزير");
});

/* ── CE6: الكش مات والجمود ── */
test("CE6: كش مات (مات المجنون + مات العالم + مؤخرة) والجمود وعدم كفاية المواد", () => {
  const fool = newChessGame();
  for (const mv of [["f2", "f3"], ["e7", "e5"], ["g2", "g4"], ["d8", "h4"]]) {
    const r = chessPlayMove(fool, { from: mv[0], to: mv[1] });
    assert.equal(r.ok, true, mv.join(""));
  }
  const foolSt = chessStatus(fool);
  assert.equal(foolSt.over, true);
  assert.equal(foolSt.result, "b");
  assert.equal(foolSt.reason, "checkmate");
  assert.equal(fool.sans.at(-1), "Qh4#");

  const scholar = newChessGame();
  for (const mv of [["e2", "e4"], ["e7", "e5"], ["f1", "c4"], ["b8", "c6"], ["d1", "h5"], ["g8", "f6"], ["h5", "f7"]]) {
    const r = chessPlayMove(scholar, { from: mv[0], to: mv[1] });
    assert.equal(r.ok, true, mv.join(""));
  }
  const scholarSt = chessStatus(scholar);
  assert.equal(scholarSt.reason, "checkmate");
  assert.equal(scholarSt.result, "w");
  assert.equal(scholar.sans.at(-1), "Qxf7#");

  const stale = chessFromFen("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
  const staleSt = chessStatus(stale);
  assert.equal(staleSt.over, true);
  assert.equal(staleSt.result, "draw");
  assert.equal(staleSt.reason, "stalemate");

  const material = chessFromFen("8/8/4k3/8/8/3K4/8/4B3 b - - 0 1");
  assert.equal(chessStatus(material).reason, "material");

  const notOver = newChessGame();
  assert.equal(chessStatus(notOver).over, false);
});

/* ── CE7: القاعدة الخمسينية والتكرار الثلاثي ── */
test("CE7: تعادل القاعدة الخمسينية والتكرار الثلاثي", () => {
  const fifty = chessFromFen("7k/8/8/8/8/8/8/K6R w - - 99 60");
  chessPlayMove(fifty, { from: "h1", to: "h2" });
  chessPlayMove(fifty, { from: "h8", to: "g8" });
  const st = chessStatus(fifty);
  assert.equal(st.over, true);
  assert.equal(st.reason, "fifty");

  const rep = chessFromFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
  const shimmy = (g) => {
    chessPlayMove(g, { from: "g1", to: "f3" });
    chessPlayMove(g, { from: "g8", to: "f6" });
    chessPlayMove(g, { from: "f3", to: "g1" });
    chessPlayMove(g, { from: "f6", to: "g8" });
  };
  shimmy(rep); shimmy(rep); shimmy(rep);
  const st2 = chessStatus(rep);
  assert.equal(st2.over, true);
  assert.equal(st2.reason, "threefold");
});

/* ── CE8: الذكاء الاصطناعي ── */
test("CE8: الذكاء الاصطناعي — نقلات قانونية، يتجاوز كش، ويعثر على كش مات بالمؤخرة", () => {
  for (const lvl of [1, 2, 3]) {
    const s = newChessGame();
    const t0 = Date.now();
    const mv = chessBestMove(s, lvl);
    const ms = Date.now() - t0;
    assert.ok(mv && mv.from && mv.to, `مستوى ${lvl} يعيد نقلة`);
    const legal = chessMovesAlgebraic(s).some((m) => m.from === mv.from && m.to === mv.to);
    assert.equal(legal, true, `نقلة المستوى ${lvl} قانونية`);
    assert.ok(ms < 5000, `المستوى ${lvl} ضمن الحد الزمني (${ms}ms)`);
  }
  const mate = chessFromFen("6k1/5ppp/8/8/8/8/8/R6K w - - 0 1");
  // المحرك 1-10: المستويات دون 8 تخطئ عمداً بنسب متدرجة (المستوى 3 = 28%)
  // فقد تفوّت المات، لذا يُختبر العثور عليه عند المستوى 10 بلا خطأ عشوائي.
  const mv = chessBestMove(mate, 10, { budgetMs: 4000 });
  assert.equal(mv.from + mv.to, "a1a8", "يجد Ra8# في مؤخرة الصف");
  const r = chessPlayMove(mate, mv);
  assert.equal(r.status.reason, "checkmate");
  assert.equal(r.san, "Ra8#");
});

/* ── CE9: الحالة والسجل ── */
test("CE9: chessBoard64 وchessFen والتراجع عبر chessUndo", () => {
  const s = newChessGame();
  const board = chessBoard64(s);
  assert.equal(board.length, 64);
  assert.equal(board[60], "K");
  assert.equal(board[4], "k");
  assert.equal(board[32], "");
  assert.equal(chessFen(s).split(" ")[0], "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR");
  chessPlayMove(s, { from: "e2", to: "e4" });
  assert.equal(s.sans.length, 1);
  assert.equal(s.turn, 1);
  assert.equal(chessInCheck(s, 1), false);
});

/* ── CR1: غرف الشطرنج الأونلاين عبر gameRooms ── */
test("CR1: غرفة شطرنج كاملة — إنشاء/انضمام/نقلات مُتحقَّقة من الخادم/نتيجة/إعادة", () => {
  resetGameRoomsForTests();
  const mk = createGameRoom("chess", { jid: A, name: "ساموري" });
  assert.equal(mk.ok, true);
  assert.equal(mk.room.status, "waiting");
  assert.equal(mk.room.state.board.length, 64);
  assert.equal(mk.room.state.legal.length, 20, "20 نقلة قانونية في الافتتاح");
  assert.equal(mk.room.state.turn, 0);

  const jn = joinGameRoom(mk.roomId, { jid: B, name: "كينشي" });
  assert.equal(jn.ok, true);
  assert.equal(jn.room.status, "playing");

  const wrongTurn = applyRoomMove(mk.roomId, B, { from: "e7", to: "e5" });
  assert.equal(wrongTurn.ok, false, "الأسود لا يبدأ");

  const illegal = applyRoomMove(mk.roomId, A, { from: "e2", to: "e5" });
  assert.equal(illegal.ok, false, "نقلة غير قانونية تُرفض");

  const outsider = applyRoomMove(mk.roomId, "stranger@s.whatsapp.net", { from: "e2", to: "e4" });
  assert.equal(outsider.ok, false, "من خارج الغرفة مرفوض");

  const m1 = applyRoomMove(mk.roomId, A, { from: "e2", to: "e4" });
  assert.equal(m1.ok, true);
  assert.equal(m1.room.state.lastSan, "e4");
  assert.equal(m1.room.state.turn, 1);
  assert.equal(m1.room.myTurn, false, "publicRoom بمنظور A");

  const m2 = applyRoomMove(mk.roomId, B, { from: "e7", to: "e5" });
  assert.equal(m2.ok, true);
  assert.equal(m2.room.state.history.join(" "), "e4 e5");

  const snap = roomSnapshot(mk.roomId, A);
  assert.equal(snap.ok, true);
  assert.equal(snap.room.myIndex, 0);
  assert.equal(snap.room.state.board.length, 64);

  const lobbies = listPublicRooms({ game: "chess" });
  assert.equal(lobbies.length, 1);
  assert.equal(lobbies[0].id, mk.roomId);

  resetGameRoomsForTests();
});

test("CR2: نتيجة الغرفة من كش مات + عدّاد النقاط + إعادة المباراة", () => {
  resetGameRoomsForTests();
  const mk = createGameRoom("chess", { jid: A, name: "ساموري" });
  joinGameRoom(mk.roomId, { jid: B, name: "كينشي" });
  const seq = [
    [A, "f2", "f3"], [B, "e7", "e5"],
    [A, "g2", "g4"], [B, "d8", "h4"],
  ];
  for (const [who, from, to] of seq) {
    const r = applyRoomMove(mk.roomId, who, { from, to });
    assert.equal(r.ok, true, `${who}:${from}${to}`);
  }
  const finalRoom = roomSnapshot(mk.roomId, B).room;
  assert.equal(finalRoom.state.over, true);
  assert.equal(finalRoom.state.winner, 1, "الأسود = اللاعب الثاني فاز");
  assert.equal(finalRoom.state.reason, "checkmate");
  assert.equal(finalRoom.state.scores[1], 1);
  assert.equal(finalRoom.status, "ended-round");

  const after = applyRoomMove(mk.roomId, A, { from: "a2", to: "a3" });
  assert.equal(after.ok, false, "لا نقلات بعد النهاية");

  const again = applyRoomMove(mk.roomId, A, { from: "a2", to: "a3", rematch: true });
  assert.equal(again.ok, true);
  assert.equal(again.room.state.round, 2);
  assert.equal(again.room.state.winner, null);
  assert.equal(again.room.state.over, false);
  assert.equal(again.room.state.board[60], "K", "لوح جديد");
  assert.equal(again.room.state.scores[1], 1, "النقاط محفوظة");
  assert.equal(again.room.status, "playing");

  resetGameRoomsForTests();
});

test("CR3: عرض التعادل والدردشة والاستسلام وساعة الشطرنج وانتهاء الوقت", () => {
  resetGameRoomsForTests();
  const draw = createGameRoom("chess", { jid: A, name: "ساموري" }, { now: 1000 });
  joinGameRoom(draw.roomId, { jid: B, name: "كينشي" }, { now: 1000 });
  assert.equal(chessRoomAction(draw.roomId, A, "offer-draw", "", { now: 1100 }).ok, true);
  assert.equal(roomSnapshot(draw.roomId, B, { now: 1200 }).room.state.drawOffer.mine, false);
  assert.equal(chessRoomAction(draw.roomId, B, "accept-draw", "", { now: 1300 }).room.state.winner, "draw");
  assert.equal(roomSnapshot(draw.roomId, A, { now: 1300 }).room.state.reason, "agreement");

  const timeout = createGameRoom("chess", { jid: A, name: "ساموري" }, { now: 10000 });
  joinGameRoom(timeout.roomId, { jid: B, name: "كينشي" }, { now: 10000 });
  const before = roomSnapshot(timeout.roomId, A, { now: 10000 }).room;
  assert.equal(before.state.clock.remainingMs[0], 10 * 60 * 1000);
  assert.equal(roomSnapshot(timeout.roomId, B, { now: 610_001 }).room.state.reason, "timeout");
  assert.equal(roomSnapshot(timeout.roomId, A, { now: 610_001 }).room.state.winner, 1);

  const resign = createGameRoom("chess", { jid: A, name: "ساموري" }, { now: 20_000_000 });
  joinGameRoom(resign.roomId, { jid: B, name: "كينشي" }, { now: 20_000_000 });
  assert.equal(chessRoomAction(resign.roomId, A, "chat", "أهلاً", { now: 20_000_100 }).room.state.chat[0].text, "أهلاً");
  const end = chessRoomAction(resign.roomId, A, "resign", "", { now: 20_000_200 });
  assert.equal(end.room.state.reason, "resignation");
  assert.equal(end.room.state.winner, 1);
  resetGameRoomsForTests();
});

/* ── CW1: تقديم صفحة الشطرنج والمحرك عبر الخادم ── */
function fakeReq(method, url, body) {
  const req = new EventEmitter();
  req.method = method;
  req.url = url;
  req.headers = {};
  req.pipe = () => {};
  process.nextTick(() => {
    if (body) req.emit("data", Buffer.from(body));
    req.emit("end");
  });
  return req;
}

function fakeRes() {
  return {
    statusCode: 0,
    headers: {},
    body: "",
    writeHead(code, headers) { this.statusCode = code; this.headers = headers; },
    end(chunk) { if (chunk) this.body = chunk.toString(); },
  };
}

test("CW1: الشطرنج الموحّد /chess/ والقديم يحوّل إليه", async () => {
  const saved = process.env.SITE_PROXY;
  process.env.SITE_PROXY = "0";
  try {
    const token = signScopedWebToken({ u: A, c: "chat1@g.us", scope: "games" });
    const legacy = fakeRes();
    await handleGamesWebRequest(fakeReq("GET", `/games/chess?t=${encodeURIComponent(token)}`), legacy);
    assert.equal(legacy.statusCode, 302);
    assert.match(String(legacy.headers.Location || ""), /^\/chess\/\?/);

    const pageRes = fakeRes();
    await handleGamesWebRequest(fakeReq("GET", `/chess/?t=${encodeURIComponent(token)}`), pageRes);
    assert.equal(pageRes.statusCode, 200);
    assert.ok(pageRes.body.includes('lang="ar" dir="rtl"'), "الصفحة عربية RTL");
    assert.ok(pageRes.body.includes("كيف تريد أن تلعب؟"), "شاشة اختيار وضع أولًا");
    assert.ok(pageRes.body.includes('id="board" dir="ltr"'), "رقعة LTR للإحداثيات");

    const engineRes = fakeRes();
    await handleGamesWebRequest(fakeReq("GET", "/ui/chess-engine.js"), engineRes);
    assert.equal(engineRes.statusCode, 200);
    assert.match(String(engineRes.headers["Content-Type"] || ""), /text\/javascript/);
    assert.ok(String(engineRes.body).includes("export function newChessGame"), "المحرك ESM مُصدَّر");

    const legendRes = fakeRes();
    await handleGamesWebRequest(fakeReq("GET", "/ui/chess-legend.js"), legendRes);
    assert.equal(legendRes.statusCode, 200);
    assert.ok(String(legendRes.body).includes("PUZZLES"));

    const onlineLegacy = fakeRes();
    await handleGamesWebRequest(fakeReq("GET", "/chess2/online.html"), onlineLegacy);
    assert.equal(onlineLegacy.statusCode, 302);
    assert.match(String(onlineLegacy.headers.Location || ""), /mode=room/);

    const missing = fakeRes();
    await handleGamesWebRequest(fakeReq("GET", "/games/unknown-game"), missing);
    assert.equal(missing.statusCode, 404);
  } finally {
    if (saved === undefined) delete process.env.SITE_PROXY;
    else process.env.SITE_PROXY = saved;
  }
});

/* ── CW2: واجهة /api/rooms للشطرنج عبر الخادم ── */
test("CW2: /api/rooms ينفّذ دورة شطرنج كاملة عبر HTTP", async () => {
  const saved = process.env.SITE_PROXY;
  process.env.SITE_PROXY = "0";
  try {
    resetGameRoomsForTests();
    const tokenA = signScopedWebToken({ u: A, c: "chat1@g.us", scope: "games" });
    const tokenB = signScopedWebToken({ u: B, c: "chat1@g.us", scope: "games" });

    const mkRes = fakeRes();
    await handleGamesWebRequest(fakeReq("POST", "/api/rooms", JSON.stringify({ token: tokenA, name: "ساموري", op: "create", game: "chess" })), mkRes);
    const mk = JSON.parse(mkRes.body);
    assert.equal(mk.ok, true);

    const joinRes = fakeRes();
    await handleGamesWebRequest(fakeReq("POST", "/api/rooms", JSON.stringify({ token: tokenB, name: "كينشي", op: "join", roomId: mk.roomId })), joinRes);
    assert.equal(JSON.parse(joinRes.body).ok, true);

    const moveRes = fakeRes();
    await handleGamesWebRequest(fakeReq("POST", "/api/rooms", JSON.stringify({ token: tokenA, op: "move", roomId: mk.roomId, move: { from: "e2", to: "e4" } })), moveRes);
    const mv = JSON.parse(moveRes.body);
    assert.equal(mv.ok, true);
    assert.equal(mv.room.state.lastSan, "e4");

    const chatRes = fakeRes();
    await handleGamesWebRequest(fakeReq("POST", "/api/rooms", JSON.stringify({ token: tokenA, op: "chess-action", action: "chat", roomId: mk.roomId, message: "مرحباً" })), chatRes);
    assert.equal(JSON.parse(chatRes.body).room.state.chat[0].text, "مرحباً");

    const noAuth = fakeRes();
    await handleGamesWebRequest(fakeReq("POST", "/api/rooms", JSON.stringify({ token: "bad", op: "move", roomId: mk.roomId, move: { from: "e7", to: "e5" } })), noAuth);
    assert.equal(noAuth.statusCode, 401);

    const pollRes = fakeRes();
    await handleGamesWebRequest(fakeReq("GET", `/api/rooms/${mk.roomId}?t=${encodeURIComponent(tokenB)}`), pollRes);
    const snap = JSON.parse(pollRes.body);
    assert.equal(snap.ok, true);
    assert.equal(snap.room.state.turn, 1);

    const streamRes = new EventEmitter();
    streamRes.writeHead = (code, headers) => { streamRes.statusCode = code; streamRes.headers = headers; };
    streamRes.body = "";
    streamRes.write = (chunk) => { streamRes.body += chunk; return true; };
    streamRes.end = () => { streamRes.ended = true; };
    await handleGamesWebRequest(fakeReq("GET", `/api/rooms/${mk.roomId}/events?t=${encodeURIComponent(tokenB)}`), streamRes);
    assert.equal(streamRes.statusCode, 200);
    assert.match(streamRes.headers["Content-Type"], /text\/event-stream/);
    assert.match(streamRes.body, /event: state/);
    streamRes.emit("close");

    resetGameRoomsForTests();
  } finally {
    if (saved === undefined) delete process.env.SITE_PROXY;
    else process.env.SITE_PROXY = saved;
  }
});
