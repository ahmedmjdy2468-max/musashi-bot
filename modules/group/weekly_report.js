/**
 * 📊 MUSASHI BOT · modules/group/weekly_report.js
 * V6.8 — تقرير النشاط الأسبوعي للمجموعة:
 *   .تقرير_اسبوعي — رسائل هذا الأسبوع، الأوامر، أكثر 5 أعضاء تفاعلاً، ومقارنة بالأسبوع الماضي.
 * يعتمد على core/groupWeeklyStats.js — إضافي بالكامل بلا تعديل أي أمر قديم.
 */
import { getGroupWeeklyReport } from "../../core/groupWeeklyStats.js";
import { formatBox } from "../../core/theme.js";

const handler = async (m, { conn }) => {
  if (!m.isGroup) {
    return m.reply("⚠️ هذا الأمر للمجموعات فقط — اكتبه داخل مجموعة.");
  }
  const report = getGroupWeeklyReport(m.chat);
  if (!report) return m.reply("❌ تعذّر توليد التقرير حالياً.");

  const top = report.topUsers.length
    ? report.topUsers.map(
        (u, i) => `*${i + 1}.* @${u.jid.split("@")[0]} — *${u.count}* رسالة`
      )
    : ["لا يوجد نشاط مسجّل هذا الأسبوع بعد."];

  const prev = report.previous;
  const compare = prev
    ? `📅 الأسبوع الماضي: *${prev.messages}* رسالة · *${prev.commands}* أمراً`
    : "📅 الأسبوع الماضي: لا توجد بيانات مؤرشفة.";

  const delta =
    prev && prev.messages > 0
      ? Math.round(((report.messages - prev.messages) / prev.messages) * 100)
      : null;
  const trend = delta === null ? "" : delta >= 0 ? `📈 النشاط: *+${delta}%* مقارنة بالأسبوع الماضي` : `📉 النشاط: *${delta}%* مقارنة بالأسبوع الماضي`;

  const card = formatBox(
    "📊 تقرير النشاط الأسبوعي",
    [
      `💬 الرسائل: *${report.messages}*`,
      `⌨️ الأوامر: *${report.commands}*`,
      "",
      `🏆 أكثر الأعضاء تفاعلاً:`,
      ...top,
      "",
      compare,
      trend,
      "",
      "♻️ يتجدد التقرير تلقائياً كل إثنين — ويُحفظ أرشيف آخر 4 أسابيع.",
    ].filter(Boolean),
    "📊"
  );

  const mentions = report.topUsers.map((u) => u.jid);
  await conn
    .sendMessage(m.chat, { text: card, mentions }, { quoted: m })
    .catch(() => m.reply(card));
};

handler.usage = ["تقرير_اسبوعي"];
handler.category = "group";
handler.command = ["تقرير_اسبوعي", "التقرير_الاسبوعي"];
handler.desc = "تقرير النشاط الأسبوعي للمجموعة — رسائل وأوامر وأكثر الأعضاء تفاعلاً مع مقارنة الأسبوع الماضي (V6.8)";
export default handler;
