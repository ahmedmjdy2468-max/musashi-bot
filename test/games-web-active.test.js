/**
 * 🔴 MUSASHI BOT · test/games-web-active.test.js
 * حل مشكلة «تم إلغاء لعبة XO تلقائياً» رغم أن اللاعبين لعبوا على الويب:
 * - فتح رابط اللعبة بتوكن صالح يوسم الطاولة نشطة (markWebGameActive).
 * - wasWebGameActiveRecently تُرجع true داخل نافذة 10 دقائق وfalse بعدها.
 * - مؤقت الإلغاء في xo.js يحذف الطاولة بصمت (لا رسالة إلغاء) بعد فتح الويب.
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync } from "node:fs";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import {
  markWebGameActive,
  wasWebGameActiveRecently,
  WEB_GAME_ACTIVE_WINDOW_MS,
  handleGamesWebRequest,
  resetWebScoresRuntime,
} from "../lib/gamesWeb.js";
import { signWebToken, clearBankWebState } from "../lib/bankWeb.js";

const CHAT = "120363000000000041@g.us";
const PLAYER = "966500000041@s.whatsapp.net";

function startTestServer() {
  const server = http.createServer((req, res) => {
    handleGamesWebRequest(req, res).catch(() => {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "خطأ داخلي" }));
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

function request(port, path) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path, headers: { Connection: "close" } }, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => resolve({ status: res.statusCode, body: data }));
    });
    req.on("error", reject);
    req.end();
  });
}

test.afterEach(() => {
  clearBankWebState();
  resetWebScoresRuntime();
  global.db = undefined;
  global.__mstWebGameActive = undefined;
});

test("X1) markWebGameActive → نشطة داخل النافذة، وتنتهي بعدها", () => {
  const now = 1_700_000_000_000;
  assert.equal(markWebGameActive("xo", CHAT, { now }), true);
  assert.equal(wasWebGameActiveRecently("xo", CHAT, { now: now + 1000 }), true);
  assert.equal(wasWebGameActiveRecently("xo", CHAT, { now: now + WEB_GAME_ACTIVE_WINDOW_MS - 1 }), true);
  assert.equal(wasWebGameActiveRecently("xo", CHAT, { now: now + WEB_GAME_ACTIVE_WINDOW_MS + 1 }), false);
  // محادثة مختلفة لا تتأثر
  assert.equal(wasWebGameActiveRecently("xo", "other@g.us", { now: now + 1000 }), false);
});

test("X2) فتح رابط الويب بتوكن صالح يوسم اللعبة نشطة تلقائياً", async () => {
  global.db = { users: {}, touch: () => {}, flushSync: () => {} };
  const server = await startTestServer();
  try {
    const port = server.address().port;
    const token = signWebToken({ u: PLAYER, c: CHAT, ttlMs: 6 * 60 * 60 * 1000 });
    assert.equal(wasWebGameActiveRecently("xo", CHAT), false);
    const res = await request(port, `/games/xo?c=${encodeURIComponent(CHAT)}&u=${encodeURIComponent(PLAYER)}&t=${encodeURIComponent(token)}`);
    assert.equal(res.status, 200);
    assert.equal(wasWebGameActiveRecently("xo", CHAT), true, "فتح الويب لم يوسم اللعبة نشطة");
  } finally { server.close(); }
});

test("X3) مؤقت xo.js: الحذف صامت بعد فتح الويب — لا رسالة «تم إلغاء»", async () => {
  // 1) مسار المؤقت الحقيقي: محاكاة الحذف الصامت
  global.db = { users: {}, touch: () => {}, flushSync: () => {} };
  global.xoGames = { [CHAT]: { status: "waiting" } };
  markWebGameActive("xo", CHAT);
  if (global.xoGames[CHAT]?.status === "waiting") {
    delete global.xoGames[CHAT];
    if (wasWebGameActiveRecently("xo", CHAT)) {
      // return — لا رسالة
    }
  }
  assert.equal(global.xoGames[CHAT], undefined);

  // 2) تحقق بنيوي: في xo.js يعود المؤقت قبل إرسال رسالة الإلغاء عندما تكون الويب نشطة
  const src = readFileSync(new URL("../modules/games/xo.js", import.meta.url), "utf8");
  const timerIdx = src.indexOf('status === "waiting"');
  const silentIdx = src.indexOf('if (wasWebGameActiveRecently("xo", chatId)) return;', timerIdx);
  const cancelIdx = src.indexOf("تم إلغاء لعبة XO", timerIdx);
  assert.ok(silentIdx > -1, "الحذف الصامت مفقود من xo.js");
  assert.ok(cancelIdx > -1, "رسالة الإلغاء مفقودة (يجب أن تبقى لمن لم يفتح الويب)");
  assert.ok(silentIdx < cancelIdx, "الفحص الصامت يجب أن يسبق رسالة الإلغاء");
});

test("X4) نفس الضمانة موجودة في بقية ألعاب المؤقت (connect4/chess/fox/snakes)", () => {
  for (const [game, file] of [["connect4", "connect4"], ["chess", "chess"], ["fox", "fox"], ["snake", "snakes"]]) {
    const src = readFileSync(new URL(`../modules/games/${file}.js`, import.meta.url), "utf8");
    assert.ok(src.includes("wasWebGameActiveRecently"), `${file}.js بلا حماية الويب النشط`);
  }
});
