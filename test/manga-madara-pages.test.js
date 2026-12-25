import test from "node:test";
import assert from "node:assert/strict";
import { handleMangaWebRequest, handleMadaraRootSearch } from "../lib/mangaWeb.js";
import { resetFreeReposForTests } from "../core/mangaFreeRepos.js";
import { setSafeDownloadLookupForTests } from "../lib/downloads/safeDownload.js";
// شبكة مُزوَّرة بالكامل: DNS يعيد عنواناً عاماً ثابتاً بدل حلّ حقيقي
setSafeDownloadLookupForTests(async () => [{ address: "93.184.216.34", family: 4 }]);
test.after(() => setSafeDownloadLookupForTests(null));


const PUBLIC_JID = "public@musashi.local";
const CATALOG_URL = "https://catalog.example.org/musashi.json";
const doc = {
  name: "مكتبة عامة",
  manga: [{
    id: "musashi-way", title: "طريق موساشي", cover: "https://cdn.example.org/cover.jpg",
    description: "قصة ساموراي", chapters: [{ number: "1", title: "البداية", pages: ["https://cdn.example.org/1.jpg", "https://cdn.example.org/2.jpg"] }],
  }],
};
function response() {
  return { statusCode: 0, headers: {}, body: "", writeHead(code, headers) { this.statusCode = code; this.headers = headers; }, end(body = "") { this.body += String(body); } };
}
function seed() {
  global.db = { manga: { freeRepos: { [PUBLIC_JID]: [{ id: "frpublic1", url: CATALOG_URL, name: "مكتبة عامة" }] } }, touch() {} };
}

test("صفحات Madara SSR تعرض بيانات JSON في مصدر HTML وتبقي SPA كما هي", async () => {
  resetFreeReposForTests();
  seed();
  const oldFetch = global.fetch;
  global.fetch = async () => ({ ok: true, status: 200, headers: new Headers(), text: async () => JSON.stringify(doc) });
  try {
    const workRes = response();
    await handleMangaWebRequest({ method: "GET" }, workRes, new URL("http://local/manga/frpublic1~musashi-way/"), ["manga", "frpublic1~musashi-way"]);
    assert.equal(workRes.statusCode, 200);
    assert.match(workRes.body, /\.page-item-detail/);
    assert.match(workRes.body, /\.listing-chapters_wrap/);
    assert.match(workRes.body, /طريق موساشي/);
    assert.match(workRes.body, /href="\/manga\/frpublic1~musashi-way\/chapter-1\/"/);
    assert.match(workRes.body, /og:site_name/);

    const chapterRes = response();
    await handleMangaWebRequest({ method: "GET" }, chapterRes, new URL("http://local/manga/frpublic1~musashi-way/chapter-1/"), ["manga", "frpublic1~musashi-way", "chapter-1"]);
    assert.equal(chapterRes.statusCode, 200);
    assert.match(chapterRes.body, /class="reading-content"/);
    assert.match(chapterRes.body, /class="wp-manga-chapter-img" src="https:\/\/cdn\.example\.org\/1\.jpg"/);

    const searchRes = response();
    await handleMadaraRootSearch(new URL("http://local/?s=%D9%85%D9%88%D8%B3%D8%A7%D8%B4%D9%8A&post_type=wp-manga"), searchRes);
    assert.equal(searchRes.statusCode, 200);
    assert.match(searchRes.body, /نتائج البحث/);
    assert.match(searchRes.body, /\.post-title/);

    const spaRes = response();
    await handleMangaWebRequest({ method: "GET" }, spaRes, new URL("http://local/manga?t=preview"), ["manga"]);
    assert.equal(spaRes.statusCode, 200);
    assert.match(spaRes.body, /MUSASHI/i);
    assert.equal(spaRes.headers["Content-Type"], "text/html; charset=utf-8");
  } finally {
    global.fetch = oldFetch;
    resetFreeReposForTests();
  }
});
