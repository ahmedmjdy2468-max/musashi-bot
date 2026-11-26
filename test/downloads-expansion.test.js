import test from "node:test";
import assert from "node:assert/strict";

import mangaHandler from "../modules/downloads/manga.js";
import apkHandler from "../modules/downloads/apk.js";
import redditHandler from "../modules/downloads/reddit.js";

function fakeContext(text, args) {
  const replies = [];
  const reactions = [];
  const sent = [];
  const m = {
    chat: "down-test@g.us",
    quoted: null,
    async reply(t) {
      replies.push(String(t));
    },
    async react(r) {
      reactions.push(String(r));
    },
  };
  const conn = {
    async sendMessage(...sendArgs) {
      sent.push(sendArgs);
    },
  };
  return { m, conn, replies, reactions, sent };
}

test("manga, apk and reddit commands are registered with Arabic-only names", () => {
  for (const [name, handler, expected] of [
    ["manga", mangaHandler, ["مانجا", "فصول"]],
    ["apk", apkHandler, ["تطبيق", "ترايد", "تطبيقات"]],
    ["reddit", redditHandler, ["رديت"]],
  ]) {
    assert.ok(Array.isArray(handler.command) && handler.command.length >= expected.length, name);
    for (const cmd of handler.command) {
      assert.doesNotMatch(cmd, /[a-z]/i, `${name}: ${cmd}`);
    }
    assert.ok(handler.category, name);
    assert.ok(handler.desc, name);
  }
  assert.equal(mangaHandler.category, "downloads");
  assert.equal(apkHandler.category, "downloads");
  assert.equal(redditHandler.category, "downloads");
});

test("manga command guides the user when called without input", async () => {
  const { m, replies } = fakeContext();
  await mangaHandler(m, { conn: { async sendMessage() {} }, command: "مانجا", args: [], text: "" });
  assert.equal(replies.length, 1);
  assert.match(replies[0], /مانجا/u);
  assert.match(replies[0], /فصول/u);
});

test("manga search returns real results from MangaDex", async () => {
  const { m, conn, sent, replies } = fakeContext();
  await mangaHandler(m, { conn, command: "مانجا", args: ["one", "piece"], text: "one piece" });
  assert.equal(replies.length, 0, "يجب إرسال النتيجة كصورة/رسالة واتساب وليس كرد نصي خطأ");
  assert.ok(sent.length >= 1);
  const payload = sent[0][1];
  assert.ok(payload.image || payload.caption);
  if (payload.caption) assert.match(payload.caption, /one piece|نتائج|مانجا/u);
}, { timeout: 45000 });

test("manga chapter fetch rejects malformed input with guidance", async () => {
  const { m, replies } = fakeContext();
  await mangaHandler(m, { conn: { async sendMessage() {} }, command: "فصول", args: ["onlyname"], text: "onlyname" });
  assert.equal(replies.length, 1);
  assert.match(replies[0], /فصول/u);
});

test("apk command guides the user when called without input", async () => {
  const { m, replies } = fakeContext();
  await apkHandler(m, { command: "تطبيق", args: [], text: "" });
  assert.equal(replies.length, 1);
  assert.match(replies[0], /تطبيق/u);
});

test("apk search returns real app results with download links", async () => {
  const { m, replies } = fakeContext();
  await apkHandler(m, { command: "تطبيق", args: ["telegram"], text: "telegram" });
  assert.equal(replies.length, 1);
  assert.match(replies[0], /apkcombo\.com/u);
  assert.match(replies[0], /\/download/u);
}, { timeout: 45000 });

test("reddit command guides the user when called without input", async () => {
  const { m, replies } = fakeContext();
  await redditHandler(m, { conn: { async sendMessage() {} }, text: "" });
  assert.equal(replies.length, 1);
  assert.match(replies[0], /رديت/u);
});

test("reddit subreddit fetch lists real recent posts", async () => {
  const { m, replies } = fakeContext();
  await redditHandler(m, { conn: { async sendMessage() {} }, text: "whatsapp" });
  assert.equal(replies.length, 1);
  assert.match(replies[0], /r\/whatsapp/u);
  assert.match(replies[0], /reddit\.com/u);
}, { timeout: 45000 });

test("anime ranking still exposes its Arabic commands", async () => {
  const { default: ranking } = await import("../modules/search/anime_ranking.js");
  assert.deepEqual(ranking.command, ["توب_انمي", "افضل_انمي", "توب_مانجا", "افضل_مانجا"]);
  assert.equal(ranking.category, "search");
});
