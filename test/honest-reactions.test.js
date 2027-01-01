import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import reactions from "../modules/games/reactions.js";
import showcase from "../modules/games/showcase.js";

function fake() {
  const replies = [];
  const sent = [];
  const m = {
    chat: "react@g.us",
    sender: "966501234567@s.whatsapp.net",
    mentionedJid: ["966509876543@s.whatsapp.net"],
    reply: async (t) => { replies.push(String(t)); },
    react: async () => {},
  };
  const conn = {
    sendMessage: async (...args) => { sent.push(args); },
  };
  return { m, conn, replies, sent };
}

async function withoutFetch(fn) {
  let called = 0;
  const original = global.fetch;
  global.fetch = async () => {
    called += 1;
    throw new Error("should not fetch");
  };
  try {
    await fn();
    return called;
  } finally {
    global.fetch = original;
  }
}

test("حضن يرسل تفاعلاً نصياً بلا جلب GIF", async () => {
  const { m, conn, replies, sent } = fake();
  const called = await withoutFetch(() => reactions(m, { conn, command: "حضن" }));
  const out = [...replies, ...sent.map((args) => String(args[1]?.text || args[1]?.caption || ""))].join("\n");
  assert.equal(called, 0);
  assert.match(out, /حضن|عناق|تفاعل/);
  assert.doesNotMatch(out, /https?:\/\//);
  assert.equal(sent[0]?.[1]?.video, undefined);
});

test("صورة_انمي لا تجلب من واجهة غير رسمية", async () => {
  const prevGames = process.env.GAMES_URL;
  process.env.GAMES_URL = "https://musashi.example";
  const { m, conn, replies, sent } = fake();
  try {
    const called = await withoutFetch(() =>
      showcase(m, { conn, bot: {}, command: "صورة_انمي", text: "", args: [] }),
    );
    const out = [...replies, ...sent.map((args) => String(args[1]?.text || ""))].join("\n");
    assert.equal(called, 0);
    assert.match(out, /غير رسمية|موساشي أنمي|الزر الأخضر|زر CTA/);
    assert.doesNotMatch(out, /https?:\/\//);
    assert.doesNotMatch(out, /waifu\.pics|nekos\.best/);
  } finally {
    if (prevGames === undefined) delete process.env.GAMES_URL;
    else process.env.GAMES_URL = prevGames;
  }
});

test("ملفات التفاعل والصورة لا تستدعي المصادر غير الرسمية", () => {
  const reactionsSrc = readFileSync(new URL("../modules/games/reactions.js", import.meta.url), "utf8");
  const showcaseSrc = readFileSync(new URL("../modules/games/showcase.js", import.meta.url), "utf8");
  assert.doesNotMatch(reactionsSrc, /otakugifs|nekos\.best|axios/);
  assert.doesNotMatch(showcaseSrc, /waifu\.pics|nekos\.best/);
});
