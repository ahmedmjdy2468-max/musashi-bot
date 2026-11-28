/**
 * 🔱 MUSASHI BOT · test/webadapter.test.js
 * اختبارات المحوّل الحقيقي بين موقع التنصيب (web/) و SubBots (core/meowsab.js):
 * تحويل الأحداث (uid → phone)، الحالة، طلب الإقران، وإعادة التنصيب بعد الانفصال.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRealAdapter } from "../web/server/adapters/real.js";

function makeFakeSubBots() {
  const fake = new EventEmitter();
  const bots = new Map();
  fake.get = (uid) => bots.get(uid) || null;
  fake.list = () => [...bots.values()].map((b) => ({ id: b.id, phone: b.phoneNumber, name: "تست", connected: Boolean(b.connected), started: 1, messages: 3 }));
  fake.add = async (phone) => {
    const existing = [...bots.values()].find((b) => b.phoneNumber === phone);
    if (existing && existing.connected) throw new Error(`Bot ${phone} already running`);
    if (existing) { existing.connected = false; return existing.id; }
    const uid = `uid-${bots.size + 1}`;
    bots.set(uid, { id: uid, phoneNumber: phone, connected: false });
    return uid;
  };
  fake.remove = async (uid) => bots.delete(uid);
  fake.removeByPhone = async (phone) => {
    const entry = [...bots.values()].find((b) => b.phoneNumber === phone);
    if (entry) bots.delete(entry.id);
    return Boolean(entry);
  };
  return fake;
}

test("المحوّل الحقيقي يُنشأ ويستلم SubBots", () => {
  const adapter = createRealAdapter({ SubBots: makeFakeSubBots(), mainSock: () => null });
  assert.equal(typeof adapter.requestPair, "function");
  assert.equal(typeof adapter.state, "function");
});

test("حدث pair بصيغة (uid, code) يُحوَّل إلى {phone, code}", async () => {
  const fake = makeFakeSubBots();
  const adapter = createRealAdapter({ SubBots: fake, mainSock: () => null });
  const received = new Promise((resolve) => adapter.once("pair", resolve));
  await fake.add("966501234567");
  fake.emit("pair", "uid-1", "MUSASHI8");
  const payload = await received;
  assert.equal(payload.phone, "966501234567");
  assert.equal(payload.code, "MUSASHI8");
});

test("حدث ready يجعل الحالة متصلة و close يجعلها منفصلة", async () => {
  const fake = makeFakeSubBots();
  const adapter = createRealAdapter({ SubBots: fake, mainSock: () => null });
  await fake.add("966501234567");
  assert.equal(adapter.state("966501234567"), "disconnected");
  fake.emit("ready", "uid-1", {});
  assert.equal(adapter.state("966501234567"), "connected");
  fake.emit("close", "uid-1");
  assert.equal(adapter.state("966501234567"), "disconnected");
});

test("requestPair يستدعي SubBots.add ويرمي خطأ الرقم المتصل", async () => {
  const fake = makeFakeSubBots();
  const adapter = createRealAdapter({ SubBots: fake, mainSock: () => null });
  await adapter.requestPair("966501234567", "MUSASHI8");
  assert.equal(adapter.state("966501234567"), "pairing");
  fake.emit("ready", "uid-1", {});
  fake.get("uid-1").connected = true;
  await assert.rejects(() => adapter.requestPair("966501234567", "MUSASHI8"), /already running/);
});

test("sendMain يرسل عبر البوت الرئيسي ويرفض دون اتصال", async () => {
  const sent = [];
  const sock = { user: { id: "999@s.whatsapp.net" }, sendMessage: async (jid, c) => sent.push({ jid, text: c.text }) };
  const adapter = createRealAdapter({ SubBots: makeFakeSubBots(), mainSock: () => sock });
  await adapter.sendMain("966501234567", "كود 123456");
  assert.equal(sent[0].jid, "966501234567@s.whatsapp.net");
  const offline = createRealAdapter({ SubBots: makeFakeSubBots(), mainSock: () => null });
  await assert.rejects(() => offline.sendMain("966501234567", "نص"), /غير متصل/);
});

test("stats و remove يعملان على القائمة الفعلية", async () => {
  const fake = makeFakeSubBots();
  const adapter = createRealAdapter({ SubBots: fake, mainSock: () => null });
  await fake.add("966501234567");
  const stats = adapter.stats("966501234567");
  assert.equal(stats.messages, 3);
  await adapter.remove("966501234567");
  assert.equal(adapter.stats("966501234567"), null);
});

test("commands() يبني تصنيفات حقيقية من مجلد الوحدات", () => {
  const dir = mkdtempSync(join(tmpdir(), "musashi-modules-"));
  mkdirSync(join(dir, "games"));
  writeFileSync(join(dir, "games", "xo.js"), "export default {};\nhandler.command = [\"اكس_او\", \"اكسو\"];\n");
  mkdirSync(join(dir, "auto"));
  writeFileSync(join(dir, "auto", "gen.js"), "handler.command = [\"مولد\"];\n");
  const adapter = createRealAdapter({ SubBots: makeFakeSubBots(), mainSock: () => null, modulesDir: dir });
  const cats = adapter.commands();
  assert.equal(cats.length, 1);
  assert.equal(cats[0].id, "games");
  assert.deepEqual(cats[0].commands.map((c) => c.name), ["اكس_او", "اكسو"]);
});
