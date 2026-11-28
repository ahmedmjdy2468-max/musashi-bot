/**
 * 🔴 MUSASHI BOT · test/voice-change.test.js
 * اختبارات قسم تغيير الاصوات (نمط Toki بحقوق AHMED MAGDI):
 * - .مؤثرات يعرض قائمة المؤثرات
 * - .صوت / .فويس يعرضان قائمة الأصوات بدون نوع
 * - .تحدث بدون نص يعرض صندوق الاستخدام
 */
import test from "node:test";
import assert from "node:assert/strict";

import voiceChange from "../modules/voices/voice-change.js";
import { getCommandDoc } from "../core/commandDocs.js";

const CHAT = "120363000000000011@g.us";
const SENDER = "966500000011@s.whatsapp.net";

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

test("V1) اوامر قسم تغيير الاصوات مسجّلة في voices مع شروحات", () => {
  setup();
  assert.deepEqual(voiceChange.command, ["مؤثرات", "تحدث", "قل", "صوت", "فويس"]);
  assert.equal(voiceChange.category, "voices");
  for (const cmd of voiceChange.command) {
    assert.doesNotMatch(cmd, /[a-z]/i, `الأمر ${cmd} يجب أن يكون عربيًا`);
    assert.ok(getCommandDoc(cmd) !== "تنفيذ أمر.", `شرح مفقود للأمر ${cmd}`);
  }
  for (const usage of voiceChange.usage) {
    const first = usage.split(" ")[0];
    assert.ok(voiceChange.command.includes(first), `usage غير مطابق: ${usage}`);
  }
});

test("V2) .مؤثرات يعرض قائمة المؤثرات كاملة بحقوق AHMED MAGDI", async () => {
  setup();
  const m = makeM({ command: "مؤثرات" });
  await voiceChange(m, { command: "مؤثرات", args: [], text: "" });
  assert.equal(m.replies.length, 1);
  const menu = m.replies[0];
  assert.ok(menu.includes("🎙️"), "القائمة بدون أيقونة القسم");
  assert.ok(menu.includes("AHMED MAGDI"), "القائمة بدون حقوق المطور");
  assert.ok(menu.includes("تحدث"), "القائمة بدون أمر تحدث");
  assert.ok(menu.includes("صوت"), "القائمة بدون أمر صوت");
});

test("V3) .فويس بدون نوع يعرض قائمة الأصوات المتاحة", async () => {
  setup();
  const m = makeM({ command: "فويس", args: [], text: "" });
  await voiceChange(m, { command: "فويس", args: [], text: "" });
  assert.equal(m.replies.length, 1);
  const menu = m.replies[0];
  assert.ok(menu.includes("توجي"), "القائمة بدون صوت توجي");
  assert.ok(menu.includes("روبوت"), "القائمة بدون صوت روبوت");
  assert.ok(menu.includes("AHMED MAGDI"), "القائمة بدون حقوق المطور");
});

test("V4) .صوت بنوع غير معروف يعرض قائمة الأصوات ولا ينفّذ", async () => {
  setup();
  const m = makeM({ command: "صوت", args: ["نوع_وهمي"], text: "نوع_وهمي" });
  await voiceChange(m, { command: "صوت", args: ["نوع_وهمي"], text: "نوع_وهمي" });
  assert.equal(m.replies.length, 1);
  assert.ok(m.replies[0].includes("الاستخدام"));
});

test("V5) .تحدث بدون نص يعرض صندوق الاستخدام بدون طلب شبكة", async () => {
  setup();
  const m = makeM({ command: "تحدث", args: [], text: "" });
  await voiceChange(m, { command: "تحدث", args: [], text: "" });
  assert.equal(m.replies.length, 1);
  assert.ok(m.replies[0].includes("تحدث"), "صندوق الاستخدام بدون الأمر");
  assert.ok(m.replies[0].includes("AHMED MAGDI"), "بدون حقوق المطور");
});
