/**
 * 🔱 MUSASHI BOT · modules/movies/movie.js
 * البحث وتحميل الأفلام والمسلسلات ومعلوماتها + التحكم بحد التحميل.
 * إصلاح كامل: تطبيع النتائج، تمرير detailPath الصحيح لـ Moviebox، دعم HLS/MP4،
 * ودعم الصيغة العربية (موسم X حلقة Y) مع بدائل ويكيبيديا العربية والإنجليزية و Internet Archive.
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  searchMoviebox,
  normalizeItem,
  getMovieboxMovieStream,
  getMovieboxEpisodeStream,
  downloadMovieboxStream,
} from "../../lib/moviebox.js";
import * as ia from "../../lib/ia-movies.js";
import { resolveQuery, rankResults } from "../../lib/title-resolver.js";
import {
  getMaxDownloadMB,
  getMaxDownloadBytes,
  setMaxDownloadMB,
  getVideoHeight,
  setVideoHeight,
  getDocThresholdBytes,
  fmtMB,
  parseSizeToMB,
} from "../../core/limits.js";
import { downloadToFile } from "../../lib/net.js";
import { isInstanceOwner } from "../../core/config.js";
import { IDENTITY } from "../../core/theme.js";

const pendingPicks = new Map(); // chat -> { items, type, season, episode, at }
const PICK_TTL = 10 * 60 * 1000;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";

function normalizeDigits(str) {
  return String(str || "")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
}

function safeFileName(name) {
  return String(name || "video")
    .replace(/[\\/:*?"<>|\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

async function fetchMovieSummary(title) {
  const langs = /[\u0600-\u06FF]/.test(title) ? ["ar", "en"] : ["en", "ar"];
  for (const lang of langs) {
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

async function sendLocalVideoFile(conn, m, filePath, title) {
  const stat = fs.statSync(filePath);
  const asDoc = stat.size > getDocThresholdBytes();
  const caption = `🎬 *${title}*\n📦 الحجم: ${fmtMB(stat.size)} MB\n> *${IDENTITY.signature}*`;
  if (asDoc) {
    await conn.sendMessage(
      m.chat,
      {
        document: { url: filePath },
        fileName: `${safeFileName(title)}.mp4`,
        mimetype: "video/mp4",
        caption,
      },
      { quoted: m }
    );
  } else {
    await conn.sendMessage(
      m.chat,
      { video: { url: filePath }, mimetype: "video/mp4", caption },
      { quoted: m }
    );
  }
}

async function sendDirectMovieUrl(conn, m, { url, headers = {}, title, size = 0 }) {
  const cap = getMaxDownloadBytes();
  if (size && size > cap) {
    return m.reply(
      `📦 حجم الملف (${fmtMB(size)} MB) يتجاوز الحد الحالي (${getMaxDownloadMB()} MB).\nيمكن للمالك رفعه عبر: *.حد_التحميل 1 جيجا*.`
    );
  }

  const tmpFile = path.join(os.tmpdir(), `musashi_mov_${Date.now()}.mp4`);
  await m.reply(`📥 جاري تحميل *${title}*${size ? ` (${fmtMB(size)} MB)` : ""}...`);
  try {
    await downloadToFile(url, tmpFile, cap, 5, headers);
    await sendLocalVideoFile(conn, m, tmpFile, title);
  } finally {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {}
  }
}

function parseSeasonEpisode(raw) {
  const text = normalizeDigits(raw);
  let season = 1;
  let episode = 1;
  let queryText = text;

  const patterns = [
    /s(\d+)\s*e(\d+)/i,
    /موسم\s*(\d+)\s*حلقة\s*(\d+)/i,
    /الموسم\s*(\d+)\s*الحلقة\s*(\d+)/i,
  ];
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

const handler = async (m, { command, args = [], text = "", conn, bot }) => {
  const cmd = String(command || "").toLowerCase();
  const q = normalizeDigits(String(text || "").trim());

  // 1) .حد_التحميل
  if (cmd === "dlcap" || cmd === "حد_التحميل") {
    const owner = Boolean(m?.isOwner || isInstanceOwner(m?.sender, { bot, conn }));
    if (!q) {
      return m.reply(
        [
          `╭─┈─┈─⟞ 📦 حدود التحميل ⟝─┈─┈─╮`,
          `┃ 📏 الحد الأقصى للحجم: *${getMaxDownloadMB()} ميجا*`,
          `┃ 🎞️ أقصى دقة فيديو: *${getVideoHeight()}p*`,
          `┃`,
          `┃ 💡 للتعديل (للمالك):`,
          `┃ • *.حد_التحميل 500* (بالميجابايت)`,
          `┃ • *.حد_التحميل دقة 720*`,
          `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
        ].join("\n")
      );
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

  // 2) .معلومات_فيلم
  if (cmd === "movieinfo" || cmd === "معلومات_فيلم") {
    if (!q) return m.reply("🎬 الاستخدام: *.معلومات_فيلم Inception*");
    try {
      const data = await fetchMovieSummary(q);
      if (!data?.extract) return m.reply(`❌ لم أجد معلومات عن: *${q}*`);
      const caption = [
        `╭─┈─┈─⟞ 🎬 ${data.title || q} ⟝─┈─┈─╮`,
        data.description ? `┃ 📌 ${data.description}` : null,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
        "",
        data.extract,
        "",
        `> *${IDENTITY.signature}*`,
      ]
        .filter(Boolean)
        .join("\n");
      if (data.thumbnail?.source) {
        return await conn
          .sendMessage(m.chat, { image: { url: data.thumbnail.source }, caption }, { quoted: m })
          .catch(() => m.reply(caption));
      }
      return m.reply(caption);
    } catch {
      return m.reply("❌ تعذّر جلب معلومات الفيلم حالياً.");
    }
  }

  // 3) .فيلم أو .مسلسل
  const isSeries = cmd === "series" || cmd === "مسلسل";
  if (!q) {
    return m.reply(
      isSeries
        ? "📺 الاستخدام:\n• *.مسلسل Breaking Bad موسم 1 حلقة 1*\n• ثم اختر الرقم مثل *.مسلسل 1*"
        : "🎬 الاستخدام:\n• *.فيلم Interstellar*\n• ثم اختر الرقم مثل *.فيلم 1*"
    );
  }

  // اختيار رقم من نتائج البحث السابقة
  const prev = pendingPicks.get(m.chat);
  if (/^\d+$/.test(q) && prev && Date.now() - prev.at < PICK_TTL) {
    const idx = Number(q) - 1;
    const picked = prev.items[idx];
    if (!picked) return m.reply("❌ رقم غير موجود في القائمة.");
    try {
      if (picked.source === "moviebox") {
        const detailPath = picked.detailPath || picked.path || picked.id;
        if (!detailPath) return m.reply("❌ لم يتوفر معرّف صالح لتحميل هذا العمل.");

        await m.reply(`⏳ جاري تجهيز رابط البث لـ *${picked.title}*...`);
        const stream =
          prev.type === "series"
            ? await getMovieboxEpisodeStream(detailPath, prev.season || 1, prev.episode || 1, "best")
            : await getMovieboxMovieStream(detailPath, "best");

        const streamUrl = typeof stream === "string" ? stream : stream?.stream?.url || stream?.url;
        if (!streamUrl) {
          return m.reply("❌ لم يتوفر رابط بث مباشر لهذا العمل حالياً. جرّب نتيجة أخرى من القائمة.");
        }

        const label = prev.type === "series" ? `${picked.title} S${prev.season}E${prev.episode}` : picked.title;
        await m.reply(`📥 جاري تحميل *${label}* وإرساله...`);
        const localFile = await downloadMovieboxStream(stream, {
          title: label,
          headers: stream?.headers || {},
        });
        try {
          await sendLocalVideoFile(conn, m, localFile, label);
        } finally {
          try {
            if (localFile && fs.existsSync(localFile)) fs.unlinkSync(localFile);
          } catch {}
        }
        return;
      }

      if (picked.source === "ia") {
        const item = await ia.getItem(picked.id || picked.identifier);
        const vids = ia.videoFiles(item?.files || []);
        const best = vids[0];
        const urls = best ? ia.downloadUrls(item, best) : [];
        if (!urls.length) return m.reply("❌ لم يتوفر رابط فيديو صالح في Internet Archive لهذا العمل.");
        return await sendDirectMovieUrl(conn, m, {
          url: urls[0],
          title: picked.title,
          size: best.size || 0,
        });
      }
    } catch (err) {
      return m.reply(`❌ تعذّر التحميل: ${err?.message || "المصدر مشغول حالياً، جرّب نتيجة أخرى أو اسماً بالإنجليزية."}`);
    }
  }

  const { season, episode, queryText } = parseSeasonEpisode(q);
  await m.reply(`🔍 جاري البحث عن *${queryText}*...`);

  try {
    const resolved = await resolveQuery(queryText, isSeries ? "series" : "movie").catch(() => null);
    const searchTerm = resolved?.wanted || resolved?.shown || resolved?.variants?.[0] || queryText;

    let items = [];
    try {
      const mb = await searchMoviebox(searchTerm, isSeries ? "series" : "movie", { pages: 2 });
      if (Array.isArray(mb) && mb.length) {
        items = mb
          .map((x) => ({ ...normalizeItem(x), rating: x?.imdbRatingValue || x?.rating || "", source: "moviebox" }))
          .filter((x) => x.detailPath);
      }
    } catch (mbErr) {
      console.error("[MUSASHI][movie] moviebox search failed:", mbErr?.message || mbErr);
    }

    if (!items.length) {
      try {
        const iaRes = await ia.searchTitles(searchTerm, isSeries ? "series" : "movie", 6);
        if (Array.isArray(iaRes) && iaRes.length) {
          items = iaRes.map((x) => ({
            title: x.title || x.id,
            id: x.id,
            year: x.year || "",
            source: "ia",
          }));
        }
      } catch (iaErr) {
        console.error("[MUSASHI][movie] archive search failed:", iaErr?.message || iaErr);
      }
    }

    if (!items.length) {
      // بديل معلوماتي إذا كانت خوادم التحميل محجوبة مؤقتاً على السيرفر
      const summary = await fetchMovieSummary(searchTerm).catch(() => null);
      if (summary?.extract) {
        return m.reply(
          `⚠️ لم يتوفر ملف تحميل مباشر حالياً لـ *${queryText}*، لكن إليك نبذة عنه:\n\n🎬 *${summary.title}*\n${summary.extract.slice(0, 500)}\n\n💡 جرّب البحث بالاسم الإنجليزي الدقيق أو باستخدام *.معلومات_فيلم*.`
        );
      }
      return m.reply(`❌ لم يتم العثور على نتائج لـ *${queryText}*. جرّب كتابة الاسم بالإنجليزية (مثال: *.فيلم Interstellar*).`);
    }

    const rankOut = rankResults(items, searchTerm);
    const ranked = (Array.isArray(rankOut) ? rankOut : rankOut?.results || items).slice(0, 5);
    pendingPicks.set(m.chat, {
      items: ranked,
      type: isSeries ? "series" : "movie",
      season,
      episode,
      at: Date.now(),
    });

    const lines = ranked.map((it, i) => {
      const yr = it.year ? ` (${it.year})` : "";
      const rate = it.rating ? ` ⭐${it.rating}` : "";
      const srcTag = it.source === "ia" ? " [أرشيف]" : "";
      return `┃ *${i + 1}.* ${it.title}${yr}${rate}${srcTag}`;
    });

    return m.reply(
      [
        `╭─┈─┈─⟞ ${isSeries ? "📺 نتائج المسلسلات" : "🎬 نتائج الأفلام"} ⟝─┈─┈─╮`,
        ...lines,
        `┃`,
        `┃ 💡 اختر بالرقم للتحميل: *.${isSeries ? "مسلسل" : "فيلم"} 1*`,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      ].join("\n")
    );
  } catch (err) {
    return m.reply(`❌ خطأ أثناء البحث: ${err?.message || "حاول لاحقاً"}`);
  }
};

handler.command = ["فيلم", "فلم", "مسلسل", "معلومات_فيلم", "حد_التحميل"];
handler.category = "movies";
handler.usage = ["فيلم <الاسم>", "مسلسل <الاسم>", "معلومات_فيلم <الاسم>", "حد_التحميل <الميجا>"];
handler.desc = "البحث وتحميل الأفلام والمسلسلات ومعلوماتها وإدارة حد التحميل";

export default handler;
