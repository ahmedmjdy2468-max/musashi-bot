/**
 * 🔱 MUSASHI BOT · modules/search/anime_flow.js
 * بحث أنمي تفاعلي: .انمي <اسم> → نتائج AniList/Kitsu → اختيار عمل →
 * .انمي_حلقات <id> → اختيار حلقة → .انمي_حلقة <id> <رقم> → جودات/سيرفرات.
 * المشاهدة/التحميل عبر مزود مرخّص فقط (ANIME_PROVIDER_URL) — بدونه «غير مهيأ» بصدق،
 * لا روابط حلقات مقرصنة أبداً.
 */
import { searchAnime, getAnimeInfo } from "../../core/animeinfo.js";
import { IDENTITY } from "../../core/theme.js";
import { ctaUrlButton, sendInteractiveCard, sendSectionMenu, webCtaFallback } from "../../lib/interactive.js";
import { arabicPlatformButtons, arabicPlatformsText, arabicProviderConfigured, fetchArabicServers, validArabicServers } from "../../lib/arabicMedia.js";
import { publicArabicFailure } from "../../core/publicCopy.js";

export function animeProviderConfigured(env = process.env) {
  return arabicProviderConfigured(env);
}

/** بطاقة المنصات العربية الرسمية عند غياب مزود مرخّص — أزرار خضراء تفتح المنصة. */
export function arabicAnimePlatformsCard(info, ep) {
  const body = [
    `🎬 *${info?.title || "الأنمي"} — الحلقة ${ep}*`,
    "⚙️ المشاهدة داخل البوت *غير مهيأة* — تحتاج مزوداً عربياً مرخّصاً يضبطه المالك.",
    "📺 شاهدها رسمياً بالعربية على:",
    arabicPlatformsText("anime"),
  ].join("\n");
  return {
    title: "📺 منصات عربية رسمية",
    body,
    fallbackBody: webCtaFallback(body),
    footer: IDENTITY.signature,
    buttons: arabicPlatformButtons("anime", ctaUrlButton),
  };
}

export function episodeRows(info, { page = 1, perPage = 10 } = {}) {
  const total = Number(info?.episodes) || 0;
  const start = (page - 1) * perPage + 1;
  const rows = [];
  for (let ep = start; ep < start + perPage && ep <= total; ep++) {
    rows.push({
      title: `الحلقة ${ep}`,
      description: "عرض سيرفرات المشاهدة والتحميل",
      id: `.انمي_حلقة ${info.id} ${ep}`,
    });
  }
  if (start + perPage <= total) {
    rows.push({ title: "الحلقات التالية ➡️", description: `من ${start + perPage}`, id: `.انمي_حلقات ${info.id} ${page + 1}` });
  }
  return rows;
}

export async function animeSearchFlow(m, conn, query) {
  const { results, source } = await searchAnime(query, { limit: 10 });
  if (!results.length) return m.reply("❌ لا نتائج لهذا الاسم. جرّب اسماً آخر بالعربية أو الإنجليزية.");
  const body = [
    `🔍 *نتائج بحث الأنمي* — ${query}`,
    `النتائج: ${results.length} · بيانات عربية أولاً`,
    ...results.map((r, i) => `${i + 1}. *${r.title}* ⭐ ${r.score ?? "—"} · ${r.formatAr}${r.episodes ? ` · ${r.episodes} حلقة` : ""}`),
    "اختر الأنمي من القائمة 👇",
  ].join("\n");
  const sections = [{
    title: "اختر الأنمي 🎬",
    rows: results.map((r) => ({
      title: r.title.slice(0, 60),
      description: `⭐ ${r.score ?? "—"} · ${r.formatAr}${r.episodes ? ` · ${r.episodes} حلقة` : ""}`.slice(0, 72),
      id: `.انمي_حلقات ${r.id}`,
    })),
  }];
  try {
    return await sendSectionMenu(conn, m.chat, { title: "🎬 اختر الأنمي", body, buttonText: "🎬 اختر الأنمي", sections }, m);
  } catch {
    return m.reply(body + `\n\nللحلقات: *.انمي_حلقات ${results[0].id}*`);
  }
}

/** سيرفرات المزود المرخّص الصالحة فقط: رابط HTTPS رسمي من المزود نفسه. */
export function validProviderServers(servers) {
  return validArabicServers(servers);
}

/**
 * بطاقة الجودات: كل جودة زر CTA أخضر يفتح رابط المزود المرخّص مباشرة.
 * لا صفوف قائمة تعيد إرسال .انمي_حلقة (كانت حلقة لا نهائية)، ولا رابط خام في النص.
 */
export function episodeQualityCard(info, ep, servers) {
  const valid = validProviderServers(servers);
  const body = [
    `🎬 *${info?.title || "الأنمي"} — الحلقة ${ep}*`,
    ...valid.map((s) => `• ${s.quality} ${s.name}${s.sizeMb ? ` (${s.sizeMb} MB)` : ""} · MP4`.replace(/\s+/g, " ").trim()),
    "👇 اختر الجودة من الزر الأخضر وستفتح عند المزود المرخّص.",
  ].join("\n");
  return {
    title: "🎬 الجودات والسيرفرات",
    body,
    fallbackBody: webCtaFallback(body),
    footer: IDENTITY.signature,
    buttons: valid.map((s) => ctaUrlButton(`▶️ ${s.quality} ${s.name}`.replace(/\s+/g, " ").trim(), s.url)),
    servers: valid,
  };
}

export function createAnimeFlowHandler(deps = {}) {
  const getInfo = deps.getAnimeInfo || getAnimeInfo;
  const fetchImpl = deps.fetch || globalThis.fetch;
  const sendCard = deps.sendInteractiveCard || sendInteractiveCard;
  const env = deps.env || process.env;
  const handler = async (m, { conn, text, command }) => {
  const input = String(text || "").trim();
  try {
    await m.react?.("⏳");
    if (command === "انمي_حلقات") {
      const [ref, pageRaw] = input.split(/\s+/);
      if (!ref) return m.reply("اكتب: *.انمي naruto* ثم اختر من القائمة.");
      const info = await getInfo(ref);
      if (!info?.episodes) return m.reply(`🎬 *${info?.title || ref}* — عدد الحلقات غير معروض من المصدر بعد.`);
      const page = Math.max(1, Number(pageRaw) || 1);
      const body = `🎬 *${info.title}*\nالحلقات: ${info.episodes} · ⭐ ${info.score ?? "—"}\nاختر الحلقة 👇`;
      const sections = [{ title: "اختر الحلقة 🎬", rows: episodeRows(info, { page }) }];
      try {
        await sendSectionMenu(conn, m.chat, { title: "🎬 اختر الحلقة", body, buttonText: "🎬 اختر الحلقة", sections }, m);
      } catch {
        await m.reply(body + `\nمثال: *.انمي_حلقة ${info.id} 1*`);
      }
      await m.react?.("✅");
      return;
    }
    // انمي_حلقة
    const [ref, epRaw] = input.split(/\s+/);
    const ep = Number(epRaw);
    if (!ref || !Number.isInteger(ep) || ep < 1) return m.reply("اكتب: *.انمي_حلقة <id> <رقم الحلقة>*");
    const info = await getInfo(ref);
    if (info?.episodes && ep > info.episodes) return m.reply(`❌ الحلقة ${ep} غير موجودة — المجموع ${info.episodes}.`);
    if (!animeProviderConfigured(env)) {
      await m.react?.("⚙️");
      return sendCard(conn, m.chat, arabicAnimePlatformsCard(info, ep), m);
    }
    // مزود عربي مرخّص مضبوط: يرجع JSON {servers:[{name,quality,sizeMb,url,arabic}]} بروابطه الرسمية
    const { servers } = await fetchArabicServers({ kind: "episode", id: ref, ep, env, fetchImpl });
    const card = episodeQualityCard(info, ep, servers);
    if (!card.servers.length) return m.reply(`🎬 الحلقة ${ep} غير متاحة عند المزود المرخّص حالياً.`);
    await sendCard(conn, m.chat, card, m);
    await m.react?.("✅");
  } catch (err) {
    await m.react?.("❌");
    return m.reply(`❌ تعذّر إكمال طلب الأنمي: ${publicArabicFailure(err, "حاول لاحقاً")}`);
  }
  };
  handler.command = ["انمي_حلقات", "انمي_حلقة"];
  handler.category = "search";
  handler.usage = ["انمي_حلقات <id>", "انمي_حلقة <id> <رقم>"];
  handler.desc = "حلقات الأنمي بالعربية: بحث واختيار حلقة ثم سيرفرات عربية عبر مزود مرخّص، وبدونه منصات عربية رسمية (Crunchyroll/سبيستون غو).";
  return handler;
}

const handler = createAnimeFlowHandler();
export default handler;
