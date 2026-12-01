/**
 * 🔱 MUSASHI BOT · modules/games/lefel.js
 * بطاقة اللفل بنمط Toki — يعرض رتبتك، خبرتك، تقدّمك للرتبة التالية،
 * نقاط الألعاب، ونقاط المسابقات. اكتب .ليفل @منشن لعرض بطاقة صديق.
 */
import { ensureUserRecord, getSamuraiProfile, getRankForXp } from "../../core/samurai.js";
import { formatBox } from "../../core/theme.js";
import { getUserTokiPoints } from "./../../lib/tokiEngine.js";

function progressBar(xp, minXp, nextXp, isMax) {
  if (isMax || nextXp <= minXp) return "▰".repeat(10);
  const pct = Math.max(0, Math.min(1, (xp - minXp) / (nextXp - minXp)));
  const filled = Math.round(pct * 10);
  return "▰".repeat(filled) + "▱".repeat(10 - filled);
}

const handler = async (m, { conn, args = [] }) => {
  const mention = Array.isArray(m.mentionedJid) ? m.mentionedJid[0] : null;
  const target = mention || m.sender;
  const user = ensureUserRecord(target, m.pushName || "");
  if (!user) return m.reply("⚠️ لم أستطع قراءة بيانات هذا الحساب.");

  const profile = getSamuraiProfile(target);
  const rank = getRankForXp(profile.xp);
  const tokiPoints = getUserTokiPoints(target);
  const quizPoints = Number(global.db?.users?.[target]?.quizPoints) || 0;

  const progress = rank.isMax
    ? "🏆 وصلت لأعلى رتبة!"
    : `${progressBar(profile.xp, rank.minXp, rank.nextXp, rank.isMax)} (${profile.xp - rank.minXp}/${rank.nextXp - rank.minXp})`;

  const card = formatBox(
    `⚡ بطاقة اللفل — @${target.split("@")[0]}`,
    [
      `🎖️ الرتبة: *${profile.rankName}*`,
      `🆔 اللفل: *${profile.level}*`,
      `⭐ الخبرة: *${profile.xp}* XP`,
      `📈 التقدم: ${progress}`,
      "",
      `🎮 نقاط الألعاب: *${tokiPoints}* نقطة`,
      `❓ نقاط المسابقات: *${quizPoints}* نقطة`,
      `🏆 انتصارات الألعاب: *${profile.gamesWon}*`,
      `🍪 الكوكيز: *${profile.cookies}*`,
      "",
      mention ? "✍️ هذه بطاقة صديقك — اكتب `.ليفل` لعرض بطاقتك." : "✍️ العب أكثر لتطوّر رتبتك: `.اكس` • `.دوم` • `.تاريخ`",
    ],
    "⚡"
  );

  await conn
    .sendMessage(m.chat, { text: card, mentions: [target] }, { quoted: m })
    .catch(() => m.reply(card));
};

handler.usage = ["ليفل"];
handler.category = "games";
handler.command = ["ليفل"];
handler.desc = "بطاقة اللفل — عرض رتبتك وخبرتك وتقدّمك ونقاط الألعاب والمسابقات، مع إمكانية عرض بطاقة صديق بالمنشن";
export default handler;
