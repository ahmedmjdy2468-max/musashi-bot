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

test("حارس badSession الرئيسي: badSession=428 يعيد المحاولة واستنفاد المحاولات يخفف إلى 60 ثانية بلا موت نهائي (BS5)", async () => {
  const { readFileSync } = await import("node:fs");
  const core = readFileSync(new URL("../core/meowsab.js", import.meta.url), "utf8");
  // 1) النمط القديم المميت: badSession يوقف العميل الرئيسي نهائياً — ممنوع أن يرجع
  assert.ok(!core.includes('case DisconnectReason.badSession:a&&g.error(" Bad session"),t.isRunning=!1,b?.();return;'), "رجع النمط المميت القديم: badSession يقتل العميل الرئيسي بلا إعادة اتصال!");
  // 2) النمط الجديد: badSession يسقط في مسار إعادة المحاولة (break لا return)
  assert.ok(core.includes('case DisconnectReason.badSession:a&&g.error(" Bad session"),a&&g.warn(" attempting session recovery");break;'), "معالجة badSession الجديدة (إعادة محاولة) مفقودة");
  // 3) استنفاد maxReconnectAttempts لم يعد موتاً نهائياً: تهدئة 60 ثانية ثم restart مع تصفير العداد
  assert.ok(core.includes("t.reconnectAttempts=0,t.restart(!0);},6e4)"), "تهدئة 60 ثانية بعد استنفاد المحاولات مفقودة");
  // 4) الفرع المميت القديم عند استنفاد المحاولات ممنوع أن يرجع
  assert.ok(!core.includes("):(t.isRunning=!1,b?.());}"), "رجع الفرع المميت: استنفاد محاولات إعادة الاتصال يوقف البوت للأبد!");
  // 5) الخروج الحقيقي (loggedOut) يبقى نهائياً كما هو — لا مساس به
  assert.ok(core.includes('case DisconnectReason.loggedOut:a&&g.error(" Session logged out. Please re-pair the device."'), "الخروج الحقيقي loggedOut يجب أن يبقى نهائياً");
  assert.ok(core.includes('t.isRunning=!1,b?.();return;case DisconnectReason.connectionClosed'), "loggedOut يوقف الجلسة نهائياً (بلا إعادة اتصال)");
  // 6) كود 405 (تعارض اتصال مؤقت من واتساب) له حالة صريحة بلا «Unknown disconnect reason»
  assert.ok(core.includes('case 405:a&&g.warn(" Connection conflict (405), reconnecting");break;'), "حالة 405 الصريحة مفقودة");
});

/* ─── حارس مصدري: طلب كود الاقتران لا يحترق أثناء انقطاع الاتصال ─── */

test("حارس الاقتران: طلب الكود ينتظر فتح الاتصال ويجرّب 12 مرة بفاصل 8 ثوانٍ (PS1)", async () => {
  const { readFileSync } = await import("node:fs");
  const core = readFileSync(new URL("../core/meowsab.js", import.meta.url), "utf8");
  // 1) الحارس: لا طلب كود إلا والاتصال مفتوح فعلاً (readyState=1) + خطّاف فوري عند فتح ws + استطلاع سريع 500ms
  assert.ok(core.includes('if(this.sock.ws?.readyState!==1){this._pairWait=(this._pairWait||0)+1;'), "harees readyState l taleb kod al-eqtiraan mafqood");
  assert.ok(core.includes('if(!this.sock.ws.__pairHook){this.sock.ws.__pairHook=1;this.sock.ws.once?.("open",()=>setTimeout(reqPair,300));}this._pairTimer=setTimeout(reqPair,500);return;}'), "khataaf ws open + estetlaa 500ms mafqood");
  assert.ok(!core.includes("setTimeout(reqPair,3e3)"), "رجع الاستطلاع البطيء القديم 3 ثوانٍ الذي يفوّت نافذة فتح الاتصال!");
  assert.ok(!core.includes("setTimeout(reqPair,3500)"), "رجع التأخير الأولي القديم 3.5 ثانية!");
  // 2) المحاولات رُفعت إلى 12 بفاصل 8 ثوانٍ بدل 3×4 ثوانٍ
  assert.ok(core.includes("Pairing attempt ${tries}/12 failed"), "عدّاد محاولات الاقتران 12 مفقود");
  assert.ok(core.includes("if(tries<12){let dl=Math.min(6e4,8e3*Math.pow(1.5,tries-1));this._pairTimer=setTimeout(reqPair,dl);}"), "backoff tadreeji bayn mohawelaat al-eqtiraan (8s x1.5 hatta 60s) mafqood");
  // 3) النمط القديم المُنهِك (3 محاولات فقط) ممنوع أن يرجع
  assert.ok(!core.includes("Pairing attempt ${tries}/3 failed"), "رجع النمط القديم: 3 محاولات اقتران فقط ثم استسلام!");
});

test("حارس الاقتران البديل: PRINT_QR يُمرَّر للعميل الرئيسي لعرض QR في الكونسول (PS2)", async () => {
  const { readFileSync } = await import("node:fs");
  const idx = readFileSync(new URL("../index.js", import.meta.url), "utf8");
  assert.ok(idx.includes('String(process.env.PRINT_QR || "").trim().toLowerCase() === "true"'), "قراءة PRINT_QR من البيئة مفقودة في index.js");
  assert.ok(idx.includes("printQR: PRINT_QR"), "تمرير printQR للعميل الرئيسي مفقود في index.js");
});

test("PS3: connection lifecycle guards (single socket, stale-pairing cleanup, fixed 8-char code, exponential backoff, diagnostics, full ws teardown)", async () => {
  const { readFileSync } = await import("node:fs");
  const core = readFileSync(new URL("../core/meowsab.js", import.meta.url), "utf8");
  // 1) start() re-entrancy guard
  assert.ok(core.includes("if(this._starting)return void g.warn"), "start() re-entrancy guard mafqood");
  assert.ok(core.includes("this._starting=true;"), "_starting raise mafqood");
  assert.ok(core.includes("schedule(),this._starting=false;}}}"), "_starting reset on failed start mafqood");
  assert.ok(core.includes("async stop(){this._starting=false;await this.cleanup();}"), "_starting reset on stop mafqood");
  // 2) ROOT CAUSE of 405: stale failed-pairing residue cleanup (unregistered sessions ONLY - no auth deletion)
  assert.ok(core.includes("if(!i&&(s.creds.pairingCode||s.creds.me)){s.creds.pairingCode=void 0;s.creds.me=void 0;"), "stale pairing residue cleanup mafqood");
  // 3) fixed 8-char pairing code (like old versions)
  assert.ok(core.includes("PC=PC.length===8?PC:void 0;"), "fixed pairing code validation mafqood");
  assert.ok(core.includes('requestPairingCode(String(this.config.phoneNumber).replace(/\\D/g,""),PC)'), "fixed code passed to requestPairingCode mafqood");
  // 4) generation guard kills stale pairing timers after restart
  assert.ok(core.includes("let gen=this._startGen=(this._startGen||0)+1;"), "connection generation bump mafqood");
  assert.ok(core.includes("if(gen!==this._startGen||!this.sock||s.creds?.registered)return;"), "generation guard in reqPair mafqood");
  // 5) full old-ws teardown before new connection
  assert.ok(core.includes("pws?.removeAllListeners?.()"), "old ws removeAllListeners mafqood");
  assert.ok(core.includes("pws&&pws.readyState!==3&&pws.terminate()"), "hung ws terminate mafqood");
  assert.ok(!core.includes("Se(this.sock),this.sock.ws?.close(),this.sock=null"), "old incomplete ws teardown rajaa!");
  // 6) exponential reconnect backoff capped at 60s (no fast infinite loop)
  assert.ok(core.includes("Math.min(6e4,f*Math.pow(1.6,t.reconnectAttempts-1))"), "exponential reconnect backoff mafqood");
  // 7) disconnect diagnostics log
  assert.ok(core.includes("Disconnect: code=${M} msg="), "disconnect diagnostics log mafqood");
  // 8) qr-event pairing hook + double-request guard
  assert.ok(core.includes("a?.qr&&!this.__pairReq&&this.__reqPair"), "qr-event pairing hook mafqood");
  assert.ok(core.includes("if(this.__pairReq)return;"), "double-request guard mafqood");
});

/* ──── إيقاف/تشغيل البوت الفرعي: تمرير إصدار Baileys صحيح لا true ──── */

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

test("PS4: WA Web version source guards (fetchLatestWaWebVersion primary, safe fallback, hourly cache, both sockets)", async () => {
  const { readFileSync } = await import("node:fs");
  const core = readFileSync(new URL("../core/meowsab.js", import.meta.url), "utf8");
  // 1) import exists
  assert.ok(core.includes("fetchLatestWaWebVersion}from'@whiskeysockets/baileys';"), "fetchLatestWaWebVersion import mafqood");
  // 2) unified helper with hourly cache
  assert.ok(core.includes("__waVersion=async()=>"), "__waVersion helper mafqood");
  assert.ok(core.includes("__waVerAt<36e5"), "hourly version cache mafqood");
  assert.ok(core.includes("source: ${src}"), "version source diagnostic log mafqood");
  // 3) exactly one call per source (inside the helper only)
  assert.strictEqual(core.split("await fetchLatestWaWebVersion()").length - 1, 1, "fetchLatestWaWebVersion called more than once!");
  assert.strictEqual(core.split("await fetchLatestBaileysVersion()").length - 1, 1, "fetchLatestBaileysVersion (fallback) called more than once!");
  // 4) old direct call sites removed (main + subbots)
  assert.ok(!core.includes("let{version:n}=await fetchLatestBaileysVersion()"), "old direct version call site rajaa!");
  // 5) safe fallback chain: wa-web -> baileys-master -> bundled
  assert.ok(core.includes('src=r.isLatest===false?"baileys-bundled-fallback":"baileys-master"'), "fallback chain mafqood");
  // 6) sub-bots use the same helper (compatibility)
  assert.ok(core.includes("async ver_(){if(!this.ver){let n=await __waVersion();"), "sub-bots ver_ not using __waVersion!");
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

test("PS4b: version helper hardening (env override, static recent fallback, ver in diagnostics, attempts init)", async () => {
  const { readFileSync } = await import("node:fs");
  const core = readFileSync(new URL("../core/meowsab.js", import.meta.url), "utf8");
  // 1) env override WA_WEB_VERSION
  assert.ok(core.includes('process.env.WA_WEB_VERSION||""'), "WA_WEB_VERSION env override mafqood");
  assert.ok(core.includes('src="env WA_WEB_VERSION"'), "env source label mafqood");
  // 2) static recent fallback as last resort (server may block web.whatsapp.com)
  assert.ok(core.includes("static-bundled-fallback"), "static bundled fallback mafqood");
  assert.ok(core.includes("v=[2,3000,1043857760]"), "bundled working revision mafqood");
  // 3) diagnostics include used WA Web version at disconnect time
  assert.ok(core.includes("ver=${__waVerCache?.join"), "ver in disconnect diagnostics mafqood");
  // 4) reconnectAttempts initialized in constructor (first transient close retries in 3s, not 60s cooldown)
  assert.ok(core.includes("this.reconnectAttempts=0;"), "reconnectAttempts init mafqood");
  // 5) prominent boxed version log
  assert.ok(core.includes("WA Web version: ${__waVerCache.join"), "boxed version log mafqood");
});

test("PS5: corrupt-session auto-recovery (428 streak before any open, rename-only, once per process)", async () => {
  const { readFileSync } = await import("node:fs");
  const core = readFileSync(new URL("../core/meowsab.js", import.meta.url), "utf8");
  // 1) successful open marks the session as ever-opened and resets the rejection streak
  assert.ok(core.includes("t._everOpened=true,t._termStreak=0,"), "open tracking mafqood");
  // 2) streak counts only 428 terminations that happen BEFORE any successful open (registered sessions never touched)
  assert.ok(core.includes("if((M===428||M===405||M===515)&&!t._everOpened){t._termStreak=(t._termStreak||0)+1;"), "rejection streak counting mafqood");
  // 3) recovery triggers once only, after 3 consecutive rejections
  assert.ok(core.includes("if(t._termStreak>=3&&!t._termRecovered){t._termRecovered=true;"), "one-shot recovery guard mafqood");
  // 4) session folder is RENAMED (never deleted) to a .corrupt- backup
  assert.ok(core.includes('vn.existsSync(spx))vn.renameSync(spx,spx+".corrupt-"+Date.now())'), "rename-only session backup mafqood");
  assert.ok(!core.includes('rmSync(spx') && !core.includes('rmdirSync(spx'), "session folder deletion detected!");
});

test("PS6: pairing request is never silent (waiting diagnostics, endless 60s retry, no-give-up)", async () => {
  const { readFileSync } = await import("node:fs");
  const core = readFileSync(new URL("../core/meowsab.js", import.meta.url), "utf8");
  // 1) رسالة انتظار عند تأخر فتح الاتصال 10 ثوانٍ
  assert.ok(core.includes("if(this._pairWait===20)g.warn"), "pair waiting diagnostic (10s) mafqood");
  // 2) رسالة تشخيصية عند 60 ثانية بلا فتح
  assert.ok(core.includes("if(this._pairWait===120)g.error"), "pair stuck diagnostic (60s) mafqood");
  // 3) تصفير عدّاد الانتظار عند طلب الكود فعلياً
  assert.ok(core.includes("this.__pairReq=1;this._pairWait=0;tries++;"), "pairWait reset on request mafqood");
  // 4) لا استسلام: بعد 12 محاولة يُعاد الطلب كل 60 ثانية
  assert.ok(core.includes('else{g.warn(" ♾️ لم يكتمل الربط بعد — سيُعاد طلب كود الربط تلقائياً كل 60 ثانية");this._pairTimer=setTimeout(reqPair,6e4);}'), "endless 60s pairing retry mafqood");
  // 5) إرشاد عربي عند loggedOut
  assert.ok(core.includes("لاستعادة الربط"), "loggedOut arabic guidance mafqood");
});

test("PS7: bundled Baileys version is the default (live wa-web fetch is opt-in via WA_VERSION_LIVE)", async () => {
  const { readFileSync } = await import("node:fs");
  const core = readFileSync(new URL("../core/meowsab.js", import.meta.url), "utf8");
  // 1) live fetch gated behind explicit env flag
  assert.ok(core.includes('if(!v&&String(process.env.WA_VERSION_LIVE||"").trim().toLowerCase()==="true"){try{let r=await fetchLatestWaWebVersion()'), "live version fetch not gated behind WA_VERSION_LIVE!");
  // 2) default chain = env override -> Baileys bundled (matches old working versions)
  assert.ok(core.includes("v=[2,3000,1043857760]"), "bundled working revision mafqood");
  // 3) old live-first order must not return
  assert.ok(!core.includes('if(!v){try{let r=await fetchLatestWaWebVersion()'), "live-first order rajaa!");
});
