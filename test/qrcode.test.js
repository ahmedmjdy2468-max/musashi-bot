import test from "node:test";
import assert from "node:assert/strict";

import qrcodeHandler from "../modules/tools/qrcode_gen.js";

test("qrcode command is registered with Arabic-only names in the tools category", () => {
  assert.ok(Array.isArray(qrcodeHandler.command) && qrcodeHandler.command.length >= 2);
  for (const cmd of qrcodeHandler.command) {
    assert.doesNotMatch(cmd, /[a-z]/i);
  }
  assert.equal(qrcodeHandler.category, "tools");
});

test("qrcode command guides the user when called without any text", async () => {
  const replies = [];
  const sent = [];
  const conn = { async sendMessage(...args) { sent.push(args); } };

  await qrcodeHandler(
    { chat: "qr-test@g.us", quoted: null, async reply(t) { replies.push(String(t)); } },
    { conn, bot: null, args: [], text: "" }
  );

  assert.equal(replies.length, 1);
  assert.match(replies[0], /باركود/u);
  assert.equal(sent.length, 0);
});

test("qrcode command generates a real PNG image from text and from a quoted message", async () => {
  const sent = [];
  const conn = { async sendMessage(...args) { sent.push(args); } };

  await qrcodeHandler(
    { chat: "qr-test@g.us", quoted: null, async reply(t) { throw new Error(t); } },
    { conn, bot: null, args: ["مرحبا"], text: "مرحبا بكم في بوت موساشي" }
  );

  const payload = sent[0][1];
  const image = payload.image;
  assert.ok(Buffer.isBuffer(image));
  assert.deepEqual([...image.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
  assert.match(payload.caption, /باركود|رمز/u);

  const sentQuoted = [];
  const connQuoted = { async sendMessage(...args) { sentQuoted.push(args); } };

  await qrcodeHandler(
    {
      chat: "qr-test@g.us",
      quoted: { text: "https://example.com" },
      async reply(t) { throw new Error(t); },
    },
    { conn: connQuoted, bot: null, args: [], text: "" }
  );

  const payloadQuoted = sentQuoted[0][1];
  assert.ok(Buffer.isBuffer(payloadQuoted.image));
  assert.match(payloadQuoted.caption, /example\.com/u);
});

test("qrcode command rejects oversized text without crashing", async () => {
  const replies = [];
  const sent = [];
  const conn = { async sendMessage(...args) { sent.push(args); } };

  await qrcodeHandler(
    { chat: "qr-test@g.us", quoted: null, async reply(t) { replies.push(String(t)); } },
    { conn, bot: null, args: [], text: "أ".repeat(2000) }
  );

  assert.equal(replies.length, 1);
  assert.match(replies[0], /طويل/u);
  assert.equal(sent.length, 0);
});
