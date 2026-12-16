/**
 * 🔱 MUSASHI BOT · modules/quests/season.js
 * الموسم الشهري وجوازه: .موسم · .تسجيل_موسمي · .جواز_الموسم · .متصدري_الموسم
 */
import { IDENTITY } from "../../core/theme.js";
import { withLock } from "../../core/locks.js";
import { earnCookies } from "../../core/economy.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import {
  currentSeason, seasonCheckin, getSeasonProgress, claimSeasonTiers,
  seasonLeaderboard, SEASON_TIERS,
} from "../../lib/polish/seasons.js";
import { card, errorAr, fmtCookies, fmtDurationAr, progressBar } from "../../lib/ui/index.js";

const wallet = { earn: earnCookies };

const handler = async (m, { conn, command, prefix = "." }) => {
  const cmd = normalizeArabic(command || "");
  const season = currentSeason();

  if (cmd === normalizeArabic("تسجيل_موسمي")) {
    const { locked, result } = await withLock(`season:${m.sender}`, () => seasonCheckin(m.sender));
    if (locked) return m.reply("⏳ جارٍ تسجيل حضورك…");
    if (!result.ok) return m.reply(errorAr("already_done", { hint: `نقاطك في الموسم: *${result.points}* · سلسلتك: *${result.streak}* يوم.` }));
    return m.reply(card({
      title: season.name, icon: season.icon, footer: IDENTITY.signature,
      lines: [
        `✅ سجّلت حضورك اليوم: *+${result.added} نقطة موسم*${result.bonus ? " (منها مكافأة أسبوع كامل)" : ""}`,
        `🔥 سلسلة الحضور: *${result.streak}* يوم`,
        `🏮 مجموع نقاطك: *${result.points}*`,
        `اكتب *${prefix}جواز_الموسم* لمتابعة درجات المكافأة.`,
      ],
    }));
  }

  if (cmd === normalizeArabic("جواز_الموسم")) {
    const progress = getSeasonProgress(m.sender);
    if (progress.claimable.length) {
      const { locked, result } = await withLock(`season-claim:${m.sender}`, () =>
        claimSeasonTiers(m.sender, { wallet }));
      if (!locked && result.ok) {
        return m.reply(card({
          title: "جواز الموسم", icon: "🎟️", footer: IDENTITY.signature,
          lines: [
            `🎉 استلمت مكافآت الدرجات: ${result.tiers.map((t) => `*${t.title}*`).join(" · ")}`,
            `المجموع: ${fmtCookies(result.totalCookies)}`,
            `🏮 نقاطك: *${result.points}*`,
          ],
        }));
      }
    }
    const lines = SEASON_TIERS.map((t) => {
      const done = progress.claimedTiers.includes(t.tier);
      const ready = progress.points >= t.points && !done;
      const mark = done ? "✅" : ready ? "🎁" : "🔒";
      return `${mark} *${t.title}* — ${t.points} نقطة ← ${fmtCookies(t.cookies)}`;
    });
    if (progress.next) {
      lines.push({ gap: true },
        `التقدم نحو *${progress.next.title}*: ${progressBar(progress.points / progress.next.points)} (${progress.points}/${progress.next.points})`);
    }
    return m.reply(card({ title: `جواز ${season.name}`, icon: "🎟️", lines, footer: IDENTITY.signature }));
  }

  if (cmd === normalizeArabic("متصدري_الموسم")) {
    const top = seasonLeaderboard({ limit: 10 });
    if (!top.length) {
      return m.reply(card({
        title: season.name, icon: season.icon, footer: IDENTITY.signature,
        lines: ["لا نقاط مسجلة بعد في هذا الموسم.", `كن أول من يسجّل: *${prefix}تسجيل_موسمي*`],
      }));
    }
    const medals = ["🥇", "🥈", "🥉"];
    const lines = top.map((e, i) => `${medals[i] || `*${i + 1}.*`} @${e.jid.split("@")[0]} — *${e.points}* نقطة`);
    return conn.sendMessage(m.chat, {
      text: card({ title: `متصدرو ${season.name}`, icon: "🏆", lines, footer: IDENTITY.signature }),
      mentions: top.map((e) => e.jid),
    }, { quoted: m }).catch(() => m.reply(lines.join("\n")));
  }

  // .موسم
  const progress = getSeasonProgress(m.sender);
  return m.reply(card({
    title: season.name, icon: season.icon, footer: IDENTITY.signature,
    lines: [
      `_${season.motto}_`,
      `⏳ ينتهي الموسم بعد *${fmtDurationAr(season.remainingMs)}*`,
      `🏮 نقاطك: *${progress.points}* · 🔥 سلسلة حضورك: *${progress.streak}* يوم`,
      { gap: true },
      `*${prefix}تسجيل_موسمي* — حضور يومي بنقاط`,
      `*${prefix}جواز_الموسم* — درجات ومكافآت مون`,
      `*${prefix}متصدري_الموسم* — ترتيب الأبطال`,
      `النقاط تأتي أيضاً من الألعاب والمهام والإهداء والمبارزات (بسقف يومي عادل).`,
    ],
  }));
};

handler.command = ["موسم", "تسجيل_موسمي", "جواز_الموسم", "متصدري_الموسم"];
handler.usage = ["موسم", "تسجيل_موسمي", "جواز_الموسم", "متصدري_الموسم"];
handler.category = "quests";
handler.desc = "الموسم الشهري: تسجيل حضور يومي، جواز درجات بمكافآت، ومتصدرو الموسم";

export default handler;
