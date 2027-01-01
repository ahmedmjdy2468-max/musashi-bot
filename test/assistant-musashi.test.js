import test from "node:test";
import assert from "node:assert/strict";
import { assistantModels, assistantFailure, assistantKey, proxyFor, cleanEnvValue } from "../lib/ai.js";

const FORBIDDEN = /gemini|groq|openrouter|pollinations|gpt-4o|llama-|غير متوقع/i;

test("المساعد موساشي: current supported model first, deprecated env model replaced", () => {
  const prev = process.env.GEMINI_MODEL;
  try {
    delete process.env.GEMINI_MODEL;
    assert.deepEqual(assistantModels(), ["gemini-2.5-flash", "gemini-2.5-flash-lite"]);
    process.env.GEMINI_MODEL = "models/gemini-2.0-flash";
    assert.deepEqual(assistantModels(), ["gemini-2.5-flash", "gemini-2.5-flash-lite"]);
    process.env.GEMINI_MODEL = "gemini-2.5-flash-lite";
    assert.deepEqual(assistantModels(), ["gemini-2.5-flash-lite", "gemini-2.5-flash"]);
  } finally {
    if (prev === undefined) delete process.env.GEMINI_MODEL; else process.env.GEMINI_MODEL = prev;
  }
});

test("المساعد موساشي: common key variable names accepted, quotes/spaces cleaned", () => {
  const names = ["GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY", "GOOGLE_API_KEY"];
  const prev = Object.fromEntries(names.map((n) => [n, process.env[n]]));
  try {
    for (const n of names) delete process.env[n];
    assert.equal(assistantKey(), "");
    process.env.GOOGLE_API_KEY = '  "k-1" ';
    assert.equal(assistantKey(), "k-1");
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = "k-2";
    assert.equal(assistantKey(), "k-2");
    process.env.GEMINI_API_KEY = " k-3 ";
    assert.equal(assistantKey(), "k-3");
  } finally {
    for (const n of names) {
      if (prev[n] === undefined) delete process.env[n]; else process.env[n] = prev[n];
    }
  }
  assert.equal(cleanEnvValue(" 'x' "), "x");
});

test("المساعد موساشي: every failure class is a real Arabic reason with no internal names", () => {
  const cases = [
    [[Object.assign(new Error("HTTP 401"), { status: 401 })], /مفتاح المساعد موساشي مرفوض/],
    [[Object.assign(new Error("HTTP 403"), { status: 403, detail: "PERMISSION_DENIED" })], /رُفض الوصول بمفتاح/],
    [[Object.assign(new Error("HTTP 429"), { status: 429, detail: "RESOURCE_EXHAUSTED quota" })], /استُنفدت حصة المساعد موساشي/],
    [[Object.assign(new Error("HTTP 404"), { status: 404, detail: "NOT_FOUND" })], /إعداد المساعد موساشي الحالي غير متاح/],
    [[Object.assign(new Error("dns"), { causeCode: "ENOTFOUND" })], /DNS/],
    [[Object.assign(new Error("slow"), { timedOut: true })], /مهلة انتظار المساعد موساشي/],
    [[Object.assign(new Error("proxy"), { proxyUsed: true })], /مسار الاتصال الحالي/],
    [[new Error("لا يوجد مفتاح")], /غير مهيأ بعد/],
  ];
  for (const [errors, pattern] of cases) {
    const msg = assistantFailure(errors);
    assert.match(msg, pattern);
    assert.doesNotMatch(msg, FORBIDDEN);
    assert.doesNotMatch(msg, /\.env|HTTPS_PROXY|ملف البيئة/);
  }
});

test("المساعد موساشي: proxy env honoured with NO_PROXY", () => {
  const env = { HTTPS_PROXY: "http://127.0.0.1:8080", NO_PROXY: "localhost,.example.com" };
  assert.equal(proxyFor("https://generativelanguage.googleapis.com/x", env), "http://127.0.0.1:8080");
  assert.equal(proxyFor("http://localhost:3000/x", env), "");
  assert.equal(proxyFor("https://api.example.com/x", env), "");
  assert.equal(proxyFor("https://generativelanguage.googleapis.com/x", {}), "");
});
