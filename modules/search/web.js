import * as cheerio from "cheerio";
import { IDENTITY } from "../../core/theme.js";

/**
 * 🔱 MUSASHI BOT — بحث الويب وموسوعة ويكيبيديا
 * بحث عام بمحرك DuckDuckGo (بلا مفتاح) + ملخصات ويكيبيديا العربية.
 */

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

/** ينظّف النص من وسوم HTML */
function stripTags(html) {
  return String(html || "")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

/** يستخرج روابط DuckDuckGo الحقيقية من روابط التوجيه */
function realUrl(href) {
  if (!href) return "";
  try {
    const url = new URL(href, "https://duckduckgo.com");
    const target = url.searchParams.get("uddg");
    return target ? decodeURIComponent(target) : href;
  } catch {
    return href;
  }
}

async function webSearch(query, limit = 6) {
  const res = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
    headers: { "user-agent": UA, "accept-language": "ar,en;q=0.8" },
    signal: AbortSignal.timeout(25000),
  });

  if (!res.ok) throw new Error(`❌ محرك البحث أعاد خطأ ${res.status}`);

  const html = await res.text();
  const $ = cheerio.load(html);
  const results = [];

  $(".result").each((_, el) => {
    if (results.length >= limit) return;
    const title = stripTags($(el).find(".result__a").first().text());
    const link = realUrl($(el).find(".result__a").first().attr("href"));
    const snippet = stripTags($(el).find(".result__snippet").first().text());
    if (title && link) results.push({ title, link, snippet });
  });

  return results;
}

async function wikiSummary(query) {
  const lang = /[\u0600-\u06FF]/.test(query) ? "ar" : "en";
  const searchRes = await fetch(
    `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=1`,
    { headers: { "user-agent": UA }, signal: AbortSignal.timeout(20000) }
  );
  const searchJson = await searchRes.json();
  const title = searchJson?.query?.search?.[0]?.title;
  if (!title) throw new Error("❌ لا توجد مقالة مطابقة في ويكيبيديا.");

  const summaryRes = await fetch(
    `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
    { headers: { "user-agent": UA }, signal: AbortSignal.timeout(20000) }
  );
  const summary = await summaryRes.json();

  return {
    title: summary.title || title,
    extract: summary.extract || "",
    url: summary.content_urls?.desktop?.page || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title)}`,
    thumbnail: summary.thumbnail?.source || null,
  };
}

const handler = async (m, { conn, command, text }) => {
  const query = String(text || "").trim() || m.quoted?.text?.trim() || "";
  const cmd = String(command || "").toLowerCase();

  if (!query) {
    return m.reply(
      `🔎 *بحث*\n\n` +
        `> *.${command} كلمات البحث*\n\n` +
        `*أمثلة:*\n` +
        `> *.بحث تاريخ الساموراي*\n` +
        `> *.ويكي ميازاكي*\n\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  /* ───── ويكيبيديا ───── */
  if (cmd === "ويكي" || cmd === "wikipedia") {
    try {
      await m.react?.("📚");
      const page = await wikiSummary(query);

      const caption =
        `📚 *${page.title}*\n\n` +
        `${page.extract.slice(0, 900)}${page.extract.length > 900 ? "…" : ""}\n\n` +
        `🔗 ${page.url}\n` +
        `> *${IDENTITY.signature}*`;

      await conn.sendMessage(
        m.chat,
        page.thumbnail ? { image: { url: page.thumbnail }, caption } : { text: caption },
        { quoted: m }
      );

      await m.react?.("✅");
    } catch (err) {
        console.error("[MUSASHI][plugins/search/web.js] exception", err?.stack || err);
      await m.react?.("❌");
      return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    }
    return;
  }

  /* ───── بحث ويب ───── */
  try {
    await m.react?.("🔎");
    const results = await webSearch(query, 6);

    if (!results.length) {
      await m.react?.("❌");
      return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ لا توجد نتائج لهذا البحث.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    }

    const body = results
      .map((r, i) => {
        const snippet = r.snippet ? `\n   ${r.snippet.slice(0, 160)}${r.snippet.length > 160 ? "…" : ""}` : "";
        return `*${i + 1}. ${r.title}*\n   ${r.link}${snippet}`;
      })
      .join("\n\n");

    await m.reply(
      `🔎 *نتائج البحث عن:* ${query}\n\n${body}\n\n> *${IDENTITY.signature}*`
    );

    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/search/web.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  }
};

handler.usage = ["بحث", "ويكي"];
handler.category = "search";
handler.command = ["بحث", "ويب", "ويكي"];

export default handler;
