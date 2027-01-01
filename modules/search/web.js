/**
 * 🔱 MUSASHI BOT — بحث ويكيبيديا الرسمي
 * الملخص من واجهة ويكيبيديا الرسمية. البحث العام لا يكشط صفحات محركات البحث،
 * ولا يطبع رابطاً خاماً في الرد.
 */
import { IDENTITY } from "../../core/theme.js";
import { publicArabicFailure } from "../../core/publicCopy.js";
import { ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

export function wikipediaLang(query) {
  return /[\u0600-\u06FF]/.test(String(query || "")) ? "ar" : "en";
}

export function wikipediaPageUrl(title, lang = "ar") {
  const safeLang = lang === "en" ? "en" : "ar";
  return `https://${safeLang}.wikipedia.org/wiki/${encodeURIComponent(String(title || "").trim())}`;
}

export function wikiArticleBody(page) {
  const extract = String(page?.extract || "").trim();
  const clipped = extract.length > 900 ? `${extract.slice(0, 900)}…` : extract;
  return (
    `📚 *${page?.title || "مقالة ويكيبيديا"}*\n\n` +
    `${clipped || "لا يوجد ملخص لهذه المقالة."}\n\n` +
    `الملخص من ويكيبيديا الرسمية. فتح المقالة من الزر الأخضر.\n` +
    `> *${IDENTITY.signature}*`
  );
}

export function webSearchRefusal(query) {
  const subject = String(query || "").trim();
  const line = subject ? `البحث عن *${subject}* لا يكشط صفحات محركات البحث.` : "البحث العام لا يكشط صفحات محركات البحث.";
  return (
    `🔎 *بحث رسمي*\n\n` +
    `${line}\n` +
    `لا توجد واجهة بحث رسمية مهيأة الآن، لذلك لا تُعرض نتائج مخترعة.\n` +
    `للملخص من ويكيبيديا الرسمية: *.ويكي* ثم كلمات البحث.\n\n` +
    `> *${IDENTITY.signature}*`
  );
}

async function wikiSummary(query) {
  const lang = wikipediaLang(query);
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
  const pageTitle = summary.title || title;

  return {
    title: pageTitle,
    extract: summary.extract || "",
    url: summary.content_urls?.desktop?.page || wikipediaPageUrl(pageTitle, lang),
    thumbnail: summary.thumbnail?.source || null,
  };
}

async function sendWikiArticle(m, conn, command, page) {
  const body = wikiArticleBody(page);
  const fallback = webCtaFallback(body, `.${command}`);
  const sent = await sendInteractiveCard(
    conn,
    m.chat,
    {
      title: "ويكيبيديا",
      body,
      fallbackBody: fallback,
      image: page.thumbnail || null,
      buttons: [ctaUrlButton("افتح المقالة", page.url)],
    },
    m,
  );
  if (!sent) await m.reply(fallback);
}

const handler = async (m, { conn, command, text }) => {
  const query = String(text || "").trim() || m.quoted?.text?.trim() || "";
  const cmd = String(command || "").toLowerCase();

  if (!query) {
    return m.reply(
      `🔎 *بحث*\n\n` +
        `> *.ويكي كلمات البحث*\n\n` +
        `*أمثلة:*\n` +
        `> *.ويكي ميازاكي*\n` +
        `> *.بحث تاريخ الساموراي*\n\n` +
        `> *${IDENTITY.signature}*`
    );
  }

  /* ───── ويكيبيديا الرسمية ───── */
  if (cmd === "ويكي" || cmd === "wikipedia") {
    try {
      await m.react?.("📚");
      const page = await wikiSummary(query);
      await sendWikiArticle(m, conn, command, page);
      await m.react?.("✅");
    } catch (err) {
      console.error("[MUSASHI][plugins/search/web.js] exception", err?.stack || err);
      await m.react?.("❌");
      return m.reply(publicArabicFailure(err, "تعذّر جلب مقالة ويكيبيديا الآن. حاول مرة أخرى."));
    }
    return;
  }

  /* ───── بحث عام: بلا كشط ───── */
  await m.react?.("🔎");
  return m.reply(webSearchRefusal(query));
};

handler.usage = ["بحث", "ويكي"];
handler.category = "search";
handler.command = ["بحث", "ويب", "ويكي"];
handler.desc = "ملخص ويكيبيديا من الواجهة الرسمية بزر أخضر. البحث العام لا يكشط صفحات الويب";

export default handler;
