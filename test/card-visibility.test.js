/**
 * 🔴 MUSASHI BOT · test/card-visibility.test.js
 * ضمانة «صح بدون رد» بتصميم «رسالة واحدة»: البطاقة التفاعلية نفسها هي الرسالة المرئية الوحيدة،
 * وإذا فشل مسار Native Flow (relayMessage) تماماً يُرسل النص الاحتياطي بدلاً منها — لا ✅ صامتة ولا رسالة مكررة.
 */
import test from "node:test";
import assert from "node:assert/strict";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";
process.env.ENABLE_NATIVE_BUTTONS = "true";
process.env.GAMES_URL = "https://bank.example.com";

import bankPortal from "../modules/bank/portal.js";
import gachaPortal from "../modules/gacha/gachaPortal.js";
import { ensureBankAccount } from "../lib/bankWeb.js";
import { ensureUserRecord } from "../core/samurai.js";

// بلا Baileys مثبّتة (نسخة معزولة بلا node_modules) السلوك الصحيح الموثق هو
// fallback نصي مرئي نظيف بلا رابط موقّع (انظر CTA2 في test/cta-buttons.test.js)؛
// تأكيدات البطاقة الكاملة تبقى كما هي عند حضورها.
const HAS_BAILEYS = await import("@whiskeysockets/baileys")
  .then((mod) => typeof mod.generateWAMessageFromContent === "function")
  .catch(() => false);

const PRIVATE = "966500000077@s.whatsapp.net";
const GROUP = "120363000000000077@g.us";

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
}

function makeConn({ relayThrows = false } = {}) {
  const conn = {
    sent: [],
    relayed: [],
    sendMessage: async (chat, payload) => {
      conn.sent.push({ chat, payload });
      return { key: { id: `m${conn.sent.length}` } };
    },
    relayMessage: async (jid, message, opts) => {
      if (relayThrows) throw new Error("relay down");
      conn.relayed.push({ jid, message, opts });
      return { key: { id: `r${conn.relayed.length}` } };
    },
    user: { id: "966500000000@s.whatsapp.net" },
  };
  return conn;
}

function makeM(overrides = {}) {
  const m = {
    command: "بنك",
    chat: PRIVATE,
    sender: PRIVATE,
    isGroup: false,
    pushName: "مختبر",
    key: { id: "wamid000", fromMe: false, remoteJid: PRIVATE },
    message: { conversation: "" },
    replies: [],
    reply: async (t) => { m.replies.push(String(t)); },
    ...overrides,
  };
  return m;
}

test("بطاقة .بنك في الخاص: رسالة واحدة — بطاقة Native تحمل النص كاملاً بلا رسالة مكررة", async () => {
  setupDb();
  ensureBankAccount(PRIVATE);
  const conn = makeConn();
  await bankPortal(makeM(), { conn, bot: null });

  if (!HAS_BAILEYS) {
    assert.equal(conn.relayed.length, 0, "بلا Baileys لا relay");
    assert.equal(conn.sent.length, 1, "رسالة fallback واحدة مرئية");
    const visible = JSON.stringify(conn.sent[0].payload);
    assert.match(visible, /بنك MUSASHI/u, "نص البنك مرئي في الـ fallback");
    assert.doesNotMatch(visible, /\/bank\?|[?&]t=/u, "لا رابط موقّع/توكن في نص الـ fallback");
    assert.match(visible, /زر CTA/u, "إرشاد زر CTA بدل الرابط الخام");
    return;
  }
  assert.equal(conn.relayed.length, 1, "البطاقة التفاعلية لم تُرسَل");
  assert.equal(conn.sent.length, 0, "رسالة نصية مكررة مع البطاقة — الأمر الواحد يجب أن يكون رسالة واحدة");
  const card = JSON.stringify(conn.relayed[0].message);
  assert.match(card, /بنك MUSASHI/u, "نص البطاقة غير موجود داخل البطاقة التفاعلية نفسها");
});

test("حتى لو انهار Native Flow بالكامل: المستخدم يرى نص البطاقة (لا ✅ صامت)", async () => {
  setupDb();
  ensureBankAccount(PRIVATE);
  const conn = makeConn({ relayThrows: true });
  await bankPortal(makeM(), { conn, bot: null });

  assert.ok(conn.sent.length >= 1, "فشل relay أسقط الرسالة المرئية أيضاً — هذا هو خطأ «صح بدون رد»");
  const visible = conn.sent.map((s) => JSON.stringify(s.payload)).join("\n");
  assert.match(visible, /بنك MUSASHI/u);
});

test("بطاقة .غاتشا في الخاص: نفس الضمانة (نص مرئي دائماً)", async () => {
  setupDb();
  ensureUserRecord(PRIVATE, "مختبر");
  const conn = makeConn({ relayThrows: true });
  await gachaPortal(makeM({ command: "غاتشا" }), { conn, bot: null, command: "غاتشا" });

  const toPrivate = conn.sent.filter((s) => s.chat === PRIVATE);
  assert.ok(toPrivate.length >= 1, "الغاتشا لا ترسل شيئاً مرئياً للخاص عند فشل Native");
});

test("في المجموعة: البطاقة تذهب للخاص فقط والمجموعة إشعار بلا روابط", async () => {
  setupDb();
  ensureBankAccount(PRIVATE);
  const conn = makeConn({ relayThrows: true });
  const m = makeM({ chat: GROUP, isGroup: true });
  await bankPortal(m, { conn, bot: null });

  for (const s of conn.sent) {
    if (s.chat === GROUP) {
      assert.doesNotMatch(JSON.stringify(s.payload), /\/bank\?/u, "رابط توكن في المجموعة!");
    }
  }
  assert.match(m.replies.join("\n"), /خاص/u, "لا يوجد إشعار للمجموعة بأن الرابط أُرسل للخاص");
});
