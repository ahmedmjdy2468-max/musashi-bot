import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import eye from "../modules/games/eye.js";

test("eye game refuses to start without a licensed image and does not fetch fan art", async () => {
  const src = fs.readFileSync(new URL("../modules/games/eye.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /raw\.githubusercontent\.com/);
  assert.doesNotMatch(src, /postimg\.cc/);
  assert.doesNotMatch(src, /FALLBACK_EYES/);

  const sent = [];
  const m = {
    chat: "eye@g.us",
    sender: "1@s.whatsapp.net",
    reply: async (text) => { sent.push(text); },
  };
  const conn = { sendMessage: async (_jid, payload) => { sent.push(payload); return { key: { id: "e" } }; } };
  global.gameEye = {};
  await eye(m, { conn, bot: {} });
  const blob = JSON.stringify(sent);
  assert.match(blob, /صورة مرخّصة/);
  assert.match(blob, /لم تبدأ الجولة/);
  assert.equal(global.gameEye["eye@g.us"]?.current, undefined);
});
