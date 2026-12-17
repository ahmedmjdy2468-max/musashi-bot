/**
 * ألغاز الشطرنج: كل لغز موثّق (FEN/هدف/خط SAN) ويُتحقق آليًا بالمحرك أنه
 * كش مات قسري حاسم — حل قانوني كامل لاعب/خصم، رد الخصم وحيد، والنقلة
 * الأولى وحدها تحقق المات في العدد المعلن. + جلسة: تلميح حسب الخطوة،
 * تراجع زوج، وحسم Elo مرة واحدة بلا تكرار.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PUZZLES, puzzleCheck } from "../lib/chess/legend.js";
import {
  createPuzzleSession, expectedPuzzleMove, judgePuzzleMove, advancePuzzleOpponent,
  puzzleHint, puzzleUndoPlies, settlePuzzleRating, nextPuzzle, puzzlePlayerMoves,
} from "../lib/webgames/chess-unified/chess-ui-core.js";
import {
  chessFromFen, chessPlayMove, chessStatus, chessMovesAlgebraic, chessUndo, chessInCheck,
} from "../core/chessEngine.js";

const ROOT = process.cwd();
const read = (p) => readFileSync(path.join(ROOT, p), "utf8");
const uciOf = (m) => `${m.from}${m.to}${m.promo || ""}`;
const playUci = (state, uci) =>
  chessPlayMove(state, { from: uci.slice(0, 2), to: uci.slice(2, 4), promo: uci[4] || null });

function matingMoves(state) {
  const out = [];
  for (const m of chessMovesAlgebraic(state)) {
    const r = chessPlayMove(state, m);
    if (r.ok && r.status.reason === "checkmate") out.push(uciOf(m));
    chessUndo(state);
  }
  return out;
}
/** نقلات أولى تُجبر المات في نقلة اللاعب التالية مهما كان رد الخصم. */
function forcingFirstMoves(state) {
  const out = [];
  for (const m of chessMovesAlgebraic(state)) {
    const r = chessPlayMove(state, m);
    if (!r.ok) continue;
    if (r.status.reason === "checkmate") out.push(uciOf(m));
    else {
      const replies = chessMovesAlgebraic(state);
      let all = replies.length > 0;
      for (const rep of replies) {
        chessPlayMove(state, rep);
        if (!matingMoves(state).length) all = false;
        chessUndo(state);
        if (!all) break;
      }
      if (all) out.push(uciOf(m));
    }
    chessUndo(state);
  }
  return out;
}

test("PZ1) كل لغز موثّق وحلّه الكامل قانوني وينتهي بكش مات للاعب", () => {
  assert.ok(PUZZLES.length >= 8);
  assert.equal(new Set(PUZZLES.map((p) => p.id)).size, PUZZLES.length, "معرّفات فريدة");
  for (const p of PUZZLES) {
    assert.ok(p.id && p.theme && p.goal && p.note, `${p.id}: توثيق كامل`);
    assert.equal(p.solution.length % 2, 1, `${p.id}: الحل يبدأ وينتهي بنقلة لاعب`);
    assert.equal(p.line.length, p.solution.length, `${p.id}: خط SAN بطول الحل`);
    const state = chessFromFen(p.fen);
    assert.ok(state, `${p.id}: FEN صالح`);
    assert.equal(chessInCheck(state, 1 - state.turn), false,
      `${p.id}: ملك الخصم ليس في كش عند البدء (وضع قانوني)`);
    const playerColor = state.turn;
    p.solution.forEach((uci, i) => {
      if (i % 2 === 1) {
        assert.deepEqual(chessMovesAlgebraic(state).map(uciOf), [uci],
          `${p.id}: رد الخصم ${uci} هو القانوني الوحيد`);
      }
      const r = playUci(state, uci);
      assert.equal(r.ok, true, `${p.id}: ${uci} قانونية`);
      assert.equal(r.san, p.line[i], `${p.id}: SAN موثّق يطابق المحرك`);
    });
    const status = chessStatus(state);
    assert.equal(status.reason, "checkmate", `${p.id}: ينتهي بكش مات لا «نقلة جيدة»`);
    assert.equal(status.result, playerColor === 0 ? "w" : "b", `${p.id}: الفائز هو اللاعب`);
    assert.equal(puzzleCheck(p, p.solution), true);
    assert.equal(puzzleCheck(p, p.solution.slice(0, -1)), false, "الحل الناقص لا يُقبل");
    assert.equal(puzzleCheck(p, [...p.solution, "a2a3"]), false, "الحل الزائد لا يُقبل");
  }
});

test("PZ2) النقلة الأولى وحدها حاسمة في العدد المعلن (لا حلول بديلة ولا ألغاز رخوة)", () => {
  for (const p of PUZZLES) {
    const state = chessFromFen(p.fen);
    const winners = puzzlePlayerMoves(p) === 1 ? matingMoves(state) : forcingFirstMoves(state);
    assert.deepEqual(winners, [p.solution[0]],
      `${p.id}: ${p.goal} — نقلة أولى وحيدة تحققه`);
    assert.match(p.goal, puzzlePlayerMoves(p) === 1 ? /في نقلة/ : /في نقلتين/);
  }
});

test("PZ3) جلسة مات-في-نقلتين: خطأ يحسم، رد خصم، تلميح الخطوة، حل بلا منح مكرر", () => {
  const p = PUZZLES.find((x) => x.id === "smothered");
  const ses = createPuzzleSession(p);
  assert.equal(expectedPuzzleMove(p, ses), "b3g8");
  const wrong = judgePuzzleMove(p, ses, "b3b7");
  assert.equal(wrong.type, "wrong");
  assert.equal(wrong.firstMistake, true);
  const fail = settlePuzzleRating(ses, { rating: 800, games: 0 }, p.rating, 0);
  assert.equal(fail.applied, true);
  assert.ok(fail.delta < 0, "الخطأ الأول يخصم Elo");
  assert.equal(settlePuzzleRating(ses,
    { rating: fail.rating, games: fail.games }, p.rating, 1).applied, false,
  "لا حسم ثانٍ داخل المحاولة");
  assert.equal(judgePuzzleMove(p, ses, "b3g8").type, "correct");
  assert.equal(expectedPuzzleMove(p, ses), null, "دور الخصم الآن");
  assert.equal(advancePuzzleOpponent(p, ses), "f8g8");
  assert.equal(puzzleHint(p, ses), "h6f7", "التلميح لنقلة الخطوة الحالية لا solution[0]");
  const solved = judgePuzzleMove(p, ses, "h6f7");
  assert.equal(solved.type, "solved");
  assert.equal(solved.score, 0.5, "الحل بعد تلميح بنصف نقطة");
  assert.equal(settlePuzzleRating(ses,
    { rating: fail.rating, games: fail.games }, p.rating, solved.score).delta, 0,
  "إكمال التعلم بعد الحسم لا يمنح Elo من جديد");
});

test("PZ4) حل نظيف يمنح مرة واحدة، والتراجع زوجًا لا يعيد المنح", () => {
  const p = PUZZLES.find((x) => x.id === "queen-sacrifice");
  const ses = createPuzzleSession(p);
  judgePuzzleMove(p, ses, p.solution[0]);
  advancePuzzleOpponent(p, ses);
  assert.equal(puzzleUndoPlies(ses), 2, "تراجع زوج نقلات (لاعب+خصم)");
  assert.equal(ses.step, 0);
  judgePuzzleMove(p, ses, p.solution[0]);
  advancePuzzleOpponent(p, ses);
  const solved = judgePuzzleMove(p, ses, p.solution[2]);
  assert.equal(solved.score, 1);
  const win = settlePuzzleRating(ses, { rating: 800, games: 0 }, p.rating, solved.score);
  assert.ok(win.applied && win.delta > 0);
  assert.equal(puzzleUndoPlies(ses), 2, "بعد الحل: تراجع زوج يعيدنا لما قبل رد الخصم");
  assert.equal(ses.step, 1);
  assert.equal(ses.solved, false);
  advancePuzzleOpponent(p, ses);
  judgePuzzleMove(p, ses, p.solution[2]);
  assert.equal(settlePuzzleRating(ses,
    { rating: win.rating, games: win.games }, p.rating, 1).applied, false,
  "إعادة الحل بعد التراجع لا تمنح Elo ثانية");
  const one = PUZZLES.find((x) => x.id === "scholar");
  const ses1 = createPuzzleSession(one);
  judgePuzzleMove(one, ses1, one.solution[0]);
  assert.equal(puzzleUndoPlies(ses1), 1, "مات النقلة الواحدة: تراجع نقلتها الوحيدة");
  assert.equal(puzzleUndoPlies(ses1), 0, "لا تراجع قبل البداية");
});

test("PZ5) التالي مختلف دائمًا، والواجهة تحمّل FEN اللغز وتسلسله كاملًا", () => {
  for (const p of PUZZLES) {
    for (const r of [0, 0.37, 0.99]) assert.notEqual(nextPuzzle(PUZZLES, p.id, () => r).id, p.id);
  }
  const app = read("lib/webgames/chess-unified/app.js");
  const html = read("lib/webgames/chess-unified/index.html");
  assert.match(app, /const fen = startFen \|\| \(puzzle \? puzzle\.fen : null\)/,
    "اللغز يُبنى من puzzle.fen لا من بداية مباراة");
  assert.match(app, /E\.chessFromFen\(fen\)/);
  assert.ok(!app.includes("puzzle.solution[0]"), "لا فحص/تلميح للنقلة الأولى فقط");
  assert.match(app, /judgePuzzleMove\(L\.puzzle, L\.puzzleSession, uci\)/);
  assert.match(app, /schedulePuzzleOpponent/, "رد الخصم يُلعب تلقائيًا");
  assert.match(app, /puzzleHint\(L\.puzzle, L\.puzzleSession\)/, "تلميح حسب الخطوة");
  assert.match(app, /puzzleUndoPlies\(L\.puzzleSession\)/, "تراجع زوج لا إعادة بدء");
  assert.match(app, /settlePuzzleRating/, "حسم Elo مرة واحدة");
  for (const id of ["nextPuzzleBtn", "outcomeNextBtn"]) {
    assert.ok(html.includes(`id="${id}"`), `زر التالي موجود: ${id}`);
    assert.ok(app.includes(`$("${id}")`), `زر التالي مربوط: ${id}`);
  }
  for (const piece of ["P", "R", "N", "B", "Q", "K"]) {
    assert.match(app, new RegExp(`\\n  ${piece}: '<`), `قطعة SVG أصلية: ${piece}`);
  }
});
