/**
 * 🎌 MUSASHI BOT · test/anime-web.test.js
 * بوابة «موساشي أنمي»: .انمي/.أنمي/.اخبار_انمي → بطاقة بزر CTA أخضر واحد
 * «افتح موساشي أنمي» إلى /anime، بلا رابط طويل/توكن/رقم في النص،
 * وبلا GAMES_URL بطاقة إرشادية بلا أزرار. صورة الأنمي صارت .صورة_انمي.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

test("بطاقة الأنمي: زر CTA واحد إلى /anime وبلا رابط/توكن في النص", async () => {
  const prev = process.env.GAMES_URL;
  process.env.GAMES_URL = "https://musashi.example";
  try {
    const mod = await import("../modules/search/anime_web.js");
    assert.deepEqual(mod.default.command, ["انمي", "أنمي", "اخبار_انمي", "أخبار_انمي"]);
    const card = mod.animeWebCard();
    assert.equal(card.buttons.length, 1, "زر واحد بالضبط");
    assert.equal(card.buttons[0].name, "cta_url");
    const params = JSON.parse(card.buttons[0].buttonParamsJson);
    assert.match(params.display_text, /افتح موساشي أنمي/);
    assert.match(params.url, /^https:\/\/musashi\.example\/anime\/\?v=[^&]+$/, "رابط قانوني مرقّم النسخة /anime/?v=<build>");
    for (const text of [card.title, card.body, card.fallbackBody]) {
      assert.doesNotMatch(text, /https?:\/\//);
      assert.doesNotMatch(text, /[?&](t|token|u|c)=/);
      assert.doesNotMatch(text, /\d{9,}/, "لا رقم هاتف في النص");
    }
    assert.match(card.body, /موساشي أنمي/);
    const src = read("modules/search/anime_web.js");
    assert.doesNotMatch(src, /signWebToken|mangaLink/);
  } finally {
    if (prev === undefined) delete process.env.GAMES_URL;
    else process.env.GAMES_URL = prev;
  }
});

test("بلا GAMES_URL: لا أزرار ورسالة ضبط واضحة", async () => {
  const prevGames = process.env.GAMES_URL;
  const prevPublic = process.env.PUBLIC_WEB_URL;
  delete process.env.GAMES_URL;
  delete process.env.PUBLIC_WEB_URL;
  try {
    const { animeWebCard } = await import("../modules/search/anime_web.js");
    const card = animeWebCard();
    assert.equal(card.buttons.length, 0);
    assert.match(card.body, /خدمة الموقع غير جاهزة/);
    assert.doesNotMatch(card.body, /GAMES_URL/);
    const { animeSiteLink, ANIME_SITE_PATH } = await import("../lib/animeSiteLink.js");
    assert.equal(ANIME_SITE_PATH, "/anime");
    assert.equal(animeSiteLink(), null);
  } finally {
    if (prevGames !== undefined) process.env.GAMES_URL = prevGames;
    if (prevPublic !== undefined) process.env.PUBLIC_WEB_URL = prevPublic;
  }
});

test("لا تعارض: صورة الأنمي انتقلت إلى .صورة_انمي والميزة محفوظة", () => {
  const showcase = read("modules/games/showcase.js");
  assert.match(showcase, /"صورة_انمي", "صورة_أنمي"/);
  assert.doesNotMatch(showcase, /handler\.command = \[[^\]]*"انمي"/);
  assert.doesNotMatch(showcase, /api\.waifu\.pics|nekos\.best/, "لا جلب صور من واجهات غير رسمية");
  assert.match(showcase, /افتح موساشي أنمي/);
  const features = read("core/features.js");
  assert.match(features, /commands: \["صورة_انمي", "صورة_أنمي", "توب_انمي", "توب_مانجا"\]/);
});

test("روابط الموقع في المركز واللوحة والمساعد", () => {
  const hub = read("lib/webgames/hub.html");
  assert.match(hub, /\["موساشي أنمي", "\/anime\/"/);
  assert.ok(hub.includes(String.raw`hub|chess\/?|games\/(?!gacha`), "قائمة سماح صريحة hub/chess/games بلا gacha/مانجا/أنمي");
  const panel = read("lib/panel/panelCore.js");
  assert.match(panel, /id: "anime"/);
  assert.match(panel, /href: "\/anime\/"/);
  const kb = read("web/server/assistantKb.js");
  assert.match(kb, /\.اخبار_انمي/);
  assert.match(kb, /المساعد موساشي/);
});
