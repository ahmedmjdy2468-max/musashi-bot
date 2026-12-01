import test from "node:test";
import assert from "node:assert/strict";

import stickerHandler from "../modules/sticker/s.js";
import toVideoHandler from "../modules/tools/tovideo.js";
import toImageHandler from "../modules/tools/toimage.js";
import toGifHandler from "../modules/tools/togif.js";
import { getCommandDoc } from "../core/commandDocs.js";
import { CATEGORIES } from "../modules/system/menu.js";

test("sticker command guides user when called without quoted media and handles media cleanly", async () => {
  const replies = [];
  const sent = [];
  const conn = { async sendMessage(...args) { sent.push(args); } };

  // بدون رد على وسائط: يعرض رسالة إرشادية واضحة دون خطأ
  await stickerHandler(
    { chat: "sticker-test@g.us", quoted: null, async reply(t) { replies.push(String(t)); } },
    { conn, bot: { config: { info: { copyright: { pack: "MUSASHI", author: "Test" } } } } }
  );
  assert.equal(replies.length, 1);
  assert.match(replies[0], /رد على \*?صورة\*? أو \*?فيديو\*?/u);

  // إذا كانت مكتبة sharp متوفرة في البيئة، نختبر إنشاء ملصق WebP فعلياً
  let sharp = null;
  try {
    const mod = await import("sharp");
    sharp = mod.default || mod;
  } catch {}

  if (sharp) {
    const png = await sharp({
      create: { width: 64, height: 64, channels: 3, background: "#663399" },
    }).png().toBuffer();

    const m = {
      chat: "sticker-test@g.us",
      quoted: { mimetype: "image/png", async download() { return png; } },
      async reply(t) { replies.push(String(t)); },
    };
    await stickerHandler(m, {
      conn,
      bot: { config: { info: { copyright: { pack: "MUSASHI", author: "Test" } } } },
    });
    assert.equal(sent.length, 1);
    assert.ok(Buffer.isBuffer(sent[0][1].sticker));
    assert.ok(sent[0][1].sticker.length > 0);
  }
});

test("media conversion commands (tovideo, toimage, togif) validate inputs and limits safely", async () => {
  const replies = [];
  const sent = [];
  const conn = { async sendMessage(...args) { sent.push(args); } };

  // tovideo يرفض الوسائط غير WebP برسالة عربية واضحة
  await toVideoHandler(
    { chat: "c@g.us", quoted: { mimetype: "image/jpeg" }, async reply(t) { replies.push(String(t)); } },
    { conn }
  );
  assert.match(replies.at(-1), /ليست ملصقاً/u);

  // togif يرفض غير الفيديو ويرفض الفيديوهات الأكبر من 25MB
  await toGifHandler(
    { chat: "c@g.us", quoted: { mimetype: "image/png" }, async reply(t) { replies.push(String(t)); } },
    { conn }
  );
  assert.match(replies.at(-1), /الفيديو فقط/u);

  await toGifHandler(
    {
      chat: "c@g.us",
      quoted: { mimetype: "video/mp4", async download() { return Buffer.alloc(26 * 1024 * 1024); } },
      async reply(t) { replies.push(String(t)); },
    },
    { conn }
  );
  assert.match(replies.at(-1), /25 ميجابايت/u);

  // toimage يعيد الصورة المقتبسة عبر conn.sendMessage
  const fakeBuf = Buffer.from("fake-webp-bytes");
  await toImageHandler(
    { chat: "c@g.us", quoted: { async download() { return fakeBuf; } }, async reply(t) { replies.push(String(t)); } },
    { conn }
  );
  assert.equal(sent.length, 1);
  assert.equal(sent[0][1].image, fakeBuf);
});

test("sticker-to-video is placed under sticker category and has transparent Arabic commandDocs", () => {
  assert.equal(toVideoHandler.category, "sticker");
  assert.ok(CATEGORIES.some((c) => c.key === "sticker"));
  const doc = getCommandDoc("ملصق_إلى_فيديو");
  assert.ok(doc.length > 15 && !doc.startsWith("تنفيذ أمر"));
  assert.match(doc, /ملصق|فيديو/u);
});
