/**
 * 🔱 MUSASHI BOT · modules/group/group_pulse.js
 * نبض المجموعة: .نبض_المجموعة — ذروة النشاط، نمو الأسبوع، أنشط الأعضاء.
 * يتغذى من خطّاف noteGroupPulse في معالج الرسائل (انظر INSTALL.md)؛
 * قبل تفعيل الخطّاف يعرض حالة فارغة صادقة بدل أرقام مختلقة.
 */
import { IDENTITY } from "../../core/theme.js";
import { getGroupPulse } from "../../lib/polish/groupPulse.js";
import { card, errorAr, fmtNum } from "../../lib/ui/index.js";

function hourLabel(hour) {
  if (hour === null || hour === undefined) return "غير معروف بعد";
  const suffix = hour < 12 ? "صباحاً" : "مساءً";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12} ${suffix} (بتوقيت عُمان)`;
}

const handler = async (m, { conn }) => {
  const isGroup = Boolean(m.isGroup || String(m.chat || "").endsWith("@g.us"));
  if (!isGroup) return m.reply(errorAr("group_only"));

  const pulse = getGroupPulse(m.chat);
  if (!pulse?.hasData) {
    return m.reply(card({
      title: "نبض المجموعة", icon: "📊", footer: IDENTITY.signature,
      lines: [
        "لم تُجمع بيانات نبض لهذه المجموعة بعد.",
        "يبدأ العدّ تلقائياً من أول رسالة بعد تفعيل الميزة، وتظهر هنا الذروة والنمو وأنشط الأعضاء.",
      ],
    }));
  }

  const growth = pulse.growthPct === null
    ? "لا أسبوع سابق للمقارنة بعد"
    : pulse.growthPct >= 0
      ? `📈 نمو +${pulse.growthPct}% عن الأسبوع السابق`
      : `📉 تراجع ${pulse.growthPct}% عن الأسبوع السابق`;

  const lines = [
    `💬 اليوم: *${fmtNum(pulse.today.messages)}* رسالة · *${fmtNum(pulse.today.commands)}* أمر`,
    `🗓️ آخر ٧ أيام: *${fmtNum(pulse.week.messages)}* رسالة في *${pulse.week.activeDays}* أيام نشطة`,
    `👥 أعضاء شاركوا هذا الأسبوع: *${pulse.week.uniqueMembers}*`,
    `🎬 وسائط هذا الأسبوع: *${fmtNum(pulse.week.media)}*`,
    `🕐 ساعة الذروة: *${hourLabel(pulse.peakHour)}*`,
    growth,
  ];
  if (pulse.topMembers.length) {
    lines.push({ gap: true }, "🏆 *أنشط الأعضاء:*",
      ...pulse.topMembers.map((t, i) => `*${i + 1}.* @${t.jid.split("@")[0]} — ${fmtNum(t.count)} رسالة`));
  }
  const text = card({ title: "نبض المجموعة", icon: "📊", lines, footer: IDENTITY.signature });
  return conn.sendMessage(m.chat, { text, mentions: pulse.topMembers.map((t) => t.jid) }, { quoted: m })
    .catch(() => m.reply(text));
};

handler.command = ["نبض_المجموعة"];
handler.usage = ["نبض_المجموعة"];
handler.category = "group";
handler.group = true;
handler.desc = "إحصائيات نبض المجموعة: ذروة النشاط، نمو الأسبوع، وأنشط الأعضاء";

export default handler;
