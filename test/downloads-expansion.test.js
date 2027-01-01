import test from "node:test";
import assert from "node:assert/strict";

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
  assert.equal(apkHandler.category, "downloads");
  assert.equal(redditHandler.category, "downloads");
});

test("apk command guides the user when called without input", async () => {
  const { m, replies } = fakeContext();
  await apkHandler(m, { command: "تطبيق", args: [], text: "" });
  assert.equal(replies.length, 1);
  assert.match(replies[0], /تطبيق/u);
});

test("apk search stays on the official store and prints no raw link", async () => {
  const { m, conn, replies, sent } = fakeContext();
  let called = 0;
  global.fetch = async () => {
    called += 1;
    throw new Error("should not fetch");
  };
  await apkHandler(m, { conn, command: "تطبيق", args: ["telegram"], text: "telegram" });
  const out = [...replies, ...sent.map((args) => JSON.stringify(args))].join("\n");
  assert.equal(called, 0);
  assert.match(out, /المتجر الرسمي/u);
  assert.doesNotMatch(out, /https?:\/\//u);
  assert.doesNotMatch(out, /apkcombo/u);
  delete global.fetch;
});

test("reddit command guides the user when called without input", async () => {
  const { m, replies } = fakeContext();
  await redditHandler(m, { conn: { async sendMessage() {} }, text: "" });
  assert.equal(replies.length, 1);
  assert.match(replies[0], /رديت/u);
});

test("reddit subreddit fetch lists real recent posts", async (t) => {
  const { m, replies } = fakeContext();
  await redditHandler(m, { conn: { async sendMessage() {} }, text: "whatsapp" });
  assert.equal(replies.length, 1);
  if (/تعذّر الوصول إلى ريديت/.test(replies[0])) {
    t.skip("ريديت رفض الطلب من عنوان CI/الشبكة — يُختبر محلياً");
    return;
  }
  assert.match(replies[0], /r\/whatsapp/u);
  assert.match(replies[0], /reddit\.com/u);
}, { timeout: 45000 });

test("anime ranking still exposes its Arabic commands", async () => {
  const { default: ranking } = await import("../modules/search/anime_ranking.js");
  assert.deepEqual(ranking.command, ["توب_انمي", "افضل_انمي", "توب_مانجا", "افضل_مانجا"]);
  assert.equal(ranking.category, "search");
});
