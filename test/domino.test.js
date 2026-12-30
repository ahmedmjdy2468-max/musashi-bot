import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import handler, { DOMINO_HTML_PATH, loadDominoHtml, sendDomino } from "../modules/games/domino.js";

function fakeM() {
  const sent = [];
  const m = {
    chat: "123@g.us",
    sender: "111@s.whatsapp.net",
    pushName: "Tester",
    reply: async (text) => { sent.push({ text }); return { key: { id: "r" } }; },
    react: async () => {},
  };
  return { sent, m };
}

test("domino: command metadata and bundled single-file game", () => {
  assert.deepEqual(handler.command, ["دومينو"]);
  assert.deepEqual(handler.aliases, ["domino"]);
  assert.equal(handler.category, "games");
  assert.ok(fs.existsSync(DOMINO_HTML_PATH));
  const html = loadDominoHtml();
  assert.match(html, /dir="rtl"/);
  assert.match(html, /تمرير/);
  assert.match(html, /لعبة جديدة/);
  assert.doesNotMatch(html, /https?:\/\//); // ملف واحد بلا روابط خارجية
});

test("domino: richResponseMessage via documented sendHtmlApp when available", async () => {
  const { m } = fakeM();
  const calls = [];
  const conn = {
    sock: {},
    sendHtmlApp: async (sock, jid, html, opts) => { calls.push({ jid, html, opts }); },
    sendMessage: async () => { throw new Error("must not fall back"); },
  };
  const mode = await sendDomino(m, conn, { html: "<html>domino</html>" });
  assert.equal(mode, "rich");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].jid, m.chat);
  assert.match(calls[0].opts.label, /دومينو/);
});

test("domino: webview card / text fallback without sendHtmlApp", async () => {
  const { sent, m } = fakeM();
  const conn = {
    sendMessage: async (jid, payload) => { sent.push({ jid, payload }); return { key: { id: "x" } }; },
  };
  const mode = await sendDomino(m, conn, { html: "<html></html>", link: "https://example.test/games/domino" });
  assert.equal(mode, "webview");
  assert.match(JSON.stringify(sent), /دومينو MUSASHI/);
});
