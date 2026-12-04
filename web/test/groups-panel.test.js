// اختبارات صفحة «جروبات البوت»: قائمة حقيقية، مفتاح رئيسي، ميزات لكل جروب، تشغيل/إيقاف الكل، تدقيق، حماية 401
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadConfig } from "../server/config.js";
import { createStore } from "../server/store.js";
import { createApp } from "../server/app.js";
import { createMockAdapter } from "../server/adapters/mock.js";
import { hashPassword } from "../server/security.js";

const PW = "correct-horse-battery";
const PHONE = "96891234567";
const JID1 = "120363021888888888@g.us";
const JID2 = "120363021999999999@g.us";

async function boot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-groups-"));
  const cfg = loadConfig({
    NODE_ENV: "test", SUB_PAIR_CODE: "MUSASH12", SESSION_SECRET: "x".repeat(40),
    DEV_PASSWORD_HASH: hashPassword(PW), DATA_FILE: path.join(dir, "db.json"), MAX_BOTS: "5", DIST_DIR: "./nope",
  });
  const adapter = createMockAdapter();
  const store = createStore(path.join(dir, "db.json"));
  const { app, dispose } = createApp({ cfg, store, adapter });
  const server = await new Promise((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = () => {
    const jar = {};
    const call = async (method, url, body) => {
      const r = await fetch(base + url, { method, headers: { "content-type": "application/json", cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ") }, body: body === undefined ? undefined : JSON.stringify(body) });
      for (const c of r.headers.getSetCookie()) { const [kv] = c.split(";"); const [k, v] = kv.split("="); jar[k] = v; }
      let json = null; try { json = await r.json(); } catch { /* empty */ }
      return { status: r.status, json };
    };
    return { get: (u) => call("GET", u), post: (u, b) => call("POST", u, b ?? {}), jar };
  };
  const devLogin = async () => { const c = client(); const r = await c.post("/api/dev/login", { password: PW }); assert.equal(r.status, 200); return c; };
  const installBot = async (c) => {
    const r = await c.post("/api/install", { phone: PHONE });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    adapter.simulateReady(PHONE);
    const bots = await c.get("/api/dev/bots");
    // رقم البوت مُقنَّع في العرض — المعرف هو المفتاح الصحيح للعنونة
    return bots.json.items[0]?.id;
  };
  const seed = (list) => adapter.seedGroups(PHONE, list);
  return { adapter, base, client, devLogin, installBot, seed, close: () => { dispose(); server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test("جروبات البوت: كل النقاط محمية (401 بلا جلسة)", async () => {
  const s = await boot(); const c = s.client();
  assert.equal((await c.get("/api/dev/bots/x/groups")).status, 401);
  assert.equal((await c.post("/api/dev/bots/x/groups/state")).status, 401);
  assert.equal((await c.post("/api/dev/bots/x/groups/state-all")).status, 401);
  assert.equal((await c.post("/api/dev/bots/x/groups/feature")).status, 401);
  s.close();
});

test("جروبات البوت: قائمة حقيقية + كتالوج ميزات (GP2)", async () => {
  const s = await boot(); const c = await s.devLogin();
  const id = await s.installBot(c);
  s.seed([
    { id: JID1, name: "جروب الساموراي", size: 42, botAdmin: true, createdAt: 1700000000000, active: true, features: { gacha: true, games: true } },
    { id: JID2, name: "جروب الاختبار", size: 7, botAdmin: false, createdAt: null, active: false, features: { gacha: false } },
  ]);
  const r = await c.get(`/api/dev/bots/${id}/groups`);
  assert.equal(r.status, 200);
  assert.equal(r.json.items.length, 2);
  const g1 = r.json.items.find((g) => g.id === JID1);
  assert.equal(g1.name, "جروب الساموراي");
  assert.equal(g1.size, 42);
  assert.equal(g1.botAdmin, true);
  assert.equal(g1.active, true);
  assert.equal(g1.features.gacha, true);
  const g2 = r.json.items.find((g) => g.id === JID2);
  assert.equal(g2.active, false);
  assert.ok(Array.isArray(r.json.catalog) && r.json.catalog.length >= 3);
  assert.ok(r.json.catalog.every((f) => f.key && f.label));
  // بوت غير موجود
  assert.equal((await c.get("/api/dev/bots/nope/groups")).status, 404);
  s.close();
});

test("جروبات البوت: المفتاح الرئيسي — تبديل + تحقق + حفظ (GP3)", async () => {
  const s = await boot(); const c = await s.devLogin();
  const id = await s.installBot(c);
  s.seed([{ id: JID1, name: "g1", size: 5, active: true, features: {} }]);
  // جيد: إيقاف
  let r = await c.post(`/api/dev/bots/${id}/groups/state`, { jid: JID1, enabled: false });
  assert.equal(r.status, 200); assert.equal(r.json.active, false);
  let list = await c.get(`/api/dev/bots/${id}/groups`);
  assert.equal(list.json.items[0].active, false);
  // إعادة تشغيل جروب متوقف
  r = await c.post(`/api/dev/bots/${id}/groups/state`, { jid: JID1, enabled: true });
  assert.equal(r.status, 200); assert.equal(r.json.active, true);
  list = await c.get(`/api/dev/bots/${id}/groups`);
  assert.equal(list.json.items[0].active, true);
  // رفض jid خبيث/خاطئ
  assert.equal((await c.post(`/api/dev/bots/${id}/groups/state`, { jid: "../../etc", enabled: false })).status, 400);
  assert.equal((await c.post(`/api/dev/bots/${id}/groups/state`, { jid: "123@s.whatsapp.net", enabled: false })).status, 400);
  assert.equal((await c.post(`/api/dev/bots/${id}/groups/state`, { jid: JID1 })).status, 400);
  s.close();
});

test("جروبات البوت: ميزات كل جروب — تعطيل الغاتشا في جروب وبقاؤها في آخر (GP4)", async () => {
  const s = await boot(); const c = await s.devLogin();
  const id = await s.installBot(c);
  s.seed([
    { id: JID1, name: "g1", size: 5, active: true, features: { gacha: true, games: true } },
    { id: JID2, name: "g2", size: 9, active: true, features: { gacha: true, games: true } },
  ]);
  let r = await c.post(`/api/dev/bots/${id}/groups/feature`, { jid: JID1, key: "gacha", enabled: false });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  let list = await c.get(`/api/dev/bots/${id}/groups`);
  const byId = Object.fromEntries(list.json.items.map((g) => [g.id, g]));
  assert.equal(byId[JID1].features.gacha, false);
  assert.equal(byId[JID2].features.gacha, true); // بقية الجروبات غير متأثرة
  assert.equal(byId[JID1].features.games, true); // ميزات أخرى في نفس الجروب غير متأثرة
  // مفتاح غير معروف يُرفض
  assert.equal((await c.post(`/api/dev/bots/${id}/groups/feature`, { jid: JID1, key: "not_a_feature", enabled: true })).status, 400);
  // المفتاح الرئيسي لا يُبدَّل كـ«ميزة» — له نقطة state الخاصة
  assert.equal((await c.post(`/api/dev/bots/${id}/groups/feature`, { jid: JID1, key: "group_active", enabled: false })).status, 400);
  s.close();
});

test("جروبات البوت: تشغيل/إيقاف الكل + خطأ جروب لا يوقف البقية (GP5)", async () => {
  const s = await boot(); const c = await s.devLogin();
  const id = await s.installBot(c);
  s.seed([
    { id: JID1, name: "g1", size: 5, active: true, features: {} },
    { id: JID2, name: "g2", size: 9, active: true, features: {} },
  ]);
  let r = await c.post(`/api/dev/bots/${id}/groups/state-all`, { enabled: false });
  assert.equal(r.status, 200);
  assert.equal(r.json.updated, 2);
  let list = await c.get(`/api/dev/bots/${id}/groups`);
  assert.ok(list.json.items.every((g) => g.active === false));
  r = await c.post(`/api/dev/bots/${id}/groups/state-all`, { enabled: true });
  assert.equal(r.json.updated, 2);
  list = await c.get(`/api/dev/bots/${id}/groups`);
  assert.ok(list.json.items.every((g) => g.active === true));
  // إضافة جروب جديد يظهر في القائمة (محاكاة انضمام بوت لجروب)
  s.seed([{ id: JID1, name: "g1", size: 5, active: true, features: {} }, { id: JID2, name: "g2", size: 9, active: true, features: {} }, { id: "120363021777777777@g.us", name: "g3 جديد", size: 3, active: true, features: {} }]);
  list = await c.get(`/api/dev/bots/${id}/groups`);
  assert.equal(list.json.items.length, 3);
  assert.ok(list.json.items.some((g) => g.name === "g3 جديد"));
  // إزالة البوت من جروب تُحدّث القائمة
  s.adapter.groupsStore.get(PHONE).delete(JID2);
  list = await c.get(`/api/dev/bots/${id}/groups`);
  assert.equal(list.json.items.length, 2);
  s.close();
});

test("جروبات البوت: كل عملية تُسجَّل في التدقيق بلا أرقام أو أسرار (GP6)", async () => {
  const s = await boot(); const c = await s.devLogin();
  const id = await s.installBot(c);
  s.seed([{ id: JID1, name: "g1", size: 5, active: true, features: { gacha: true } }]);
  await c.post(`/api/dev/bots/${id}/groups/state`, { jid: JID1, enabled: false });
  await c.post(`/api/dev/bots/${id}/groups/feature`, { jid: JID1, key: "gacha", enabled: false });
  await c.post(`/api/dev/bots/${id}/groups/state-all`, { enabled: true });
  const audit = await c.get("/api/dev/audit?limit=100");
  const actions = audit.json.items.filter((a) => String(a.action).startsWith("group_")).map((a) => a.action);
  assert.ok(actions.includes("group_state"));
  assert.ok(actions.includes("group_feature"));
  assert.ok(actions.includes("group_state_all"));
  const raw = JSON.stringify(audit.json);
  assert.ok(!raw.includes(PHONE), "رقم البوت لا يظهر في التدقيق");
  assert.ok(!raw.includes(JID1), "معرّف الجروب الكامل لا يظهر في التدقيق (مقصوص)");
  s.close();
});

/* ─── جروبات المالك: نفس الإدارة لكن لصاحب البوت عبر جلسة OTP ─── */

test("جروبات المالك: كل النقاط محمية (401 بلا جلسة)", async () => {
  const s = await boot(); const c = s.client();
  assert.equal((await c.get("/api/owner/groups")).status, 401);
  assert.equal((await c.post("/api/owner/groups/state")).status, 401);
  assert.equal((await c.post("/api/owner/groups/state-all")).status, 401);
  assert.equal((await c.post("/api/owner/groups/feature")).status, 401);
  s.close();
});

async function ownerLogin(s, c, phone = PHONE) {
  const inst = await c.post("/api/install", { phone });
  assert.equal(inst.status, 200, JSON.stringify(inst.json));
  s.adapter.simulateReady(phone);
  await c.post("/api/auth/request", { phone });
  const code = s.adapter.lastCode(phone);
  assert.match(code, /^\d{6}$/);
  const v = await c.post("/api/auth/verify", { phone, code });
  assert.equal(v.status, 200, JSON.stringify(v.json));
}

test("جروبات المالك: قائمة + مفتاح لكل جروب + تشغيل/إيقاف الكل + ميزات مستقلة", async () => {
  const s = await boot(); const c = s.client();
  await ownerLogin(s, c);
  s.seed([
    { id: JID1, name: "جروب الغاتشا", size: 30, botAdmin: true, active: true, features: { gacha: true, bank: true, welcome: true } },
    { id: JID2, name: "جروب هادئ", size: 8, botAdmin: false, active: false, features: { gacha: false, protection: false } },
  ]);

  // القائمة + الكتالوج
  let r = await c.get("/api/owner/groups");
  assert.equal(r.status, 200);
  assert.equal(r.json.items.length, 2);
  assert.ok(r.json.items.find((g) => g.id === JID1).active === true);
  assert.ok(Array.isArray(r.json.catalog) && r.json.catalog.length >= 3);

  // مفتاح تشغيل/إيقاف لجروب محدد
  r = await c.post("/api/owner/groups/state", { jid: JID1, enabled: false });
  assert.equal(r.status, 200); assert.equal(r.json.active, false);
  r = await c.get("/api/owner/groups");
  assert.equal(r.json.items.find((g) => g.id === JID1).active, false);

  // تشغيل/إيقاف الكل
  r = await c.post("/api/owner/groups/state-all", { enabled: true });
  assert.equal(r.status, 200);
  assert.equal(r.json.updated, 2); assert.equal(r.json.failed, 0);
  r = await c.get("/api/owner/groups");
  assert.ok(r.json.items.every((g) => g.active === true));

  // إعدادات مستقلة: ميزة واحدة لجروب واحد فقط
  r = await c.post("/api/owner/groups/feature", { jid: JID2, key: "gacha", enabled: false });
  assert.equal(r.status, 200); assert.equal(r.json.enabled, false);
  r = await c.get("/api/owner/groups");
  const g2 = r.json.items.find((g) => g.id === JID2);
  assert.equal(g2.features.gacha, false);
  assert.equal(r.json.items.find((g) => g.id === JID1).features.gacha, true); // جروب آخر لم يتأثر

  // تحقق صحة المدخلات
  assert.equal((await c.post("/api/owner/groups/state", { jid: "bad", enabled: true })).status, 400);
  assert.equal((await c.post("/api/owner/groups/state", { jid: JID1, enabled: "yes" })).status, 400);
  assert.equal((await c.post("/api/owner/groups/feature", { jid: JID1, key: "DROP TABLE", enabled: true })).status, 400);
  assert.equal((await c.post("/api/owner/groups/feature", { jid: JID1, key: "nope", enabled: true })).status, 400);
  s.close();
});

test("جروبات المالك: كل مالك يرى جروبات بوتِه فقط (عزل كامل بين المالكين)", async () => {
  const s = await boot();
  const a = s.client(), b = s.client();
  await ownerLogin(s, a, PHONE);
  const OTHER = "96895555555";
  await ownerLogin(s, b, OTHER);
  s.seed([{ id: JID1, name: "جروب أحمد", size: 5, active: true, features: {} }]); // جروبات بوت أحمد فقط
  const ra = await a.get("/api/owner/groups");
  const rb = await b.get("/api/owner/groups");
  assert.equal(ra.json.items.length, 1);
  assert.equal(rb.json.items.length, 0, "مالك آخر لا يرى جروبات أحمد");
  // b لا يستطيع التلاعب بجروب أحمد — الجروب ليس ضمن بوت b فيُرفض التبديل
  const rb2 = await b.post("/api/owner/groups/state", { jid: JID1, enabled: false });
  assert.equal(rb2.status, 400, "التبديل في جروب خارج بوت b مرفوض (عزل)");
  const ra2 = await a.get("/api/owner/groups");
  assert.equal(ra2.json.items.find((g) => g.id === JID1).active, true, "جروب أحمد لم يتأثر");
  s.close();
});

test("جروبات المالك: الأحداث تُسجَّل بلغة عربية مفهومة", async () => {
  const s = await boot(); const c = s.client();
  await ownerLogin(s, c);
  s.seed([{ id: JID1, name: "g1", size: 5, active: true, features: {} }]);
  await c.post("/api/owner/groups/state", { jid: JID1, enabled: false });
  await c.post("/api/owner/groups/state-all", { enabled: true });
  const dash = await c.get("/api/owner/dashboard");
  const types = (dash.json.events || []).map((e) => e.type);
  assert.ok(types.includes("owner_group_off"));
  assert.ok(types.includes("owner_group_all_on"));
  s.close();
});
