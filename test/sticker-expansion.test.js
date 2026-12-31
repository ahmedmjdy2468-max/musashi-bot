import test from "node:test";
import assert from "node:assert/strict";

import emojiHandler from "../modules/sticker/emoji_sticker.js";
import telegramHandler from "../modules/sticker/telegram_pack.js";
import rightsHandler from "../modules/sticker/h.js";
import searchHandler from "../modules/sticker/search_sticker.js";
import spremHandler from "../modules/sticker/sprem.js";
import voiceHandler from "../modules/sticker/voicenote.js";
import textmaker, { renderBratVideo } from "../modules/sticker/textmaker.js";
import { getCommandDoc } from "../core/commandDocs.js";
import { DEVELOPER } from "../core/theme.js";

test("sticker expansion: registration, Arabic-only names, categories", () => {
  const cases = [
    [emojiHandler, ["ايموجي", "ايموجي_ملصق"]],
    [telegramHandler, ["حزمة_تيلي", "حزمه_تيلي", "حزمة_متحركة"]],
  ];
  for (const [handler, expected] of cases) {
    assert.ok(Array.isArray(handler.command) && handler.command.length >= expected.length);
    for (const cmd of handler.command) assert.doesNotMatch(cmd, /[a-z]/i);
    assert.equal(handler.category, "sticker");
    assert.ok(handler.desc);
  }
  assert.equal(rightsHandler.category, "sticker");

  assert.ok(!searchHandler.command.includes("استيك"), "استيك صار أمر حزمة الملصقات");
  assert.ok(searchHandler.command.includes("استيكرلي"));
  assert.equal(searchHandler.category, "sticker");

  assert.deepEqual(spremHandler.command, ["سبريم"]);
  assert.equal(spremHandler.category, "sticker");

  assert.ok(voiceHandler.command.includes("صوتي"));
  assert.equal(voiceHandler.category, "voices");

  assert.ok(textmaker.command.includes("برات_فيديو"));
  assert.equal(typeof renderBratVideo, "function");
});

test("sticker expansion: guidance replies use spark style with credits", async () => {
  const replies = [];
  const m = { reply: async (t) => replies.push(t), react: async () => {} };
  await emojiHandler(m, { command: "ايموجي", text: "" });
  await telegramHandler(m, { command: "حزمة_تيلي", text: "cats" });
  assert.equal(replies.length, 2);
  for (const r of replies) {
    assert.match(r, /✧❖✧❖✧❖✧❖/);
    assert.match(r, new RegExp(`BY \\| ${DEVELOPER.name}`));
  }
  assert.match(replies[1], /غير مهيأة|إعداد الحزم/);
  assert.doesNotMatch(replies[1], /TELEGRAM_BOT_TOKEN/);
});

test("sticker expansion: emoji rejection and command docs", async () => {
  const replies = [];
  const m = { reply: async (t) => replies.push(t), react: async () => {} };
  await emojiHandler(m, { command: "ايموجي", text: "هذا نص طويل جداً وليس إيموجي" });
  assert.equal(replies.length, 1);
  assert.match(replies[0], /إيموجي واحد/u);

  assert.ok(getCommandDoc("ايموجي").length > 20);
  assert.ok(getCommandDoc("حزمة_تيلي").length > 20);
  assert.ok(getCommandDoc("استيك").length > 20);
});

test("sticker expansion: live search via Giphy returns sticker url", { timeout: 45000 , skip: (process.env.CI || !process.env.GIPHY_API_KEY) ? 'live Giphy test — needs GIPHY_API_KEY, skipped in CI' : false}, async () => {
  const mod = await import("../modules/sticker/search_sticker.js");
  assert.ok(mod.default.command.includes("استيكرلي"));
  const res = await fetch(
    `https://api.giphy.com/v1/stickers/search?api_key=${encodeURIComponent(process.env.GIPHY_API_KEY)}&q=goku&limit=3&rating=pg-13`,
    { signal: AbortSignal.timeout(40000) }
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(Array.isArray(data.data) && data.data.length >= 1);
  assert.ok(data.data[0]?.images?.original?.url);
});

test("sticker expansion: emoji -> webp sticker end to end", { timeout: 45000 , skip: process.env.CI ? 'live network test — skipped in CI' : false}, async () => {
  const { createSticker } = await import("../core/utils.js");
  const { IDENTITY } = await import("../core/theme.js");
  const sharp = (await import("sharp")).default;
  const r = await fetch("https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/1f600.svg", {
    signal: AbortSignal.timeout(40000),
  });
  assert.equal(r.status, 200);
  const svg = Buffer.from(await r.arrayBuffer());
  const png = await sharp(svg).resize(512, 512, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const sticker = await createSticker(png, { pack: IDENTITY.botName, author: IDENTITY.developerName, mime: "image/png" });
  assert.ok(sticker.length > 1000);
});
