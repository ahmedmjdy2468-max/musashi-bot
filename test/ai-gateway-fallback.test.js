/**
 * بوابة AI متوافقة مع OpenAI كـfallback اختياري عبر env فقط.
 * الشبكة مُحاكاة؛ لا مفاتيح حقيقية في الاختبار.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mock } from "node:test";
import { aiChat, aiGatewayConfig, resetPollinationsGate } from "../lib/ai.js";

const KEYS = [
  "AI_PROVIDER", "AI_GATEWAY_URL", "AI_GATEWAY_API_KEY", "AI_GATEWAY_MODEL",
  "GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY", "GOOGLE_API_KEY",
  "GROQ_API_KEY", "OPENROUTER_API_KEY", "OPENAI_API_KEY",
  "HTTPS_PROXY", "https_proxy", "ALL_PROXY", "all_proxy", "HTTP_PROXY", "http_proxy",
];
function setup(env = {}) {
  for (const k of KEYS) delete process.env[k];
  Object.assign(process.env, env);
  resetPollinationsGate();
}
const GATEWAY = {
  AI_GATEWAY_URL: "https://ai-gateway.edgeone.link/v1",
  AI_GATEWAY_API_KEY: "test-only-key",
  AI_GATEWAY_MODEL: "test-model",
};

test("GW1) الإعداد يلزم اكتمال الثلاثة ويرفض روابط غير آمنة ولا يعيد المفتاح", () => {
  assert.equal(aiGatewayConfig({}), null);
  assert.equal(aiGatewayConfig({ AI_GATEWAY_URL: GATEWAY.AI_GATEWAY_URL }), null);
  assert.equal(aiGatewayConfig({ ...GATEWAY, AI_GATEWAY_URL: "http://example.com/v1" }), null);
  assert.equal(aiGatewayConfig({ ...GATEWAY, AI_GATEWAY_URL: "https://user:pass@example.com/v1" }), null);
  assert.equal(aiGatewayConfig({ ...GATEWAY, AI_GATEWAY_URL: "https://example.com/v1?key=x" }), null);
  const cfg = aiGatewayConfig(GATEWAY);
  assert.equal(cfg.url, "https://ai-gateway.edgeone.link/v1/chat/completions");
  assert.equal(cfg.model, "test-model");
  assert.ok(!JSON.stringify(cfg).includes("test-only-key"));
  assert.equal(
    aiGatewayConfig({ ...GATEWAY, AI_GATEWAY_URL: "http://127.0.0.1:8080/v1/" }).url,
    "http://127.0.0.1:8080/v1/chat/completions"
  );
});

test("GW2) البوابة ترد عبر chat/completions بمفتاح Bearer من env", async () => {
  setup(GATEWAY);
  const calls = [];
  const fetchMock = mock.method(globalThis, "fetch", async (url, opts) => {
    calls.push({ url, opts });
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "رد البوابة" } }] }) };
  });
  try {
    assert.equal(await aiChat("مرحبا", { providers: ["gateway"] }), "رد البوابة");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://ai-gateway.edgeone.link/v1/chat/completions");
    assert.equal(calls[0].opts.headers.authorization, "Bearer test-only-key");
    assert.equal(JSON.parse(calls[0].opts.body).model, "test-model");
  } finally { fetchMock.mock.restore(); }
});

test("GW3) فشل البوابة 429 ينتقل للبديل الرسمي التالي ولا يكسر السلسلة", async () => {
  setup({ ...GATEWAY, GROQ_API_KEY: "test-only-key" });
  let n = 0;
  const seen = [];
  const fetchMock = mock.method(globalThis, "fetch", async (url) => {
    n += 1;
    seen.push(String(url));
    if (n === 1) return { ok: false, status: 429, headers: { get: () => "" }, json: async () => ({ error: { message: "quota" } }) };
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "رد البديل" } }] }) };
  });
  try {
    assert.equal(await aiChat("مرحبا", { providers: ["gateway", "groq"] }), "رد البديل");
    assert.equal(n, 2);
    assert.equal(seen.some((url) => /pollinations/i.test(url)), false);
  } finally { fetchMock.mock.restore(); }
});

test("GW4) بلا مفتاح رسمي لا يُطلب مزوّد نص غير رسمي", async () => {
  setup();
  let called = 0;
  const fetchMock = mock.method(globalThis, "fetch", async () => {
    called += 1;
    throw new Error("should not fetch");
  });
  try {
    await assert.rejects(() => aiChat("مرحبا"), /غير مهيأ بعد/);
    await assert.rejects(() => aiChat("مرحبا", { providers: ["pollinations"] }), /غير مهيأ بعد/);
    assert.equal(called, 0);
  } finally { fetchMock.mock.restore(); }
});
