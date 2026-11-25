/**
 * 🔱 MUSASHI BOT · core/groupRoles.js
 * نظام تنظيم المجموعات المستقلة بالكامل مع دعم تعدد مجموعات الإدارة والعزل التام لكل Sub-Bot برقم subId:
 * 1. مجموعة الاستقبال (reception)
 * 2. المجموعة الرئيسية (primary)
 * 3. مجموعات الإدارة المتعددة (managementGroups — مع توافق كامل مع management كأول مجموعة إدارة)
 * 4. مجموعة الشخصيات والتطوير والمنافسة (characters — 🔱 MUSASHI — عالم الشخصيات)
 *
 * كل بوت (الرئيسي أو كل بوت فرعي برقم subId) يحفظ إعدادات مجموعاته في مساحته المعزولة فقط عبر core/botScope.js.
 */
import { setFeatureEnabled, isFeatureEnabled, formatFeatureDisabledMessage } from "./features.js";
import { findRecordByAliases, collectAliases } from "./identity.js";
import { getScopedGroup, getScopedSettings, resolveBotScope } from "./botScope.js";
import { IDENTITY } from "./theme.js";

export const GROUP_ROLES = Object.freeze({
  reception: {
    key: "reception",
    icon: "🎉",
    name: "مجموعة الاستقبال",
    suggestedTitle: "🔱 MUSASHI — الاستقبال والألقاب",
    desc: "استقبال الأعضاء الجدد، اختيار ألقاب الأنمي، التحقق من عدم التكرار، وتسليم رابط المجموعة الرئيسية.",
  },
  primary: {
    key: "primary",
    icon: "🏛️",
    name: "المجموعة الرئيسية",
    suggestedTitle: "🔱 MUSASHI — المجموعة الرئيسية",
    desc: "المجموعة الاجتماعية الأساسية: الترحيب بالمسجلين، الحماية، المشرفين المعتمدين، والإحصائيات.",
  },
  characters: {
    key: "characters",
    icon: "⚔️",
    name: "مجموعة الشخصيات والتطوير والمنافسة",
    suggestedTitle: "🔱 MUSASHI — عالم الشخصيات",
    desc: "مجموعة مستقلة مخصصة لنظام شخصيات الأنمي والتطوير والمبارزات والبطولات والاقتصاد.",
  },
  management: {
    key: "management",
    icon: "🛡️",
    name: "مجموعة الإدارة",
    suggestedTitle: "🔱 MUSASHI — مجموعة الإدارة",
    desc: "مجموعات مستقلة مخصصة للإدارة والمشرفين المعتمدين، استقبال التنبيهات الأمنية وتقارير حماية الإشراف ومضاد البوتات والقوانين.",
  },
});

const SINGLE_ROLE_KEYS = ["reception", "primary", "characters"];
const CHARACTER_WORLD_FEATURES = new Set(["gacha", "duels"]);
const DEFAULT_MGMT_ALERTS = Object.freeze({
  trustedAdmins: true,
  antiBot: true,
  missingRules: true,
});

function normalizeMgmtEntry(raw) {
  if (!raw) return null;
  if (typeof raw === "string") {
    const chatId = raw.trim();
    if (!chatId.endsWith("@g.us")) return null;
    return {
      chatId,
      addedAt: Date.now(),
      addedBy: "",
      alerts: { ...DEFAULT_MGMT_ALERTS },
    };
  }
  const chatId = String(raw.chatId || raw.jid || "").trim();
  if (!chatId.endsWith("@g.us")) return null;
  const rawAlerts = raw.alerts && typeof raw.alerts === "object" ? raw.alerts : {};
  return {
    chatId,
    addedAt: Number(raw.addedAt) || Date.now(),
    addedBy: String(raw.addedBy || ""),
    alerts: {
      trustedAdmins: rawAlerts.trustedAdmins !== false,
      antiBot: rawAlerts.antiBot !== false,
      missingRules: rawAlerts.missingRules !== false,
    },
  };
}

function flushSafe() {
  try { global.db?.touch?.(); } catch {}
  try { global.db?.flushSync?.(); } catch {}
}

export function ensureConfiguredGroups(scope = null) {
  const settings = getScopedSettings(scope);
  if (!settings.configuredGroups || typeof settings.configuredGroups !== "object") {
    settings.configuredGroups = {
      reception: null,
      primary: null,
      characters: null,
      management: null,
      managementGroups: [],
      strictCharactersGroup: false,
      primaryRequireReception: true,
    };
  }
  const cfg = settings.configuredGroups;
  if (cfg.strictCharactersGroup === undefined) cfg.strictCharactersGroup = false;
  if (cfg.primaryRequireReception === undefined) cfg.primaryRequireReception = true;

  // ترحيل وتطبيع قائمة مجموعات الإدارة المتعددة بأمان ودون فقدان أي مجموعة قديمة
  const normalizedList = [];
  const seen = new Set();
  if (Array.isArray(cfg.managementGroups)) {
    for (const item of cfg.managementGroups) {
      const entry = normalizeMgmtEntry(item);
      if (entry && !seen.has(entry.chatId)) {
        seen.add(entry.chatId);
        normalizedList.push(entry);
      }
    }
  }
  if (typeof cfg.management === "string" && cfg.management.endsWith("@g.us") && !seen.has(cfg.management)) {
    seen.add(cfg.management);
    normalizedList.unshift(normalizeMgmtEntry(cfg.management));
  }
  cfg.managementGroups = normalizedList;
  cfg.management = normalizedList[0]?.chatId || null;

  return cfg;
}

export function getConfiguredGroups(scope = null) {
  const cfg = ensureConfiguredGroups(scope);
  return {
    ...cfg,
    managementGroups: cfg.managementGroups.map((e) => ({ ...e, alerts: { ...e.alerts } })),
  };
}

export function listManagementGroups(scope = null) {
  return getConfiguredGroups(scope).managementGroups;
}

export function isManagementGroup(chatId, scope = null) {
  if (!chatId) return false;
  const cfg = ensureConfiguredGroups(scope);
  return cfg.managementGroups.some((e) => e.chatId === chatId);
}

export function getGroupRole(chatId, scope = null) {
  if (!chatId) return null;
  const cfg = ensureConfiguredGroups(scope);
  if (cfg.reception === chatId) return "reception";
  if (cfg.primary === chatId) return "primary";
  if (cfg.characters === chatId) return "characters";
  if (cfg.managementGroups.some((e) => e.chatId === chatId)) return "management";
  return getScopedGroup(chatId, scope, { create: false })?.role || null;
}

/**
 * يضيف مجموعة إلى قائمة مجموعات الإدارة المتعددة (دون استبدال المجموعات السابقة!).
 */
export function addManagementGroup(
  chatId,
  { applyDefaults = true, setBy = "", alerts = null, scope = null } = {}
) {
  const target = String(chatId || "").trim();
  if (!target.endsWith("@g.us")) {
    return { ok: false, error: "معرّف المجموعة غير صالح (يجب أن ينتهي بـ @g.us أو يُنفَّذ داخل المجموعة)." };
  }

  const cfg = ensureConfiguredGroups(scope);
  const existing = cfg.managementGroups.find((e) => e.chatId === target);
  if (existing) {
    return {
      ok: false,
      duplicate: true,
      error: "ℹ️ هذه المجموعة مسجّلة بالفعل ضمن مجموعات الإدارة.",
      entry: existing,
      total: cfg.managementGroups.length,
    };
  }

  for (const k of SINGLE_ROLE_KEYS) {
    if (cfg[k] === target) cfg[k] = null;
  }

  const entry = {
    chatId: target,
    addedAt: Date.now(),
    addedBy: String(setBy || ""),
    alerts: {
      trustedAdmins: alerts?.trustedAdmins !== false,
      antiBot: alerts?.antiBot !== false,
      missingRules: alerts?.missingRules !== false,
    },
  };
  cfg.managementGroups.push(entry);
  cfg.management = cfg.managementGroups[0]?.chatId || null;

  const group = getScopedGroup(target, scope, { create: true });
  group.role = "management";
  group.roleUpdatedAt = Date.now();
  if (setBy) group.roleUpdatedBy = setBy;

  if (applyDefaults) {
    const fOpts = { chatId: target, isGroup: true, bot: scope };
    setFeatureEnabled("admin_guard", true, fOpts);
    setFeatureEnabled("strict_trusted_admins", true, fOpts);
    setFeatureEnabled("antibot", true, fOpts);
    setFeatureEnabled("admin_only", true, fOpts);
    setFeatureEnabled("reception", false, fOpts);
    setFeatureEnabled("gacha", false, fOpts);
    setFeatureEnabled("duels", false, fOpts);
    setFeatureEnabled("games", false, fOpts);
  }

  flushSafe();
  return {
    ok: true,
    role: GROUP_ROLES.management,
    chatId: target,
    entry,
    index: cfg.managementGroups.length,
    total: cfg.managementGroups.length,
  };
}

/**
 * يحذف مجموعة إدارة من القائمة المتعددة دون حذف بياناتها أو قوانينها أو أعضائها.
 */
export function removeManagementGroup(chatId, { scope = null } = {}) {
  const target = String(chatId || "").trim();
  if (!target) return { ok: false, error: "حدّد مجموعة الإدارة المراد حذفها." };

  const cfg = ensureConfiguredGroups(scope);
  const idx = cfg.managementGroups.findIndex((e) => e.chatId === target);
  if (idx === -1) {
    return { ok: false, error: "ℹ️ هذه المجموعة ليست ضمن قائمة مجموعات الإدارة." };
  }

  const [removed] = cfg.managementGroups.splice(idx, 1);
  cfg.management = cfg.managementGroups[0]?.chatId || null;

  const group = getScopedGroup(target, scope, { create: false });
  if (group?.role === "management") delete group.role;

  flushSafe();
  return { ok: true, removed, remaining: cfg.managementGroups.length };
}

/**
 * يخصّص أنواع التنبيهات التي تستقبلها مجموعة إدارة محددة (الكل / الإشراف / البوتات / القوانين / إيقاف).
 */
export function setManagementGroupAlerts(chatId, alertsPatch = {}, { scope = null } = {}) {
  const target = String(chatId || "").trim();
  const cfg = ensureConfiguredGroups(scope);
  const entry = cfg.managementGroups.find((e) => e.chatId === target);
  if (!entry) {
    return { ok: false, error: "⚠️ هذه المجموعة غير مسجّلة كمجموعة إدارة. أضفها أولاً بالأمر *.اضافة مجموعة ادارة*." };
  }

  entry.alerts = {
    trustedAdmins:
      alertsPatch.trustedAdmins !== undefined ? Boolean(alertsPatch.trustedAdmins) : entry.alerts.trustedAdmins,
    antiBot: alertsPatch.antiBot !== undefined ? Boolean(alertsPatch.antiBot) : entry.alerts.antiBot,
    missingRules:
      alertsPatch.missingRules !== undefined ? Boolean(alertsPatch.missingRules) : entry.alerts.missingRules,
  };
  flushSafe();
  return { ok: true, entry: { ...entry, alerts: { ...entry.alerts } } };
}

/**
 * يرجع جميع معرّفات مجموعات الإدارة المؤهلة لاستقبال نوع تنبيه معيّن داخل نطاق هذا البوت فقط.
 */
export function getAlertManagementGroupJids({ alertType = "all", excludeChatId = "", scope = null } = {}) {
  const cfg = ensureConfiguredGroups(scope);
  const out = [];
  for (const entry of cfg.managementGroups) {
    if (!entry?.chatId) continue;
    if (excludeChatId && entry.chatId === excludeChatId) continue;
    if (alertType === "trustedAdmins" && !entry.alerts.trustedAdmins) continue;
    if (alertType === "antiBot" && !entry.alerts.antiBot) continue;
    if (alertType === "missingRules" && !entry.alerts.missingRules) continue;
    out.push(entry.chatId);
  }
  return out;
}

/**
 * يعيّن معرّف إحدى المجموعات دون تعديل الكود ودون المساس بإعدادات المجموعات الأخرى أو البوتات الأخرى.
 * ملاحظة: للدور "management" يضيفها ضمن قائمة مجموعات الإدارة المتعددة (وإن كانت موجودة يبقيها دون تكرار).
 */
export function setGroupRole(roleKey, chatId, { applyDefaults = true, setBy = "", scope = null } = {}) {
  if (!GROUP_ROLES[roleKey]) return { ok: false, error: "دور المجموعة غير معروف." };
  const target = String(chatId || "").trim();
  if (!target.endsWith("@g.us")) {
    return { ok: false, error: "معرّف المجموعة غير صالح (يجب أن ينتهي بـ @g.us أو يُنفَّذ داخل المجموعة)." };
  }

  if (roleKey === "management") {
    const res = addManagementGroup(target, { applyDefaults, setBy, scope });
    if (res.duplicate) {
      return { ok: true, alreadyRegistered: true, role: GROUP_ROLES.management, chatId: target, total: res.total };
    }
    return res;
  }

  const cfg = ensureConfiguredGroups(scope);
  const previousJid = cfg[roleKey];
  if (previousJid && previousJid !== target) {
    const prevGroup = getScopedGroup(previousJid, scope, { create: false });
    if (prevGroup?.role === roleKey) delete prevGroup.role;
  }

  for (const k of SINGLE_ROLE_KEYS) {
    if (k !== roleKey && cfg[k] === target) cfg[k] = null;
  }
  // إن كانت مسجّلة سابقاً كمجموعة إدارة نزيلها من managementGroups عند تحويل دورها
  cfg.managementGroups = cfg.managementGroups.filter((e) => e.chatId !== target);
  cfg.management = cfg.managementGroups[0]?.chatId || null;

  cfg[roleKey] = target;
  const group = getScopedGroup(target, scope, { create: true });
  group.role = roleKey;
  group.roleUpdatedAt = Date.now();
  if (setBy) group.roleUpdatedBy = setBy;

  // ربط مجموعة الاستقبال والمجموعة الرئيسية تلقائياً داخل نطاق هذا البوت فقط
  if (cfg.reception && cfg.primary && cfg.reception !== cfg.primary) {
    const recGrp = getScopedGroup(cfg.reception, scope, { create: true });
    const priGrp = getScopedGroup(cfg.primary, scope, { create: true });
    recGrp.receptionPrimaryGroupJid = cfg.primary;
    priGrp.linkedReceptionGroups = [...new Set([...(priGrp.linkedReceptionGroups || []), cfg.reception])];
  }

  if (applyDefaults) {
    const fOpts = { chatId: target, isGroup: true, bot: scope };
    if (roleKey === "reception") {
      setFeatureEnabled("reception", true, fOpts);
      setFeatureEnabled("gacha", false, fOpts);
      setFeatureEnabled("duels", false, fOpts);
    } else if (roleKey === "primary") {
      setFeatureEnabled("welcome", true, fOpts);
      setFeatureEnabled("antilink", true, fOpts);
      setFeatureEnabled("antibad", true, fOpts);
      setFeatureEnabled("antispam", true, fOpts);
      setFeatureEnabled("reception", false, fOpts);
    } else if (roleKey === "characters") {
      setFeatureEnabled("gacha", true, fOpts);
      setFeatureEnabled("duels", true, fOpts);
      setFeatureEnabled("bank", true, fOpts);
      setFeatureEnabled("quests", true, fOpts);
      setFeatureEnabled("samurai", true, fOpts);
      setFeatureEnabled("games", true, fOpts);
      setFeatureEnabled("reception", false, fOpts);
    }
  }

  flushSafe();
  return { ok: true, role: GROUP_ROLES[roleKey], chatId: target, previousJid };
}

export function clearGroupRole(chatId, { scope = null } = {}) {
  const cfg = ensureConfiguredGroups(scope);
  let cleared = null;
  for (const k of SINGLE_ROLE_KEYS) {
    if (cfg[k] === chatId) {
      cfg[k] = null;
      cleared = k;
    }
  }
  const beforeLen = cfg.managementGroups.length;
  cfg.managementGroups = cfg.managementGroups.filter((e) => e.chatId !== chatId);
  if (cfg.managementGroups.length !== beforeLen) {
    cleared ||= "management";
    cfg.management = cfg.managementGroups[0]?.chatId || null;
  }
  const grp = getScopedGroup(chatId, scope, { create: false });
  if (grp?.role) {
    cleared ||= grp.role;
    delete grp.role;
  }
  flushSafe();
  return { ok: Boolean(cleared), cleared };
}

export function setStrictCharactersGroup(enabled, scope = null) {
  const cfg = ensureConfiguredGroups(scope);
  cfg.strictCharactersGroup = Boolean(enabled);
  flushSafe();
  return cfg.strictCharactersGroup;
}

export function setPrimaryRequireReception(enabled, scope = null) {
  const cfg = ensureConfiguredGroups(scope);
  cfg.primaryRequireReception = Boolean(enabled);
  flushSafe();
  return cfg.primaryRequireReception;
}

/**
 * يتحقق هل أكمل العضو تسجيله في الاستقبال قبل السماح بدخوله المجموعة الرئيسية (معزولاً بنطاق البوت).
 */
export function isMemberRegisteredForPrimary(primaryGroupJid, participantOrAliases, scope = null) {
  if (!primaryGroupJid) return false;
  const aliases = Array.isArray(participantOrAliases)
    ? participantOrAliases.filter(Boolean)
    : collectAliases(participantOrAliases);
  if (!aliases.length) return false;

  const primary = getScopedGroup(primaryGroupJid, scope, { create: false }) || {};
  if (findRecordByAliases(primary.linkedReceptionMembers, aliases)) return true;
  if (findRecordByAliases(primary.receptionRegistrations, aliases)) return true;
  if (findRecordByAliases(primary.receptionMembers, aliases)) return true;

  const linkedRecGroups = Array.isArray(primary.linkedReceptionGroups) ? primary.linkedReceptionGroups : [];
  const cfg = ensureConfiguredGroups(scope);
  const recSources = [
    ...new Set([...linkedRecGroups, ...(cfg.primary === primaryGroupJid && cfg.reception ? [cfg.reception] : [])]),
  ];

  for (const recJid of recSources) {
    const rec = getScopedGroup(recJid, scope, { create: false });
    if (!rec) continue;
    if (findRecordByAliases(rec.receptionRegistrations, aliases)) return true;
    if (findRecordByAliases(rec.receptionMembers, aliases)) return true;
  }

  return false;
}

export function checkGroupScopeForFeature(featureKey, m, bot = null) {
  if (!m?.isGroup || !m?.chat || !featureKey) return { allowed: true };
  const scope = bot || null;

  if (!isFeatureEnabled(featureKey, { chatId: m.chat, isGroup: true, bot: scope })) {
    return {
      allowed: false,
      reason: "feature_disabled",
      message: formatFeatureDisabledMessage(featureKey),
    };
  }

  const cfg = ensureConfiguredGroups(scope);
  if (cfg.strictCharactersGroup && cfg.characters && CHARACTER_WORLD_FEATURES.has(featureKey) && m.chat !== cfg.characters) {
    const botMeta = resolveBotScope(scope);
    return {
      allowed: false,
      reason: "wrong_group_characters",
      message: [
        `╭─━─┈─┈─⟞ 🔱 ⟝─┈─┈─━─╮`,
        `┃ 🔱 ${IDENTITY.botName} 🔱`,
        `╰─━─┈─┈─⟞ 🟣 ⟝─┈─┈─━─╯`,
        `┃ ⚔️ هذا الأمر مخصص لمجموعة *${GROUP_ROLES.characters.suggestedTitle}*${botMeta.isSubBot ? " (النسخة الفرعية)" : ""}.`,
        `┃`,
        `┃ يرجى استخدامه داخل مجموعة الشخصيات والمنافسة المحددة.`,
        `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
      ].join("\n"),
    };
  }

  return { allowed: true };
}

export default {
  GROUP_ROLES,
  ensureConfiguredGroups,
  getConfiguredGroups,
  listManagementGroups,
  isManagementGroup,
  getGroupRole,
  addManagementGroup,
  removeManagementGroup,
  setManagementGroupAlerts,
  getAlertManagementGroupJids,
  setGroupRole,
  clearGroupRole,
  setStrictCharactersGroup,
  setPrimaryRequireReception,
  isMemberRegisteredForPrimary,
  checkGroupScopeForFeature,
};
