/**
 * 🔱 MUSASHI BOT · modules/search/muhakara.js
 * بحث التطبيقات والألعاب المهكرة من موقع ترايد مود (Traid Mod) مع روابط التحميل المباشر.
 */
import { IDENTITY } from "../../core/theme.js";

const MIRRORS = [
  "https://traidmod.org",
  "https://traidsmod.com",
  "https://traidmodz.org",
  "https://traidmody.com",
];

const HEADERS = {
  "user-agent":
    "Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36",
  "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "accept-language": "ar,en;q=0.9",
};

const CACHE_TTL = 10 * 60 * 1000;

const lastSearch = new Map();

function decodeEntities(text) {
  return String(text || "")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ");
}

function stripTags(html) {
  return decodeEntities(String(html || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function absolute(base, url) {
  if (!url) return "";
  const clean = decodeEntities(String(url).trim());
  if (/^https?:\/\//i.test(clean)) return clean;
  try {
    return new URL(clean, base + "/").href;
  } catch {
    return clean;
  }
}

export function parseSearchResults(html, baseUrl = "") {
  const cards = String(html || "").split('<div class="post-item').slice(1);
  const items = [];
  const seen = new Set();

  for (const card of cards) {
    const block = card.split('<div class="post-item')[0];
    const onClick = block.match(/onclick="window\.location\.href\s*=\s*'?([^'"]+)"/);
    const anchor = block.match(/<h3[^>]*>\s*<a[^>]+href="([^"]+)"/);
    const url = absolute(baseUrl, onClick?.[1] || anchor?.[1]);
    if (!url || !/\/[a-z0-9][^/?]*\/?$/i.test(url) || /category|tag|page\/|feed|wp-|cdn-cgi/i.test(url)) continue;
    if (seen.has(url)) continue;

    const title = stripTags(block.match(/<h3[^>]*>\s*<a[^>]*>([\s\S]*?)<\/a>/)?.[1]) ||
      stripTags(block.match(/<img[^>]+alt="([^"]*)"/)?.[1]);
    if (!title) continue;

    const icon = absolute(baseUrl, block.match(/<img[^>]+src="([^"]+)"/)?.[1]);
    const version = stripTags(block.match(/v\.\s*([0-9][0-9A-Za-z._-]*)/)?.[0] || "").replace(/^v\.?/i, "");
    const size = stripTags(block.match(/([0-9]+(?:\.[0-9]+)?\s*(?:KB|MB|GB))\s*</i)?.[1] || "");

    seen.add(url);
    items.push({ url, title, icon, version, size });
  }

  return items;
}

function findDownloadPageUrl(html, postUrl) {
  const match = String(html || "").match(/href="([^"]*\/download\/?)(?:"|#)/i);
  if (!match) return postUrl.replace(/\/?$/, "/") + "download/";
  return absolute(postUrl, match[1]);
}

function extractGetLinks(html) {
  const links = [];
  for (const match of String(html || "").matchAll(/href="([^"]*\/get\/\?[^"]*)"/g)) {
    try {
      const params = new URL(match[1].replace(/&amp;/g, "&"), "https://x.invalid").searchParams;
      const raw = params.get("urls");
      if (raw && /^https?:\/\//i.test(raw)) links.push(decodeEntities(raw));
    } catch {}
  }
  return links;
}

export function parsePostDetails(html, baseUrl = "") {
  const body = String(html || "");

  const meta = (property) => stripTags(body.match(new RegExp(`<meta[^>]+property="${property}"[^>]+content="([^"]*)"`, "i"))?.[1]);
  const title = meta("og:title").replace(/^تحميل\s*/, "") || stripTags(body.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1]);
  const icon = absolute(baseUrl, meta("og:image") || body.match(/<img[^>]+src="([^"]+)"[^>]*class="[^"]*drop-shadow[^"]*"/i)?.[1]);

  const info = {};
  for (const row of body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const text = stripTags(row[1]);
    if (!text) continue;
    const labels = [
      ["name", ["اسم التطبيق", "الاسم", "اسم اللعبة"]],
      ["version", ["النسخة"]],
      ["updated", ["التحديث", "تحديث"]],
      ["requires", ["المتطلبات"]],
      ["category", ["التصنيف"]],
      ["size", ["الحجم"]],
      ["developer", ["المطور", "المطوّر"]],
    ];
    for (const [key, names] of labels) {
      if (info[key]) continue;
      for (const label of names) {
        if (text.startsWith(label)) {
          const value = text.slice(label.length).trim();
          if (value) info[key] = value;
          break;
        }
      }
    }
  }

  let directUrl = extractGetLinks(body)[0] || "";
  if (!directUrl) {
    directUrl = absolute(baseUrl, body.match(/href="([^"]+\.apk[^"]*)"/i)?.[1]);
  }

  return {
    title,
    icon,
    name: info.name || title,
    developer: info.developer || "",
    version: info.version || "",
    size: info.size || "",
    requires: info.requires || "",
    updated: info.updated || "",
    directUrl,
  };
}

async function fetchHtml(url) {
  const res = await fetch(url, {
    headers: HEADERS,
    signal: AbortSignal.timeout(20000),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  if (/Attention Required|cdn-cgi\/challenge|Just a moment/i.test(html.slice(0, 4000))) {
    throw new Error("cloudflare");
  }
  return html;
}

async function searchMirrors(query) {
  for (const base of MIRRORS) {
    try {
      const html = await fetchHtml(`${base}/?s=${encodeURIComponent(query)}`);
      const items = parseSearchResults(html, base);
      if (items.length) return items;
    } catch {}
  }
  return [];
}

function formatResults(query, items) {
  const lines = items
    .slice(0, 8)
    .map(
      (it, i) =>
        `*${i + 1}.* 📌 *${it.title}*\n` +
        [it.version ? `🏆 v${it.version}` : null, it.size ? `🌱 ${it.size}` : null].filter(Boolean).join(" · ")
    )
    .filter(Boolean);

  return (
    `📥 *نتائج البحث عن:* ${query}\n\n` +
    lines.join("\n") +
    `\n\n📌 أرسل *رقم* النتيجة لعرض التفاصيل والتحميل المباشر.\n` +
    `مثال: *.مهكرة 1*\n\n> *${IDENTITY.signature}*`
  );
}

function formatDetails(details, sourceBase) {
  const source = new URL(sourceBase).hostname.replace(/^www\./, "");
  return (
    `📥 *${details.name}*\n\n` +
    (details.developer ? `🛠️ *المطور:* ${details.developer}\n` : "🛠️ *المطور:* غير معروف\n") +
    (details.version ? `🏆 *الإصدار:* ${details.version}\n` : "") +
    (details.size ? `🌱 *الحجم:* ${details.size}\n` : "") +
    (details.requires ? `📱 *المتطلبات:* ${details.requires}\n` : "") +
    (details.updated ? `🔄 *التحديث:* ${details.updated}\n` : "") +
    `📦 *المصدر:* ${source}\n\n` +
    (details.directUrl ? `⬇️ *تحميل مباشر:*\n${encodeURI(details.directUrl)}\n\n` : "⚠️ لم أجد رابط تحميل مباشر لهذه النسخة حالياً.\n\n") +
    `🌐 *عرض في الموقع:*\n${details.pageUrl}\n\n> *${IDENTITY.signature}*`
  );
}

async function showDetails(m, conn, item) {
  await m.react?.("⏳");
  for (const base of MIRRORS) {
    if (!item.url.startsWith(base)) continue;
    try {
      const html = await fetchHtml(item.url);
      const details = parsePostDetails(html, base);
      details.pageUrl = item.url;
      if (!details.directUrl) {
        try {
          const dlHtml = await fetchHtml(findDownloadPageUrl(html, item.url));
          details.directUrl = extractGetLinks(dlHtml)[0] || "";
        } catch {}
      }
      const caption = formatDetails(details, base);

      if (details.icon && /^https?:\/\//i.test(details.icon)) {
        try {
          await conn.sendMessage(m.chat, { image: { url: details.icon }, caption }, { quoted: m });
          await m.react?.("✅");
          return;
        } catch {}
      }
      await m.reply(caption);
      await m.react?.("✅");
      return;
    } catch {}
  }
  await m.react?.("❌");
  await m.reply(`⚠️ تعذّر جلب تفاصيل *${item.title}* حالياً. جرّب مرة أخرى بعد قليل.\n\n> *${IDENTITY.signature}*`);
}

const handler = async (m, { conn, text, command }) => {
  const q = String(text || "").trim();
  const chatKey = m.chat || m.sender;

  if (!q) {
    return m.reply(
      `🎮 *البحث عن التطبيقات والألعاب المهكرة*\n\n` +
        `> يرجى كتابة اسم التطبيق أو اللعبة.\n` +
        `> مثال: *.${command} Minecraft*\n\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  if (/^\d+$/.test(q)) {
    const cached = lastSearch.get(chatKey);
    if (!cached || Date.now() - cached.at > CACHE_TTL || !cached.items?.length) {
      return m.reply(`⚠️ لا توجد نتائج حديثة. أرسل اسم التطبيق أولاً، مثال: *.مهكرة Minecraft*\n\n> *${IDENTITY.signature}*`);
    }
    const item = cached.items[Number(q) - 1];
    if (!item) {
      return m.reply(`⚠️ لا توجد نتيجة رقم *${q}*. أرسل رقمًا بين 1 و ${cached.items.length}.\n\n> *${IDENTITY.signature}*`);
    }
    return showDetails(m, conn, item);
  }

  await m.react?.("⏳");
  await m.reply(`🔎 *جاري البحث في قاعدة بيانات التطبيقات المهكرة…*\n> *${q}*`);

  const items = await searchMirrors(q);
  if (!items.length) {
    await m.react?.("❌");
    return m.reply(
      `⚠️ لم أجد نتائج لـ *${q}* في قاعدة بيانات التطبيقات المهكرة.\n` +
        `> جرّب الاسم بالإنجليزية أو كلمات أقصر.\n\n> *${IDENTITY.signature}*`
    );
  }

  lastSearch.set(chatKey, { items, at: Date.now() });
  if (lastSearch.size > 200) {
    const oldest = [...lastSearch.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) lastSearch.delete(oldest[0]);
  }

  await m.reply(formatResults(q, items));
  await m.react?.("✅");
};

handler.category = "search";
handler.usage = ["مهكرة <اسم التطبيق أو اللعبة>"];
handler.command = ["مهكرة", "مودات"];
handler.desc = "البحث عن التطبيقات والألعاب المهكرة في ترايد مود مع رابط التحميل المباشر";

export default handler;
