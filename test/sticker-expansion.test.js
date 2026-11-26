import test from "node:test";
import assert from "node:assert/strict";

import emojiHandler from "../modules/sticker/emoji_sticker.js";
import telegramHandler from "../modules/sticker/telegram_pack.js";
import rightsHandler from "../modules/sticker/h.js";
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
  assert.ok(rightsHandler.command.includes("استيك"));
  assert.ok(rightsHandler.command.includes("استيكرلي"));
  assert.equal(rightsHandler.category, "sticker");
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
  assert.match(replies[1], /TELEGRAM_BOT_TOKEN/);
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
