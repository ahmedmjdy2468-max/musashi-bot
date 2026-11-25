/**
 * 🔱 MUSASHI BOT · modules/admin/group_roles.js
 * أوامر تحديد وتغيير معرفات المجموعات المستقلة (مع دعم تعدد مجموعات الإدارة والعزل الكامل لكل Sub-Bot برقم subId):
 * 1) مجموعة الاستقبال
 * 2) المجموعة الرئيسية
 * 3) مجموعات الإدارة المتعددة (إضافة / حذف / عرض / تخصيص تنبيهات لكل مجموعة إدارة)
 * 4) مجموعة الشخصيات والتطوير والمنافسة (🔱 MUSASHI — عالم الشخصيات)
 */
import { isInstanceOwner, isDeveloper } from "../../core/config.js";
import { normalizeArabic, normalizeCommandKey } from "../../core/normalizeArabic.js";
import { isFeatureEnabled } from "../../core/features.js";
import { isUnscopedSubBot, resolveBotScope } from "../../core/botScope.js";
import { IDENTITY } from "../../core/theme.js";
import {
  GROUP_ROLES,
  getConfiguredGroups,
  listManagementGroups,
  addManagementGroup,
  removeManagementGroup,
  setManagementGroupAlerts,
  setGroupRole,
  clearGroupRole,
  setStrictCharactersGroup,
  setPrimaryRequireReception,
} from "../../core/groupRoles.js";

function targetGroupId(m, text) {
  const raw = String(text || "").trim();
  if (raw && raw.endsWith("@g.us")) return raw;
  return m?.isGroup ? m.chat : null;
}

function parseArabicNumber(raw) {
  const ascii = String(raw || "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).trim();
  return /^\d+$/.test(ascii) ? Number(ascii) : NaN;
}

function formatAlertsSummary(alerts = {}) {
  const a = alerts || {};
  return [
    `الإشراف ${a.trustedAdmins !== false ? "🟢" : "🔴"}`,
    `البوتات ${a.antiBot !== false ? "🟢" : "🔴"}`,
    `القوانين ${a.missingRules !== false ? "🟢" : "🔴"}`,
  ].join(" · ");
}

const handler = async (m, { conn, bot, command, text = "" }) => {
  if (isUnscopedSubBot(bot)) {
    return m.reply("⛔ تعذّر تحديد هوية البوت الفرعي المعزول لإدارة أدوار المجموعات.");
  }

  const botScope = resolveBotScope(bot);
  const isOwner = botScope.isSubBot
    ? Boolean(m?.isOwner || isInstanceOwner(m?.sender, { bot, conn }))
    : Boolean(m?.isOwner || isInstanceOwner(m?.sender, { bot, conn }) || isDeveloper(m?.sender));
  const isAdmin = Boolean(m?.isAdmin || isOwner);
  const cmd = normalizeCommandKey(command || "");
  const arg = String(text || "").trim();
  const scopeLabel = botScope.isSubBot ? `بوت فرعي معزول (${botScope.subId})` : "البوت الرئيسي";

  // 1) عرض إعدادات المجموعات المستقلة
  if (["اعدادات_المجموعات", "المجموعات_المرتبطه"].includes(cmd)) {
    const cfg = getConfiguredGroups(bot);
    const mgmtGroups = cfg.managementGroups || [];
    const state = (jid, key) => jid
      ? (isFeatureEnabled(key, { chatId: jid, isGroup: true, bot }) ? "🟢" : "🔴")
      : "⚪";

    const mgmtLines = mgmtGroups.length
      ? mgmtGroups.map((entry, i) => [
          `┃    *${i + 1}.* \`${entry.chatId}\``,
          `┃       حماية الإشراف: ${state(entry.chatId, "admin_guard")} · مضاد البوتات: ${state(entry.chatId, "antibot")} · وضع الأدمن: ${state(entry.chatId, "admin_only")}`,
          `┃       التنبيهات: ${formatAlertsSummary(entry.alerts)}`,
        ].join("\n"))
      : [`┃    المعرّف: غير محددة`];

    return m.reply([
      `╭─━─┈─┈─⟞ 🔱 نظام المجموعات المستقلة ⟝─┈─┈─━─╮`,
      `┃ 🧭 النطاق: *${scopeLabel}*`,
      `┃`,
      `┃ *1. 🎉 مجموعة الاستقبال:*`,
      `┃    المعرّف: ${cfg.reception || "غير محددة"}`,
      `┃    الاستقبال: ${state(cfg.reception, "reception")}`,
      `┃`,
      `┃ *2. 🏛️ المجموعة الرئيسية:*`,
      `┃    المعرّف: ${cfg.primary || "غير محددة"}`,
      `┃    الترحيب: ${state(cfg.primary, "welcome")} · الروابط: ${state(cfg.primary, "antilink")} · الشتائم: ${state(cfg.primary, "antibad")}`,
      `┃    اشتراط إكمال الاستقبال للدخول: ${cfg.primaryRequireReception ? "🟢 مفعّل" : "🔴 متوقف"}`,
      `┃`,
      `┃ *3. 🛡️ ${mgmtGroups.length > 1 ? `مجموعات الإدارة (${mgmtGroups.length})` : "مجموعة الإدارة"}:*`,
      ...mgmtLines,
      `┃`,
      `┃ *4. ⚔️ مجموعة الشخصيات والمنافسة:*`,
      `┃    (${GROUP_ROLES.characters.suggestedTitle})`,
      `┃    المعرّف: ${cfg.characters || "غير محددة"}`,
      `┃    الشخصيات: ${state(cfg.characters, "gacha")} · المبارزات: ${state(cfg.characters, "duels")} · الاقتصاد: ${state(cfg.characters, "bank")}`,
      `┃    حصر أوامر الشخصيات بمجموعتها: ${cfg.strictCharactersGroup ? "🟢 مفعّل" : "🔴 متوقف"}`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
      `> للتعيين داخل أي مجموعة (أو بتمرير المعرف):`,
      `> • *.تعيين مجموعة الاستقبال* · *.تعيين المجموعة الرئيسية* · *.تعيين مجموعة الشخصيات*`,
      `> • *.اضافة مجموعة ادارة* · *.حذف مجموعة ادارة* · *.مجموعات الادارة* · *.تنبيهات الادارة*`,
      `> • *.قفل الشخصيات بمجموعتها تشغيل|ايقاف*`,
      `> *${IDENTITY.signature}*`,
    ].join("\n"));
  }

  // 2) عرض قائمة مجموعات الإدارة المتعددة (.مجموعات الادارة)
  if (cmd === "مجموعات_الاداره") {
    const mgmtGroups = listManagementGroups(bot);
    if (!mgmtGroups.length) {
      return m.reply([
        `╭─━─┈─┈─⟞ 🛡️ مجموعات الإدارة (0) ⟝─┈─┈─━─╮`,
        `┃ 🧭 النطاق: *${scopeLabel}*`,
        `┃ 📭 لا توجد مجموعات إدارة مسجّلة حالياً.`,
        `┃ ➕ لإضافة مجموعة إدارة: نفّذ *.اضافة مجموعة ادارة* داخل المجموعة.`,
        `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
      ].join("\n"));
    }

    const lines = mgmtGroups.map((entry, idx) => [
      `┃ *${idx + 1}.* \`${entry.chatId}\``,
      `┃    🔔 التنبيهات: ${formatAlertsSummary(entry.alerts)}`,
    ].join("\n"));

    return m.reply([
      `╭─━─┈─┈─⟞ 🛡️ مجموعات الإدارة (${mgmtGroups.length}) ⟝─┈─┈─━─╮`,
      `┃ 🧭 النطاق: *${scopeLabel}*`,
      `┃`,
      ...lines,
      `┃`,
      `┃ 💡 الأوامر:`,
      `┃ • إضافة مجموعة إدارة: *.اضافة مجموعة ادارة*`,
      `┃ • حذف مجموعة إدارة: *.حذف مجموعة ادارة [رقم أو معرف]*`,
      `┃ • تخصيص تنبيهات المجموعة الحالية: *.تنبيهات الادارة الكل|الاشراف|البوتات|القوانين|ايقاف*`,
      `┃ • رابط وقوانين مجموعة إدارة محددة: *.رابط الادارة <رقم>*`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n"));
  }

  if (!isOwner && !isAdmin) {
    return m.reply("🛡️ تعيين وإدارة أدوار المجموعات متاح للمالك أو مشرفي المجموعة فقط.");
  }

  // 3) إضافة مجموعة إدارة جديدة (.اضافة مجموعة ادارة)
  if (cmd === "اضافه_مجموعه_اداره") {
    const groupId = targetGroupId(m, arg);
    if (!groupId) {
      return m.reply("❌ نفّذ الأمر داخل مجموعة الإدارة المطلوبة، أو مرّر معرفها (`120363xxxx@g.us`).");
    }
    if (groupId !== m.chat && !isOwner) {
      return m.reply("👑 إضافة مجموعة إدارة أخرى عن بُعد متاح لمالك البوت فقط.");
    }
    const res = addManagementGroup(groupId, { applyDefaults: true, setBy: m.sender, scope: bot });
    if (!res.ok) return m.reply(res.error);

    return m.reply([
      `╭─━─┈─┈─⟞ 🛡️ تمت إضافة مجموعة إدارة ⟝─┈─┈─━─╮`,
      `┃ 🧭 النطاق: *${scopeLabel}*`,
      `┃ 📌 الترتيب: *#${res.index}* (الإجمالي: *${res.total}*)`,
      `┃ 🆔 المعرّف: \`${res.chatId}\``,
      `┃ 🔔 التنبيهات: ${formatAlertsSummary(res.entry.alerts)}`,
      `┃`,
      `┃ ✅ ستستقبل هذه المجموعة التنبيهات الأمنية بالتوازي مع بقية مجموعات الإدارة المسجّلة.`,
      `┃ ⚙️ لتخصيص تنبيهاتها: *.تنبيهات الادارة الكل|الاشراف|البوتات|القوانين|ايقاف*`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n"));
  }

  // 4) حذف مجموعة إدارة من القائمة (.حذف مجموعة ادارة)
  if (cmd === "حذف_مجموعه_اداره") {
    let groupId = null;
    const maybeIndex = parseArabicNumber(arg);
    if (!Number.isNaN(maybeIndex) && maybeIndex >= 1) {
      const mgmtGroups = listManagementGroups(bot);
      const entry = mgmtGroups[maybeIndex - 1];
      if (!entry) {
        return m.reply(`⚠️ لا توجد مجموعة إدارة بالرقم *${maybeIndex}*. العدد الحالي: *${mgmtGroups.length}*.`);
      }
      groupId = entry.chatId;
    } else {
      groupId = targetGroupId(m, arg);
    }

    if (!groupId) {
      return m.reply("❌ نفّذ الأمر داخل مجموعة الإدارة أو مرّر رقمها من *.مجموعات الادارة* أو معرّفها.");
    }
    if (groupId !== m.chat && !isOwner) {
      return m.reply("👑 حذف مجموعة إدارة أخرى عن بُعد متاح لمالك البوت فقط.");
    }

    const res = removeManagementGroup(groupId, { scope: bot });
    if (!res.ok) return m.reply(res.error);

    return m.reply([
      `╭─━─┈─┈─⟞ 🗑️ تم حذف مجموعة إدارة ⟝─┈─┈─━─╮`,
      `┃ 🧭 النطاق: *${scopeLabel}*`,
      `┃ 🆔 المعرّف: \`${res.removed.chatId}\``,
      `┃ 📊 مجموعات الإدارة المتبقية: *${res.remaining}*`,
      `┃ ℹ️ تبقى قوانين وبيانات وأعضاء المجموعة محفوظة دون حذف.`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n"));
  }

  // 5) تخصيص أنواع التنبيهات التي تستقبلها مجموعة الإدارة الحالية (.تنبيهات الادارة)
  if (cmd === "تنبيهات_الاداره") {
    if (!m.isGroup) return m.reply("❌ نفّذ الأمر داخل مجموعة الإدارة المطلوب تخصيص تنبيهاتها.");
    const current = listManagementGroups(bot).find((e) => e.chatId === m.chat);
    if (!current) {
      return m.reply("⚠️ هذه المجموعة غير مسجّلة كمجموعة إدارة. أضفها أولاً بالأمر *.اضافة مجموعة ادارة*.");
    }

    if (!arg) {
      return m.reply([
        `╭─━─┈─┈─⟞ 🔔 تنبيهات مجموعة الإدارة ⟝─┈─┈─━─╮`,
        `┃ 🆔 المعرّف: \`${m.chat}\``,
        `┃ 📌 الحالية: ${formatAlertsSummary(current.alerts)}`,
        `┃`,
        `┃ ⚙️ أمثلة التخصيص:`,
        `┃ • *.تنبيهات الادارة الكل* (جميع التنبيهات)`,
        `┃ • *.تنبيهات الادارة الاشراف* (تنبيهات المشرفين المعتمدين فقط)`,
        `┃ • *.تنبيهات الادارة البوتات* (تنبيهات مضاد البوتات فقط)`,
        `┃ • *.تنبيهات الادارة القوانين* (تنبيهات القوانين الناقصة فقط)`,
        `┃ • *.تنبيهات الادارة الاشراف البوتات* (أكثر من نوع معاً)`,
        `┃ • *.تنبيهات الادارة ايقاف* (إيقاف جميع التنبيهات عنها)`,
        `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
      ].join("\n"));
    }

    const tokens = arg.split(/[\s,،+]+/).map((t) => normalizeArabic(t)).filter(Boolean);
    let patch = null;

    if (tokens.some((t) => ["الكل", "كل", "تشغيل", "تفعيل", "all", "on"].includes(t))) {
      patch = { trustedAdmins: true, antiBot: true, missingRules: true };
    } else if (tokens.some((t) => ["ايقاف", "تعطيل", "كتم", "صامت", "off", "none"].includes(t))) {
      patch = { trustedAdmins: false, antiBot: false, missingRules: false };
    } else {
      const wantAdmins = tokens.some((t) => ["الاشراف", "اشراف", "المشرفين", "مشرفين", "admins"].includes(t));
      const wantAntiBot = tokens.some((t) => ["البوتات", "بوتات", "مضادالبوتات", "antibot"].includes(t));
      const wantRules = tokens.some((t) => ["القوانين", "قوانين", "rules"].includes(t));
      if (wantAdmins || wantAntiBot || wantRules) {
        patch = { trustedAdmins: wantAdmins, antiBot: wantAntiBot, missingRules: wantRules };
      }
    }

    if (!patch) {
      return m.reply("❓ استخدم: *.تنبيهات الادارة الكل* أو *الاشراف* أو *البوتات* أو *القوانين* أو *ايقاف*.");
    }

    const res = setManagementGroupAlerts(m.chat, patch, { scope: bot });
    if (!res.ok) return m.reply(res.error);

    return m.reply([
      `╭─━─┈─┈─⟞ 🔔 تم تحديث تنبيهات الإدارة ⟝─┈─┈─━─╮`,
      `┃ 🧭 النطاق: *${scopeLabel}*`,
      `┃ ✅ الإعداد الجديد: ${formatAlertsSummary(res.entry.alerts)}`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n"));
  }

  // 6) تعيين أدوار المجموعات (.تعيين مجموعة الاستقبال / الرئيسية / الشخصيات / الإدارة)
  if (["تعيين_مجموعه_الاستقبال", "تعيين_المجموعه_الرئيسيه", "تعيين_مجموعه_الشخصيات", "تعيين_مجموعه_الاداره"].includes(cmd)) {
    const roleMap = {
      تعيين_مجموعه_الاستقبال: "reception",
      تعيين_المجموعه_الرئيسيه: "primary",
      تعيين_مجموعه_الشخصيات: "characters",
      تعيين_مجموعه_الاداره: "management",
    };
    const roleKey = roleMap[cmd];
    const groupId = targetGroupId(m, arg);
    if (!groupId) {
      return m.reply("❌ نفّذ الأمر داخل المجموعة المطلوبة، أو اكتب معرف المجموعة (مثل `120363xxxx@g.us`).");
    }
    if (groupId !== m.chat && !isOwner) {
      return m.reply("👑 تعيين معرف مجموعة أخرى عن بُعد متاح لمالك البوت فقط.");
    }

    const res = setGroupRole(roleKey, groupId, { applyDefaults: true, setBy: m.sender, scope: bot });
    if (!res.ok) return m.reply(`❌ ${res.error}`);

    const mgmtNote =
      roleKey === "management"
        ? `┃ 📊 إجمالي مجموعات الإدارة الآن: *${res.total || listManagementGroups(bot).length}* (يمكن إضافة المزيد عبر *.اضافة مجموعة ادارة*)`
        : null;

    return m.reply([
      `╭─━─┈─┈─⟞ ${res.role.icon} تم تعيين دور المجموعة ⟝─┈─┈─━─╮`,
      `┃ 🧭 النطاق: *${scopeLabel}*`,
      `┃ الدور: *${res.role.name}*`,
      `┃ المعرّف: \`${res.chatId}\``,
      `┃ الوصف: ${res.role.desc}`,
      ...(mgmtNote ? [mgmtNote] : []),
      `┃`,
      `┃ ✅ تم حفظ الإعداد في قاعدة البيانات بشكل مستقل تماماً عن بقية المجموعات والبوتات.`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n"));
  }

  if (cmd === "فصل_دور_المجموعه") {
    const groupId = targetGroupId(m, arg);
    if (!groupId) return m.reply("❌ نفّذ الأمر داخل المجموعة أو مرّر معرفها.");
    if (groupId !== m.chat && !isOwner) return m.reply("👑 متاح للمالك فقط.");
    const res = clearGroupRole(groupId, { scope: bot });
    return m.reply(res.ok ? "✅ تم فصل الدور المعيّن عن هذه المجموعة دون حذف أي بيانات أو أعضاء." : "ℹ️ هذه المجموعة ليس لها دور معيّن حالياً.");
  }

  if (cmd === "قفل_الشخصيات_بمجموعتها") {
    if (!isOwner) return m.reply("👑 هذا الإعداد متاح لمالك البوت فقط.");
    const norm = normalizeArabic(arg);
    const cfg = getConfiguredGroups(bot);
    if (!norm) {
      return m.reply(`⚙️ حصر أوامر الشخصيات بمجموعة عالم الشخصيات: *${cfg.strictCharactersGroup ? "🟢 مفعّل" : "🔴 متوقف"}*\nللتغيير: *.قفل الشخصيات بمجموعتها تشغيل* أو *ايقاف*`);
    }
    const enable = ["تشغيل", "تفعيل", "نعم", "on"].includes(norm);
    const disable = ["ايقاف", "تعطيل", "لا", "off"].includes(norm);
    if (!enable && !disable) return m.reply("استخدم: *.قفل الشخصيات بمجموعتها تشغيل* أو *ايقاف*");
    if (enable && !cfg.characters) {
      return m.reply("⚠️ عيّن مجموعة الشخصيات أولاً بالأمر *.تعيين مجموعة الشخصيات* ثم فعّل الحصر.");
    }
    setStrictCharactersGroup(enable, bot);
    return m.reply(enable
      ? "🔒 تم تفعيل حصر أوامر الشخصيات والمبارزات في *🔱 MUSASHI — عالم الشخصيات* فقط."
      : "🔓 تم إيقاف الحصر — تعمل أوامر الشخصيات في كل مجموعة تُفعّل فيها الميزة.");
  }

  if (cmd === "شرط_استقبال_الرئيسيه") {
    if (!isOwner) return m.reply("👑 هذا الإعداد متاح لمالك البوت فقط.");
    const norm = normalizeArabic(arg);
    const enable = ["تشغيل", "تفعيل", "نعم", "on"].includes(norm);
    const disable = ["ايقاف", "تعطيل", "لا", "off"].includes(norm);
    if (!enable && !disable) return m.reply("استخدم: *.شرط استقبال الرئيسية تشغيل* أو *ايقاف*");
    setPrimaryRequireReception(enable, bot);
    return m.reply(enable
      ? "🛡️ تم تفعيل شرط إكمال الاستقبال قبل الموافقة على طلبات الانضمام للمجموعة الرئيسية."
      : "🔓 تم إيقاف شرط إكمال الاستقبال لطلبات الانضمام للمجموعة الرئيسية.");
  }
};

handler.command = [
  "تعيين_مجموعة_الاستقبال",
  "تعيين_المجموعة_الرئيسية",
  "تعيين_مجموعة_الشخصيات",
  "تعيين_مجموعة_الادارة",
  "اضافة_مجموعة_ادارة",
  "حذف_مجموعة_ادارة",
  "مجموعات_الادارة",
  "تنبيهات_الادارة",
  "اعدادات_المجموعات",
  "المجموعات_المرتبطة",
  "فصل_دور_المجموعة",
  "قفل_الشخصيات_بمجموعتها",
  "شرط_استقبال_الرئيسية",
];
handler.usage = [
  "تعيين_مجموعة_الاستقبال",
  "تعيين_المجموعة_الرئيسية",
  "تعيين_مجموعة_الادارة",
  "اضافة_مجموعة_ادارة",
  "حذف_مجموعة_ادارة",
  "مجموعات_الادارة",
  "تنبيهات_الادارة <الكل|الاشراف|البوتات|القوانين|ايقاف>",
  "تعيين_مجموعة_الشخصيات",
  "اعدادات_المجموعات",
  "قفل_الشخصيات_بمجموعتها <تشغيل|ايقاف>",
  "فصل_دور_المجموعة",
];
handler.category = "admin";
handler.menuRole = "admin";
handler.ownerUsage = [
  "تعيين_مجموعة_الاستقبال",
  "تعيين_المجموعة_الرئيسية",
  "تعيين_مجموعة_الادارة",
  "اضافة_مجموعة_ادارة",
  "حذف_مجموعة_ادارة",
  "مجموعات_الادارة",
  "تنبيهات_الادارة",
  "تعيين_مجموعة_الشخصيات",
  "قفل_الشخصيات_بمجموعتها",
  "فصل_دور_المجموعة",
];
handler.desc = "تحديد وإدارة المجموعات المستقلة وتعدد مجموعات الإدارة وتخصيص تنبيهاتها بعزل كامل لكل بوت";

export default handler;
