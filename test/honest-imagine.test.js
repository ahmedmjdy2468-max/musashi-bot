import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import handler from "../modules/ai/imagine.js";
import { aiVision, buildImageUrl, generateImage } from "../lib/ai.js";
import { browseArabicManga, searchArabicManga } from "../core/mangaArabicSources.js";

const KEYS = [
  "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY", "GOOGLE_API_KEY",
  "OCR_SPACE_API_KEY",
];

function clearKeys() {
  for (const key of KEYS) delete process.env[key];
}

async function samplePng() {
  const sharpMod = await import("sharp");
  const sharp = sharpMod.default || sharpMod;
  return sharp({
    create: { width: 20, height: 10, channels: 3, background: { r: 8, g: 16, b: 24 } },
  }).png().toBuffer();
}

test("توليد الصورة بلا مفتاح رسمي يرفض ولا يطلب الشبكة", async () => {
  clearKeys();
  let called = 0;
  const original = global.fetch;
  global.fetch = async () => {
    called += 1;
    throw new Error("should not fetch");
  };
  try {
    assert.throws(() => buildImageUrl("قطة ساموراي"), /تهيئة رسمية/);
    await assert.rejects(() => generateImage("قطة ساموراي"), /تهيئة رسمية/);
    assert.equal(called, 0);
  } finally {
    global.fetch = original;
  }
});

test("أمر تخيل بلا مفتاح لا يرسل صورة بديلة ولا رابطاً خاماً", async () => {
  clearKeys();
  const replies = [];
  const sent = [];
  const m = {
    chat: "imagine@g.us",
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
    await handler(m, { conn, command: "تخيل", text: "قطة ساموراي تحت المطر" });
  } finally {
    global.fetch = original;
  }
  const out = [...replies, ...sent.map((args) => JSON.stringify(args))].join("\n");
  assert.equal(called, 0);
  assert.equal(sent.length, 0);
  assert.match(out, /تهيئة رسمية/);
  assert.doesNotMatch(out, /https?:\/\//);
  assert.doesNotMatch(out, /pollinations/i);
});

test("الرؤية بلا مفتاح رسمي تعطي وصفاً محلياً بلا رفع غير رسمي", async () => {
  clearKeys();
  const png = await samplePng();
  const seen = [];
  const original = global.fetch;
  global.fetch = async (url) => {
    seen.push(String(url));
    throw new Error("should not fetch unofficial vision");
  };
  try {
    const answer = await aiVision("صف الصورة", `data:image/png;base64,${png.toString("base64")}`);
    assert.match(answer, /وصف محلي فقط/);
    assert.match(answer, /20×10/);
    assert.equal(seen.some((url) => /pollinations/i.test(url)), false);
  } finally {
    global.fetch = original;
  }
});

test("ملفات التوليد والرؤية لا تذكر خدمة الصور غير الرسمية", () => {
  const ai = readFileSync(new URL("../lib/ai.js", import.meta.url), "utf8");
  const imagine = readFileSync(new URL("../modules/ai/imagine.js", import.meta.url), "utf8");
  const vision = readFileSync(new URL("../modules/ai/vision.js", import.meta.url), "utf8");
  assert.doesNotMatch(ai, /image\.pollinations/i);
  assert.match(ai, /api\.openai\.com\/v1\/images\/generations/);
  assert.match(ai, /generativelanguage\.googleapis\.com/);
  assert.doesNotMatch(imagine, /pollinations/i);
  assert.doesNotMatch(vision, /pollinations/i);
});

test("كاشط المانجا العربية لا يطلب الشبكة ولا يعيد نتائج مخترعة", async () => {
  let called = 0;
  const original = global.fetch;
  global.fetch = async () => {
    called += 1;
    throw new Error("should not fetch");
  };
  try {
    assert.deepEqual(await browseArabicManga(), { results: [], sources: [] });
    assert.deepEqual(await searchArabicManga("ون بيس"), { results: [], sources: [] });
    assert.equal(called, 0);
  } finally {
    global.fetch = original;
  }
  const src = readFileSync(new URL("../core/mangaArabicSources.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /mangalik|fetchHtml|arabicmangaa/i);
});
