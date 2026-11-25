/**
 * 🔱 MUSASHI BOT · modules/admin/trusted_admins.js
 * قسم «إدارة المشرفين المعتمدين»:
 * - تسجيل مشرف جديد (مع منع التكرار وتسجيل المضيف والتاريخ والوقت)
 * - حذف مشرف من القائمة
 * - عرض قائمة المشرفين المسجلين
 * - التحقق من حالة تسجيل مشرف
 * - فحص وتدقيق مشرفي المجموعة لاكتشاف غير المسجلين وسحب إشرافهم تلقائياً ضمن صلاحيات واتساب
 */
import { isInstanceOwner, isDeveloper } from "../../core/config.js";
import { normalizeCommandKey } from "../../core/normalizeArabic.js";
import { IDENTITY } from "../../core/theme.js";
import { isFeatureEnabled } from "../../core/features.js";
import { isUnscopedSubBot, resolveBotScope } from "../../core/botScope.js";
import {
  cleanUserJid,
  registerTrustedAdmin,
  removeTrustedAdmin,
  listTrustedAdmins,
  getTrustedAdminStatus,
  getTrustedAdminLogs,
  scanAndEnforceUnregisteredAdmins,
  formatArabicDateTime,
} from "../../core/trustedAdmins.js";

function resolveTarget(m, args = []) {
  const fromMention = m.mentionedJid?.[0];
  if (fromMention) return cleanUserJid(fromMention);
  const fromQuote = m.quoted?.sender || m.quoted?.key?.participant || m.quoted?.key?.participantAlt;
  if (fromQuote) return cleanUserJid(fromQuote);
  const rawArg = String(args?.[0] || "").trim();
  if (rawArg) {
    const digits = rawArg.replace(/\D/g, "");
    if (digits.length >= 7 && digits.length <= 15) return `${digits}@s.whatsapp.net`;
  }
  return null;
}

function canManageTrustedList(m, { bot, conn }) {
  if (resolveBotScope(bot).isSubBot) {
    return Boolean(m?.isOwner || isInstanceOwner(m?.sender, { bot, conn }));
  }
  return Boolean(m?.isOwner || isInstanceOwner(m?.sender, { bot, conn }) || isDeveloper(m?.sender));
}

const handler = async (m, { conn, bot, command, args = [] }) => {
  if (!m.isGroup) return m.reply("🛡️ أوامر إدارة المشرفين المعتمدين تعمل داخل المجموعات فقط.");
  if (isUnscopedSubBot(bot)) return m.reply("⛔ تعذّر تحديد هوية البوت الفرعي المعزول لإدارة المشرفين المعتمدين.");

  const cmd = normalizeCommandKey(command || "");
  const isOwnerUser = canManageTrustedList(m, { bot, conn });

  // 1) تسجيل مشرف جديد
  if (["تسجيل_مشرف", "اضافه_مشرف", "اعتماد_مشرف"].includes(cmd)) {
    if (!isOwnerUser) {
      return m.reply("👑 تسجيل المشرفين المعتمدين متاح لمالك البوت أو المطور فقط لمنع التحايل.");
    }
    const target = resolveTarget(m, args);
    if (!target) {
      return m.reply("📌 منشن الشخص أو ردّ على رسالته أو اكتب رقمه:\n*.تسجيل مشرف @عضو*");
    }

    const res = registerTrustedAdmin(m.chat, {
      targetJid: target,
      targetName: m.quoted?.pushName || target.split("@")[0],
      addedBy: m.sender,
      addedByName: m.pushName || m.sender.split("@")[0],
      scope: bot,
    });
    if (!res.ok) {
      return conn.sendMessage(m.chat, { text: res.error, mentions: [target] }, { quoted: m });
    }

    const e = res.entry;
    return conn.sendMessage(
      m.chat,
      {
        text: [
          `╭─━─┈─┈─⟞ 🛡️ مشرف معتمد ⟝─┈─┈─━─╮`,
          `┃ ✅ تم تسجيل المشرف في القائمة المعتمدة.`,
          `┃ 👤 المشرف: @${e.phone}`,
          `┃ 👑 بواسطة: @${e.addedBy.split("@")[0]}`,
          `┃ 🕒 التاريخ: ${formatArabicDateTime(e.addedAt)}`,
          `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
        ].join("\n"),
        mentions: [e.jid, e.addedBy].filter(Boolean),
      },
      { quoted: m }
    );
  }

  // 2) حذف مشرف من القائمة
  if (["حذف_مشرف", "ازاله_مشرف", "الغاء_اعتماد_مشرف"].includes(cmd)) {
    if (!isOwnerUser) {
      return m.reply("👑 حذف المشرفين المعتمدين متاح لمالك البوت أو المطور فقط.");
    }
    const target = resolveTarget(m, args);
    if (!target) {
      return m.reply("📌 منشن المشرف أو ردّ على رسالته أو اكتب رقمه:\n*.حذف مشرف @عضو*");
    }

    const res = removeTrustedAdmin(m.chat, target, { actorJid: m.sender, bot, conn });
    if (!res.ok) {
      return conn.sendMessage(m.chat, { text: res.error, mentions: [target] }, { quoted: m });
    }

    return conn.sendMessage(
      m.chat,
      {
        text: [
          `╭─━─┈─┈─⟞ 🛡️ تحديث القائمة ⟝─┈─┈─━─╮`,
          `┃ 🗑️ تم حذف @${res.removed.phone} من قائمة المشرفين المعتمدين.`,
          `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
        ].join("\n"),
        mentions: [res.removed.jid],
      },
      { quoted: m }
    );
  }

  // 3) عرض قائمة المشرفين المسجلين
  if (["قائمه_المشرفين", "المشرفين_المعتمدين", "مشرفين_معتمدين"].includes(cmd)) {
    const list = listTrustedAdmins(m.chat, bot);
    const guardState = isFeatureEnabled("admin_guard", { chatId: m.chat, isGroup: true, bot }) ? "🟢 مفعّلة" : "🔴 متوقفة";
    const strictState = isFeatureEnabled("strict_trusted_admins", { chatId: m.chat, isGroup: true, bot }) ? "🟢 مفعّل" : "🔴 متوقف";

    if (!list.length) {
      return m.reply([
        `╭─━─┈─┈─⟞ 🛡️ إدارة المشرفين المعتمدين ⟝─┈─┈─━─╮`,
        `┃ 📭 لا يوجد مشرفون مسجلون في هذه المجموعة بعد.`,
        `┃`,
        `┃ 🔒 حماية المشرفين: ${guardState}`,
        `┃ ⚖️ تقييد أوامر الإدارة: ${strictState}`,
        `┃`,
        `┃ لتسجيل مشرف جديد: *.تسجيل مشرف @عضو*`,
        `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
      ].join("\n"));
    }

    const mentions = [];
    const lines = list.map((item, idx) => {
      mentions.push(item.jid);
      const addedByTag = item.addedBy && item.addedBy.includes("@")
        ? (mentions.push(item.addedBy), `@${item.addedBy.split("@")[0]}`)
        : item.addedByName || "المالك";
      return [
        `┃ *${idx + 1}.* @${item.phone}`,
        `┃    👑 أُضيف بواسطة: ${addedByTag}`,
        `┃    🕒 التاريخ: ${formatArabicDateTime(item.addedAt)}`,
      ].join("\n");
    });

    return conn.sendMessage(
      m.chat,
      {
        text: [
          `╭─━─┈─┈─⟞ 🛡️ المشرفون المعتمدون (${list.length}) ⟝─┈─┈─━─╮`,
          `┃ 🔒 حماية الإشراف: ${guardState} · تقييد الإدارة: ${strictState}`,
          `┃`,
          ...lines,
          `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
          `> • تسجيل: *.تسجيل مشرف @عضو* · حذف: *.حذف مشرف @عضو* · تدقيق: *.فحص المشرفين*`,
          `> *${IDENTITY.signature}*`,
        ].join("\n"),
        mentions: [...new Set(mentions)],
      },
      { quoted: m }
    );
  }

  // 4) التحقق من حالة تسجيل مشرف
  if (["حاله_مشرف", "فحص_مشرف", "تحقق_مشرف"].includes(cmd)) {
    const target = resolveTarget(m, args) || cleanUserJid(m.sender);
    const info = getTrustedAdminStatus(m.chat, target, { bot, conn });
    const tag = `@${target.split("@")[0]}`;

    if (info.status === "protected") {
      return conn.sendMessage(
        m.chat,
        {
          text: `👑 ${tag} حساب *محمي* (مالك/مطور/بوت) وله كامل الصلاحية ولا يمكن سحب إشرافه.`,
          mentions: [target],
        },
        { quoted: m }
      );
    }
    if (info.status === "registered") {
      const e = info.entry;
      const addedByTag = e.addedBy?.includes("@") ? `@${e.addedBy.split("@")[0]}` : e.addedByName;
      return conn.sendMessage(
        m.chat,
        {
          text: [
            `╭─━─┈─┈─⟞ ✅ مشرف معتمد ⟝─┈─┈─━─╮`,
            `┃ 👤 العضو: ${tag}`,
            `┃ 🟢 الحالة: *مسجّل ومعتمد*`,
            `┃ 👑 أُضيف بواسطة: ${addedByTag}`,
            `┃ 🕒 وقت الإضافة: ${formatArabicDateTime(e.addedAt)}`,
            `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
          ].join("\n"),
          mentions: [target, e.addedBy].filter((x) => x && x.includes("@")),
        },
        { quoted: m }
      );
    }

    return conn.sendMessage(
      m.chat,
      {
        text: [
          `╭─━─┈─┈─⟞ ⚠️ غير مسجّل ⟝─┈─┈─━─╮`,
          `┃ 👤 العضو: ${tag}`,
          `┃ 🔴 الحالة: *غير مسجّل في قائمة المشرفين المعتمدين*`,
          `┃ لتسجيله (للمالك): *.تسجيل مشرف ${tag}*`,
          `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
        ].join("\n"),
        mentions: [target],
      },
      { quoted: m }
    );
  }

  // 5) فحص وتدقيق جميع مشرفي المجموعة الفعليين
  if (["فحص_المشرفين", "تدقيق_المشرفين"].includes(cmd)) {
    if (!isOwnerUser && !m.isAdmin) {
      return m.reply("🛡️ هذا الأمر متاح لمالك البوت أو المشرفين فقط.");
    }
    const autoDemote = isFeatureEnabled("admin_guard", { chatId: m.chat, isGroup: true, bot });
    const scan = await scanAndEnforceUnregisteredAdmins({ sock: conn, bot }, m.chat, {
      autoDemote,
      notifyOwnerFlag: true,
    });
    if (!scan.ok) return m.reply(`❌ ${scan.error}`);

    if (!scan.unregistered.length) {
      return m.reply(`✅ *نتيجة فحص المشرفين*\nجميع مشرفي المجموعة معتمدون أو حسابات محمية.`);
    }

    const lines = scan.unregistered.map(
      (u, idx) => `┃ ${idx + 1}. @${u.phone} — ${u.demoted ? "✅ تم سحب الإشراف" : `⚠️ ${u.reason}`}`
    );
    return conn.sendMessage(
      m.chat,
      {
        text: [
          `╭─━─┈─┈─⟞ 🛡️ نتيجة فحص المشرفين ⟝─┈─┈─━─╮`,
          `┃ 🚨 مشرفون غير مسجلين: *${scan.unregistered.length}*`,
          ...lines,
          `┃ 📩 إبلاغ المالك: ${scan.ownerNotified ? "✅ تم" : "⚠️ لم يتوفر إرسال"}`,
          `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
        ].join("\n"),
        mentions: scan.unregistered.map((u) => u.jid),
      },
      { quoted: m }
    );
  }
  // 6) سجل أحداث المشرفين المعتمدين
  if (["سجل_المشرفين", "سجل_المشرفين_المعتمدين"].includes(cmd)) {
    if (!isOwnerUser && !m.isAdmin) {
      return m.reply("🛡️ هذا السجل متاح للمالك أو مشرفي المجموعة فقط.");
    }
    const logs = getTrustedAdminLogs(m.chat, 15, bot);
    if (!logs.length) return m.reply("📭 لا توجد أحداث مسجّلة في سجل المشرفين المعتمدين حتى الآن.");
    const mentions = [];
    const lines = logs.map((e, i) => {
      if (e.target?.includes("@")) mentions.push(e.target);
      return `┃ *${i + 1}.* [${formatArabicDateTime(e.at)}] ${e.detail} → *${e.action}*`;
    });
    return conn.sendMessage(
      m.chat,
      {
        text: [
          `╭─━─┈─┈─⟞ 📜 سجل المشرفين المعتمدين (آخر ${logs.length}) ⟝─┈─┈─━─╮`,
          ...lines,
          `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
        ].join("\n"),
        mentions: [...new Set(mentions)],
      },
      { quoted: m }
    );
  }
};

handler.command = [
  "تسجيل_مشرف",
  "اضافة_مشرف",
  "اعتماد_مشرف",
  "حذف_مشرف",
  "ازالة_مشرف",
  "الغاء_اعتماد_مشرف",
  "قائمة_المشرفين",
  "المشرفين_المعتمدين",
  "مشرفين_معتمدين",
  "حالة_مشرف",
  "فحص_مشرف",
  "تحقق_مشرف",
  "فحص_المشرفين",
  "تدقيق_المشرفين",
  "سجل_المشرفين",
  "سجل_المشرفين_المعتمدين",
];
handler.usage = [
  "تسجيل_مشرف @عضو",
  "حذف_مشرف @عضو",
  "قائمة_المشرفين",
  "حالة_مشرف @عضو",
  "فحص_المشرفين",
  "سجل_المشرفين",
];
handler.group = true;
handler.category = "admin";
handler.menuRole = "admin";
handler.desc = "إدارة المشرفين المعتمدين (تسجيل، حذف، عرض، فحص حالة، وكشف المشرفين غير المسجلين)";

export default handler;
