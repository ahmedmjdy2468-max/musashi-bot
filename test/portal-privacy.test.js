/**
 * 🔴 MUSASHI BOT · test/portal-privacy.test.js
 * - روابط التوكن الموقّعة (بنك/غاتشا) تُرسل في الخاص فقط، وفي المجموعة يُكتفي بإشعار.
 * - بطولة .دوري: أمر البدء يعمل مع «ابدا» بعد تطبيع الهمزة، والوصيف يستلم جائزته (90 XP · 45 كوكيز).
 */
import test from "node:test";
import assert from "node:assert/strict";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import bankPortal from "../modules/bank/portal.js";
import gachaPortal from "../modules/gacha/gachaPortal.js";
import duelsV2 from "../modules/duels/duelsV2.js";
import { ensureBankAccount, clearBankWebState } from "../lib/bankWeb.js";
import { ensureUserRecord } from "../core/samurai.js";
import { resetWebScoresRuntime } from "../lib/gamesWeb.js";

// بلا Baileys مثبّتة (نسخة معزولة بلا node_modules) السلوك الصحيح الموثق هو
// fallback نصي مرئي نظيف في الخاص بلا رابط موقّع (انظر CTA2 في
// test/cta-buttons.test.js)؛ تأكيدات البطاقة الكاملة تبقى كما هي عند حضورها.
const HAS_BAILEYS = await import("@whiskeysockets/baileys")
  .then((mod) => typeof mod.generateWAMessageFromContent === "function")
  .catch(() => false);

const CHAT = "120363000000000031@g.us";
const SENDER = "966500000031@s.whatsapp.net";
const OTHER = "966500000032@s.whatsapp.net";
const PRIVATE = "966500000031@s.whatsapp.net";

function setupDb() {
  global.db = {
    users: {},
    groups: {},
    settings: {},
    clans: {},
    bank: { accounts: {}, stats: { transfers: 0, transferred: 0 }, loans: {} },
    touch: () => {},
    flushSync: () => {},
  };
  delete global.__mstTournaments;
  delete global.__mstStakeDuels;
}

function makeConn() {
  const sent = [];
  const relayed = [];
  return {
    sent,
    relayed,
    sendMessage: async (chat, payload, opts) => {
      sent.push({ chat, payload, opts });
      return { key: { id: "msg" } };
    },
    relayMessage: async (jid, message, opts) => {
      relayed.push({ jid, message, opts });
      return { key: { id: "relay" } };
    },
    user: { id: "966500000000@s.whatsapp.net" },
  };
}

function nativeButtons(relayed, jid) {
  const buttons = [];
  for (const r of relayed) {
    if (r.jid !== jid) continue;
    const flow = r.message?.viewOnceMessage?.message?.interactiveMessage?.nativeFlowMessage;
    for (const b of flow?.buttons || []) buttons.push(b);
  }
  return buttons;
}

function webviewParams(buttons, name) {
  const btn = buttons.find((b) => b.name === name);
  return btn ? JSON.parse(btn.buttonParamsJson) : null;
}

function cardText(message) {
  const im = message?.viewOnceMessage?.message?.interactiveMessage;
  return `${im?.header?.title || ""}\n${im?.body?.text || ""}\n${im?.footer?.text || ""}`;
}

function makeM(overrides = {}) {
  const replies = [];
  return {
    replies,
    key: { id: "wamid000", fromMe: false, remoteJid: overrides.chat || CHAT },
    message: { conversation: overrides.text || "" },
    chat: overrides.chat || CHAT,
    sender: overrides.sender || SENDER,
    pushName: overrides.pushName || "أحمد",
    command: overrides.command || "",
    text: overrides.text || "",
    args: overrides.args || [],
    isGroup: overrides.isGroup !== undefined ? overrides.isGroup : true,
    mentionedJid: overrides.mentionedJid || [],
    reply: async (t) => {
      replies.push(t);
      return { key: { id: "reply" } };
    },
    react: async () => {},
  };
}

test.afterEach(() => {
  clearBankWebState();
  resetWebScoresRuntime();
  delete global.__mstTournaments;
  global.db = undefined;
});

test.beforeEach(() => {
  process.env.GAMES_URL = "https://bank.example.com";
  process.env.ENABLE_NATIVE_BUTTONS = "true";
});

test.afterEach(() => {
  delete process.env.GAMES_URL;
  delete process.env.ENABLE_NATIVE_BUTTONS;
});

test("P1) .بنك في المجموعة: الرابط الموقّع في الخاص فقط + إشعار بالمجموعة", async () => {
  setupDb();
  assert.ok(ensureBankAccount(SENDER), "حساب بنكي صالح");
  const conn = makeConn();
  const m = makeM({ command: "بنك", chat: CHAT });

  await bankPortal(m, { conn, bot: null });

  if (!HAS_BAILEYS) {
    assert.equal(conn.relayed.length, 0, "بلا Baileys لا relay");
    const privatesFallback = conn.sent.filter((s) => s.chat === SENDER);
    assert.equal(privatesFallback.length, 1, "fallback البنك يصل للخاص مرة واحدة");
    assert.match(JSON.stringify(privatesFallback[0].payload), /بنك MUSASHI/u);
    assert.doesNotMatch(JSON.stringify(privatesFallback[0].payload), /\/bank\?|[?&]t=/u, "لا رابط موقّع في نص الـ fallback");
    assert.match(m.replies[0], /خاص/);
    for (const s of conn.sent) {
      if (s.chat === CHAT) assert.doesNotMatch(JSON.stringify(s.payload), /\/bank\?/, "لا رابط توكن في المجموعة");
    }
    return;
  }
  const privates = conn.relayed.filter((s) => s.jid === SENDER);
  assert.equal(privates.length, 1, "تُرسل بطاقة الرابط للخاص مرة واحدة (Native Flow)");
  const privateText = JSON.stringify(privates[0].message);
  assert.match(privateText, /\/bank\?/, "الرابط الكامل مسموح في رسالة الخاص للمستخدم نفسه");
  const params = webviewParams(nativeButtons(conn.relayed, SENDER), "cta_url");
  assert.ok(params, "زر cta_url حقيقي في الرسالة الخاصة");
  assert.equal(params.webview_interaction, true, "الفتح داخل متصفح واتساب الداخلي");
  assert.match(params.url, /\/bank\?/, "الرابط الموقّع داخل الزر");
  assert.match(params.url, /t=/, "التوكن الموقّع موجود");
  const groupNotice = m.replies[0];
  assert.match(groupNotice, /خاص/);
  for (const s of conn.sent) {
    if (s.chat === CHAT) {
      assert.doesNotMatch(JSON.stringify(s.payload), /\/bank\?/, "لا رابط توكن في المجموعة");
    }
  }
  assert.equal(nativeButtons(conn.relayed, CHAT).length, 0, "لا أزرار ويب في المجموعة");
});

test("P2) .بنك في الخاص: البطاقة تصل للمحادثة نفسها بلا إشعار", async () => {
  setupDb();
  ensureBankAccount(SENDER);
  const conn = makeConn();
  const m = makeM({ command: "بنك", chat: PRIVATE, isGroup: false });

  await bankPortal(m, { conn, bot: null });

  if (!HAS_BAILEYS) {
    assert.equal(conn.relayed.length, 0, "بلا Baileys لا relay");
    const fallback2 = conn.sent.filter((s) => s.chat === PRIVATE);
    assert.equal(fallback2.length, 1, "fallback البنك يصل للمحادثة نفسها");
    assert.match(JSON.stringify(fallback2[0].payload), /بنك MUSASHI/u);
    assert.doesNotMatch(JSON.stringify(fallback2[0].payload), /\/bank\?|[?&]t=/u, "لا رابط موقّع في نص الـ fallback");
    assert.equal(m.replies.length, 0, "لا إشعار «رابطك خاص» في الخاص");
    return;
  }
  const privates2 = conn.relayed.filter((s) => s.jid === PRIVATE);
  assert.equal(privates2.length, 1, "البطاقة تصل للمحادثة نفسها (Native Flow)");
  assert.match(JSON.stringify(privates2[0].message), /\/bank\?/, "الرابط الكامل مسموح في رسالة الخاص للمستخدم نفسه");
  const params2 = webviewParams(nativeButtons(conn.relayed, PRIVATE), "cta_url");
  assert.ok(params2, "زر cta_url حقيقي في الخاص");
  assert.match(params2.url, /\/bank\?/);
  assert.ok(params2.url.includes("t="), "التوكن الموقّع موجود");
  assert.equal(m.replies.length, 0, "لا إشعار «رابطك خاص» في الخاص");
});

test("P3) .غاتشا في المجموعة: الرابط في الخاص فقط + إشعار بالمجموعة", async () => {
  setupDb();
  ensureUserRecord(SENDER, "أحمد");
  const conn = makeConn();
  const m = makeM({ command: "غاتشا", chat: CHAT });

  await gachaPortal(m, { conn, bot: null, command: "غاتشا" });

  if (!HAS_BAILEYS) {
    assert.equal(conn.relayed.length, 0, "بلا Baileys لا relay");
    const privatesFallback = conn.sent.filter((s) => s.chat === SENDER);
    assert.equal(privatesFallback.length, 1, "fallback الغاتشا يصل للخاص مرة واحدة");
    assert.match(JSON.stringify(privatesFallback[0].payload), /زر CTA/u);
    assert.doesNotMatch(JSON.stringify(privatesFallback[0].payload), /\/games\/gacha\?|[?&]t=/u, "لا رابط موقّع في نص الـ fallback");
    assert.match(m.replies[0], /خاص/);
    for (const s of conn.sent) {
      if (s.chat === CHAT) assert.doesNotMatch(JSON.stringify(s.payload), /\/games\/gacha\?/, "لا رابط توكن في المجموعة");
    }
    return;
  }
  const privates = conn.relayed.filter((s) => s.jid === SENDER);
  assert.equal(privates.length, 1, "بطاقة الغاتشا تُرسل للخاص (Native Flow)");
  assert.match(JSON.stringify(privates[0].message), /\/games\/gacha\?/, "الرابط الكامل مسموح في رسالة الخاص للمستخدم نفسه");
  const params3 = webviewParams(nativeButtons(conn.relayed, SENDER), "cta_url");
  assert.ok(params3, "زر cta_url حقيقي للغاتشا");
  assert.equal(params3.webview_interaction, true, "الفتح داخل متصفح واتساب الداخلي");
  assert.match(params3.url, /\/games\/gacha\?/, "رابط الغاتشا الموقّع داخل الزر");
  assert.match(m.replies[0], /خاص/);
  for (const s of conn.sent) {
    if (s.chat === CHAT) {
      assert.doesNotMatch(JSON.stringify(s.payload), /\/games\/gacha\?/, "لا رابط توكن في المجموعة");
    }
  }
  assert.equal(nativeButtons(conn.relayed, CHAT).length, 0, "لا أزرار ويب في المجموعة");
});

test("P4) .غاتشا في الخاص: البطاقة تصل للمحادثة نفسها بلا إشعار", async () => {
  setupDb();
  ensureUserRecord(SENDER, "أحمد");
  const conn = makeConn();
  const m = makeM({ command: "غاتشا", chat: PRIVATE, isGroup: false });

  await gachaPortal(m, { conn, bot: null, command: "غاتشا" });

  if (!HAS_BAILEYS) {
    assert.equal(conn.relayed.length, 0, "بلا Baileys لا relay");
    const fallback4 = conn.sent.filter((s) => s.chat === PRIVATE);
    assert.equal(fallback4.length, 1, "fallback الغاتشا يصل للمحادثة نفسها");
    assert.match(JSON.stringify(fallback4[0].payload), /زر CTA/u);
    assert.doesNotMatch(JSON.stringify(fallback4[0].payload), /\/games\/gacha\?|[?&]t=/u, "لا رابط موقّع في نص الـ fallback");
    assert.equal(m.replies.length, 0);
    return;
  }
  const privates4 = conn.relayed.filter((s) => s.jid === PRIVATE);
  assert.equal(privates4.length, 1, "البطاقة تصل للمحادثة نفسها (Native Flow)");
  assert.match(JSON.stringify(privates4[0].message), /\/games\/gacha\?/, "الرابط الكامل مسموح في رسالة الخاص للمستخدم نفسه");
  const params4 = webviewParams(nativeButtons(conn.relayed, PRIVATE), "cta_url");
  assert.ok(params4, "زر cta_url حقيقي في الخاص");
  assert.match(params4.url, /\/games\/gacha\?/);
  assert.ok(params4.url.includes("t="), "التوكن الموقّع موجود");
  assert.equal(m.replies.length, 0);
});

test("P5) .دوري ابدأ يعمل بعد تطبيع الهمزة (ابدا/ابدأ)", async () => {
  setupDb();
  const conn = makeConn();
  await duelsV2(makeM({ command: "دوري" }), { conn, bot: null, command: "دوري", text: "" });
  await duelsV2(makeM({ command: "دوري", sender: OTHER }), { conn, bot: null, command: "دوري", text: "انضم" });

  const start = makeM({ command: "دوري", text: "ابدا" });
  await duelsV2(start, { conn, bot: null, command: "دوري", text: "ابدا" });

  const texts = conn.sent.map((s) => String(s.payload.text)).join("\n").replace(/[\u064B-\u0652\u0640]/g, "");
  assert.match(texts, /انطلاق البطولة/, "المضيف يبدأ البطولة بكتابة «ابدا» بدون همزة");
  assert.equal(start.replies.some((t) => /لم يبدأ|للمضيف|مضيفه/.test(t)), false);

  await new Promise((r) => setTimeout(r, 5200));
});

test("P6) الوصيف يستلم جائزته 90 XP و45 كوكيز بعد حسم النهائي", async () => {
  setupDb();
  const conn = makeConn();
  ensureUserRecord(SENDER, "لاعب أول");
  ensureUserRecord(OTHER, "لاعب ثانٍ");

  await duelsV2(makeM({ command: "دوري", sender: SENDER }), { conn, bot: null, command: "دوري", text: "" });
  await duelsV2(makeM({ command: "دوري", sender: OTHER }), { conn, bot: null, command: "دوري", text: "انضم" });
  await duelsV2(makeM({ command: "دوري", sender: SENDER }), { conn, bot: null, command: "دوري", text: "ابدا" });

  await new Promise((r) => setTimeout(r, 5200));

  const flat = (t) => String(t).replace(/[\u064B-\u0652\u0640]/g, "");
  const resultMsg = conn.sent.map((s) => String(s.payload.text)).map(flat).find((t) => t.includes("نتيجة البطولة"));
  assert.ok(resultMsg, "رسالة النتائج وصلت");
  assert.match(resultMsg, /الوصيف: @/, "الوصيف مذكور في النتائج (وليس —)");

  const champNumber = resultMsg.match(/بطل البطولة:\s*\*?\s*@?(\d{5,})/u)?.[1];
  assert.ok(champNumber, "اسم البطل ظاهر في النتائج");
  const champ = `${champNumber}@s.whatsapp.net`;
  const runnerUp = champ === SENDER ? OTHER : SENDER;
  assert.equal(global.db.users[runnerUp].xp, 90, "الوصيف أخذ 90 XP");
  assert.equal(global.db.users[runnerUp].cookies, 45, "الوصيف أخذ 45 كوكيز");
  assert.equal(global.db.users[champ].xp, 250, "البطل أخذ 250 XP");
  assert.equal(global.db.users[champ].cookies, 150, "البطل أخذ 150 كوكيز");
});
