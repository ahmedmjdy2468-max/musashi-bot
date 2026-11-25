/**
 * 🔱 MUSASHI BOT · modules/owner/owner_dashboard.js
 * لوحة إحصائيات المالك المتكاملة (12 مؤشراً مباشراً + بطاقة بصرية)
 * مخصصة للمالك فقط ولا تعرض أي أسرار أو ENV أو بيانات حساسة للمستخدمين.
 */
import { isInstanceOwner, isDeveloper } from "../../core/config.js";
import { IDENTITY } from "../../core/theme.js";
import { getAnalyticsSnapshot } from "../../core/analytics.js";
import { getSecuritySummary } from "../../core/securityLog.js";
import { renderStatsCard } from "../../core/design/cards.js";
import { PALETTE } from "../../core/design/palette.js";

function formatUptime(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const min = Math.floor((sec % 3600) / 60);
  return d > 0 ? `${d}ي ${h}س ${min}د` : `${h}س ${min}د`;
}

function maskGroupId(jid) {
  const raw = String(jid || "").split("@")[0];
  if (raw.length <= 6) return `مجموعة #${raw}`;
  return `مجموعة #${raw.slice(-6)}`;
}

function maskMemberId(jid) {
  const user = global.db?.users?.[jid];
  if (user?.name) return String(user.name).slice(0, 20);
  if (user?.samurai?.displayName) return String(user.samurai.displayName).slice(0, 20);
  const raw = String(jid || "").split("@")[0];
  return `عضو #${raw.slice(-4)}`;
}

export function buildOwnerDashboardData({ conn = null, bot = null } = {}) {
  const db = global.db || {};
  const groupsCount = Object.keys(db.groups || {}).length;
  const usersCount = Object.keys(db.users || {}).length;
  const clansCount = Object.keys(db.clans || {}).length;
  const snap = getAnalyticsSnapshot();
  const secSummary = getSecuritySummary();

  const mem = process.memoryUsage();
  const ramRssMB = Math.round(mem.rss / 1024 / 1024);
  const heapUsedMB = Math.round(mem.heapUsed / 1024 / 1024);
  const uptimeMs = global.musashiMetrics?.getUptime?.() ?? Math.round(process.uptime() * 1000);
  const runtimeErrors = Number(global.musashiMetrics?.getErrorCount?.() || 0);
  const totalErrors = Math.max(snap.totalErrors, runtimeErrors);
  const totalMessages = Math.max(snap.totalMessages, Number(global.musashiMetrics?.getMessageCount?.() || 0));

  const sockUser = conn?.user?.id || bot?.sock?.user?.id || null;
  const connectionStatus =
    global.musashiMetrics?.getConnectionState?.() ||
    (sockUser ? "🟢 متصل بواتساب" : "🟡 في وضع الاستعداد");

  return {
    groupsCount,
    usersCount,
    clansCount,
    totalMessages,
    totalErrors,
    totalViolations: Math.max(snap.totalViolations, secSummary.total),
    duplicatesDeleted: snap.duplicatesDeleted,
    topCommands: snap.topCommands,
    topGroups: snap.topGroups.map(([jid, count]) => [maskGroupId(jid), count]),
    topUsers: snap.topUsers.map(([jid, count]) => [maskMemberId(jid), count]),
    ramRssMB,
    heapUsedMB,
    uptimeText: formatUptime(uptimeMs),
    connectionStatus,
  };
}

const handler = async (m, { conn, bot }) => {
  const allowed = Boolean(
    m?.isOwner || isInstanceOwner(m?.sender, { bot, conn }) || isDeveloper(m?.sender)
  );
  if (!allowed) {
    return m.reply("👑 لوحة إحصائيات المالك متاحة لمالك النسخة فقط.");
  }
  if (bot?.isSubBot) {
    return m.reply("⛔ لوحة الإحصائيات الشاملة متاحة من النسخة الرئيسية فقط.");
  }

  const d = buildOwnerDashboardData({ conn, bot });

  const topCmdLines = d.topCommands.length
    ? d.topCommands.map(([c, n], i) => `┃  ${i + 1}. *.${c}* — ${n} مرة`).join("\n")
    : "┃  لا توجد بيانات كافية بعد";
  const topGrpLines = d.topGroups.length
    ? d.topGroups.map(([g, n], i) => `┃  ${i + 1}. ${g} — ${n} رسالة`).join("\n")
    : "┃  لا توجد بيانات كافية بعد";
  const topUsrLines = d.topUsers.length
    ? d.topUsers.map(([u, n], i) => `┃  ${i + 1}. ${u} — ${n} رسالة`).join("\n")
    : "┃  لا توجد بيانات كافية بعد";

  const report = [
    `╭─┈─┈─⟞ 👑 لوحة إحصائيات المالك ⟝─┈─┈─╮`,
    `┃ 📡 حالة اتصال واتساب: *${d.connectionStatus}*`,
    `┃ ⏱️ مدة التشغيل (Uptime): *${d.uptimeText}*`,
    `┃ 💾 استهلاك الذاكرة (RAM): *${d.ramRssMB} MB* (Heap: ${d.heapUsedMB} MB)`,
    `┃ 👥 عدد المجموعات: *${d.groupsCount}* · العشائر: *${d.clansCount}*`,
    `┃ 🪪 عدد المستخدمين المسجلين: *${d.usersCount}*`,
    `┃ 📨 الرسائل المعالجة: *${d.totalMessages}*`,
    `┃ 🛡️ المخالفات المرصودة: *${d.totalViolations}*`,
    `┃ 🧹 الرسائل المكررة المحذوفة: *${d.duplicatesDeleted}*`,
    `┃ ⚠️ الأخطاء المسجلة: *${d.totalErrors}*`,
    `╰─┈─┈─⟞ أكثر الأوامر استخداماً ⟝─┈─┈─╯`,
    topCmdLines,
    ``,
    `╭─┈─┈─⟞ 🔥 أكثر المجموعات تفاعلاً ⟝─┈─┈─╮`,
    topGrpLines,
    `╰─┈─┈─⟞ ⚡ أكثر الأعضاء تفاعلاً ⟝─┈─┈─╯`,
    topUsrLines,
    ``,
    `> *${IDENTITY.signature}*`,
  ].join("\n");

  const png = await renderStatsCard({
    title: "لوحة إحصائيات المالك — MUSASHI",
    subtitle: `${d.connectionStatus}  •  مدة التشغيل: ${d.uptimeText}`,
    metrics: [
      { label: "المجموعات", value: `${d.groupsCount}`, color: PALETTE.gold },
      { label: "المستخدمون", value: `${d.usersCount}`, color: PALETTE.purpleSoft },
      { label: "الرسائل المعالجة", value: `${d.totalMessages}`, color: PALETTE.cyan },
      { label: "المخالفات / التكرار", value: `${d.totalViolations} / ${d.duplicatesDeleted}`, color: PALETTE.amber },
      { label: "استهلاك الرام", value: `${d.ramRssMB} MB`, color: PALETTE.emerald },
      { label: "الأخطاء المسجلة", value: `${d.totalErrors}`, color: d.totalErrors > 0 ? PALETTE.crimson : PALETTE.emerald },
    ],
  }).catch(() => null);

  if (png && typeof conn?.sendMessage === "function") {
    return conn.sendMessage(m.chat, { image: png, caption: report }, { quoted: m });
  }
  return m.reply(report);
};

handler.command = ["لوحة_المالك", "احصائيات_المالك"];
handler.usage = ["لوحة_المالك", "احصائيات_المالك"];
handler.category = "owner";
handler.owner = true;
handler.desc = "عرض لوحة إحصائيات المالك الشاملة (المجموعات، المستخدمون، الأوامر، الحماية، الرام، وحالة الاتصال)";

export default handler;
