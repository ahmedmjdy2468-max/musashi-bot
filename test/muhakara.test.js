/**
 * أمر المهكرة يرفض النسخ غير المرخّصة ولا يجلب صفحات تحميل.
 */
import test from "node:test";
import assert from "node:assert/strict";
import handler from "../modules/search/muhakara.js";

test("مهكرة لا تجلب الشبكة ولا ترسل رابط تحميل", async () => {
  const replies = [];
  const sent = [];
  const m = {
    chat: "mod-test@g.us",
    reply: async (t) => { replies.push(String(t)); },
    react: async () => {},
  };
  const conn = {
    async sendMessage(...args) { sent.push(args); },
  };
  let called = 0;
  global.fetch = async () => {
    called += 1;
    throw new Error("should not fetch");
  };

  await handler(m, { conn, command: "مهكرة", text: "Minecraft" });
  const out = [...replies, ...sent.map((args) => JSON.stringify(args))].join("\n");
  assert.equal(called, 0);
  assert.match(out, /التطبيقات الرسمية فقط/);
  assert.match(out, /لا يعرض نسخاً معدّلة/);
  assert.doesNotMatch(out, /https?:\/\//);
  assert.doesNotMatch(out, /traid|\.apk/i);
  delete global.fetch;
});

test("مهكرة بلا اسم تشرح الرفض بلا شبكة", async () => {
  const replies = [];
  const m = { reply: async (t) => { replies.push(String(t)); }, react: async () => {} };
  await handler(m, { command: "مهكرة", text: "" });
  assert.match(replies.join("\n"), /التطبيقات الرسمية فقط/);
  assert.doesNotMatch(replies.join("\n"), /https?:\/\//);
});
