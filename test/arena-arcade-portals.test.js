/**
 * ⚔️ MUSASHI BOT · test/arena-arcade-portals.test.js
 * - بوابة الساحة (.ساحة): بطاقة تفاعلية في المحادثة بأزرار quick_reply/single_select
 *   تنفّذ أوامر مبارزة حقيقية — بلا روابط ويب ولا توكنات.
 * - ترقية .شخصياتي: في الخاص بطاقة interactive مع cta_url لمجموعة الغاتشا،
 *   وفي المجموعة يبقى النص القديم كما هو (بلا أي روابط توكن).
 * - بوابة الأركيد (.الالعاب): أزرار cta_url في الخاص فقط، والمجموعة تنال
 *   أزرار الألعاب النصية + إشعار بالخاص.
 */
import test from "node:test";
import assert from "node:assert/strict";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import arenaPortal from "../modules/duels/arenaPortal.js";
import arcadePortal from "../modules/games/arcadePortal.js";
import gachaHandler from "../modules/gacha/gacha.js";
import { ensureUserRecord } from "../core/samurai.js";
import { pullCharacter, getCollection } from "../core/gacha.js";

// بلا Baileys مثبّتة (نسخة معزولة بلا node_modules) السلوك الصحيح الموثق هو
// fallback نصي مرئي نظيف بلا روابط موقّعة (انظر CTA2 في test/cta-buttons.test.js)؛
// تأكيدات البطاقة الكاملة تبقى كما هي عند حضورها.
const HAS_BAILEYS = await import("@whiskeysockets/baileys")
  .then((mod) => typeof mod.generateWAMessageFromContent === "function")
  .catch(() => false);

const CHAT = "120363000000000041@g.us";
const SENDER = "966500000041@s.whatsapp.net";
const PRIVATE = "966500000041@s.whatsapp.net";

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

function buttonIds(buttons, name) {
  return buttons
    .filter((b) => b.name === name)
    .map((b) => {
      try {
        return JSON.parse(b.buttonParamsJson);
      } catch {
        return {};
      }
    });
}

function cardText(relayed, jid) {
  const r = relayed.find((s) => s.jid === jid && s.message?.viewOnceMessage?.message?.interactiveMessage);
  const im = r?.message?.viewOnceMessage?.message?.interactiveMessage;
  return im ? `${im?.header?.title || ""}\n${im?.body?.text || ""}\n${im?.footer?.text || ""}` : "";
}

function makeM(overrides = {}) {
  const replies = [];
  return {
    replies,
    key: { id: "wamid041", fromMe: false, remoteJid: overrides.chat || CHAT },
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
  delete global.__mstTournaments;
  global.db = undefined;
  delete process.env.GAMES_URL;
  delete process.env.ENABLE_NATIVE_BUTTONS;
});

test.beforeEach(() => {
  process.env.GAMES_URL = "https://games.example.com";
  process.env.ENABLE_NATIVE_BUTTONS = "true";
});

test("A1) .ساحة في المجموعة: بطاقة تفاعلية بأزرار تنفّذ أوامر حقيقية وبلا أي روابط", async () => {
  setupDb();
  const conn = makeConn();
  const m = makeM({ command: "ساحة" });

  await arenaPortal(m, { conn, bot: null, command: "ساحة" });

  if (!HAS_BAILEYS) {
    assert.equal(conn.relayed.length, 0, "بلا Baileys لا relay");
    const fallback = conn.sent.filter((s) => s.chat === CHAT);
    assert.equal(fallback.length, 1, "fallback الساحة النصي يصل للمجموعة مرة واحدة");
    assert.match(String(fallback[0].payload.text), /مبارزة/u, "أوامر الساحة ظاهرة في الـ fallback");
    assert.doesNotMatch(JSON.stringify(fallback[0].payload), /https?:\/\//, "لا روابط في fallback الساحة");
    assert.equal(m.replies.length, 0, "لا رسائل إشعار إضافية");
    return;
  }
  const relays = conn.relayed.filter((s) => s.jid === CHAT);
  assert.equal(relays.length, 1, "بطاقة الساحة تُرسل للمحادثة مرة واحدة (Native Flow)");
  const quick = buttonIds(nativeButtons(relays, CHAT), "quick_reply").map((p) => p.id);
  for (const expected of [".مبارزة", ".دوري", ".غار"]) {
    assert.ok(quick.includes(expected), `زر سريع موجود: ${expected}`);
  }
  const selects = buttonIds(nativeButtons(relays, CHAT), "single_select");
  assert.equal(selects.length, 1, "قائمة single_select واحدة للخيارات الإضافية");
  const rowIds = selects[0].sections?.flatMap((s) => s.rows || []).map((r) => r.id) || [];
  for (const expected of [".انتقام", ".رهان", ".متصدرا_الغار", ".متجر_الاسلحة"]) {
    assert.ok(rowIds.includes(expected), `صف قائمة موجود: ${expected}`);
  }
  assert.equal(nativeButtons(relays, CHAT).filter((b) => b.name === "cta_url").length, 0, "لا أزرار ويب في الساحة");
  assert.doesNotMatch(JSON.stringify(relays[0].message), /https?:\/\//, "لا روابط في بطاقة الساحة");
  assert.match(cardText(relays, CHAT), /ساحة/);
  assert.equal(m.replies.length, 0, "لا رسائل إشعار إضافية");
});

test("A2) .شخصياتي في الخاص: بطاقة تفاعلية مع cta_url لمجموعتي المتحركة", async () => {
  setupDb();
  ensureUserRecord(SENDER, "لاعب الساحة");
  const pull = await pullCharacter(SENDER, { tier: "مميز", free: true });
  assert.ok(pull.ok, "سحبة تجريبية صالحة لبناء مجموعة");
  assert.ok(getCollection(SENDER).characters.length > 0, "المجموعة غير فارغة");

  const conn = makeConn();
  const m = makeM({ command: "شخصياتي", chat: PRIVATE, isGroup: false });

  await gachaHandler(m, { conn, bot: null, command: "شخصياتي", text: "" });

  if (!HAS_BAILEYS) {
    assert.equal(conn.relayed.length, 0, "بلا Baileys لا relay");
    const fallback = conn.sent.filter((s) => s.chat === PRIVATE);
    assert.equal(fallback.length, 1, "fallback المجموعة النصي يصل للخاص مرة واحدة");
    assert.match(String(fallback[0].payload.text), /شخصيات الأنمي/u, "نص المجموعة في الـ fallback");
    assert.doesNotMatch(JSON.stringify(fallback[0].payload), /\/games\/gacha\?|[?&]t=/u, "لا رابط موقّع في نص الـ fallback");
    assert.equal(m.replies.length, 0);
    return;
  }
  const relays = conn.relayed.filter((s) => s.jid === PRIVATE);
  assert.equal(relays.length, 1, "بطاقة المجموعة تُرسل للخاص عبر Native Flow");
  assert.match(cardText(relays, PRIVATE), /شخصيات الأنمي/, "نص المجموعة داخل البطاقة");
  const wv = buttonIds(nativeButtons(relays, PRIVATE), "cta_url");
  assert.ok(wv.length >= 1, "زر مجموعتي المتحركة موجود");
  assert.equal(wv[0].webview_interaction, true, "الفتح داخل متصفح واتساب الداخلي");
  assert.match(wv[0].url, /\/games\/gacha\?/, "رابط غاتشا الويب داخل الزر");
  assert.match(wv[0].url, /t=/, "التوكن الموقّع موجود");
  const quick = buttonIds(nativeButtons(relays, PRIVATE), "quick_reply").map((p) => p.id);
  assert.ok(quick.includes(".سحب_مجاني"), "زر سحب_مجاني موجود");
  assert.ok(quick.includes(".بانر"), "زر البانر موجود");
  assert.equal(m.replies.length, 0);
});

test("A3) .شخصياتي في المجموعة: يبقى النص القديم كما هو وبلا أي روابط توكن", async () => {
  setupDb();
  ensureUserRecord(SENDER, "لاعب الساحة");
  const pull = await pullCharacter(SENDER, { tier: "مميز", free: true });
  assert.ok(pull.ok);

  const conn = makeConn();
  const m = makeM({ command: "شخصياتي", chat: CHAT });

  await gachaHandler(m, { conn, bot: null, command: "شخصياتي", text: "" });

  assert.equal(conn.relayed.length, 0, "لا بطاقات Native Flow في المسار الجماعي");
  const groupMsgs = conn.sent.filter((s) => s.chat === CHAT);
  assert.ok(groupMsgs.length >= 1, "رسالة النص القديمة وصلت للمجموعة");
  for (const s of groupMsgs) {
    assert.doesNotMatch(JSON.stringify(s.payload), /\/games\/gacha\?/, "لا رابط توكن في المجموعة");
    assert.doesNotMatch(JSON.stringify(s.payload), /https?:\/\//, "لا روابط في رسالة المجموعة");
  }
  assert.match(String(groupMsgs[0].payload.text), /شخصيات الأنمي/);
});

test("A4) .الالعاب في الخاص: أزرار cta_url تفتح ألعاب الويب داخل واتساب", async () => {
  setupDb();
  const conn = makeConn();
  const m = makeM({ command: "الالعاب", chat: PRIVATE, isGroup: false });

  await arcadePortal(m, { conn, bot: null, command: "الالعاب" });

  if (!HAS_BAILEYS) {
    assert.equal(conn.relayed.length, 0, "بلا Baileys لا relay");
    const fallback = conn.sent.filter((s) => s.chat === PRIVATE);
    assert.equal(fallback.length, 1, "fallback الأركيد النصي يصل للخاص مرة واحدة");
    assert.match(String(fallback[0].payload.text), /الألعاب النصية/u, "ألعاب الأركيد ظاهرة في الـ fallback");
    assert.doesNotMatch(JSON.stringify(fallback[0].payload), /\/games\/|[?&]t=/u, "لا روابط موقّعة في نص الـ fallback");
    assert.equal(m.replies.length, 0);
    return;
  }
  const relays = conn.relayed.filter((s) => s.jid === PRIVATE);
  assert.equal(relays.length, 1, "بطاقة الأركيد تُرسل مرة واحدة للخاص");
  assert.match(cardText(relays, PRIVATE), /بوابة الأركيد/, "عنوان البوابة في البطاقة");
  const wv = buttonIds(nativeButtons(relays, PRIVATE), "cta_url");
  assert.ok(wv.length >= 2, "أزرار ويب متعددة للألعاب");
  for (const b of wv) {
    assert.equal(b.webview_interaction, true);
    assert.match(b.url, /\/games\/(gacha|doom|snake|sonic|memory)\?/, "رابط لعبة موقّع صالح");
    assert.match(b.url, /t=/);
  }
  assert.equal(m.replies.length, 0);
});

test("A5) .الالعاب في المجموعة: أزرار نصية فقط + نسخة الويب في الخاص + إشعار", async () => {
  setupDb();
  const conn = makeConn();
  const m = makeM({ command: "الالعاب", chat: CHAT });

  await arcadePortal(m, { conn, bot: null, command: "الالعاب" });

  if (!HAS_BAILEYS) {
    assert.equal(conn.relayed.length, 0, "بلا Baileys لا relay");
    const groupFallback = conn.sent.filter((s) => s.chat === CHAT);
    assert.equal(groupFallback.length, 1, "fallback الألعاب النصي يصل للمجموعة");
    assert.doesNotMatch(JSON.stringify(groupFallback[0].payload), /\/games\//, "لا روابط ألعاب في المجموعة");
    const privateFallback = conn.sent.filter((s) => s.chat === SENDER);
    assert.equal(privateFallback.length, 1, "نسخة الويب (fallback نظيف) تُرسل للخاص");
    assert.doesNotMatch(JSON.stringify(privateFallback[0].payload), /\/games\/|[?&]t=/u, "لا رابط موقّع في نص الـ fallback");
    assert.match(String(m.replies[0] || ""), /خاص/, "إشعار المجموعة يوجّه للخاص");
    return;
  }
  const groupCards = conn.relayed.filter((s) => s.jid === CHAT);
  assert.equal(groupCards.length, 1, "بطاقة الألعاب النصية تصل للمجموعة");
  assert.equal(
    nativeButtons(groupCards, CHAT).filter((b) => b.name === "cta_url").length,
    0,
    "لا أزرار ويب في المجموعة"
  );
  const quick = buttonIds(nativeButtons(groupCards, CHAT), "quick_reply").map((p) => p.id);
  assert.ok(quick.includes(".اكس"), "زر اكس النصي في المجموعة");

  const privates = conn.relayed.filter((s) => s.jid === SENDER);
  assert.equal(privates.length, 1, "نسخة الويب الموقّعة تُرسل للخاص");
  assert.ok(
    nativeButtons(privates, SENDER).some((b) => b.name === "cta_url"),
    "أزرار cta_url في نسخة الخاص"
  );
  for (const s of conn.sent) {
    if (s.chat === CHAT) {
      assert.doesNotMatch(JSON.stringify(s.payload), /\/games\//, "لا روابط ألعاب في رسائل المجموعة");
    }
  }
  assert.match(String(m.replies[0] || ""), /خاص/, "إشعار المجموعة يوجّه للخاص");
});
