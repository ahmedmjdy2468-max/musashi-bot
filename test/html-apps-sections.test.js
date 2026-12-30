import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { buildLauncherHtml, escapeHtml, sendHtmlAppMessage, sendShinyLauncher } from "../lib/htmlApp.js";
import htmlGamesHandler from "../modules/games/htmlGames.js";

test("htmlApp: shiny transparent launcher, green CTA to original section, escaped", async () => {
  const html = buildLauncherHtml({ icon: "🏦", title: "بنك <script>", url: "https://app.musashi.cc.cd/bank?t=x&y=1", button: "🏦 افتح البنك" });
  assert.match(html, /dir="rtl"/);
  assert.match(html, /background:transparent/);
  assert.match(html, /backdrop-filter:blur/);
  assert.match(html, /animation:shine/);
  assert.match(html, /#00a884/);
  assert.match(html, /href="https:\/\/app\.musashi\.cc\.cd\/bank\?t=x&amp;y=1"/);
  assert.doesNotMatch(html, /<script>/);
  assert.equal(escapeHtml("<a>"), "&lt;a&gt;");
  // لا لقطات أقسام بعد الآن — الأقسام الأصلية ببطاقاتها
  for (const f of ["bank/portal.js","gacha/gachaPortal.js","weapons/portal.js","games/hub.js","bank/top.js","bank/panel_link.js","games/catalog.js","games/arcadePortal.js"]) {
    const src = fs.readFileSync(new URL(`../modules/${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /buildSectionHtml/, f);
  }
  const calls = [];
  const ok = await sendShinyLauncher({ chat: "1@s.whatsapp.net" }, { sock: {} },
    { icon: "🏦", title: "بنك", url: "https://app.musashi.cc.cd/bank?t=x", button: "افتح" },
    { checkHtmlApp: () => ({ ok: true }), sendHtmlApp: async (sock, jid, html, opts) => calls.push(opts) });
  assert.equal(ok, true);
  assert.deepEqual(calls[0].trustedSources, ["https://app.musashi.cc.cd"]);
});

test("htmlApp: sendHtmlApp rich + fallback false without helper", async () => {
  const m = { chat: "1@s.whatsapp.net" };
  const calls = [];
  const ok = await sendHtmlAppMessage(m, { sock: { id: "s" } },
    { html: "<html></html>", title: "بنك", label: "🏦 افتح" },
    { checkHtmlApp: () => ({ ok: true }), sendHtmlApp: async (sock, jid, html, opts) => calls.push({ jid, opts }) });
  assert.equal(ok, true);
  assert.equal(calls[0].jid, m.chat);
  const bad = await sendHtmlAppMessage(m, { sock: {} },
    { html: "<html></html>", title: "بنك", label: "🏦" },
    { checkHtmlApp: () => ({ ok: false }) });
  assert.equal(bad, false);
});

test("chess: developer command registered, board/pieces/difficulty/sound/promo", () => {
  assert.ok(htmlGamesHandler.command.includes("شطرنج_المطور"));
  assert.ok(htmlGamesHandler.command.includes("شطرنج_موساشي"));
  const html = fs.readFileSync(new URL("../lib/webgames/html20/chess.html", import.meta.url), "utf8");
  for (const g of ["♔", "♕", "♖", "♗", "♘", "♙", "♚", "♛", "♜", "♝", "♞", "♟"]) assert.ok(html.includes(g), g);
  for (const s of ["سهل", "متوسط", "محترف", "تراجع", "جولة جديدة", "استسلام", "promo", "abcdefgh"]) assert.ok(html.includes(s), s);
  assert.doesNotMatch(html, /https?:\/\//);
});

test("chess engine: 20 opening moves, mate, castling, en passant, promotion", () => {
  const html = fs.readFileSync(new URL("../lib/webgames/html20/chess.html", import.meta.url), "utf8");
  const engine = html.split("/*ENGINE_START*/")[1].split("/*ENGINE_END*/")[0];
  const ctx = vm.createContext({ VAL: { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 } });
  vm.runInContext(engine, ctx);
  const { initialState, legalMoves, apply } = ctx;
  let st = initialState();
  assert.equal(legalMoves(st, "w").length, 20);
  const play = (st, fr, fc, tr, tc, extra = {}) => {
    const m = legalMoves(st, st.turn).find((x) => x.from[0] === fr && x.from[1] === fc && x.to[0] === tr && x.to[1] === tc);
    assert.ok(m, `${fr},${fc}->${tr},${tc}`);
    return apply(st, { ...m, ...extra });
  };
  // fool's mate: f3 e5 g4 Qh4#
  st = play(st, 6, 5, 5, 5); st = play(st, 1, 4, 3, 4);
  st = play(st, 6, 6, 4, 6); st = play(st, 0, 3, 4, 7);
  assert.equal(legalMoves(st, "w").length, 0);
  // castling
  st = initialState();
  st = play(st, 6, 4, 4, 4); st = play(st, 1, 4, 3, 4);
  st = play(st, 7, 6, 5, 5); st = play(st, 0, 1, 2, 2);
  st = play(st, 7, 5, 3, 1); st = play(st, 1, 0, 2, 0);
  st = play(st, 7, 4, 7, 6);
  assert.equal(st.bd[7][6].t, "k"); assert.equal(st.bd[7][5].t, "r");
  // en passant
  st = initialState();
  st = play(st, 6, 4, 4, 4); st = play(st, 1, 0, 2, 0);
  st = play(st, 4, 4, 3, 4); st = play(st, 1, 3, 3, 3);
  st = play(st, 3, 4, 2, 3);
  assert.equal(st.bd[2][3].t, "p"); assert.equal(st.bd[3][3], null);
  // promotion choice
  st = initialState();
  st.bd[1][0] = { t: "p", c: "w" }; st.bd[0][0] = null; st.turn = "w";
  st = play(st, 1, 0, 0, 0, { promoType: "n" });
  assert.equal(st.bd[0][0].t, "n");
});
