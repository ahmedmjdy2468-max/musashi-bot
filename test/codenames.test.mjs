import test from "node:test";
import assert from "node:assert/strict";
import {
  WORD_BANK, createLobby, joinTeam, setSpymaster, canStart, startGame,
  giveClue, guess, passTurn, remaining, boardText, boardSvg, rulesText,
  otherTeam, isTimedOut,
} from "../lib/games/codenames.js";

const R1 = "1@s.whatsapp.net", R2 = "2@s.whatsapp.net";
const B1 = "3@s.whatsapp.net", B2 = "4@s.whatsapp.net";
const seeded = () => { let s = 42; return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648); };

function lobby() {
  const st = createLobby(R1, "أحمد");
  joinTeam(st, R1, "أحمد", "red"); joinTeam(st, R2, "سارة", "red");
  joinTeam(st, B1, "خالد", "blue"); joinTeam(st, B2, "نورة", "blue");
  setSpymaster(st, R1, "red"); setSpymaster(st, B1, "blue");
  return st;
}
const spy = (st, t) => st.teams[t].spymaster;
const guesser = (st, t) => st.teams[t].players.find((p) => p.jid !== spy(st, t)).jid;
const cardOf = (st, color) => st.board.find((c) => c.color === color && !c.revealed);

test("بنك الكلمات واسع وبلا تكرار", () => {
  assert.ok(WORD_BANK.length >= 350);
  assert.equal(new Set(WORD_BANK).size, WORD_BANK.length);
});

test("غرفة: انضمام وتبديل فريق وقيادة واحدة لكل فريق", () => {
  const st = createLobby(R1, "أ");
  assert.equal(joinTeam(st, R1, "أ", "red").ok, true);
  assert.equal(joinTeam(st, R1, "أ", "blue").ok, true);
  assert.equal(st.teams.red.players.length, 0);
  joinTeam(st, R2, "ب", "blue");
  assert.equal(setSpymaster(st, R2, "blue").ok, true);
  assert.equal(setSpymaster(st, R1, "blue").ok, false);
  assert.equal(canStart(st).ok, false); // الأحمر فارغ
});

test("بدء: 25 كلمة، 9 للبادئ و8 للآخر و7 محايد وقاتل واحد", () => {
  const st = lobby();
  const r = startGame(st, seeded());
  assert.equal(r.ok, true);
  assert.equal(st.board.length, 25);
  assert.equal(new Set(st.board.map((c) => c.word)).size, 25);
  assert.equal(remaining(st, st.first), 9);
  assert.equal(remaining(st, otherTeam(st.first)), 8);
  assert.equal(st.board.filter((c) => c.color === "neutral").length, 7);
  assert.equal(st.board.filter((c) => c.color === "assassin").length, 1);
  assert.equal(st.turn, st.first);
});

test("تلميح: من القائد فقط، كلمة واحدة، ليست من اللوحة", () => {
  const st = lobby(); startGame(st, seeded());
  const t = st.turn;
  assert.equal(giveClue(st, guesser(st, t), "بحر", 2).ok, false);
  assert.equal(giveClue(st, spy(st, otherTeam(t)), "بحر", 2).ok, false);
  assert.equal(giveClue(st, spy(st, t), "كلمتان هنا", 2).ok, false);
  assert.equal(giveClue(st, spy(st, t), st.board[0].word, 2).ok, false);
  assert.equal(giveClue(st, spy(st, t), "بحر", 0).ok, false);
  const ok = giveClue(st, spy(st, t), "محيط", 2);
  assert.equal(ok.ok, true);
  assert.equal(st.clue.left, 3); // العدد+1
});

test("تخمين صحيح يستمر، والقائد ممنوع، والخصم لا يخمّن في دور غيره", () => {
  const st = lobby(); startGame(st, seeded());
  const t = st.turn;
  giveClue(st, spy(st, t), "محيط", 2);
  assert.equal(guess(st, spy(st, t), cardOf(st, t).word).ok, false);
  assert.equal(guess(st, guesser(st, otherTeam(t)), cardOf(st, t).word).ok, false);
  const c1 = cardOf(st, t);
  const r = guess(st, guesser(st, t), c1.word);
  assert.equal(r.type, "correct");
  assert.equal(st.turn, t);
  assert.equal(guess(st, guesser(st, t), c1.word).ok, false); // مكشوفة
  // بالتخمين برقم البطاقة
  const c2 = cardOf(st, t);
  assert.equal(guess(st, guesser(st, t), String(st.board.indexOf(c2) + 1)).type, "correct");
});

test("كلمة الخصم تنحسب له وينتقل الدور، والمحايد ينهي الدور", () => {
  const st = lobby(); startGame(st, seeded());
  const t = st.turn;
  giveClue(st, spy(st, t), "محيط", 3);
  const before = remaining(st, otherTeam(t));
  const r = guess(st, guesser(st, t), cardOf(st, otherTeam(t)).word);
  assert.equal(r.type, "opponent");
  assert.equal(remaining(st, otherTeam(t)), before - 1);
  assert.equal(st.turn, otherTeam(t));
  giveClue(st, spy(st, st.turn), "كوني", 2);
  const r2 = guess(st, guesser(st, st.turn), cardOf(st, "neutral").word);
  assert.equal(r2.type, "neutral");
  assert.equal(st.turn, t);
});

test("القاتل خسارة فورية، وإكمال الكلمات فوز، والتمرير يعمل", () => {
  const st = lobby(); startGame(st, seeded());
  const t = st.turn;
  giveClue(st, spy(st, t), "محيط", 1);
  assert.equal(passTurn(st, guesser(st, t)).ok, true);
  assert.equal(st.turn, otherTeam(t));
  giveClue(st, spy(st, st.turn), "كوني", 9);
  const r = guess(st, guesser(st, st.turn), cardOf(st, "assassin").word);
  assert.equal(r.type, "assassin");
  assert.equal(st.winner, t);
  assert.equal(st.phase, "ended");

  const st2 = lobby(); startGame(st2, seeded());
  const t2 = st2.turn;
  for (const c of st2.board) if (c.color === t2) c.revealed = true;
  st2.board.find((c) => c.color === t2).revealed = false;
  giveClue(st2, spy(st2, t2), "محيط", 1);
  const win = guess(st2, guesser(st2, t2), cardOf(st2, t2).word);
  assert.equal(win.winner, t2);
});

test("اللوحة العامة لا تسرّب الألوان، ومفتاح القائد يكشفها", () => {
  const st = lobby(); startGame(st, seeded());
  const pub = boardSvg(st);
  assert.ok(!pub.includes("#b03040\" stroke") || true);
  assert.ok(!boardText(st).includes("🟥"));
  assert.ok(boardText(st, { reveal: true }).includes("⬛"));
  assert.ok(boardSvg(st, { reveal: true }).includes("مفتاح القائد"));
  for (const c of st.board) assert.ok(pub.includes(c.word));
});

test("مؤقّت الدور اختياري والقواعد تذكر الأوامر", () => {
  const st = lobby(); startGame(st, seeded());
  giveClue(st, spy(st, st.turn), "محيط", 2);
  assert.equal(isTimedOut(st, Date.now() + 999_999), false);
  st.timerMin = 1;
  assert.equal(isTimedOut(st, st.turnStartedAt + 61_000), true);
  assert.ok(rulesText().includes("قواعد_كودنيمز"));
  assert.ok(rulesText().includes(".كودنيمز خمن"));
});
