import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { searchTiktokVideos, officialTiktokSearchUrl } from "../modules/search/tiktok.js";
import handler from "../modules/downloads/x_and_edits.js";
import pinterest, { officialPinterestSearchUrl } from "../modules/search/Pinterest.js";

function makeM({ quoted = null } = {}) {
  const state = { replies: [], reacts: [] };
  const m = {
    chat: "1@g.us",
    sender: "100@s.whatsapp.net",
    quoted,
    react: (e) => state.reacts.push(e),
    reply: (t) => {
      state.replies.push(t);
      return Promise.resolve(t);
    },
  };
  return { m, state };
}

function makeConn() {
  const conn = { sent: [] };
  conn.sendMessage = async (jid, content, opts) => {
    conn.sent.push({ jid, content, opts });
    return { key: { id: "s" + conn.sent.length } };
  };
  return conn;
}

test("edit search: no text and no quoted media shows usage", async () => {
  const { m, state } = makeM();
  await handler(m, { conn: makeConn(), command: "ايديت", text: "" });
  assert.equal(state.replies.length, 1);
  assert.match(state.replies[0], /تويتر/);
  assert.match(state.replies[0], /تيك توك الرسمي/);
});

test("edit search: keyword opens official TikTok search and does not fetch", async () => {
  const { m, state } = makeM();
  const conn = makeConn();
  let called = 0;
  const original = global.fetch;
  global.fetch = async () => {
    called += 1;
    throw new Error("should not fetch");
  };
  try {
    await handler(m, { conn, command: "ايديت", text: "تانجيرو 2" });
  } finally {
    global.fetch = original;
  }
  const out = [...state.replies, ...conn.sent.map((item) => JSON.stringify(item))].join("\n");
  assert.equal(called, 0);
  assert.match(out, /تيك توك الرسمي/);
  assert.doesNotMatch(out, /https?:\/\//);
  assert.doesNotMatch(out, /nexray|emam-api/i);
  assert.deepEqual(state.reacts, ["⏳", "✅"]);
});

test("edit search: unofficial video search returns no invented hits", async () => {
  let called = 0;
  const original = global.fetch;
  global.fetch = async () => {
    called += 1;
    throw new Error("should not fetch");
  };
  try {
    const list = await searchTiktokVideos("زورو edit", 99);
    assert.deepEqual(list, []);
    assert.equal(called, 0);
  } finally {
    global.fetch = original;
  }
});

test("edit search: http non-twitter link still rejected", async () => {
  const { m, state } = makeM();
  await handler(m, { conn: makeConn(), command: "ايديت", text: "https://example.com/video" });
  assert.equal(state.replies.length, 1);
  assert.match(state.replies[0], /تويتر/);
});

test("official TikTok and Pinterest search URLs stay on the official hosts", () => {
  assert.match(officialTiktokSearchUrl("تانجيرو edit"), /^https:\/\/www\.tiktok\.com\/search\?q=/);
  assert.match(officialPinterestSearchUrl("خلفيات ساموراي"), /^https:\/\/www\.pinterest\.com\/search\/pins\/\?q=/);
  assert.doesNotMatch(officialTiktokSearchUrl("x"), /nexray|emam-api/i);
  assert.doesNotMatch(officialPinterestSearchUrl("x"), /siputzx|nexray|wallhaven/i);
});

test("Pinterest command does not fetch third-party APIs or print a raw link", async () => {
  const { m, state } = makeM();
  const conn = makeConn();
  let called = 0;
  const original = global.fetch;
  global.fetch = async () => {
    called += 1;
    throw new Error("should not fetch");
  };
  try {
    await pinterest(m, { conn, command: "بينترست", text: "خلفيات ساموراي" });
  } finally {
    global.fetch = original;
  }
  const out = [...state.replies, ...conn.sent.map((item) => JSON.stringify(item))].join("\n");
  assert.equal(called, 0);
  assert.match(out, /بينترست الرسمي/);
  assert.doesNotMatch(out, /https?:\/\//);
  const src = readFileSync(new URL("../modules/search/Pinterest.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /siputzx|nexray|wallhaven|wikimedia/i);
});
