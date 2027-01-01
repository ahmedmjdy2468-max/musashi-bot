/**
 * 🔱 MUSASHI BOT · modules/search/Pinterest.js
 * بحث صور بينترست متعدد المصادر (Siputzx + Nexray + Wallhaven + Wikimedia)
 * وإرسال مباشر لصور عالية الدقة (HD) بدون أعطال reply_status أو sendCarousel.
 */
import { IDENTITY } from "../../core/theme.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

const UA = "MusashiBot/5.0";

async function searchSiputzx(query) {
  const res = await fetch(`https://api.siputzx.my.id/api/s/pinterest?query=${encodeURIComponent(query)}`, {
    headers: { "user-agent": UA },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) return [];
  const json = await res.json();
  const arr = Array.isArray(json?.data) ? json.data : [];
  return arr
    .map((p) => ({
      url: p?.image_url || p?.images_url || p?.image,
      title: p?.grid_title || p?.title || p?.description || query,
      pinUrl: p?.pin || "",
    }))
    .filter((x) => x.url && /^https?:\/\//i.test(x.url));
}

async function searchNexrayPin(query) {
  const base = (process.env.NEXRAY_API_BASE || "https://api.nexray.web.id").replace(/\/+$/, "");
  const res = await fetch(`${base}/search/pinterest?q=${encodeURIComponent(query)}`, {
    headers: { "user-agent": UA },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) return [];
  const json = await res.json();
  const arr = Array.isArray(json?.result) ? json.result : Array.isArray(json?.data) ? json.data : [];
  return arr
    .map((p) => ({
      url: p?.images_url || p?.image_url || p?.image || p?.url,
      title: p?.grid_title || p?.title || p?.description || query,
      pinUrl: p?.pin || "",
    }))
    .filter((x) => x.url && /^https?:\/\//i.test(x.url));
}

async function searchWallhaven(query) {
  const res = await fetch(`https://wallhaven.cc/api/v1/search?q=${encodeURIComponent(query)}&purity=100`, {
    headers: { "user-agent": UA },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) return [];
  const json = await res.json();
  return (json?.data || [])
    .slice(0, 8)
    .map((w) => ({
      url: w?.path || w?.thumbs?.large,
      title: `${query} (${w?.resolution || "HD"})`,
      pinUrl: w?.short_url || w?.url || "",
    }))
    .filter((x) => x.url);
}

async function searchWikimedia(query) {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(query)}&gsrlimit=8&prop=imageinfo&iiprop=url|mime&iiurlwidth=1024&format=json`;
  const res = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) return [];
  const json = await res.json();
  const pages = Object.values(json?.query?.pages || {});
  return pages
    .map((p) => {
      const info = p?.imageinfo?.[0];
      if (!info || !/^image\/(jpeg|png|webp)/i.test(info.mime || "")) return null;
      return {
        url: info.thumburl || info.url,
        title: String(p.title || query).replace(/^File:/i, "").replace(/\.[^.]+$/, ""),
        pinUrl: info.descriptionurl || "",
      };
    })
    .filter(Boolean);
}

const handler = async (m, { conn, bot, text }) => {
  const q = String(text || "").trim();
  if (!q) {
    return m.reply("📌 *بحث بينترست*\nاكتب ما تريد البحث عنه بعد الأمر.\nمثال: *.بينترست anime samurai wallpaper*");
  }

  try {
    await m.react?.("⏳");
    let items = [];

    for (const fn of [searchSiputzx, searchNexrayPin, searchWallhaven, searchWikimedia]) {
      if (items.length) break;
      try {
        items = await fn(q);
      } catch {}
    }

    if (!items.length && bot?.Api?.search?.pinterestImages) {
      try {
        const res = await bot.Api.search.pinterestImages({ q });
        if (Array.isArray(res?.data) && res.data.length) {
          items = res.data
            .map((it) => ({ url: it.url, title: it.title || q, pinUrl: it.pinUrl || "" }))
            .filter((x) => x.url);
        }
      } catch {}
    }

    if (!items.length) {
      await m.react?.("❌");
      return m.reply(`⚠️ لم أجد صوراً مطابقة لـ *${q}*. جرّب البحث بكلمات إنجليزية واضحة.`);
    }

    const pool = [...items].sort(() => Math.random() - 0.5).slice(0, 3);
    let sentCount = 0;
    for (let i = 0; i < pool.length; i++) {
      const item = pool[i];
      const cleanTitle = String(item.title || "").replace(/\s+/g, " ").trim();
      const caption = [
        `📌 *نتائج بينترست:* ${q} (${i + 1}/${pool.length})`,
        cleanTitle && cleanTitle.length > 1 && cleanTitle !== q ? `🏷️ ${cleanTitle.slice(0, 100)}` : null,
        item.pinUrl ? `🔗 ${item.pinUrl}` : null,
        `> *${IDENTITY.signature}*`,
      ]
        .filter(Boolean)
        .join("\n");
      try {
        await conn.sendMessage(
          m.chat,
          { image: { url: item.url }, caption },
          i === 0 ? { quoted: m } : {}
        );
        sentCount += 1;
      } catch {}
    }

    if (!sentCount) {
      await m.react?.("❌");
      return m.reply("❌ تعذّر تحميل الصور من المصدر حالياً. حاول مجدداً.");
    }
    await m.react?.("✅");
  } catch (error) {
    console.error("[MUSASHI][search/Pinterest.js]", error?.message || error);
    await m.react?.("❌");
    return m.reply(`❌ تعذّر إكمال بحث بينترست حالياً: ${publicArabicFailure(error, "حاول لاحقاً")}`);
  }
};

handler.category = "search";
handler.usage = ["بينترست <الكلمة>"];
handler.command = ["بين", "بينترست"];
handler.desc = "البحث في بينترست وإرسال صور عالية الدقة مباشرة";

export default handler;
