import test from "node:test";
import assert from "node:assert/strict";

import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import voiceHandler from "../modules/sticker/voicenote.js";
import { isAnimatedWebp, ensureProtoPatch, videoToSoundStickerParts, sendSoundSticker } from "../lib/soundSticker.js";
import { proto } from "@whiskeysockets/baileys";

test("صوتي: registration, sound sticker alias and category", () => {
  assert.ok(voiceHandler.command.includes("صوتي"));
  assert.ok(voiceHandler.command.includes("ملصق_صوت"));
  assert.equal(voiceHandler.category, "voices");
});

test("صوتي: guidance without quoted media carries AHMED MAGDI credit", async () => {
  const replies = [];
  await voiceHandler(
    { chat: "x@g.us", sender: "1@s.whatsapp.net", quoted: null, async reply(t) { replies.push(String(t)); }, async react() {} },
    { conn: {}, bot: {} }
  );
  assert.match(replies[0], /ملصق صوت/u);
  assert.match(replies[0], /BY \| AHMED MAGDI/u);
});

test("صوتي: replying to a sticker asks for audio and stores pending state", async () => {
  const replies = [];
  await voiceHandler(
    {
      chat: "x@g.us",
      sender: "2@s.whatsapp.net",
      quoted: { mimetype: "image/webp", async download() { return Buffer.from("RIFF0000WEBPVP8XANIM"); } },
      async reply(t) { replies.push(String(t)); },
      async react() {},
    },
    { conn: {}, bot: {} }
  );
  assert.match(replies[0], /صوت أو فيديو/u);
  assert.match(replies[0], /BY \| AHMED MAGDI/u);
});

test("sound sticker: isAnimatedWebp detects ANIM chunk", () => {
  assert.equal(isAnimatedWebp(Buffer.from("RIFF\x00\x00\x00\x00WEBPVP8 ")), false);
  assert.equal(isAnimatedWebp(Buffer.from("RIFF\x00\x00\x00\x00WEBPVP8XANIM\x00")), true);
});

test("sound sticker: proto patch appends audioStickerMessage wire bytes", () => {
  ensureProtoPatch();

  const audioBytes = Buffer.from([0x01, 0x02, 0x03, 0x04]);
  const stickerBytes = Buffer.from([0x0a, 0x0b, 0x0c]);

  const origStickerEncode = proto.Message.StickerMessage.encode;
  const origAudioEncode = proto.Message.AudioMessage.encode;
  proto.Message.StickerMessage.encode = (msg, writer) => {
    writer.uint32(10).bytes(stickerBytes);
    return writer;
  };
  proto.Message.AudioMessage.encode = (msg, writer) => {
    writer.uint32(10).bytes(audioBytes);
    return writer;
  };

  try {
    const bytes = proto.Message.encode({
      audioStickerMessage: {
        stickerMessage: { audioMessage: { mimetype: "audio/ogg; codecs=opus" } },
      },
    }).finish();

    assert.ok(bytes.length > 0);
    assert.equal(bytes[0], 0xb2);
    assert.equal(bytes[1], 0x08);
    assert.ok(Buffer.from(bytes).includes(Buffer.from([0x0a, 0x0b, 0x0c])));
    assert.ok(Buffer.from(bytes).includes(Buffer.from([0x01, 0x02, 0x03, 0x04])));
  } finally {
    proto.Message.StickerMessage.encode = origStickerEncode;
    proto.Message.AudioMessage.encode = origAudioEncode;
  }
});

test("sound sticker: normal messages still encode untouched after patch", () => {
  ensureProtoPatch();
  const bytes = proto.Message.encode({ conversation: "hi" }).finish();
  assert.ok(bytes.length > 0);
  assert.equal(bytes[0], 0x0a);
  assert.equal(bytes[2], 0x68);
});

test("sound sticker: live ffmpeg pipeline video → animated webp + ogg opus", { timeout: 60000 }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-sound-test-"));
  try {
    const videoPath = path.join(tmp, "test.mp4");
    execSync(
      `"${process.cwd()}/node_modules/ffmpeg-static/ffmpeg" -y -hide_banner -loglevel error ` +
        `-f lavfi -i testsrc=duration=2:size=320x320:rate=20 ` +
        `-f lavfi -i sine=frequency=440:duration=2 ` +
        `-c:v libx264 -pix_fmt yuv420p -c:a aac "${videoPath}"`
    );
    const parts = await videoToSoundStickerParts(fs.readFileSync(videoPath));
    assert.ok(parts.stickerWebp.length > 1000, "webp too small");
    assert.ok(isAnimatedWebp(parts.stickerWebp), "webp not animated");
    assert.ok(parts.audioOgg.length > 500, "ogg too small");
    assert.equal(parts.audioOgg.slice(0, 4).toString(), "OggS");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

/* ─── P1-5: اختبارات الانحدار الجديدة ─── */
import { sendSoundStickerWithFallback } from "../lib/soundSticker.js";

test("sound sticker: normal messages decode correctly after patch (round trip)", () => {
  ensureProtoPatch();
  const cases = [
    { conversation: "مرحبا بالعالم" },
    { extendedTextMessage: { text: "نص ممتد" } },
    { imageMessage: { url: "https://example.com/x", mimetype: "image/jpeg" } },
  ];
  for (const msg of cases) {
    const decoded = proto.Message.decode(proto.Message.encode(msg).finish());
    if (msg.conversation) assert.equal(decoded.conversation, msg.conversation);
    if (msg.extendedTextMessage) assert.equal(decoded.extendedTextMessage?.text, "نص ممتد");
    if (msg.imageMessage) assert.equal(decoded.imageMessage?.url, "https://example.com/x");
  }
});

test("sound sticker: ensureProtoPatch is idempotent and encoding stays correct", () => {
  ensureProtoPatch();
  const encodeRef = proto.Message.encode;
  ensureProtoPatch();
  ensureProtoPatch();
  assert.equal(proto.Message.encode, encodeRef, "patch wrapped twice");
  const bytes = proto.Message.encode({ conversation: "سليم" }).finish();
  const decoded = proto.Message.decode(bytes);
  assert.equal(decoded.conversation, "سليم");
});

test("sound sticker: sendSoundSticker relays audioStickerMessage with real media prepare", { timeout: 30000 }, async () => {
  const relayed = [];
  const conn = {
    waUploadToServer: async () => ({ mediaUrl: "https://mmg.mock.whatsapp.net/v/t62.7118-24/mock", directPath: "/v/t62.7118-24/mock" }),
    relayMessage: async (jid, payload, opts) => {
      relayed.push({ jid, payload, opts });
      return { key: { id: "r1" } };
    },
  };
  const stickerWebp = Buffer.from("RIFF\x00\x00\x00\x00WEBPVP8XANIM" + "0".repeat(200));
  const audioOgg = Buffer.from("OggS" + "1".repeat(200));

  await sendSoundSticker(conn, "chat@g.us", { stickerWebp, audioOgg });

  assert.equal(relayed.length, 1);
  assert.equal(relayed[0].jid, "chat@g.us");
  const payload = relayed[0].payload;
  assert.ok(payload.audioStickerMessage, "missing audioStickerMessage");
  const sm = payload.audioStickerMessage.stickerMessage;
  assert.ok(sm, "missing stickerMessage");
  assert.match(String(sm.url || ""), /mmg\.mock\.whatsapp\.net/, "sticker url not uploaded");
  assert.ok(sm.audioMessage, "missing audioMessage inside stickerMessage");
  assert.equal(sm.audioMessage.mimetype, "audio/ogg; codecs=opus");
  assert.match(String(sm.audioMessage.url || ""), /mmg\.mock\.whatsapp\.net/, "audio url not uploaded");

  const wire = proto.Message.encode(payload).finish();
  assert.equal(wire[0], 0xb2, "field 134 wire-2 marker");
  assert.equal(wire[1], 0x08);
});

test("sound sticker: fallback sends sticker + ptt voice note when relay fails", { timeout: 30000 }, async () => {
  const sent = [];
  const conn = {
    waUploadToServer: async () => ({ mediaUrl: "https://mmg.mock.whatsapp.net/v/t62.7118-24/mock", directPath: "/v/t62.7118-24/mock" }),
    relayMessage: async () => {
      throw new Error("relay rejected audioStickerMessage (unsupported)");
    },
    sendMessage: async (jid, content, opts) => {
      sent.push({ jid, content, opts });
      return { key: { id: "s" + sent.length } };
    },
  };
  const stickerWebp = Buffer.from("RIFF\x00\x00\x00\x00WEBPVP8XANIM" + "0".repeat(200));
  const audioOgg = Buffer.from("OggS" + "1".repeat(200));

  const result = await sendSoundStickerWithFallback(conn, "chat@g.us", { stickerWebp, audioOgg, quoted: null });

  assert.equal(result.ok, true);
  assert.equal(result.mode, "fallback");
  assert.match(result.fallbackReason, /unsupported/);
  assert.equal(sent.length, 2);
  assert.ok(Buffer.isBuffer(sent[0].content.sticker), "fallback sticker not a buffer");
  assert.equal(sent[1].content.ptt, true);
  assert.equal(sent[1].content.mimetype, "audio/ogg; codecs=opus");
});

test("sound sticker: fallback path is not triggered when relay succeeds", { timeout: 30000 }, async () => {
  const sent = [];
  const conn = {
    waUploadToServer: async () => ({ mediaUrl: "https://mmg.mock.whatsapp.net/x", directPath: "/x" }),
    relayMessage: async () => ({ key: { id: "ok" } }),
    sendMessage: async (jid, content, opts) => {
      sent.push({ jid, content });
      return { key: { id: "s" } };
    },
  };
  const result = await sendSoundStickerWithFallback(
    conn,
    "chat@g.us",
    { stickerWebp: Buffer.from("WEBPDATA"), audioOgg: Buffer.from("OggS") }
  );
  assert.equal(result.mode, "sound_sticker");
  assert.equal(sent.length, 0, "fallback sendMessage called despite success");
});
