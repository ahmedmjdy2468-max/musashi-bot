import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import handler, { officialTiktokPageUrl } from "../modules/downloads/tiktok.js";
import unified from "../modules/downloads/unified.js";
import { downloadTiktok, isTiktokUrl } from "../lib/downloaders.js";
import { downloadTikTokWithFallback } from "../lib/apiHelper.js";

test("رابط تيك توك الرسمي يُقبل، ودوين والمضيف الغريب يُرفضان", () => {
  assert.equal(
    officialTiktokPageUrl("https://www.tiktok.com/@user/video/123"),
    "https://www.tiktok.com/@user/video/123",
  );
  assert.equal(
    officialTiktokPageUrl("https://vt.tiktok.com/ZSabc/"),
    "https://vt.tiktok.com/ZSabc/",
  );
  assert.equal(officialTiktokPageUrl("https://www.douyin.com/video/1"), null);
  assert.equal(officialTiktokPageUrl("https://tikwm.com/api/?url=x"), null);
  assert.equal(officialTiktokPageUrl("https://evil.example/tiktok.com"), null);
});

test("أمر تيك لا يطلب الشبكة ولا يطبع رابطاً خاماً", async () => {
  const replies = [];
  const sent = [];
  const m = {
    chat: "tiktok@g.us",
    reply: async (t) => { replies.push(String(t)); },
    react: async () => {},
  };
  const conn = { sendMessage: async (...args) => { sent.push(args); } };
  let called = 0;
  const original = global.fetch;
  global.fetch = async () => {
    called += 1;
    throw new Error("should not fetch");
  };
  try {
    await handler(m, { conn, command: "تيك", text: "https://www.tiktok.com/@user/video/123" });
  } finally {
    global.fetch = original;
  }
  const out = [...replies, ...sent.map((args) => JSON.stringify(args))].join("\n");
  assert.equal(called, 0);
  assert.match(out, /تيك توك/);
  assert.match(out, /لا يزيل العلامة المائية/);
  assert.doesNotMatch(out, /https?:\/\//);
  assert.doesNotMatch(out, /tikwm|بدون علامة مائية/);
});

test("ملف أمر تيك لا يستدعي مزوّد تنزيل", () => {
  const src = readFileSync(new URL("../modules/downloads/tiktok.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /downloadTiktok|tikwm|nexray|btch/i);
  assert.match(src, /ctaUrlButton/);
});

test("مزوّد تنزيل تيك توك يرفض بلا شبكة", async () => {
  let called = 0;
  const original = global.fetch;
  global.fetch = async () => {
    called += 1;
    throw new Error("should not fetch");
  };
  try {
    assert.equal(isTiktokUrl("https://www.tiktok.com/@user/video/123"), true);
    assert.equal(isTiktokUrl("https://www.douyin.com/video/1"), false);
    await assert.rejects(() => downloadTiktok("https://www.tiktok.com/@user/video/123"), /غير متاح/);
    await assert.rejects(() => downloadTikTokWithFallback("https://www.tiktok.com/@user/video/123"), /غير متاح/);
    assert.equal(called, 0);
  } finally {
    global.fetch = original;
  }
});

test("التحميل الموحّد يفتح تيك توك الرسمي ويرفض دوين بلا شبكة", async () => {
  const replies = [];
  const sent = [];
  const m = {
    chat: "tiktok-unified@g.us",
    reply: async (t) => { replies.push(String(t)); },
    react: async () => {},
  };
  const conn = { sendMessage: async (...args) => { sent.push(args); } };
  let called = 0;
  const original = global.fetch;
  global.fetch = async () => {
    called += 1;
    throw new Error("should not fetch");
  };
  try {
    await unified(m, { conn, command: "تنزيل", text: "https://www.tiktok.com/@user/video/123" });
    await unified(m, { conn, command: "تنزيل", text: "https://www.douyin.com/video/1" });
  } finally {
    global.fetch = original;
  }
  const out = [...replies, ...sent.map((args) => JSON.stringify(args))].join("\n");
  assert.equal(called, 0);
  assert.match(out, /تيك توك الرسمي/);
  assert.match(out, /دوين/);
  assert.doesNotMatch(out, /https?:\/\//);
  const src = readFileSync(new URL("../modules/downloads/unified.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /downloadTiktok|tikwm|ssstik/i);
});
