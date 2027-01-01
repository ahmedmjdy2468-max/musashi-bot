import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import reddit from "../modules/downloads/reddit.js";
import unified from "../modules/downloads/unified.js";
import { officialMediaPageUrl, officialRedditSubredditUrl } from "../lib/officialMedia.js";

function fake() {
  const replies = [];
  const sent = [];
  const m = {
    chat: "reddit@g.us",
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

test("روابط ريديت الرسمية تُقبل والمضيف الغريب يُرفض", () => {
  assert.equal(
    officialMediaPageUrl("reddit", "https://www.reddit.com/r/whatsapp/comments/abc/t/"),
    "https://www.reddit.com/r/whatsapp/comments/abc/t/",
  );
  assert.equal(officialMediaPageUrl("reddit", "https://redd.it/abc123"), "https://redd.it/abc123");
  assert.equal(officialMediaPageUrl("reddit", "https://evil.example/reddit.com"), null);
  assert.equal(officialRedditSubredditUrl("r/whatsapp"), "https://www.reddit.com/r/whatsapp/");
  assert.equal(officialRedditSubredditUrl("bad name"), null);
});

test("أمر ريديت يفتح الصفحة الرسمية بلا شبكة وبلا رابط خام", async () => {
  const cases = [
    ["whatsapp", /ريديت الرسمي/],
    ["https://www.reddit.com/r/whatsapp/comments/abc/t/", /ريديت الرسمي/],
  ];
  for (const [text, pattern] of cases) {
    const { m, conn, replies, sent } = fake();
    const called = await withoutFetch(() => reddit(m, { conn, command: "رديت", text }));
    const out = [...replies, ...sent.map((args) => JSON.stringify(args))].join("\n");
    assert.equal(called, 0, text);
    assert.match(out, pattern, text);
    assert.doesNotMatch(out, /https?:\/\//, text);
  }
});

test("ملف ريديت لا يستدعي جسر RSS ولا يحمّل صوراً", () => {
  const src = readFileSync(new URL("../modules/downloads/reddit.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /rss2json|sendMediaCollection|fetchViaBridge/i);
  assert.match(src, /sendOfficialMediaPage/);
});

test("تنزيل رابط ريديت يفتح الصفحة الرسمية", async () => {
  const { m, conn, replies, sent } = fake();
  const called = await withoutFetch(() =>
    unified(m, { conn, text: "https://redd.it/abc123" }),
  );
  const out = [...replies, ...sent.map((args) => JSON.stringify(args))].join("\n");
  assert.equal(called, 0);
  assert.match(out, /ريديت الرسمي/);
  assert.doesNotMatch(out, /https?:\/\//);
});
