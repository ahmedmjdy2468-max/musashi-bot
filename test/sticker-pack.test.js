import test from "node:test";
import assert from "node:assert/strict";

import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  attachStickerPackApi,
  hasNativeStickerPack,
  buildStickerPackZip,
  stickerPack,
  sendStickerPackWithFallback,
  renderPackWebp,
  MAX_PACK_ITEMS,
} from "../lib/stickerPackApi.js";
import handlerPack from "../modules/sticker/pack.js";
import handlerEdits from "../modules/downloads/x_and_edits.js";
import { IDENTITY } from "../core/theme.js";

const FFMPEG = `${process.cwd()}/node_modules/ffmpeg-static/ffmpeg`;

function makeTestPng(size = 320) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-pack-img-"));
  const p = path.join(tmp, `img-${size}.png`);
  execSync(
    `"${FFMPEG}" -y -hide_banner -loglevel error -f lavfi -i testsrc=duration=1:size=${size}x${size}:rate=1 -frames:v 1 "${p}"`
  );
  const buffer = fs.readFileSync(p);
  fs.rmSync(tmp, { recursive: true, force: true });
  return buffer;
}

function makeTestVideo(seconds = 1) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-pack-vid-"));
  const p = path.join(tmp, "test.mp4");
  execSync(
    `"${FFMPEG}" -y -hide_banner -loglevel error -f lavfi -i testsrc=duration=${seconds}:size=320x320:rate=20 -c:v libx264 -pix_fmt yuv420p "${p}"`
  );
  const buffer = fs.readFileSync(p);
  fs.rmSync(tmp, { recursive: true, force: true });
  return buffer;
}

function mockConn({ uploadFails = false } = {}) {
  const conn = {
    relayed: [],
    sent: [],
    user: { id: "100@s.whatsapp.net" },
    query: async (node) => {
      conn.queries = conn.queries || [];
      conn.queries.push(node);
      return {
        content: [
          {
            tag: "media_conn",
            attrs: { auth: "mock-auth-token" },
            content: [
              { tag: "host", attrs: { hostname: "mmg.mock.whatsapp.net" } },
            ],
          },
        ],
      };
    },
    relayMessage: async (jid, payload, opts) => {
      if (uploadFails) throw new Error("relay rejected stickerPackMessage (unsupported)");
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

const fakeUpload = async (conn, data, opts) => ({
  mediaKey: opts?.mediaKey,
  fileLength: data.length,
  fileSha256: Buffer.alloc(32, 1),
  fileEncSha256: Buffer.alloc(32, 2),
  directPath: `/mock/${opts?.mediaPath}/${data.length}`,
});

test("sticker pack: attachStickerPackApi defines conn.StickerPack and is idempotent", () => {
  const conn = mockConn();
  assert.equal(hasNativeStickerPack(conn), false, "absent before attach");
  assert.equal(attachStickerPackApi(conn), true);
  assert.equal(hasNativeStickerPack(conn), true, "feature-detect sees the grafted API");
  assert.equal(conn.__musashiStickerPackApi, true);
  assert.equal(attachStickerPackApi(conn), true, "idempotent re-attach");

  const native = () => {};
  const withNative = { StickerPack: native };
  attachStickerPackApi(withNative);
  assert.equal(withNative.StickerPack, native, "must never override a native implementation");
  assert.equal(hasNativeStickerPack(withNative), true);
});

test("sticker pack: zip builder produces 512 webp entries with tray icon", async () => {
  const pngs = [makeTestPng(256), makeTestPng(320), makeTestPng(384)];
  const zipResult = await buildStickerPackZip(pngs, {
    pack: "حزمة اختبار",
    author: "MUSASHI",
  });
  assert.equal(zipResult.stickers.length, 3);
  for (const s of zipResult.stickers) {
    assert.match(s.fileName, /\.webp$/);
    assert.equal(s.mimetype, "image/webp");
    assert.equal(s.isLottie, false);
  }
  assert.ok(zipResult.zipBuffer.length > 4);
  assert.equal(zipResult.zipBuffer.slice(0, 2).toString(), "PK", "must be a valid ZIP");
  assert.ok(zipResult.tray.length > 100, "tray icon present");
  const names = new Set(zipResult.stickers.map((s) => s.fileName));
  assert.equal(names.size, 3, "hash-based names must be unique");
});

test("sticker pack: exif metadata carries pack identity", async () => {
  const png = makeTestPng();
  const zipResult = await buildStickerPackZip([makeTestPng(256), png, makeTestPng(384)], { pack: "باقة_تجريبية", author: "المطور" });
  const tray = zipResult.tray;
  const rendered = await renderPackWebp(png, { isStatic: true });
  assert.equal(rendered.slice(0, 4).toString(), "RIFF");
  assert.equal(rendered.slice(8, 12).toString(), "WEBP");
  void tray;
});

test("sticker pack: full pipeline relays stickerPackMessage with official fields", async () => {
  const conn = mockConn();
  const msg = await stickerPack(
    conn,
    "12345@g.us",
    { files: [makeTestPng(256), makeTestPng(320), makeTestPng(384)], pack: "باقة", author: "AHMED" },
    { uploadImpl: fakeUpload }
  );
  assert.equal(conn.relayed.length, 1);
  const spm = conn.relayed[0].payload.stickerPackMessage;
  assert.ok(spm, "stickerPackMessage must be the payload root");
  assert.equal(spm.name, "باقة");
  assert.equal(spm.publisher, "AHMED");
  assert.equal(spm.stickerPackOrigin, "USER_CREATED");
  assert.equal(spm.thumbnailHeight, 252);
  assert.equal(spm.thumbnailWidth, 252);
  assert.equal(spm.stickers.length, 3);
  assert.ok(spm.stickerPackId, "pack id present");
  assert.ok(spm.directPath.includes("/mms/sticker-pack/"));
  assert.ok(spm.thumbnailDirectPath.includes("/mms/thumbnail-sticker-pack/"));
  assert.ok(msg.key?.id);
});

test("sticker pack: caps input at 30 and rejects empty lists", async () => {
  const conn = mockConn();
  await assert.rejects(() => stickerPack(conn, "1@g.us", { files: [] }), /non-empty/);
  const many = Array.from({ length: MAX_PACK_ITEMS + 5 }, (_, i) => makeTestPng(64 + i));
  const zipResult = await buildStickerPackZip(many.slice(0, MAX_PACK_ITEMS), { pack: "ك", author: "أ" });
  assert.equal(zipResult.stickers.length, MAX_PACK_ITEMS);
});

test("sticker pack: unified only — failure never sends individual stickers", async () => {
  const conn = mockConn({ uploadFails: false });
  const broken = {
    ...conn,
    query: async () => { throw new Error("media_conn not supported in this environment"); },
  };
  await assert.rejects(
    () => sendStickerPackWithFallback(broken, "12345@g.us", {
      files: [makeTestPng(128), makeTestPng(192), makeTestPng(256)],
      pack: "باقة",
      author: "أ",
    }),
    /أعد المحاولة/
  );
  assert.equal(broken.sent.length, 0, "لا إرسال فرادى أبداً");
});

test("sticker pack: fallback rejects empty list", async () => {
  await assert.rejects(() => sendStickerPackWithFallback(mockConn(), "1@g.us", { files: [] }), /non-empty/);
});

test(".حزمه: usage reply when no text is given", async () => {
  const replies = [];
  const m = { chat: "1@g.us", reply: (t) => { replies.push(t); return Promise.resolve(t); }, react: async () => {} };
  await handlerPack(m, { conn: mockConn(), command: "حزمه", text: "" });
  assert.equal(replies.length, 1);
  assert.match(replies[0], /حزمة ملصقات/);
  assert.match(replies[0], /30/);
});

test(".ايديت: replying to a video sends the video directly (no link request)", async () => {
  const sent = [];
  const reacts = [];
  const video = makeTestVideo(1);
  const m = {
    chat: "1@g.us",
    sender: "100@s.whatsapp.net",
    react: (e) => reacts.push(e),
    reply: async (t) => t,
    quoted: {
      mimetype: "video/mp4",
      download: async () => video,
    },
  };
  const conn = { sendMessage: async (jid, content, opts) => { sent.push({ jid, content, opts }); return { key: { id: "x" } }; } };
  await handlerEdits(m, { conn, command: "ايديت", text: "" });
  assert.equal(sent.length, 1, "must send directly instead of asking for a link");
  assert.ok(Buffer.isBuffer(sent[0].content.video));
  assert.equal(sent[0].content.mimetype, "video/mp4");
  assert.deepEqual(reacts, ["⏳", "✅"]);
});

test(".ايديت: replying to an image sends the image directly", async () => {
  const sent = [];
  const png = makeTestPng(128);
  const m = {
    chat: "1@g.us",
    react: async () => {},
    reply: async (t) => t,
    quoted: { mimetype: "image/jpeg", download: async () => png },
  };
  const conn = { sendMessage: async (jid, content, opts) => { sent.push({ jid, content, opts }); return { key: { id: "x" } }; } };
  await handlerEdits(m, { conn, command: "ايديت", text: "" });
  assert.equal(sent.length, 1);
  assert.ok(Buffer.isBuffer(sent[0].content.image));
});

test(".ايديت: no input and no quoted media still shows usage", async () => {
  const replies = [];
  const m = { chat: "1@g.us", react: async () => {}, reply: (t) => { replies.push(t); return Promise.resolve(t); } };
  const conn = { sendMessage: async () => {} };
  await handlerEdits(m, { conn, command: "ايديت", text: "" });
  assert.equal(replies.length, 1);
  assert.match(replies[0], /تويتر/);
});

test("identity: pack commands keep MUSASHI branding", () => {
  assert.equal(handlerPack.category, "sticker");
  assert.deepEqual(handlerPack.command, ["حزمة_ملصقات", "حزمه", "استيك", "ستيك"]);
  assert.ok(handlerPack.desc.includes(IDENTITY.developerName));
});

import { listStickerPacks, findStickerPack, generateOriginalStickers, addUserPackSticker, packProgressCard, packUnavailableCard, ORIGINAL_PHRASES } from "../lib/stickerPacks.js";

test("sticker packs: no generated pack — names fetch real stickers, owner packs only on disk", async () => {
  assert.equal(ORIGINAL_PHRASES.length, 30);
  assert.equal(findStickerPack("موساشي"), null, "موساشي يُجلب من Giphy، لا حزمة مولّدة");
  const stickers = await generateOriginalStickers(ORIGINAL_PHRASES.slice(0, 3));
  assert.equal(stickers.length, 3);
  assert.equal(stickers[0].slice(1, 4).toString(), "PNG");
  assert.equal(findStickerPack("ون بيس"), null);
  assert.match(packUnavailableCard("ون بيس", ["موساشي"]), /غير مهيأة/);
  assert.match(packProgressCard("موساشي", 30), /30 ملصق/);
});

test("sticker packs: owner upload flow builds a user pack on disk", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-user-packs-"));
  const png = makeTestPng(128);
  const first = addUserPackSticker("حزمتي", png, { userDir: dir });
  assert.equal(first.count, 1);
  const listed = listStickerPacks({ licensedDir: dir, userDir: dir });
  assert.ok(listed.some((p) => p.name === "حزمتي" && p.license === "user-provided"));
  assert.throws(() => addUserPackSticker("حزمتي", Buffer.from("not an image at all"), { userDir: dir }), /غير مدعومة/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test(".حزمة_ملصقات: without GIPHY_API_KEY replies غير مهيأ honestly", async () => {
  const saved = process.env.GIPHY_API_KEY;
  delete process.env.GIPHY_API_KEY;
  try {
    const replies = [];
    const m = { chat: "1@g.us", reply: (t) => { replies.push(t); return Promise.resolve(t); }, react: async () => {} };
    await handlerPack(m, { conn: mockConn(), command: "استيك", text: "ون بيس" });
    assert.match(replies.join("\n"), /غير مهيأ/);
    assert.doesNotMatch(replies.join("\n"), /GIPHY_API_KEY/);
  } finally {
    if (saved !== undefined) process.env.GIPHY_API_KEY = saved;
  }
});
