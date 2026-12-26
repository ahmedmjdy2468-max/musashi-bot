/**
 * 🎉 Batch 2: ست ألعاب ويب (party2) + أربع ألعاب جماعية نصية.
 * - WEB_GAMES + سقوف + party2.html + هاب + كتالوج + توثيق
 * - محرك الجماعية: حسم الجولة مرة، كلمة بلا تكرار، صوت واحد بلا تصويت ذاتي،
 *   رسمة تُستهلك مرة — نقاط بسقف وبلا عملة
 * - أوامر بلا تعارض، والمجموعة لا ترى رابطًا موقّعًا ولا رقمًا
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";
process.env.GAMES_URL = "https://games.example.com";

import { WEB_GAMES, GAME_SCORE_CAPS } from "../lib/gamesWeb.js";
import { COMMAND_DOCS } from "../core/commandDocs.js";
import { normalizeArabic } from "../core/normalizeArabic.js";
import { validateGameEntry } from "../core/gameCatalog.js";
import webHandler, { WEB_GAMES_PARTY, WEB_GAMES_PARTY_COMMANDS } from "../modules/games/webGamesParty2.js";
import groupHandler from "../modules/games/groupParty.js";
import {
  createLeague, leagueAnswer, leagueStandings, createWordBomb, wordBombSubmit,
  createEmojiStory, emojiStorySubmit, emojiStoryOpenVote, emojiStoryVote, emojiStoryResult,
  createDrawing, drawingGuess, resetGroupPartySessions, GROUP_PARTY_POINT_CAPS,
} from "../core/groupPartyGames.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WEB = [
  ["penalty", "ركلات_الجزاء"], ["archery", "رماية_القوس"], ["bubbles", "فقاعات"],
  ["whack", "صيد_الخلد"], ["reaction", "سرعة_البرق"], ["fishing", "صيد_السمك"],
];
const TEXT = ["trivia-league", "word-bomb", "emoji-story", "drawing-guess"];
const GROUP_COMMANDS = ["دوري_الأسئلة", "كلمة_ملغومة", "قصة_الإيموجي", "خمن_الرسمة", "ألعاب_جماعية"];

test("WEB_GAMES contains the 6 party2 games with caps and party2.html", () => {
  const page = fs.readFileSync(path.join(ROOT, "lib/webgames/party2.html"), "utf8");
  for (const [id] of WEB) {
    const meta = WEB_GAMES[id];
    assert.ok(meta?.title && meta?.icon && meta?.desc, id);
    assert.equal(meta.file, "party2.html", id);
    assert.ok(GAME_SCORE_CAPS[id] > 0, `cap ${id}`);
    assert.ok(page.includes(id + ":"), `party2.html defines ${id}`);
  }
  assert.ok(page.includes("/api/score"), "score submission wired");
  assert.ok(page.includes('dir="rtl"') && page.includes("overflow-x:hidden"), "RTL, no h-scroll");
  assert.ok(!/https?:\/\/(?!games\.example)/.test(page.replace("/ui/musashi-ui.js", "")), "no external assets");
});

test("hub tiles + catalog + docs cover all 10 new games", () => {
  const hub = fs.readFileSync(path.join(ROOT, "lib/webgames/hub.html"), "utf8");
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "data/games.default.json"), "utf8"));
  for (const [id, command] of WEB) {
    assert.ok(hub.includes(`/games/${id}`), `hub tile ${id}`);
    const entry = catalog.find((g) => g.id === id);
    assert.ok(entry && entry.type === "link", `catalog ${id}`);
    assert.doesNotThrow(() => validateGameEntry(entry));
    assert.ok(COMMAND_DOCS[command], `doc ${command}`);
  }
  for (const id of TEXT) {
    const entry = catalog.find((g) => g.id === id);
    assert.ok(entry && entry.type === "text" && entry.url === null, `catalog ${id}`);
    assert.doesNotThrow(() => validateGameEntry(entry));
  }
  for (const command of [...GROUP_COMMANDS, "حفلة_الألعاب_2"]) {
    assert.ok(COMMAND_DOCS[command], `doc ${command}`);
  }
});

test("new commands match handlers and do not collide with other modules", () => {
  assert.deepEqual(WEB_GAMES_PARTY_COMMANDS, webHandler.command);
  assert.equal(WEB_GAMES_PARTY.length, 6);
  assert.deepEqual(groupHandler.command, GROUP_COMMANDS);
  const mine = [...webHandler.command, ...groupHandler.command];
  assert.equal(new Set(mine.map(normalizeArabic)).size, mine.length);
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith(".js") ? [path.join(dir, e.name)] : []);
  for (const file of walk(path.join(ROOT, "modules"))) {
    if (file.endsWith(path.join("games", "webGamesParty2.js"))) continue;
    if (file.endsWith(path.join("games", "groupParty.js"))) continue;
    const src = fs.readFileSync(file, "utf8");
    for (const cmd of mine) {
      assert.ok(!src.includes(`"${cmd}"`), `${cmd} also in ${path.relative(ROOT, file)}`);
    }
  }
});

test("group: web card goes to private, group text has no signed link or number", async () => {
  const conn = { sendMessage: async () => ({}) };
  let groupReply = "";
  const m = {
    chat: "120363000000000000@g.us", sender: "967700000001@s.whatsapp.net", pushName: "لاعب",
    reply: async (t) => { groupReply = String(t); },
  };
  await webHandler(m, { conn, command: "حفلة_الألعاب_2" });
  assert.ok(!groupReply.includes("http"), "no link in group text");
  assert.ok(!groupReply.includes("967700000001"), "no number in group text");
  assert.ok(groupReply.includes(".ركلات_الجزاء"), "commands listed in group");
});

test("league: first correct answer consumes the round once, points capped", () => {
  const g = createLeague(() => 0);
  assert.equal(g.questions.length, 5);
  const correct = g.questions[0].c + 1;
  const wrong = correct === 1 ? 2 : 1;
  assert.equal(leagueAnswer(g, "a", wrong).right, false);
  const r = leagueAnswer(g, "a", correct);
  assert.equal(r.right, true);
  assert.equal(r.gained, 20);
  // إعادة إجابة الجولة السابقة لا تمنح نقاطًا (الجولة تقدّمت)
  const before = leagueStandings(g)[0].points;
  leagueAnswer(g, "a", g.questions[g.round].c + 1);
  assert.ok(leagueStandings(g)[0].points <= GROUP_PARTY_POINT_CAPS.triviaLeague);
  assert.ok(before <= GROUP_PARTY_POINT_CAPS.triviaLeague);
  while (!g.done) leagueAnswer(g, "a", g.questions[g.round].c + 1);
  assert.equal(leagueStandings(g)[0].points, GROUP_PARTY_POINT_CAPS.triviaLeague);
  assert.equal(leagueAnswer(g, "a", 1).ok, false);
});

test("word bomb: fragment required, duplicates and expiry grant nothing", () => {
  const now = 1_000_000;
  const g = createWordBomb(() => 0, now, 60); // fragment = ما
  assert.equal(g.fragment, "ما");
  assert.equal(wordBombSubmit(g, "a", "كتاب", now).ok, false);
  const r = wordBombSubmit(g, "a", "ماء", now);
  assert.equal(r.ok, true);
  assert.equal(r.gained, 5);
  const dup = wordBombSubmit(g, "b", "ماء", now);
  assert.equal(dup.already, true);
  assert.equal(dup.gained, 0);
  const late = wordBombSubmit(g, "a", "سماء", now + 61_000);
  assert.equal(late.ok, false);
  assert.equal(g.done, true);
});

test("emoji story: write, vote once, no self-vote, capped winner points", () => {
  const g = createEmojiStory(() => 0);
  assert.equal(emojiStorySubmit(g, "a", "قصيرة").ok, false);
  assert.equal(emojiStorySubmit(g, "a", "سافر القط إلى القمر وأكل بيتزا هناك").ok, true);
  assert.equal(emojiStoryOpenVote(g).ok, false); // قصة واحدة لا تكفي
  assert.equal(emojiStorySubmit(g, "b", "ركب الصاروخ وطار فوق البحر ليلًا").ok, true);
  const open = emojiStoryOpenVote(g);
  assert.equal(open.ok, true);
  assert.equal(open.entries.length, 2);
  assert.equal(emojiStoryVote(g, "a", 1).ok, false); // تصويت ذاتي
  assert.equal(emojiStoryVote(g, "a", 2).ok, true);
  assert.equal(emojiStoryVote(g, "a", 2).already, true);
  const result = emojiStoryResult(g);
  assert.equal(result.winner.player, "b");
  assert.ok(result.winner.points <= GROUP_PARTY_POINT_CAPS.emojiStory);
});

test("drawing: hints after two misses, correct guess consumed once", () => {
  const g = createDrawing(() => 0); // بيت
  assert.equal(drawingGuess(g, "a", "سيارة").hint, null);
  assert.ok(drawingGuess(g, "b", "شجرة").hint);
  const r = drawingGuess(g, "b", "منزل");
  assert.equal(r.right, true);
  assert.ok(r.gained >= 10 && r.gained <= GROUP_PARTY_POINT_CAPS.drawing);
  assert.equal(drawingGuess(g, "a", "بيت").ok, false);
});

test("group module end-to-end: league start/answer and list, names only", async () => {
  resetGroupPartySessions();
  const replies = [];
  const m = {
    chat: "120363000000000001@g.us", sender: "967700000002@s.whatsapp.net", pushName: "سارة",
    reply: async (t) => { replies.push(String(t)); },
  };
  await groupHandler(m, { command: "ألعاب_جماعية", text: "" });
  assert.ok(replies.at(-1).includes(".دوري_الأسئلة"));
  await groupHandler(m, { command: "دوري_الأسئلة", text: "" });
  assert.ok(replies.at(-1).includes("الجولة 1 من 5"));
  await groupHandler(m, { command: "كلمة_ملغومة", text: "" });
  assert.ok(replies.at(-1).includes("كلمة ملغومة"));
  await groupHandler(m, { command: "خمن_الرسمة", text: "" });
  assert.ok(replies.at(-1).includes("خمّن الرسمة"));
  for (const r of replies) assert.ok(!r.includes("967700000002"), "no number in replies");
  resetGroupPartySessions();
});
