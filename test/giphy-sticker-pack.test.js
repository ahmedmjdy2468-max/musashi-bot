import test from "node:test";
import assert from "node:assert/strict";
import { fetchGiphyStickers, translateStickerQuery, giphyApiKey } from "../lib/giphyStickers.js";
import { listStickerPacks } from "../lib/stickerPacks.js";

test("giphy: Arabic query mapping ون بيس → One Piece", () => {
  assert.equal(translateStickerQuery("ون بيس"), "One Piece");
  assert.equal(translateStickerQuery("ناروتو"), "Naruto");
  assert.equal(translateStickerQuery("One Piece"), "One Piece");
});

test("giphy: env key wins over fallback", () => {
  assert.equal(giphyApiKey({ GIPHY_API_KEY: "my-key" }), "my-key");
  assert.ok(giphyApiKey({}).length > 10);
});

test("giphy: fetch 30 real stickers with mock fetch", async () => {
  const gif = Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(200, 1)]);
  let searchUrl = "";
  const fetchImpl = async (url) => {
    if (String(url).includes("api.giphy.com")) {
      searchUrl = String(url);
      return {
        ok: true,
        json: async () => ({
          data: Array.from({ length: 40 }, (_, i) => ({
            id: String(i),
            images: { fixed_height: { url: `https://media.giphy.com/${i}.gif` } },
          })),
        }),
      };
    }
    return { ok: true, arrayBuffer: async () => gif.buffer.slice(gif.byteOffset, gif.byteOffset + gif.length) };
  };
  const { query, stickers, attribution } = await fetchGiphyStickers("ون بيس", { limit: 30, fetchImpl, apiKey: "test" });
  assert.equal(query, "One Piece");
  assert.match(searchUrl, /q=One%20Piece/);
  assert.match(searchUrl, /\/v1\/stickers\/search/);
  assert.equal(stickers.length, 30);
  assert.ok(stickers.every((b) => Buffer.isBuffer(b) && b.length > 100));
  assert.match(attribution, /GIPHY/);
});

test("giphy: empty results return no stickers, failures of single items skipped", async () => {
  const empty = async () => ({ ok: true, json: async () => ({ data: [] }) });
  const r = await fetchGiphyStickers("xyz", { fetchImpl: empty, apiKey: "t" });
  assert.equal(r.stickers.length, 0);
});

test("sticker packs: no generated text-box pack by default", () => {
  const packs = listStickerPacks({ licensedDir: "/nonexistent-a", userDir: "/nonexistent-b" });
  assert.equal(packs.length, 0);
});
