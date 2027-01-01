import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import handler, { applyLocalEdit, parseLocalEdit } from "../modules/tools/editImage.js";

async function samplePng() {
  const sharpMod = await import("sharp");
  const sharp = sharpMod.default || sharpMod;
  return sharp({
    create: { width: 32, height: 24, channels: 3, background: { r: 200, g: 40, b: 40 } },
  }).png().toBuffer();
}

test("وصف الأسلوب غير المدعوم لا يُعامل كتعديل محلي", () => {
  const spec = parseLocalEdit("samurai cyberpunk style|1:1");
  assert.equal(spec.action, null);
  assert.equal(spec.size, "1:1");
});

test("التعديل الرمادي يعمل على الصورة الأصلية ولا يطلب الشبكة", async () => {
  const input = await samplePng();
  const spec = parseLocalEdit("رمادي|1:1");
  assert.equal(spec.action.id, "gray");
  let called = 0;
  const original = global.fetch;
  global.fetch = async () => {
    called += 1;
    throw new Error("should not fetch");
  };
  try {
    const out = await applyLocalEdit(input, spec);
    assert.ok(out.length > 20);
    assert.equal(called, 0);
    const sharpMod = await import("sharp");
    const sharp = sharpMod.default || sharpMod;
    const meta = await sharp(out).metadata();
    assert.equal(meta.width, 512);
    assert.equal(meta.height, 512);
  } finally {
    global.fetch = original;
  }
});

test("أمر التعديل يرفض الأسلوب المولّد ولا يرسل صورة بديلة", async () => {
  const replies = [];
  const sent = [];
  const input = await samplePng();
  const m = {
    chat: "edit@g.us",
    quoted: { mimetype: "image/png", download: async () => input },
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
    await handler(m, { conn, text: "samurai cyberpunk style|1:1" });
  } finally {
    global.fetch = original;
  }
  assert.equal(called, 0);
  assert.equal(sent.length, 0);
  assert.match(replies.join("\n"), /تحويل الأسلوب/);
  assert.doesNotMatch(replies.join("\n"), /تم تعديل الصورة بنجاح/);
});

test("ملفات التعديل والتحليل لا ترفع الصورة ولا تولّد بديلاً", () => {
  const edit = readFileSync(new URL("../modules/tools/editImage.js", import.meta.url), "utf8");
  const vision = readFileSync(new URL("../modules/ai/assistant.js", import.meta.url), "utf8");
  assert.doesNotMatch(edit, /pollinations|image\.pollinations/i);
  assert.doesNotMatch(vision, /pollinations|uploadToCatbox|catbox/i);
});
