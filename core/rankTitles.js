/**
 * ⛩️ MUSASHI BOT · core/rankTitles.js
 * V6.6 — الألقاب اليابانية الموحّدة مع الرتب:
 * جدول قياسي واحد (21 رتبة) يطابق SAMURAI_RANKS في core/samurai.js واحداً بواحد،
 * ويوفّر أيضاً مقابِل لمستويات core/style.js rankTitle (7 طبقات).
 * إضافي بالكامل: لا يعدّل أي نظام قديم — الملفات القديمة تستمر كما هي.
 */
import { SAMURAI_RANKS, getRankForXp } from "./samurai.js";

export const UNIFIED_RANK_TITLES = Object.freeze([
  { level: 0,  jp: "道場の弟子",   romaji: "Dōjō no Deshi",     arabic: "تلميذ الدوجو" },
  { level: 1,  jp: "木刀使い",     romaji: "Bokutō Tsukai",     arabic: "حامل الخشب" },
  { level: 2,  jp: "初心の剣士",   romaji: "Shoshin no Kenshi", arabic: "مبارز مبتدئ" },
  { level: 3,  jp: "門番",         romaji: "Monban",            arabic: "حارس البوابة" },
  { level: 4,  jp: "影の忍者",     romaji: "Kage no Ninja",     arabic: "نينجا الظل" },
  { level: 5,  jp: "流浪の浪人",   romaji: "Rurō no Rōnin",     arabic: "رونين متجول" },
  { level: 6,  jp: "侍の闘士",     romaji: "Samurai no Tōshi",  arabic: "مقاتل الساموراي" },
  { level: 7,  jp: "雷の剣",       romaji: "Kaminari no Ken",   arabic: "سيف البرق" },
  { level: 8,  jp: "武蔵の弟子",   romaji: "Musashi no Deshi",  arabic: "تلميذ موساشي" },
  { level: 9,  jp: "刀の騎士",     romaji: "Katana no Kishi",   arabic: "فارس الكاتانا" },
  { level: 10, jp: "二刀の達人",   romaji: "Nitō no Tatsujin",  arabic: "سيد النصلين" },
  { level: 11, jp: "鬼殺し",       romaji: "Oni-goroshi",       arabic: "قاتل الأوني" },
  { level: 12, jp: "城の将",       romaji: "Shiro no Shō",      arabic: "قائد الحصن" },
  { level: 13, jp: "戦の大将",     romaji: "Ikusa no Taishō",   arabic: "جنرال الحرب" },
  { level: 14, jp: "京の龍",       romaji: "Kyō no Ryū",        arabic: "تنين كيوتو" },
  { level: 15, jp: "侍の賢者",     romaji: "Samurai no Kenja",  arabic: "حكيم الساموراي" },
  { level: 16, jp: "覇気の主",     romaji: "Haki no Aruji",     arabic: "سيد الهاكي" },
  { level: 17, jp: "剣の聖",       romaji: "Ken no Sei",        arabic: "قديس السيف" },
  { level: 18, jp: "帝国の将軍",   romaji: "Teikoku no Shōgun", arabic: "شوقو الإمبراطورية" },
  { level: 19, jp: "東方の伝説",   romaji: "Tōhō no Densetsu",  arabic: "أسطورة الشرق" },
  { level: 20, jp: "宮本武蔵",     romaji: "Miyamoto Musashi",  arabic: "الساموراي الأوحد" },
]);

export function japaneseTitleForRankLevel(rankLevel = 0) {
  const lvl = Math.max(0, Math.min(UNIFIED_RANK_TITLES.length - 1, Math.floor(Number(rankLevel) || 0)));
  return UNIFIED_RANK_TITLES[lvl] || null;
}

export function japaneseTitleForXp(xp = 0) {
  const rank = getRankForXp(xp);
  return { rank, title: japaneseTitleForRankLevel(rank.level) };
}

export function japaneseTitleForLevel(level = 0) {
  const lvl = Math.max(0, Math.floor(Number(level) || 0));
  const tier =
    lvl >= 35 ? 20 :
    lvl >= 25 ? 18 :
    lvl >= 18 ? 17 :
    lvl >= 12 ? 15 :
    lvl >= 7  ? 12 :
    lvl >= 3  ? 8  : 2;
  return japaneseTitleForRankLevel(tier);
}

export function formatRankWithTitle(rankName = "", title = null) {
  if (!title) return String(rankName);
  return `${rankName} —「${title.jp}」(${title.romaji})`;
}

export function formatFullTitlesTable() {
  return UNIFIED_RANK_TITLES.map((t) => {
    const rank = SAMURAI_RANKS[t.level];
    return `*${String(t.level + 1).padStart(2, "0")}.* ${rank.name} —「${t.jp}」(${t.romaji})`;
  }).join("\n");
}

const rankTitles = {
  UNIFIED_RANK_TITLES,
  japaneseTitleForRankLevel,
  japaneseTitleForXp,
  japaneseTitleForLevel,
  formatRankWithTitle,
  formatFullTitlesTable,
};

export default rankTitles;
