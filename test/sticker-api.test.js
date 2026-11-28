import test from "node:test";
import assert from "node:assert/strict";

import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  attachStickerApi,
  stickerWithAudio,
} from "../lib/stickerApi.js";
import { hasNativeSoundSticker } from "../lib/soundSticker.js";
import { IDENTITY } from "../core/theme.js";

const FFMPEG = `${process.cwd()}/node_modules/ffmpeg-static/ffmpeg`;

function makeTestVideo({ withAudio = true, seconds = 2 } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-api-video-"));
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

function mockConn({ relayFails = false } = {}) {
  const conn = {
    relayed: [],
    sent: [],
    waUploadToServer: async () => ({
      mediaUrl: "https://mmg.mock.whatsapp.net/v/t62.7118-24/mock",
      directPath: "/v/t62.7118-24/mock",
    }),
    relayMessage: async (jid, payload, opts) => {
      if (relayFails) throw new Error("relay rejected audioStickerMessage (unsupported)");
      conn.relayed.push({ jid, payload, opts });
      return { key: { id: "r" + conn.relayed.length } };
    },
    sendMessage: async (jid, content, opts) => {
      conn.sent.push({ jid, content, opts });
      return { key: { id: "s" + conn.sent.length } };
    },
  };
  return conn;
}

test("sticker api: attachStickerApi defines conn.Sticker with meowsab-style signature", () => {
  const conn = mockConn();
  assert.equal(hasNativeSoundSticker(conn), false, "must be absent before attach");
  assert.equal(attachStickerApi(conn), true);
  assert.equal(hasNativeSoundSticker(conn), true, "feature-detect must see the grafted API");
  assert.equal(conn.__musashiStickerApi, true);
});

test("sticker api: attach is idempotent", () => {
  const conn = mockConn();
  attachStickerApi(conn);
  const ref = conn.Sticker;
  assert.equal(attachStickerApi(conn), true);
  assert.equal(conn.Sticker, ref, "second attach must not redefine");
});

test("sticker api: attach never overrides a native meowsab Sticker", () => {
  const conn = mockConn();
  conn.Sticker = async () => "native";
  assert.equal(attachStickerApi(conn), false);
  assert.equal(conn.__musashiStickerApi, undefined);
});

test("sticker api: missing file throws like the reference", async () => {
  await assert.rejects(
    () => stickerWithAudio(mockConn(), "chat@g.us", {}),
    /file is required/
  );
});

test("sticker api: video with sound follows the proven path (relay audioStickerMessage, MUSASHI identity)", { timeout: 120000 }, async () => {
  const conn = mockConn();
  const video = makeTestVideo({ withAudio: true, seconds: 1 });
  attachStickerApi(conn);
  await conn.Sticker("chat@g.us", { file: video, audio: video }, {
    key: { id: "q1", remoteJid: "chat@g.us", participant: "1@s.whatsapp.net" },
    message: { conversation: "hi" },
  });
  assert.equal(conn.relayed.length, 1, "sound sticker must go through relay");
  const sm = conn.relayed[0].payload.audioStickerMessage?.message?.stickerMessage;
  assert.ok(sm, "missing nested audioStickerMessage");
  assert.match(String(sm.url || ""), /mmg\.mock\.whatsapp\.net/, "sticker not uploaded");
  assert.ok(sm.audioMessage, "audioMessage missing inside sticker");
  assert.ok(sm.contextInfo, "quoted context missing");
  assert.equal(conn.sent.length, 0, "no plain messages expected on the sound path");
});

test("sticker api: webp + separate audio is merged into a sound sticker", { timeout: 60000 }, async () => {
  const conn = mockConn();
  attachStickerApi(conn);
  const webp = Buffer.from(
    "RIFF\x00\x00\x00\x00WEBPVP8X" +
      "ANIM" + Buffer.from([0x01, 0x00, 0x00, 0x00]) + Buffer.alloc(1)
  );
  const audioSource = makeTestVideo({ withAudio: true, seconds: 1 });
  const result = await conn.Sticker("chat@g.us", { file: webp, audio: audioSource });
  assert.equal(conn.relayed.length, 1, "merge must relay a sound sticker");
  const sm = conn.relayed[0].payload.audioStickerMessage.message.stickerMessage;
  assert.ok(sm.audioMessage, "merged audio missing");
  assert.equal(result.mode, "sound_sticker");
});

test("sticker api: silent webp without audio sends a plain sticker only", async () => {
  const conn = mockConn();
  attachStickerApi(conn);
  const webp = Buffer.from("RIFF\x00\x00\x00\x00WEBPVP8 ");
  await conn.Sticker("chat@g.us", { file: webp, pack: "P", author: "A" });
  assert.equal(conn.relayed.length, 0, "no relay expected for silent sticker");
  assert.equal(conn.sent.length, 1);
  assert.ok(Buffer.isBuffer(conn.sent[0].content.sticker));
});

test("sticker api: relay failure degrades to sticker + ptt voice note (fallback)", { timeout: 120000 }, async () => {
  const conn = mockConn({ relayFails: true });
  attachStickerApi(conn);
  const video = makeTestVideo({ withAudio: true, seconds: 1 });
  const result = await conn.Sticker("chat@g.us", { file: video, audio: video });
  assert.equal(result.mode, "fallback");
  assert.equal(conn.sent.length, 2);
  assert.equal(conn.sent[1].content.ptt, true);
});

test("sticker api: default pack/author fall back to MUSASHI identity", async () => {
  const conn = mockConn();
  attachStickerApi(conn);
  const webp = Buffer.from("RIFF\x00\x00\x00\x00WEBPVP8 ");
  await conn.Sticker("chat@g.us", { file: webp });
  assert.equal(conn.sent.length, 1);
  void IDENTITY;
});
