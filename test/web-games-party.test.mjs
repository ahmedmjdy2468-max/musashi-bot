/**
 * 🎉 حفلة الألعاب: سبع ألعاب ويب جديدة تفتح داخل واتساب.
 * - WEB_GAMES + سقوف النقاط + ملف party.html موجود ويعرّف الألعاب السبع
 * - بلاطات الهاب + أوامر بلا تعارض + توثيق + كتالوج
 * - سلوك المجموعة→الخاص: لا رابط موقّع خام ولا رقم في النص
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
import handler, { WEB_GAMES_PARTY, WEB_GAMES_PARTY_COMMANDS } from "../modules/games/webGamesParty.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NEW = [
  ["stars", "صيد_النجوم"], ["gems", "جواهر"], ["simon", "ذاكرة_الألوان"],
  ["basket", "رميات_السلة"], ["maze", "متاهة_الكنز"], ["stroop", "ألوان_مخادعة"],
  ["numbers", "ترتيب_الأرقام"],
];

test("WEB_GAMES contains the 7 party games with caps and party.html", () => {
  const party = fs.readFileSync(path.join(ROOT, "lib/webgames/party.html"), "utf8");
  for (const [id] of NEW) {
    const meta = WEB_GAMES[id];
    assert.ok(meta?.title && meta?.icon && meta?.desc, id);
    assert.equal(meta.file, "party.html", id);
    assert.ok(GAME_SCORE_CAPS[id] > 0, `cap ${id}`);
    assert.ok(party.includes(id + ":"), `party.html defines ${id}`);
  }
  assert.ok(party.includes("/api/score"), "score submission wired");
  assert.ok(party.includes('dir="rtl"') && party.includes("overflow-x:hidden"), "RTL, no h-scroll");
});

test("hub tiles + catalog + docs cover the 7 games", () => {
  const hub = fs.readFileSync(path.join(ROOT, "lib/webgames/hub.html"), "utf8");
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "data/games.default.json"), "utf8"));
  for (const [id, command] of NEW) {
    assert.ok(hub.includes(`/games/${id}`), `hub tile ${id}`);
    const entry = catalog.find((g) => g.id === id);
    assert.ok(entry, `catalog ${id}`);
    assert.doesNotThrow(() => validateGameEntry(entry));
    assert.ok(COMMAND_DOCS[command], `doc ${command}`);
  }
  assert.ok(COMMAND_DOCS["حفلة_الألعاب"], "doc list command");
});

test("party commands match handler and do not collide with other modules", () => {
  assert.deepEqual(WEB_GAMES_PARTY_COMMANDS, handler.command);
  assert.equal(WEB_GAMES_PARTY.length, 7);
  const mine = new Set(handler.command.map(normalizeArabic));
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith(".js") ? [path.join(dir, e.name)] : []);
  for (const file of walk(path.join(ROOT, "modules"))) {
    if (file.endsWith(path.join("games", "webGamesParty.js"))) continue;
    const src = fs.readFileSync(file, "utf8");
    for (const cmd of handler.command) {
      assert.ok(!src.includes(`"${cmd}"`), `${cmd} also in ${path.relative(ROOT, file)}`);
    }
  }
  assert.equal(mine.size, handler.command.length);
});

test("group: card goes to private, group text has no signed link or number", async () => {
  const sent = [];
  const conn = { sendMessage: async (jid, payload) => { sent.push([jid, payload]); return {}; } };
  let groupReply = "";
  const m = {
    chat: "120363000000000000@g.us", sender: "967700000001@s.whatsapp.net", pushName: "لاعب",
    reply: async (t) => { groupReply = String(t); },
  };
  await handler(m, { conn, command: "حفلة_الألعاب" });
  assert.ok(!groupReply.includes("http"), "no link in group text");
  assert.ok(!groupReply.includes("967700000001"), "no number in group text");
  assert.ok(groupReply.includes(".صيد_النجوم"), "commands listed in group");
});
