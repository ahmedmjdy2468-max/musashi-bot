import test from "node:test";
import assert from "node:assert/strict";

import { searchTiktokVideos } from "../modules/search/tiktok.js";
import handler from "../modules/downloads/x_and_edits.js";
import { setSafeDownloadLookupForTests } from "../lib/downloads/safeDownload.js";

const NEXRAY_URL = (q) => `https://api.nexray.web.id/search/tiktok?q=${encodeURIComponent(q)}`;

function fakeApiHit(i, query) {
  return {
    data: `https://mock.cdn/v${i}.mp4`,
    title: `${query} edit #tanjiro #demonslayer`,
    author: { nickname: `editor_${i}` },
    duration: 13,
    stats: { views: 1000 + i, likes: 100 + i },
  };
}

function streamResponse(buffer, contentType = "video/mp4") {
  return {
    ok: true,
    status: 200,
    headers: { get: (k) => (String(k).toLowerCase() === "content-type" ? contentType : null) },
    body: new Blob([buffer]).stream(),
  };
}

function installFetchMock(t, { apiHits = [], videoBuffer = Buffer.alloc(2048, 7) } = {}) {
  const calls = [];
  const realFetch = global.fetch;
  // safeDownload يفحص DNS قبل fetch (حماية SSRF): المضيف الوهمي mock.cdn
  // لا وجود له في DNS الحقيقي، فنحقن محلّلاً يعيد عنواناً عاماً للاختبار.
  setSafeDownloadLookupForTests(async () => [{ address: "93.184.216.34", family: 4 }]);
  t.after(() => {
    global.fetch = realFetch;
    setSafeDownloadLookupForTests(null);
  });
  global.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).startsWith("https://api.nexray.web.id/search/tiktok")) {
      return new Response(JSON.stringify({ result: apiHits }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (String(url).startsWith("https://mock.cdn/")) {
      return streamResponse(videoBuffer);
    }
    throw new Error(`unexpected fetch: ${url}`);
  };
  return calls;
}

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
  assert.match(state.replies[0], /ايدات|ايدت/);
});

test("edit search: keyword with count searches tiktok and sends N videos", async (t) => {
  installFetchMock(t, {
    apiHits: [fakeApiHit(1, "تانجيرو"), fakeApiHit(2, "تانجيرو"), fakeApiHit(3, "تانجيرو")],
  });
  const { m, state } = makeM();
  const conn = makeConn();
  await handler(m, { conn, command: "ايديت", text: "تانجيرو 2" });

  assert.equal(state.replies.length, 0);
  assert.equal(conn.sent.length, 2);
  assert.ok(Buffer.isBuffer(conn.sent[0].content.video));
  assert.match(conn.sent[0].content.caption, /ايدت تانجيرو/);
  assert.match(conn.sent[0].content.caption, /BY \| AHMED MAGDI/);
  assert.deepEqual(state.reacts, ["⏳", "✅"]);
});

test("edit search: count is capped at 10 and deduplicated", async () => {
  const hits = Array.from({ length: 15 }, (_, i) => fakeApiHit(i % 5, "زورو"));
  const list = await searchTiktokVideos("زورو edit", 99);
  assert.ok(list.length <= 10);
  const urls = new Set(hits.map((h) => h.data));
  assert.ok(urls.size < hits.length);
});

test("edit search: no results replies with a friendly message", async (t) => {
  installFetchMock(t, { apiHits: [] });
  const { m, state } = makeM();
  await handler(m, { conn: makeConn(), command: "ايديت", text: "شخصية_غير_موجودة" });
  assert.equal(state.replies.length, 1);
  assert.match(state.replies[0], /لم أجد ايدات/);
  assert.deepEqual(state.reacts, ["⏳", "❌"]);
});

test("edit search: http non-twitter link still rejected", async () => {
  const { m, state } = makeM();
  await handler(m, { conn: makeConn(), command: "ايديت", text: "https://example.com/video" });
  assert.equal(state.replies.length, 1);
  assert.match(state.replies[0], /تويتر/);
});

test("edit search: searchTiktokVideos falls back to plain query when edit yields nothing", async (t) => {
  installFetchMock(t, {
    apiHits: [fakeApiHit(9, "لوفي")],
  });
  const hits = await searchTiktokVideos("لوفي edit", 3);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].videoUrl, "https://mock.cdn/v9.mp4");
});
