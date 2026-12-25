/**
 * شطرنج واحد موحّد /chess/ (كان chess-standalone على /chess2/):
 * - الموحّد يُقدَّم بقائمة بيضاء صارمة
 * - كل المسارات القديمة 302 إليه مع حفظ الاستعلام
 * - باني الرابط يوقّع على /chess/
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startGamesWebServer, chessStandaloneLink, chessStandaloneLine, chessLink } from "../lib/gamesWeb.js";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";
const CHAT = "120363000000000002@g.us";
const PLAYER = "966500000003@s.whatsapp.net";
const UNIFIED_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "lib", "webgames", "chess-unified");

function request(port, reqPath) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, path: reqPath, method: "GET", headers: { Connection: "close" } },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => resolve({ status: res.statusCode, body: data, type: res.headers["content-type"] || "", location: res.headers.location || "" }));
      }
    );
    req.on("error", reject);
    req.end();
  });
}
test.afterEach(() => {
  const server = global.__gamesWebServer;
  if (server?.listening) { server.closeAllConnections?.(); server.close(); }
  delete global.__gamesWebServer;
  delete process.env.GAMES_URL;
});
async function withServer(fn) {
  process.env.GAMES_URL = "https://games.example.com";
  const { server } = startGamesWebServer({ host: "127.0.0.1", port: 0 });
  await new Promise((r) => (server.listening ? r() : server.once("listening", r)));
  return fn(server.address().port);
}

test("CS1) الموحّد /chess/ يُقدَّم بأنواع صحيحة وشاشة اختيار وضع", async () => {
  await withServer(async (port) => {
    const index = await request(port, "/chess/");
    assert.equal(index.status, 200);
    assert.match(index.type, /text\/html/);
    assert.match(index.body, /كيف تريد أن تلعب؟/);
    assert.match(index.body, /id="board" dir="ltr"/);
    for (const [file, type] of [
      ["/chess/style.css", /text\/css/],
      ["/chess/app.js", /javascript/],
      ["/chess/chess-ui-core.js", /javascript/],
      ["/ui/chess-engine.js", /javascript/],
      ["/ui/chess-legend.js", /javascript/],
    ]) {
      const res = await request(port, file);
      assert.equal(res.status, 200, file);
      assert.match(res.type, type, file);
    }
  });
});

test("CS2) قائمة بيضاء صارمة + تحويل كل القديم للموحّد", async () => {
  await withServer(async (port) => {
    assert.equal((await request(port, "/chess/nope.js")).status, 404);
    assert.equal((await request(port, "/chess/%2e%2e%2fcore%2fchessEngine.js")).status, 404);
    assert.equal((await request(port, "/chess2/nope.js")).status, 404);
    const legacy = [
      ["/games/chess?t=TOK", "/chess/?t=TOK&mode=menu"],
      ["/games/chesslegend?t=TOK", "/chess/?t=TOK&mode=engine"],
      ["/chess2/?t=TOK", "/chess/?t=TOK"],
      ["/chess2/online.html?t=TOK&room=7W66H", "/chess/?t=TOK&room=7W66H&mode=room"],
      ["/chess2/style.css", "/chess/style.css"],
    ];
    for (const [from, to] of legacy) {
      const res = await request(port, from);
      assert.equal(res.status, 302, from);
      assert.equal(res.location, to, from);
    }
    // التحويل قبل البوابة لا يمنح وصولًا ويسقط الهوية: c/u/n لا تعبر للهدف،
    // والتوكن غير المقيّد يُرفض عند /chess/ نفسه ببوابة v3.
    const stripped = await request(port, "/games/chess?t=TOK&c=chat@g.us&u=966500000003@s.whatsapp.net&n=%D8%A3%D8%AD%D9%85%D8%AF");
    assert.equal(stripped.status, 302);
    assert.equal(stripped.location, "/chess/?t=TOK&mode=menu");
    assert.equal((await request(port, "/chess/?t=TOK")).status, 401);
  });
});

test("CS3) باني الرابط — موقّع على /chess/ ويتخلّى بأمان بلا GAMES_URL", () => {
  process.env.GAMES_URL = "https://games.example.com";
  const link = chessStandaloneLink(CHAT, PLAYER, "أحمد");
  assert.match(link, /^https:\/\/games\.example\.com\/chess\/\?/);
  assert.equal(chessLink(CHAT, PLAYER, "أحمد").includes("/chess/?"), true);
  assert.match(chessStandaloneLine(CHAT, PLAYER, "أحمد"), /الشطرنج الموحّد/);
  delete process.env.GAMES_URL;
  assert.equal(chessStandaloneLink(CHAT, PLAYER), null);
  assert.equal(chessStandaloneLine(CHAT, PLAYER), "");
});

test("CS4) عقد النتائج/النبض داخل التطبيق الموحّد نفسه (لا جسر منفصل)", () => {
  const app = fs.readFileSync(path.join(UNIFIED_DIR, "app.js"), "utf8");
  assert.match(app, /\/api\/chess\/result/);
  assert.match(app, /\/api\/games\/heartbeat/);
  assert.match(app, /\/api\/rooms/);
  assert.match(app, /from "\/ui\/chess-engine\.js"/);
});

test("CS5) أمر .شطرنج — رابط/زر واحد موحّد", () => {
  const src = fs.readFileSync(path.join(UNIFIED_DIR, "..", "..", "..", "modules", "games", "chess.js"), "utf8");
  assert.match(src, /chessLink/);
  assert.equal((src.match(/openWebviewButton\(/g) || []).length, 1);
  assert.ok(!src.includes("chesslegend"));
});
