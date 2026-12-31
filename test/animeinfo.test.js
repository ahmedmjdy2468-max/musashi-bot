import assert from "node:assert/strict";
import { test, beforeEach } from "node:test";

import {
  configureAnimeInfo,
  resetAnimeInfo,
  clearAnimeInfoCache,
  searchAnime,
  getAnimeInfo,
  stripHtml,
} from "../core/animeinfo.js";

let calls = [];
let failAniList = false;
let failKitsu = false;

const ANILIST_SEARCH_FIXTURE = {
  data: {
    Page: {
      media: [
        {
          id: 20,
          idMal: 20,
          title: { romaji: "NARUTO", english: "Naruto", native: "NARUTO-ナルト-" },
          episodes: 220,
          duration: 23,
          genres: ["Action", "Adventure", "Comedy"],
          averageScore: 80,
          description: "Naruto Uzumaki, a hyperactive ninja.<br>Hidden Leaf village. <i>Believe it!</i>",
          coverImage: { large: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx20-t2Nf2B90NQ5m.jpg" },
          status: "FINISHED",
          format: "TV",
          seasonYear: 2002,
          siteUrl: "https://anilist.co/anime/20",
          trailer: { id: "-G9BqkgZXRA", site: "youtube" },
        },
        {
          id: 16498,
          idMal: 17389,
          title: { romaji: "Naruto: Shippuuden", english: "Naruto: Shippuden" },
          episodes: 500,
          duration: 23,
          genres: ["Action", "Adventure"],
          averageScore: 86,
          description: null,
          coverImage: { large: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx16498-C6FPmWm59CyC.jpg" },
          status: "FINISHED",
          format: "TV",
          seasonYear: 2007,
          siteUrl: "https://anilist.co/anime/16498",
          trailer: null,
        },
      ],
    },
  },
};

const ANILIST_BY_ID_FIXTURE = {
  data: {
    Media: ANILIST_SEARCH_FIXTURE.data.Page.media[0],
  },
};

const KITSU_SEARCH_FIXTURE = {
  data: [
    {
      id: "1555",
      attributes: {
        canonicalTitle: "Naruto Shippuden",
        titles: { en: "Naruto Shippuden" },
        episodeCount: 500,
        episodeLength: 24,
        averageRating: "83.54",
        startDate: "2007-02-15",
        status: "finished",
        subtype: "TV",
        synopsis: "Two and a half years have passed since Naruto left Konoha.",
        posterImage: { large: "https://media.kitsu.io/anime/poster_images/1555/large.jpg" },
        slug: "naruto-shippuden",
        youtubeVideoId: "ikBSKiGtyRs",
      },
    },
  ],
};

const KITSU_BY_ID_FIXTURE = { data: KITSU_SEARCH_FIXTURE.data[0] };

function makeResponse(json, { ok = true, status = 200 } = {}) {
  return {
    ok,
    status,
    json: async () => json,
  };
}

function mockFetch() {
  return async (url, init = {}) => {
    const u = String(url);
    calls.push(u);
    if (u.includes("graphql.anilist.co")) {
      if (failAniList) return makeResponse({}, { ok: false, status: 500 });
      let variables = {};
      try {
        variables = JSON.parse(init.body || "{}").variables || {};
      } catch {}
      if (variables.id != null) return makeResponse(ANILIST_BY_ID_FIXTURE);
      return makeResponse(ANILIST_SEARCH_FIXTURE);
    }
    if (u.includes("kitsu.io")) {
      if (failKitsu) return makeResponse({}, { ok: false, status: 503 });
      if (u.includes("/anime/") && !u.includes("filter[text]")) return makeResponse(KITSU_BY_ID_FIXTURE);
      return makeResponse(KITSU_SEARCH_FIXTURE);
    }
    throw new Error(`Unexpected URL: ${u}`);
  };
}

beforeEach(() => {
  calls = [];
  failAniList = false;
  failKitsu = false;
  resetAnimeInfo();
  configureAnimeInfo({ fetchImpl: mockFetch() });
});

test("1) AniList search primary: normalized results tagged AniList with honest fields", async () => {
  const { results, source, fallback } = await searchAnime("naruto", { limit: 5 });
  assert.equal(source, "AniList");
  assert.equal(fallback, false);
  assert.ok(calls.every((c) => c.includes("graphql.anilist.co")));
  assert.equal(results.length, 2);
  const [naruto, shippuden] = results;
  assert.equal(naruto.id, "anilist:20");
  assert.equal(naruto.title, "ناروتو");
  assert.equal(naruto.episodes, 220);
  assert.equal(naruto.score, 80);
  assert.equal(naruto.statusAr, "مكتمل");
  assert.equal(naruto.formatAr, "مسلسل");
  assert.equal(naruto.malUrl, "https://myanimelist.net/anime/20");
  assert.equal(naruto.trailerUrl, "https://youtu.be/-G9BqkgZXRA");
  assert.ok(naruto.description.includes("Hidden Leaf village"));
  assert.ok(!naruto.description.includes("<br>"));
  assert.equal(shippuden.episodes, 500);
});

test("2) Kitsu fallback when AniList is down: results still honest and tagged", async () => {
  failAniList = true;
  const { results, source, fallback, primaryError } = await searchAnime("naruto", { limit: 5 });
  assert.equal(source, "Kitsu");
  assert.equal(fallback, true);
  assert.ok(primaryError && /تعذّر|AniList/.test(primaryError));
  assert.equal(results.length, 1);
  const r = results[0];
  assert.equal(r.id, "kitsu:1555");
  assert.equal(r.title, "ناروتو شيبودن");
  assert.equal(r.episodes, 500);
  assert.equal(r.statusAr, "مكتمل");
  assert.equal(r.formatAr, "مسلسل");
  assert.equal(r.year, 2007);
  assert.equal(r.trailerUrl, "https://youtu.be/ikBSKiGtyRs");
  assert.equal(r.malUrl, null);
});

test("3) Both sources down: Arabic error stays honest without vendor names", async () => {
  failAniList = true;
  failKitsu = true;
  await assert.rejects(
    () => searchAnime("naruto", { limit: 5 }),
    (err) => err.message.includes("تعذّر") && !/AniList|Kitsu|API/.test(err.message)
  );
});

test("4) getAnimeInfo by plain number routes to AniList id fetch", async () => {
  const info = await getAnimeInfo("20");
  assert.equal(info.id, "anilist:20");
  assert.equal(info.title, "ناروتو"); assert.equal(info.titleOriginal, "NARUTO");
  assert.equal(info.episodes, 220);
});

test("5) getAnimeInfo by kitsu: prefix routes to Kitsu", async () => {
  const info = await getAnimeInfo("kitsu:1555");
  assert.equal(info.id, "kitsu:1555");
  assert.equal(info.source, "Kitsu");
  assert.equal(info.title, "ناروتو شيبودن");
});

test("6) getAnimeInfo by name resolves top search result", async () => {
  const info = await getAnimeInfo("naruto");
  assert.equal(info.id, "anilist:20");
  assert.equal(info.title, "ناروتو"); assert.equal(info.titleOriginal, "NARUTO");
});

test("7) Cache: repeated identical search hits network once", async () => {
  await searchAnime("naruto", { limit: 5 });
  const callsAfterFirst = calls.length;
  await searchAnime("naruto", { limit: 5 });
  assert.equal(calls.length, callsAfterFirst);
  clearAnimeInfoCache();
  await searchAnime("naruto", { limit: 5 });
  assert.ok(calls.length > callsAfterFirst);
});

test("8) stripHtml decodes entities and collapses whitespace", () => {
  assert.equal(stripHtml("<br>Hello &amp; <i>world</i>&nbsp;!"), "Hello & world !");
});

test("9) Empty query throws Arabic guidance", async () => {
  await assert.rejects(() => searchAnime("   "), /اكتب اسم الأنمي/);
});

test("10) Anime card formatting via module: Arabic card without vendor links", async () => {
  const mod = await import("../modules/search/anime_info.js");
  const info = await getAnimeInfo("20");
  const card = mod.formatAnimeCard(info);
  assert.ok(card.includes("ناروتو")); assert.ok(card.includes("NARUTO"));
  assert.ok(card.includes("بيانات عربية"));
  assert.ok(!card.includes("https://myanimelist.net/anime/20"));
  assert.ok(!/AniList|Kitsu|MyAnimeList/.test(card));
  assert.ok(card.includes("220"));
  assert.ok(card.includes("مكتمل"));
});
