import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { episodeRows, animeProviderConfigured, createAnimeFlowHandler, episodeQualityCard } from "../modules/search/anime_flow.js";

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

test("anime quality handler sends green CTA buttons to licensed provider, never looping rows", async () => {
  const sent = [];
  const handler = createAnimeFlowHandler({
    env: { ANIME_PROVIDER_URL: "https://provider.example" },
    getAnimeInfo: async () => ({ id: "anilist:20", title: "Naruto", episodes: 220, score: 79 }),
    fetch: async (url) => {
      assert.match(String(url), /provider\.example\/episode\?id=anilist%3A20&ep=1/);
      return {
        ok: true,
        json: async () => ({
          servers: [
            { name: "رسمي", quality: "1080p", sizeMb: 350, url: "https://provider.example/watch/20/1/1080" },
            { name: "رسمي", quality: "720p", sizeMb: 180, url: "https://provider.example/watch/20/1/720" },
            { name: "غير آمن", quality: "480p", url: "http://provider.example/watch/20/1/480" },
            { name: "بلا رابط", quality: "360p" },
          ],
        }),
      };
    },
    sendInteractiveCard: async (conn, jid, card, quoted) => sent.push({ jid, card }),
  });
  const replies = [];
  const m = { chat: "123@s.whatsapp.net", reply: async (t) => replies.push(t), react: async () => {} };
  await handler(m, { conn: {}, text: "anilist:20 1", command: "انمي_حلقة" });
  assert.equal(replies.length, 0);
  assert.equal(sent.length, 1);
  const { card } = sent[0];
  assert.equal(card.buttons.length, 2, "only valid https provider servers become buttons");
  for (const b of card.buttons) {
    assert.equal(b.name, "cta_url");
    const params = JSON.parse(b.buttonParamsJson);
    assert.match(params.url, /^https:\/\/provider\.example\/watch\//);
    assert.ok(!params.display_text.includes(".انمي_حلقة"), "button must not re-send the episode command");
  }
  assert.ok(!card.body.includes("https://"), "provider URL lives in the button, never raw text");
  assert.ok(!JSON.stringify(card).includes("single_select"), "no looping section rows");
});

test("episodeQualityCard drops non-https and missing urls", () => {
  const card = episodeQualityCard({ title: "Naruto" }, 2, [
    { name: "a", quality: "1080p", url: "https://provider.example/a" },
    { name: "b", quality: "720p", url: "javascript:alert(1)" },
    null,
  ]);
  assert.equal(card.buttons.length, 1);
  assert.equal(card.servers.length, 1);
});
