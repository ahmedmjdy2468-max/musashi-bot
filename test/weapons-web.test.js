/**
 * 🔴 MUSASHI BOT · test/weapons-web.test.js
 * متجر الأسلحة (الويب + المحادثة عبر core/weapons.js المشتركة):
 * - توكن مرفوض (منتهٍ/مزوّر) → 401.
 * - شراء ناجح + خصم حقيقي، رصيد ناقص → رفض ذري.
 * - ترقية حتى السقف Lv.10.
 * - تطوير (صقل) بنسبه + pity يضمن النجاح بعد فشلين.
 * - حد المعدل 10 عمليات/دقيقة → 429.
 * - بوابة الأسلحة: نص مرئي مضمون حتى لو relayMessage انهار.
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";
process.env.GAMES_URL = "https://weapons.example.com";

import { signWebToken, clearBankWebState, ensureBankAccount } from "../lib/bankWeb.js";
import { signScopedWebToken } from "../lib/bank/webToken.js";
import { handleGamesWebRequest, resetWebScoresRuntime } from "../lib/gamesWeb.js";
import { resetWeaponsRate } from "../core/weapons.js";
import { grantMaterials } from "../core/gacha.js";
import weaponsPortal from "../modules/weapons/portal.js";
import { getBalance, setBalance } from "../lib/economy/currency.js";

const CHAT = "120363000000000011@g.us";
const PLAYER = "966500000011@s.whatsapp.net";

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
    const url = new URL(req.url || "/", "http://localhost");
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

function act(port, action, selector, { token = signScopedWebToken({ u: PLAYER, c: CHAT, scope: "weapons" }) } = {}) {
  return request(port, `/api/weapons/${action}`, {
    method: "POST",
    body: JSON.stringify({ token, selector }),
  });
}

test.afterEach(() => {
  clearBankWebState();
  resetWebScoresRuntime();
  resetWeaponsRate();
  global.db = undefined;
});

test("W1) صفحة /weapons تُخدم + التوكن المنتهي/المزوّر يُرفض 401", async () => {
  setupDb();
  const server = await startTestServer();
  try {
    const port = server.address().port;
    const page = await request(port, "/weapons");
    assert.equal(page.status, 200);
    assert.match(page.body, /متجر أسلحة MUSASHI/u);

    const noToken = await request(port, "/api/weapons/state");
    assert.equal(noToken.status, 401);

    const expired = signScopedWebToken({ u: PLAYER, c: CHAT, scope: "weapons", ttlMs: -10 * 60 * 1000 });
    assert.equal((await request(port, `/api/weapons/state?token=${encodeURIComponent(expired)}`)).status, 401);

    const good = signScopedWebToken({ u: PLAYER, c: CHAT, scope: "weapons" });
    // عبث حرف أوسط: آخر حرف base64url قد يكون بتات حشو فقط فلا يتغيّر فكّ الترميز
    const mid = Math.floor(good.length / 2);
    const tampered = good.slice(0, mid) + (good[mid] === "A" ? "B" : "A") + good.slice(mid + 1);
    const forged = await request(port, `/api/weapons/state?token=${encodeURIComponent(tampered)}`);
    assert.equal(forged.status, 401);
  } finally { server.close(); }
});

test("W2) شراء ناجح يخصم كوكيز حقيقية + رصيد ناقص يُرفض بلا خصم", async () => {
  setupDb();
  ensureBankAccount(PLAYER);
  const server = await startTestServer();
  try {
    const port = server.address().port;
    global.db.users[PLAYER] = { name: "مختبر", cookies: 1000, xp: 300 };

    const bought = JSON.parse((await act(port, "buy", "2")).body);
    assert.equal(bought.ok, true, bought.error);
    assert.equal(bought.weapon?.name?.length > 0, true);
    assert.equal(getBalance(global.db.users[PLAYER]), 400, "الخصم 600 لم يتم ذرياً");

    // رصيد ناقص: لا يفقد شيئاً
    setBalance(global.db.users[PLAYER], 10);
    const poor = JSON.parse((await act(port, "buy", "3")).body);
    assert.equal(poor.ok, false);
    assert.match(poor.error || "", /لا يكفي|رصيد/u);
    assert.equal(getBalance(global.db.users[PLAYER]), 10, "رصيد تغيّر رغم الفشل!");
  } finally { server.close(); }
});

test("W3) ترقية حتى السقف Lv.10 بتكلفة 1.35 أُسّي", async () => {
  setupDb();
  ensureBankAccount(PLAYER);
  const server = await startTestServer();
  try {
    const port = server.address().port;
    global.db.users[PLAYER] = { name: "مختبر", cookies: 5_000_000, xp: 0 };

    // سلاح البداية upgradeBase=200 → تكلفة Lv1→2 = 200
    let r = JSON.parse((await act(port, "upgrade", "")).body);
    assert.equal(r.ok, true, r.error);
    assert.equal(r.cost, 200);
    assert.equal(r.weapon.level, 2);

    // حتى السقف
    let last = r;
    for (let i = 0; i < 12; i++) {
      last = JSON.parse((await act(port, "upgrade", "")).body);
      if (!last.ok) break;
    }
    assert.equal(last.ok, false);
    assert.match(last.error || "", /أقصى/u);
    const inv = global.db.users[PLAYER].weapons[0];
    assert.equal(inv.level, 10, "لم يتوقف عند السقف 10");
  } finally { server.close(); }
});

test("W4) تطوير (صقل): نجاح + فشل يسترد نصف الحجارة + pity يضمن النجاح", async () => {
  setupDb();
  ensureBankAccount(PLAYER);
  const server = await startTestServer();
  try {
    const port = server.address().port;
    global.db.users[PLAYER] = { name: "مختبر", cookies: 10000, xp: 0 };
    grantMaterials(PLAYER, { spiritStone: 100 });

    // R1→R2 ناجحة دائماً (100%)
    let r = JSON.parse((await act(port, "enhance", "")).body);
    assert.equal(r.ok, true, r.error);
    assert.equal(r.success, true);
    assert.equal(r.weapon.refinement, 2);

    // R2→R3 (75%): نجبر الفشل — 4 حجارة، استرداد 2، ثم فشل ثانٍ → ضمانة
    // نستدعى core/weapons.js مباشرة لضبط rng (نفس الدالة التي يستخدمها الويب والمحادثة)
    const { enhanceWeaponShared } = await import("../core/weapons.js");
    const fail1 = await enhanceWeaponShared(PLAYER, "", { rng: () => 0.99 });
    assert.equal(fail1.ok, true);
    assert.equal(fail1.success, false);
    assert.equal(fail1.refund, 2);
    const fail2 = await enhanceWeaponShared(PLAYER, "", { rng: () => 0.99 });
    assert.equal(fail2.success, false);
    const win = await enhanceWeaponShared(PLAYER, "", { rng: () => 0.99 }); // pity مضمون
    assert.equal(win.success, true, "pity لم يضمن النجاح بعد فشلين متتاليين");
    assert.equal(win.weapon.refinement, 3);
  } finally { server.close(); }
});

test("W5) حد المعدل: العملية 11 خلال الدقيقة → 429", async () => {
  setupDb();
  ensureBankAccount(PLAYER);
  const server = await startTestServer();
  try {
    const port = server.address().port;
    global.db.users[PLAYER] = { name: "مختبر", cookies: 10, xp: 0 };
    resetWeaponsRate();
    let res;
    for (let i = 0; i < 10; i++) res = await act(port, "buy", "999"); // فاشلة لكنها تُحتسب
    assert.notEqual(res.status, 429);
    const over = await act(port, "buy", "999");
    assert.equal(over.status, 429);
  } finally { server.close(); }
});

test("W6) بوابة الأسلحة في الخاص: نص مرئي مضمون حتى لو relay انهار", async () => {
  setupDb();
  ensureBankAccount(PLAYER);
  global.db.users[PLAYER] = { name: "مختبر", cookies: 100, xp: 0 };
  const conn = {
    sent: [], relayed: [],
    sendMessage: async (chat, payload) => { conn.sent.push({ chat, payload }); return { key: { id: `m${conn.sent.length}` } }; },
    relayMessage: async () => { throw new Error("relay down"); },
    user: { id: "966500000000@s.whatsapp.net" },
  };
  const m = {
    command: "الاسلحة", chat: PLAYER, sender: PLAYER, isGroup: false, pushName: "مختبر",
    key: { id: "wamid111", fromMe: false, remoteJid: PLAYER },
    message: { conversation: "" }, replies: [],
    reply: async (t) => { m.replies.push(String(t)); },
  };
  await weaponsPortal(m, { conn, bot: null, command: "الاسلحة" });
  assert.ok(conn.sent.length >= 1, "بوابة الأسلحة لم ترسل نصاً مرئياً — سيعود ✅ صامت");
  const visible = conn.sent.map((s) => JSON.stringify(s.payload)).join("\n");
  assert.match(visible, /أسلحة|سلاح/u, "نص البطاقة غير موجود");
});
