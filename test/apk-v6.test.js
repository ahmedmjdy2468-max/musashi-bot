import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import handler, { officialStoreSearchUrl } from "../modules/downloads/apk.js";

beforeEach(() => {
  global.db = { touch: () => {}, flushSync: () => {} };
});

test("رابط المتجر الرسمي يرمّز اسم البحث ولا يشير لموقع كشط", () => {
  const url = officialStoreSearchUrl("واتساب بلس");
  assert.match(url, /^https:\/\/play\.google\.com\/store\/search\?/);
  assert.ok(url.includes(encodeURIComponent("واتساب بلس")));
  assert.doesNotMatch(url, /apkcombo|traid/i);
});

test("أمر التطبيق لا يطلب الشبكة ولا يطبع رابطاً خاماً", async () => {
  const replies = [];
  const sent = [];
  const m = {
    chat: "apk-test@g.us",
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

  await handler(m, { conn, command: "تطبيق", text: "whatsapp" });
  const out = [...replies, ...sent.map((args) => JSON.stringify(args))].join("\n");
  assert.equal(called, 0, "لا طلب شبكة");
  assert.match(out, /المتجر الرسمي/);
  assert.match(out, /لا ينزّل أو ينفّذ ملفات APK|لا ينزّل ولا ينفّذ/);
  assert.doesNotMatch(out, /https?:\/\//);
  assert.doesNotMatch(out, /apkcombo/i);
  delete global.fetch;
});

test("بدون نص → رسالة الاستخدام فقط", async () => {
  const replies = [];
  const m = { reply: async (t) => { replies.push(String(t)); }, react: async () => {} };
  await handler(m, { command: "تطبيق", text: "" });
  assert.ok(replies.join("\n").includes(".تطبيق"), "رسالة الاستخدام تشرح الأمر");
});
