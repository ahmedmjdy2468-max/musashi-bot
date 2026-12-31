/**
 * 🔱 MUSASHI BOT · modules/search/anime_flow.js
 * بحث أنمي تفاعلي: .انمي <اسم> → نتائج AniList/Kitsu → اختيار عمل →
 * .انمي_حلقات <id> → اختيار حلقة → .انمي_حلقة <id> <رقم> → جودات/سيرفرات.
 * المشاهدة/التحميل عبر مزود مرخّص فقط (ANIME_PROVIDER_URL) — بدونه «غير مهيأ» بصدق،
 * لا روابط حلقات مقرصنة أبداً.
 */
import { searchAnime, getAnimeInfo } from "../../core/animeinfo.js";
import { IDENTITY } from "../../core/theme.js";
import { sendSectionMenu } from "../../lib/interactive.js";

export function animeProviderConfigured(env = process.env) {
  return Boolean(String(env.ANIME_PROVIDER_URL || "").trim());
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
  if (!results.length) return m.reply("❌ لا نتائج لهذا الاسم. جرّب الاسم الإنجليزي.");
  const body = [
    `🔍 *نتائج بحث الأنمي* — ${query}`,
    `النتائج: ${results.length} · المصدر: ${source}`,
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

const handler = async (m, { conn, text, command }) => {
  const input = String(text || "").trim();
  try {
    await m.react?.("⏳");
    if (command === "انمي_حلقات") {
      const [ref, pageRaw] = input.split(/\s+/);
      if (!ref) return m.reply("اكتب: *.انمي naruto* ثم اختر من القائمة.");
      const info = await getAnimeInfo(ref);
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
    const info = await getAnimeInfo(ref);
    if (info?.episodes && ep > info.episodes) return m.reply(`❌ الحلقة ${ep} غير موجودة — المجموع ${info.episodes}.`);
    if (!animeProviderConfigured()) {
      await m.react?.("⚙️");
      return m.reply(
        `🎬 *${info?.title || ref} — الحلقة ${ep}*\n` +
        `⚙️ سيرفرات المشاهدة والتحميل (MP4 بجودات) *غير مهيأة* — تحتاج مزوداً مرخّصاً يضبطه المالك (ANIME_PROVIDER_URL).\n` +
        `> معلومات العمل: *.انمي_معلومات ${ref}*\n> *${IDENTITY.signature}*`
      );
    }
    // مزود مرخّص مضبوط: يرجع JSON {servers:[{name,quality,sizeMb,url}]} بروابطه الرسمية
    const base = String(process.env.ANIME_PROVIDER_URL).replace(/\/$/, "");
    const res = await fetch(`${base}/episode?id=${encodeURIComponent(ref)}&ep=${ep}`, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`provider HTTP ${res.status}`);
    const data = await res.json();
    const servers = Array.isArray(data?.servers) ? data.servers.slice(0, 10) : [];
    if (!servers.length) return m.reply(`🎬 الحلقة ${ep} غير متاحة عند المزود المرخّص حالياً.`);
    const sections = [{
      title: "اختر الجودة/السيرفر 🎬",
      rows: servers.map((s) => ({
        title: `${s.quality || ""} ${s.name || "سيرفر"}`.trim().slice(0, 60),
        description: s.sizeMb ? `${s.sizeMb} MB · MP4` : "MP4",
        id: `.انمي_حلقة ${ref} ${ep}`,
      })),
    }];
    const body = `🎬 *${info?.title || ref} — الحلقة ${ep}*\n` +
      servers.map((s) => `• ${s.quality || ""} ${s.name || ""}${s.sizeMb ? ` (${s.sizeMb} MB)` : ""}`).join("\n");
    await sendSectionMenu(conn, m.chat, { title: "🎬 الجودات والسيرفرات", body, buttonText: "🎬 اختر الجودة", sections }, m);
    await m.react?.("✅");
  } catch (err) {
    await m.react?.("❌");
    return m.reply(`❌ تعذّر إكمال طلب الأنمي: ${String(err?.message || err).slice(0, 160)}`);
  }
};

handler.command = ["انمي_حلقات", "انمي_حلقة"];
handler.category = "search";
handler.usage = ["انمي_حلقات <id>", "انمي_حلقة <id> <رقم>"];
handler.desc = "حلقات الأنمي بعد بحث .انمي <اسم>: اختيار حلقة ثم جودات/سيرفرات MP4 عبر مزود مرخّص فقط، وبدونه غير مهيأ بصدق.";

export default handler;
