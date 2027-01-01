import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import {
  cleanUrl, detectSource, isPrivateIp, safeDownload, DownloadQueue,
} from "../lib/downloads/safeDownload.js";
import { absolutizeUrl, safeFileName } from "../lib/downloaders.js";
import unified from "../modules/downloads/unified.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "musashi-dl-fix-"));

test("detectSource: مضيف حقيقي فقط لا سلسلة مضلّلة", () => {
  assert.equal(detectSource("https://www.youtube.com/watch?v=abc"), "youtube");
  assert.equal(detectSource("https://youtu.be/abc"), "youtube");
  assert.equal(detectSource("https://notyoutube.com/watch"), null);
  assert.equal(detectSource("https://youtube.com.evil.example/watch"), null);
  assert.equal(detectSource("https://evil.example/?next=https://x.com/u/status/1"), null);
  assert.equal(detectSource("https://x.com/u/status/123"), "twitter");
  assert.equal(detectSource("https://x.com/u"), null);
  assert.equal(detectSource("https://vm.tiktok.com/abc/"), "tiktok");
  assert.equal(detectSource("https://cdn.example.com/a.MP4?token=1"), "direct");
  assert.equal(detectSource("https://example.com/page?file=a.mp4"), null);
});

test("cleanUrl: ترقيم ملصوق يُقصّ والقوس المتوازن يبقى", () => {
  assert.equal(cleanUrl("(https://youtu.be/abc)."), "https://youtu.be/abc");
  assert.equal(cleanUrl("https://example.com/a_(b)"), "https://example.com/a_(b)");
  assert.equal(cleanUrl("https://example.com/x،"), "https://example.com/x");
});

test("isPrivateIp: IPv6 link-local وmapped", () => {
  assert.equal(isPrivateIp("fe90::1"), true);
  assert.equal(isPrivateIp("::ffff:172.16.0.9"), true);
  assert.equal(isPrivateIp("::ffff:8.8.8.8"), false);
  assert.equal(isPrivateIp("2606:4700:4700::1111"), false);
});

test("safeDownload: رفض HEAD بـ403 لا يقتل GET الناجح", async () => {
  const payload = Buffer.alloc(4096, 3);
  const server = http.createServer((req, res) => {
    if (req.method === "HEAD") { res.writeHead(403); return res.end(); }
    if (req.headers.range) { res.writeHead(403); return res.end(); }
    res.writeHead(200, { "content-type": "video/mp4", "content-length": payload.length });
    res.end(payload);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const file = await safeDownload(`http://127.0.0.1:${server.address().port}/v.mp4`,
      { guard: { allowPrivate: true }, destDir: tmp(), attempts: 1 });
    assert.equal(file.size, payload.length);
  } finally { server.closeAllConnections(); server.close(); }
});

test("DownloadQueue: إلغاء المنتظر لا ينفّذ مهمته", async () => {
  const q = new DownloadQueue(1);
  let ran = false;
  const a = q.enqueue("a", async () => { await new Promise((r) => setTimeout(r, 25)); });
  const b = q.enqueue("b", async () => { ran = true; });
  assert.equal(q.cancel("b"), true);
  assert.equal(q.cancel("b"), false);
  await a.promise;
  await assert.rejects(b.promise, /إلغاء/);
  assert.equal(ran, false);
});

test("absolutizeUrl/safeFileName: روابط المزوّدين وأسماء الإرسال", () => {
  assert.equal(absolutizeUrl("https://cdn.example.com/m.mp3", "https://www.tikwm.com"), "https://cdn.example.com/m.mp3");
  assert.equal(absolutizeUrl("/music/1.mp3", "https://www.tikwm.com"), "https://www.tikwm.com/music/1.mp3");
  assert.equal(absolutizeUrl("", "https://www.tikwm.com"), null);
  assert.equal(safeFileName("a/b:c.mp4", ".mp3"), "a b c.mp3");
  assert.equal(safeFileName("song.mp3", ".mp3"), "song.mp3");
  assert.equal(safeFileName("", ".mp4"), "musashi.mp4");
});

test("unified: ريديت يفتح الصفحة الرسمية بلا رابط خام", async () => {
  const replies = [];
  const sent = [];
  const m = { chat: "c@g.us", reply: async (t) => replies.push(String(t)), react: async () => {} };
  const conn = { sendMessage: async (...args) => { sent.push(args); } };
  let called = 0;
  const original = global.fetch;
  global.fetch = async () => {
    called += 1;
    throw new Error("should not fetch");
  };
  try {
    await unified(m, { conn, text: "https://www.reddit.com/r/x/comments/abc/t/" });
  } finally {
    global.fetch = original;
  }
  const out = [...replies, ...sent.map((args) => JSON.stringify(args))].join("\n");
  assert.equal(called, 0);
  assert.match(out, /ريديت الرسمي/);
  assert.doesNotMatch(out, /https?:\/\//);
});

test("hub: لا توكن للمانجا/الأنمي، بحث، وبلا منع تكبير", () => {
  const hub = fs.readFileSync(path.join(ROOT, "lib/webgames/hub.html"), "utf8");
  assert.ok(hub.includes(String.raw`hub|chess\/?|games\/(?!gacha`), "قائمة سماح صريحة hub/chess/games بلا gacha/مانجا/أنمي");
  assert.doesNotMatch(hub, /user-scalable=no/);
  assert.match(hub, /id="gameSearch"/);
  assert.match(hub, /data-search=/);
  assert.match(hub, /GAME_TITLES\[x\.game\]/);
  assert.match(hub, /encodeURIComponent\(x\.id\)/);
  assert.doesNotMatch(hub, /position:fixed; bottom:6px/);
});

test("arcade-v2: ذاكرة لا تطابق نفسها، أسهم صحيحة، هوية موساشي", () => {
  const arcade = fs.readFileSync(path.join(ROOT, "lib/webgames/arcade-v2.html"), "utf8");
  assert.match(arcade, /open\.length>=2/);
  assert.match(arcade, /data-d="left">⬅️ يسار/);
  assert.match(arcade, /data-d="right">➡️ يمين/);
  assert.doesNotMatch(arcade, /#0d1117/);
  assert.match(arcade, /button\.active/);
  assert.doesNotMatch(arcade, /\$\{g\.join\(""\)\} \$\{marks\}/);
});

import {
  assertPublicUrl, fetchChecked,
} from "../lib/downloads/safeDownload.js";
import {
  isMediafireUrl, parseMediafireDirectLink,
} from "../lib/downloaders.js";

test("isPrivateIp: كل صيغ IPv6 الخطرة مرفوضة والعامة مقبولة", () => {
  const dangerous = [
    "::1", "::", "::127.0.0.1", "::7f00:1", "::ffff:127.0.0.1", "::ffff:7f00:1",
    "::ffff:a9fe:a9fe", "::ffff:169.254.169.254", "::ffff:0a00:1", "0:0:0:0:0:ffff:7f00:0001",
    "fe80::1", "febf::1", "fc00::1", "fd12:3456::1", "ff02::1", "100::1",
    "2001:db8::1", "64:ff9b::a9fe:a9fe", "64:ff9b::169.254.169.254",
    "2002:7f00:1::1", "2001:0:7f00:1::1", "169.254.169.254", "192.0.2.1",
  ];
  for (const ip of dangerous) assert.equal(isPrivateIp(ip), true, ip);
  const publicIps = ["8.8.8.8", "1.1.1.1", "::ffff:8.8.8.8", "::ffff:808:808",
    "2606:4700:4700::1111", "2001:4860:4860::8888", "64:ff9b::808:808"];
  for (const ip of publicIps) assert.equal(isPrivateIp(ip), false, ip);
});

test("assertPublicUrl: IPv6 mapped وlocalhost الفرعي مرفوضان", async () => {
  await assert.rejects(assertPublicUrl("http://[::ffff:7f00:1]/latest/meta-data/"), /داخلي/);
  await assert.rejects(assertPublicUrl("http://[::127.0.0.1]/"), /داخلي/);
  await assert.rejects(assertPublicUrl("http://foo.localhost/"), /داخلي/);
  const ok = await assertPublicUrl("https://cdn.example.com/a.mp4",
    { lookup: async () => [{ address: "93.184.216.34", family: 4 }] });
  assert.equal(ok.hostname, "cdn.example.com");
  await assert.rejects(assertPublicUrl("https://cdn.example.com/a.mp4",
    { lookup: async () => [{ address: "::ffff:7f00:1", family: 6 }] }), /داخلي/);
});

const publicLookup = async () => [{ address: "93.184.216.34", family: 4 }];
const redirectTo = (loc) => new Response(null, { status: 302, headers: { location: loc } });

test("fetchChecked: redirect لعنوان metadata أو localhost يُرفض قبل طلبه", async () => {
  for (const target of ["http://169.254.169.254/latest/meta-data/", "http://localhost/admin",
    "http://[::ffff:7f00:1]/", "http://127.0.0.1:8080/"]) {
    const seen = [];
    const fetchImpl = async (url) => { seen.push(url); return redirectTo(target); };
    await assert.rejects(
      fetchChecked("https://cdn.example.com/a.mp4", { fetchImpl }, { lookup: publicLookup }),
      /داخلي/, target);
    assert.deepEqual(seen, ["https://cdn.example.com/a.mp4"], target);
  }
});

test("fetchChecked: redirect شرعي يعمل والحساسة لا تعبر مضيفاً آخر", async () => {
  const seen = [];
  const fetchImpl = async (url, opts) => {
    seen.push([url, opts.headers]);
    if (seen.length === 1) return redirectTo("https://media.example.net/final.mp4");
    return new Response("ok", { status: 200 });
  };
  const res = await fetchChecked("https://cdn.example.com/a.mp4",
    { fetchImpl, headers: { authorization: "Bearer x", cookie: "a=b", "user-agent": "UA" } },
    { lookup: publicLookup });
  assert.equal(res.status, 200);
  assert.equal(seen[1][0], "https://media.example.net/final.mp4");
  assert.deepEqual(seen[1][1], { "user-agent": "UA" });
});

test("fetchChecked: منع انحدار https إلى http عند الطلب", async () => {
  const fetchImpl = async () => redirectTo("http://cdn.example.com/a.mp4");
  await assert.rejects(
    fetchChecked("https://cdn.example.com/a.mp4",
      { fetchImpl, allowDowngrade: false }, { lookup: publicLookup }),
    /داخلي/);
});

test("MediaFire: مضيف حقيقي ورابط مباشر محقّق فقط", () => {
  assert.equal(isMediafireUrl("https://www.mediafire.com/file/abc/x.zip/file"), true);
  assert.equal(isMediafireUrl("https://mediafire.com.evil.example/file"), false);
  assert.equal(isMediafireUrl("https://evilmediafire.com/file"), false);
  assert.equal(isMediafireUrl("https://mediafire.com@evil.example/file"), false);
  assert.equal(isMediafireUrl("حمّل من https://www.mediafire.com/file/abc"), true);
  assert.equal(
    parseMediafireDirectLink('<a href="https://download1234.mediafire.com/abc/x.zip">x</a>'),
    "https://download1234.mediafire.com/abc/x.zip");
  assert.equal(
    parseMediafireDirectLink('<a href="https://download.evil.example/mediafire.com/x.zip">x</a>'),
    null);
  assert.equal(
    parseMediafireDirectLink('<a href="http://download1234.mediafire.com/abc/x.zip">x</a>'),
    null);
});

test("absolutizeUrl: لا مخططات خطرة ولا مضيف داخلي حرفي", () => {
  assert.equal(absolutizeUrl("javascript:alert(1)", "https://www.tikwm.com"), null);
  assert.equal(absolutizeUrl("data:text/html,x", "https://www.tikwm.com"), null);
  assert.equal(absolutizeUrl("//127.0.0.1/admin", "https://www.tikwm.com"), null);
  assert.equal(absolutizeUrl("//[::ffff:7f00:1]/admin", "https://www.tikwm.com"), null);
  assert.equal(absolutizeUrl("https://user:pass@cdn.example.com/m.mp3", "https://www.tikwm.com"), null);
  assert.equal(absolutizeUrl("//cdn.example.com/m.mp3", "https://www.tikwm.com"),
    "https://cdn.example.com/m.mp3");
});
