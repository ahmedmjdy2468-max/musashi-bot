/**
 * ⚔️ MUSASHI BOT · modules/samurai/clan_challenges.js
 * V6.7 — أوامر التحديات بين العشائر (إضافي بالكامل):
 *   .تحدى_عشيرة <اسم>  — إعلان تحدٍّ
 *   .قبول_تحد          — قبول وحسم المعركة
 *   .رفض_تحد           — رفض
 *   .تحديات_العشائر    — عرض التحديات الجارية
 */
import {
  listClanChallenges,
  challengeClan,
  acceptClanChallenge,
  declineClanChallenge,
  clanPower,
  CLAN_CHALLENGE_EXPIRY_MS,
} from "../../core/clanWars.js";
import { getUserClan } from "../../core/samurai.js";
import { formatBox } from "../../core/theme.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";

function fmtHours(ms) {
  return `${Math.floor(ms / 3600000)} ساعة`;
}

function challengeLine(ch, now) {
  const remaining = Number(ch.expiresAt || 0) - now;
  return [
    `🗡️ *${ch.fromName}* ⚔️ ضد *${ch.toName}*`,
    `   🆔 \`${ch.id}\` — ⏳ ينتهي خلال ${fmtHours(Math.max(0, remaining))}`,
  ].join("\n");
}

const handler = async (m, { conn, args = [], command }) => {
  const norm = normalizeArabic(command || "");
  const now = Date.now();

  if (norm === normalizeArabic("تحدى_عشيرة")) {
    const targetQuery = (args || []).join(" ").trim();
    if (!targetQuery) {
      return m.reply("✍️ اكتب اسم العشيرة المراد تحديها:\n`.تحدى_عشيرة <اسم>`");
    }
    const res = await challengeClan(m.sender, targetQuery, { now });
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    const ch = res.challenge;
    const card = formatBox(
      "🗡️ تحدٍّ عشائري معلن!",
      [
        `*${ch.fromName}* يتحدّى *${ch.toName}*!`,
        "",
        `🆔 التحدي: \`${ch.id}\``,
        `⏳ مدة القبول: ${fmtHours(CLAN_CHALLENGE_EXPIRY_MS)}`,
        `💪 قوة المتحدّي: *${clanPower(getUserClan(ch.fromId))}*`,
        "",
        `⚜️ يا أعضاء *${ch.toName}* — اكتبوا \`.قبول_تحد\` لخوض المعركة!`,
      ],
      "⚔️"
    );
    return conn.sendMessage(m.chat, { text: card }, { quoted: m }).catch(() => m.reply(card));
  }

  if (norm === normalizeArabic("قبول_تحد") || norm === normalizeArabic("قبول_تحدي")) {
    const res = await acceptClanChallenge(m.sender, { now });
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    const { winner, loser, winnerGrant } = res;
    const lines = res.draw
      ? [
          "🤝 *تعادل* — تساوت قوة العشيرتين، بلا نقاط عشيرة.",
          "",
          `🎁 مكافأة التعادل: *+${winnerGrant?.xpAdded || 0}* XP · *+${winnerGrant?.cookiesAdded || 0}* مون`,
        ]
      : [
          `🏆 الفائز: *${winner.name}* (قوة *${winner.power}*)`,
          `💀 الخاسر: *${loser.name}* (قوة *${loser.power}*)`,
          "",
          // النقاط الفعلية بعد السقف اليومي، لا الثابت دائمًا
          `🎖️ +${Math.max(res.points?.from || 0, res.points?.to || 0)} نقطة عشيرة للفائز`,
          `🎁 غنيمة بطل المعركة: *+${winnerGrant?.xpAdded || 0}* XP · *+${winnerGrant?.cookiesAdded || 0}* مون`,
        ];
    const card = formatBox(
      "⚔️ حُسم التحدي العشائري!",
      [...lines, "", "📜 سُجّلت المعركة في سجل الحروب للعشيرتين."],
      "⚔️"
    );
    return conn.sendMessage(m.chat, { text: card }, { quoted: m }).catch(() => m.reply(card));
  }

  if (norm === normalizeArabic("رفض_تحد") || norm === normalizeArabic("رفض_تحدي")) {
    const res = await declineClanChallenge(m.sender, { now });
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply(`🚫 تم رفض تحدي *${res.challenge.fromName}*. لا مكافآت ولا خسارة نقاط.`);
  }

  const challenges = listClanChallenges();
  if (!challenges.length) {
    return m.reply("📭 لا توجد تحديات جارية بين العشائر.\n✍️ ابدأ واحدة: `.تحدى_عشيرة <اسم>`");
  }
  const card = formatBox(
    `⚔️ التحديات الجارية (${challenges.length})`,
    [
      ...challenges.slice(0, 10).map((ch) => challengeLine(ch, now)),
      challenges.length > 10 ? `… و${challenges.length - 10} أخرى.` : "",
      "",
      "✍️ `.قبول_تحد` — أعضاء العشيرة المتحدَّة يحسمون المعركة.",
    ].filter(Boolean),
    "⚔️"
  );
  return conn.sendMessage(m.chat, { text: card }, { quoted: m }).catch(() => m.reply(card));
};

handler.usage = ["تحدى_عشيرة <اسم>", "قبول_تحد", "رفض_تحد", "تحديات_العشائر"];
handler.category = "samurai";
handler.command = ["تحدى_عشيرة", "قبول_تحد", "رفض_تحد", "تحديات_العشائر"];
handler.desc = "تحديات وحروب بين العشائر — إعلان تحدٍّ وقبوله وحسمه بقوة العشيرة وأعضائها (V6.7)";
export default handler;
