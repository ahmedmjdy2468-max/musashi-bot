import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import lyrics from "../modules/tools/lyrics.js";
import { fetchLyricsWithFallback } from "../lib/apiHelper.js";

function fake() {
  const replies = [];
  const sent = [];
  const m = {
    chat: "lyrics@g.us",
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

test("أمر كلمات بلا اسم يعرض الإرشاد بلا رابط خام", async () => {
  const { m, replies } = fake();
  await lyrics(m, { command: "كلمات", text: "" });
  assert.equal(replies.length, 1);
  assert.match(replies[0], /كلمات/);
  assert.doesNotMatch(replies[0], /https?:\/\//);
});

test("أمر كلمات يفتح بحث يوتيوب الرسمي بلا شبكة وبلا نص أغنية", async () => {
  const { m, conn, replies, sent } = fake();
  const called = await withoutFetch(() => lyrics(m, { conn, command: "كلمات", text: "Shiloh again" }));
  const out = [...replies, ...sent.map((args) => JSON.stringify(args))].join("\n");
  assert.equal(called, 0);
  assert.match(out, /يوتيوب الرسمي/);
  assert.doesNotMatch(out, /https?:\/\//);
  assert.doesNotMatch(out, /plainLyrics|كلمات الأغنية:/);
});

test("جلب الكلمات غير الرسمي يرفض بلا شبكة", async () => {
  const called = await withoutFetch(async () => {
    await assert.rejects(() => fetchLyricsWithFallback("test"), /غير رسمية/);
  });
  assert.equal(called, 0);
});

test("ملف الكلمات لا يستدعي LRCLIB ولا Auralix", () => {
  const src = readFileSync(new URL("../modules/tools/lyrics.js", import.meta.url), "utf8");
  const helper = readFileSync(new URL("../lib/apiHelper.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /fetchLyricsWithFallback|lrclib|auralix/i);
  assert.doesNotMatch(helper, /lrclib\.net|auralix-api/i);
  assert.match(src, /sendOfficialYoutubeSearch/);
});
