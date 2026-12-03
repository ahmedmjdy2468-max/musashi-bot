import assert from "node:assert/strict";
import { test } from "node:test";
import { EventEmitter } from "node:events";

import { createWebBridge, maskPhone } from "../core/webBridge.js";

const TOKEN = "test-token-musashi-bridge-0123456789";

function makeContext() {
  const events = new EventEmitter();
  const added = [];
  const sentMessages = [];

  const subBots = Object.assign(events, {
    __bridgeWired: false,
    async add(phone) {
      added.push(phone);
      if (phone === "966500000000") {
        throw new Error("Bot 966500000000 already running");
      }
      return `uid-${added.length}`;
    },
    list() {
      return [
        { id: "uid-1", phone: "966501234567", name: "بوت تجريبي", connected: true },
        { id: "uid-2", phone: "15551234567", name: "", connected: false },
      ];
    },
  });

  const sock = {
    user: { id: "1000@s.whatsapp.net" },
    async sendMessage(jid, content) {
      sentMessages.push({ jid, content });
    },
  };

  const bot = { getAllCommands: () => new Array(805).fill({}), sock };

  const bridge = createWebBridge({
    token: TOKEN,
    getStats: () => ({
      botsActive: 1,
      botsTotal: 2,
      placesAvailable: 98,
      commandsLoaded: bot.getAllCommands().length,
      connection: "متصل ✅",
    }),
    registerSubBot: async (phone) => {
      const uid = await subBots.add(phone);
      return { ok: true, uid, message: "تم بدء التنصيب." };
    },
    listSubBots: () =>
      subBots.list().map((b) => ({
        uid: b.id,
        phone: maskPhone(b.phone),
        name: b.name,
        connected: b.connected,
      })),
    sendVerification: async (phone, code) => {
      await sock.sendMessage(`${phone}@s.whatsapp.net`, { text: `كودك: ${code}` });
      return { ok: true };
    },
  });

  return { bridge, subBots, sentMessages, added };
}

function listen(bridge) {
  return new Promise((resolve) => {
    bridge.server.listen(0, "127.0.0.1", () => {
      const { port } = bridge.server.address();
      resolve(`http://127.0.0.1:${port}`);
    });
  });
}

async function request(base, path, { method = "GET", body = null, headers = {} } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

function close(bridge) {
  return new Promise((resolve) => bridge.server.close(resolve));
}

test("maskPhone hides middle digits", () => {
  assert.equal(maskPhone("966501234567"), "9665•••567");
  assert.equal(maskPhone("+966 50-123-4567"), "9665•••567");
  assert.equal(maskPhone("12345"), "••••");
  assert.equal(maskPhone(null), "••••");
});

test("rejects requests without token", async (t) => {
  const ctx = makeContext();
  const base = await listen(ctx.bridge);
  t.after(() => close(ctx.bridge));
  const res = await request(base, "/health");
  assert.equal(res.status, 401);
  assert.equal(res.json.ok, false);
});

test("rejects wrong token", async (t) => {
  const ctx = makeContext();
  const base = await listen(ctx.bridge);
  t.after(() => close(ctx.bridge));
  const res = await request(base, "/stats", { headers: { "X-Bridge-Token": "wrong" } });
  assert.equal(res.status, 401);
});

test("GET /health works with token", async (t) => {
  const ctx = makeContext();
  const base = await listen(ctx.bridge);
  t.after(() => close(ctx.bridge));
  const res = await request(base, "/health", { headers: { "X-Bridge-Token": TOKEN } });
  assert.equal(res.status, 200);
  assert.equal(res.json.ok, true);
  assert.equal(res.json.bridge, "MUSASHI web bridge");
});

test("GET /stats returns counts from context", async (t) => {
  const ctx = makeContext();
  const base = await listen(ctx.bridge);
  t.after(() => close(ctx.bridge));
  const res = await request(base, "/stats", { headers: { "X-Bridge-Token": TOKEN } });
  assert.equal(res.status, 200);
  assert.equal(res.json.ok, true);
  assert.equal(res.json.botsActive, 1);
  assert.equal(res.json.botsTotal, 2);
  assert.equal(res.json.commandsLoaded, 805);
  assert.equal(typeof res.json.at, "number");
});

test("GET /subbots/list masks phone numbers", async (t) => {
  const ctx = makeContext();
  const base = await listen(ctx.bridge);
  t.after(() => close(ctx.bridge));
  const res = await request(base, "/subbots/list", { headers: { "X-Bridge-Token": TOKEN } });
  assert.equal(res.status, 200);
  assert.equal(res.json.bots.length, 2);
  assert.equal(res.json.bots[0].phone, "9665•••567");
  assert.equal(res.json.bots[0].connected, true);
  assert.ok(!JSON.stringify(res.json).includes("966501234567"));
});

test("POST /subbots/register valid phone registers sub bot", async (t) => {
  const ctx = makeContext();
  const base = await listen(ctx.bridge);
  t.after(() => close(ctx.bridge));
  const res = await request(base, "/subbots/register", {
    method: "POST",
    headers: { "X-Bridge-Token": TOKEN },
    body: { phone: "966501234567" },
  });
  assert.equal(res.status, 200);
  assert.equal(res.json.ok, true);
  assert.equal(ctx.added[0], "966501234567");
});

test("POST /subbots/register invalid phone returns 400", async (t) => {
  const ctx = makeContext();
  const base = await listen(ctx.bridge);
  t.after(() => close(ctx.bridge));
  const res = await request(base, "/subbots/register", {
    method: "POST",
    headers: { "X-Bridge-Token": TOKEN },
    body: { phone: "abc" },
  });
  assert.equal(res.status, 400);
  assert.equal(res.json.ok, false);
  assert.ok(res.json.error.includes("رقم واتساب غير صالح"));
});

test("POST /subbots/register already running maps to 409", async (t) => {
  const ctx = makeContext();
  const base = await listen(ctx.bridge);
  t.after(() => close(ctx.bridge));
  const res = await request(base, "/subbots/register", {
    method: "POST",
    headers: { "X-Bridge-Token": TOKEN },
    body: { phone: "966500000000" },
  });
  assert.equal(res.status, 409);
  assert.ok(res.json.error.includes("مفعّل بالفعل"));
});

test("POST /send-verification sends code to phone jid", async (t) => {
  const ctx = makeContext();
  const base = await listen(ctx.bridge);
  t.after(() => close(ctx.bridge));
  const res = await request(base, "/send-verification", {
    method: "POST",
    headers: { "X-Bridge-Token": TOKEN },
    body: { phone: "966501234567", code: "123456" },
  });
  assert.equal(res.status, 200);
  assert.equal(res.json.ok, true);
  assert.equal(ctx.sentMessages.length, 1);
  assert.equal(ctx.sentMessages[0].jid, "966501234567@s.whatsapp.net");
  assert.ok(ctx.sentMessages[0].content.text.includes("123456"));
});

test("POST /send-verification rejects invalid code", async (t) => {
  const ctx = makeContext();
  const base = await listen(ctx.bridge);
  t.after(() => close(ctx.bridge));
  const res = await request(base, "/send-verification", {
    method: "POST",
    headers: { "X-Bridge-Token": TOKEN },
    body: { phone: "966501234567", code: "abc" },
  });
  assert.equal(res.status, 400);
  assert.equal(ctx.sentMessages.length, 0);
});

test("SSE /events receives pair event from wireSubBotEvents", async (t) => {
  const ctx = makeContext();
  const base = await listen(ctx.bridge);
  t.after(() => close(ctx.bridge));
  ctx.bridge.wireSubBotEvents(ctx.subBots);

  const res = await fetch(`${base}/events`, {
    headers: { "X-Bridge-Token": TOKEN, Accept: "text/event-stream" },
  });
  assert.equal(res.status, 200);
  assert.ok(String(res.headers.get("content-type") || "").includes("text/event-stream"));

  const reader = res.body.getReader();
  const firstChunk = await reader.read();
  assert.ok(new TextDecoder().decode(firstChunk.value).startsWith(": connected"));

  ctx.subBots.emit("pair", "uid-9", "MUSASHI08");
  let buffer = "";
  while (!buffer.includes("pairCode")) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += new TextDecoder().decode(value);
  }
  assert.ok(buffer.includes("event: pair"));
  assert.ok(buffer.includes("pairCode"));
  assert.ok(buffer.includes("MUSASHI08"));
  await reader.cancel();
  await new Promise((r) => setTimeout(r, 50));
});

test("unknown route returns 404", async (t) => {
  const ctx = makeContext();
  const base = await listen(ctx.bridge);
  t.after(() => close(ctx.bridge));
  const res = await request(base, "/nope", { headers: { "X-Bridge-Token": TOKEN } });
  assert.equal(res.status, 404);
});

test("startWebBridge disabled by default returns null", async () => {
  const { startWebBridge } = await import("../core/webBridge.js");
  const previousEnabled = process.env.BRIDGE_ENABLED;
  const previousToken = process.env.BRIDGE_TOKEN;
  delete process.env.BRIDGE_ENABLED;
  delete process.env.BRIDGE_TOKEN;
  // ملاحظة: نسكّت console.log مؤقتاً — سطر "الجسر معطّل" يُطبع إلى stdout،
  // و node --test يقرأ stdout كإطارات تقارير V8 (خلل nodejs/node#64061/#66164)،
  // فتتشقق الحزمة تحت الحمل وينهار الملف بخطأ deserialization عشوائياً.
  const originalConsoleLog = console.log;
  console.log = () => {};
  try {
    const bridge = startWebBridge({ bot: null, conn: null });
    assert.equal(bridge, null);
  } finally {
    console.log = originalConsoleLog;
    if (previousEnabled !== undefined) process.env.BRIDGE_ENABLED = previousEnabled;
    if (previousToken !== undefined) process.env.BRIDGE_TOKEN = previousToken;
  }
});
