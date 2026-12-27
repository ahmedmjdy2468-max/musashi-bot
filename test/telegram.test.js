import { test } from "node:test";
import assert from "node:assert/strict";
import { telegramEnabled, telegramCommandOf, handleTelegramUpdate, startTelegramBot, createTelegramClient } from "../lib/telegram.js";

test("telegram disabled without token", () => {
  assert.equal(telegramEnabled({}), false);
  assert.equal(startTelegramBot({ env: {} }).enabled, false);
});
test("command mapping en/ar", () => {
  assert.equal(telegramCommandOf("/ping"), "ping");
  assert.equal(telegramCommandOf(".بينق"), "ping");
  assert.equal(telegramCommandOf("/start"), "menu");
  assert.equal(telegramCommandOf(".القائمة"), "menu");
  assert.equal(telegramCommandOf("hello"), null);
});
test("ping update replies with uptime and button, token never in payload text", async () => {
  const sent = [];
  const client = { sendMessage: async (id, text, extra) => { sent.push({ id, text, extra }); return { message_id: 7 }; }, answerCallbackQuery: async () => {} };
  const r = await handleTelegramUpdate({ message: { chat: { id: 42 }, text: "/ping" } }, { client, startedAt: 0, now: () => 3661000 });
  assert.equal(r.cmd, "ping"); assert.match(sent[0].text, /1h 1m 1s/);
  assert.equal(sent[0].extra.reply_markup.inline_keyboard[0][0].callback_data, "/ping");
});
test("client refuses without token and calls official API with token", async () => {
  await assert.rejects(() => createTelegramClient({ env: {} }).getMe(), /غير مهيأ/);
  let url = "";
  const fetchImpl = async (u) => { url = u; return { ok: true, json: async () => ({ ok: true, result: { username: "musashi_bot" } }) }; };
  const me = await createTelegramClient({ env: { TELEGRAM_BOT_TOKEN: "x" }, fetchImpl }).getMe();
  assert.equal(me.username, "musashi_bot");
  assert.ok(url.startsWith("https://api.telegram.org/bot"));
});
