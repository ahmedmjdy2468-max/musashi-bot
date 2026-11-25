/**
 * 🔱 MUSASHI BOT · modules/duels/boss_raid.js
 * أوامر غارة الزعيم الجماعية (تعاون أعضاء المجموعة لإسقاط زعيم ضخم وتقاسم الجوائز).
 */
import { IDENTITY } from "../../core/theme.js";
import { assertFeatureOrReply } from "../../core/features.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import {
  spawnBossRaid,
  strikeBoss,
  getRaidLeaderboard,
} from "../../core/bossRaid.js";
import { recordQuestProgress } from "../../core/quests.js";

function bossHpBar(hp, maxHp) {
  const ratio = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0;
  const filled = Math.round(ratio * 10);
  return `${"🟥".repeat(filled)}${"⬛".repeat(10 - filled)} ${hp} / ${maxHp}`;
}

const handler = async (m, { conn, command }) => {
  if (!m.isGroup) return m.reply("🐉 غارة الزعيم الجماعية تعمل داخل المجموعات فقط!");
  const gate = assertFeatureOrReply("duels", m);
  if (gate !== true) return m.reply(gate);

  const cmd = normalizeArabic(command || "");
  const pushName = m.pushName || m.sender.split("@")[0];

  // 1) .غارة — استدعاء زعيم أو عرض حالة الغارة
  if (cmd === normalizeArabic("غارة")) {
    const res = await spawnBossRaid(m.chat);
    if (!res.ok) return m.reply(res.error);
    const r = res.raid;
    const minsLeft = Math.max(1, Math.ceil((r.expiresAt - Date.now()) / 60000));
    const fighters = Object.keys(r.damageByPlayer).length;

    return m.reply([
      res.alreadyActive ? `🐉 *غارة الزعيم لا تزال مشتعلة!*` : `🚨 *ظهر زعيم أسطوري يهدد المجموعة!*`,
      `╭─┈─┈─⟞ ${r.boss.name} ⟝─┈─┈─╮`,
      `┃ 🏷️ التصنيف: *${r.boss.tier}*`,
      `┃ ❤️ الصحة: ${bossHpBar(r.hp, r.maxHp)}`,
      `┃ 🎁 حوض الجوائز: *${r.boss.rewardCookies} كوكيز* + *${r.boss.rewardXp} XP*`,
      `┃ 👥 المحاربون المشاركون: *${fighters}* · ⏳ متبقي: ${minsLeft} دقيقة`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      `🔥 تعاونوا واهجموا جميعاً بالأمر: *.ضرب_الزعيم*`,
      `📊 لمتابعة أعلى ضرر: *.متصدري_الغارة*`,
      `> *${IDENTITY.signature}*`,
    ].join("\n"));
  }

  // 2) .ضرب_الزعيم
  if (cmd === normalizeArabic("ضرب_الزعيم")) {
    const res = await strikeBoss(m.chat, m.sender, pushName);
    if (!res.ok) return m.reply(res.error);

    if (res.defeated) {
      for (const p of res.payouts) {
        recordQuestProgress(p.jid, "game", 1);
      }
      const lines = res.payouts
        .slice(0, 8)
        .map(
          (p) =>
            `${p.rank}. ${p.isMvp ? "👑 MVP " : ""}@${p.jid.split("@")[0]} — 💥 ${p.totalDamage} ضرر | 🎁 +${p.cookiesAdded} كوكيز · +${p.xpAdded} XP`
        );
      return conn.sendMessage(
        m.chat,
        {
          text: [
            `💥 *الضربة القاضية!* @${m.sender.split("@")[0]} أسقط *${res.raid.boss.name}* بـ *${res.damage}* ضرر${res.isCrit ? " (ضربة حرجة! ⚡)" : ""}!`,
            ``,
            `╭─┈─┈─⟞ 🏆 انتصار المجموعة! ⟝─┈─┈─╮`,
            ...lines.map((l) => `┃ ${l}`),
            `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
            `🏅 تم فتح إنجاز *قاتل الزعماء 🐉* لجميع المشاركين!`,
            `> *${IDENTITY.signature}*`,
          ].join("\n"),
          mentions: Array.from(new Set([m.sender, ...res.payouts.slice(0, 8).map((p) => p.jid)])),
        },
        { quoted: m }
      );
    }

    return conn.sendMessage(
      m.chat,
      {
        text: [
          `⚔️ @${m.sender.split("@")[0]} هاجم بـ *${res.charName}* و ${res.weaponName}!`,
          `💥 الضرر: *-${res.damage} HP*${res.isCrit ? " ⚡ *(ضربة حرجة!)*" : ""} (إجمالي ضررك: ${res.playerTotalDamage})`,
          `❤️ صحة ${res.raid.boss.name}: ${bossHpBar(res.raid.hp, res.raid.maxHp)}`,
        ].join("\n"),
        mentions: [m.sender],
      },
      { quoted: m }
    );
  }

  // 3) .متصدري_الغارة
  if (cmd === normalizeArabic("متصدري_الغارة")) {
    const board = getRaidLeaderboard(m.chat);
    if (!board) return m.reply("📭 لا توجد غارة نشطة حالياً في المجموعة. ابدأ واحدة عبر *.غارة*.");
    if (!board.ranking.length) return m.reply(`🐉 *${board.raid.boss.name}* بانتظار أول هجمة! اكتب *.ضرب_الزعيم*.`);
    const lines = board.ranking
      .slice(0, 10)
      .map((r, i) => `${i + 1}. @${r.jid.split("@")[0]} — 💥 *${r.totalDamage}* ضرر (${r.hits} ضربة)`);
    return conn.sendMessage(
      m.chat,
      {
        text: [
          `📊 *متصدرو الضرر ضد ${board.raid.boss.name}*`,
          `❤️ الصحة المتبقية: ${bossHpBar(board.raid.hp, board.raid.maxHp)}`,
          ``,
          ...lines,
        ].join("\n"),
        mentions: board.ranking.slice(0, 10).map((r) => r.jid),
      },
      { quoted: m }
    );
  }
};

handler.command = ["غارة", "ضرب_الزعيم", "متصدري_الغارة"];
handler.usage = ["غارة", "ضرب_الزعيم", "متصدري_الغارة"];
handler.category = "duels";
handler.desc = "نظام غارة الزعيم الجماعية داخل المجموعة لتعاون الأعضاء وهزيمة زعماء أسطوريين";

export default handler;
