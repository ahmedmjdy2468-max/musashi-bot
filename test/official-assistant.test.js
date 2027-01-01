import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { aiChat, resetPollinationsGate } from "../lib/ai.js";
import { AiChat } from "../core/utils.js";

const KEYS = [
  "AI_PROVIDER", "AI_GATEWAY_URL", "AI_GATEWAY_API_KEY", "AI_GATEWAY_MODEL",
  "GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY", "GOOGLE_API_KEY",
  "GROQ_API_KEY", "OPENROUTER_API_KEY", "OPENAI_API_KEY",
];

function clearKeys() {
  for (const key of KEYS) delete process.env[key];
  resetPollinationsGate();
}

test("المساعد بلا مفتاح رسمي يرفض ولا يطلب خدمة نص غير رسمية", async () => {
  clearKeys();
  const seen = [];
  const original = global.fetch;
  global.fetch = async (url) => {
    seen.push(String(url));
    throw new Error("should not fetch");
  };
  try {
    await assert.rejects(() => aiChat("ما عاصمة اليابان؟"), /غير مهيأ بعد/);
    await assert.rejects(() => AiChat({ text: "ما عاصمة اليابان؟" }), /غير مهيأ بعد/);
    assert.equal(seen.length, 0);
  } finally {
    global.fetch = original;
  }
});

test("ملفات المساعد لا تستدعي خدمة النص غير الرسمية", () => {
  const ai = readFileSync(new URL("../lib/ai.js", import.meta.url), "utf8");
  const utils = readFileSync(new URL("../core/utils.js", import.meta.url), "utf8");
  assert.doesNotMatch(ai, /text\.pollinations|viaPollinations/);
  assert.doesNotMatch(utils, /text\.pollinations/);
  assert.match(utils, /gemini-2\.5-flash/);
  assert.match(utils, /gemini-\(1\\\.|2\\\.0\|3\\\.\)/);
});
