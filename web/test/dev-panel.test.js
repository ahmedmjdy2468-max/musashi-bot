// اختبارات لوحة المطور المطوَّرة: system/activity/audit/backups/users/sessions/password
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

async function boot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-dev-"));
  const dataFile = path.join(dir, "db.json");
  const cfg = loadConfig({
    NODE_ENV: "test", SUB_PAIR_CODE: "MUSASH12", SESSION_SECRET: "x".repeat(40),
    DEV_PASSWORD_HASH: hashPassword(PW), DATA_FILE: dataFile, MAX_BOTS: "5", DIST_DIR: "./nope",
  });
  const adapter = createMockAdapter();
  const store = createStore(dataFile);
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
    return { get: (u) => call("GET", u), post: (u, b) => call("POST", u, b ?? {}), patch: (u, b) => call("PATCH", u, b), del: (u) => call("DELETE", u), jar };
  };
  const devLogin = async () => { const c = client(); const r = await c.post("/api/dev/login", { password: PW }); assert.equal(r.status, 200); return c; };
  return { adapter, store, base, client, devLogin, dataFile, dir, close: () => { dispose(); server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

const PHONE = "96891234567";
async function installBot(s, c, phone = PHONE) {
  const r = await c.post("/api/install", { phone });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  s.adapter.simulateReady(phone);
}

test("لوحة المطور: كل النقاط الجديدة محمية (401 بدون جلسة)", async () => {
  const s = await boot(); const c = s.client();
  for (const [m, u] of [["get", "/api/dev/system"], ["get", "/api/dev/activity"], ["get", "/api/dev/audit"], ["get", "/api/dev/backups"], ["post", "/api/dev/backups"], ["get", "/api/dev/users"], ["get", "/api/dev/sessions"], ["post", "/api/dev/password"], ["post", "/api/dev/sessions/revoke-others"]]) {
    const r = await c[m](u);
    assert.equal(r.status, 401, u);
  }
  s.close();
});

test("الموارد: system يعيد RAM وCPU وقاعدة البيانات والاتصالات (بيانات حقيقية)", async () => {
  const s = await boot(); const c = await s.devLogin();
  await installBot(s, c); // يضمن وجود قاعدة البيانات وأحداثاً مسجلة
  await new Promise((r) => setTimeout(r, 450)); // انتظار كتابة المخزن المؤجلة (250ms) للقرص
  const r = await c.get("/api/dev/system");
  assert.equal(r.status, 200);
  assert.ok(r.json.ram.total > 0 && r.json.ram.process > 0 && r.json.ram.pct >= 0 && r.json.ram.pct <= 100);
  assert.ok(r.json.cpu.cores >= 1 && typeof r.json.cpu.load1 === "number");
  assert.ok(r.json.uptimeMs >= 0 && typeof r.json.node === "string");
  assert.equal(r.json.db.ok, true); // DATA_FILE حقيقي في هذه البيئة
  assert.ok(Array.isArray(r.json.errors));
  s.close();
});

test("النشاط: activity يعيد 24 سلة ساعية بأعداد رقمية", async () => {
  const s = await boot(); const c = await s.devLogin();
  await installBot(s, c);
  const r = await c.get("/api/dev/activity");
  assert.equal(r.status, 200);
  assert.equal(r.json.buckets.length, 24);
  const total = r.json.buckets.reduce((n, b) => n + b.count, 0);
  assert.ok(total >= 1, "يجب أن يحتوي السجل حدث تنصيب واحد على الأقل");
  assert.ok(r.json.buckets.at(-1).count >= 1, "السلة الأخيرة (الساعة الحالية) تضم حدث التنصيب");
  s.close();
});

test("النسخ الاحتياطية: إنشاء → قائمة → رفض بدون تأكيد → استعادة فعلية تعيد البيانات", async () => {
  const s = await boot(); const c = await s.devLogin();
  await installBot(s, c);
  const created = await c.post("/api/dev/backups");
  assert.equal(created.status, 200);
  assert.match(created.json.item.name, /^backup-[\w.-]+\.json$/);
  assert.ok(fs.existsSync(path.join(s.dir, "backups", created.json.item.name)));

  const list = await c.get("/api/dev/backups");
  assert.equal(list.json.items.length, 1);

  // حذف البوت ثم الاستعادة تعيد سجله
  const bots = (await c.get("/api/dev/bots")).json.items;
  assert.equal(bots.length, 1);
  await c.del(`/api/dev/bots/${bots[0].id}`);
  assert.equal((await c.get("/api/dev/bots")).json.items.length, 0);

  const noConfirm = await c.post(`/api/dev/backups/${created.json.item.name}/restore`, {});
  assert.equal(noConfirm.status, 400); assert.equal(noConfirm.json.error, "CONFIRM");

  const badName = await c.post("/api/dev/backups/evil-name.txt/restore", { confirm: "استعادة" });
  assert.equal(badName.status, 400); assert.equal(badName.json.error, "NAME");

  const restored = await c.post(`/api/dev/backups/${created.json.item.name}/restore`, { confirm: "استعادة" });
  assert.equal(restored.status, 200, JSON.stringify(restored.json));
  assert.equal((await c.get("/api/dev/bots")).json.items.length, 1, "الاستعادة أعادت البوت المحذوف");
  s.close();
});

test("المستخدمون: عرض حقيقي + حظر يمنع التنصيب من جهة الخادم + فك الحظر", async () => {
  const s = await boot(); const c = await s.devLogin();
  await installBot(s, c);
  const users = await c.get("/api/dev/users");
  assert.equal(users.status, 200);
  assert.equal(users.json.items.length, 1);
  const u = users.json.items[0];
  assert.match(u.phone, /^\+\d{3}\*\*\*\d{3}$/);
  assert.equal(u.bots, 1);

  const bad = await c.patch("/api/dev/users/غش", { blocked: true });
  assert.equal(bad.status, 400);

  const blocked = await c.patch(`/api/dev/users/${u.phone}`, { blocked: true, note: "تجربة" });
  assert.equal(blocked.status, 200); assert.equal(blocked.json.rule.blocked, true);

  // حظر الرقم المثبَّت نفسه: محاولة إعادة تنصيب بعد فصل البوت تُرفض من الخادم
  s.adapter.simulateClose(PHONE);
  const re = await c.post("/api/install", { phone: PHONE });
  assert.equal(re.status, 403); assert.equal(re.json.error, "BLOCKED");

  const un = await c.patch(`/api/dev/users/${u.phone}`, { blocked: false });
  assert.equal(un.status, 200);
  const re2 = await c.post("/api/install", { phone: PHONE });
  assert.equal(re2.status, 200, "بعد فك الحظر يُسمح بالتنصيب");
  s.close();
});

test("سجل التدقيق: كل عملية إدارية تُسجَّل بمن/ماذا/متى/النتيجة", async () => {
  const s = await boot(); const c = await s.devLogin();
  await installBot(s, c);
  await c.post("/api/dev/backups");
  const bots = (await c.get("/api/dev/bots")).json.items;
  await c.post(`/api/dev/bots/${bots[0].id}/stop`);
  await c.del(`/api/dev/bots/${bots[0].id}`);
  const r = await c.get("/api/dev/audit");
  assert.equal(r.status, 200);
  const actions = r.json.items.map((a) => a.action);
  for (const expected of ["dev_login", "backup_create", "bot_stop", "bot_delete"]) {
    assert.ok(actions.includes(expected), `ينقص التدقيق: ${expected} — الموجود: ${actions.join(",")}`);
  }
  for (const a of r.json.items) {
    assert.ok(typeof a.ts === "number" && a.ts > 0);
    assert.ok(["ok", "fail"].includes(a.result));
    assert.ok(typeof a.target === "string");
  }
  // لا أسرار في سجل التدقيق
  assert.ok(!JSON.stringify(r.json).includes(PW));
  s.close();
});

test("الجلسات: عدّادات + إنهاء الجلسات الأخرى يبطل الجلسات الأخرى فقط", async () => {
  const s = await boot(); const c1 = await s.devLogin(); const c2 = await s.devLogin();
  const info = await c1.get("/api/dev/sessions");
  assert.equal(info.json.counts.dev, 2);
  const rev = await c1.post("/api/dev/sessions/revoke-others");
  assert.equal(rev.json.revoked, 1);
  assert.equal((await c1.get("/api/dev/me")).json.authenticated, true, "الجلسة الحالية باقية");
  assert.equal((await c2.get("/api/dev/me")).json.authenticated, false, "الجلسة الأخرى أنهيت");
  s.close();
});

test("تغيير كلمة المرور: تحقق الحالية + قوة الجديدة + تفعيل فوري + إنهاء جلسات أخرى", async () => {
  const s = await boot(); const c1 = await s.devLogin(); const c2 = await s.devLogin();
  assert.equal((await c1.post("/api/dev/password", { current: "خطأ", next: "newpass123" })).status, 401);
  assert.equal((await c1.post("/api/dev/password", { current: PW, next: "قصيرة" })).status, 400);
  assert.equal((await c1.post("/api/dev/password", { current: PW, next: "newpass123" })).status, 200);
  assert.equal((await c2.get("/api/dev/me")).json.authenticated, false, "الجلسات الأخرى أنهيت بعد تغيير كلمة المرور");
  // كلمة المرور القديمة تُرفض والجديدة تعمل (من جهة الخادم، حتى بعد إعادة تشغيل المخزن)
  const oldTry = await s.client().post("/api/dev/login", { password: PW });
  assert.equal(oldTry.status, 401);
  const c3 = s.client();
  assert.equal((await c3.post("/api/dev/login", { password: "newpass123" })).status, 200);
  const info = await c3.get("/api/dev/sessions");
  assert.equal(info.json.passwordSource, "database");
  s.close();
});
