/**
 * تدقيق الشطرنج 2026-12-18 — انحدارات:
 * ساعة تزيد كل نقلة، ألغاز قليلة تتكرر، مواد غير كافية خاطئة،
 * FEN مستورَد يسمح بأسر بالتجاوز/أسر ملك، ومهلة بحث المحرك.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { LocalClock, TIME_CONTROLS, nextPuzzle } from "../lib/webgames/chess-unified/chess-ui-core.js";
import { PUZZLES, ChessClock } from "../lib/chess/legend.js";
import {
  newChessGame, chessFromFen, chessFen, chessPlayMove, chessStatus, chessBestMove,
} from "../core/chessEngine.js";
import { createGameRoom, joinGameRoom, applyRoomMove, resetGameRoomsForTests } from "../core/gameRooms.js";
import { recordChessResult, getChessProfile, resetChessProfilesForTests } from "../core/chessProfile.js";

const read = (p) => readFileSync(path.join(process.cwd(), p), "utf8");

test("CK1) الساعة تنقص أثناء التفكير والزيادة بعد النقلة فقط وبسقف البداية (bullet/blitz/rapid)", () => {
  for (const [tcId, base, inc] of [["bullet2", 120_000, 1_000], ["blitz3", 180_000, 2_000], ["rapid10", 600_000, 5_000], ["rapid15", 900_000, 10_000]]) {
    const clock = new LocalClock(tcId, 0);
    // أثناء التفكير: نقصان فقط، لا زيادة، وساعة الخصم لا تتحرك
    assert.equal(clock.snapshot(3_000)[0], base - 3_000, `${tcId}: نقصان أثناء التفكير`);
    assert.equal(clock.snapshot(3_000)[1], base, `${tcId}: الخصم ثابت`);
    assert.equal(clock.remaining[0], base, `${tcId}: snapshot لا يغيّر الحالة`);
    // نقلة سريعة (ثانية): لا تتجاوز زمن البداية أبدًا
    assert.equal(clock.press(1_000), null);
    assert.equal(clock.remaining[0], base, `${tcId}: سقف البداية لا ${base - 1_000 + inc}`);
    assert.equal(clock.remaining[1], base, `${tcId}: لا زيادة للخصم`);
    // دور الأسود: ينقص منه وحده، وبعد نقلة بطيئة الزيادة جزئية فقط
    assert.equal(clock.snapshot(1_000 + inc + 4_000)[1], base - inc - 4_000);
    assert.equal(clock.press(1_000 + inc + 4_000), null);
    assert.equal(clock.remaining[1], base - 4_000, `${tcId}: خصم ثم زيادة مرة واحدة`);
    assert.equal(clock.remaining[0], base, `${tcId}: الأبيض لا يتأثر بدور الأسود`);
  }
  // بلا زيادة: نقصان صافٍ
  const bullet = new LocalClock("bullet1", 0);
  bullet.press(5_000);
  assert.equal(bullet.remaining[0], 55_000);
  // سقوط العلم لا يُنقذه increment
  const flag = new LocalClock("rapid10", 0);
  assert.equal(flag.press(600_001), 0);
  assert.equal(flag.remaining[0], 0);
  // اختلاف ساعة الجهاز (زمن سالب) لا يزيد الوقت
  const skew = new LocalClock("blitz3", 10_000);
  assert.equal(skew.snapshot(5_000)[0], 180_000);
  skew.press(5_000);
  assert.equal(skew.remaining[0], 180_000);
});

test("CK2) ChessClock (legend) نفس القاعدة: tick بلا زيادة وpress بسقف", () => {
  const clock = new ChessClock("rapid", 0); // 10+5
  assert.equal(clock.snapshot(2_000).w, 598_000);
  assert.equal(clock.tick(2_000), null);
  assert.equal(clock.remaining.w, 598_000, "tick خصم فقط");
  assert.equal(clock.press(3_000), null);
  assert.equal(clock.remaining.w, 600_000, "سقف البداية");
  assert.equal(clock.remaining.b, 600_000);
  clock.press(3_000 + 20_000);
  assert.equal(clock.remaining.b, 585_000, "600-20+5");
});

test("CK3) ساعة الغرفة على الخادم: خصم + زيادة بسقف، والخصم لا يزيد", () => {
  resetGameRoomsForTests();
  const made = createGameRoom("chess", { jid: "1@s.whatsapp.net", name: "A", chessTc: "rapid10" }, { now: 0 });
  joinGameRoom(made.roomId, { jid: "2@s.whatsapp.net", name: "B" }, { now: 0 });
  // نقلة بيضاء سريعة بعد ثانية: 600-1+5 كان 604 — الآن سقف 600
  const m1 = applyRoomMove(made.roomId, "1@s.whatsapp.net", { from: "e2", to: "e4" }, { now: 1_000 });
  assert.equal(m1.ok, true);
  assert.deepEqual(m1.room.state.clock.remainingMs, [600_000, 600_000]);
  // أسود يفكر 20 ثانية ثم ينقل: 600-20+5=585، والأبيض ثابت
  const m2 = applyRoomMove(made.roomId, "2@s.whatsapp.net", { from: "e7", to: "e5" }, { now: 21_000 });
  assert.deepEqual(m2.room.state.clock.remainingMs, [600_000, 585_000]);
  resetGameRoomsForTests();
});

test("CK4) التراجع لا يعيد الساعة كاملة وعرض الغرفة لا يزيد باختلاف الساعات", () => {
  const app = read("lib/webgames/chess-unified/app.js");
  assert.ok(!app.includes("L.clock = new LocalClock(S.tcId); L.clock.turn = L.state.turn;\n  renderLocal();"),
    "لا ساعة جديدة كاملة عند التراجع");
  assert.match(app, /L\.clock\.remaining = L\.clock\.snapshot\(\)/, "حفظ المتبقي عند التراجع");
  assert.match(app, /Math\.min\(base, base - Math\.max\(0, Date\.now\(\) - st\.clock\.runningSince\)\)/,
    "عرض ساعة الغرفة مسقوف بالمتبقي المرسل");
  assert.match(app, /verdict\.type !== "wrong"\) L\.clock\.press\(\)/,
    "لا ضغط ساعة على نقلة لغز خاطئة");
});

test("PZ-A) بنك ألغاز واسع: 40+ لغزًا فريدًا بمات في نقلة ونقلتين وللأسود أيضًا", () => {
  assert.ok(PUZZLES.length >= 40, `العدد ${PUZZLES.length}`);
  assert.equal(new Set(PUZZLES.map((p) => p.id)).size, PUZZLES.length);
  assert.equal(new Set(PUZZLES.map((p) => p.fen)).size, PUZZLES.length, "أوضاع فريدة");
  assert.ok(PUZZLES.filter((p) => p.solution.length === 1).length >= 20);
  assert.ok(PUZZLES.filter((p) => p.solution.length === 3).length >= 8);
  assert.ok(PUZZLES.filter((p) => p.fen.split(" ")[1] === "b").length >= 8, "ألغاز أسود يلعب");
});

test("PZ-B) التالي عشوائي بلا تكرار فوري ولا من آخر 12 لغزًا", () => {
  // دورة كاملة باختيار حتمي متناوب: لا يتكرر لغز قبل استنفاد البنك تقريبًا
  let recent = [];
  let current = null;
  const seen = [];
  let seed = 42;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 30; i++) {
    const p = nextPuzzle(PUZZLES, current, rand, recent);
    assert.notEqual(p.id, current, "لا تكرار فوري");
    assert.ok(!recent.includes(p.id), `لا تكرار قريب: ${p.id}`);
    seen.push(p.id);
    recent = [p.id, ...recent].slice(0, 12);
    current = p.id;
  }
  assert.ok(new Set(seen).size >= 25, "تنوع فعلي لا تناوب بين قلة");
  const app = read("lib/webgames/chess-unified/app.js");
  assert.match(app, /musashi-chess-recent-puzzles/, "آخر الألغاز محفوظة بين الجلسات");
  assert.match(app, /pickPuzzle\(/, "كل بدء لغز عبر المنتقي المضاد للتكرار");
});

test("EN1) مواد غير كافية: حصان ضد حصان/فيل ليست تعادلًا", () => {
  assert.equal(chessStatus(chessFromFen("8/8/4k3/8/8/3K1N2/8/5n2 w - - 0 1")).over, false, "KN ضد KN");
  assert.equal(chessStatus(chessFromFen("8/8/4k3/8/8/3KB3/8/5n2 w - - 0 1")).over, false, "KB ضد KN");
  assert.equal(chessStatus(chessFromFen("8/8/4k3/8/8/3KB3/8/2b5 w - - 0 1")).reason, "material", "KB ضد KB نفس اللون");
  assert.equal(chessStatus(chessFromFen("8/8/4k3/8/8/3K1N2/8/8 w - - 0 1")).reason, "material", "KN وحده");
});

test("EN2) FEN مستورَد: لا أسر بالتجاوز لغير بيدق ولا ملكان متجاوران ولا أسر ملك", () => {
  const s = chessFromFen("4k3/8/8/3qP3/8/8/8/4K3 w - d6 0 1");
  assert.ok(s);
  assert.equal(chessFen(s).split(" ")[3], "-", "تجاوز باطل يُلغى");
  assert.equal(chessPlayMove(s, { from: "e5", to: "d6" }).ok, false, "لا أسر وزير بالتجاوز");
  const ok = chessFromFen("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1");
  assert.equal(chessPlayMove(ok, { from: "e5", to: "d6" }).ok, true, "تجاوز شرعي يعمل");
  assert.equal(chessFromFen("8/8/8/8/8/8/4k3/4K3 w - - 0 1"), null, "ملكان متجاوران مرفوض");
  const inCheckFen = chessFromFen("4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1");
  assert.equal(chessPlayMove(inCheckFen, { from: "e2", to: "e8" }).ok, false, "أسر الملك ممنوع دائمًا");
});

test("EN3) مهلة بحث المحرك تُحترم والحالة سليمة بعدها", () => {
  const s = newChessGame();
  const fen0 = chessFen(s);
  const t0 = Date.now();
  const bm = chessBestMove(s, 10, { budgetMs: 60 });
  const elapsed = Date.now() - t0;
  assert.ok(bm && bm.from && bm.to, "نقلة موجودة");
  assert.ok(elapsed < 1500, `البحث توقف قرب المهلة (${elapsed}ms)`);
  assert.equal(chessFen(s), fen0, "اللوح لم يفسد بإلغاء البحث");
  assert.equal(s.hist.length, 0);
});

test("WA1) واتساب: التعادل للاعبين فقط، تكرار ثلاثي محفوظ، انتظار ينتهي", () => {
  const mod = read("modules/games/chess.js");
  assert.match(mod, /s\.keys = \[\.\.\.st\.keys\]/, "مفاتيح التكرار تُحفظ في الجلسة");
  assert.match(mod, /CHESS_WAITING_TIMEOUT_MS\) \{\n    gameSessions\(\)\.delete/, "طاولة الانتظار المنسية تنتهي");
  const drawBlock = mod.slice(mod.indexOf('sub === "تعادل"'), mod.indexOf('["قبول", "رفض"]'));
  assert.ok(drawBlock.indexOf("لست لاعباً") < drawBlock.indexOf('s.black === "bot"'),
    "فحص اللاعب قبل قبول المحرك التعادل");
  const acceptBlock = mod.slice(mod.indexOf('["قبول", "رفض"]'), mod.indexOf('sub === "pgn"'));
  assert.match(acceptBlock, /لست لاعباً/, "قبول/رفض التعادل للاعبين فقط");
  assert.ok(!mod.includes("(s.moveIds ??= []).push(moveId)"), "لا تسجيل مزدوج لمعرّف النقلة");
});

test("PF1) ملف شطرنج تالف النقاط يُصلح بدل NaN دائم", () => {
  global.db = { chessProfiles: { "7@s.whatsapp.net": { points: NaN, wins: 1, vsBot: { wins: NaN } } } };
  const r = recordChessResult("7@s.whatsapp.net", { mode: "bot", result: "win", level: 5 });
  assert.equal(r.ok, true);
  assert.ok(Number.isFinite(r.points) && r.points >= 100);
  assert.ok(Number.isFinite(getChessProfile("7@s.whatsapp.net").vsBot.wins));
  resetChessProfilesForTests();
});

test("TC1) كل أنماط الوقت موجودة بزيادة معلنة في التسمية", () => {
  for (const id of ["bullet1", "bullet2", "blitz3", "blitz5", "rapid10", "rapid15"]) {
    const tc = TIME_CONTROLS.find((t) => t.id === id);
    assert.ok(tc, id);
    assert.ok(tc.label.includes(`+${tc.incMs / 1000}`), `${id}: التسمية تطابق الزيادة`);
  }
});
