/**
 * 🔱 MUSASHI BOT · modules/search/anime_info.js
 * معلومات الأنمي (مسلسلات وأفلام) من مصدر مجاني متحقَّق منه: AniList + Kitsu بديلاً.
 * كل ما يُعرض مأخوذ حرفياً من المصدر — لا اختراع نتائج أو أعداد حلقات.
 */
import { searchAnime, getAnimeInfo, clearAnimeInfoCache } from "../../core/animeinfo.js";
import { IDENTITY } from "../../core/theme.js";

const HELP = [
  "╭─┬─┬─⇠ 🎬 معلومات الأنمي ⇢─┬─┬─╮",
  "│ • `\\.انمي_معلومات Naruto` — بحث بالاسم",
  "│ • `\\.انمي_معلومات 20` — عرض عمل برقم AniList",
  "│ • `\\.انمي_معلومات kitsu:1555` — عرض عمل من Kitsu",
  "│ • المصدر: AniList (مجاني) وKitsu بديلاً عند تعطله",
  "│ • الأرقام المعروضة حرفية من المصدر — لا تقديرات",
  `╰─┬─┬─⇠ ⚔️ ⇢─┬─┬─╯`,
].join("\n");

function fmtScore(info) {
  if (info.score == null) return "غير مقيّم";
  return `${info.score}/${info.scoreScale}`;
}

function fmtLine(label, value) {
  if (value == null || value === "" || (Array.isArray(value) && !value.length)) return null;
  return `│ ${label} ${value}`;
}

export function formatAnimeCard(info) {
  const lines = [
    "╭─┬─┬─⇠ 🎬 معلومات الأنمي ⇢─┬─┬─╮",
    fmtLine("🏷 العنوان:", `*${info.title}*`),
    info.titleEn && info.titleEn !== info.title ? fmtLine("🌐 الاسم الإنجليزي:", info.titleEn) : null,
    fmtLine("📺 النوع:", info.formatAr),
    fmtLine("📡 الحالة:", info.statusAr),
    fmtLine("🎞 الحلقات:", info.episodes != null ? `${info.episodes}` : "غير معروض بعد"),
    fmtLine("⏱ مدة الحلقة:", info.duration != null ? `${info.duration} دقيقة` : null),
    fmtLine("⭐ التقييم:", fmtScore(info)),
    fmtLine("📅 السنة:", info.year),
    fmtLine("🏷 التصنيفات:", info.genres?.length ? info.genres.join(" · ") : null),
  ].filter(Boolean);

  const desc = (info.description || "").trim();
  if (desc) {
    const short = desc.length > 500 ? `${desc.slice(0, 500)}…` : desc;
    lines.push(`│ 📖 الوصف: ${short}`);
  }

  lines.push("│");
  lines.push(fmtLine("🔗 AniList:", info.source === "AniList" ? info.siteUrl : null));
  lines.push(fmtLine("🔗 MyAnimeList:", info.malUrl));
  lines.push(fmtLine("🔗 Kitsu:", info.source === "Kitsu" ? info.siteUrl : null));
  lines.push(fmtLine("🎬 الإعلان:", info.trailerUrl));
  lines.push("│");
  lines.push(`│ 🌐 المصدر: *${info.source}* (مجاني)`);
  lines.push(`│ *${IDENTITY.signature}*`);
  lines.push("╰─┬─┬─⇠ ⚔️ ⇢─┬─┬─╯");
  return lines.filter((l) => l !== null).join("\n");
}

function formatSearchList(results, sourceLabel) {
  const lines = [
    "╭─┬─┬─⇠ 🔍 نتائج البحث ⇢─┬─┬─╮",
    ...results.map(
      (r, i) =>
        `│ *${i + 1}.* ${r.title}${r.titleEn && r.titleEn !== r.title ? ` (${r.titleEn})` : ""}\n` +
        `│    📺 ${r.formatAr} · ⭐ ${fmtScore(r)}${r.episodes != null ? ` · 🎞 ${r.episodes} حلقة` : ""}${r.year ? ` · 📅 ${r.year}` : ""}`
    ),
    "│",
    "│ 💡 لعرض عمل محدد اكتب: *.انمي_معلومات* + الرقم التسلسلي للعمل",
    "│ 💡 مثال: `.انمي_معلومات " + (results[0]?.id || "") + "`",
    `│ 🌐 المصدر: *${sourceLabel}* (مجاني)`,
    `│ *${IDENTITY.signature}*`,
    "╰─┬─┬─⇠ ⚔️ ⇢─┬─┬─╯",
  ];
  return lines.join("\n");
}

const handler = async (m, { conn, text }) => {
  const query = String(text || "").trim();
  if (!query) return m.reply(HELP);

  try {
    await m.react?.("⏳");

    const isRef = /^(?:anilist:)?\d+$|^kitsu:\d+$/i.test(query);
    if (isRef) {
      const info = await getAnimeInfo(query);
      const card = formatAnimeCard(info);
      if (info.cover && typeof conn?.sendMessage === "function") {
        try {
          await conn.sendMessage(m.chat, { image: { url: info.cover }, caption: card }, { quoted: m });
          await m.react?.("✅");
          return;
        } catch {}
      }
      await m.react?.("✅");
      return m.reply(card);
    }

    const { results, source } = await searchAnime(query, { limit: 6 });
    if (!results.length) {
      await m.react?.("❌");
      return m.reply("❌ لا توجد نتائج لهذا الاسم في المصادر المتاحة. جرّب الاسم الإنجليزي.");
    }

    const top = results[0];
    let card = formatAnimeCard(top);
    if (results.length > 1) {
      card += "\n\n" + formatSearchList(results.slice(1), source);
    }

    if (top.cover && typeof conn?.sendMessage === "function") {
      try {
        await conn.sendMessage(m.chat, { image: { url: top.cover }, caption: card }, { quoted: m });
        await m.react?.("✅");
        return;
      } catch {}
    }
    await m.react?.("✅");
    return m.reply(card);
  } catch (err) {
    await m.react?.("❌");
    return m.reply(String(err?.message || err || "❌ تعذّر جلب معلومات الأنمي الآن — تأكد من الاسم وأعد المحاولة بعد لحظات."));
  }
};

handler.command = ["انمي_معلومات"];
handler.category = "search";
handler.usage = ["انمي_معلومات <اسم أو رقم AniList أو kitsu:رقم>"];
handler.desc = "يعرض معلومات مسلسلات وأفلام الأنمي من AniList مجاناً (وKitsu بديلاً): الحلقات والتقييم والتصنيفات والوصف والروابط الرسمية.";

export default handler;
