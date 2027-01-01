import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import youtube from "../modules/downloads/yt.js";
import instagram from "../modules/downloads/Instagram.js";
import facebook from "../modules/downloads/fb.js";
import spotify from "../modules/downloads/Spotify.js";
import threads from "../modules/downloads/threads.js";
import mediafire from "../modules/downloads/mediafire.js";
import twitter from "../modules/downloads/x_and_edits.js";
import unified from "../modules/downloads/unified.js";
import { officialMediaPageUrl, officialYoutubeSearchUrl } from "../lib/officialMedia.js";
import {
  downloadYoutube, downloadInstagram, downloadFacebook, downloadSpotify,
  downloadMediafire, downloadTwitter, downloadThreads, searchYoutube,
} from "../lib/downloaders.js";

function fake() {
  const replies = [];
  const sent = [];
  const m = {
    chat: "media@g.us",
    reply: async (t) => { replies.push(String(t)); },
    react: async () => {},
  };
  const conn = { sendMessage: async (...args) => { sent.push(args); } };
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

test("روابط المنصات الرسمية تُقبل والمضيف الغريب يُرفض", () => {
  assert.equal(
    officialMediaPageUrl("youtube", "https://youtu.be/dQw4w9WgXcQ"),
    "https://youtu.be/dQw4w9WgXcQ",
  );
  assert.equal(officialMediaPageUrl("youtube", "https://evil.example/youtube.com"), null);
  assert.match(officialYoutubeSearchUrl("سورة الكهف"), /^https:\/\/www\.youtube\.com\/results\?search_query=/);
  assert.equal(officialMediaPageUrl("instagram", "https://www.instagram.com/reel/abc/"), "https://www.instagram.com/reel/abc/");
  assert.equal(officialMediaPageUrl("twitter", "https://x.com/user/status/123"), "https://x.com/user/status/123");
  assert.equal(officialMediaPageUrl("twitter", "https://x.com/user"), null);
  assert.equal(officialMediaPageUrl("mediafire", "https://www.mediafire.com/file/abc/x"), "https://www.mediafire.com/file/abc/x");
});

test("أوامر الوسائط تفتح الصفحة الرسمية بلا شبكة وبلا رابط خام", async () => {
  const cases = [
    [youtube, "يوتيوب", "https://www.youtube.com/watch?v=dQw4w9WgXcQ", /يوتيوب الرسمي/],
    [youtube, "يوتيوب", "سورة الكهف", /يوتيوب الرسمي/],
    [instagram, "انستا", "https://www.instagram.com/reel/abc/", /إنستغرام الرسمي/],
    [facebook, "فيس", "https://www.facebook.com/reel/123", /فيسبوك الرسمي/],
    [spotify, "سبوتيفاي", "https://open.spotify.com/track/abc", /سبوتيفاي الرسمي/],
    [threads, "ثريدز", "https://www.threads.net/@user/post/abc", /ثريدز الرسمي/],
    [mediafire, "ميديافاير", "https://www.mediafire.com/file/abc/x", /ميديافاير الرسمي/],
    [twitter, "تويتر", "https://x.com/user/status/123", /تويتر الرسمي/],
    [unified, "تنزيل", "https://www.youtube.com/watch?v=dQw4w9WgXcQ", /يوتيوب الرسمي/],
  ];
  for (const [handler, command, text, pattern] of cases) {
    const { m, conn, replies, sent } = fake();
    const called = await withoutFetch(() => handler(m, { conn, command, text }));
    const out = [...replies, ...sent.map((args) => JSON.stringify(args))].join("\n");
    assert.equal(called, 0, command);
    assert.match(out, pattern, command);
    assert.doesNotMatch(out, /https?:\/\//, command);
  }
});

test("مزوّدات التنزيل غير الرسمية ترفض بلا شبكة", async () => {
  const called = await withoutFetch(async () => {
    assert.deepEqual(await searchYoutube("ناروتو"), []);
    await assert.rejects(() => downloadYoutube("https://youtu.be/dQw4w9WgXcQ"), /غير متاح/);
    await assert.rejects(() => downloadInstagram("https://www.instagram.com/reel/abc/"), /غير متاح/);
    await assert.rejects(() => downloadFacebook("https://www.facebook.com/reel/123"), /غير متاح/);
    await assert.rejects(() => downloadSpotify("https://open.spotify.com/track/abc"), /غير متاح/);
    await assert.rejects(() => downloadTwitter("https://x.com/user/status/123"), /غير متاح/);
    await assert.rejects(() => downloadThreads("https://www.threads.net/@user/post/abc"), /غير متاح/);
    await assert.rejects(() => downloadMediafire("https://www.mediafire.com/file/abc/x"), /غير متاح/);
    await assert.rejects(() => downloadMediafire("https://mediafire.com@127.0.0.1/file"), /غير صالح/);
  });
  assert.equal(called, 0);
});

test("ملفات أوامر الوسائط لا تستدعي مزوّد تنزيل غير رسمي", () => {
  const files = [
    "modules/downloads/yt.js",
    "modules/downloads/Instagram.js",
    "modules/downloads/fb.js",
    "modules/downloads/Spotify.js",
    "modules/downloads/threads.js",
    "modules/downloads/mediafire.js",
    "modules/downloads/unified.js",
  ];
  for (const file of files) {
    const src = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /downloadYoutube|downloadInstagram|savetube|nexray|fxtwitter|threadsdownload|auralix/i, file);
    assert.match(src, /ctaUrlButton|sendOfficial/, file);
  }
});
