/**
 * 🔱 MUSASHI BOT · test/ai-expansion.test.js
 * اختبارات قسم الذكاء الاصطناعي الموسّع (بنمط Toki بحقوق AHMED MAGDI):
 * - الشخصيات: جيمي (ذكي) · كلود (محلل) · نوتراك (سريع) بذاكرة مستقلة
 * - بولينيشن: محادثة نصية مع المساعد موساشي
 * - alias aiimg لأمر اشرح_صورة
 * كل الاستدعاءات الشبكية مُحاكاة (بدون إنترنت).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mock } from "node:test";

import personas, { PERSONAS } from "../modules/ai/personas.js";
import pollination from "../modules/ai/pollination.js";
import vision from "../modules/ai/vision.js";
import { getCommandDoc } from "../core/commandDocs.js";
import { resetPollinationsGate, getHistory, clearHistory } from "../lib/ai.js";

const CHAT = "120363000000000003@g.us";
const PLAYER = "966500000004@s.whatsapp.net";

function setup() {
  global.db = { users: {}, groups: {}, settings: {}, touch: () => {}, flushSync: () => {} };
  for (const k of ["GROQ_API_KEY", "GEMINI_API_KEY", "OPENAI_API_KEY", "OPENROUTER_API_KEY", "OCR_SPACE_API_KEY"]) {
    delete process.env[k];
  }
  resetPollinationsGate();
}

function makeM(overrides = {}) {
  const replies = [];
  const reacts = [];
  return {
    replies,
    reacts,
    chat: CHAT,
    sender: overrides.sender || PLAYER,
    pushName: "أحمد",
    args: overrides.args || [],
    text: overrides.text || "",
    command: overrides.command || "",
    mentionedJid: [],
    reply: async (t) => {
      replies.push(t);
      return { key: { id: "reply" } };
    },
    react: async (e) => {
      reacts.push(e);
    },
  };
}

function makeConn() {
  const sent = [];
  return {
    sent,
    sendMessage: async (chat, payload, opts) => {
      sent.push({ chat, payload, opts });
      return { key: { id: `msg-${sent.length}` } };
    },
  };
}

test("AI1) جيمي وكلود ونوتراك وبولينيشن واشرح_صورة مسجّلة بقسم ai وشروحات عربية", () => {
  for (const [name, mod] of [["personas", personas], ["pollination", pollination], ["vision", vision]]) {
    assert.equal(mod.category, "ai", `${name} فئته ليست ai`);
    assert.ok(Array.isArray(mod.command) && mod.command.length > 0);
    for (const cmd of mod.command) {
      assert.doesNotMatch(cmd, /[a-z]/i, `${name} أمر لاتيني: ${cmd}`);
      assert.ok(mod.usage.includes(cmd), `${cmd} ليس ضمن usage`);
      assert.notEqual(getCommandDoc(cmd), "تنفيذ أمر.", `${cmd} بدون شرح`);
    }
  }
  assert.deepEqual(personas.command, ["جيمي", "كلود", "نوتراك"]);
  assert.deepEqual(pollination.command, ["بولينيشن"]);
  assert.deepEqual(vision.command, ["اشرح_صورة"]);
  assert.ok(Array.isArray(vision.aliases) && vision.aliases.includes("aiimg"), "اشرح_صورة بدون alias aiimg");
  assert.ok(personas.aliases === undefined, "personas لا يحتاج aliases");
  assert.ok(getCommandDoc("اشرح_صورة") !== "تنفيذ أمر.", "اشرح_صورة بدون شرح");
});

test("AI2) بدون نص تشرح الشخصية طريقة الاستخدام", async () => {
  setup();
  const conn = makeConn();
  const m = makeM({ command: "جيمي", text: "" });
  await personas(m, { conn, command: "جيمي" });
  const box = String(m.replies[0]);
  assert.ok(box.includes("جيمي"));
  assert.ok(box.includes("سؤالك"));
  assert.ok(box.includes("مسح"), "شاشة الاستخدام بلا أمر المسح");
  assert.ok(box.includes("AHMED MAGDI"), "شاشة الاستخدام بلا حقوق AHMED MAGDI");
});

test("AI3) جيمي يجيب عبر الطبقة الموحدة (شبكة مُحاكاة) ويعدّل رسالة التحميل", async () => {
  setup();
  process.env.GROQ_API_KEY = "test-only-key";
  const fetchMock = mock.method(globalThis, "fetch", async () => ({
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content: "أنا جيمي — رد تجريبي من الاختبار" } }] }),
  }));
  try {
    const conn = makeConn();
    const m = makeM({ command: "جيمي", text: "من اخترع الهاتف؟" });
    await personas(m, { conn, command: "جيمي", text: "من اخترع الهاتف؟" });
    assert.equal(conn.sent.length, 2, "رسالة تحميل + الرد المعدّل");
    const final = conn.sent[1].payload;
    assert.match(String(final.text), /انـت/);
    assert.match(String(final.text), /الـرد/);
    assert.match(String(final.text), /رد تجريبي/);
    assert.match(String(final.text), /AHMED MAGDI/);
    assert.ok(final.edit, "الرد لم يُعدّل على رسالة التحميل");
    assert.ok(m.reacts.includes("✅"), "لا يوجد تفاعل نجاح");
  } finally {
    fetchMock.mock.restore();
  }
});

test("AI4) بولينيشن شات نصي رسمي يرد بصندوق النمط الجديد", async () => {
  setup();
  process.env.GROQ_API_KEY = "test-only-key";
  const fetchMock = mock.method(globalThis, "fetch", async () => ({
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content: "رد بولينيشن التجريبي" } }] }),
  }));
  try {
    const conn = makeConn();
    const m = makeM({ command: "بولينيشن", text: "بولينيشن ازيك؟" });
    await pollination(m, { conn, text: "بولينيشن ازيك؟" });
    assert.equal(conn.sent.length, 2, "رسالة تحميل + الرد المعدّل");
    const final = conn.sent[1].payload;
    assert.match(String(final.text), /انـت/);
    assert.match(String(final.text), /الـرد/);
    assert.match(String(final.text), /رد بولينيشن التجريبي/);
    assert.match(String(final.text), /AHMED MAGDI/);
    assert.ok(final.edit, "الرد لم يُعدّل على رسالة التحميل");
    assert.ok(m.reacts.includes("✅"));
  } finally {
    fetchMock.mock.restore();
  }
});

test("AI5) الشخصيات الثلاث لها ذاكرات مستقلة وأسلوب نظام مختلف", () => {
  setup();
  assert.deepEqual(Object.keys(PERSONAS), ["جيمي", "كلود", "نوتراك"]);
  const personas_ = new Set(Object.values(PERSONAS).map((p) => p.persona));
  const systems = new Set(Object.values(PERSONAS).map((p) => p.system));
  assert.equal(personas_.size, 3, "كل شخصية يجب أن تمتلك ذاكرة persona مستقلة");
  assert.equal(systems.size, 3, "كل شخصية يجب أن تمتلك system prompt مختلفًا");
  for (const p of Object.values(PERSONAS)) {
    assert.ok(p.system.includes("MUSASHI BOT"), "system prompt بلا هوية البوت");
    assert.ok(p.system.includes("AHMED MAGDI"), "system prompt بلا حقوق المطور");
    assert.ok(p.name && p.icon, "شخصية بلا اسم أو أيقونة");
  }
});

test("AI6) aiimg (اشرح_صورة) بلا مفتاح رسمي لا يرفع الصورة ويعطي وصفاً محلياً", async () => {
  setup();
  const sharpMod = await import("sharp");
  const sharp = sharpMod.default || sharpMod;
  const png = await sharp({
    create: { width: 16, height: 12, channels: 3, background: { r: 10, g: 20, b: 30 } },
  }).png().toBuffer();
  const seen = [];
  const fetchMock = mock.method(globalThis, "fetch", async (url) => {
    seen.push(String(url));
    throw new Error("should not fetch unofficial vision");
  });
  try {
    const conn = makeConn();
    const m = makeM({ command: "اشرح_صورة", text: "اشرحلي دي" });
    m.quoted = { download: async () => png };
    await vision(m, { conn, text: "اشرحلي دي" });
    assert.equal(conn.sent.length, 2, "رسالة تحميل + الرد المعدّل");
    const final = conn.sent[1].payload;
    assert.match(String(final.text), /انـت/);
    assert.match(String(final.text), /الـرد/);
    assert.match(String(final.text), /وصف محلي فقط/);
    assert.match(String(final.text), /AHMED MAGDI/);
    assert.equal(seen.some((url) => /pollinations/i.test(url)), false);
    assert.ok(m.reacts.includes("✅"));
  } finally {
    fetchMock.mock.restore();
  }
});

test("AI7) أمر مسح يفرّغ ذاكرة المحادثة للشخصية", async () => {
  setup();
  const sender = "966511111111@s.whatsapp.net";
  const conn = makeConn();
  process.env.GROQ_API_KEY = "test-only-key";
  const m = makeM({ command: "جيمي", text: "مرحبا", sender });
  const fetchMock = mock.method(globalThis, "fetch", async () => ({
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content: "رد" } }] }),
  }));
  try {
    await personas(m, { conn, command: "جيمي", text: "مرحبا" });
    assert.ok(getHistory("ai-jimmy", sender).length >= 2, "الذاكرة لم تُخزّن بعد الدردشة");
    const m2 = makeM({ command: "جيمي", text: "مسح", sender });
    await personas(m2, { conn, command: "جيمي", text: "مسح" });
    assert.ok(String(m2.replies[0]).includes("تـم مـسـح"), "لا تأكيد المسح");
    assert.equal(getHistory("ai-jimmy", sender).length, 0, "الذاكرة لم تُفرَّغ");
  } finally {
    fetchMock.mock.restore();
    clearHistory("ai-jimmy", sender);
    clearHistory("ai-claude", sender);
    clearHistory("ai-notrack", sender);
  }
});
