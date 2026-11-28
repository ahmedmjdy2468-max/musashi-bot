/**
 * 🔱 MUSASHI BOT · modules/admin/antibot.js
 * أوامر إدارة ومراجعة نظام مضاد البوتات (Anti-Bot):
 * - .حالة مضاد البوتات (حالة_مضاد_البوتات)
 * - .مراجعة البوتات (مراجعة_البوتات) — عرض الحالات المشتبه بها قبل أي طرد
 * - .اعتماد طرد بوت @عضو (اعتماد_طرد_بوت) — طرد بعد مراجعة المشرف مع استثناء البوت والإدارة والمستثنيين
 * - .تجاهل مراجعة @عضو (تجاهل_مراجعة) — إزالة اشتباه عضو حقيقي
 * - .سجل مضاد البوتات (سجل_مضاد_البوتات) — سجل محاولات الانضمام والنشاط المشبوهة
 * - .قائمة استثناء البوتات (قائمة_استثناء_البوتات) — عرض الحسابات والبوتات المصرح بها
 */
import { isInstanceOwner, isDeveloper } from "../../core/config.js";
import { normalizeCommandKey } from "../../core/normalizeArabic.js";
import { isUnscopedSubBot, resolveBotScope } from "../../core/botScope.js";
import { IDENTITY } from "../../core/theme.js";
import {
  getAntiBotStatus,
  isAntiBotExempt,
  listAntiBotWhitelist,
  listAntiBotKickLog,
  undoAntiBotKick,
  dismissPendingBotReview,
} from "../../core/antiBot.js";
import { canonicalJid, jidDigits, isAdminParticipant, isBotSelfParticipant } from "../../core/botDiscovery.js";
import { formatArabicDateTime } from "../../core/trustedAdmins.js";
import { recordSecurityEvent } from "../../core/securityLog.js";

function targetFromMsg(m, args = []) {
  const raw = m.mentionedJid?.[0] || m.quoted?.sender || args?.[0];
  if (!raw) return null;
  if (String(raw).includes("@")) return canonicalJid(raw);
  const digits = String(raw).replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 ? `${digits}@s.whatsapp.net` : null;
}

const handler = async (m, { conn, bot, command, args = [] }) => {
  if (!m.isGroup) return m.reply("🤖 أوامر مضاد البوتات تعمل داخل المجموعات فقط.");
  if (isUnscopedSubBot(bot)) return m.reply("⛔ تعذّر تحديد هوية البوت الفرعي المعزول لإدارة مضاد البوتات.");

  const cmd = normalizeCommandKey(command || "");
  const isOwner = resolveBotScope(bot).isSubBot
    ? Boolean(m.isOwner || isInstanceOwner(m.sender, { bot, conn }))
    : Boolean(m.isOwner || isInstanceOwner(m.sender, { bot, conn }) || isDeveloper(m.sender));
  const isAdmin = Boolean(m.isAdmin || isOwner);

  // 1) .حالة مضاد البوتات
  if (["حاله_مضاد_البوتات", "مضاد_البوتات"].includes(cmd)) {
    const st = getAntiBotStatus(m.chat, bot);
    return m.reply([
      `╭─━─┈─┈─⟞ 🤖 حالة مضاد البوتات ⟝─┈─┈─━─╮`,
      `┃ 🔱 ${IDENTITY.botName}`,
      `╰─━─┈─┈─⟞ 🟣 ⟝─┈─┈─━─╯`,
      `┃ 📌 الحالة: ${st.enabled ? "🟢 مفعّل" : "🔴 متوقف"}`,
      `┃ 🧮 التحقق البشري عند الانضمام: ${st.verifyEnabled ? "🟢 مفعّل" : "🔴 متوقف"} (بانتظار التحقق: *${st.pendingVerificationsCount}*)`,
      `┃ 🛡️ وضع الحماية: *وضع المراجعة قبل الطرد* (لا يطرد الأعضاء الحقيقيين تلقائياً لمجرد الاشتباه)`,
      `┃ ✅ الحسابات المستثناة: *${st.whitelistCount}*`,
      `┃ 🚫 الحسابات الآلية المحظورة المؤكدة: *${st.blockedCount}*`,
      `┃ ⏳ حالات بانتظار المراجعة: *${st.pendingReviewsCount}*`,
      `┃ 📜 سجل الطرد التلقائي: *${st.kickLogCount}*`,
      `┃ 📜 محاولات مشبوهة مسجّلة: *${st.suspiciousEventsCount}*`,
      `┃`,
      `┃ ⚙️ أوامر التحكم:`,
      `┃ • *.تفعيل مضاد البوتات* · *.إيقاف مضاد البوتات*`,
      `┃ • *.مراجعة البوتات* · *.سجل مضاد البوتات*`,
      `┃ • *.سجل_الطرد* · *.تراجع_طرد @عضو*`,
      `┃ • *.استثناء @عضو* · *.قائمة استثناء البوتات* · *.كشف_البوتات*`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n"));
  }

  if (!isAdmin) return m.reply("🛡️ إدارة ومراجعة مضاد البوتات متاحة لمشرفي المجموعة أو المالك فقط.");

  // 2) .مراجعة البوتات
  if (cmd === "مراجعه_البوتات") {
    const st = getAntiBotStatus(m.chat, bot);
    if (!st.pendingReviews.length) {
      return m.reply("✅ لا توجد حالياً حالات مشبوهة بانتظار المراجعة في هذه المجموعة.");
    }
    const mentions = [];
    const lines = st.pendingReviews.slice(0, 15).map((r, i) => {
      mentions.push(r.jid);
      return [
        `┃ *${i + 1}.* @${r.phone}`,
        `┃    🔎 المؤشرات: ${r.indicators.join(" • ")}`,
        `┃    🕒 آخر رصد: ${formatArabicDateTime(r.lastDetectedAt)}`,
      ].join("\n");
    });
    return conn.sendMessage(
      m.chat,
      {
        text: [
          `╭─━─┈─┈─⟞ 🔍 قائمة مراجعة مضاد البوتات (${st.pendingReviews.length}) ⟝─┈─┈─━─╮`,
          ...lines,
          `┃`,
          `┃ ⚠️ المؤشرات تقريبية وليست إثباتاً قطعياً — راجع قبل اتخاذ القرار:`,
          `┃ • للاستثناء (عضو حقيقي أو بوت مصرح): *.استثناء @عضو*`,
          `┃ • لتجاهل الاشتباه: *.تجاهل مراجعة @عضو*`,
          `┃ • للطرد بعد التأكد: *.اعتماد طرد بوت @عضو*`,
          `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
        ].join("\n"),
        mentions,
      },
      { quoted: m }
    );
  }

  // 3) .سجل مضاد البوتات
  if (cmd === "سجل_مضاد_البوتات") {
    const st = getAntiBotStatus(m.chat, bot);
    if (!st.recentEvents.length) {
      return m.reply("📭 لا توجد محاولات انضمام أو نشاطات مشبوهة مسجّلة حتى الآن.");
    }
    const mentions = [];
    const lines = st.recentEvents.map((e, i) => {
      mentions.push(e.jid);
      return `┃ *${i + 1}.* [${formatArabicDateTime(e.at)}] @${e.phone}\n┃    • ${e.indicators.join(" • ")} → *${e.action}*`;
    });
    return conn.sendMessage(
      m.chat,
      {
        text: [
          `╭─━─┈─┈─⟞ 📜 سجل مضاد البوتات (آخر ${st.recentEvents.length}) ⟝─┈─┈─━─╮`,
          ...lines,
          `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
        ].join("\n"),
        mentions: [...new Set(mentions)],
      },
      { quoted: m }
    );
  }

  // 4) .قائمة استثناء البوتات
  if (cmd === "قائمه_استثناء_البوتات") {
    const wl = listAntiBotWhitelist(m.chat, bot);
    if (!wl.length) {
      return m.reply("📋 قائمة استثناءات مضاد البوتات فارغة.\nلإضافة حساب أو بوت مصرح به: *.استثناء @عضو*");
    }
    const lines = wl.map((jid, i) => `┃ *${i + 1}.* @${jidDigits(jid) || jid.split("@")[0]}`);
    return conn.sendMessage(
      m.chat,
      {
        text: [
          `╭─━─┈─┈─⟞ ✅ قائمة استثناءات مضاد البوتات (${wl.length}) ⟝─┈─┈─━─╮`,
          ...lines,
          `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
          `> لإضافة حساب: *.استثناء @عضو* · للإزالة: *.إلغاء_الاستثناء @عضو*`,
        ].join("\n"),
        mentions: wl,
      },
      { quoted: m }
    );
  }

  // 5) .تجاهل مراجعة @عضو
  if (cmd === "تجاهل_مراجعه") {
    const target = targetFromMsg(m, args);
    if (!target) return m.reply("📌 منشن العضو أو ردّ على رسالته: *.تجاهل مراجعة @عضو*");
    const removed = dismissPendingBotReview(m.chat, target, bot);
    return conn.sendMessage(
      m.chat,
      {
        text: removed
          ? `✅ تم إغلاق حالة المراجعة لـ @${jidDigits(target) || target.split("@")[0]} دون أي إجراء ضده.`
          : "ℹ️ لا توجد حالة مراجعة معلّقة لهذا الحساب.",
        mentions: [target],
      },
      { quoted: m }
    );
  }

  // 6) .اعتماد طرد بوت @عضو (طرد مؤكد بعد المراجعة اليدوية)
  if (cmd === "اعتماد_طرد_بوت") {
    if (isUnscopedSubBot(bot)) return m.reply("⛔ تعذّر تحديد هوية البوت الفرعي المعزول.");
    const target = targetFromMsg(m, args);
    if (!target) return m.reply("📌 منشن الحساب المراد طرده بعد المراجعة: *.اعتماد طرد بوت @عضو*");

    if (isAntiBotExempt(m.chat, target, { bot, conn })) {
      return m.reply("⛔ لا يمكن استهداف حساب البوت أو المالك أو المطور أو المشرفين المعتمدين أو الحسابات المستثناة.");
    }

    if (typeof conn?.groupMetadata === "function") {
      try {
        const meta = await conn.groupMetadata(m.chat);
        const parts = Array.isArray(meta?.participants) ? meta.participants : [];
        const self = parts.find((p) => isBotSelfParticipant(p, conn));
        if (!self || !isAdminParticipant(self)) {
          return m.reply("⚠️ يجب أن يكون البوت مشرفاً في المجموعة لتنفيذ الطرد.");
        }
        const liveTarget = parts.find((p) => jidDigits(p?.id || p?.phoneNumber) === jidDigits(target));
        if (liveTarget && isAdminParticipant(liveTarget)) {
          return m.reply("⛔ لا يمكن طرد مشرف في المجموعة.");
        }
      } catch {}
    }

    try {
      await conn.groupParticipantsUpdate(m.chat, [target], "remove");
      dismissPendingBotReview(m.chat, target, bot);
      recordSecurityEvent({
        chatId: m.chat,
        sender: m.sender,
        type: "antibot_reviewed_kick",
        reason: `طرد مؤكد بعد المراجعة لـ @${jidDigits(target) || target.split("@")[0]}`,
        action: "kick",
      });
      return conn.sendMessage(
        m.chat,
        { text: `✅ تم تنفيذ الطرد المؤكد بعد المراجعة للحساب @${jidDigits(target) || target.split("@")[0]}.`, mentions: [target] },
        { quoted: m }
      );
    } catch (err) {
      return m.reply(`❌ تعذّر تنفيذ الطرد من واتساب (${err?.message || "تحقق من صلاحيات البوت"}).`);
    }
  }

  // 7) .سجل_الطرد — عرض سجل الطرد التلقائي لمكافح البوتات
  if (["سجل_الطرد", "طرد_السجل"].includes(cmd)) {
    const log = listAntiBotKickLog(m.chat, bot);
    if (!log.length) {
      return m.reply("📜 لا يوجد سجل طرد لمكافح البوتات في هذه المجموعة.");
    }
    const mentions = [];
    const lines = log.slice(0, 15).map((e, i) => {
      mentions.push(e.jid);
      return `┃ *${i + 1}.* [${formatArabicDateTime(e.at)}] @${e.phone}\n┃    • ${e.action}${e.undone ? " ↩️ تم التراجع" : ""}`;
    });
    return conn.sendMessage(
      m.chat,
      {
        text: [
          `╭─━─┈─┈─⟞ 📜 سجل طرد مكافح البوتات (${log.length}) ⟝─┈─┈─━─╮`,
          ...lines,
          `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
          `> للتراجع عن طرد خطأ: *.تراجع_طرد @عضو*`,
        ].join("\n"),
        mentions: [...new Set(mentions)],
      },
      { quoted: m }
    );
  }

  // 8) .تراجع_طرد @عضو — التراجع عن طرد تلقائي وإعادة العضو واستثنائه
  if (["تراجع_طرد", "تراجع_الطرد"].includes(cmd)) {
    const target = targetFromMsg(m, args);
    if (!target) return m.reply("📌 منشن العضو أو ردّ على رسالته: *.تراجع_طرد @عضو*");
    const result = await undoAntiBotKick(m.chat, target, { bot, conn, undoneBy: m.sender });
    if (!result.ok) return m.reply(`ℹ️ ${result.error || "تعذّر التراجع عن الطرد."}`);
    const mention = `@${jidDigits(result.jid) || result.jid.split("@")[0]}`;
    const lines = [
      `╭─━─┈─┈─⟞ 🔄 تراجع عن طرد مكافح البوتات ⟝─┈─┈─━─╮`,
      `┃ ✅ أُزيل ${mention} من قائمة الحظر الآلي للمجموعة.`,
      `┃ ✅ أُضيف إلى قائمة استثناءات مضاد البوتات.`,
      result.readded
        ? `┃ ✅ أُعيدت إضافته إلى المجموعة.`
        : `┃ ⚠️ تعذّرت إضافته تلقائياً${result.readdError ? ` (${result.readdError})` : ""} — أضفه يدوياً؛ الاستثناء مفعّل وسيحترم فور رجوعه.`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n");
    return conn.sendMessage(m.chat, { text: lines, mentions: [result.jid] }, { quoted: m });
  }
};

handler.command = [
  "حالة_مضاد_البوتات",
  "مضاد_البوتات",
  "مراجعة_البوتات",
  "سجل_مضاد_البوتات",
  "قائمة_استثناء_البوتات",
  "تجاهل_مراجعة",
  "اعتماد_طرد_بوت",
  "سجل_الطرد",
  "طرد_السجل",
  "تراجع_طرد",
  "تراجع_الطرد",
];
handler.usage = [
  "حالة_مضاد_البوتات",
  "مراجعة_البوتات",
  "سجل_مضاد_البوتات",
  "قائمة_استثناء_البوتات",
  "تجاهل_مراجعة @عضو",
  "اعتماد_طرد_بوت @عضو",
  "سجل_الطرد",
  "تراجع_طرد @عضو",
];
handler.group = true;
handler.category = "admin";
handler.menuRole = "admin";
handler.desc = "عرض حالة مضاد البوتات وقائمة المراجعة وسجل المحاولات المشبوهة وقائمة الاستثناءات";

export default handler;
