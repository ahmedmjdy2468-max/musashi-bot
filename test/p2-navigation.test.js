/**
 * 🔱 MUSASHI BOT · test/p2-navigation.test.js
 * اختبارات نواة التنقّل التفاعلي (P2): توجيه الأزرار، رجوع/رئيسية،
 * تنفيذ الأوامر الحقيقية من الأزرار، وصندوق رسائل الخطأ الموحّد.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import UltraDB from "../core/UltraDB.js";
import { clearAllLocks } from "../core/locks.js";
import {
  handleButtonResponse,
  dispatchCommandText,
  formatNavBody,
  navCommandId,
  navViewId,
  DEFAULT_NAV_VIEWS,
  resetNav,
} from "../core/navigation.js";
import { errorBox, usageError } from "../core/errors.js";

function setupTempDB(t) {
  const dir = mkdtempSync(join(tmpdir(), "musashi-p2-nav-"));
  global.db = new UltraDB(join(dir, "database.json"));
  t.after(() => {
    try { global.db?.flushSync?.(); } catch {}
    try { global.db?.close?.(); } catch {}
    clearAllLocks();
  });
}

function fakeM(sender, chat, { buttonId = null } = {}) {
  return {
    sender,
    chat,
    body: buttonId ? "عرض تفاعلي" : "",
    text: "",
    isButtonResponse: buttonId !== null,
    buttonId,
    isOwner: false,
    isAdmin: false,
    isGroup: true,
    __replies: [],
    __sent: [],
    async reply(text) { this.__replies.push(text); },
  };
}

function fakeConn() {
  const conn = {
    __sent: [],
    async sendMessage(jid, payload) { conn.__sent.push({ jid, payload }); return {}; },
    async relayMessage() { throw new Error("native flow disabled in tests"); },
  };
  conn.sock = conn;
  conn.user = { id: "990@s.whatsapp.net" };
  return conn;
}

function fakeBot(handlers) {
  return { getAllCommands: () => handlers };
}

function asHandler(command, fn) {
  const h = async (...a) => fn(...a);
  h.command = command;
  return h;
}

test("P2-1: تجاهل الرسائل العادية ورسائل الأزرار غير المعروفة", async (t) => {
  setupTempDB(t);
  const conn = fakeConn();
  const bot = fakeBot([]);

  const plain = fakeM("111@s.whatsapp.net", "chat-a");
  assert.equal(await handleButtonResponse(plain, { conn, bot }), false);

  const foreign = fakeM("111@s.whatsapp.net", "chat-a", { buttonId: "other-bot:xyz" });
  assert.equal(await handleButtonResponse(foreign, { conn, bot }), false);
  assert.equal(conn.__sent.length, 0);
});

test("P2-2: زر قسم تفاعلي يفتح بطاقة بأوامر حقيقية + زر رجوع يعود للرئيسية", async (t) => {
  setupTempDB(t);
  resetNav("chat-b");
  const conn = fakeConn();
  let menuCalls = 0;
  const bot = fakeBot([asHandler(["اوامر"], async () => { menuCalls += 1; })]);

  const m = fakeM("222@s.whatsapp.net", "chat-b", { buttonId: navViewId("bank") });
  assert.equal(await handleButtonResponse(m, { conn, bot }), true);

  assert.equal(conn.__sent.length, 1);
  const text = conn.__sent[0].payload.text || "";
  assert.match(text, /البنك والمحفظة/);
  assert.match(text, /\.رصيدي/);

  const back = fakeM("222@s.whatsapp.net", "chat-b", { buttonId: "musashi:back" });
  assert.equal(await handleButtonResponse(back, { conn, bot }), true);
  assert.equal(menuCalls, 1);

  resetNav("chat-b");
});

test("P2-3: زر أمر ينفّذ الأمر الحقيقي مع سياق صحيح", async (t) => {
  setupTempDB(t);
  const conn = fakeConn();
  const seen = [];
  const bot = fakeBot([
    asHandler(["رصيدي"], async (m2, ctx2) => { seen.push({ body: m2.body, command: ctx2.command, args: ctx2.args }); }),
  ]);

  const m = fakeM("333@s.whatsapp.net", "chat-c", { buttonId: navCommandId("رصيدي") });
  assert.equal(await handleButtonResponse(m, { conn, bot }), true);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].body, ".رصيدي");
  assert.equal(seen[0].command, "رصيدي");
  assert.deepEqual(seen[0].args, []);
});

test("P2-4: الأزرار القديمة الشبيهة بالأوامر تعمل الآن فعلياً", async (t) => {
  setupTempDB(t);
  const conn = fakeConn();
  const seen = [];
  const bot = fakeBot([
    asHandler(["اوامر"], async (m2, ctx2) => { seen.push({ text: ctx2.text, args: ctx2.args }); }),
  ]);

  const homeBtn = fakeM("444@s.whatsapp.net", "chat-d", { buttonId: ".اوامر" });
  assert.equal(await handleButtonResponse(homeBtn, { conn, bot }), true);

  const categoryBtn = fakeM("444@s.whatsapp.net", "chat-d", { buttonId: ".اوامر 14" });
  assert.equal(await handleButtonResponse(categoryBtn, { conn, bot }), true);

  assert.deepEqual(seen[0], { text: "اوامر", args: [] });
  assert.deepEqual(seen[1], { text: "اوامر 14", args: ["14"] });
});

test("P2-5: أمر غير موجود في الأزرار يعيد رسالة خطأ إرشادية", async (t) => {
  setupTempDB(t);
  const conn = fakeConn();
  const bot = fakeBot([]);
  const m = fakeM("555@s.whatsapp.net", "chat-e", { buttonId: navCommandId("أمر_غير_موجود") });
  assert.equal(await dispatchCommandText({ conn, bot }, "أمر_غير_موجود", m), false);
  assert.match(m.__replies[0], /غير متاح حالياً/);
  assert.match(m.__replies[0], /أمر_غير_موجود/);
});

test("P2-6: صندوق الخطأ الموحّد يعرض السبب والحل والمثال", () => {
  const box = errorBox({
    title: "القسم «99» غير موجود",
    reason: "سبب تجريبي.",
    fix: "حل تجريبي.",
    example: ".اوامر 14",
  });
  assert.match(box, /❌/);
  assert.match(box, /السبب: سبب تجريبي/);
  assert.match(box, /الحل: حل تجريبي/);
  assert.match(box, /مثال: \*\.اوامر 14\*/);

  const usage = usageError({ command: "تحويل_كوكيز", usage: "تحويل_كوكيز @منشن 100", why: "يحتاج الوجهة والمبلغ." });
  assert.match(usage, /استخدام خاطئ/);
  assert.match(usage, /\.تحويل_كوكيز @منشن 100/);
});
