import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  ARABIC_PLATFORMS,
  arabicAnimeTitle,
  animeSearchTerm,
  arabicPlatformsFor,
  fetchArabicServers,
  genreAr,
  tmdbSearchArabic,
  validArabicServers,
} from "../lib/arabicMedia.js";
import { arabicAnimePlatformsCard } from "../modules/search/anime_flow.js";
import { arabicMoviePlatformsCard } from "../modules/movies/movie.js";

test("official Arabic platforms only, https, by kind", () => {
  assert.ok(arabicPlatformsFor("anime").some((p) => p.id === "crunchyroll"));
  assert.ok(arabicPlatformsFor("anime").some((p) => p.id === "spacetoongo"));
  assert.ok(arabicPlatformsFor("movie").some((p) => p.id === "shahid"));
  assert.ok(arabicPlatformsFor("series").some((p) => p.id === "osnplus"));
  for (const p of ARABIC_PLATFORMS) assert.match(p.url, /^https:\/\//);
});

test("curated Arabic titles, no machine translation of names", () => {
  assert.equal(arabicAnimeTitle("Naruto"), "ناروتو");
  assert.equal(arabicAnimeTitle("Attack on Titan"), "هجوم العمالقة");
  assert.equal(arabicAnimeTitle("Some Unknown Show XYZ"), null);
  assert.equal(animeSearchTerm("ناروتو"), "naruto");
  assert.equal(animeSearchTerm("Naruto"), "Naruto");
  assert.equal(genreAr("Action"), "أكشن");
});

test("TMDB Arabic metadata: unconfigured is honest, configured uses ar-SA", async () => {
  const off = await tmdbSearchArabic("فيلم", { env: {} });
  assert.deepEqual(off, { configured: false, results: [] });
  let seenUrl = "";
  const on = await tmdbSearchArabic("الرسالة", {
    env: { TMDB_API_KEY: "test-key" },
    fetchImpl: async (url) => {
      seenUrl = String(url);
      return { ok: true, json: async () => ({ results: [{ id: 1, title: "الرسالة", overview: "نبذة عربية", release_date: "1976-01-01", vote_average: 8.1, poster_path: "/x.jpg" }] }) };
    },
  });
  assert.match(seenUrl, /language=ar-SA/);
  assert.equal(on.results[0].title, "الرسالة");
  assert.equal(on.results[0].overview, "نبذة عربية");
});

test("licensed Arabic provider: unconfigured honest, servers https + Arabic first", async () => {
  assert.deepEqual(await fetchArabicServers({ id: "1", env: {} }), { configured: false, servers: [] });
  const servers = validArabicServers([
    { name: "EN", quality: "720p", url: "https://example.com/en" },
    { name: "عربي", quality: "1080p", url: "https://example.com/ar", arabic: true },
    { name: "bad", quality: "x", url: "http://example.com/bad" },
    { name: "js", quality: "x", url: "javascript:alert(1)" },
  ]);
  assert.equal(servers.length, 2);
  assert.equal(servers[0].name, "عربي");
});

test("platform cards: Arabic, غير مهيأة, green CTA buttons, no raw links in body", () => {
  for (const card of [
    arabicAnimePlatformsCard({ title: "ناروتو" }, 1),
    arabicMoviePlatformsCard({ title: "فيلم عربي", type: "movie" }),
  ]) {
    assert.match(card.body, /غير مهيأة/);
    assert.match(card.body, /منصات|رسمياً بالعربية/);
    assert.doesNotMatch(card.body, /https?:\/\//);
    assert.ok(card.buttons.length >= 2);
    for (const b of card.buttons) assert.equal(b.name, "cta_url");
  }
});

test("no foreign pirated episode/movie sources remain in touched surfaces", () => {
  for (const f of ["modules/movies/movie.js", "modules/downloads/anime.js", "modules/search/anime_flow.js", "lib/apiHelper.js", "lib/arabicMedia.js"]) {
    const src = fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /moviebox|witanime|ia-movies/i, f);
  }
});
