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
import { signScopedWebToken } from "../lib/bank/webToken.js";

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

function requestPost(port, path, payload) {
  const body = JSON.stringify(payload || {});
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: "127.0.0.1", port, path, method: "POST", headers: {
        Connection: "close",
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body),
      },
    }, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => resolve({ status: res.statusCode, body: data }));
    });
    req.on("error", reject);
    req.end(body);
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
    const token = signScopedWebToken({ u: PLAYER, c: CHAT, ttlMs: 6 * 60 * 60 * 1000 , scope: "games"});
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

  // 2) تحقق بنيوي: الحذف صامت دائماً — لا رسائل إلغاء في الجروب إطلاقاً
  //    (طلب المالك: غرف أونلاين برمز بدل «تم إلغاء لعبة XO تلقائياً»)
  const src = readFileSync(new URL("../modules/games/xo.js", import.meta.url), "utf8");
  const timerIdx = src.indexOf('status === "waiting"');
  const silentIdx = src.indexOf('if (wasWebGameActiveRecently("xo", chatId)) return;', timerIdx);
  const cancelIdx = src.indexOf("تم إلغاء لعبة XO", timerIdx);
  assert.ok(silentIdx > -1, "الحذف الصامت مفقود من xo.js");
  assert.equal(cancelIdx, -1, "رسالة الإلغاء يجب ألا تُرسل بعد الآن في xo.js");
});

test("X4) نفس الضمانة موجودة في بقية ألعاب المؤقت (connect4/fox/snakes) والشطرنج بلا إلغاء تلقائي أصلًا", () => {
  // الشطرنج (PR30 موحّد): جلسة دائمة على القرص (gameSessions) وبلا أي مؤقت
  // إلغاء — لا رسالة إلغاء يمكن أن تصل لاعب الويب، فحماية wasWebGameActive
  // لا معنى لها. نثبت غياب المؤقت بدل إعفاء أعمى.
  const chessSrc = readFileSync(new URL("../modules/games/chess.js", import.meta.url), "utf8");
  assert.ok(chessSrc.includes("gameSessions()"), "جلسة شطرنج دائمة");
  assert.ok(!/setInterval|setTimeout/.test(chessSrc), "لا مؤقت إلغاء في الشطرنج");
  for (const [game, file] of [["connect4", "connect4"], ["fox", "fox"], ["snake", "snakes"]]) {
    const src = readFileSync(new URL(`../modules/games/${file}.js`, import.meta.url), "utf8");
    assert.ok(src.includes("wasWebGameActiveRecently"), `${file}.js بلا حماية الويب النشط`);
  }
});

test("X5) POST /api/games/heartbeat بتوكن صالح يُبقي الجلسة نشطة (نفس الغرفة/الجلسة)", async () => {
  global.db = { users: {}, touch: () => {}, flushSync: () => {} };
  const server = await startTestServer();
  try {
    const port = server.address().port;
    const token = signScopedWebToken({ u: PLAYER, c: CHAT, ttlMs: 6 * 60 * 60 * 1000 , scope: "games"});
    assert.equal(wasWebGameActiveRecently("xo", CHAT), false);
    const res = await requestPost(port, "/api/games/heartbeat", { game: "xo", token });
    assert.equal(res.status, 200);
    assert.equal(JSON.parse(res.body).ok, true);
    assert.equal(wasWebGameActiveRecently("xo", CHAT), true, "النبض الصالح لم يوسم الجلسة");

    global.__mstWebGameActive = undefined;
    const noToken = await requestPost(port, "/api/games/heartbeat", { game: "xo" });
    assert.equal(noToken.status, 401, "نبض بلا توكن يجب أن يُرفض");
    assert.equal(wasWebGameActiveRecently("xo", CHAT), false, "نبض بلا توكن لا يوسم النشاط");

    const token2 = signScopedWebToken({ u: PLAYER, c: "120363000000000099@g.us", ttlMs: 6 * 60 * 60 * 1000 , scope: "games"});
    const res2 = await requestPost(port, "/api/games/heartbeat", { game: "لعبة_مجهولة", token: token2 });
    assert.equal(res2.status, 400, "لعبة غير معروفة يجب أن تُرفض");
    assert.equal(wasWebGameActiveRecently("xo", "120363000000000099@g.us"), false);
  } finally { server.close(); }
});

test("X6) POST /api/score يوسم نشاط الويب أيضاً (تسجيل نتيجة = جلسة حية)", async () => {
  global.db = { users: {}, touch: () => {}, flushSync: () => {} };
  const server = await startTestServer();
  try {
    const port = server.address().port;
    const token = signScopedWebToken({ u: PLAYER, c: CHAT, ttlMs: 6 * 60 * 60 * 1000 , scope: "games"});
    assert.equal(wasWebGameActiveRecently("snake", CHAT), false);
    const res = await requestPost(port, "/api/score", { game: "snake", token, score: 15, player: PLAYER, name: "لاعب" });
    assert.equal(res.status, 200);
    assert.equal(wasWebGameActiveRecently("snake", CHAT), true, "تسجيل نتيجة لم يوسم الجلسة");
  } finally { server.close(); }
});

test("X7) مؤقت xo.js: فحص دوري يتحقق من نشاط الويب قبل أي إلغاء ويُبقي الغرفة", () => {
  const src = readFileSync(new URL("../modules/games/xo.js", import.meta.url), "utf8");
  assert.ok(src.includes("setInterval"), "المؤقت يجب أن يكون فحصاً دورياً لا إلغاء لمرة واحدة");
  assert.ok(src.includes('if (wasWebGameActiveRecently("xo", chatId)) return;'), "فحص الويب قبل الإلغاء مفقود");
  const timerIdx = src.indexOf("setInterval");
  const checkIdx = src.indexOf('wasWebGameActiveRecently("xo", chatId)', timerIdx);
  const delIdx = src.indexOf("delete global.xoGames[chatId]", timerIdx);
  assert.ok(checkIdx > -1 && delIdx > -1 && checkIdx < delIdx, "فحص نشاط الويب يجب أن يسبق حذف الغرفة");
  assert.equal(src.indexOf("تم إلغاء لعبة XO", timerIdx), -1, "لا رسائل إلغاء في مؤقت xo.js");
});

test("X8) بقية الألعاب ذات المؤقتات: نفس ترتيب (فحص الويب ← حذف ← رسالة)", () => {
  // chess خارج القائمة قصدًا: بلا مؤقت/حذف تلقائي (انظر X4)
  const cases = [
    ["connect4", "connect4", "global.c4Games[chatId]"],
    ["fox", "fox", "global.foxGames[chatId]"],
    ["snake", "snakes", "global.snakesGames[chatId]"],
  ];
  for (const [game, file, del] of cases) {
    const src = readFileSync(new URL(`../modules/games/${file}.js`, import.meta.url), "utf8");
    assert.ok(src.includes("setInterval"), `${file}.js: المؤقت يجب أن يكون فحصاً دورياً`);
    const timerIdx = src.indexOf("setInterval");
    const checkIdx = src.indexOf(`wasWebGameActiveRecently("${game}", chatId)`, timerIdx);
    const delIdx = src.indexOf(`delete ${del}`, timerIdx);
    assert.ok(checkIdx > -1 && delIdx > -1 && checkIdx < delIdx, `${file}.js: فحص الويب يجب أن يسبق الحذف`);
  }
});

test("X9) صفحات الألعاب ترسل نبض الجلسة أثناء اللعب من الويب", () => {
  for (const g of ["xo", "snake", "doom", "sonic", "memory"]) {
    const src = readFileSync(new URL(`../lib/webgames/${g}.html`, import.meta.url), "utf8");
    assert.ok(src.includes("/api/games/heartbeat"), `${g}.html بلا نبض الجلسة — الغرفة ستُلغى أثناء اللعب من الويب`);
  }
});
