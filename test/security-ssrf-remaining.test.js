import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import {
  normalizeSourceBase, buildMirrorAdapter,
  setMangaHostResolverForTests, setMangaHttpGetForTests,
  resetMangaSourcesUserForTests,
} from "../core/mangaSourcesUser.js";
import { normalizeFreeRepoUrl, fetchFreeRepoDoc } from "../core/mangaFreeRepos.js";
import { normalizeOrigin, testMadaraSite } from "../core/mangasources/madara.js";
import { validateGameEntry } from "../core/gameCatalog.js";
import { validateSafeUrl } from "../modules/tools/viewonce_and_fetch.js";
import { downloadMediafire } from "../lib/downloaders.js";

const require = createRequire(import.meta.url);
const sc = require("../manga-site/backend/sources/source-catalog.js");
const pushLib = require("../manga-site/backend/lib/push.js");

const DANGEROUS = [
  "::ffff:7f00:1", "::ffff:127.0.0.1", "::7f00:1", "0:0:0:0:0:ffff:7f00:1",
  "64:ff9b::a9fe:a9fe", "2002:7f00:1::1", "2001:0:7f00:1::1",
  "fe90::1", "fd00::1", "ff02::1", "2001:db8::1", "169.254.169.254",
];

test("manga mirror: IPv6 mapped/مضمّن مرفوض في الرابط وDNS", async () => {
  assert.equal(normalizeSourceBase("https://user:pass@mirror.example.com/api"), null);
  setMangaHostResolverForTests(async () => [{ address: "::ffff:7f00:1", family: 6 }]);
  let called = false;
  setMangaHttpGetForTests(async () => { called = true; return { status: 200, body: "{}" }; });
  try {
    const adapter = buildMirrorAdapter("https://mirror.example.com", "x");
    await assert.rejects(adapter.search("q"), /MIRROR_HOST_BLOCKED/);
    assert.equal(called, false, "لا طلب قبل رفض DNS الداخلي");
  } finally { resetMangaSourcesUserForTests(); }
});

test("manga mirror: uuid يُرمَّز وbaseUrl الصفحات الداخلي مرفوض", async () => {
  setMangaHostResolverForTests(async () => [{ address: "93.184.216.34", family: 4 }]);
  const seen = [];
  setMangaHttpGetForTests(async (url) => {
    seen.push(url);
    return { status: 200, body: JSON.stringify({
      baseUrl: "https://[::ffff:7f00:1]", chapter: { hash: "h", data: ["p1.jpg"] },
    }) };
  });
  try {
    const adapter = buildMirrorAdapter("https://mirror.example.com", "x");
    await assert.rejects(adapter.chapterPages("../../admin?x=1"), /NO_PAGES/);
    assert.match(seen[0], /at-home\/server\/\.\.%2F\.\.%2Fadmin%3Fx%3D1/);
  } finally { resetMangaSourcesUserForTests(); }
});

test("free repo + madara + game catalog + fetch tool: لا تجاوز IPv6", async () => {
  for (const ip of DANGEROUS) {
    const lit = ip.includes(":") ? `[${ip}]` : ip;
    assert.equal(normalizeFreeRepoUrl(`https://${lit}/r.json`), null, `free ${ip}`);
    assert.equal(normalizeOrigin(`https://${lit}`), null, `madara ${ip}`);
    assert.throws(() => validateSafeUrl(`https://${lit}/x`), /داخلية/, `fetch ${ip}`);
    assert.equal(sc.isPrivateIp(ip), true, `catalog ${ip}`);
    assert.equal(pushLib.isPrivateIp(ip), true, `push ${ip}`);
  }
  assert.equal(normalizeFreeRepoUrl("https://[::ffff:808:808]/r.json"),
    "https://[::ffff:808:808]/r.json");
  assert.equal(normalizeOrigin("https://cdn.example.com"), "https://cdn.example.com");
  assert.equal((await testMadaraSite("https://[::ffff:7f00:1]")).ok, false);
  const entry = { id: "ext-game", name: "لعبة خارجية", category: "أركيد",
    type: "link", url: "https://[64:ff9b::a9fe:a9fe]/g", description: "وصف اللعبة هنا" };
  assert.throws(() => validateGameEntry(entry, []), /خاصة/);
  assert.equal(validateSafeUrl("https://example.com/x"), "https://example.com/x");
});

test("free repo: صفحات/أغلفة داخلية تُصفّى من المستند", async () => {
  const doc = { format: "musashi-manga-repo", manga: [{ id: "a", title: "عمل",
    cover: "https://[::ffff:7f00:1]/c.jpg",
    chapters: [{ number: "1", pages: [
      "https://[::ffff:7f00:1]/p.jpg", "https://cdn.example.com/p.jpg"] }] }] };
  const out = await fetchFreeRepoDoc("https://cdn.example.com/r.json",
    { fetchImpl: async () => JSON.stringify(doc) });
  assert.equal(out.ok, true);
  assert.equal(out.manga[0].cover, "");
  assert.deepEqual(out.manga[0].chapters[0].pages, ["https://cdn.example.com/p.jpg"]);
});

test("MediaFire: مضيف غير حقيقي يُرفض قبل أي مزوّد", async () => {
  await assert.rejects(downloadMediafire("https://mediafire.com@127.0.0.1/file"),
    /غير صالح/);
  await assert.rejects(downloadMediafire("https://[::ffff:7f00:1]/file"),
    /غير صالح/);
});
