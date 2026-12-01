/**
 * 🔴 MUSASHI BOT · test/bot-info.test.js
 * اختبارات قسم معلومات البوت (نمط Toki بحقوق AHMED MAGDI):
 * - .بوت بدون نص يعرض بطاقة معلومات كاملة
 * - .بوت سؤالك يبقى شات ذكي
 * - .رام يقبل الاسم البديل ram
 * - قسم المعلومات في القائمة يحمل أيقونة ℹ️ واسم معلومات البوت
 */
import test from "node:test";
import assert from "node:assert/strict";

import chat from "../modules/ai/chat.js";
import ram from "../modules/system/ram.js";
import help from "../modules/system/help.js";
import menu from "../modules/system/menu.js";
import { CATEGORIES } from "../modules/system/menu.js";
import { getCommandDoc } from "../core/commandDocs.js";

const CHAT = "120363000000000010@g.us";
const SENDER = "966500000010@s.whatsapp.net";

function setup() {
  global.db = { users: {}, groups: {}, settings: {}, touch: () => {}, flushSync: () => {} };
}

function makeM(overrides = {}) {
  const replies = [];
  return {
    replies,
    chat: CHAT,
    sender: SENDER,
    pushName: "أحمد",
    args: overrides.args || [],
    text: overrides.text || "",
    command: overrides.command || "",
    mentionedJid: [],
    reply: async (t) => {
      replies.push(t);
      return { key: { id: "reply" } };
    },
    react: async () => {},
  };
}

test("B1) قسـم معلومات البوت: بوت/شرح/اوامر مسجّلة ورام يقبل الاسم البديل ram", () => {
  setup();
  assert.deepEqual(chat.command, ["بوت"]);
  assert.ok(chat.usage.includes("بوت"));
  assert.equal(chat.category, "ai");
  assert.ok(getCommandDoc("بوت") !== "تنفيذ أمر.");

  assert.ok(help.command.includes("شرح"), "شرح غير مسجلة");
  assert.equal(help.category, "info");
  assert.ok(getCommandDoc("شرح") !== "تنفيذ أمر.");

  assert.ok(menu.command.includes("اوامر"), "اوامر غير مسجلة");
  assert.equal(menu.category, "info");

  assert.ok(ram.command.includes("رام"), "رام غير مسجلة");
  assert.ok(Array.isArray(ram.aliases) && ram.aliases.includes("ram"), "الاسم البديل ram مفقود");

  const info = CATEGORIES.find((c) => c.key === "info");
  assert.ok(info, "قسم info مفقود من القائمة");
  assert.equal(info.icon, "ℹ️");
  assert.equal(info.name, "معلومات البوت");
});

test("B2) .بوت بدون نص يعرض بطاقة معلومات بحقوق AHMED MAGDI", async () => {
  setup();
  const m = makeM({ command: "بوت", text: "" });
  await chat(m, { text: "", command: "بوت" });
  assert.equal(m.replies.length, 1, "يجب أن يرد ببطاقة واحدة");
  const card = m.replies[0];
  assert.ok(card.includes("AHMED MAGDI"), "البطاقة بدون حقوق المطور");
  assert.ok(card.includes("يعمل منذ"), "البطاقة بدون مدة التشغيل");
  assert.ok(card.includes("الإصدار"), "البطاقة بدون الإصدار");
  assert.ok(card.includes("الذاكرة"), "البطاقة بدون الذاكرة");
  assert.ok(card.includes("المطور"), "البطاقة بدون سطر المطور");
  assert.ok(card.includes("شات ذكي"), "البطاقة بدون إرشاد الشات الذكي");
  assert.match(card, /𝐌𝐔𝐒𝐀𝐒𝐇𝐈 𝐁𝐎𝐓/);
  assert.ok(card.includes("𝐁𝐘┇AHMED MAGDI"), "البطاقة بدون تذييل الحقوق");
});

test("B3) .بوت سؤالك يبقى شات ذكي ولا يعرض البطاقة", async () => {
  setup();
  const m = makeM({ command: "بوت", text: "من انت" });
  await chat(m, { text: "من انت", command: "بوت" });
  if (m.replies.length > 0) {
    assert.ok(!m.replies[0].includes("المطور:"), "عرض بطاقة المعلومات بدل الرد الذكي");
  }
});
