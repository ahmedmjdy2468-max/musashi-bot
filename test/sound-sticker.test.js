import test from "node:test";
import assert from "node:assert/strict";

import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import voiceHandler from "../modules/sticker/voicenote.js";
import {
  isAnimatedWebp,
  ensureProtoPatch,
  videoToSoundStickerParts,
  extractAudioOgg,
  applyStickerExif,
  sendSoundSticker,
  sendSoundStickerWithFallback,
  sendNativeSoundSticker,
  hasNativeSoundSticker,
  SoundStickerError,
} from "../lib/soundSticker.js";
import { IDENTITY } from "../core/theme.js";
import { proto } from "@whiskeysockets/baileys";

const FFMPEG = `${process.cwd()}/node_modules/ffmpeg-static/ffmpeg`;

/* ─── محلّل Protobuf مبسّط للتحقق من البنية السلكية يدوياً ─── */
function readVarint(buf, off) {
  let result = 0;
  let shift = 0;
  let i = off;
  for (;;) {
    const b = buf[i++];
    result += (b & 0x7f) * 2 ** shift;
    if (!(b & 0x80)) break;
    shift += 7;
  }
  return [result, i];
}

function wireFields(buf) {
  const fields = [];
  let off = 0;
  while (off < buf.length) {
    const [tag, next] = readVarint(buf, off);
    off = next;
    const field = tag >> 3;
    const wire = tag & 7;
    if (wire === 2) {
      const [len, n2] = readVarint(buf, off);
      off = n2;
      fields.push({ field, wire, data: buf.subarray(off, off + Number(len)) });
      off += Number(len);
    } else if (wire === 0) {
      const [v, n2] = readVarint(buf, off);
      off = n2;
      fields.push({ field, wire, value: v });
    } else {
      throw new Error(`unsupported wire type ${wire}`);
    }
  }
  return fields;
}

function fieldOf(fields, n) {
  const f = fields.find((x) => x.field === n);
  assert.ok(f, `field ${n} missing in wire payload`);
  return f;
}

function makeTestVideo({ withAudio = true, seconds = 2 } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-video-"));
  const videoPath = path.join(tmp, "test.mp4");
  const audioSrc = withAudio ? `-f lavfi -i sine=frequency=440:duration=${seconds} ` : "";
  execSync(
    `"${FFMPEG}" -y -hide_banner -loglevel error ` +
      `-f lavfi -i testsrc=duration=${seconds}:size=320x320:rate=20 ${audioSrc}` +
      `-c:v libx264 -pix_fmt yuv420p ${withAudio ? "-c:a aac" : ""} "${videoPath}"`
  );
  const buffer = fs.readFileSync(videoPath);
  fs.rmSync(tmp, { recursive: true, force: true });
  return buffer;
}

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

test("sound sticker: proto patch emits correct nesting 134 → 1 → 26 → sticker + 26 audio", () => {
  ensureProtoPatch();

  const bytes = proto.Message.encode({
    audioStickerMessage: {
      message: {
        stickerMessage: {
          mimetype: "image/webp",
          isAnimated: true,
          audioMessage: { mimetype: "audio/ogg; codecs=opus", seconds: 4 },
        },
      },
    },
  }).finish();

  assert.equal(bytes[0], 0xb2, "field 134 low varint byte");
  assert.equal(bytes[1], 0x08, "field 134 high varint byte");

  const top = wireFields(bytes);
  const wrapper = fieldOf(top, 134);
  const fpm = fieldOf(wireFields(wrapper.data), 1);
  const inner = wireFields(fpm.data);
  const sticker = fieldOf(inner, 26);

  const smFields = wireFields(sticker.data);
  const mimetype = fieldOf(smFields, 5);
  assert.equal(mimetype.data.toString(), "image/webp");

  const audio = fieldOf(smFields, 26);
  const amFields = wireFields(audio.data);
  const amMime = fieldOf(amFields, 2);
  assert.equal(amMime.data.toString(), "audio/ogg; codecs=opus");
  const amSeconds = fieldOf(amFields, 5);
  assert.equal(amSeconds.value, 4);
});

test("sound sticker: sound sticker payload round-trips through decode of inner sticker", () => {
  ensureProtoPatch();
  const bytes = proto.Message.encode({
    audioStickerMessage: {
      message: {
        stickerMessage: { mimetype: "image/webp", isAnimated: true, width: 512, height: 512 },
      },
    },
  }).finish();
  const top = wireFields(bytes);
  const fpm = fieldOf(wireFields(fieldOf(top, 134).data), 1);
  const sticker = fieldOf(wireFields(fpm.data), 26);
  const decoded = proto.Message.StickerMessage.decode(sticker.data);
  assert.equal(decoded.mimetype, "image/webp");
  assert.equal(decoded.isAnimated, true);
  assert.equal(decoded.width, 512);
  assert.equal(decoded.height, 512);
});

test("sound sticker: normal messages still encode untouched after patch", () => {
  ensureProtoPatch();
  const bytes = proto.Message.encode({ conversation: "hi" }).finish();
  assert.ok(bytes.length > 0);
  assert.equal(bytes[0], 0x0a);
  assert.equal(bytes[2], 0x68);
});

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

test("sound sticker: live ffmpeg pipeline video → animated webp + ogg opus", { timeout: 120000 }, async () => {
  const parts = await videoToSoundStickerParts(makeTestVideo({ withAudio: true, seconds: 2 }));
  assert.ok(parts.stickerWebp.length > 1000, "webp too small");
  assert.ok(isAnimatedWebp(parts.stickerWebp), "webp not animated");
  assert.ok(parts.audioOgg, "audio missing for video with audio");
  assert.ok(parts.audioOgg.length > 500, "ogg too small");
  assert.equal(parts.audioOgg.slice(0, 4).toString(), "OggS");
});

test("sound sticker: video without audio yields silent parts (audioOgg = null)", { timeout: 120000 }, async () => {
  const parts = await videoToSoundStickerParts(makeTestVideo({ withAudio: false, seconds: 2 }));
  assert.ok(isAnimatedWebp(parts.stickerWebp), "webp not animated");
  assert.equal(parts.audioOgg, null, "audio should be null for silent video");
});

test("sound sticker: extractAudioOgg returns null for silent media", { timeout: 120000 }, async () => {
  const result = await extractAudioOgg(makeTestVideo({ withAudio: false, seconds: 1 }));
  assert.equal(result, null);
});

test("sound sticker: corrupt media throws CORRUPT_VIDEO", { timeout: 120000 }, async () => {
  await assert.rejects(
    () => videoToSoundStickerParts(Buffer.from("not a video at all".repeat(50))),
    (err) => err instanceof SoundStickerError && err.code === "CORRUPT_VIDEO"
  );
});

test("sound sticker: audio and visual are trimmed to maxSeconds (duration sync)", { timeout: 180000 }, async () => {
  const parts = await videoToSoundStickerParts(makeTestVideo({ withAudio: true, seconds: 6 }), { maxSeconds: 2 });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-dur-"));
  try {
    const oggPath = path.join(tmp, "a.ogg");
    fs.writeFileSync(oggPath, parts.audioOgg);
    const out = execSync(`"${FFMPEG}" -i "${oggPath}" -f null - 2>&1 || true`, { shell: "/bin/bash" }).toString();
    const match = out.match(/time=(\d+):(\d+):(\d+)/g);
    assert.ok(match, "ffmpeg did not report duration");
    const [, h, m, s] = match[match.length - 1].match(/time=(\d+):(\d+):(\d+)/);
    const total = Number(h) * 3600 + Number(m) * 60 + Number(s);
    assert.ok(total <= 3 && total >= 1, `ogg duration ${total}s not trimmed to ~2s`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("sound sticker: applyStickerExif injects pack/author EXIF chunk", () => {
  const base = Buffer.concat([
    Buffer.from("RIFF", "ascii"),
    Buffer.from([0x00, 0x00, 0x00, 0x00]),
    Buffer.from("WEBP", "ascii"),
    Buffer.from("VP8X", "ascii"),
    Buffer.from([0x0a, 0x00, 0x00, 0x00]),
    Buffer.alloc(10),
    Buffer.from("ANIM", "ascii"),
    Buffer.from([0x01, 0x00, 0x00, 0x00]),
    Buffer.alloc(1),
  ]);
  const stamped = applyStickerExif(base);
  assert.equal(stamped.toString("ascii", 0, 4), "RIFF");
  assert.equal(stamped.toString("ascii", 8, 12), "WEBP");
  assert.ok(stamped.includes(Buffer.from("EXIF", "ascii")), "no EXIF chunk injected");
  assert.ok(stamped.includes(Buffer.from("sticker-pack-name", "utf8")), "pack name missing in EXIF");
  assert.ok(stamped.includes(Buffer.from("AHMED MAGDI", "utf8")), "publisher missing in EXIF");
  assert.ok(stamped.includes(Buffer.from("🔊", "utf8")), "sound emoji missing in EXIF");
});

test("sound sticker: sendSoundSticker relays nested audioStickerMessage with real media prepare", { timeout: 30000 }, async () => {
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
  const sm = payload.audioStickerMessage.message?.stickerMessage;
  assert.ok(sm, "missing nested message.stickerMessage");
  assert.match(String(sm.url || ""), /mmg\.mock\.whatsapp\.net/, "sticker url not uploaded");
  assert.equal(sm.isAnimated, true, "isAnimated not set");
  assert.equal(sm.width, 512, "width not set");
  assert.equal(sm.height, 512, "height not set");
  assert.ok(sm.audioMessage, "missing audioMessage inside stickerMessage");
  assert.equal(sm.audioMessage.mimetype, "audio/ogg; codecs=opus");
  assert.match(String(sm.audioMessage.url || ""), /mmg\.mock\.whatsapp\.net/, "audio url not uploaded");

  const wire = proto.Message.encode(payload).finish();
  const top = wireFields(wire);
  const fpm = fieldOf(wireFields(fieldOf(top, 134).data), 1);
  const smWire = fieldOf(wireFields(fpm.data), 26);
  assert.ok(fieldOf(wireFields(smWire.data), 26), "audioMessage field 26 missing on wire");
});

test("sound sticker: sendSoundSticker without audio relays silent sound sticker", { timeout: 30000 }, async () => {
  const relayed = [];
  const conn = {
    waUploadToServer: async () => ({ mediaUrl: "https://mmg.mock.whatsapp.net/x", directPath: "/x" }),
    relayMessage: async (jid, payload) => {
      relayed.push(payload);
      return { key: { id: "r2" } };
    },
  };
  await sendSoundSticker(conn, "chat@g.us", { stickerWebp: Buffer.from("WEBPDATA"), audioOgg: null });
  const sm = relayed[0].audioStickerMessage.message.stickerMessage;
  assert.ok(sm.url, "sticker not uploaded");
  assert.equal(sm.audioMessage, undefined, "no audioMessage expected for silent sticker");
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

test("sound sticker: no audio → silent sticker mode, no ptt message", { timeout: 30000 }, async () => {
  const sent = [];
  const conn = {
    sendMessage: async (jid, content, opts) => {
      sent.push({ jid, content, opts });
      return { key: { id: "s" + sent.length } };
    },
  };
  const result = await sendSoundStickerWithFallback(conn, "chat@g.us", {
    stickerWebp: Buffer.from("WEBPDATA"),
    audioOgg: null,
  });
  assert.equal(result.mode, "silent_sticker");
  assert.equal(sent.length, 1);
  assert.ok(sent[0].content.sticker, "sticker not sent");
  assert.equal(sent[0].content.audio, undefined, "ptt voice note must not be sent without audio");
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

test("sound sticker: native conn.Sticker detection (meowsab updated API)", () => {
  assert.equal(hasNativeSoundSticker({}), false, "empty conn must not claim native support");
  assert.equal(hasNativeSoundSticker(null), false);
  assert.equal(hasNativeSoundSticker({ Sticker: "not a function" }), false);
  assert.equal(hasNativeSoundSticker({ Sticker: async () => {} }), true);
});

test("sound sticker: sendNativeSoundSticker returns false without native support", async () => {
  const relayed = [];
  const conn = {
    relayMessage: async (jid, payload) => {
      relayed.push(payload);
      return { key: { id: "r" } };
    },
  };
  const used = await sendNativeSoundSticker(conn, "chat@g.us", {
    file: Buffer.from("video"),
    audio: Buffer.from("video"),
    pack: "x",
    author: "y",
  });
  assert.equal(used, false, "native path must not be taken without conn.Sticker");
  assert.equal(relayed.length, 0, "wire patch must not run from native helper");
});

test("sound sticker: .\u0635\u0648\u062a\u064a on video uses native conn.Sticker when available (no ffmpeg, no relay)", { timeout: 30000 }, async () => {
  const calls = [];
  const replies = [];
  const video = makeTestVideo({ withAudio: true, seconds: 1 });
  const conn = {
    Sticker: async (jid, params, mArg) => {
      calls.push({ jid, params, mArg });
    },
    relayMessage: async () => {
      throw new Error("relay must not be used in native path");
    },
    sendMessage: async () => {
      throw new Error("sendMessage must not be used in native path");
    },
  };
  await voiceHandler(
    {
      chat: "native@g.us",
      sender: "9@s.whatsapp.net",
      quoted: { mimetype: "video/mp4", async download() { return video; } },
      async reply(t) { replies.push(String(t)); },
      async react() {},
    },
    { conn, bot: {} }
  );
  assert.equal(calls.length, 1, "conn.Sticker not called");
  assert.equal(calls[0].jid, "native@g.us");
  assert.ok(Buffer.isBuffer(calls[0].params.file), "file param must be the media buffer");
  assert.ok(Buffer.isBuffer(calls[0].params.audio), "audio param must be the media buffer");
  assert.equal(calls[0].params.pack, IDENTITY.botName);
  assert.equal(calls[0].params.author, IDENTITY.developerName);
  assert.equal(calls[0].params.full, false);
  assert.ok(calls[0].mArg, "m must be passed as third arg like the reference");
  assert.match(replies[0], /\u0645\u0644\u0635\u0642 \u0635\u0648\u062a/u);
});

test("sound sticker: native conn.Sticker failure falls back to local wire-patch pipeline", { timeout: 120000 }, async () => {
  const relayed = [];
  const sent = [];
  const video = makeTestVideo({ withAudio: true, seconds: 1 });
  const conn = {
    Sticker: async () => {
      throw new Error("meowsab Sticker does not support audio");
    },
    waUploadToServer: async () => ({ mediaUrl: "https://mmg.mock.whatsapp.net/x", directPath: "/x" }),
    relayMessage: async (jid, payload) => {
      relayed.push(payload);
      return { key: { id: "r" } };
    },
    sendMessage: async (jid, content, opts) => {
      sent.push({ jid, content });
      return { key: { id: "s" } };
    },
  };
  await voiceHandler(
    {
      chat: "fallback@g.us",
      sender: "10@s.whatsapp.net",
      quoted: { mimetype: "video/mp4", async download() { return video; } },
      async reply() {},
      async react() {},
    },
    { conn, bot: {} }
  );
  assert.equal(relayed.length, 1, "wire-patch relay must run after native failure");
  assert.ok(relayed[0].audioStickerMessage, "relayed payload missing audioStickerMessage");
  assert.equal(sent.length, 0, "text fallback must not fire when wire patch succeeds");
});

test("sound sticker: sticker+audio merge flow prefers native conn.Sticker (pending state)", async () => {
  const calls = [];
  const stickerBuf = Buffer.from("RIFF\x00\x00\x00\x00WEBPVP8XANIM");
  const conn = {
    Sticker: async (jid, params, mArg) => {
      calls.push({ jid, params, mArg });
    },
    relayMessage: async () => {
      throw new Error("relay must not be used in native merge path");
    },
  };
  const mkM = (quoted) => ({
    chat: "pm@g.us",
    sender: "11@s.whatsapp.net",
    quoted,
    async reply() {},
    async react() {},
  });
  await voiceHandler(
    mkM({ mimetype: "image/webp", async download() { return stickerBuf; } }),
    { conn, bot: {} }
  );
  assert.equal(calls.length, 0, "sticker step must only store pending state");
  await voiceHandler(
    mkM({ mimetype: "audio/mp4", async download() { return Buffer.from("audiodata"); } }),
    { conn, bot: {} }
  );
  assert.equal(calls.length, 1, "native Sticker not called for merge");
  assert.equal(calls[0].params.file, stickerBuf, "merge must pass the pending sticker buffer");
  assert.ok(Buffer.isBuffer(calls[0].params.audio), "merge must pass the audio buffer");
});
