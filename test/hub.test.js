/**
 * 🕹️ MUSASHI BOT · test/hub.test.js
 * هاب الألعاب الموحَّد:
 * - صفحة /hub تُخدم 200 بهوية MUSASHI + توكن منتهٍ → 401 على /api/hub/state.
 * - /api/hub/state يجمع محفظة/بنك/سجل جولات وحدود الرهان.
 * - أمر المحادثة .هاب في الخاص: نص مرئي مضمون حتى لو relayMessage انهار.
 * - تجديد التوكن عبر /api/refresh-token بعد انتهاء الصلاحية.
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";
process.env.GAMES_URL = "https://hub.example.com";

import { signWebToken, clearBankWebState, ensureBankAccount } from "../lib/bankWeb.js";
import { signScopedWebToken } from "../lib/bank/webToken.js";
import { handleGamesWebRequest, resetWebScoresRuntime } from "../lib/gamesWeb.js";
import { resetCasinoRate, pushGameHistory } from "../core/casino.js";
import hubHandler from "../modules/games/hub.js";

const CHAT = "120363000000000033@g.us";
const PLAYER = "966500000033@s.whatsapp.net";

function setupDb() {
  global.db = {
    users: {},
    groups: {},
    settings: {},
    bank: { accounts: {}, stats: { transfers: 0, transferred: 0 }, loans: {} },
    touch: () => {},
    flushSync: () => {},
  };
}

function startTestServer() {
  const server = http.createServer((req, res) => {
    handleGamesWebRequest(req, res).catch(() => {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "خطأ داخلي" }));
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

function request(port, path, { method = "GET", body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, path, method, headers: { Connection: "close", ...(body ? { "Content-Type": "application/json" } : {}) } },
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
  clearBankWebState();
  resetWebScoresRuntime();
  resetCasinoRate();
  global.db = undefined;
});

test("H1) صفحة /hub تُخدم 200 بهوية MUSASHI + /api/hub/state يرجع بيانات اللاعب", async () => {
  setupDb();
  ensureBankAccount(PLAYER);
  global.db.users[PLAYER] = { name: "مختبر", cookies: 7777 };
  pushGameHistory(PLAYER, { game: "روليت", result: "فوز", delta: 500 });

  const server = await startTestServer();
  try {
    const port = server.address().port;
    const page = await request(port, "/hub");
    assert.equal(page.status, 200);
    assert.match(page.body, /MUSASHI/u);

    const token = signScopedWebToken({ u: PLAYER, c: CHAT, ttlMs: 6 * 60 * 60 * 1000 , scope: "games"});
    const state = JSON.parse((await request(port, `/api/hub/state?token=${encodeURIComponent(token)}`)).body);
    assert.equal(state.ok, true);
    assert.equal(state.user.cookies, 7777);
    assert.equal(state.user.bank, 0);
    assert.ok(Array.isArray(state.history) && state.history.length >= 1, "سجل الجولات فارغ في الهاب");

    const expired = signScopedWebToken({ u: PLAYER, c: CHAT, ttlMs: -1000 , scope: "games"});
    assert.equal((await request(port, `/api/hub/state?token=${encodeURIComponent(expired)}`)).status, 401);
  } finally { server.close(); }
});

test("H2) .هاب في الخاص: نص مرئي مضمون حتى لو relayMessage انهار + أزرار سريعة للبنك والأسلحة", async () => {
  setupDb();
  ensureBankAccount(PLAYER);
  global.db.users[PLAYER] = { name: "مختبر", cookies: 1000 };
  const conn = {
    sent: [], relayed: [],
    sendMessage: async (chat, payload) => { conn.sent.push({ chat, payload }); return { key: { id: `m${conn.sent.length}` } }; },
    relayMessage: async () => { throw new Error("relay down"); },
    user: { id: "966500000000@s.whatsapp.net" },
  };
  const m = {
    command: "هاب", chat: PLAYER, sender: PLAYER, isGroup: false, pushName: "مختبر",
    key: { id: "wamid_hub", fromMe: false, remoteJid: PLAYER },
    message: { conversation: "" }, replies: [],
    reply: async (t) => { m.replies.push(String(t)); },
  };
  await hubHandler(m, { conn, command: "هاب" });
  assert.ok(conn.sent.length >= 1, "هاب لم يرسل نصاً مرئياً — سيعود ✅ صامت");
  const visible = conn.sent.map((s) => JSON.stringify(s.payload)).join("\n");
  assert.match(visible, /هاب/u, "نص الهاب غير موجود");
  assert.match(visible, /بنك/u, "أزرار البنك/الأسلحة غير موجودة");
});

test("H3) .المركز (البديل) يعمل بنفس السلوك", async () => {
  setupDb();
  ensureBankAccount(PLAYER);
  global.db.users[PLAYER] = { name: "مختبر", cookies: 1000 };
  const conn = {
    sent: [], relayed: [],
    sendMessage: async (chat, payload) => { conn.sent.push({ chat, payload }); return { key: { id: `m${conn.sent.length}` } }; },
    relayMessage: async () => { throw new Error("relay down"); },
    user: { id: "966500000000@s.whatsapp.net" },
  };
  const m = {
    command: "المركز", chat: PLAYER, sender: PLAYER, isGroup: false, pushName: "مختبر",
    key: { id: "wamid_hub2", fromMe: false, remoteJid: PLAYER },
    message: { conversation: "" }, replies: [],
    reply: async (t) => { m.replies.push(String(t)); },
  };
  await hubHandler(m, { conn, command: "المركز" });
  const visible = conn.sent.map((s) => JSON.stringify(s.payload)).join("\n");
  assert.match(visible, /هاب/u, ".المركز لم يرسل بطاقة الهاب");
});

test("H4) تجديد التوكن: /api/refresh-token صالح → توكن جديد يعمل على /api/hub/state", async () => {
  setupDb();
  ensureBankAccount(PLAYER);
  global.db.users[PLAYER] = { name: "مختبر", cookies: 100 };
  const server = await startTestServer();
  try {
    const port = server.address().port;
    const oldToken = signScopedWebToken({ u: PLAYER, c: CHAT, ttlMs: 6 * 60 * 60 * 1000 , scope: "games"});
    const direct = await request(port, "/api/refresh-token", { method: "POST", body: JSON.stringify({ token: oldToken }) });
    assert.equal(direct.status, 200);
    const fresh = JSON.parse(direct.body);
    assert.equal(fresh.ok, true);
    assert.notEqual(fresh.token, oldToken);
    const use = await request(port, `/api/hub/state?token=${encodeURIComponent(fresh.token)}`);
    assert.equal(use.status, 200);
  } finally { server.close(); }
});
