/**
 * 🔱 MUSASHI BOT · test/chess-standalone.test.js
 * اختبارات واجهة الشطرنج المستقلة الجديدة (/chess2/):
 * - خادم الألعاب يقدّم مجلد chess-standalone بقائمة بيضاء صارمة (بلا مسارات متغيرة)
 * - حجب مسارات التسلل والملفات غير المسموحة
 * - باني الرابط chessStandaloneLink/Line (نفس نمط gameLink الموقّع)
 * - جسر bridge.js يحافظ على تسجيل النتائج في ملف اللاعب (نفس عقد الصفحة الأصلية)
 * - الربط بأمر .شطرنج سطر إضافي دون تعديل السطر القديم
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  startGamesWebServer,
  chessStandaloneLink,
  chessStandaloneLine,
} from "../lib/gamesWeb.js";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

const CHAT = "120363000000000002@g.us";
const PLAYER = "966500000003@s.whatsapp.net";
const STANDALONE_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "lib",
  "webgames",
  "chess-standalone"
);

function request(port, reqPath) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, path: reqPath, method: "GET", headers: { Connection: "close" } },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => resolve({ status: res.statusCode, body: data, type: res.headers["content-type"] || "" }));
      }
    );
    req.on("error", reject);
    req.end();
  });
}

test.afterEach(() => {
  const server = global.__gamesWebServer;
  if (server?.listening) {
    server.closeAllConnections?.();
    server.close();
  }
  delete global.__gamesWebServer;
  delete process.env.GAMES_URL;
});

test("CS1) المجلد يُقدَّم بالكامل بأنواع محتوى صحيحة", async () => {
  process.env.GAMES_URL = "https://games.example.com";
  const { server } = startGamesWebServer({ host: "127.0.0.1", port: 0 });
  await new Promise((r) => (server.listening ? r() : server.once("listening", r)));
  const port = server.address().port;

  const index = await request(port, "/chess2/");
  assert.equal(index.status, 200);
  assert.match(index.type, /text\/html/);
  assert.match(index.body, /\.\/style\.css/);
  assert.match(index.body, /\.\/app\.js/);
  assert.match(index.body, /\.\/bridge\.js/);

  for (const [file, type] of [
    ["/chess2/style.css", /text\/css/],
    ["/chess2/app.js", /javascript/],
    ["/chess2/chess-engine.js", /javascript/],
    ["/chess2/bridge.js", /javascript/],
  ]) {
    const res = await request(port, file);
    assert.equal(res.status, 200, file);
    assert.match(res.type, type, file);
  }
});

test("CS2) القائمة البيضاء صارمة — الملفات غير المسجّلة ومحاولات التسلل مرفوضة", async () => {
  process.env.GAMES_URL = "https://games.example.com";
  const { server } = startGamesWebServer({ host: "127.0.0.1", port: 0 });
  await new Promise((r) => (server.listening ? r() : server.once("listening", r)));
  const port = server.address().port;

  assert.equal((await request(port, "/chess2/nope.js")).status, 404);
  assert.equal((await request(port, "/chess2/README.md")).status, 404);
  assert.equal((await request(port, "/chess2/%2e%2e%2fcore%2fchessEngine.js")).status, 404);
  assert.equal((await request(port, "/chess2/..%2F..%2Fpackage.json")).status, 404);
  assert.equal((await request(port, "/chess2/musashi-ui.js")).status, 404);
});

test("CS3) باني الرابط — موقّع على /chess2/ ويتخلّى بأمان بلا GAMES_URL", () => {
  process.env.GAMES_URL = "https://games.example.com";
  const link = chessStandaloneLink(CHAT, PLAYER, "أحمد");
  assert.ok(link);
  assert.match(link, /^https:\/\/games\.example\.com\/chess2\/\?/);
  assert.match(link, /t=/);
  assert.match(link, /u=/);
  assert.match(chessStandaloneLine(CHAT, PLAYER, "أحمد"), /واجهة الشطرنج المطورة/);

  delete process.env.GAMES_URL;
  assert.equal(chessStandaloneLink(CHAT, PLAYER), null);
  assert.equal(chessStandaloneLine(CHAT, PLAYER), "");
});

test("CS4) جسر bridge.js يحافظ على عقد تسجيل النتائج الأصلي", () => {
  const bridge = fs.readFileSync(path.join(STANDALONE_DIR, "bridge.js"), "utf8");
  // نفس عقد الصفحة الأصلية: POST /api/chess/result بقيم win/loss/draw
  assert.match(bridge, /\/api\/chess\/result/);
  assert.match(bridge, /"win"/);
  assert.match(bridge, /"loss"/);
  assert.match(bridge, /"draw"/);
  assert.match(bridge, /checkmate/);
  // نبض حيّ مثل الصفحة الأصلية
  assert.match(bridge, /\/api\/games\/heartbeat/);
  // يستمع لحدث نهاية اللعبة من الواجهة ولا يعدّل منطقها
  assert.match(bridge, /game-over/);
  assert.match(bridge, /MusashiChess/);
  // يعمل فقط برابط موقّع
  assert.match(bridge, /get\("t"\)/);

  const index = fs.readFileSync(path.join(STANDALONE_DIR, "index.html"), "utf8");
  assert.match(index, /<script src="\.\/bridge\.js" defer><\/script>/);
  // app.js يستورد المحرك من نفس المجلد (نمط الحزمة الأصلية)
  const app = fs.readFileSync(path.join(STANDALONE_DIR, "app.js"), "utf8");
  assert.match(app, /from "\.\/chess-engine\.js"/);
  // المحرك يحوي قوانين اللعبة الكاملة
  const engine = fs.readFileSync(path.join(STANDALONE_DIR, "chess-engine.js"), "utf8");
  assert.match(engine, /export function chessLegalMoves/);
  assert.match(engine, /export function chessStatus/);
  assert.match(engine, /export function chessFen/);
});

test("CS5) الربط بأمر .شطرنج — سطر إضافي والسطر القديم سليم", () => {
  const src = fs.readFileSync(
    path.join(STANDALONE_DIR, "..", "..", "..", "modules", "games", "chess.js"),
    "utf8"
  );
  assert.match(src, /chessStandaloneLine/);
  // السطر القديم (نسخة ويب فورية) ما زال موجوداً
  assert.match(src, /webPlayLine\("chess", chatId, m\.sender, m\.pushName\)/);
  // الجديد يُضاف بعده دون استبداله
  assert.match(src, /webPlayLine\("chess", chatId, m\.sender, m\.pushName\)\}\$\{chessStandaloneLine\(chatId, m\.sender, m\.pushName\)\}/);
});
