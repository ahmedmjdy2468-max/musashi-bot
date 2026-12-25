/**
 * 🛠️ MUSASHI BOT · test/devpanel.test.js
 * لوحة المطور + وضع الصيانة:
 * - setMaintenance/isMaintenanceOn: تشغيل/إيقاف مع سبب وبقاء الحالة في global.db.settings.
 * - before hook: يُعترض أمر عادي غير مالك برسالة أنيقة، المالك يمر، الأوامر المستثناة تمر.
 * - أوامر المحادثة: .صيانة تشغيل/ايقاف (مالك فقط)، .لوحة_المطور بطاقة مرئية حتى لو relay انهار.
 * - الويب: /dev تُخدم 200، /api/dev/state للمالك 200 ولغير المالك 403 ومنتهٍ 401،
 *   /api/dev/maintenance يبدّل الصيانة من الويب ويسجّل في devLog بمصدر «ويب».
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";
process.env.GAMES_URL = "https://dev.example.com";

import { signWebToken, clearBankWebState } from "../lib/bankWeb.js";
import { signScopedWebToken } from "../lib/bank/webToken.js";
import { handleGamesWebRequest, resetWebScoresRuntime } from "../lib/gamesWeb.js";
import {
  setMaintenance,
  getMaintenance,
  isMaintenanceOn,
  isCommandExemptFromMaintenance,
  getDevLog,
  collectDevStats,
  MAINTENANCE_EXEMPT,
} from "../core/devpanel.js";
import maintenanceHook from "../modules/auto/00-maintenance.js";
import devPanel from "../modules/owner/devpanel.js";

const OWNER = "96892800531@s.whatsapp.net"; // مالك النسخة (من core/theme.js — هوية مقصودة)
const USER = "966500000044@s.whatsapp.net";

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

function makeM({ sender = USER, chat = sender, body = "", isOwner = false } = {}) {
  const m = {
    sender, chat, body, isOwner, isGroup: String(chat).endsWith("@g.us"),
    key: { id: "wamid_dev", fromMe: false, remoteJid: chat },
    message: { conversation: body }, replies: [],
    reply: async (t) => { m.replies.push(String(t)); },
  };
  return m;
}

function makeConn() {
  const conn = {
    sent: [], relayed: [],
    sendMessage: async (chat, payload) => { conn.sent.push({ chat, payload }); return { key: { id: `m${conn.sent.length}` } }; },
    relayMessage: async () => { throw new Error("relay down"); },
    user: { id: "966500000000@s.whatsapp.net" },
  };
  return conn;
}

test.afterEach(() => {
  clearBankWebState();
  resetWebScoresRuntime();
  global.db = undefined;
});

test("D1) الصيانة: تشغيل/إيقاف + سبب + بقاء الحالة + الاستثناءات", () => {
  setupDb();
  assert.equal(isMaintenanceOn(), false, "الصيانة يجب أن تكون متوقفة افتراضياً");

  const on = setMaintenance(true, "تحديث الأنظمة", { source: "chat" });
  assert.equal(on.on, true);
  assert.equal(on.reason, "تحديث الأنظمة");
  assert.equal(isMaintenanceOn(), true);
  assert.equal(getMaintenance().since > 0, true, "since لم يُسجَّل");

  // الحالة من global.db — تبقى بعد إعادة تشغيل وهمية (إعادة قراءة)
  const saved = global.db.settings.maintenance;
  assert.equal(saved.on, true);
  assert.equal(saved.reason, "تحديث الأنظمة");

  const off = setMaintenance(false, "", { source: "chat" });
  assert.equal(off.on, false);
  assert.equal(getMaintenance().reason, "");

  // الاستثناءات: القوائم وأوامر المالك تمر، الأوامر العادية لا
  for (const c of ["اوامر", "المطور", "لوحة_المطور", "صيانة", "الوضع", "تفعيل", "بنج"]) {
    assert.equal(isCommandExemptFromMaintenance(c), true, `يجب استثناء ${c}`);
  }
  assert.equal(isCommandExemptFromMaintenance("رصيد"), false);
  assert.equal(isCommandExemptFromMaintenance("روليت"), false);
  assert.ok(MAINTENANCE_EXEMPT.size > 10);
});

test("D2) before hook: يمنع أوامر غير المالك أثناء الصيانة ويردّ رسالة أنيقة + المالك والمستثناة يمرّان", async () => {
  setupDb();
  setMaintenance(true, "صيانة تجريبية");

  // غير مالك + أمر عادي → اعتراض
  const m1 = makeM({ body: ".رصيد", sender: USER });
  const consumed = await maintenanceHook(m1, { conn: makeConn(), bot: null });
  assert.equal(consumed, true, "الأمر العادي لم يُعترض أثناء الصيانة");
  assert.match(m1.replies[0] || "", /الصيانة/u, "الرد ليس رسالة صيانة");

  // غير مالك + أمر مستثنًى → يمر
  const m2 = makeM({ body: ".اوامر", sender: USER });
  assert.equal(await maintenanceHook(m2, {}), false, "القوائم يجب أن تعمل أثناء الصيانة");

  // المالك → يمر حتى مع أمر عادي
  const m3 = makeM({ body: ".رصيد", sender: OWNER, isOwner: true });
  assert.equal(await maintenanceHook(m3, {}), false, "المالك يجب أن يمر دائماً");

  // بدون صيانة → كل شيء يمر
  setMaintenance(false);
  const m4 = makeM({ body: ".رصيد", sender: USER });
  assert.equal(await maintenanceHook(m4, {}), false);

  // نص الصيانة يذكر السبب
  setMaintenance(true, "تحديث البنك");
  const m5 = makeM({ body: ".بنك", sender: USER });
  await maintenanceHook(m5, {});
  assert.match(m5.replies[0] || "", /تحديث البنك/u, "سبب الصيانة غير مذكور في الرد");
});

test("D3) .صيانة من المحادثة: مالك فقط + تشغيل/إيقاف يعملان", async () => {
  setupDb();
  const conn = makeConn();

  // غير مالك → رفض
  const mDeny = makeM({ command: "صيانة", sender: USER });
  await devPanel(mDeny, { conn, bot: null, command: "صيانة", args: ["تشغيل"], text: "تشغيل" });
  assert.match(mDeny.replies[0] || "", /مالك|خاص/u, "غير المالك لم يُرفض");

  // مالك → تشغيل مع سبب
  const mOn = makeM({ command: "صيانة", sender: OWNER, isOwner: true });
  await devPanel(mOn, { conn, bot: null, command: "صيانة", args: ["تشغيل", "تحديث", "مفاجئ"], text: "تشغيل تحديث مفاجئ" });
  assert.match(mOn.replies[0] || "", /تم تشغيل الصيانة/u);
  assert.equal(isMaintenanceOn(), true);
  assert.match(getMaintenance().reason || "", /تحديث مفاجئ/u);

  // مالك → حالة (بدون معطيات والصيانة تعمل)
  const mStatus = makeM({ command: "صيانة", sender: OWNER, isOwner: true });
  await devPanel(mStatus, { conn, bot: null, command: "صيانة", args: [], text: "" });
  assert.match(mStatus.replies[0] || "", /مُشغَّل/u);

  // مالك → إيقاف
  const mOff = makeM({ command: "صيانة", sender: OWNER, isOwner: true });
  await devPanel(mOff, { conn, bot: null, command: "صيانة", args: ["ايقاف"], text: "ايقاف" });
  assert.match(mOff.replies[0] || "", /تم إيقاف الصيانة/u);
  assert.equal(isMaintenanceOn(), false);
});

test("D4) .لوحة_المطور: بطاقة بنص مرئي مضمون حتى لو relayMessage انهار + في المجموعة بلا روابط", async () => {
  setupDb();
  global.db.users[USER] = { name: "مختبر", cookies: 100 };
  const conn = makeConn(); // relay يرمي

  const m = makeM({ command: "لوحة_المطور", sender: OWNER, isOwner: true });
  await devPanel(m, { conn, bot: null, command: "لوحة_المطور" });
  assert.ok(conn.sent.length >= 1, "لوحة المطور لم ترسل نصاً مرئياً — سيعود ✅ صامت");
  const visible = conn.sent.map((s) => JSON.stringify(s.payload)).join("\n");
  assert.match(visible, /لوحة المطور/u, "نص اللوحة غير موجود");
  assert.match(visible, /المستخدمون|المالك/u, "الإحصائيات غير موجودة في البطاقة");

  // سجل devLog سُجِّلت عمليات سابقة؟ (D3 شغّل/وقف — نتحقق أن السجل يجمع)
  setupDb();
  setMaintenance(true, "س", { source: "chat" });
  setMaintenance(false, "", { source: "web" });
  const log = getDevLog(10);
  assert.ok(log.length >= 2, "devLog لا يسجل العمليات");
  assert.equal(log[0].source, "web");
});

test("D5) الويب: /dev تُخدم + /api/dev/state للمالك 200 وغير المالك 403 ومنتهٍ 401", async () => {
  setupDb();
  const server = await startTestServer();
  try {
    const port = server.address().port;
    const page = await request(port, "/dev");
    assert.equal(page.status, 200);
    assert.match(page.body, /لوحة المطور MUSASHI/u);

    const ownerToken = signScopedWebToken({ u: OWNER, c: "dev", scope: "dev" });
    const st = JSON.parse((await request(port, `/api/dev/state?token=${encodeURIComponent(ownerToken)}`)).body);
    assert.equal(st.ok, true);
    assert.equal(st.maintenance.on, false);
    assert.ok(typeof st.stats.users === "number");
    assert.ok(Array.isArray(st.devLog));

    // غير مالك → 403
    const userToken = signScopedWebToken({ u: USER, c: "dev", scope: "dev" });
    assert.equal((await request(port, `/api/dev/state?token=${encodeURIComponent(userToken)}`)).status, 403);

    // منتهٍ → 401
    const expired = signScopedWebToken({ u: OWNER, c: "dev", scope: "dev", ttlMs: -1000 });
    assert.equal((await request(port, `/api/dev/state?token=${encodeURIComponent(expired)}`)).status, 401);
  } finally { server.close(); }
});

test("D6) الويب: /api/dev/maintenance يبدّل الصيانة + يسجل بمصدر «ويب» + غير المالك 403", async () => {
  setupDb();
  const server = await startTestServer();
  try {
    const port = server.address().port;
    const ownerToken = signScopedWebToken({ u: OWNER, c: "dev", scope: "dev" });
    const userToken = signScopedWebToken({ u: USER, c: "dev", scope: "dev" });

    // غير مالك → 403 ولا تغيير
    const deny = await request(port, "/api/dev/maintenance", { method: "POST", body: JSON.stringify({ token: userToken, on: true }) });
    assert.equal(deny.status, 403);
    assert.equal(isMaintenanceOn(), false);

    // مالك → تشغيل من الويب
    const on = JSON.parse((await request(port, "/api/dev/maintenance", { method: "POST", body: JSON.stringify({ token: ownerToken, on: true, reason: "صيانة من الويب" }) })).body);
    assert.equal(on.ok, true);
    assert.equal(isMaintenanceOn(), true);

    // الاعتراض يعمل فوراً على أوامر المحادثة
    const m = makeM({ body: ".رصيد", sender: USER });
    assert.equal(await maintenanceHook(m, {}), true, "الصيانة من الويب لم تعترض الأوامر");

    // مالك → إيقاف من الويب
    const off = JSON.parse((await request(port, "/api/dev/maintenance", { method: "POST", body: JSON.stringify({ token: ownerToken, on: false }) })).body);
    assert.equal(off.ok, true);
    assert.equal(isMaintenanceOn(), false);

    // السجل يذكر مصدر «ويب»
    const log = getDevLog(5);
    assert.ok(log.some((e) => e.source === "web" && /صيانة/.test(e.op || "")), "devLog لم يسجل عمليات الويب");

    // توكن مزوّر → 401
    assert.equal((await request(port, "/api/dev/maintenance", { method: "POST", body: JSON.stringify({ token: "مزوّر", on: true }) })).status, 401);
  } finally { server.close(); }
});

test("D7) collectDevStats: أرقام حقيقية من قاعدة البيانات", () => {
  setupDb();
  global.db.users[USER] = { cookies: 500 };
  global.db.users[OWNER] = { cookies: 900 };
  global.db.bank.accounts[USER] = { balance: 1234 };
  global.db.groups["120363@g.us"] = {};
  const st = collectDevStats();
  assert.equal(st.users, 2);
  assert.equal(st.groups, 1);
  assert.equal(st.bankTotal, 1234);
  assert.equal(st.uptimeSec >= 0, true);
  assert.equal(st.maintenance.on, false);
});
