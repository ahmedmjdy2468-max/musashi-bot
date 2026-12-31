import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { episodeRows, animeProviderConfigured } from "../modules/search/anime_flow.js";

test("sticker pack never sends singles on failure", async () => {
  const src = fs.readFileSync(new URL("../lib/stickerPackApi.js", import.meta.url), "utf8");
  assert.ok(!src.includes('mode: "fallback"'));
  assert.ok(!/sendMessage\([^)]*sticker/.test(src));
  assert.ok(src.includes('trayIconFileName: "tray_icon.webp"'));
  assert.ok(src.includes("attempt <= 2"));
});

test("anime episode picker rows + provider honesty", () => {
  const rows = episodeRows({ id: "anilist:20", episodes: 220 }, { page: 1 });
  assert.equal(rows.length, 11);
  assert.equal(rows[0].id, ".انمي_حلقة anilist:20 1");
  assert.match(rows[10].id, /انمي_حلقات anilist:20 2/);
  assert.equal(animeProviderConfigured({}), false);
  assert.equal(animeProviderConfigured({ ANIME_PROVIDER_URL: "https://x" }), true);
});
