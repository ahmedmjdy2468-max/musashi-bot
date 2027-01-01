import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import handler, { tenorApiKey, emojiKitchenUrl } from "../modules/sticker/emoji_mix.js";

test("emoji mix: key comes from the environment only", () => {
  const src = readFileSync(new URL("../modules/sticker/emoji_mix.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /AIza[0-9A-Za-z_-]{20,}/);
  assert.doesNotMatch(src, /key=[A-Za-z0-9_-]{16,}/);
  assert.equal(tenorApiKey({}), "");
  assert.equal(tenorApiKey({ TENOR_API_KEY: "  abc  " }), "abc");
  assert.equal(emojiKitchenUrl("😀", "😎", {}), "");
  const url = emojiKitchenUrl("😀", "😎", { TENOR_API_KEY: "test-key" });
  assert.match(url, /key=test-key/);
  assert.match(url, /emoji_kitchen_v5/);
});

test("emoji mix: missing key replies honestly and does not call the network", async () => {
  const prev = process.env.TENOR_API_KEY;
  delete process.env.TENOR_API_KEY;
  const sent = [];
  const m = { reply: async (text) => { sent.push(text); } };
  try {
    await handler(m, { args: ["😀", "😎"], text: "", conn: { sendMessage: async () => { throw new Error("network"); } } });
  } finally {
    if (prev == null) delete process.env.TENOR_API_KEY;
    else process.env.TENOR_API_KEY = prev;
  }
  assert.match(sent.join("\n"), /غير مهيأ/);
});
