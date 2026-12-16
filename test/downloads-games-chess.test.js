import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import {
  assertPublicUrl, isPrivateIp, safeDownload, DownloadQueue, pickFormat, detectSource,
} from "../lib/downloads/safeDownload.js";
import { SessionStore } from "../lib/games/sessionStore.js";
import {
  newSudoku, sudokuWon, newMemory, memoryFlip, new2048, move2048, wordGuess,
  newNumberGame, numberGuess, typingScore, rpsls, newMines, minesOpen,
  newSnake, snakeStep, rotatePiece, tetrisCollides, tetrisLock,
  newCheckers, checkersMoves, checkersPlay,
} from "../lib/games/arcade.js";
import {
  ChessClock, eloUpdate, detectOpening, PUZZLES, puzzleCheck, evaluateFen,
  toPgn, parsePgn, analyzeGame, tcCategory,
} from "../lib/chess/legend.js";
import {
  newChessGame, chessFromFen, chessFen, chessPlayMove, chessPlaySan, chessStatus,
  chessPerft, chessBestMove, chessEvaluate,
} from "../core/chessEngine.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "musashi-test-"));

/* ── التحميل ── */
test("SSRF: العناوين الخاصة مرفوضة", async () => {
  for (const ip of ["127.0.0.1", "10.0.0.5", "192.168.1.1", "172.16.0.1", "169.254.169.254", "::1", "fe80::1"])
    assert.equal(isPrivateIp(ip), true, ip);
  assert.equal(isPrivateIp("8.8.8.8"), false);
  await assert.rejects(assertPublicUrl("http://127.0.0.1/admin"), /داخلي/);
  await assert.rejects(assertPublicUrl("file:///etc/passwd"), /غير صالح/);
  await assert.rejects(
    assertPublicUrl("https://evil.example/x", { lookup: async () => [{ address: "10.1.2.3" }] }), /داخلي/);
  const ok = await assertPublicUrl("https://example.com/x", { lookup: async () => [{ address: "93.184.216.34" }] });
  assert.equal(ok.hostname, "example.com");
});

test("safeDownload: تنزيل محلي وهمي مع تقدم وحد حجم وإلغاء", async () => {
  const payload = Buffer.alloc(5000, 7);
  const server = http.createServer((req, res) => {
    if (req.url === "/big") { res.writeHead(200, { "content-type": "video/mp4", "content-length": 10_000_000 }); return res.end(payload); }
    if (req.url === "/html") { res.writeHead(200, { "content-type": "text/html" }); return res.end("<html>no</html>"); }
    res.writeHead(200, { "content-type": "video/mp4", "content-length": payload.length });
    res.end(payload);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const guard = { allowPrivate: true }; // خادم الاختبار المحلي فقط
  try {
    let progress = 0;
    const file = await safeDownload(`${base}/v.mp4`, { guard, destDir: tmp(), onProgress: (r) => { progress = r; } });
    assert.equal(file.size, 5000); assert.equal(progress, 5000);
    assert.equal(fs.statSync(file.filepath).size, 5000);
    await assert.rejects(safeDownload(`${base}/big`, { guard, destDir: tmp(), maxBytes: 1024 }), /أكبر من الحد/);
    await assert.rejects(safeDownload(`${base}/html`, { guard, destDir: tmp() }), /صفحة ويب/);
    const ctrl = new AbortController(); ctrl.abort();
    await assert.rejects(safeDownload(`${base}/v.mp4`, { guard, destDir: tmp(), signal: ctrl.signal }), /إلغاء/);
  } finally { server.closeAllConnections(); server.close(); }
});

test("طابور التحميل: حد التزامن والإلغاء", async () => {
  const q = new DownloadQueue(1);
  const order = [];
  const a = q.enqueue("a", async () => { await new Promise((r) => setTimeout(r, 30)); order.push("a"); });
  const b = q.enqueue("b", async () => { order.push("b"); });
  await Promise.all([a.promise, b.promise]);
  assert.deepEqual(order, ["a", "b"]);
  const c = q.enqueue("c", async (signal) => new Promise((_, rej) => signal.addEventListener("abort", () => rej(new Error("x")))));
  assert.equal(q.cancel("c"), true);
  await assert.rejects(c.promise);
});

test("اختيار الصيغة وكشف المصدر", () => {
  const formats = [
    { url: "a", height: 1080, size: 200_000_000 }, { url: "b", height: 720, size: 10_000_000 },
    { url: "c", height: 480, size: 5_000_000 }, { url: "d", audioOnly: true, ext: "mp3" },
  ];
  assert.equal(pickFormat(formats, { quality: "720" }).url, "b");
  assert.equal(pickFormat(formats, { kind: "audio" }).url, "d");
  assert.equal(detectSource("https://youtu.be/abc"), "youtube");
  assert.equal(detectSource("https://www.tiktok.com/@x/video/1"), "tiktok");
  assert.equal(detectSource("https://x.com/u/status/123"), "twitter");
  assert.equal(detectSource("https://example.com/a.mp4"), "direct");
  assert.equal(detectSource("https://example.com/page"), null);
});

/* ── الجلسات والنقاط ── */
test("جلسات دائمة ومنع نقلة مكررة ولوحة صدارة", () => {
  const file = path.join(tmp(), "sessions.json");
  const s1 = new SessionStore(file);
  s1.set("chess:chat", { fen: "x", sans: [] });
  assert.equal(s1.claimMove("chess:chat", "m1"), true);
  assert.equal(s1.claimMove("chess:chat", "m1"), false);
  const s2 = new SessionStore(file); // إعادة تشغيل وهمية
  assert.equal(s2.get("chess:chat").fen, "x");
  s2.addScore("a@s.whatsapp.net", "sudoku", 50, "أحمد");
  s2.addScore("b@s.whatsapp.net", "sudoku", 80, "سارة");
  assert.equal(s2.leaderboard()[0].name, "سارة");
  assert.equal(s2.leaderboard("sudoku")[1].points, 50);
});

/* ── الألعاب الجديدة ── */
test("سودوكو: حل وحيد وفوز", () => {
  const { puzzle, solution } = newSudoku("easy", () => 0.42);
  assert.equal(sudokuWon(solution, solution), true);
  assert.equal(sudokuWon(puzzle, solution), false);
  for (let r = 0; r < 9; r++) assert.deepEqual([...solution[r]].sort(), [1,2,3,4,5,6,7,8,9]);
});
test("ذاكرة و2048 وكلمة ورقم وكتابة وحجر موسع", () => {
  const mem = newMemory(4, () => 0.1);
  const first = mem.cards[0].icon;
  const mate = mem.cards.findIndex((c, i) => i > 0 && c.icon === first);
  assert.equal(memoryFlip(mem, 0, mate).match, true);
  const g = { grid: [[2,2,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0]], score: 0 };
  const res = move2048(g, "left", () => 0);
  assert.equal(res.gained, 4); assert.equal(g.grid[0][0], 4);
  assert.equal(wordGuess("ساموراي", "ساموراي").won, true);
  assert.equal(wordGuess("قمر", "قلم").marks.length > 0, true);
  const num = newNumberGame(100, () => 0.5);
  assert.equal(numberGuess(num, num.secret).won, true);
  assert.equal(typingScore("abc", "abc", 6).accuracy, 100);
  assert.equal(rpsls("سبوك", "حجر").result, "win");
  assert.equal(rpsls("حجر", "ورقة").result, "lose");
});
test("مينسويبر وثعبان وتتريس وداما", () => {
  const mines = newMines(4, 4, 0, () => 0.3);
  assert.equal(minesOpen(mines, 0, 0).won, true);
  const snake = newSnake(12, () => 0.9);
  snakeStep(snake, "right", () => 0.9);
  assert.equal(snake.over, false);
  assert.deepEqual(rotatePiece([[1,1,1,1]]), [[1],[1],[1],[1]]);
  const board = Array.from({ length: 4 }, () => Array(4).fill(0));
  board[3] = [1,1,1,0];
  assert.equal(tetrisCollides(board, [[1]], 0, 4), true);
  assert.equal(tetrisLock(board, [[1]], 3, 3), 1);
  const checkers = newCheckers();
  assert.ok(checkersMoves(checkers).length > 0);
  const mv = checkersMoves(checkers)[0];
  assert.equal(checkersPlay(checkers, mv.from, mv.to).ok, true);
  assert.equal(checkers.turn, "b");
});

/* ── الشطرنج: القواعد ── */
test("شطرنج: perft ونقلات قانونية فقط", () => {
  assert.equal(chessPerft(newChessGame(), 3), 8902);
  const s = newChessGame();
  assert.equal(chessPlayMove(s, { from: "e2", to: "e5" }).ok, false);
  assert.equal(chessPlayMove(s, { from: "e2", to: "e4" }).ok, true);
  assert.equal(chessPlayMove(s, { from: "e4", to: "e5" }).ok, false); // دور الأسود
});
test("شطرنج: تبييت وأسر بالتجاوز وترقية", () => {
  const s = chessFromFen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  assert.equal(chessPlayMove(s, { from: "e1", to: "g1" }).san, "O-O");
  const ep = newChessGame();
  for (const san of ["e4", "a6", "e5", "d5"]) assert.equal(chessPlaySan(ep, san).ok, true, san);
  assert.equal(chessPlayMove(ep, { from: "e5", to: "d6" }).ok, true);
  assert.match(chessFen(ep), /p2P4/);
  const promo = chessFromFen("8/P7/8/8/8/8/k6K/8 w - - 0 1");
  assert.equal(chessPlayMove(promo, { from: "a7", to: "a8", promo: "n" }).san, "a8=N");
});
test("شطرنج: كش مات وجمود وتعادل وخمسون نقلة", () => {
  const mate = newChessGame();
  for (const san of ["f3", "e5", "g4"]) chessPlaySan(mate, san);
  const last = chessPlaySan(mate, "Qh4#");
  assert.equal(last.status.reason, "checkmate");
  const stale = chessFromFen("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
  assert.equal(chessStatus(stale).reason, "stalemate");
  const bare = chessFromFen("8/8/4k3/8/8/3K4/8/8 w - - 0 1");
  assert.equal(chessStatus(bare).reason, "material");
  const fifty = chessFromFen("8/8/4k3/8/8/3K4/8/6R1 w - - 99 60");
  chessPlayMove(fifty, { from: "g1", to: "g2" });
  assert.equal(chessStatus(fifty).reason, "fifty");
  // نصف النقلات يُصفَّر بحركة بيدق (إصلاح الخطأ القديم)
  const pawn = chessFromFen("8/8/4k3/8/8/3K4/4P3/8 w - - 50 40");
  chessPlayMove(pawn, { from: "e2", to: "e3" });
  assert.match(chessFen(pawn), / 0 /);
  assert.equal(chessFromFen("8/8/8/8/8/8/8/8 w - - 0 1"), null); // بلا ملوك
});
test("شطرنج: محرك وتقييم وافتتاحية وألغاز وPGN وElo وساعة", () => {
  const s = newChessGame();
  const bm = chessBestMove(s, 5, { budgetMs: 800 });
  assert.ok(bm.from && bm.to);
  assert.equal(typeof chessEvaluate(s), "number");
  assert.equal(detectOpening(["e4", "c5"]).ar, "الدفاع الصقلي");
  assert.ok(PUZZLES.every((p) => chessFromFen(p.fen)));
  assert.equal(puzzleCheck(PUZZLES[0], PUZZLES[0].solution), true);
  assert.deepEqual(parsePgn(toPgn(["e4", "e5", "Nf3"])), ["e4", "e5", "Nf3"]);
  assert.ok(eloUpdate(800, 800, 1) > 800);
  assert.equal(tcCategory(600000, 5000), "rapid");
  let now = 0;
  const clock = new ChessClock("blitz", now);
  now += 10_000; assert.equal(clock.press(now), null);
  assert.equal(clock.remaining.w, 180_000 - 10_000 + 2_000);
  assert.ok(evaluateFen(chessFen(newChessGame())) === 0);
});
test("تحليل مباراة بمحرك محقون", () => {
  const engine = {
    newGame: newChessGame, fromFen: chessFromFen, fen: chessFen,
    bestMove: (st) => chessBestMove(st, 2, { budgetMs: 300 }),
    playSan: chessPlaySan,
  };
  const report = analyzeGame(engine, ["e4", "e5", "Qh5", "Nc6"], { level: 2 });
  assert.equal(report.rows.length, 4);
  assert.ok(report.accuracy.w >= 0 && report.accuracy.w <= 100);
});
