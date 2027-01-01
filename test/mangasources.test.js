/**
 * 🔱 MUSASHI BOT · test/mangasources.test.js
 * اختبارات محرك المصادر الموحّد: البحث الموحّد مع إزالة التكرار،
 * تحمّل تعطل مصدر، حالة صحة المصادر، فكّ المراجع المؤهّلة بالمصدر، ورفض WebP في PDF.
 * كل شيء محلي بلا إنترنت — محوّلات وهمية عبر setAdaptersForTests.
 */
import test from "node:test";
import assert from "node:assert/strict";

const engine = await import("../core/mangasources/index.js");
const mu = await import("../core/mangasources/mangaupdates.js");
const onma = await import("../core/mangasources/onma.js");
const madara = await import("../core/mangasources/madara.js");
const { detectImageFormat, buildPdf } = await import("../core/mangapdf.js");
const lib = await import("../core/mangalib.js");
const { setSafeDownloadLookupForTests } = await import("../lib/downloads/safeDownload.js");
setSafeDownloadLookupForTests(async () => [{ address: "93.184.216.34", family: 4 }]);
test.after(() => setSafeDownloadLookupForTests(null));

const WEBP_BYTES = Buffer.concat([
  Buffer.from("RIFF", "ascii"),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from("WEBP", "ascii"),
  Buffer.from("VP8 ", "ascii"),
  Buffer.alloc(16, 0),
]);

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
  assert.equal(engine.adapterFor("mu:4321").id, "mu");
  assert.equal(engine.adapterFor("onma:naruto"), null);
  assert.equal(engine.adapterFor("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee").id, "mdx");
  assert.equal(engine.adapterFor("nope:x"), null);
  assert.equal(engine.officialUrlFor("mu:4321"), "https://www.mangaupdates.com/series.html?id=4321");
  assert.equal(engine.sourceLabelFor("onma:naruto"), "غير معروف");
  assert.equal(engine.isReadableSource("mdx:aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"), true);
  assert.equal(engine.isReadableSource("mu:4321"), false);
});

test("resolveMangaRef يمرّر المراجع المؤهلة ويحلّ الأرقام من سياق البحث", () => {
  const chat = "chat@s.whatsapp.net";
  lib.setSearchResults(chat, [
    { ref: "mu:4321", title: "Berserk" },
    { ref: "mdx:aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", title: "Test Manga" },
  ]);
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

test("إضافة موقع Madara مرفوضة ولا تطلب الشبكة", async () => {
  const { addMadaraSite } = await import("../core/mangaMadaraSites.js");
  let called = 0;
  const original = global.fetch;
  global.fetch = async () => {
    called += 1;
    throw new Error("should not fetch");
  };
  try {
    const bad = await addMadaraSite("jid", "not-a-url");
    assert.equal(bad.ok, false);
    const refused = await addMadaraSite("jid", "https://mangalik.net");
    assert.equal(refused.ok, false);
    assert.match(refused.error, /غير مرخّصة/);
    assert.equal(called, 0);
  } finally {
    global.fetch = original;
  }
});

test("المصادر الافتراضية رسمية فقط، ومواقع الكشط غير مسجّلة", () => {
  assert.equal(engine.adapterFor("madara_mangalik:pieceone"), null);
  assert.equal(engine.adapterFor("onma:naruto"), null);
  assert.equal(engine.adapterFor("mdx:aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee").id, "mdx");
  assert.equal(engine.adapterFor("mu:4321").id, "mu");
  const lek = engine.SOURCES_INFO.find((s) => s.id === "madara_mangalik");
  assert.equal(lek.reading, "غير مدعوم");
  assert.match(lek.note, /غير مرخّص/);
  const scrape = madara.buildMadaraAdapter("https://mangalik.net", { id: "madara_test", label: "اختبار" });
  assert.equal(engine.registerCustomAdapter(scrape), false);
  assert.equal(engine.adapterFor("madara_test:pieceone"), null);
});

test("parseMadaraDetailsHtml: يستخرج manga_id من wp-manga-js-extra ويتجاهل العناوين المشبوهة", () => {
  const html = `
    <h1>Access Denied</h1>
    <meta property="og:title" content="ون بيس">
    <meta property="og:image" content="https://cdn.mangalik.net/c.jpg">
    <script>var settings = {"manga_id":"113160"}; //# sourceURL=wp-manga-js-extra</script>`;
  const d = madara.parseMadaraDetailsHtml(html, "https://mangalik.net", "pieceone");
  assert.equal(d.title, "ون بيس", "h1 المشبوه يُتجاهل ويعود ل og:title");
  assert.equal(d.postId, "113160");
  assert.equal(d.coverUrl, "https://cdn.mangalik.net/c.jpg");
});

test("parseMadaraPagesHtml: يختار صور wp-manga-chapter-img فقط ويتجاهل الأيقونات والأغلفة", () => {
  const html = `
    <div class="header"><img src="https://io.mangalik.net/app/512.png"></div>
    <div class="reading-content">
      <img id="image-0" src="https://ssolo.mangalik.net/01.png" class="wp-manga-chapter-img">
      <img id="image-1" data-src="https://ssolo.mangalik.net/02.jpg" class="wp-manga-chapter-img">
      <img src="https://io.mangalik.net/cover.jpg" class="promo-banner wp-manga-chapter-extra">
    </div>
    <footer><img src="https://io.mangalik.net/favicon-32.png"></footer>`;
  const pages = madara.parseMadaraPagesHtml(html, "https://mangalik.net");
  assert.deepEqual(pages, [
    "https://ssolo.mangalik.net/01.png",
    "https://ssolo.mangalik.net/02.jpg",
  ]);
});

test("madaraChapters: يجرب /ajax/chapters/ الحديث قبل admin-ajax (نمط Mihon الرسمي)", async () => {
  const calls = [];
  const original = global.fetch;
  global.fetch = async (url, opts = {}) => {
    const s = String(url);
    calls.push(s + "|" + (opts.method || "GET"));
    if (s.includes("/ajax/chapters/")) {
      return {
        ok: true, status: 200,
        text: async () => `<li class="wp-manga-chapter"><a href="https://x/manga/abc/chapter-1/">Chapter 1</a></li>`,
      };
    }
    throw new Error("unexpected-call: " + s);
  };
  try {
    const chs = await madara.madaraChapters("https://mangalik.net", "abc", "123");
    assert.equal(chs.length, 1);
    assert.equal(chs[0].key, "chapter-1");
    assert.equal(calls.length, 1, "استدعاء واحد فقط — endpoint الحديث");
    assert.match(calls[0], /\/manga\/abc\/ajax\/chapters\/\|POST/);
  } finally {
    global.fetch = original;
  }
});

