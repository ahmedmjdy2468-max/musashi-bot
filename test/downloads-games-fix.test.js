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

test("unified: ريديت إرشاد صادق بلا محاولة تحميل ميتة", async () => {
  const replies = [];
  const m = { chat: "c@g.us", reply: async (t) => replies.push(String(t)), react: async () => {} };
  await unified(m, { conn: {}, text: "https://www.reddit.com/r/x/comments/abc/t/" });
  assert.match(replies[0], /رديت/);
  assert.doesNotMatch(replies[0], /https?:\/\//);
});

test("hub: لا توكن للمانجا/الأنمي، بحث، وبلا منع تكبير", () => {
  const hub = fs.readFileSync(path.join(ROOT, "lib/webgames/hub.html"), "utf8");
  assert.match(hub, /\/\^\\\/\(manga\|anime\)/);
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
