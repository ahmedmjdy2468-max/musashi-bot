import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import webTools from "../modules/tools/web_tools.js";

function fake() {
  const replies = [];
  const sent = [];
  const m = {
    chat: "web@g.us",
    reply: async (t) => { replies.push(String(t)); },
    react: async () => {},
  };
  const conn = { sendMessage: async (...args) => { sent.push(args); } };
  return { m, conn, replies, sent };
}

async function withoutFetch(fn) {
  let called = 0;
  const original = global.fetch;
  global.fetch = async () => {
    called += 1;
    throw new Error("should not fetch");
  };
  try {
    await fn();
    return called;
  } finally {
    global.fetch = original;
  }
}

test("سكرب لا يكشط الصفحة ولا يطلب الشبكة", async () => {
  const { m, conn, replies, sent } = fake();
  const called = await withoutFetch(() =>
    webTools(m, { conn, command: "سكرب", text: "https://example.com/page" }),
  );
  const out = [...replies, ...sent.map((args) => JSON.stringify(args))].join("\n");
  assert.equal(called, 0);
  assert.match(out, /لا يُكشط|ويكي/);
  assert.doesNotMatch(out, /https?:\/\//);
});

test("سكرين يفتح الصفحة بلا خدمة لقطة وبلا رابط خام", async () => {
  const { m, conn, replies, sent } = fake();
  const called = await withoutFetch(() =>
    webTools(m, { conn, command: "سكرين", text: "https://github.com" }),
  );
  const out = [...replies, ...sent.map((args) => JSON.stringify(args))].join("\n");
  assert.equal(called, 0);
  assert.match(out, /فتح الصفحة|الزر الأخضر/);
  assert.doesNotMatch(out, /https?:\/\//);
  assert.doesNotMatch(out, /thum\.io/);
});

test("بروفايل إنستغرام يفتح الحساب الرسمي بلا كشط", async () => {
  const { m, conn, replies, sent } = fake();
  const called = await withoutFetch(() =>
    webTools(m, { conn, command: "بروفايل_انستا", text: "instagram" }),
  );
  const out = [...replies, ...sent.map((args) => JSON.stringify(args))].join("\n");
  assert.equal(called, 0);
  assert.match(out, /إنستغرام/);
  assert.doesNotMatch(out, /https?:\/\//);
});

test("ملف أدوات الويب لا يكشط ولا يستخدم خدمة اللقطة", () => {
  const src = readFileSync(new URL("../modules/tools/web_tools.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /thum\.io|cheerio|fetchInstagramProfile|fetchTextWithRetry/);
  assert.match(src, /ctaUrlButton/);
});
