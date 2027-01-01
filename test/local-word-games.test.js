import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import typing, { TYPING_WORDS } from "../modules/games/games.js";
import dismantle, { BREAK_WORDS, spacedLetters } from "../modules/games/break.js";
import { FALLBACK_COUNTRIES } from "../modules/games/country.js";

function read(rel) {
  return fs.readFileSync(new URL(rel, import.meta.url), "utf8");
}

test("typing and dismantle games use local Arabic words only", async () => {
  for (const rel of ["../modules/games/games.js", "../modules/games/break.js", "../modules/games/country.js"]) {
    const src = read(rel);
    assert.doesNotMatch(src, /raw\.githubusercontent\.com|gist\.githubusercontent\.com|fetchWithRetry/);
  }
  assert.ok(TYPING_WORDS.length >= 8);
  assert.ok(BREAK_WORDS.every((word) => /^[\u0600-\u06FF]+$/.test(word)));
  assert.equal(spacedLetters("مكتبة"), "م ك ت ب ة");
  assert.ok(FALLBACK_COUNTRIES.every((row) => row.name && row.img.startsWith("https://flagcdn.com/")));

  const sent = [];
  const m = {
    chat: "words@g.us",
    sender: "1@s.whatsapp.net",
    reply: async (text) => { sent.push(text); },
  };
  global.quiz = { games: {}, scores: {} };
  global.break = { games: {}, scores: {} };
  await typing(m, { conn: {} });
  await dismantle(m, { conn: {} });
  assert.ok(TYPING_WORDS.includes(global.quiz.games[m.chat].answer));
  assert.equal(global.break.games[m.chat].answer, spacedLetters(
    BREAK_WORDS.find((word) => spacedLetters(word) === global.break.games[m.chat].answer)
  ));
  clearTimeout(global.quiz.games[m.chat].timeout);
  clearTimeout(global.break.games[m.chat].timeout);
  delete global.quiz.games[m.chat];
  delete global.break.games[m.chat];
});
