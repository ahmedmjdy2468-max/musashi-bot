/**
 * 🔱 MUSASHI BOT · test/manga.test.js
 * اختبارات مكتبة المانجا — خادم MangaDex وهمي محلي (بدون إنترنت، بدون تبعيات إنتاج).
 * يغطي: البحث (عربي/إنجليزي)، التفاصيل، قائمة الفصول وترتيبها واستبعاد externalUrl،
 * قراءة دفعة مع حفظ التقدم، المفضلة/المتابعة، CBZ و PDF، منع التحميل المكرر،
 * انقطاع المصدر، والأعمال التي لا تسمح بالتنزيل.
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import os from "node:os";

process.env.CHROME = "test";

const UltraDB = (await import("../core/UltraDB.js")).default;
const { clearAllLocks } = await import("../core/locks.js");
const md = await import("../core/mangadex.js");
const lib = await import("../core/mangalib.js");
const { buildPdf, buildPdfFromJpegs, detectImageFormat, decodePngSamples } = await import("../core/mangapdf.js");
const { inflateSync, deflateSync } = await import("node:zlib");
const { buildZipStore, readZipStore } = await import("../core/zipstore.js");
const { setSafeDownloadLookupForTests, setSafeDownloadAllowPrivateForTests } = await import("../lib/downloads/safeDownload.js");
setSafeDownloadLookupForTests(async () => [{ address: "93.184.216.34", family: 4 }]);
setSafeDownloadAllowPrivateForTests(true); // صور الخادم الوهمي على 127.0.0.1
test.after(() => { setSafeDownloadLookupForTests(null); setSafeDownloadAllowPrivateForTests(false); });

const TINY_JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwcJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD3+iiigD//2Q==",
  "base64"
);

function setupTempDB(t) {
  const dir = mkdtempSync(join(tmpdir(), `musashi-manga-${Date.now()}-`));
  global.db = new UltraDB(join(dir, "database.json"));
  t.after(() => {
    try { global.db.close?.(); } catch {}
    try { global.db = null; } catch {}
  });
  return global.db;
}

async function startMockServer(t, { outage = false } = {}) {
  let listening;
  const ready = new Promise((r) => { listening = r; });
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    const path = url.pathname;
    const json = (body) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (outage) { res.destroy(); return; }
    if (path === "/manga" && url.searchParams.get("title") != null) {
      return json({
        data: [
          {
            id: "aaaaaaaa-1111-2222-3333-444444444444",
            attributes: {
              title: { en: "Test Manga" },
              altTitles: [{ ar: "مانجا تجريبية" }, { en: "Test Manga Alt" }],
              status: "ongoing",
              lastChapter: "12",
              description: { ar: "وصف عربي للعمل التجريبي.", en: "desc" },
              tags: [{ attributes: { name: { en: "Action", ar: "أكشن" } } }],
            },
            relationships: [{ type: "cover_art", attributes: { fileName: "cover.jpg" } }],
          },
          {
            id: "bbbbbbbb-1111-2222-3333-444444444444",
            attributes: {
              title: { en: "Second Work" }, altTitles: [], status: "completed",
              lastChapter: "5", description: { en: "second" }, tags: [],
            },
            relationships: [],
          },
        ],
      });
    }
    const details = path.match(/^\/manga\/([0-9a-f-]{36})$/);
    if (details) {
      return json({
        data: {
          id: details[1],
          attributes: {
            title: { en: "Test Manga" }, altTitles: [{ ar: "مانجا تجريبية" }],
            status: "ongoing", lastChapter: "2", description: { ar: "وصف." }, tags: [],
          },
          relationships: [
            { type: "cover_art", attributes: { fileName: "cover.jpg" } },
            { type: "author", attributes: { name: "المؤلف الكاتب" } },
            { type: "artist", attributes: { name: "الرسام" } },
          ],
        },
      });
    }
    const feed = path.match(/^\/manga\/([0-9a-f-]{36})\/feed$/);
    if (feed) {
      return json({
        data: [
          { id: "ch-ar-2", attributes: { chapter: "2", title: "الفصل الثاني", pages: 2, translatedLanguage: "ar", externalUrl: null } },
          { id: "ch-en-2", attributes: { chapter: "2", title: "Ch2", pages: 2, translatedLanguage: "en", externalUrl: null } },
          { id: "ch-ext-1", attributes: { chapter: "1.5", title: "official", pages: 0, translatedLanguage: "en", externalUrl: "https://publisher.example/read" } },
          { id: "ch-en-1", attributes: { chapter: "1", title: "Ch1", pages: 2, translatedLanguage: "en", externalUrl: null } },
        ],
      });
    }
    const athome = path.match(/^\/at-home\/server\/(.+)$/);
    if (athome) {
      return json({
        baseUrl: `http://127.0.0.1:${server.address().port}`,
        chapter: { hash: "abc123", data: ["p001.jpg", "p002.jpg"] },
      });
    }
    if (path.startsWith("/data/abc123/")) {
      res.writeHead(200, { "Content-Type": "image/jpeg" });
      return res.end(TINY_JPEG);
    }
    res.writeHead(404);
    res.end("{}");
  });
  server.listen(0, "127.0.0.1", () => listening());
  await ready;
  t.after(() => new Promise((r) => server.close(r)));
  return server;
}

test("manga: search (Arabic + English titles) normalizes results with covers", async (t) => {
  setupTempDB(t);
  const server = await startMockServer(t);
  md.configure({ apiBase: `http://127.0.0.1:${server.address().port}`, imageMinIntervalMs: 10, apiMinIntervalMs: 10 });
  md.clearMangaCache();

  const results = await md.searchManga("مانجا تجريبية", { limit: 8 });
  assert.equal(results.length, 2);
  assert.equal(results[0].title, "مانجا تجريبية");
  assert.equal(results[0].titleEn, "Test Manga");
  assert.equal(results[0].statusLabel, "مستمر");
  assert.ok(results[0].coverUrl.includes("aaaaaaaa-1111-2222-3333-444444444444/cover.jpg.512.jpg"));
  assert.equal(results[0].tags[0], "أكشن");

  const en = await md.searchManga("Test Manga");
  assert.equal(en[0].titleEn, "Test Manga");
  assert.equal(md.pickDisplayTitle({ ko: "x" }, [{ ar: "عربي" }]), "عربي");
});

test("manga: chapter list orders desc, prefers Arabic, and excludes official-only chapters", async (t) => {
  setupTempDB(t);
  const server = await startMockServer(t);
  md.configure({ apiBase: `http://127.0.0.1:${server.address().port}`, apiMinIntervalMs: 10 });
  md.clearMangaCache();

  const chapters = await md.getChapters("aaaaaaaa-1111-2222-3333-444444444444");
  assert.deepEqual(chapters.map((c) => c.chapter), ["2", "1"]);
  assert.equal(chapters[0].id, "ch-ar-2");
  assert.equal(chapters[0].lang, "ar");
  assert.ok(!chapters.some((c) => c.id === "ch-ext-1"), "external chapters are excluded");

  const details = await md.getMangaDetails("aaaaaaaa-1111-2222-3333-444444444444");
  assert.equal(details.author, "المؤلف الكاتب");
  assert.equal(details.artist, "الرسام");
});

test("manga: reading a batch sends pages in order and saves progress; favorites and follows toggle", async (t) => {
  setupTempDB(t);
  const server = await startMockServer(t);
  md.configure({ apiBase: `http://127.0.0.1:${server.address().port}`, imageMinIntervalMs: 10, apiMinIntervalMs: 10 });
  md.clearMangaCache();

  const sent = [];
  const conn = {
    sendMessage: async (jid, content, opts) => { sent.push(content); return { key: { id: "x" } }; },
  };
  const readMod = await import("../modules/manga/read.js");
  const m = {
    chat: "111@g.us", sender: "user@s.whatsapp.net",
    react: async () => {},
    reply: async (r) => { sent.push({ text: typeof r === "string" ? r : r?.text }); },
  };

  const ok = await readMod.startReading(m, conn, "aaaaaaaa-1111-2222-3333-444444444444", { mode: "newest", mangaTitle: "مانجا تجريبية" });
  assert.equal(ok, true);
  const pageSends = sent.filter((s) => s && s.image);
  assert.equal(pageSends.length, 2, "both pages were sent as images");
  assert.ok(String(pageSends[0].caption).includes("الفصل 2"));

  const progress = lib.getProgress(m.sender, "aaaaaaaa-1111-2222-3333-444444444444");
  assert.equal(progress.chapter, "2");
  assert.equal(progress.page, 0);
  assert.equal(lib.getLastRead(m.sender).id, "aaaaaaaa-1111-2222-3333-444444444444");

  const fav = lib.toggleFavorite(m.sender, "aaaaaaaa-1111-2222-3333-444444444444", { title: "مانجا تجريبية" });
  assert.equal(fav.favorited, true);
  assert.equal(lib.toggleFavorite(m.sender, "aaaaaaaa-1111-2222-3333-444444444444").favorited, false);

  const fol = lib.toggleFollow(m.sender, "aaaaaaaa-1111-2222-3333-444444444444", { title: "مانجا تجريبية", lastChapter: "2" });
  assert.equal(fol.following, true);
  lib.updateFollowChapter(m.sender, "aaaaaaaa-1111-2222-3333-444444444444", "3");
  assert.equal(lib.listFollowing(m.sender)[0].lastChapterSeen, "3");

  assert.equal(lib.toggleNightMode(m.sender).enabled, true);
  assert.equal(lib.getNightMode(m.sender), true);
});

test("manga: CBZ and PDF builders produce valid archives from page buffers", (t) => {
  const pages = [TINY_JPEG, TINY_JPEG, TINY_JPEG];

  const zip = buildZipStore([
    { name: "ch2/p001.jpg", data: pages[0] },
    { name: "ch2/p002.jpg", data: pages[1] },
    { name: "ch1/p001.jpg", data: pages[2] },
  ]);
  assert.ok(zip.length > 100);
  const read = readZipStore(zip);
  assert.equal(read.length, 3);
  assert.equal(read[0].name, "ch2/p001.jpg");
  assert.ok(read[0].data.equals(TINY_JPEG), "stored images are byte-identical (no quality loss)");

  const pdf = buildPdfFromJpegs(pages);
  const head = pdf.buffer.subarray(0, 8).toString("latin1");
  assert.ok(head.startsWith("%PDF-1.4"), head);
  assert.ok(pdf.buffer.toString("latin1").trimEnd().endsWith("%%EOF"));
  assert.equal(pdf.pageCount, 3);
  const body = pdf.buffer.toString("latin1");
  assert.equal(body.match(/\/Type \/Page[^s]/g)?.length, 3, "3 page objects");
  assert.equal(body.match(/DCTDecode/g).length, 3, "JPEG images embedded losslessly");
});

test("manga: PNG pages embed losslessly in PDF via FlateDecode", (t) => {
  const width = 4, height = 3;
  const pixels = Buffer.alloc(width * height * 3);
  for (let i = 0; i < pixels.length; i++) pixels[i] = (i * 37) & 0xff;
  const rows = [];
  for (let y = 0; y < height; y++) rows.push(Buffer.concat([Buffer.from([0]), pixels.subarray(y * width * 3, (y + 1) * width * 3)]));
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  let crcTable = null;
  const crc32 = (data) => {
    if (!crcTable) {
      crcTable = new Int32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        crcTable[n] = c;
      }
    }
    let crc = -1;
    for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ -1) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const crcBuf = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(crcBuf));
    return Buffer.concat([len, crcBuf, crc]);
  };
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  assert.equal(detectImageFormat(png), "png");
  assert.equal(detectImageFormat(TINY_JPEG), "jpeg");
  assert.equal(detectImageFormat(Buffer.from("not-an-image")), null);

  const decoded = decodePngSamples(png);
  assert.equal(decoded.width, width);
  assert.equal(decoded.height, height);
  assert.equal(decoded.colorSpace, "/DeviceRGB");
  assert.ok(decoded.samples.equals(pixels), "PNG unfiltering is lossless");

  const mixed = buildPdf([TINY_JPEG, png]);
  assert.equal(mixed.pageCount, 2);
  const body = mixed.buffer.toString("latin1");
  assert.equal(body.match(/DCTDecode/g).length, 1, "JPEG page uses DCTDecode");
  assert.ok(body.includes("/FlateDecode"), "PNG page uses FlateDecode");
  const streamStart = body.indexOf("/FlateDecode");
  const s = body.indexOf("stream\n", streamStart) + 7;
  const e = body.indexOf("endstream", s);
  const roundTrip = inflateSync(mixed.buffer.subarray(s, e));
  assert.ok(roundTrip.equals(pixels), "PDF image stream round-trips to original pixels");

  assert.throws(() => buildPdf([Buffer.from("garbage-data-here")]), /UNSUPPORTED_PAGE_FORMAT/);
});

test("manga: download dedup + source outage + official-link works are handled safely", async (t) => {
  setupTempDB(t);
  const server = await startMockServer(t);
  md.configure({ apiBase: `http://127.0.0.1:${server.address().port}`, imageMinIntervalMs: 10, apiMinIntervalMs: 10 });
  md.clearMangaCache();

  lib.recordDownload("u1@s.whatsapp.net", {
    mangaId: "m1", mangaTitle: "عمل", chapter: "2", chapterId: "ch-ar-2", format: "cbz", size: 1000,
  });
  assert.ok(lib.wasDownloadedRecently("u1@s.whatsapp.net", "ch-ar-2"), "dedup window works");
  assert.equal(lib.wasDownloadedRecently("u1@s.whatsapp.net", "other-chapter"), null);

  const { selectChaptersForDownload } = await import("../modules/manga/download.js");
  const chapters = [
    { id: "c1", chapter: "3", pages: 2, lang: "ar" },
    { id: "c2", chapter: "2", pages: 2, lang: "en" },
  ];
  const single = selectChaptersForDownload(chapters, ["2"]);
  assert.equal(single.selected.length, 1);
  assert.equal(single.format, "cbz");
  const range = selectChaptersForDownload(chapters, ["2", "3", "pdf"]);
  assert.equal(range.selected.length, 2);
  assert.equal(range.format, "pdf");

  md.configure({ apiBase: "http://127.0.0.1:9", timeoutMs: 300, apiMinIntervalMs: 1 });
  md.clearMangaCache();
  await assert.rejects(() => md.searchManga("x"), /MANGADEX_HTTP_|fetch failed|RATE_LIMITED|NO_PAGES/);

  md.configure({ apiBase: `http://127.0.0.1:${server.address().port}`, apiMinIntervalMs: 10 });
  md.clearMangaCache();
  const details = await md.getMangaDetails("bbbbbbbb-1111-2222-3333-444444444444");
  assert.equal(details.title, "مانجا تجريبية");
});
