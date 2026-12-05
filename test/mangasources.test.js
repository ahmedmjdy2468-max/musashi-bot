/**
 * 🔱 MUSASHI BOT · test/mangasources.test.js
 * اختبارات محرك المصادر الموحّد: تحليل HTML/JSON الخاص بـ NatoManga، البحث الموحّد مع إزالة التكرار،
 * تحمّل تعطل مصدر، حالة صحة المصادر، فكّ المراجع المؤهّلة بالمصدر، ورفض WebP في PDF.
 * كل شيء محلي بلا إنترنت — محوّلات وهمية عبر setAdaptersForTests.
 */
import test from "node:test";
import assert from "node:assert/strict";

const engine = await import("../core/mangasources/index.js");
const nato = await import("../core/mangasources/nato.js");
const mu = await import("../core/mangasources/mangaupdates.js");
const onma = await import("../core/mangasources/onma.js");
const { detectImageFormat, buildPdf } = await import("../core/mangapdf.js");
const lib = await import("../core/mangalib.js");

const WEBP_BYTES = Buffer.concat([
  Buffer.from("RIFF", "ascii"),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from("WEBP", "ascii"),
  Buffer.from("VP8 ", "ascii"),
  Buffer.alloc(16, 0),
]);

test("parseSearchHtml يستخرج نتائج NatoManga بمراجع مؤهلة", () => {
  const html = `
  <div class="story_item">
    <a href="https://www.natomanga.com/manga/solo-leveling"><h3><a title="Solo Leveling">Solo Leveling</a></h3></a>
    <img src="https://gg.example/cover1.webp" alt="x">
    <span>24.5 chap</span>
  </div>
  <div class="story_item">
    <a href="https://natomanga.com/manga/berserk"><h3><a>Berserk</a></h3></a>
    <img src="https://gg.example/cover2.jpg" alt="y">
    <span>365 chap</span>
  </div>`;
  const results = nato.parseSearchHtml(html);
  assert.equal(results.length, 2);
  assert.equal(results[0].ref, "nato:solo-leveling");
  assert.equal(results[0].title, "Solo Leveling");
  assert.equal(results[0].lastChapter, "24.5");
  assert.equal(results[1].ref, "nato:berserk");
});

test("parseChaptersJson يحوّل فصول NatoManga إلى مراجع مؤهلة", () => {
  const json = {
    success: true,
    data: { chapters: [
      { chapter_name: "Chapter 170", chapter_slug: "chapter-170", chapter_num: 170, updated_at: "x", view: 5 },
      { chapter_name: "Chapter 169.5", chapter_slug: "chapter-169-5", chapter_num: 169.5 },
    ] },
  };
  const chapters = nato.parseChaptersJson(json, "solo-leveling");
  assert.equal(chapters.length, 2);
  assert.equal(chapters[0].id, "nato:solo-leveling:chapter-170");
  assert.equal(chapters[0].chapter, "170");
  assert.equal(chapters[0].title, "170");
  assert.equal(chapters[1].chapter, "169.5");
  assert.throws(() => nato.parseChaptersJson({}, "x"), /NATO_CHAPTERS_BAD/);
});

test("parseDetailsHtml يستخرج العنوان والمؤلف والحالة والوصف والتصنيفات", () => {
  const html = `
  <div class="manga-info-pic"><img src="https://example/cover.jpg"></div>
  <div class="manga-info-text">
    <li><h1>Solo Leveling</h1></li>
    <li>Author(s) : <a>Chugong</a></li>
    <li>Status : <a>Ongoing</a></li>
    <li>Last updated : Jan-01-2025</li>
    <li>View : 1000</li>
  </div>
  <div class="description">A weak hunter rises.</div>
  <a href="/manga-list/category/action">Action</a>
  <a href="/manga-list/category/fantasy">Fantasy</a>`;
  const d = nato.parseDetailsHtml(html);
  assert.equal(d.title, "Solo Leveling");
  assert.equal(d.author, "Chugong");
  assert.equal(d.statusLabel, "Ongoing");
  assert.equal(d.cover, "https://example/cover.jpg");
  assert.match(d.description, /weak hunter/);
  assert.deepEqual(d.tags, ["Action", "Fantasy"]);
});

test("parseDetailsHtml يتحمّل بنية <p> (كما في الموقع الفعلي) ويستخرج الملخص من summary:", () => {
  const html = `
  <div class="manga-info-pic"><img src="https://example/c.jpg"></div>
  <div class="manga-info-text">
    <li><h1>Solo Leveling</h1></li>
    <li>Author(s) : GEE So-Lyung, JANG Sung-Lak
    </li>
    <li>Status : Completed</li>
    <li>Last updated : Sep-20-2025</li>
    <li class="genres">Genres :
      <a href="https://www.natomanga.com/genre/drama">Drama</a>,
      <a href="https://www.natomanga.com/genre/action">Action</a>
    </li>
  </div>
  <div class="description">📢 New Feature: Save Reading History for Guests! MangaNato saves history.</div>
  <div style="border-top: 1px dashed #ff530d;">
    <h2><p style="color: red;">Solo Leveling summary: </p></h2>
    E-class hunter Jinwoo Sung is the weakest of them all.
    SHOW MORE ⇩
  </div>`;
  const d = nato.parseDetailsHtml(html);
  assert.equal(d.title, "Solo Leveling");
  assert.equal(d.author, "GEE So-Lyung, JANG Sung-Lak");
  assert.equal(d.statusLabel, "Completed");
  assert.match(d.description, /Jinwoo Sung/);
  assert.ok(!/New Feature/.test(d.description));
  assert.deepEqual(d.tags, ["Drama", "Action"]);
});

test("parseChapterPageImages يستبعد الشعارات ويزيل التكرار", () => {
  const html = `
  <img data-src="https://img-r1.2xstorage.com/p1.webp">
  <img src="https://img-r1.2xstorage.com/p1.webp">
  <img src="https://x/logo.png">
  <img data-src="https://img-r1.2xstorage.com/p2.webp">`;
  const urls = nato.parseChapterPageImages(html);
  assert.deepEqual(urls, [
    "https://img-r1.2xstorage.com/p1.webp",
    "https://img-r1.2xstorage.com/p2.webp",
  ]);
});

test("MangaUpdates: parseSeriesItem وparseSeriesDetail يعيدان مراجع mu", () => {
  const item = mu.parseSeriesItem({ series_id: 4321, title: "One Piece", status: "Ongoing", image: { url: { url: "https://x/img.jpg" } } });
  assert.equal(item.ref, "mu:4321");
  assert.equal(item.cover, "https://x/img.jpg");
  assert.equal(mu.parseSeriesItem({ title: "no id" }), null);
  const d = mu.parseSeriesDetail({
    series_id: 4321, title: "One Piece", status: "Ongoing", description: "pirates",
    authors: [{ type: "Author", name: "Oda" }, { type: "Artist", name: "Oda" }],
    genres: [{ genre: "Adventure" }], image: { url: { url: "https://x/i.jpg" } },
  });
  assert.equal(d.author, "Oda");
  assert.equal(d.artist, "Oda");
  assert.deepEqual(d.tags, ["Adventure"]);
  assert.match(d.officialUrl, /series\.html\?id=4321/);
});

test("Onma: parseSearchHtml يزيل التكرار ويعيد مراجع onma", () => {
  const html = `
  <a href="https://onma.me/manga/solo-leveling">سولو ليفلنج</a>
  <a href="https://onma.me/manga/solo-leveling">سولو ليفلنج</a>
  <a href="https://onma.me/manga/naruto">ناروتو</a>`;
  const results = onma.parseSearchHtml(html);
  assert.equal(results.length, 2);
  assert.equal(results[0].ref, "onma:solo-leveling");
  assert.equal(results[0].lang, "ar");
});

function makeAdapter(id, label, results, { fail = false } = {}) {
  return {
    id,
    label,
    kind: "api",
    official: false,
    reading: fail ? "full" : "full",
    search: async () => {
      if (fail) throw new Error("BOOM");
      return results;
    },
    details: async (ref) => ({ ref, title: `تفاصيل ${label}` }),
    chapters: async () => [],
    chapterPages: async () => { throw new Error("NO_PAGES"); },
    fetchImageBuffer: async () => Buffer.alloc(1),
    officialUrl: (ref) => `https://example.com/${id}`,
  };
}

test("searchAll يوحّد النتائج ويزيل التكرار عبر alsoOn", async () => {
  engine.setAdaptersForTests([
    makeAdapter("alpha", "Alpha", [
      { ref: "alpha:1", title: "Solo Leveling", titleEn: "Solo Leveling", statusLabel: "مستمر", lastChapter: "24" },
      { ref: "alpha:2", title: "Berserk", titleEn: "Berserk" },
    ]),
    makeAdapter("beta", "Beta", [
      { ref: "beta:9", title: "solo  leveling!", titleEn: "Solo Leveling", statusLabel: "مستمر", lastChapter: "100" },
      { ref: "beta:10", title: "أخرى", titleEn: "Ukhra" },
    ]),
  ]);
  engine.resetHealth();
  const { results, sourcesTried, sourcesFailed } = await engine.searchAll("سولو", { limitPerSource: 6 });
  assert.deepEqual(sourcesFailed, []);
  assert.deepEqual([...sourcesTried].sort(), ["alpha", "beta"]);
  assert.equal(results.length, 3);
  const solo = results.find((r) => r.title === "Solo Leveling");
  assert.equal(solo.ref, "alpha:1");
  assert.equal(solo.sourceId, "alpha");
  assert.equal(solo.sourceLabel, "Alpha");
  assert.equal(solo.alsoOn.length, 1);
  assert.equal(solo.alsoOn[0].ref, "beta:9");
  engine.resetAdapters();
});

test("searchAll يقصر البحث على معرفات المصادر التي اختارها المستخدم", async () => {
  engine.setAdaptersForTests([
    makeAdapter("mine", "مصدر المستخدم", [{ ref: "mine:1", title: "نتيجتي" }]),
    makeAdapter("other", "مصدر آخر", [{ ref: "other:1", title: "نتيجة أخرى" }]),
  ]);
  const data = await engine.searchAll("نتيجة", { sourceIds: ["mine"] });
  assert.deepEqual(data.sourcesTried, ["mine"]);
  assert.deepEqual(data.results.map((item) => item.ref), ["mine:1"]);
  engine.resetAdapters();
});

test("searchAll يستمر عندما يتعطل مصدر ويسجّل حالته", async () => {
  engine.setAdaptersForTests([
    makeAdapter("good", "Good", [{ ref: "good:1", title: "عمل متاح", titleEn: "Available" }]),
    makeAdapter("bad", "Bad", [], { fail: true }),
  ]);
  engine.resetHealth();
  const { results, sourcesTried, sourcesFailed } = await engine.searchAll("عمل", { limitPerSource: 6 });
  assert.deepEqual(results.map((r) => r.ref), ["good:1"]);
  assert.deepEqual(sourcesFailed, ["bad"]);
  assert.deepEqual([...sourcesTried].sort(), ["bad", "good"]);
  const bad = engine.getSourceHealth().find((s) => s.id === "bad");
  assert.equal(bad.status.ok, false);
  assert.equal(bad.status.consecutiveFails, 1);
  engine.resetAdapters();
  engine.resetHealth();
});

test("adapterFor يفكّ المراجع المؤهلة ويعامل UUID الخام كمصدرك", () => {
  assert.equal(engine.adapterFor("nato:solo-leveling").id, "nato");
  assert.equal(engine.adapterFor("mu:4321").id, "mu");
  assert.equal(engine.adapterFor("onma:naruto").id, "onma");
  assert.equal(engine.adapterFor("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee").id, "mdx");
  assert.equal(engine.adapterFor("nope:x"), null);
  assert.equal(engine.officialUrlFor("mu:4321"), "https://www.mangaupdates.com/series.html?id=4321");
  assert.equal(engine.sourceLabelFor("nato:berserk"), "NatoManga");
  assert.equal(engine.isReadableSource("nato:berserk"), true);
  assert.equal(engine.isReadableSource("mu:4321"), false);
});

test("resolveMangaRef يمرّر المراجع المؤهلة ويحلّ الأرقام من سياق البحث", () => {
  const chat = "chat@s.whatsapp.net";
  lib.setSearchResults(chat, [
    { ref: "nato:berserk", title: "Berserk" },
    { ref: "mdx:aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", title: "Test Manga" },
  ]);
  assert.equal(lib.resolveMangaRef("nato:berserk", chat), "nato:berserk");
  assert.equal(lib.resolveMangaRef("mu:4321", chat), "mu:4321");
  assert.equal(lib.resolveMangaRef("2", chat), "mdx:aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
  assert.equal(
    lib.resolveMangaRef("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", chat),
    "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
  );
  assert.equal(lib.resolveMangaRef("999", chat), null);
});

test("detectImageFormat يميّز WebP وbuildPdf يرفضه بوضوح", async () => {
  assert.equal(detectImageFormat(WEBP_BYTES), "webp");
  assert.throws(() => buildPdf([WEBP_BYTES]), /UNSUPPORTED_PAGE_FORMAT/);
});
