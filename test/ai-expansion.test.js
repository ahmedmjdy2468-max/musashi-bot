/**
 * 🔱 MUSASHI BOT · test/ai-expansion.test.js
 * اختبارات قسم الذكاء الاصطناعي الموسّع (بنمط Toki بحقوق AHMED MAGDI):
 * - الشخصيات: جيمي (ذكي) · كلود (محلل) · نوتراك (سريع) بذاكرة مستقلة
 * - بولينيشن: توليد صور Pollinations مجاني
 * - alias aiimg لأمر التخيل
 * كل الاستدعاءات الشبكية مُحاكاة (بدون إنترنت).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mock } from "node:test";

import personas, { PERSONAS } from "../modules/ai/personas.js";
import pollination from "../modules/ai/pollination.js";
import imagine from "../modules/ai/imagine.js";
import { getCommandDoc } from "../core/commandDocs.js";

const CHAT = "120363000000000003@g.us";
const PLAYER = "966500000004@s.whatsapp.net";

function setup() {
  global.db = { users: {}, groups: {}, settings: {}, touch: () => {}, flushSync: () => {} };
  for (const k of ["GROQ_API_KEY", "GEMINI_API_KEY", "OPENAI_API_KEY", "OPENROUTER_API_KEY"]) {
    delete process.env[k];
  }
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

test("AI1) جيمي وكلود ونوتراك وبولينيشن مسجّلة بقسم ai وشروحات عربية", () => {
  for (const [name, mod] of [["personas", personas], ["pollination", pollination]]) {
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
  assert.ok(personas.aliases === undefined, "personas لا يحتاج aliases");
  assert.ok(Array.isArray(imagine.aliases) && imagine.aliases.includes("aiimg"), "تخيل بدون alias aiimg");
});

test("AI2) بدون نص تشرح الشخصية طريقة الاستخدام", async () => {
  setup();
  const conn = makeConn();
  const m = makeM({ command: "جيمي", text: "" });
  await personas(m, { conn, command: "جيمي" });
  assert.ok(String(m.replies[0]).includes("جيمي"));
  assert.ok(String(m.replies[0]).includes("سؤالك"));
});

test("AI3) جيمي يجيب عبر الطبقة الموحدة (شبكة مُحاكاة) ويعدّل رسالة التحميل", async () => {
  setup();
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
    assert.match(String(final.text), /جيمي/);
    assert.match(String(final.text), /رد تجريبي/);
    assert.ok(final.edit, "الرد لم يُعدّل على رسالة التحميل");
    assert.ok(m.reacts.includes("✅"), "لا يوجد تفاعل نجاح");
  } finally {
    fetchMock.mock.restore();
  }
});

test("AI4) بولينيشن يولّد صورة مُحاكاة ويرسلها بكابشن وحقوق AHMED MAGDI", async () => {
  setup();
  const bigImage = new Uint8Array(8000).fill(1);
  const fetchMock = mock.method(globalThis, "fetch", async () => ({
    ok: true,
    status: 200,
    headers: { get: (k) => (String(k).toLowerCase() === "content-type" ? "image/png" : null) },
    arrayBuffer: async () => bigImage.buffer,
  }));
  try {
    const conn = makeConn();
    const m = makeM({ command: "بولينيشن", text: "ساموراي يقاتل تنينًا" });
    await pollination(m, { conn, text: "ساموراي يقاتل تنينًا" });
    assert.equal(conn.sent.length, 2, "رسالة تحميل + الصورة");
    const media = conn.sent[1].payload;
    assert.ok(Buffer.isBuffer(media.image), "لم تُرسل الصورة كـ Buffer");
    assert.match(String(media.caption), /بولينيشن/);
    assert.match(String(media.caption), /ساموراي/);
    assert.match(String(media.caption), /AHMED MAGDI/);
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
