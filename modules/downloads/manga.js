import { getJson, sendMediaCollection } from "../../lib/downloaders.js";
import { IDENTITY } from "../../core/theme.js";

const UA = { "User-Agent": "MusashiBot/5.0" };
const MAX_PAGES = 10;

async function searchManga(query, limit = 5) {
  const url = `https://api.mangadex.org/manga?title=${encodeURIComponent(query)}&limit=${limit}&includes[]=cover_art&contentRating[]=safe&contentRating[]=suggestive`;
  const data = await getJson(url, { timeout: 20000, headers: UA });
  const list = Array.isArray(data?.data) ? data.data : [];
  return list.map((item) => {
    const attrs = item.attributes || {};
    const alt = (attrs.altTitles || []).find((t) => t?.ar || t?.ar_sa) || {};
    const cover = (item.relationships || []).find((r) => r?.type === "cover_art");
    return {
      id: item.id,
      title: attrs.title?.en || attrs.title?.["ja-ro"] || Object.values(attrs.title || {})[0] || alt.ar || "بدون عنوان",
      altTitle: alt.ar || "",
      status: attrs.status || "unknown",
      year: attrs.year || "",
      cover: cover?.attributes?.fileName
        ? `https://uploads.mangadex.org/covers/${item.id}/${cover.attributes.fileName}.512.jpg`
        : null,
    };
  });
}

async function latestChapter(mangaId) {
  const data = await getJson(
    `https://api.mangadex.org/manga/${mangaId}/feed?limit=1&order[chapter]=desc&translatedLanguage[]=en&translatedLanguage[]=ar`,
    { timeout: 15000, headers: UA }
  ).catch(() => null);
  const ch = data?.data?.[0]?.attributes;
  return ch?.chapter ? `الفصل ${ch.chapter}` : "";
}

async function findChapter(mangaId, chapterNumber) {
  const data = await getJson(
    `https://api.mangadex.org/manga/${mangaId}/feed?limit=8&translatedLanguage[]=en&translatedLanguage[]=ar&order[chapter]=asc`,
    { timeout: 20000, headers: UA }
  );
  const chapters = Array.isArray(data?.data) ? data.data : [];
  return chapters.find((c) => String(c?.attributes?.chapter) === String(chapterNumber)) || null;
}

async function chapterPages(chapterId) {
  const home = await getJson(`https://api.mangadex.org/at-home/server/${chapterId}`, {
    timeout: 20000,
    headers: UA,
  });
  const base = home?.baseUrl;
  const hash = home?.chapter?.hash;
  const files = (home?.chapter?.data || []).filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f));
  if (!base || !hash || !files.length) throw new Error("لا توجد صفحات متاحة لهذا الفصل");
  return {
    urls: files.slice(0, MAX_PAGES).map((f) => `${base}/data/${hash}/${f}`),
    total: files.length,
  };
}

function statusLabel(status) {
  return {
    ongoing: "مستمر",
    completed: "مكتمل",
    hiatus: "متوقف مؤقتاً",
    cancelled: "ملغى",
    "on_hiatus": "متوقف مؤقتاً",
  }[status] || status;
}

const handler = async (m, { conn, command, args = [], text = "" }) => {
  const query = String(text || "").trim();

  if (!query) {
    return m.reply(
      `📖 *خدمة المانجا*\n\n` +
        `> *.مانجا <اسم المانجا>* — بحث وعرض أحدث فصل\n` +
        `> *.فصول <اسم المانجا> <رقم الفصل>* — تحميل صفحات الفصل\n` +
        `> مثال: *${command === "فصول" ? ".فصول one piece 1" : ".مانجا one piece"}*\n\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  try {
    await m.react?.("⏳");

    if (command === "فصول") {
      const parts = query.split(/\s+/);
      const chapterNumber = parts.pop();
      const mangaQuery = parts.join(" ");
      if (!mangaQuery || !/^\d+([._]\d+)?$/.test(chapterNumber)) {
        await m.react?.("❌");
        return m.reply(`❌ الصيغة الصحيحة: *.فصول <اسم المانجا> <رقم الفصل>*`);
      }

      const results = await searchManga(mangaQuery, 1);
      if (!results.length) {
        await m.react?.("❌");
        return m.reply(`❌ لم أجد مانجا بهذا الاسم: *${mangaQuery}*`);
      }

      const manga = results[0];
      const chapter = await findChapter(manga.id, chapterNumber);
      if (!chapter) {
        await m.react?.("❌");
        return m.reply(`❌ لم أجد الفصل *${chapterNumber}* من *${manga.title}* — جرّب رقماً آخر.`);
      }

      const { urls, total } = await chapterPages(chapter.id);
      const caption =
        `📖 *${manga.title}* — الفصل ${chapterNumber}\n` +
        `📄 الصفحات المرسلة: ${urls.length}${total > urls.length ? ` من ${total}` : ""}\n` +
        `> *${IDENTITY.signature}*`;

      await sendMediaCollection(conn, m, urls, { caption, kinds: urls.map(() => "image") });
      await m.react?.("✅");
      return;
    }

    const results = await searchManga(query, 5);
    if (!results.length) {
      await m.react?.("❌");
      return m.reply(`❌ لم أجد مانجا بهذا الاسم: *${query}*`);
    }

    const lines = [];
    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      const latest = await latestChapter(r.id);
      lines.push(
        `┃ *${i + 1}.* ${r.title}${r.altTitle ? `\n┃    🇸🇦 ${r.altTitle}` : ""}\n` +
          `┃    📊 ${statusLabel(r.status)}${r.year ? ` · ${r.year}` : ""}${latest ? ` · ${latest}` : ""}`
      );
    }

    const summary = [
      `╭─┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈╮`,
      `   📖 *نتائج بحث المانجا*`,
      `╰─┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈╯`,
      ...lines,
      `╰─┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈╯`,
      `> 💡 لتحميل فصل: *.فصول ${query} <رقم الفصل>*`,
      `> *${IDENTITY.signature}*`,
    ].join("\n");

    if (results[0].cover && typeof conn?.sendMessage === "function") {
      try {
        await conn.sendMessage(m.chat, { image: { url: results[0].cover }, caption: summary }, { quoted: m });
        await m.react?.("✅");
        return;
      } catch {}
    }

    await m.reply(summary);
    await m.react?.("✅");
  } catch (err) {
    await m.react?.("❌");
    return m.reply(`❌ تعذّر جلب المانجا: ${err?.message || "حاول لاحقاً"}\n> *${IDENTITY.signature}*`);
  }
};

handler.command = ["مانجا", "فصول"];
handler.category = "downloads";
handler.usage = ["مانجا <اسم>", "فصول <اسم> <رقم الفصل>"];
handler.desc = "بحث وتحميل فصول المانجا مع الصفحات من MangaDex";

export default handler;
