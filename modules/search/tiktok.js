/**
 * 🔱 MUSASHI BOT · modules/search/tiktok.js
 * بحث تيك توك متعدد المصادر (Nexray API الموثوق في .env + بديل احتياطي)
 * وإرسال فيديو MP4 بدون علامة مائية بشكل قياسي مضمون الوصول.
 */
import { IDENTITY } from "../../core/theme.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";

async function searchNexray(query) {
  const base = (process.env.NEXRAY_API_BASE || "https://api.nexray.web.id").replace(/\/+$/, "");
  const res = await fetch(`${base}/search/tiktok?q=${encodeURIComponent(query)}`, {
    headers: { "user-agent": UA },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Nexray HTTP ${res.status}`);
  const json = await res.json();
  const list = Array.isArray(json?.result) ? json.result : Array.isArray(json?.data) ? json.data : [];
  if (!list.length) return null;

  const pick = list.find((v) => v?.data || v?.play || v?.no_watermark || v?.video) || list[0];
  const videoUrl = pick?.data || pick?.play || pick?.no_watermark || pick?.video;
  if (!videoUrl || typeof videoUrl !== "string") return null;

  return {
    videoUrl,
    title: pick.title || query,
    author: pick.author?.nickname || pick.author?.fullname || pick.author?.unique_id || (typeof pick.author === "string" ? pick.author : "TikTok"),
    duration: pick.duration || "",
    views: pick.stats?.views || pick.play_count || 0,
    likes: pick.stats?.likes || pick.digg_count || 0,
  };
}

async function searchEmamFallback(query) {
  const res = await fetch(
    `https://www.emam-api.web.id/home/sections/Search/api/tiktok/videos?q=${encodeURIComponent(query)}`,
    { headers: { "user-agent": UA }, signal: AbortSignal.timeout(12000) }
  );
  if (!res.ok) return null;
  const json = await res.json();
  const first = Array.isArray(json?.data) ? json.data[0] : null;
  if (!first?.no_watermark) return null;
  return {
    videoUrl: first.no_watermark,
    title: first.title || query,
    author: first.author || "TikTok",
    duration: "",
    views: 0,
    likes: 0,
  };
}

const handler = async (m, { conn, text }) => {
  const q = String(text || "").trim();
  if (!q) {
    return m.reply("🎵 *بحث تيك توك*\nاكتب كلمة البحث بعد الأمر.\nمثال: *.بحث_تيك ايديت أنمي*");
  }

  try {
    await m.react?.("⏳");
    let hit = null;
    try {
      hit = await searchNexray(q);
    } catch {}
    if (!hit) {
      try {
        hit = await searchEmamFallback(q);
      } catch {}
    }

    if (!hit?.videoUrl) {
      await m.react?.("❌");
      return m.reply(`❌ لم أجد مقاطع تيك توك مطابقة لـ *${q}*. جرّب كلمة بحث أخرى.`);
    }

    const statsParts = [];
    if (hit.duration) statsParts.push(`⏱️ ${hit.duration}`);
    if (hit.views) statsParts.push(`👁️ ${hit.views}`);
    if (hit.likes) statsParts.push(`❤️ ${hit.likes}`);
    const statsLine = statsParts.length ? `\n${statsParts.join(" · ")}` : "";

    const caption = [
      `🎵 *${String(hit.title).replace(/\s+/g, " ").trim().slice(0, 140)}*`,
      `👤 الناشر: ${hit.author}${statsLine}`,
      `> *${IDENTITY.signature}*`,
    ].join("\n");

    await conn.sendMessage(
      m.chat,
      { video: { url: hit.videoUrl }, mimetype: "video/mp4", caption },
      { quoted: m }
    );
    await m.react?.("✅");
  } catch (error) {
    console.error("[MUSASHI][search/tiktok.js]", error?.message || error);
    await m.react?.("❌");
    return m.reply(`❌ تعذّر جلب فيديو تيك توك حالياً: ${error?.message || "حاول مجدداً بعد قليل"}`);
  }
};

handler.category = "search";
handler.usage = ["بحث_تيك <الكلمة>"];
handler.command = ["بحث_تيك"];
handler.desc = "البحث في مقاطع تيك توك بدون علامة مائية وإرسال الفيديو مباشرة";

export default handler;
