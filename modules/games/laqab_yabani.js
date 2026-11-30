/**
 * ⛩️ MUSASHI BOT · modules/games/laqab_yabani.js
 * V6.6 — اللقب الياباني الموحّد مع الرتب:
 *   .لقب_ياباني          — رتبتك الحالية + لقبها الياباني الرسمي (كانجي + روماجي)
 *   .لقب_ياباني الكل     — الجدول الموحّد الكامل (21 رتبة)
 *   .لقب_ياباني @منشن    — لقب صديق
 * يعتمد على core/rankTitles.js (جدول قياسي موحّد) بلا تعديل أي نظام قديم.
 */
import { ensureUserRecord, getSamuraiProfile } from "../../core/samurai.js";
import {
  japaneseTitleForXp,
  formatRankWithTitle,
  formatFullTitlesTable,
} from "../../core/rankTitles.js";
import { formatBox } from "../../core/theme.js";

const handler = async (m, { conn, args = [] }) => {
  const wantsAll = (args || []).some((a) => String(a || "").trim() === "الكل");
  if (wantsAll) {
    const card = formatBox(
      "⛩️ الألقاب اليابانية الموحّدة — 21 رتبة",
      [
        formatFullTitlesTable(),
        "",
        "✍️ اكتب `.لقب_ياباني` لمعرفة لقبك الحالي.",
      ],
      "⛩️"
    );
    return conn
      .sendMessage(m.chat, { text: card }, { quoted: m })
      .catch(() => m.reply(card));
  }

  const mention = Array.isArray(m.mentionedJid) ? m.mentionedJid[0] : null;
  const target = mention || m.sender;
  const user = ensureUserRecord(target, m.pushName || "");
  if (!user) return m.reply("⚠️ لم أستطع قراءة بيانات هذا الحساب.");

  const profile = getSamuraiProfile(target);
  const { rank, title } = japaneseTitleForXp(profile.xp);
  const line = formatRankWithTitle(rank.name, title);

  const card = formatBox(
    `⛩️ اللقب الياباني — @${target.split("@")[0]}`,
    [
      `🎏 لقبك الموحّد:`,
      `*「${title.jp}」*`,
      `🔊 ${title.romaji} — ${title.arabic}`,
      "",
      `🎗️ الرتبة: *${profile.rankName}*`,
      `🎯 المستوى: *${rank.level + 1}/21*`,
      `⭐ الخبرة: *${profile.xp}* XP`,
      "",
      mention ? "✍️ هذه بطاقة صديقك." : "✍️ اكتب `.لقب_ياباني الكل` لعرض الجدول الكامل.",
    ],
    "⛩️"
  );

  await conn
    .sendMessage(m.chat, { text: card, mentions: [target] }, { quoted: m })
    .catch(() => m.reply(card));
};

handler.usage = ["لقب_ياباني", "لقب_ياباني الكل", "لقب_ياباني @منشن"];
handler.category = "games";
handler.command = ["لقب_ياباني", "اللقب_الياباني"];
handler.desc = "الألقاب اليابانية الموحّدة مع الرتب — لقبك بالكانجي والروماجي (V6.6)";
export default handler;
