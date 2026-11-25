/**
 * 🔱 MUSASHI BOT · modules/search/anime_ranking.js
 * تصنيف أفضل الأنمي والمانجا عالمياً (Jikan / MyAnimeList + بديل AniList GraphQL تلقائي).
 * إرسال قياسي مضمون الوصول (صورة المركز الأول + القائمة الكاملة) دون أي رسائل مخفية.
 */
import { IDENTITY } from "../../core/theme.js";

const cache = new Map();
const TTL = 30 * 60 * 1000;

async function fetchFromJikan(kind, type) {
  const url = `https://api.jikan.moe/v4/top/${kind}?type=${encodeURIComponent(type)}&limit=10`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(12000),
    headers: { "User-Agent": "MusashiBot/5.0" },
  });
  if (!res.ok) throw new Error(`Jikan HTTP ${res.status}`);
  const data = await res.json();
  const list = Array.isArray(data?.data) ? data.data : [];
  return list.map((item) => ({
    title: item.title || item.title_english || "بدون عنوان",
    score: item.score ? `${item.score}/10` : "—",
    episodes: item.episodes || null,
    chapters: item.chapters || null,
    poster: item.images?.jpg?.large_image_url || item.images?.jpg?.image_url || null,
  }));
}

async function fetchFromAniList(kind, type) {
  const mediaType = kind === "manga" ? "MANGA" : "ANIME";
  const formatMap = {
    tv: "TV",
    movie: "MOVIE",
    ova: "OVA",
    special: "SPECIAL",
    manga: "MANGA",
    lightnovel: "NOVEL",
    manhwa: "MANGA",
    manhua: "MANGA",
  };
  const format = formatMap[type] || (kind === "manga" ? "MANGA" : "TV");
  const query = `
    query ($type: MediaType, $format: MediaFormat) {
      Page(page: 1, perPage: 10) {
        media(type: $type, format: $format, sort: SCORE_DESC) {
          title { romaji english }
          averageScore
          episodes
          chapters
          coverImage { large }
        }
      }
    }
  `;
  const res = await fetch("https://graphql.anilist.co", {
    method: "POST",
    signal: AbortSignal.timeout(12000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { type: mediaType, format } }),
  });
  if (!res.ok) throw new Error(`AniList HTTP ${res.status}`);
  const data = await res.json();
  const list = data?.data?.Page?.media || [];
  return list.map((item) => ({
    title: item.title?.english || item.title?.romaji || "بدون عنوان",
    score: item.averageScore ? `${(item.averageScore / 10).toFixed(1)}/10` : "—",
    episodes: item.episodes || null,
    chapters: item.chapters || null,
    poster: item.coverImage?.large || null,
  }));
}

async function fetchTop(kind, type) {
  const key = `${kind}:${type}`;
  const hit = cache.get(key);
  if (hit && Date.now() < hit.exp) return hit.data;

  let list = [];
  try {
    list = await fetchFromJikan(kind, type);
  } catch {}
  if (!list.length) {
    try {
      list = await fetchFromAniList(kind, type);
    } catch {}
  }
  if (list.length) cache.set(key, { data: list, exp: Date.now() + TTL });
  return list;
}

const handler = async (m, { command, args = [], conn }) => {
  const isManga = command === "توب_مانجا" || command === "افضل_مانجا";
  const arg = String(args[0] || "").trim();

  const animeTypes = {
    مسلسلات: "tv",
    افلام: "movie",
    أفلام: "movie",
    اوفا: "ova",
    خاص: "special",
  };
  const mangaTypes = {
    مانجا: "manga",
    مانهوا: "manhwa",
    مانها: "manhua",
    رواية: "lightnovel",
  };

  const type = isManga ? mangaTypes[arg] || "manga" : animeTypes[arg] || "tv";

  try {
    const list = await fetchTop(isManga ? "manga" : "anime", type);
    if (!list.length) return m.reply("❌ تعذّر جلب قائمة التصنيف حالياً. حاول بعد قليل.");

    const lines = list.map((item, i) => {
      const count = isManga
        ? item.chapters ? ` · 📖 ${item.chapters} فصل` : ""
        : item.episodes ? ` · 🎬 ${item.episodes} حلقة` : "";
      return `┃ *${i + 1}.* ${item.title}\n┃    ⭐ ${item.score}${count}`;
    });

    const summary = [
      `╭─┈─┈─⟞ 🏆 ${isManga ? "أفضل 10 مانجا عالمياً" : "أفضل 10 أنمي عالمياً"} ⟝─┈─┈─╮`,
      ...lines,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      isManga
        ? `> 💡 أنواع متاحة: *.توب_مانجا مانهوا* · *.توب_مانجا رواية*`
        : `> 💡 أنواع متاحة: *.توب_انمي افلام* · *.توب_انمي اوفا*`,
      `> *${IDENTITY.signature}*`,
    ].join("\n");

    const topPoster = list[0]?.poster;
    if (topPoster && typeof conn?.sendMessage === "function") {
      try {
        await conn.sendMessage(
          m.chat,
          { image: { url: topPoster }, caption: summary },
          { quoted: m }
        );
        return;
      } catch {}
    }

    return m.reply(summary);
  } catch (err) {
    return m.reply(`❌ تعذّر جلب التصنيف حالياً: ${err?.message || "حاول لاحقاً"}`);
  }
};

handler.command = ["توب_انمي", "افضل_انمي", "توب_مانجا", "افضل_مانجا"];
handler.category = "search";
handler.usage = ["توب_انمي [افلام|اوفا]", "توب_مانجا [مانهوا|رواية]"];
handler.desc = "عرض قائمة أفضل 10 أنمي أو مانجا عالمياً حسب MyAnimeList و AniList";

export default handler;
