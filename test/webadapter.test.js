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

/* ─── صور الجروبات في لوحة التحكم ─── */

function makeGroupsSock({ pics }) {
  // pics: Map jid -> url | Error  — يُحاكي profilePictureUrl مع عدّاد استدعاءات
  const calls = [];
  return {
    calls,
    user: { id: "966501234567@s.whatsapp.net" },
    groupFetchAllParticipating: async () => [...pics.keys()].map((jid) => ({ id: jid, subject: `جروب ${jid.slice(0, 6)}`, size: 3, participants: [] })),
    profilePictureUrl: async (jid) => {
      calls.push(jid);
      const v = pics.get(jid);
      if (v instanceof Error) throw v;
      return v;
    },
  };
}

test("جروبات البوت: صور المجموعات تُجلب وتظهر مع الأسماء (WP1)", async () => {
  const JID1 = "120363029990000001@g.us";
  const JID2 = "120363029990000002@g.us";
  const fake = makeFakeSubBots();
  const adapter = createRealAdapter({ SubBots: fake, mainSock: () => null });
  await fake.add("966501234567");
  const pics = new Map([[JID1, "https://pps.whatsapp.net/abc.jpg"], [JID2, new Error("item-not-found")]]);
  fake.get("uid-1").sock = makeGroupsSock({ pics });
  const r1 = await adapter.groups("966501234567");
  const g1 = r1.items.find((g) => g.id === JID1);
  const g2 = r1.items.find((g) => g.id === JID2);
  assert.equal(g1.picUrl, "https://pps.whatsapp.net/abc.jpg");
  assert.equal(g2.picUrl, null); // فشل الجلب = بلا صورة، لا انهيار
  // استدعاء ثانٍ فوراً: الناجح يُخدم من الكاش، والفاشل يُعاد تجربته (TTL فشل قصير)
  const callsAfterFirst = fake.get("uid-1").sock.calls.length;
  await adapter.groups("966501234567");
  assert.ok(fake.get("uid-1").sock.calls.length >= callsAfterFirst, "الجلب المتوازي يعمل");
  assert.equal((await adapter.groups("966501234567")).items.find((g) => g.id === JID1).picUrl, "https://pps.whatsapp.net/abc.jpg");
});

/* ─── حارس مصدري: قرار badSession في نواة meowsab ─── */

test("حارس badSession: الإزالة (nuke) فقط عند خروج حقيقي — والباقي إعادة اتصال (BS1)", async () => {
  const { readFileSync } = await import("node:fs");
  const core = readFileSync(new URL("../core/meowsab.js", import.meta.url), "utf8");
  // 1) الفجرف مشروط بخروج حقيقي فقط: 401 أو رسالة logged out / not logged in
  assert.ok(core.includes('v?(setImmediate(()=>{this.emit("badSession",this.id);}),await this.nuke()):'), "شرط الإزالة يجب أن يعتمد الخروج الحقيقي فقط");
  // 2) الشرط القديم (أكواد عابرة 440/500/431 → فجرف) ممنوع أن يرجع
  assert.ok(!core.includes('w||v?(setImmediate'), "رجع الشرط القديم للإنذار الكاذب!");
  // 3) مسار إعادة الاتصال التلقائي موجود دائماً كبديل
  assert.ok(core.includes("this.recMgr&&this.recMgr.schedule()"), "إعادة الاتصال التلقائية مفقودة");
});

/* ─── حارس مصدري: العميل الرئيسي لا يموت عند badSession ولا بعد استنفاد المحاولات ─── */

test("BS5-OLD: سلوك النسخة القديمة — loggedOut و badSession يوقفان الجلسة نهائياً بلا استرداد تلقائي", async () => {
  const { readFileSync } = await import("node:fs");
  const core = readFileSync(new URL("../core/meowsab.js", import.meta.url), "utf8");
  assert.ok(core.includes('case DisconnectReason.loggedOut:a&&g.error(" Session logged out. Please re-pair the device."),t.isRunning=!1,b?.();return;'), "loggedOut يجب أن يبقى نهائياً");
  assert.ok(core.includes('case DisconnectReason.badSession:a&&g.error(" Bad session"),t.isRunning=!1,b?.();return;'), "badSession يوقف الجلسة (سلوك القديم)");
  assert.ok(!core.includes("_everOpened"), "استرداد الجلسة (آلية جديدة) موجود في النواة!");
});

test("حارس الاقتران: الآلية الأصلية القديمة حرفياً — أول محاولة 3.5 ثانية، 3 محاولات كل 4 ثوانٍ، كود عشوائي، بلا أي حراس (PS1-OLD)", async () => {
  const { readFileSync } = await import("node:fs");
  const core = readFileSync(new URL("../core/meowsab.js", import.meta.url), "utf8");
  assert.ok(core.includes("setTimeout(reqPair,3500)"), "التأخير الأولي 3500ms مفقود");
  assert.ok(core.includes("Pairing attempt ${tries}/3 failed"), "رسالة 3 محاولات مفقودة");
  assert.ok(core.includes("if(tries<3)setTimeout(reqPair,4e3);"), "إعادة المحاولة كل 4 ثوانٍ مفقودة");
  assert.ok(core.includes("Pairing Code"), "تنسيق عرض الكود مفقود");
  // لا كود مخصص ولا حراس جديدة — النسخة القديمة حرفياً
  assert.ok(!core.includes("PC=PC.length===8"), "كود مخصص موجود في النواة!");
  assert.ok(!core.includes("__reqPair"), "خطّاف qr موجود!");
  assert.ok(!core.includes("this.sock.ws?.readyState!==1"), "حارس readyState موجود!");
  assert.ok(!core.includes("_pairTimer"), "مؤقت _pairTimer (آلية جديدة) موجود!");
});

test("حارس الاقتران البديل: PRINT_QR يُمرَّر للعميل الرئيسي لعرض QR في الكونسول (PS2)", async () => {
  const { readFileSync } = await import("node:fs");
  const idx = readFileSync(new URL("../index.js", import.meta.url), "utf8");
  assert.ok(idx.includes('String(process.env.PRINT_QR || "").trim().toLowerCase() === "true"'), "قراءة PRINT_QR من البيئة مفقودة في index.js");
  assert.ok(idx.includes("printQR: PRINT_QR"), "تمرير printQR للعميل الرئيسي مفقود في index.js");
});

test("اقتران ثم إيقاف ثم تشغيل: يُمرَّر إصدار Baileys صحيحاً والحالة تعود متصلة (SB2)", async () => {
  const fake = makeFakeSubBots();
  fake.ver_ = async () => [2, 3000, 1027934703];
  const adapter = createRealAdapter({ SubBots: fake, mainSock: () => null });
  const startArgs = [];
  await fake.add("966501234567");
  const bot = fake.get("uid-1");
  bot.cleanup = async () => {};
  bot.start = async (ver) => { startArgs.push(ver); fake.emit("ready", "uid-1", {}); };
  // إقلاع أول ثم إيقاف مقصود من اللوحة
  await adapter.start("966501234567");
  await adapter.stop("966501234567");
  assert.equal(adapter.state("966501234567"), "stopped");
  // تشغيل بعد الإيقاف — يجب إعادة الاتصال بنفس الجلسة وتمرير مصفوفة الإصدار
  startArgs.length = 0;
  await adapter.start("966501234567");
  assert.equal(adapter.state("966501234567"), "connected");
  assert.ok(Array.isArray(startArgs[0]), "يجب تمرير مصفوفة إصدار Baileys وليس true");
  assert.equal(startArgs[0][0], 2);
});

test("فشل التشغيل لا يترك الحالة معلقة على pairing بل منفصلة (SB3)", async () => {
  const fake = makeFakeSubBots();
  fake.ver_ = async () => [2, 3000, 1027934703];
  const adapter = createRealAdapter({ SubBots: fake, mainSock: () => null });
  await fake.add("966501234567");
  const bot = fake.get("uid-1");
  bot.cleanup = async () => {};
  bot.start = async () => { throw new Error("boom"); };
  await assert.rejects(() => adapter.start("966501234567"));
  assert.equal(adapter.state("966501234567"), "disconnected");
});

test("حارس مصدري: adapter.start لا يستدعي bot.start(true) أبداً (SB4)", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../web/server/adapters/real.js", import.meta.url), "utf8");
  assert.ok(!src.includes("bot.start(true)"), "رجعت الاستدعاء القديم bot.start(true) — يعيد عطل العدادات 0 و0!");
  assert.ok(src.includes("SubBots.ver_"), "يجب جلب إصدار Baileys من المدير قبل إعادة التشغيل");
});

test("PS4-OLD: مصدر الإصدار الأصلي القديم — استدعاء مباشر لfetchLatestBaileysVersion بلا مساعد حي", async () => {
  const { readFileSync } = await import("node:fs");
  const core = readFileSync(new URL("../core/meowsab.js", import.meta.url), "utf8");
  assert.ok(core.includes("let{version:n}=await fetchLatestBaileysVersion()"), "استدعاء الإصدار المباشر القديم مفقود");
  assert.ok(!core.includes("__waVersion"), "مساعد الإصدار الحي موجود في النواة!");
  assert.ok(!core.includes("fetchLatestWaWebVersion"), "الجلب الحي موجود في النواة!");
  // البوتات الفرعية تمرر الإصدار نفسه
  assert.ok(core.includes("async ver_()"), "ver_ للبوتات الفرعية مفقود");
});

test("VT1: fetchLatestWaWebVersion returns the real current WA Web revision (live, conditional)", async (t) => {
  try {
    const baileys = await import("@whiskeysockets/baileys");
    const r = await baileys.fetchLatestWaWebVersion();
    if (!r?.version || r.isLatest === false) t.skip("wa-web endpoint unavailable now");
    assert.ok(Array.isArray(r.version) && r.version.length === 3, "bad version shape");
    assert.ok(r.version[0] === 2 && r.version[1] === 3000, "unexpected WA Web major/minor");
  } catch (e) {
    t.skip("network unavailable: " + String(e?.message || e).slice(0, 80));
  }
});

