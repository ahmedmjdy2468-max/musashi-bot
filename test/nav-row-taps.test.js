/**
 * 🔱 MUSASHI BOT · test/nav-row-taps.test.js
 * اختبارات إصلاح أقسام القائمة التي لا تُفتح عند الضغط (NRT):
 * بعض إصدارات واتساب ترسل اختيار صف القائمة (single_select) بمعرّف داخل
 * selectedId أو selected_row_id، أو ترسل نص الصف فقط دون معرّف.
 * هوك التنقّل (modules/auto/02-nav-buttons.js) يجب أن يلتقط كل الأشكال.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import UltraDB from "../core/UltraDB.js";
import { clearAllLocks } from "../core/locks.js";
import { navViewId, navCommandId, resetNav } from "../core/navigation.js";
import { CATEGORIES, buildMenuSections } from "../modules/system/menu.js";
import beforeHook from "../modules/auto/02-nav-buttons.js";

function setupTempDB(t) {
  const dir = mkdtempSync(join(tmpdir(), "musashi-nav-row-"));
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

/** رسالة استجابة native flow بأي paramsJson + نص الصف */
function rowTapM(chat, { paramsJson = null, bodyText = "", listRowId = null, quoted = true } = {}) {
  const message = {};
  if (paramsJson !== null) {
    message.interactiveResponseMessage = {
      body: { text: bodyText },
      nativeFlowResponseMessage: { name: "single_select", paramsJson, version: 3 },
    };
  } else if (listRowId !== null) {
    message.listResponseMessage = {
      title: bodyText,
      singleSelectReply: { selectedRowId: listRowId },
    };
  }
  return {
    sender: `${chat}@s.whatsapp.net`,
    chat,
    body: bodyText,
    text: bodyText,
    isButtonResponse: false,
    buttonId: undefined,
    raw: { message },
    message,
    quoted: quoted ? { mtype: "interactiveMessage", text: "قائمة الأوامر" } : null,
    isOwner: false,
    isAdmin: false,
    isGroup: false,
    __replies: [],
    async reply(text) { this.__replies.push(text); },
  };
}

/** كل صفوف قائمة .اوامر (نفس مصدر البناء تماماً) */
function menuRows() {
  const grouped = new Map(CATEGORIES.map((c) => [c.key, [{ __stub: true }]]));
  const sections = buildMenuSections(CATEGORIES, grouped, ".");
  const rows = [];
  for (const sec of sections) for (const r of sec.rows || []) rows.push(r);
  return rows;
}

test("NRT1: صف بقائمة selectedId (إصدارات أحدث) يفتح القسم التفاعلي", async (t) => {
  setupTempDB(t);
  resetNav("nrt-a");
  const conn = fakeConn();
  const bot = fakeBot([]);
  const m = rowTapM("nrt-a", {
    paramsJson: JSON.stringify({ selectedId: navViewId("bank") }),
    bodyText: "💰 البنك والمحفظة",
  });
  assert.equal(await beforeHook(m, { conn, bot }), true);
  assert.ok(conn.__sent.length >= 1);
  const text = conn.__sent[0].payload.text || "";
  assert.match(text, /البنك والمحفظة/);
  resetNav("nrt-a");
});

test("NRT2: صف بمعرّف selected_row_id يُنفّذ أمر القسم الحقيقي", async (t) => {
  setupTempDB(t);
  const conn = fakeConn();
  let called = null;
  const bot = fakeBot([asHandler(["اوامر"], async (m2) => { called = m2; })]);
  const m = rowTapM("nrt-b", {
    paramsJson: JSON.stringify({ selected_row_id: ".اوامر 13" }),
    bodyText: "🎮 الألعاب والترفيه",
  });
  assert.equal(await beforeHook(m, { conn, bot }), true);
  assert.ok(called, "لم يُنفّذ أمر القسم");
  assert.deepEqual(called.args, ["13"]);
});

test("NRT3: صف بدون أي معرّف — يُطابق عنوان القسم الرسمي ويفتحه", async (t) => {
  setupTempDB(t);
  resetNav("nrt-c");
  const conn = fakeConn();
  const bot = fakeBot([]);
  const m = rowTapM("nrt-c", {
    paramsJson: JSON.stringify({ display_text: "💰 البنك والمحفظة" }),
    bodyText: "💰 البنك والمحفظة",
  });
  assert.equal(await beforeHook(m, { conn, bot }), true);
  const text = conn.__sent[0]?.payload?.text || "";
  assert.match(text, /البنك والمحفظة/);
  resetNav("nrt-c");
});

test("NRT4: استجابة listResponseMessage الكلاسيكية تُوجَّه أيضاً", async (t) => {
  setupTempDB(t);
  resetNav("nrt-d");
  const conn = fakeConn();
  const bot = fakeBot([]);
  const m = rowTapM("nrt-d", { listRowId: navViewId("games"), bodyText: "🎮 الألعاب" });
  assert.equal(await beforeHook(m, { conn, bot }), true);
  const text = conn.__sent[0]?.payload?.text || "";
  assert.match(text, /الألعاب والترفيه/);
  resetNav("nrt-d");
});

test("NRT5: كل أقسام القائمة الرسمية تُفتح عبر مطابقة العنوان (بديل آمن)", async (t) => {
  setupTempDB(t);
  const bot = fakeBot([]);
  // نستثني صفوف الفئات (cat:) لأنها تُبنى لحظة الضغط من أوامر البوت الفعلية
  const viewRows = menuRows().filter((r) => String(r.id).startsWith("musashi:view:") && !String(r.id).includes("cat%3A"));
  assert.ok(viewRows.length >= 6, `عدد أقسام غير متوقع: ${viewRows.length}`);
  let i = 0;
  for (const row of viewRows) {
    const chat = `nrt-e-${i}`;
    resetNav(chat);
    const conn = fakeConn();
    const m = rowTapM(chat, {
      paramsJson: JSON.stringify({}), // لا معرّف إطلاقاً
      bodyText: row.title,
    });
    assert.equal(await beforeHook(m, { conn, bot }), true, `القسم لم يُفتح: ${row.title}`);
    const text = conn.__sent[0]?.payload?.text || "";
    assert.ok(text.length > 0, `لا رد للقسم: ${row.title}`);
    resetNav(chat);
    i += 1;
  }
});

test("NRT6: نص عادي بنفس عنوان القسم دون اقتباس لا يُستهلك (حماية)", async (t) => {
  setupTempDB(t);
  const conn = fakeConn();
  const bot = fakeBot([]);
  const m = rowTapM("nrt-f", {
    paramsJson: JSON.stringify({ display_text: "💰 البنك والمحفظة" }),
    bodyText: "💰 البنك والمحفظة",
    quoted: false,
  });
  assert.equal(await beforeHook(m, { conn, bot }), false);
  assert.equal(conn.__sent.length, 0);
});

test("NRT7: الشكل القياسي id يعمل كما كان (لا تراجع)", async (t) => {
  setupTempDB(t);
  resetNav("nrt-g");
  const conn = fakeConn();
  const bot = fakeBot([]);
  const m = rowTapM("nrt-g", {
    paramsJson: JSON.stringify({ id: navViewId("gacha") }),
    bodyText: "🎴 الغاتشا",
  });
  assert.equal(await beforeHook(m, { conn, bot }), true);
  const text = conn.__sent[0]?.payload?.text || "";
  assert.match(text, /الغاتشا|شخصيات/);
  resetNav("nrt-g");
});

function cmdHandler(name, { category = "bank", desc = `شرح ${name}`, owner = false, admin = false, usage = null } = {}) {
  const h = async () => {};
  h.command = [name];
  h.category = category;
  h.desc = desc;
  if (owner) h.owner = true;
  if (admin) h.admin = true;
  if (usage) h.usage = usage;
  return h;
}

test("NRT8: ضغط صف قسم فئة يفتح رسالة واحدة تضم كل أوامر القسم", async (t) => {
  setupTempDB(t);
  resetNav("nrt-h");
  const conn = fakeConn();
  const bot = fakeBot([
    cmdHandler("رصيدي", { desc: "خزنتك الكاملة" }),
    cmdHandler("المتجر", { desc: "عناصر نادرة" }),
    cmdHandler("يومي", { desc: "استلم مكافآتك" }),
  ]);
  const m = rowTapM("nrt-h", {
    paramsJson: JSON.stringify({ id: navViewId("cat:bank") }),
    bodyText: "💰 الاقتصاد والمستويات",
  });
  assert.equal(await beforeHook(m, { conn, bot }), true);
  assert.equal(conn.__sent.length, 1, "يجب رسالة واحدة فقط");
  const text = conn.__sent[0].payload.text || "";
  for (const c of ["رصيدي", "المتجر", "يومي"]) assert.match(text, new RegExp(c));
  resetNav("nrt-h");
});

test("NRT9: قسم كبير (60 أمراً) يُرسل رسالة نصية واحدة بدون تقسيم", async (t) => {
  setupTempDB(t);
  resetNav("nrt-i");
  const conn = fakeConn();
  const handlers = [];
  for (let i = 1; i <= 60; i += 1) handlers.push(cmdHandler(`أمر${i}`, { category: "games", desc: `وصف الأمر رقم ${i}` }));
  const bot = fakeBot(handlers);
  const m = rowTapM("nrt-i", {
    paramsJson: JSON.stringify({ id: navViewId("cat:games") }),
    bodyText: "🎮 الألعاب والترفيه",
  });
  assert.equal(await beforeHook(m, { conn, bot }), true);
  assert.equal(conn.__sent.length, 1, "رسالة واحدة حتى للأقسام الكبيرة");
  const text = conn.__sent[0].payload.text || "";
  assert.match(text, /أمر1\b/);
  assert.match(text, /أمر60/);
  resetNav("nrt-i");
});

test("NRT10: صفوف الأقسام في القائمة تستخدم معرّفات عرض القسم الجديدة", () => {
  const catRows = menuRows().filter((r) => String(r.id).includes("cat%3A"));
  assert.ok(catRows.length >= CATEGORIES.length - 1, `صفوف الفئات أقل من المتوقع: ${catRows.length}`);
  for (const r of catRows) assert.match(String(r.id), /^musashi:view:cat%3A/);
});

test("NRT11: أوامر المالك لا تظهر لغير المالك في عرض القسم", async (t) => {
  setupTempDB(t);
  resetNav("nrt-j");
  const conn = fakeConn();
  const bot = fakeBot([
    cmdHandler("رصيدي", { desc: "خزنتك" }),
    cmdHandler("امر_سري", { desc: "للمالك فقط", owner: true }),
  ]);
  const m = rowTapM("nrt-j", {
    paramsJson: JSON.stringify({ id: navViewId("cat:bank") }),
    bodyText: "💰 الاقتصاد والمستويات",
  });
  m.isOwner = false;
  assert.equal(await beforeHook(m, { conn, bot }), true);
  const text = conn.__sent[0].payload.text || "";
  assert.match(text, /رصيدي/);
  assert.doesNotMatch(text, /امر_سري/);
  resetNav("nrt-j");
});

/* ── NRT12-14: أزرار الأوامر مع الشكل الحقيقي لـ meowsab (كائنات مغلّفة {execute}) ──
 * meowsab normalizeFunction يغلّف كل معالج داخل { execute, command, ... } غير قابل للاستدعاء.
 * dispatchCommandText يجب أن ينفذ found.execute وليس found نفسه — وإلا رمى
 * "found is not a function" وأظهر «⚠️ حدث خطأ غير متوقع أثناء معالجة الزر». */

/** معالج بالشكل الحقيقي للجهاز: كائن مغلّف كما يرجعه bot.getAllCommands() */
function wrappedHandler(name, { exec = null, owner = false } = {}) {
  const fn = exec || (async () => {});
  return { execute: fn, command: [name], category: "settings", owner: owner || undefined };
}

test("NRT12: زر أمر قديم (.الوضع خاص) مع معالجات meowsab المغلّفة {execute} يُنفَّذ بدون خطأ", async (t) => {
  setupTempDB(t);
  resetNav("nrt-k");
  const conn = fakeConn();
  const executed = [];
  const bot = fakeBot([
    wrappedHandler("الوضع", { exec: async (m2, ctx2) => { executed.push({ args: ctx2.args, command: ctx2.command }); } }),
  ]);
  // زر quick_reply من لوحة الوضع: id = ".الوضع خاص"
  const m = rowTapM("nrt-k", { paramsJson: JSON.stringify({ id: ".الوضع خاص" }), bodyText: "🔒 تفعيل الوضع الخاص" });
  m.isOwner = true;
  assert.equal(await beforeHook(m, { conn, bot }), true, "يجب أن تُستهلك رسالة الزر");
  assert.equal(executed.length, 1, "المعالج المغلّف يجب أن يُنفَّذ مرة واحدة");
  assert.deepEqual(executed[0].args, ["خاص"]);
  assert.doesNotMatch(m.__replies.join("\n"), /حدث خطأ غير متوقع/);
  resetNav("nrt-k");
});

test("NRT13: زر musashi:go: مع معالج مغلّف {execute} يُنفَّذ ويُمرَّر له النص الصحيح", async (t) => {
  setupTempDB(t);
  resetNav("nrt-l");
  const conn = fakeConn();
  const executed = [];
  const bot = fakeBot([
    wrappedHandler("رصيدي", { exec: async (m2, ctx2) => { executed.push({ args: ctx2.args, command: ctx2.command }); } }),
  ]);
  const m = rowTapM("nrt-l", {
    paramsJson: JSON.stringify({ id: navCommandId("رصيدي") }),
    bodyText: "💰 رصيدي",
  });
  m.isOwner = true;
  assert.equal(await beforeHook(m, { conn, bot }), true);
  assert.equal(executed.length, 1, "زر go: مع معالج مغلّف يجب أن يُنفَّذ");
  assert.deepEqual(executed[0].args, []);
  assert.doesNotMatch(m.__replies.join("\n"), /حدث خطأ غير متوقع/);
  resetNav("nrt-l");
});

test("NRT14: مدخل بلا execute وبلا دالة يرد برسالة توجيه بدلاً من رمي خطأ عام", async (t) => {
  setupTempDB(t);
  resetNav("nrt-m");
  const conn = fakeConn();
  const bot = fakeBot([{ command: ["اير_اوامر"], category: "settings" }]); // كائن بلا execute
  const m = rowTapM("nrt-m", { paramsJson: JSON.stringify({ id: ".اير_اوامر" }), bodyText: "اختبار" });
  m.isOwner = true;
  assert.equal(await beforeHook(m, { conn, bot }), true);
  const allReplies = m.__replies.join("\n");
  assert.doesNotMatch(allReplies, /حدث خطأ غير متوقع/, "لا يجب أن يظهر الخطأ العام");
  assert.match(allReplies, /غير متاح|اكتب/, "يجب رد توجيهي هادئ");
  resetNav("nrt-m");
});
