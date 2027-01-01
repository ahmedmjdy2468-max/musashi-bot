import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createStore } from "../server/store.js";
import { aiStatus, aiChat, saveAiSettings, AiError, ASSISTANT_NAME, proxyFor } from "../server/ai.js";

const tmpStore = () => createStore(path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mu-ai-")), "db.json"));
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FORBIDDEN_UI = /gemini|groq|openrouter|pollinations|gpt-4o|llama-|المزود\s*:|النموذج\s*:|غير متوقع/i;
const okJson = (text = "جاهز") => new Response(
  JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }),
  { status: 200, headers: { "Content-Type": "application/json" } });
const errJson = (status, error = {}, headers = {}) => new Response(
  JSON.stringify({ error: { status: error.status || "", message: error.message || "", details: error.details } }),
  { status, headers: { "Content-Type": "application/json", ...headers } });
const ask = (store, opts) => aiChat(store, [{ role: "user", content: "مرحبا" }], opts);

test("assistant: status is المساعد موساشي only — no provider/model/env names, no key leak", () => {
  for (const env of [
    { GEMINI_API_KEY: "secret-value" },
    { GOOGLE_GENERATIVE_AI_API_KEY: "secret-value" },
    { GOOGLE_API_KEY: "secret-value" },
  ]) {
    const st = aiStatus(tmpStore(), env);
    assert.equal(st.name, ASSISTANT_NAME);
    assert.equal(st.configured, true);
    assert.deepEqual(Object.keys(st.settings).sort(), ["systemPrompt", "temperature"]);
    assert.ok(!JSON.stringify(st).includes("secret-value"));
    assert.doesNotMatch(JSON.stringify(st), FORBIDDEN_UI);
  }
  assert.equal(aiStatus(tmpStore(), {}).configured, false);
});

test("assistant: missing key gives real actionable Arabic reason, no internal names", async () => {
  await assert.rejects(ask(tmpStore(), { env: {} }), (e) =>
    e instanceof AiError && e.code === "AI_NOT_CONFIGURED" &&
    /المساعد موساشي غير مهيأ/.test(e.message) && !/\.env|HTTPS_PROXY|ملف البيئة/.test(e.message) &&
    !FORBIDDEN_UI.test(e.message));
});

test("assistant: success via local HTTP simulation, current model, quoted key cleaned", async () => {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      seen.push({ url: req.url, key: req.headers["x-goog-api-key"], body });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: "أهلاً بك" }] } }] }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const port = server.address().port;
    const urls = [];
    const fetchImpl = (url, init) => { urls.push(String(url)); return fetch(`http://127.0.0.1:${port}/chat`, init); };
    const out = await ask(tmpStore(), { env: { GOOGLE_GENERATIVE_AI_API_KEY: '  "k-123"  ' }, fetchImpl });
    assert.equal(out.reply, "أهلاً بك");
    assert.equal(out.name, ASSISTANT_NAME);
    assert.deepEqual(Object.keys(out).sort(), ["name", "reply"]);
    assert.match(urls[0], /gemini-2.5-flash:generateContent/);
    assert.equal(seen[0].key, "k-123");
  } finally { server.close(); }
});

test("assistant: deprecated stored/env model and unconfigured selection do not break a valid key", async () => {
  const store = tmpStore();
  saveAiSettings(store, { provider: "groq", model: "gemini-2.0-flash" }); // مختار بلا مفتاح + نموذج متقادم
  const urls = [];
  const out = await ask(store, {
    env: { GEMINI_API_KEY: "k", GEMINI_MODEL: "models/gemini-1.5-flash" },
    fetchImpl: async (url) => { urls.push(String(url)); return okJson(); },
  });
  assert.equal(out.reply, "جاهز");
  assert.match(urls[0], /gemini-2.5-flash/);
});

test("assistant: 404 and 429 on primary fall back to the next supported model", async () => {
  for (const status of [404, 429]) {
    let calls = 0;
    const out = await ask(tmpStore(), {
      env: { GEMINI_API_KEY: "k" },
      fetchImpl: async () => (++calls === 1 ? errJson(status, { status: status === 404 ? "NOT_FOUND" : "RESOURCE_EXHAUSTED" }) : okJson("بديل يعمل")),
    });
    assert.equal(out.reply, "بديل يعمل");
    assert.equal(calls, 2);
  }
});

test("assistant: 401 / API-key-invalid 400 / 403 give real Arabic reasons, no retry, no leak", async () => {
  const cases = [
    [401, {}, "AI_KEY", /مفتاح المساعد مرفوض/],
    [400, { status: "INVALID_ARGUMENT", message: "API key not valid. Please pass a valid API key.", details: [{ reason: "API_KEY_INVALID" }] }, "AI_KEY", /مفتاح المساعد مرفوض/],
    [403, { status: "PERMISSION_DENIED", message: "API not enabled" }, "AI_FORBIDDEN", /رُفض الوصول بمفتاح المساعد/],
    [403, { status: "PERMISSION_DENIED", message: "User location is not supported" }, "AI_REGION", /غير متاحة من موقع خادم الاستضافة/],
  ];
  for (const [status, error, code, pattern] of cases) {
    let calls = 0;
    await assert.rejects(
      ask(tmpStore(), { env: { GEMINI_API_KEY: "k-secret" }, fetchImpl: async () => { calls++; return errJson(status, error); } }),
      (e) => e.code === code && pattern.test(e.message) && !FORBIDDEN_UI.test(e.message) && !e.message.includes("k-secret"),
    );
    assert.equal(calls, 1, `status ${status} must not retry same key`);
  }
});

test("assistant: exhausted 429 / 404 / 5xx / network / timeout classify in Arabic", async () => {
  const cases = [
    [async () => errJson(429, { status: "RESOURCE_EXHAUSTED", message: "quota exceeded" }, { "retry-after": "30" }), "AI_RATE", /استُنفدت حصة المساعد.*30 ثانية/],
    [async () => errJson(404, { status: "NOT_FOUND", message: "model no longer available" }), "AI_MODEL", /إعداد المساعد الحالي غير متاح/],
    [async () => errJson(503, { status: "UNAVAILABLE" }), "AI_PROVIDER", /متعطلة أو مزدحمة مؤقتاً من جهتها/],
    [async () => { const e = new Error("getaddrinfo ENOTFOUND example"); e.cause = { code: "ENOTFOUND" }; throw e; }, "AI_NETWORK", /DNS/],
    [async () => { throw new Error("connect ECONNREFUSED"); }, "AI_NETWORK", /حاول مجدداً بعد قليل/],
  ];
  for (const [fetchImpl, code, pattern] of cases) {
    await assert.rejects(ask(tmpStore(), { env: { GEMINI_API_KEY: "k" }, fetchImpl }),
      (e) => e.code === code && pattern.test(e.message) && !FORBIDDEN_UI.test(e.message));
  }
  await assert.rejects(
    ask(tmpStore(), {
      env: { GEMINI_API_KEY: "k" }, timeoutMs: 10,
      fetchImpl: (url, init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })))),
    }),
    (e) => e.code === "AI_TIMEOUT" && /مهلة انتظار المساعد/.test(e.message),
  );
});

test("assistant: proxy env is honoured (NO_PROXY respected) and proxy failure is named", async () => {
  const env = { HTTPS_PROXY: "http://127.0.0.1:9", NO_PROXY: "localhost" };
  assert.equal(proxyFor("https://generativelanguage.googleapis.com/x", env), "http://127.0.0.1:9");
  assert.equal(proxyFor("http://localhost:3000/x", env), "");
  await assert.rejects(
    ask(tmpStore(), { env: { GEMINI_API_KEY: "k", HTTPS_PROXY: "http://127.0.0.1:9" }, fetchImpl: async () => { throw new Error("proxy connect failed"); } }),
    (e) => e.code === "AI_PROXY" && /مسار الاتصال الحالي/.test(e.message) && !/HTTPS_PROXY|\.env/.test(e.message) && !FORBIDDEN_UI.test(e.message),
  );
});

test("assistant: settings persist across reload (temperature/system prompt only in status)", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mu-ai-")), "db.json");
  const store = createStore(file);
  saveAiSettings(store, { temperature: 0, systemPrompt: "تعليمات خاصة" });
  const st = aiStatus(createStore(file), {});
  assert.equal(st.settings.temperature, 0);
  assert.equal(st.settings.systemPrompt, "تعليمات خاصة");
});

test("UI: no provider/model name in assistant interfaces or built dist", () => {
  const uiFiles = [
    "web/src/pages.tsx", "web/src/MusashiInstall.tsx",
    "lib/webgames/bank.html", "lib/webgames/manga.html", "lib/webgames/panel.html",
    "lib/panel/panelCore.js", "core/messages.js", "core/commandDocs.js",
    "modules/ai/pollination.js", "modules/ai/chat.js",
  ];
  for (const rel of uiFiles) {
    const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.doesNotMatch(text, FORBIDDEN_UI, `${rel} leaks provider/model name`);
  }
  for (const rel of ["web/src/pages.tsx", "web/src/MusashiInstall.tsx", "lib/webgames/bank.html", "lib/webgames/manga.html"]) {
    assert.match(fs.readFileSync(path.join(ROOT, rel), "utf8"), /المساعد موساشي/, `${rel} must name المساعد موساشي`);
  }
  const distAssets = path.join(ROOT, "web/dist/assets");
  if (fs.existsSync(distAssets)) {
    for (const f of fs.readdirSync(distAssets).filter((x) => x.endsWith(".js"))) {
      const text = fs.readFileSync(path.join(distAssets, f), "utf8");
      assert.doesNotMatch(text, FORBIDDEN_UI, `web/dist/assets/${f} leaks provider/model name`);
    }
  }
});
