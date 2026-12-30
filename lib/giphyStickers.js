/**
 * 🔱 MUSASHI BOT · lib/giphyStickers.js
 * جلب ملصقات حقيقية من Giphy (لا توليد مربعات نصية).
 * المفتاح من البيئة GIPHY_API_KEY، واحتياطياً المفتاح العام الموجود أصلاً
 * في المشروع (search_sticker.js) حتى لا تنكسر الميزة قبل ضبط البيئة.
 */
import { normalizePackName } from "./stickerPacks.js";

const FALLBACK_GIPHY_KEY = "GlVGYHkr3WSBnllca54iNt0yFbjz7L65";
export const GIPHY_ATTRIBUTION = "Powered by GIPHY";

export function giphyApiKey(env = process.env) {
  return String(env?.GIPHY_API_KEY || "").trim() || FALLBACK_GIPHY_KEY;
}

/** تحويل أسماء عربية شائعة إلى كلمات بحث إنجليزية يفهمها Giphy. */
export const ARABIC_QUERY_MAP = {
  "ون بيس": "One Piece",
  "ونبيس": "One Piece",
  "لوفي": "Monkey D Luffy",
  "زورو": "Roronoa Zoro",
  "سانجي": "Sanji One Piece",
  "ناروتو": "Naruto",
  "ساسكي": "Sasuke",
  "غوكو": "Goku",
  "دراغون بول": "Dragon Ball",
  "هجوم العمالقة": "Attack on Titan",
  "ايرين": "Eren Yeager",
  "ليفاي": "Levi Ackerman",
  "قاتل الشياطين": "Demon Slayer",
  "تانجيرو": "Tanjiro",
  "جوجوتسو": "Jujutsu Kaisen",
  "غوجو": "Gojo Satoru",
  "سوكونا": "Sukuna",
  "موساشي": "Musashi samurai",
  "انمي": "anime",
  "أنمي": "anime",
  "قطط": "cats",
  "كلاب": "dogs",
  "ضحك": "funny",
  "حب": "love",
  "صباح الخير": "good morning",
  "مساء الخير": "good evening",
  "مبروك": "congratulations",
  "شكرا": "thank you",
  "عيد ميلاد": "happy birthday",
  "رمضان": "Ramadan",
  "كرة قدم": "football soccer",
  "ريال مدريد": "Real Madrid",
  "برشلونة": "Barcelona FC",
  "الهلال": "Al Hilal",
  "النصر": "Al Nassr",
};

export function translateStickerQuery(query) {
  const raw = String(query || "").trim();
  if (!raw) return "";
  const normalized = normalizePackName(raw);
  for (const [ar, en] of Object.entries(ARABIC_QUERY_MAP)) {
    if (normalizePackName(ar) === normalized) return en;
  }
  // استبدال جزئي: «حزمة ون بيس الحمراء» → One Piece + الباقي
  let out = raw;
  for (const [ar, en] of Object.entries(ARABIC_QUERY_MAP)) {
    if (out.includes(ar)) out = out.split(ar).join(en);
  }
  return out.trim() || raw;
}

function pickImageUrl(item) {
  const images = item?.images || {};
  return (
    images.fixed_height?.url ||
    images.downsized_medium?.url ||
    images.original?.url ||
    images.fixed_width?.url ||
    ""
  );
}

const MAX_STICKER_BYTES = 3 * 1024 * 1024;

/**
 * يجلب حتى `limit` ملصقاً حقيقياً من Giphy كـ Buffers.
 * fetchImpl قابل للحقن للاختبارات (mock).
 */
export async function fetchGiphyStickers(query, { limit = 30, fetchImpl = fetch, apiKey = giphyApiKey() } = {}) {
  const searchQuery = translateStickerQuery(query);
  if (!searchQuery) throw new Error("اكتب اسم الحزمة بعد الأمر");
  const want = Math.max(1, Math.min(30, limit));
  const url =
    `https://api.giphy.com/v1/stickers/search?api_key=${encodeURIComponent(apiKey)}` +
    `&q=${encodeURIComponent(searchQuery)}&limit=50&offset=0&rating=pg-13&lang=ar`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Giphy HTTP ${res.status}`);
  const data = await res.json();
  const items = (Array.isArray(data?.data) ? data.data : [])
    .map((item) => ({ id: item?.id, url: pickImageUrl(item) }))
    .filter((x) => x.url);
  const seen = new Set();
  const unique = items.filter((x) => (seen.has(x.url) ? false : (seen.add(x.url), true)));
  if (!unique.length) return { query: searchQuery, stickers: [], attribution: GIPHY_ATTRIBUTION };

  const stickers = [];
  const queue = [...unique];
  async function worker() {
    while (queue.length && stickers.length < want) {
      const next = queue.shift();
      try {
        const r = await fetchImpl(next.url, { signal: AbortSignal.timeout(30000) });
        if (!r.ok) continue;
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length < 100 || buf.length > MAX_STICKER_BYTES) continue;
        if (stickers.length < want) stickers.push(buf);
      } catch { /* ملصق واحد فاشل لا يوقف الحزمة */ }
    }
  }
  await Promise.all(Array.from({ length: 5 }, worker));
  return { query: searchQuery, stickers: stickers.slice(0, want), attribution: GIPHY_ATTRIBUTION };
}
