/**
 * 🔱 MUSASHI BOT · test/games-web.test.js
 * اختبارات ألعاب الويب التي تُفتح داخل متصفح واتساب الداخلي:
 * - خادم node:http يقدّم الألعاب من lib/webgames/ ويسجل النقاط عبر /api/score
 * - لوحة النقاط لكل محادثة + حفظ أفضل نتيجة في UltraDB
 * - زر «افتح للعب» (open_webview داخل واتساب) في بطاقة .دوم + سطر نسخة الويب في الألعاب النصية
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

import {
  startGamesWebServer,
  recordWebScore,
  resetWebScoresRuntime,
  getWebScores,
  getWebLeaderboard,
  gameLink,
  webPlayLine,
  WEB_GAMES,
  startPlaySession,
} from "../lib/gamesWeb.js";
import { signWebToken, clearBankWebState } from "../lib/bankWeb.js";
import { signScopedWebToken } from "../lib/bank/webToken.js";
import doom from "../modules/games/doom.js";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

const CHAT = "120363000000000002@g.us";
const PLAYER = "966500000003@s.whatsapp.net";

function setupDb() {
  global.db = {
    users: {},
    groups: {},
    settings: {},
    touch: () => {},
    flushSync: () => {},
  };
}

function makeM(overrides = {}) {
  const replies = [];
  const reacts = [];
  return {
    replies,
    reacts,
    chat: overrides.chat || CHAT,
    sender: overrides.sender || PLAYER,
    pushName: overrides.pushName || "أحمد",
    args: overrides.args || [],
    command: overrides.command || "دوم",
    mentionedJid: overrides.mentionedJid || [],
    reply: async (t) => {
      replies.push(t);
      return { key: { id: "reply" } };
    },
    react: async (e) => {
      reacts.push(e);
    },
  };
}

function makeConn() {
  const sent = [];
  return {
    sent,
    sendMessage: async (chat, payload, opts) => {
      sent.push({ chat, payload, opts });
      return { key: { id: "msg" } };
    },
  };
}

function startTestServer() {
  const { server } = startGamesWebServer({ host: "127.0.0.1", port: 0 });
  return new Promise((resolve) => {
    if (server.listening) return resolve(server);
    server.once("listening", () => resolve(server));
  });
}

function request(port, path, { method = "GET", body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        path,
        method,
        headers: { Connection: "close", ...(body ? { "Content-Type": "application/json" } : {}) },
      },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => resolve({ status: res.statusCode, body: data }));
      }
    );
    req.on("error", reject);
    if (body) req.write(body);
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
  resetWebScoresRuntime();
  clearBankWebState();
  global.db = undefined;
  delete process.env.GAMES_URL;
});

test("W1) خادم الألعاب يقدّم صفحات HTML5 بحقوق AHMED MAGDI ويرفض غير المعروفة", async () => {
  setupDb();
  const server = await startTestServer();
  const port = server.address().port;
  assert.ok(Number.isFinite(port) && port > 0, "لم يبدأ الخادم على منفذ صحيح");

  const page = await request(port, "/games/doom");
  assert.equal(page.status, 200);
  assert.match(page.body, /DOOM MAZE 3D/);
  assert.match(page.body, /AHMED MAGDI/);
  assert.match(page.body, /api\/score/);

  for (const key of ["xo", "sonic", "snake", "memory"]) {
    assert.equal(WEB_GAMES[key].file.endsWith(".html"), true, `${key} بدون ملف`);
  }
  const missing = await request(port, "/games/not-a-game");
  assert.equal(missing.status, 404);
  const health = await request(port, "/health");
  assert.equal(health.status, 200);
  assert.match(health.body, /MUSASHI/);
});

test("W2) تسجيل النقاط عبر /api/score وقراءتها من لوحة النقاط", async () => {
  setupDb();
  const server = await startTestServer();
  const port = server.address().port;

  const noToken = await request(port, "/api/score", {
    method: "POST",
    body: JSON.stringify({ game: "doom", chat: CHAT, player: PLAYER, name: "أحمد", score: 850 }),
  });
  assert.equal(noToken.status, 401, "تسجيل النقاط بدون توكن يجب أن يُرفض");

  const session = startPlaySession(PLAYER, "doom", { now: Date.now() - 120_000 });
  const posted = await request(port, "/api/score", {
    method: "POST",
    body: JSON.stringify({ game: "doom", name: "أحمد", score: 850, token: signScopedWebToken({ u: PLAYER, c: CHAT, scope: "games" }), sessionId: session.sessionId }),
  });
  assert.equal(posted.status, 200, posted.body);
  const result = JSON.parse(posted.body);
  assert.equal(result.ok, true);
  assert.equal(result.rank, 1);
  assert.ok(result.reward >= 5, `النقاط القياسية الجديدة تمنح كوكيز: ${posted.body}`);
  assert.equal(global.db.users[PLAYER].mon, result.reward);

  const listed = await request(port, `/api/scores?game=doom&chat=${encodeURIComponent(CHAT)}`);
  assert.equal(listed.status, 200);
  const scores = JSON.parse(listed.body).scores;
  assert.equal(scores.length, 1);
  assert.equal(scores[0].score, 850);

  const board = getWebLeaderboard("doom", CHAT);
  assert.ok(board.includes("لوحة نقاط DOOM MAZE 3D"));
  assert.ok(board.includes("850"));
  assert.ok(board.includes("AHMED MAGDI"));

  const bad = await request(port, "/api/score", {
    method: "POST",
    body: JSON.stringify({ game: "خبيث", score: 5, token: signScopedWebToken({ u: PLAYER, c: CHAT, scope: "games" }) }),
  });
  assert.equal(bad.status, 400);

  const tampered = await request(port, "/api/score", {
    method: "POST",
    body: JSON.stringify({
      game: "doom",
      score: 9999,
      // عدّل حرفاً في المنتصف: آخر حرف base64url قد يحمل بتات حشو فقط فيبقى التوكن صالحاً
      token: (() => { const t = signScopedWebToken({ u: PLAYER, c: CHAT, scope: "games" }); const i = Math.floor(t.length / 2); return t.slice(0, i) + (t[i] === "A" ? "B" : "A") + t.slice(i + 1); })(),
    }),
  });
  assert.equal(tampered.status, 401, "توكن معدّل يجب أن يُرفض");
});

test("W3) أفضل نتيجة تُحفَظ في UltraDB والنتائج غير الصالحة تُرفض", async () => {
  setupDb();
  const first = await recordWebScore({ game: "sonic", chat: CHAT, player: PLAYER, name: "أحمد", score: 120 });
  assert.equal(first.ok, true);
  assert.equal(first.isNewBest, true);
  const worse = await recordWebScore({ game: "sonic", chat: CHAT, player: PLAYER, name: "أحمد", score: 30 });
  assert.equal(worse.isNewBest, false);
  assert.equal(global.db.users[PLAYER].webGames.sonic, 120);
  assert.ok(Array.isArray(global.db.webGameBoards[`sonic|${CHAT}`]), "اللوحة تُحفظ في UltraDB");

  assert.equal((await recordWebScore({ game: "sonic", chat: CHAT, player: PLAYER, score: -5 })).ok, false);
  assert.equal((await recordWebScore({ game: "لا_يوجد", chat: CHAT, player: PLAYER, score: 5 })).ok, false);
  assert.equal(getWebScores("sonic", CHAT)[0].score, 120);
});

test("W4) دوم الفردية ترسل بطاقة بلا روابط ظاهرة + .دوم نقاط تعرض اللوحة", async () => {
  setupDb();
  process.env.GAMES_URL = "https://games.example.com";
  const conn = makeConn();
  const m = makeM({ command: "دوم" });
  await doom(m, { conn });
  assert.equal(conn.sent.length, 1, "لم تُرسل بطاقة اللعبة");
  const payload = conn.sent[0].payload;
  assert.match(String(payload.text), /DOOM MAZE 3D/);
  assert.ok(!String(payload.text).includes("https://"), "نص البطاقة بلا أي رابط — الرابط داخل زر open_webview فقط");
  delete process.env.GAMES_URL;

  await recordWebScore({ game: "doom", chat: CHAT, player: PLAYER, name: "أحمد", score: 500 });
  const m2 = makeM({ command: "دوم", args: ["نقاط"] });
  await doom(m2, { conn, args: ["نقاط"] });
  assert.ok(String(m2.replies[0]).includes("500"), "لوحة النقاط لا تعرض النتيجة");
});

test("W5) روابط الألعاب تحترم GAMES_URL وتظهر كنسخة ويب في الألعاب النصية", () => {
  setupDb();
  process.env.GAMES_URL = "https://games.example.com";
  const link = gameLink("xo", CHAT, PLAYER, "أحمد");
  assert.ok(link.startsWith("https://games.example.com/games/xo"));
  assert.ok(link.includes("t=v3.") && !link.includes("u=") && !link.includes("n="), "توكن مقيّد فقط بلا رقم/اسم");

  const snakeLine = webPlayLine("snake", CHAT, PLAYER, "أحمد");
  assert.match(snakeLine, /نسخة ويب فورية/);
  assert.match(snakeLine, /زر CTA/);
  assert.ok(!snakeLine.includes("https://") && !/[?&]t=/.test(snakeLine), "لا رابط/توكن في السطر");

  const chessLine = webPlayLine("chess", CHAT, PLAYER, "أحمد");
  assert.match(chessLine, /نسخة ويب فورية/);
  assert.ok(!chessLine.includes("https://") && !/[?&]t=/.test(chessLine), "لا رابط/توكن في السطر");

  assert.equal(webPlayLine("غير_موجودة", CHAT, PLAYER), "");
});

test("W6) روابط الألعاب HTTPS عام فقط — بلا IP داخلي ولا روابط نصية عند غياب الإعداد", () => {
  setupDb();
  delete process.env.GAMES_URL;
  delete process.env.PUBLIC_WEB_URL;
  assert.equal(gameLink("doom", CHAT, PLAYER), null, "بدون GAMES_URL لا رابط إطلاقاً");
  assert.equal(webPlayLine("doom", CHAT, PLAYER), "", "بدون GAMES_URL لا سطر رابط نصي");

  for (const bad of ["http://172.18.0.147:3000", "http://games.example.com", "https://192.168.1.5", "ليس رابطاً"]) {
    process.env.GAMES_URL = bad;
    assert.equal(gameLink("doom", CHAT, PLAYER), null, `عنوان مرفوض: ${bad}`);
  }

  process.env.GAMES_URL = "https://games.example.com";
  const link = gameLink("doom", CHAT, PLAYER, "أحمد");
  assert.ok(link.startsWith("https://games.example.com/games/doom"));
  assert.ok(!/https?:\/\/\d+\.\d+\.\d+\.\d+/.test(link), "لا IP في الرابط");
  delete process.env.GAMES_URL;
});

test("W7) زر الويب يُرسل cta_url بفتح داخلي (webview_interaction) ولا يظهر الرابط في نص البطاقة", async () => {
  setupDb();
  process.env.GAMES_URL = "https://games.example.com";
  const { openWebviewButton } = await import("../lib/interactive.js");
  const link = gameLink("doom", CHAT, PLAYER, "أحمد");
  const btn = openWebviewButton("🎮 افتح للعب", link);
  assert.equal(btn.name, "cta_url");
  const params = JSON.parse(btn.buttonParamsJson);
  assert.equal(params.webview_interaction, true, "الفتح داخل متصفح واتساب الداخلي");
  assert.equal(params.url, link);

  process.env.ENABLE_NATIVE_BUTTONS = "false";
  const sent = [];
  const conn = { sendMessage: async (jid, payload) => { sent.push(payload); return { key: { id: "x" } }; } };
  const m = makeM({ command: "دوم" });
  await doom(m, { conn });
  const texts = sent.filter((p) => p.text).map((p) => p.text).join("\n");
  assert.ok(!texts.includes("https://"), "fallback النصي لا يحتوي أي رابط");
  delete process.env.ENABLE_NATIVE_BUTTONS;
  delete process.env.GAMES_URL;
});
