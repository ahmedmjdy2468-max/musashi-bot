/**
 * 🔱 MUSASHI BOT · modules/movies/movie.js
 * أفلام ومسلسلات بالعربية أولاً:
 *  - بيانات عربية من TMDB (ar-SA) عند ضبط TMDB_API_KEY/TMDB_READ_TOKEN،
 *    وإلا ويكيبيديا العربية أولاً.
 *  - المشاهدة على منصات عربية رسمية (شاهد/OSN+/STARZPLAY/TOD) بأزرار خضراء،
 *    أو داخل البوت عبر مزود عربي مرخّص (ARABIC_MEDIA_PROVIDER_URL) — بدونه «غير مهيأ».
 * لا مصادر أجنبية مقرصنة ولا كشط.
 */
import {
  arabicPlatformButtons,
  arabicPlatformsText,
  arabicProviderConfigured,
  fetchArabicServers,
  tmdbSearchArabic,
} from "../../lib/arabicMedia.js";
import { ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";
import {
  getMaxDownloadMB,
  getVideoHeight,
  setMaxDownloadMB,
  setVideoHeight,
  parseSizeToMB,
} from "../../core/limits.js";
import { isInstanceOwner } from "../../core/config.js";
import { IDENTITY } from "../../core/theme.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

const pendingPicks = new Map();
const PICK_TTL = 10 * 60 * 1000;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";

function normalizeDigits(str) {
  return String(str || "")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
}

async function fetchMovieSummary(title) {
  for (const lang of ["ar", "en"]) {
    try {
      const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(title + (lang === "ar" ? " فيلم" : " film"))}&format=json&srlimit=1`;
      const sr = await fetch(searchUrl, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(10000) });
      let pageTitle = title;
      if (sr.ok) {
        const sj = await sr.json();
        if (sj?.query?.search?.[0]?.title) pageTitle = sj.query.search[0].title;
      }
      const sumUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(pageTitle)}`;
      const res = await fetch(sumUrl, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(10000) });
      if (res.ok) {
        const data = await res.json();
        if (data?.extract) return data;
      }
    } catch {}
  }
  return null;
}

function parseSeasonEpisode(raw) {
  const text = normalizeDigits(raw);
  let season = 1;
  let episode = 1;
  let queryText = text;
  const patterns = [/s(\d+)\s*e(\d+)/i, /موسم\s*(\d+)\s*حلقة\s*(\d+)/i, /الموسم\s*(\d+)\s*الحلقة\s*(\d+)/i];
  for (const pat of patterns) {
    const m = queryText.match(pat);
    if (m) {
      season = Math.max(1, Number(m[1]));
      episode = Math.max(1, Number(m[2]));
      queryText = queryText.replace(m[0], "").trim();
      return { season, episode, queryText };
    }
  }
  const epOnly = queryText.match(/(?:-ep|حلقة|الحلقة|ح)\s*(\d+)/i);
  if (epOnly) {
    episode = Math.max(1, Number(epOnly[1]));
    queryText = queryText.replace(epOnly[0], "").trim();
  }
  return { season, episode, queryText };
}

export function arabicMoviePlatformsCard({ title, type = "movie", season, episode }) {
  const kind = type === "series" ? "series" : "movie";
  const label = type === "series" ? `${title} — موسم ${season} حلقة ${episode}` : title;
  const body = [
    `🎬 *${label}*`,
    "⚙️ المشاهدة داخل البوت *غير مهيأة* — تحتاج مزوداً عربياً مرخّصاً يضبطه المالك.",
    "📺 شاهدها رسمياً بالعربية على:",
    arabicPlatformsText(kind),
  ].join("\n");
  return {
    title: "📺 منصات عربية رسمية",
    body,
    fallbackBody: webCtaFallback(body),
    footer: IDENTITY.signature,
    buttons: arabicPlatformButtons(kind, ctaUrlButton),
  };
}

const handler = async (m, { command, text = "", args = [], conn, bot }) => {
  const cmd = String(command || "").toLowerCase();
  const q = normalizeDigits(String(text || "").trim());

  if (cmd === "dlcap" || cmd === "حد_التحميل") {
    const owner = Boolean(m?.isOwner || isInstanceOwner(m?.sender, { bot, conn }));
    if (!q) {
      return m.reply([
        `╭─┈─┈─⟞ 📦 حدود التحميل ⟝─┈─┈─╮`,
        `┃ 📏 الحد الأقصى للحجم: *${getMaxDownloadMB()} ميجا*`,
        `┃ 🎞️ أقصى دقة فيديو: *${getVideoHeight()}p*`,
        `┃ 💡 للتعديل (للمالك): *.حد_التحميل 500* أو *.حد_التحميل دقة 720*`,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      ].join("\n"));
    }
    if (!owner) return m.reply("⛔ تعديل حدود التحميل خاص بالمالك فقط.");
    if (["quality", "دقة", "دقه"].includes(String(args[0] || "").toLowerCase())) {
      const h = setVideoHeight(Number(normalizeDigits(args[1])));
      return m.reply(`🎞️ تم ضبط أقصى دقة فيديو إلى: *${h}p*`);
    }
    const mb = parseSizeToMB(q.replace(/ميجا/g, "mb").replace(/جيجا/g, "gb"));
    if (!mb) return m.reply("❌ صيغة غير صحيحة. مثال: *.حد_التحميل 500* أو *.حد_التحميل 1 جيجا*");
    const saved = setMaxDownloadMB(mb);
    return m.reply(`📦 تم ضبط الحد الأقصى للتحميل إلى: *${saved} ميجا*`);
  }

  if (cmd === "movieinfo" || cmd === "معلومات_فيلم") {
    if (!q) return m.reply("🎬 الاستخدام: *.معلومات_فيلم اسم الفيلم*");
    try {
      const tmdb = await tmdbSearchArabic(q, { type: "movie" }).catch(() => ({ configured: false, results: [] }));
      const hit = tmdb.results[0];
      if (hit?.overview) {
        const caption = [
          `╭─┈─┈─⟞ 🎬 ${hit.title}${hit.year ? ` (${hit.year})` : ""} ⟝─┈─┈─╮`,
          hit.rating ? `┃ ⭐ ${hit.rating}` : null,
          `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
          "",
          hit.overview,
          "",
          `> *${IDENTITY.signature}*`,
        ].filter(Boolean).join("\n");
        if (hit.poster) {
          return await conn.sendMessage(m.chat, { image: { url: hit.poster }, caption }, { quoted: m }).catch(() => m.reply(caption));
        }
        return m.reply(caption);
      }
      const data = await fetchMovieSummary(q);
      if (!data?.extract) return m.reply(`❌ لم أجد معلومات عربية عن: *${q}*`);
      const caption = [
        `╭─┈─┈─⟞ 🎬 ${data.title || q} ⟝─┈─┈─╮`,
        data.description ? `┃ 📌 ${data.description}` : null,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
        "",
        data.extract,
        "",
        `> *${IDENTITY.signature}*`,
      ].filter(Boolean).join("\n");
      if (data.thumbnail?.source) {
        return await conn.sendMessage(m.chat, { image: { url: data.thumbnail.source }, caption }, { quoted: m }).catch(() => m.reply(caption));
      }
      return m.reply(caption);
    } catch {
      return m.reply("❌ تعذّر جلب معلومات الفيلم حالياً.");
    }
  }

  const isSeries = cmd === "series" || cmd === "مسلسل";
  const type = isSeries ? "series" : "movie";
  if (!q) {
    return m.reply(isSeries
      ? "📺 الاستخدام:\n• *.مسلسل اسم المسلسل موسم 1 حلقة 1*\n• ثم اختر الرقم مثل *.مسلسل 1*"
      : "🎬 الاستخدام:\n• *.فيلم اسم الفيلم*\n• ثم اختر الرقم مثل *.فيلم 1*");
  }

  const prev = pendingPicks.get(m.chat);
  if (/^\d+$/.test(q) && prev && Date.now() - prev.at < PICK_TTL) {
    const picked = prev.items[Number(q) - 1];
    if (!picked) return m.reply("❌ رقم غير موجود في القائمة.");
    try {
      if (arabicProviderConfigured()) {
        const { servers } = await fetchArabicServers({
          kind: prev.type === "series" ? "episode" : "movie",
          id: picked.id || picked.title,
          ep: prev.episode || 1,
          season: prev.season || 1,
        });
        if (servers.length) {
          const body = [
            `🎬 *${picked.title}*${prev.type === "series" ? ` — موسم ${prev.season} حلقة ${prev.episode}` : ""}`,
            ...servers.map((s) => `• ${s.quality} ${s.name}${s.arabic ? " عربي" : ""}`.replace(/\s+/g, " ").trim()),
            "👇 اختر من الزر الأخضر وستفتح عند المزود المرخّص.",
          ].join("\n");
          return await sendInteractiveCard(conn, m.chat, {
            title: "🎬 سيرفرات عربية",
            body,
            fallbackBody: webCtaFallback(body),
            footer: IDENTITY.signature,
            buttons: servers.map((s) => ctaUrlButton(`▶️ ${s.quality} ${s.name}`.replace(/\s+/g, " ").trim(), s.url)),
          }, m);
        }
        await m.reply(`🎬 *${picked.title}* غير متاح عند المزود المرخّص حالياً — جرّب المنصات الرسمية:`);
      }
      return await sendInteractiveCard(conn, m.chat, arabicMoviePlatformsCard({
        title: picked.title, type: prev.type, season: prev.season, episode: prev.episode,
      }), m);
    } catch (err) {
      return m.reply(`❌ تعذّر تجهيز المشاهدة: ${publicArabicFailure(err, "حاول لاحقاً")}`);
    }
  }

  const { season, episode, queryText } = parseSeasonEpisode(q);
  await m.reply(`🔍 جاري البحث بالعربية عن *${queryText}*...`);
  try {
    const tmdb = await tmdbSearchArabic(queryText, { type }).catch(() => ({ configured: false, results: [] }));
    let items = tmdb.results;
    if (!items.length) {
      const summary = await fetchMovieSummary(queryText).catch(() => null);
      if (summary?.extract) {
        items = [{ id: queryText, title: summary.title || queryText, overview: summary.extract, year: null, rating: null }];
      }
    }
    if (!items.length) {
      return await sendInteractiveCard(conn, m.chat, arabicMoviePlatformsCard({
        title: queryText, type, season, episode,
      }), m);
    }
    pendingPicks.set(m.chat, { items, type, season, episode, at: Date.now() });
    const lines = items.map((it, i) => {
      const yr = it.year ? ` (${it.year})` : "";
      const rate = it.rating ? ` ⭐${it.rating}` : "";
      return `┃ *${i + 1}.* ${it.title}${yr}${rate}`;
    });
    return m.reply([
      `╭─┈─┈─⟞ ${isSeries ? "📺 نتائج المسلسلات" : "🎬 نتائج الأفلام"} بالعربية ⟝─┈─┈─╮`,
      ...lines,
      `┃`,
      `┃ 💡 اختر بالرقم للمشاهدة العربية: *.${isSeries ? "مسلسل" : "فيلم"} 1*`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  } catch (err) {
    return m.reply(`❌ خطأ أثناء البحث: ${publicArabicFailure(err, "حاول لاحقاً")}`);
  }
};

handler.command = ["فيلم", "فلم", "مسلسل", "معلومات_فيلم", "حد_التحميل"];
handler.category = "movies";
handler.usage = ["فيلم <الاسم>", "مسلسل <الاسم>", "معلومات_فيلم <الاسم>", "حد_التحميل <الميجا>"];
handler.desc = "أفلام ومسلسلات بالعربية: بيانات عربية ومشاهدة على منصات عربية رسمية أو مزود عربي مرخّص";

export default handler;
