import { getJson } from "../../lib/downloaders.js";
import { IDENTITY } from "../../core/theme.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

const REDDIT_UA = { "User-Agent": "MusashiBot/5.0 (WhatsApp)" };

function isRedditUrl(text) {
  return /reddit\.com\/r\/[^/]+\/comments\//i.test(text);
}

function postUrlToRss(text) {
  const match = text.match(/(https?:\/\/\S*reddit\.com\/r\/[^/]+\/comments\/[^/?\s]+)/i);
  return match ? `${match[1]}.rss` : null;
}

function extractImages(content) {
  const decoded = String(content || "").replace(/&amp;/g, "&");
  const urls = [];
  for (const match of decoded.matchAll(/<img[^>]+src="([^"]+)"/g)) {
    const url = match[1].replace(/&amp;/g, "&");
    if (/i\.redd\.it|preview\.redd\.it|imgur\.com/i.test(url)) urls.push(url);
  }
  return urls;
}

function decodeEntities(text) {
  return String(text || "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

async function fetchViaBridge(rssUrl) {
  const data = await getJson(
    `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`,
    { timeout: 25000 }
  );
  if (data?.status !== "ok" || !Array.isArray(data.items)) {
    throw new Error("تعذّر الوصول إلى ريديت حالياً");
  }
  return data.items;
}

const handler = async (m, { conn, text = "" }) => {
  const input = String(text || "").trim();

  if (!input) {
    return m.reply(
      `👻 *خدمة ريديت*\n\n` +
        `> *.رديت <اسم السبريدت>* — أحدث المنشورات\n` +
        `> *.رديت <رابط منشور>* — تحميل منشور بصوره\n` +
        `> مثال: *.رديت whatsapp*\n\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  try {
    await m.react?.("⏳");

    if (isRedditUrl(input)) {
      const rss = postUrlToRss(input);
      const items = await fetchViaBridge(rss);
      const post = items[0];
      if (!post) {
        await m.react?.("❌");
        return m.reply(`❌ لم أستطع قراءة هذا المنشور — تأكد أنه عام (public).`);
      }

      const images = extractImages(post.content || post.description || "");
      const caption =
        `👻 *${decodeEntities(post.title).slice(0, 120)}*\n` +
        `👤 u/${post.author || "unknown"}\n` +
        `🔗 ${post.link || input}\n` +
        `> *${IDENTITY.signature}*`;

      if (images.length && typeof conn?.sendMessage === "function") {
        const { sendMediaCollection } = await import("../../lib/downloaders.js");
        await sendMediaCollection(conn, m, images.slice(0, 3), { caption, kinds: images.map(() => "image") });
      } else {
        const body = decodeEntities(post.content || post.description || "")
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 600);
        await m.reply(`${caption}${body ? `\n\n📝 ${body}` : ""}`);
      }
      await m.react?.("✅");
      return;
    }

    const sub = input.replace(/^\/?r\//i, "").replace(/[^A-Za-z0-9_]/g, "");
    if (!sub) {
      await m.react?.("❌");
      return m.reply(`❌ أرسل اسم سبريدت صحيحاً مثل *.رديت whatsapp*`);
    }

    const items = await fetchViaBridge(`https://www.reddit.com/r/${sub}/.rss`);
    if (!items.length) {
      await m.react?.("❌");
      return m.reply(`❌ لم أجد سبريدت بهذا الاسم: *r/${sub}*`);
    }

    const lines = items.slice(0, 5).map(
      (item, i) => `┃ *${i + 1}.* ${decodeEntities(item.title).slice(0, 80)}\n┃    🔗 ${item.link}`
    );

    await m.react?.("✅");
    return m.reply(
      [
        `╭─┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈╮`,
        `   👻 *أحدث منشورات r/${sub}*`,
        `╰─┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈╯`,
        ...lines,
        `╰─┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈╯`,
        `> 💡 لتحميل منشور: أرسل رابطه بعد *.رديت*`,
        `> *${IDENTITY.signature}*`,
      ].join("\n")
    );
  } catch (err) {
    await m.react?.("❌");
    return m.reply(`❌ تعذّر الوصول إلى ريديت: ${publicArabicFailure(err, "حاول لاحقاً")}\n> *${IDENTITY.signature}*`);
  }
};

handler.command = ["رديت"];
handler.category = "downloads";
handler.usage = ["رديت <اسم السبريدت | رابط منشور>"];
handler.desc = "أحدث منشورات ريديت وتحميل منشور بالصور";

export default handler;
