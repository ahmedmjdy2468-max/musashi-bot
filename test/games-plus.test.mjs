/**
 * 🎮 MUSASHI BOT · test/games-plus.test.mjs
 * ربط ألعاب الويب الإضافية (Games Plus):
 * - السبع الجديدة في WEB_GAMES وملفاتها موجودة في lib/webgames/
 * - التحقق من النقاط (recordWebScore) يقبل السبع لأنه يعتمد على WEB_GAMES
 * - بلاطات الهاب للسبع + بقاء العدّاء والثعبان
 * - أوامر modules/games/webGamesPlus.js بلا تعارض مع أي وحدة أخرى
 * - شروحات core/commandDocs.js وإدخالات data/games.default.json
 * - سلوك المجموعة→الخاص: لا رابط موقّع خام ولا رقم في النص
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";
process.env.GAMES_URL = "https://games.example.com";

import { WEB_GAMES, recordWebScore, resetWebScoresRuntime } from "../lib/gamesWeb.js";
import { COMMAND_DOCS } from "../core/commandDocs.js";
import { normalizeArabic } from "../core/normalizeArabic.js";
import { validateGameEntry, GAME_CATEGORIES } from "../core/gameCatalog.js";
import handler, { WEB_GAMES_PLUS, WEB_GAMES_PLUS_COMMANDS } from "../modules/games/webGamesPlus.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const NEW_GAMES = [
  ["flappy", "الطائر", "طائر"],
  ["breakout", "كسر الطوب", "طوب"],
  ["fruit", "قاطع الفواكه", "فواكه"],
  ["racer", "سباق الطريق", "سباق"],
  ["stack", "برج المكعبات", "برج"],
  ["invaders", "دفاع النجوم", "دفاع_النجوم"],
  ["slide", "لغز الانزلاقي", "انزلاق"],
];

test("WEB_GAMES contains the 7 new games with title/icon/desc and existing files", () => {
  for (const [id, title] of NEW_GAMES) {
    const meta = WEB_GAMES[id];
    assert.ok(meta, `WEB_GAMES.${id} missing`);
    assert.equal(meta.title, title);
    assert.equal(meta.file, `${id}.html`);
    assert.ok(meta.icon && meta.desc, `WEB_GAMES.${id} needs icon+desc`);
    const filePath = path.join(ROOT, "lib", "webgames", meta.file);
    assert.ok(fs.existsSync(filePath), `lib/webgames/${meta.file} missing`);
    assert.match(fs.readFileSync(filePath, "utf8"), /<meta\s+[^>]*name=["']viewport["']/i,
      `${meta.file} needs a mobile viewport meta`);
  }
  // الموجودة أصلًا تبقى
  assert.ok(WEB_GAMES.sonic && WEB_GAMES.snake);
});

test("score validation accepts the 7 new games (isValidGame via WEB_GAMES)", async () => {
  global.db = { users: {}, webGameBoards: {}, touch: () => {} };
  resetWebScoresRuntime();
  for (const [id] of NEW_GAMES) {
    const res = await recordWebScore({
      game: id, chat: "120363000000000099@g.us",
      player: "966500000099@s.whatsapp.net", name: "لاعب", score: 42,
    });
    assert.equal(res.ok, true, `score for ${id} rejected: ${res.reason || ""}`);
  }
  const bad = await recordWebScore({
    game: "not-a-game", chat: "x", player: "966500000099@s.whatsapp.net", name: "لاعب", score: 1,
  });
  assert.equal(bad.ok, false);
});

test("hub.html has tiles for the 7 new games and keeps sonic/snake", () => {
  const hub = fs.readFileSync(path.join(ROOT, "lib", "webgames", "hub.html"), "utf8");
  for (const [id, title] of NEW_GAMES) {
    assert.ok(hub.includes(`"/games/${id}"`), `hub tile /games/${id} missing`);
    assert.ok(hub.includes(title), `hub tile title ${title} missing`);
  }
  assert.ok(hub.includes('"/games/sonic"'), "hub sonic tile missing");
  assert.ok(hub.includes('"/games/snake"'), "hub snake tile missing");
});

test("module commands: expected set, category/desc/usage/example", () => {
  assert.deepEqual(handler.command, [
    "عداء_موساشي", "ثعبان_ويب", "طائر", "طوب", "فواكه",
    "سباق", "برج", "دفاع_النجوم", "انزلاق", "العاب_ويب_جديدة",
  ]);
  assert.deepEqual(WEB_GAMES_PLUS_COMMANDS, handler.command);
  assert.equal(handler.category, "games");
  assert.ok(handler.desc && handler.description === handler.desc);
  assert.deepEqual(handler.usage, handler.command);
  assert.equal(handler.example, ".طائر");
  // كل لعبة في الجدول موجودة في WEB_GAMES
  for (const [, game] of WEB_GAMES_PLUS) assert.ok(WEB_GAMES[game], `unknown game ${game}`);
  // أسماء محجوزة لا تُستخدم
  for (const taken of ["سونيك", "دفاع", "العاب_جديدة"]) {
    assert.ok(!handler.command.map(normalizeArabic).includes(normalizeArabic(taken)),
      `${taken} is taken by another module`);
  }
});

test("module commands do not conflict with any other module", () => {
  const mine = new Set(handler.command.map(normalizeArabic));
  const modulesDir = path.join(ROOT, "modules");
  const files = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".js")) files.push(p);
    }
  };
  walk(modulesDir);
  const conflicts = [];
  for (const file of files) {
    if (file.endsWith(path.join("games", "webGamesPlus.js"))) continue;
    const src = fs.readFileSync(file, "utf8");
    // handler.command / handler.aliases بمصفوفة حرفية + ثوابت *_COMMANDS
    const arrays = [
      ...src.matchAll(/handler\.(?:command|aliases)\s*=\s*\[([^\]]*)\]/g),
      ...src.matchAll(/const\s+[A-Z_]*COMMANDS?\s*=\s*\[([^\]]*)\]/g),
    ];
    for (const [, body] of arrays) {
      for (const [, name] of body.matchAll(/"([^"]+)"/g)) {
        if (mine.has(normalizeArabic(name))) {
          conflicts.push(`${name} also in ${path.relative(ROOT, file)}`);
        }
      }
    }
  }
  assert.deepEqual(conflicts, []);
});

test("commandDocs has an entry for every new command", () => {
  const keys = new Set(Object.keys(COMMAND_DOCS).map(normalizeArabic));
  for (const command of handler.command) {
    assert.ok(keys.has(normalizeArabic(command)), `commandDocs entry missing: ${command}`);
  }
});

test("games.default.json catalog has valid entries for the 7 new games", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "games.default.json"), "utf8"));
  const ids = catalog.map((g) => g.id);
  assert.equal(new Set(ids).size, ids.length, "duplicate catalog ids");
  for (const [id, title] of NEW_GAMES) {
    const entry = catalog.find((g) => g.id === id);
    assert.ok(entry, `catalog entry ${id} missing`);
    assert.equal(entry.name, title);
    assert.equal(entry.type, "link");
    assert.equal(entry.url, `/games/${id}`);
    assert.ok(GAME_CATEGORIES.includes(entry.category), `${id} category not allowed`);
    assert.doesNotThrow(() => validateGameEntry(entry, []), `${id} fails validateGameEntry`);
  }
});

test("group command sends the card to private only, with no raw signed URL or number in text", async () => {
  const sent = [];
  const replies = [];
  const conn = {
    sendMessage: async (jid, payload) => { sent.push({ jid, payload }); return { key: { id: "x" } }; },
  };
  const m = {
    chat: "120363000000000099@g.us",
    sender: "966500000099@s.whatsapp.net",
    pushName: "لاعب",
    reply: async (t) => { replies.push(t); return { key: { id: "r" } }; },
  };
  await handler(m, { conn, command: "طائر" });
  // البطاقة (أو نصها الاحتياطي عند غياب relay) تذهب للخاص لا للمجموعة
  assert.ok(sent.length >= 1, "nothing sent to private");
  assert.ok(sent.every((s) => s.jid === m.sender), "card leaked to group chat");
  const allText = [...sent.map((s) => s.payload?.text || ""), ...replies].join("\n");
  assert.ok(!/https?:\/\//.test(allText), "raw URL in message text");
  assert.ok(!allText.includes("966500000099"), "phone number in message text");
  assert.ok(replies.some((t) => t.includes("الخاص")), "group notice missing");
});

test("list command in private lists every game command", async () => {
  const sent = [];
  const conn = {
    sendMessage: async (jid, payload) => { sent.push({ jid, payload }); return { key: { id: "x" } }; },
  };
  const m = {
    chat: "966500000099@s.whatsapp.net",
    sender: "966500000099@s.whatsapp.net",
    pushName: "لاعب",
    reply: async () => ({ key: { id: "r" } }),
  };
  await handler(m, { conn, command: "العاب_ويب_جديدة" });
  const text = sent.map((s) => s.payload?.text || "").join("\n");
  for (const command of handler.command.slice(0, -1)) {
    assert.ok(text.includes(`.${command}`), `list missing .${command}`);
  }
  assert.ok(!/https?:\/\//.test(text), "raw URL in list text");
});
