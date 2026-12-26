import test from "node:test";
import assert from "node:assert/strict";
import handler, {
  hangmanMask, hangmanGuess, placeShips, parseCoord, shipBoard,
  buildDeck, canPlay, parseCard, assignRoles, mafiaWinner,
  HANGMAN_WORDS, EMOJI_PHRASES, CAPITALS,
} from "../modules/games/world_games.js";

const mockConn = () => {
  const sent = [];
  return { sent, sendMessage: async (chat, msg) => { sent.push({ chat, ...msg }); return {}; } };
};
const mockMsg = (over = {}) => {
  const replies = [];
  return { chat: "g@g.us", sender: "111@s.whatsapp.net", isGroup: true, mentionedJid: [], replies,
    reply: async (t) => { replies.push(String(t)); }, ...over };
};

test("hangman mask/guess win and lose", () => {
  const game = { word: "أسد", guessed: new Set(), wrong: 0 };
  assert.match(hangmanMask(game.word, game.guessed), /⬜/);
  assert.equal(hangmanGuess(game, "ا").hit, true);
  assert.equal(hangmanGuess(game, "ا").ok, false);
  hangmanGuess(game, "س");
  assert.equal(hangmanGuess(game, "د").won, true);
  const g2 = { word: "قمر", guessed: new Set(), wrong: 0 };
  for (const l of ["ب", "ت", "ث", "ج", "ح", "خ"]) hangmanGuess(g2, l);
  assert.equal(g2.wrong, 6);
  assert.ok(Object.values(HANGMAN_WORDS).flat().length >= 40);
});

test("battleship placement, coords, board", () => {
  const fleet = placeShips(6, [3, 2, 2], (n) => Math.floor(Math.random() * n));
  assert.equal(fleet.cells.size, 7);
  assert.deepEqual(parseCoord("ج4"), [3, 2]);
  assert.deepEqual(parseCoord("4ج"), [3, 2]);
  assert.equal(parseCoord("ز9"), null);
  assert.match(shipBoard(new Set(["0,0"]), fleet.ships), /⬜|💥|🌊/);
});

test("uno deck, canPlay, parseCard", () => {
  const deck = buildDeck();
  assert.equal(deck.length, 56);
  assert.equal(canPlay({ color: "أحمر", value: "5" }, { color: "أزرق", value: "5" }, "أزرق"), true);
  assert.equal(canPlay({ color: "أحمر", value: "5" }, { color: "أزرق", value: "7" }, "أزرق"), false);
  assert.equal(canPlay({ color: "برية", value: "برية" }, { color: "أزرق", value: "7" }, "أزرق"), true);
  assert.deepEqual(parseCard("أحمر 5"), { color: "أحمر", value: "5" });
  assert.deepEqual(parseCard("أخضر تخطي"), { color: "أخضر", value: "تخطي" });
});

test("mafia roles and winner", () => {
  const players = ["a", "b", "c", "d", "e", "f", "g"];
  const roles = assignRoles(players, (n) => Math.floor(Math.random() * n));
  assert.equal(Object.values(roles).filter((r) => r === "مافيا").length, 1);
  assert.equal(Object.values(roles).filter((r) => r === "طبيب").length, 1);
  assert.equal(Object.values(roles).filter((r) => r === "محقق").length, 1);
  const mafia = players.find((p) => roles[p] === "مافيا");
  assert.equal(mafiaWinner({ players, roles, alive: new Set(players.filter((p) => p !== mafia)) }), "المواطنون");
  assert.equal(mafiaWinner({ players, roles, alive: new Set([mafia, players.find((p) => p !== mafia)]) }), "المافيا");
  assert.equal(mafiaWinner({ players, roles, alive: new Set(players) }), null);
});

test("handler: menu, hangman flow, ships flow, quiz data", async () => {
  const conn = mockConn();
  let m = mockMsg();
  await handler(m, { conn, command: "العاب_العالم", text: "" });
  assert.match(m.replies[0], /مشنقة/);

  m = mockMsg({ chat: "h@g.us" });
  await handler(m, { conn, command: "مشنقة", text: "حيوانات" });
  assert.match(m.replies[0], /المشنقة/);
  const before = await handler.before(mockMsg({ chat: "h@g.us", text: "ا" }), { conn });
  assert.equal(before, true);

  m = mockMsg({ chat: "s@g.us" });
  await handler(m, { conn, command: "سفن", text: "" });
  assert.match(m.replies[0], /حرب السفن/);
  await handler(m, { conn, command: "سفن", text: "ج4" });
  assert.ok(m.replies.length >= 2);

  assert.ok(EMOJI_PHRASES.length >= 12 && CAPITALS.length >= 20);
  assert.equal(handler.command.length, 11);
});

test("handler: uno vs bot starts and draws; mafia lobby joins", async () => {
  const conn = mockConn();
  let m = mockMsg({ chat: "u@s.whatsapp.net", isGroup: false });
  await handler(m, { conn, command: "اونو", text: "" });
  assert.match(m.replies[0], /بطاقات موساشي/);
  await handler(m, { conn, command: "اونو", text: "اسحب" });
  assert.ok(m.replies.length >= 2);

  m = mockMsg({ chat: "mf@g.us" });
  await handler(m, { conn, command: "مافيا", text: "" });
  assert.match(m.replies[0], /مافيا/);
  const m2 = mockMsg({ chat: "mf@g.us", sender: "222@s.whatsapp.net" });
  await handler(m2, { conn, command: "مافيا", text: "انضمام" });
  assert.ok(conn.sent.some((s) => /انضم/.test(s.text || "")));
});
