// اختبارات استمرارية الإيقاف/إعادة التشغيل:
// 1) الإيقاف من اللوحة رحيم — يحفظ جلسة واتساب وتسجيل البوت (لا SubBots.remove)
// 2) أحداث close/badSession مكبوتة أثناء الإيقاف المقصود (لا خروج إجباري للمالك)
// 3) جلسة المالك تبقى في /api/me ما دام البوت مسجلاً حتى لو انفصل
// 4) سرّ الجلسات يدوم عبر إعادة التشغيل (يُحفظ في قاعدة بيانات اللوحة)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import { loadConfig, ensurePersistentSessionSecret } from "../server/config.js";
import { createStore } from "../server/store.js";
import { createApp } from "../server/app.js";
import { createRealAdapter } from "../server/adapters/real.js";
import { createMockAdapter } from "../server/adapters/mock.js";

/* ─── محوّل حقيقي مع SubBots وهمي ─── */
function fakeSubBots() {
  const ee = new EventEmitter();
  const bot = {
    id: "bot1",
    phoneNumber: "96891234567",
    connected: true,
    cleanupCalls: 0,
    startCalls: 0,
    async cleanup() { this.cleanupCalls++; this.connected = false; },
    async start() { this.startCalls++; this.connected = true; },
  };
  return Object.assign(ee, {
    bot,
    removed: 0,
    added: 0,
    get: (id) => (id === bot.id ? bot : null),
    list: () => [{ id: bot.id, phone: bot.phoneNumber, connected: bot.connected }],
    async remove() { this.removed++; },
    async add() { this.added++; },
  });
}

test("الإيقاف من اللوحة رحيم: cleanup بدل remove + حالة stopped", async () => {
  const sub = fakeSubBots();
  const adapter = createRealAdapter({ SubBots: sub, mainSock: () => null });
  await adapter.stop("96891234567");
  assert.equal(sub.bot.cleanupCalls, 1, "يجب استدعاء cleanup (إيقاف مؤقت)");
  assert.equal(sub.removed, 0, "ممنوع الحذف — كان يمسح جلسة واتساب");
  assert.equal(adapter.state("96891234567"), "stopped");
  // إعادة التشغيل بنفس الجلسة — بلا add (كان ينشئ uid جديداً بلا جلسة)
  await adapter.start("96891234567");
  assert.equal(sub.bot.startCalls, 1);
  assert.equal(sub.added, 0);
  assert.equal(adapter.state("96891234567"), "pairing");
});

test("أثناء الإيقاف المقصود: أحداث close/badSession مكبوتة (لا خروج إجباري)", async () => {
  const sub = fakeSubBots();
  const adapter = createRealAdapter({ SubBots: sub, mainSock: () => null });
  const seen = [];
  adapter.on("close", (d) => seen.push(["close", d.phone]));
  adapter.on("badSession", (d) => seen.push(["badSession", d.phone]));
  await adapter.stop("96891234567");
  sub.emit("close", sub.bot.id);
  sub.emit("badSession", sub.bot.id);
  assert.deepEqual(seen, [], "لا أحداث خروج أثناء الإيقاف المقصود");
  assert.equal(adapter.state("96891234567"), "stopped", "تبقى الحالة stopped");
  // بعد العودة (ready) يعاد سماع الأحداث
  sub.emit("ready", sub.bot.id);
  assert.equal(adapter.state("96891234567"), "connected");
  sub.emit("close", sub.bot.id);
  assert.deepEqual(seen, [["close", "96891234567"]]);
});

/* ─── /api/me يحافظ على جلسة المالك ─── */
async function bootWeb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-restart-"));
  const dataFile = path.join(dir, "db.json");
  const cfg = loadConfig({
    NODE_ENV: "test", SUB_PAIR_CODE: "MUSASH12", SESSION_SECRET: "x".repeat(40),
    DATA_FILE: dataFile, MAX_BOTS: "5", DIST_DIR: "./nope",
  });
  const adapter = createMockAdapter();
  const store = createStore(dataFile);
  const { app, dispose } = createApp({ cfg, store, adapter });
  const server = await new Promise((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const PHONE = "96891234567";
  const jar = {};
  const call = async (method, url, body) => {
    const r = await fetch(base + url, { method, headers: { "content-type": "application/json", cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ") }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(";"); const [k, v] = kv.split("="); jar[k] = v; }
    let json = null; try { json = await r.json(); } catch { /* empty */ }
    return { status: r.status, json };
  };
  // تنصيب بوت + دخول مالك عبر OTP
  await call("POST", "/api/install", { phone: PHONE });
  adapter.simulateReady(PHONE);
  await call("POST", "/api/auth/request", { phone: PHONE });
  const code = adapter.lastCode(PHONE);
  assert.ok(code, "رمز OTP صادر");
  const v = await call("POST", "/api/auth/verify", { phone: PHONE, code });
  assert.equal(v.status, 200, JSON.stringify(v.json));
  return { adapter, call, PHONE, close: () => { dispose(); server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test("انفصال البوت لا يمحو جلسة المالك من /api/me", async () => {
  const s = await bootWeb();
  try {
    let me = await s.call("GET", "/api/me");
    assert.equal(me.json.authenticated, true);
    // انفصال مؤقت
    s.adapter.simulateClose(s.PHONE);
    me = await s.call("GET", "/api/me");
    assert.equal(me.json.authenticated, true, "الجلسة تبقى ما دام البوت مسجلاً");
    assert.equal(me.json.disconnected, true);
    // إيقاف مؤقت من اللوحة — أيضاً تبقى الجلسة
    await s.call("POST", "/api/owner/bot/stop", {});
    me = await s.call("GET", "/api/me");
    assert.equal(me.json.authenticated, true);
    assert.equal(me.json.state, "stopped");
  } finally { s.close(); }
});

test("سرّ الجلسات يدوم عبر إعادة التشغيل (يُحفظ في قاعدة بيانات اللوحة)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-secret-"));
  const dataFile = path.join(dir, "db.json");
  try {
    // إقلاع أول: سر مفقود/مؤقت → يولَّد ويُحفظ
    let cfg = loadConfig({ NODE_ENV: "test", SUB_PAIR_CODE: "MUSASH12", DATA_FILE: dataFile });
    const store1 = createStore(dataFile);
    ensurePersistentSessionSecret(cfg, store1);
    const first = cfg.sessionSecret;
    assert.ok(first && !cfg.ephemeralSecret);
    // إقلاع ثانٍ (محاكاة إعادة تشغيل العملية): يُقرأ نفس السر من المخزن
    cfg = loadConfig({ NODE_ENV: "test", SUB_PAIR_CODE: "MUSASH12", DATA_FILE: dataFile });
    const store2 = createStore(dataFile);
    ensurePersistentSessionSecret(cfg, store2);
    assert.equal(cfg.sessionSecret, first, "نفس السر بعد إعادة التشغيل — الجلسات تبقى");
    // مع SESSION_SECRET صريح: لا يُمسّ شيء
    const cfg2 = loadConfig({ NODE_ENV: "test", SUB_PAIR_CODE: "MUSASH12", SESSION_SECRET: "y".repeat(40), DATA_FILE: dataFile });
    ensurePersistentSessionSecret(cfg2, store2);
    assert.equal(cfg2.sessionSecret, "y".repeat(40));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
