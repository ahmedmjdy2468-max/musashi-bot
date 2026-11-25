/**
 * 🔱 MUSASHI BOT · modules/admin/security_config.js
 * أوامر إدارة عقوبات الحماية وسجل الأحداث الأمنية لكل مجموعة.
 */
import { isInstanceOwner } from "../../core/config.js";
import { IDENTITY } from "../../core/theme.js";
import { getSecurityEvents } from "../../core/securityLog.js";
import {
  VIOLATION_TYPES,
  getViolationPunishment,
  setViolationPunishment,
} from "../../core/warningSystem.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";

const TYPE_ALIASES = Object.freeze({
  روابط: "antilink",
  الروابط: "antilink",
  سب: "antibad",
  السب: "antibad",
  شتائم: "antibad",
  الشتائم: "antibad",
  سبام: "antispam",
  تكرار: "antispam",
  التكرار: "antispam",
  الازعاج: "antispam",
  منشن: "antimention",
  المنشن: "antimention",
  تخريب: "antilong",
  التخريب: "antilong",
  طويل: "antilong",
  وسائط: "antimedia_spam",
  الوسائط: "antimedia_spam",
  ملصقات: "antimedia_spam",
  اقتحام: "antiraid",
  الاقتحام: "antiraid",
});

const MODE_ALIASES = Object.freeze({
  تحذير: "warn_only",
  تنبيه: "warn_only",
  كتم: "mute",
  طرد: "kick",
});

const MODE_LABELS = Object.freeze({
  warn_only: "⚠️ تحذير فقط",
  mute: "🔇 كتم تلقائي",
  kick: "🚫 طرد عند 3/3",
});

function formatDateAr(ts) {
  try {
    return new Date(ts).toLocaleString("ar-EG", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

const handler = async (m, { conn, bot, command, args = [] }) => {
  if (!m.isGroup) return m.reply("🛡️ هذا الأمر يعمل داخل المجموعات فقط.");
  if (bot?.isSubBot) return m.reply("⛔ تعديل سياسات الحماية متاح في النسخة الرئيسية فقط.");

  const isOwner = Boolean(m.isOwner || isInstanceOwner(m.sender, { bot, conn }));
  if (!m.isAdmin && !isOwner) {
    return m.reply("🛡️ هذا الأمر مخصص لمشرفي المجموعة أو المالك فقط.");
  }

  const cmd = normalizeArabic(command || "");

  if (cmd === normalizeArabic("سجل_الحماية")) {
    const events = getSecurityEvents({ chatId: m.chat, limit: 15 });
    if (!events.length) {
      return m.reply(`🛡️ *سجل الحماية للمجموعة*\n\n✅ لا توجد مخالفات أو أحداث أمنية مسجّلة حتى الآن.\n> *${IDENTITY.signature}*`);
    }
    const lines = events.map((e, i) => {
      const label = VIOLATION_TYPES[e.type] || e.type;
      const who = e.sender ? `@${String(e.sender).split("@")[0]}` : "عضو";
      return `${i + 1}. [${formatDateAr(e.at)}] ${who}\n   • ${label} (${e.reason || "مخالفة"}) → *${e.action}*`;
    });
    const mentions = [...new Set(events.map((e) => e.sender).filter(Boolean))];
    return conn.sendMessage(
      m.chat,
      {
        text: `🛡️ *سجل الأحداث الأمنية (آخر ${events.length})*\n\n${lines.join("\n")}\n\n> *${IDENTITY.signature}*`,
        mentions,
      },
      { quoted: m }
    );
  }

  // .عقوبة_الحماية [النوع] [تحذير|كتم|طرد]
  const rawType = normalizeArabic(args[0] || "");
  const rawMode = normalizeArabic(args[1] || "");

  if (!rawType || !rawMode) {
    const rows = Object.entries(VIOLATION_TYPES)
      .filter(([k]) => k !== "general")
      .map(([k, label]) => `┃ • *${label}*: ${MODE_LABELS[getViolationPunishment(m.chat, k)]}`);
    return m.reply([
      `╭─┈─┈─⟞ ⚙️ عقوبات الحماية الحالية ⟝─┈─┈─╮`,
      ...rows,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      ``,
      `📌 *لتغيير عقوبة نوع محدد عند بلوغ 3/3 تحذيرات:*`,
      `• *.عقوبة_الحماية روابط طرد*`,
      `• *.عقوبة_الحماية سبام كتم*`,
      `• *.عقوبة_الحماية منشن تحذير*`,
      `• الأنواع المتاحة: روابط · سب · سبام · منشن · تخريب · وسائط`,
      `• العقوبات المتاحة: تحذير · كتم · طرد`,
    ].join("\n"));
  }

  const violationType = TYPE_ALIASES[rawType] || (VIOLATION_TYPES[rawType] ? rawType : null);
  const mode = MODE_ALIASES[rawMode] || null;
  if (!violationType) {
    return m.reply("❌ نوع المخالفة غير معروف. المتاح: `روابط` · `سب` · `سبام` · `منشن` · `تخريب` · `وسائط`.");
  }
  if (!mode) {
    return m.reply("❌ نوع العقوبة غير معروف. المتاح: `تحذير` · `كتم` · `طرد`.");
  }

  const res = setViolationPunishment(m.chat, violationType, mode);
  if (!res.ok) return m.reply(`❌ ${res.error}`);
  return m.reply(
    `✅ تم ضبط عقوبة *${VIOLATION_TYPES[violationType]}* عند الوصول لحد التحذيرات إلى: *${MODE_LABELS[mode]}*.\n> *${IDENTITY.signature}*`
  );
};

handler.command = ["سجل_الحماية", "عقوبة_الحماية"];
handler.usage = ["سجل_الحماية", "عقوبة_الحماية <النوع> <تحذير|كتم|طرد>"];
handler.category = "admin";
handler.admin = true;
handler.desc = "عرض سجل الأحداث الأمنية وضبط عقوبة كل نوع مخالفة في المجموعة";

export default handler;
