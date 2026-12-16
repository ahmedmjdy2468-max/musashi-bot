import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createStore } from "../server/store.js";
import { aiStatus, aiChat, saveAiSettings, AiError } from "../server/ai.js";

const tmpStore = () => createStore(path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mu-ai-")), "db.json"));

test("ai: status reports configured providers without leaking keys", () => {
  const st = aiStatus(tmpStore(), { GEMINI_API_KEY: "secret-value" });
  assert.equal(st.configured, true);
  assert.equal(st.providers.find((p) => p.id === "gemini").configured, true);
  assert.equal(st.providers.find((p) => p.id === "groq").configured, false);
  assert.ok(!JSON.stringify(st).includes("secret-value"));
});

test("ai: missing key gives honest Arabic setup error", async () => {
  await assert.rejects(
    aiChat(tmpStore(), [{ role: "user", content: "مرحبا" }], { env: {} }),
    (e) => e instanceof AiError && e.code === "AI_NOT_CONFIGURED" && /GEMINI_API_KEY/.test(e.message),
  );
});

test("ai: chat works via injected fetch and retries once on 429", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    if (calls === 1) return { ok: false, status: 429, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: "جاهز" }] } }] }) };
  };
  const out = await aiChat(tmpStore(), [{ role: "user", content: "قل جاهز" }],
    { env: { GEMINI_API_KEY: "k" }, fetchImpl });
  assert.equal(out.reply, "جاهز");
  assert.equal(calls, 2);
});

test("ai: bad key maps to clear Arabic error, no retry", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; return { ok: false, status: 401, json: async () => ({}) }; };
  await assert.rejects(
    aiChat(tmpStore(), [{ role: "user", content: "مرحبا" }], { env: { GEMINI_API_KEY: "k" }, fetchImpl }),
    (e) => e.code === "AI_KEY",
  );
  assert.equal(calls, 1);
});

test("ai: settings persist across store reload", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mu-ai-")), "db.json");
  const store = createStore(file);
  saveAiSettings(store, { provider: "groq", model: "llama-x", temperature: 0.3 });
  const reloaded = createStore(file);
  const st = aiStatus(reloaded, {});
  assert.equal(st.settings.provider, "groq");
  assert.equal(st.settings.model, "llama-x");
  assert.equal(st.settings.temperature, 0.3);
});
