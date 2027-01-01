import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import viewOnce from "../modules/tools/viewonce_and_fetch.js";
import mylink from "../modules/group/mylink.js";
import info from "../modules/system/info.js";
import { shortenUrlWithFallback } from "../modules/tools/viewonce_and_fetch.js";

function fake(sender = "966501234567@s.whatsapp.net") {
  const replies = [];
  const sent = [];
  const m = {
    chat: "hide@g.us",
    sender,
    reply: async (t) => { replies.push(String(t)); },
    react: async () => {},
  };
  const conn = {
    user: { id: "966509998887:1@s.whatsapp.net" },
    sendMessage: async (...args) => { sent.push(args); },
    groupFetchAllParticipating: async () => ({}),
  };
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

test("تقصير يفتح الرابط بلا خدمة غير رسمية وبلا رابط خام", async () => {
  const { m, conn, replies, sent } = fake();
  const called = await withoutFetch(() =>
    viewOnce(m, { conn, command: "تقصير", text: "https://example.com/page" }),
  );
  const out = [...replies, ...sent.map((args) => JSON.stringify(args))].join("\n");
  assert.equal(called, 0);
  assert.match(out, /فتح الرابط|الزر الأخضر/);
  assert.doesNotMatch(out, /https?:\/\//);
  assert.doesNotMatch(out, /is\.gd|tinyurl|v\.gd/);
});

test("مسار التقصير غير الرسمي يرفض بلا شبكة", async () => {
  const called = await withoutFetch(async () => {
    await assert.rejects(() => shortenUrlWithFallback("https://example.com"), /غير رسمية/);
  });
  assert.equal(called, 0);
});

test("رابطي يفتح المحادثة بلا رقم أو رابط مكشوف", async () => {
  const { m, conn, replies, sent } = fake();
  await mylink(m, { conn, command: "رابطي" });
  const out = [...replies, ...sent.map((args) => String(args[1]?.text || ""))].join("\n");
  assert.match(out, /رابط محادثتك|الزر الأخضر/);
  assert.doesNotMatch(out, /966501234567/);
  assert.doesNotMatch(out, /https?:\/\//);
  assert.doesNotMatch(out, /wa\.me/);
});

test("معلومات البوت لا تطبع أرقاماً أو روابط", async () => {
  const { m, conn, replies, sent } = fake();
  await info(m, { conn, bot: {} });
  const out = [...replies, ...sent.map((args) => String(args[1]?.text || args[1]?.caption || ""))].join("\n");
  assert.match(out, /معلومات البوت|MUSASHI/);
  assert.match(out, /الزر الأخضر|زر CTA/);
  assert.doesNotMatch(out, /wa\.me/);
  assert.doesNotMatch(out, /https?:\/\//);
  assert.doesNotMatch(out, /\+\d{8,}/);
});

test("ملفات الجلب والتقصير لا تستدعي خدمات التقصير", () => {
  const src = readFileSync(new URL("../modules/tools/viewonce_and_fetch.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /is\.gd|tinyurl\.com|v\.gd/);
  assert.match(src, /ctaUrlButton/);
});
