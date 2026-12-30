import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import handler, {
  HTML_GAMES, HTML_GAMES_DIR, htmlGamesListText, loadHtmlGame, sendHtmlGame,
} from "../modules/games/htmlGames.js";
import { WEB_GAMES } from "../lib/gamesWeb.js";

function fakeM() {
  const sent = [];
  return {
    sent,
    m: {
      chat: "123@g.us", sender: "111@s.whatsapp.net", pushName: "Tester",
      reply: async (text) => { sent.push({ text }); return { key: { id: "r" } }; },
      react: async () => {},
    },
  };
}

test("html20: 20 games, files, rtl, new-game button, no external refs", () => {
  assert.equal(HTML_GAMES.length, 20);
  assert.equal(handler.command.length, 20); // الدومينو وحدتها الخاصة + شطرنج_المطور
  for (const g of HTML_GAMES) {
    const file = path.join(HTML_GAMES_DIR, g.file);
    assert.ok(fs.existsSync(file), g.file);
    const html = loadHtmlGame(g);
    assert.match(html, /dir="rtl"/, g.file);
    assert.match(html, /(لعبة جديدة|جولة جديدة)/, g.file);
    assert.doesNotMatch(html, /https?:\/\//, g.file);
    assert.ok(WEB_GAMES[g.key], `WEB_GAMES ${g.key}`);
    assert.equal(WEB_GAMES[g.key].file, `html20/${g.file}`);
  }
  assert.match(htmlGamesListText(), /\.اكس_او/);
  assert.match(htmlGamesListText(), /\.اضرب_الهدف/);
});

test("html20: rich via documented sendHtmlApp(sock, jid, html, opts)", async () => {
  const { m } = fakeM();
  const calls = [];
  const game = HTML_GAMES.find((g) => g.key === "rg_snake");
  const mode = await sendHtmlGame(m, { sock: { id: "sock" } }, game, {
    html: "<html>snake</html>",
    checkHtmlApp: () => ({ ok: true, problems: [], warnings: [] }),
    sendHtmlApp: async (sock, jid, html, opts) => calls.push({ sock, jid, html, opts }),
  });
  assert.equal(mode, "rich");
  assert.equal(calls[0].jid, m.chat);
  assert.match(calls[0].opts.label, /الثعبان/);
  assert.deepEqual(calls[0].opts.trustedSources, []);
});

test("html20: sock shim sock.sendHtmlApp(jid, html, opts)", async () => {
  const { m } = fakeM();
  const calls = [];
  const game = HTML_GAMES.find((g) => g.key === "rg_2048");
  const conn = { sock: { sendHtmlApp: async (jid, html, opts) => calls.push({ jid, opts }) } };
  const mode = await sendHtmlGame(m, conn, game, { html: "<html></html>", checkHtmlApp: () => ({ ok: true }) });
  assert.equal(mode, "rich");
  assert.equal(calls[0].jid, m.chat);
});

test("html20: webview/text fallback when rich fails or audit fails", async () => {
  const { sent, m } = fakeM();
  const game = HTML_GAMES.find((g) => g.key === "rg_chess");
  const conn = { sendMessage: async (jid, payload) => { sent.push({ jid, payload }); return { key: { id: "x" } }; } };
  const mode = await sendHtmlGame(m, conn, game, {
    html: "<html></html>", link: "https://example.test/games/rg_chess",
    checkHtmlApp: () => ({ ok: false, problems: ["x"] }),
    sendHtmlApp: async () => { throw new Error("must not send"); },
  });
  assert.equal(mode, "webview");
  assert.match(JSON.stringify(sent), /الشطرنج/);
});

test("html20: package.json uses modified baileys fork", () => {
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(pkg.dependencies["@whiskeysockets/baileys"], "github:Yudzxml/baileys");
  assert.equal(pkg.dependencies.baileys, "github:Yudzxml/baileys");
});
