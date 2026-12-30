import test from "node:test";
import assert from "node:assert/strict";
import handler, { DIRECT_GAMES, resetDirectGames } from "../modules/games/directGames.js";

function fake() {
  const sent = [];
  const conn = {
    sendMessage: async (jid, payload) => { sent.push({ jid, payload }); return { key: { id: `m${sent.length}` } }; },
  };
  const m = {
    chat: "123@g.us", sender: "111@s.whatsapp.net",
    reply: async (text) => { sent.push({ text }); return { key: { id: "r" } }; },
  };
  return { sent, conn, m };
}

test("direct games: menu lists four distinct games with text fallback", async () => {
  resetDirectGames();
  const { sent, conn, m } = fake();
  await handler(m, { command: "العاب_مباشرة", conn });
  assert.equal(DIRECT_GAMES.length, 4);
  assert.match(JSON.stringify(sent), /كنز_الأبواب/);
});

test("direct games: doors, dice, arrow and vote work by text commands", async () => {
  resetDirectGames();
  const { sent, conn, m } = fake();
  const rng = () => 0; // trap/answer/bot are deterministic
  await handler(m, { command: "كنز_الأبواب", args: [], conn, rng });
  await handler(m, { command: "كنز_الأبواب", args: ["2"], conn, rng });
  await handler(m, { command: "مبارزة_النرد", args: [], conn, rng });
  await handler(m, { command: "مبارزة_النرد", args: ["رمي"], conn, rng });
  await handler(m, { command: "اتجاه_السهم", args: [], conn, rng });
  await handler(m, { command: "اتجاه_السهم", args: ["يمين"], conn, rng });
  await handler(m, { command: "تصويت_الكنز", args: [], conn, rng });
  for (const sender of ["1@s.whatsapp.net", "2@s.whatsapp.net", "3@s.whatsapp.net"]) {
    await handler({ ...m, sender }, { command: "تصويت_الكنز", args: ["1"], conn, rng });
  }
  assert.match(JSON.stringify(sent), /poll|تصويت_الكنز/);
  assert.match(JSON.stringify(sent), /وجدت الكنز|السلسلة|مجموعك/);
});
