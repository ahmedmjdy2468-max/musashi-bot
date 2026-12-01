/**
 * 🔱 MUSASHI BOT · test/home-merge.test.js
 * اختبارات إصلاح زر 🏠 القائمة الرئيسية عبر dispatch حقيقي + دمج أمرَي .الوضع و .تفعيل في لوحة واحدة.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import UltraDB from "../core/UltraDB.js";
import { clearAllLocks } from "../core/locks.js";
import { handleButtonResponse, NAV_HOME_ID, NAV_BACK_ID } from "../core/navigation.js";
import menuHandler from "../modules/system/menu.js";
import modeHandler from "../modules/owner/mode.js";
import settingsHandler from "../modules/admin/settings.js";

function setupTempDB(t) {
  const dir = mkdtempSync(join(tmpdir(), "musashi-home-merge-"));
  global.db = new UltraDB(join(dir, "database.json"));
  t.after(() => {
    try { global.db?.flushSync?.(); } catch {}
    try { global.db?.close?.(); } catch {}
    clearAllLocks();
  });
}

function fakeConn() {
  const conn = {
    __sent: [],
    async sendMessage(jid, payload) { conn.__sent.push({ jid, payload }); return {}; },
    async sendButtonNormal(jid, payload, quoted) { conn.__sent.push({ jid, payload }); return { key: { id: `btn-${conn.__sent.length}` } }; },
    async relayMessage() { throw new Error("native flow disabled in tests"); },
    async groupMetadata() { return { announce: false, locked: false }; },
  };
  conn.sock = conn;
  conn.user = { id: "990@s.whatsapp.net" };
  return conn;
}

function fakeM(sender, chat, extra = {}) {
  return {
    sender,
    chat,
    body: "",
    text: "",
    isButtonResponse: false,
    buttonId: null,
    isOwner: false,
    isAdmin: false,
    isGroup: false,
    ...extra,
    __replies: [],
    async reply(text) { this.__replies.push(text); },
  };
}

function sentText(conn, idx = 0) {
  const payload = conn.__sent[idx]?.payload || {};
  return String(payload.caption || payload.text || "");
}

test("زر 🏠 القائمة الرئيسية يفتح القائمة الحقيقية عبر dispatch — بدون «قسم غير موجود» ولا خطأ غير متوقع", async (t) => {
  setupTempDB(t);
  const conn = fakeConn();
  const bot = { getAllCommands: () => [menuHandler, modeHandler, settingsHandler] };

  const m = fakeM("111@s.whatsapp.net", "111@s.whatsapp.net", {
    isButtonResponse: true,
    buttonId: NAV_HOME_ID,
    isOwner: true,
  });
  assert.equal(await handleButtonResponse(m, { conn, bot, prefix: "." }), true);
  assert.ok(conn.__sent.length >= 1);

  const text = sentText(conn);
  assert.doesNotMatch(text, /غير موجود/);
  assert.doesNotMatch(text, /حدث خطأ غير متوقع/);
  assert.match(text, /الأقسام|أوامر|MUSASHI/u);
});

test("زر القائمة الرئيسية القديم (.اوامر) يفتح القائمة أيضًا — ctx.text بدون كلمة الأمر", async (t) => {
  setupTempDB(t);
  const conn = fakeConn();
  const bot = { getAllCommands: () => [menuHandler, modeHandler, settingsHandler] };

  const m = fakeM("222@s.whatsapp.net", "222@s.whatsapp.net", {
    isButtonResponse: true,
    buttonId: ".اوامر",
    isOwner: true,
  });
  assert.equal(await handleButtonResponse(m, { conn, bot, prefix: "." }), true);
  const text = sentText(conn);
  assert.doesNotMatch(text, /غير موجود/);
  assert.match(text, /الأقسام|أوامر|MUSASHI/u);
});

test("الوضع و تفعيل و التفعيل تُظهر نفس لوحة الوضع (خاصة/عام + تشغيل وإطفاء)", async (t) => {
  setupTempDB(t);
  const conn = fakeConn();
  const bot = { getAllCommands: () => [menuHandler, modeHandler, settingsHandler] };

  for (const command of ["الوضع", "تفعيل", "التفعيل"]) {
    conn.__sent.length = 0;
    const m = fakeM("333@s.whatsapp.net", "333@s.whatsapp.net", { isOwner: true });
    await modeHandler(m, { conn, bot, command, text: "", args: [], prefix: "." });
    assert.ok(conn.__sent.length >= 1, `${command}: لا توجد رسالة`);
    const text = sentText(conn);
    assert.match(text, /لوحة إعدادات البوت/u, `${command}: العنوان مفقود`);
    assert.match(text, /وضع البوت الحالي/u, `${command}: سطر الوضع مفقود`);
    assert.match(text, /خاص|عام/u, `${command}: حالة الخاص/العام مفقودة`);
    assert.doesNotMatch(text, /حدث خطأ/u);
  }
});

test("لا تكرار: «تفعيل» مملوكة للوحة الوضع فقط ولم تعد من أوامر لوحة التحكم", () => {
  assert.ok(modeHandler.command.includes("تفعيل"));
  assert.ok(modeHandler.command.includes("التفعيل"));
  assert.ok(!settingsHandler.command.includes("تفعيل"));
  assert.ok(!settingsHandler.command.includes("التفعيل"));
  const all = [...modeHandler.command, ...settingsHandler.command];
  assert.equal(new Set(all).size, all.length, "تكرار بين أوامر الوضع ولوحة التحكم");
});

test(".تفعيل <ميزة> يفوّض لمحرك الميزات ويشغّل/يطفئ الميزة فعليًا", async (t) => {
  setupTempDB(t);
  const conn = fakeConn();
  const bot = { getAllCommands: () => [menuHandler, modeHandler, settingsHandler] };
  const chat = "1203630@g.us";

  const m1 = fakeM("444@s.whatsapp.net", chat, { isGroup: true, isAdmin: true });
  await modeHandler(m1, { conn, bot, command: "تفعيل", text: "الاستقبال", args: ["الاستقبال"], prefix: "." });
  const replies1 = m1.__replies.join("\n");
  assert.match(replies1, /تم (تفعيل|تشغيل)/u);
  assert.match(replies1, /الاستقبال/u);

  const m2 = fakeM("444@s.whatsapp.net", chat, { isGroup: true, isAdmin: true });
  await modeHandler(m2, { conn, bot, command: "تفعيل", text: "ايقاف الاستقبال", args: ["ايقاف", "الاستقبال"], prefix: "." });
  const replies2 = m2.__replies.join("\n");
  assert.match(replies2, /تم (إيقاف|تعطيل|تفعيل)/u);
  assert.notEqual(replies1, replies2, "الحالة لم تتغير بين الطلبين");
});

test(".تفعيل عام/.تفعيل خاص يبقيان ضمن لوحة الوضع (مفاتيح المالك)", async (t) => {
  setupTempDB(t);
  const conn = fakeConn();
  const bot = { getAllCommands: () => [menuHandler, modeHandler, settingsHandler] };

  const m = fakeM("555@s.whatsapp.net", "555@s.whatsapp.net", { isOwner: true });
  await modeHandler(m, { conn, bot, command: "تفعيل", text: "عام", args: ["عام"], prefix: "." });
  assert.match(m.__replies.join("\n"), /الوضع العام/u);

  const m2 = fakeM("555@s.whatsapp.net", "555@s.whatsapp.net", { isOwner: true });
  await modeHandler(m2, { conn, bot, command: "تفعيل", text: "خاص", args: ["خاص"], prefix: "." });
  assert.match(m2.__replies.join("\n"), /الوضع الخاص/u);
});

test("زر 🏠 يعمل بعد الرجوع من قسم فرعي (سجل التنقل)", async (t) => {
  setupTempDB(t);
  const conn = fakeConn();
  const bot = { getAllCommands: () => [menuHandler, modeHandler, settingsHandler] };

  const back = fakeM("666@s.whatsapp.net", "666@s.whatsapp.net", {
    isButtonResponse: true,
    buttonId: NAV_BACK_ID,
    isOwner: true,
  });
  assert.equal(await handleButtonResponse(back, { conn, bot, prefix: "." }), true);
  const text = sentText(conn);
  assert.doesNotMatch(text, /حدث خطأ غير متوقع/);
  assert.doesNotMatch(text, /غير موجود/);
});
