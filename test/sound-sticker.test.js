import test from "node:test";
import assert from "node:assert/strict";

import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import voiceHandler from "../modules/sticker/voicenote.js";
import { isAnimatedWebp, ensureProtoPatch, videoToSoundStickerParts } from "../lib/soundSticker.js";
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
