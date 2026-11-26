/**
 * 🔱 MUSASHI BOT · core/rules.js
 * نظام القوانين وروابط الدعوة المتكامل والمستقل لكل مجموعة:
 * - قوانين مستقلة لكل مجموعة (مجموعة الاستقبال، المجموعة الرئيسية، مجموعة الشخصيات، وأي مجموعة أخرى).
 * - إضافة/تعديل/حذف/ترتيب القوانين المرقّمة مع إعادة الترقيم التلقائي وترحيل آمن لقوانين النص القديم.
 * - تخصيص كامل لقالب رسالة الدعوة لكل مجموعة (العنوان، المقدمة، القوانين وترتيبها، التحذير الختامي، والرابط).
 * - إرفاق القوانين تلقائياً مع رابط الدعوة في نفس الرسالة عند تفعيل ميزة "rules_with_invite".
 * - منع إرسال الرابط وحده عند تفعيل إرفاق القوانين، وإرسال تنبيه للمالك عند عدم وجود قوانين (بدون قوانين وهمية).
 * - منع تكرار إرسال رسالة الدعوة والقوانين بسبب إعادة المحاولة (Deduplication).
 * - تحقق صارم من صلاحيات المالك والمشرفين المصرح لهم (مع دعم نظام المشرفين المعتمدين).
 */
import { isFeatureEnabled, formatFeatureDisabledMessage } from "./features.js";
import {
  getConfiguredGroups,
  getGroupRole,
  GROUP_ROLES,
  getAlertManagementGroupJids,
  listManagementGroups,
} from "./groupRoles.js";
import { isAuthorizedForAdminCommand } from "./trustedAdmins.js";
import { resolveInstanceOwner } from "./config.js";
import { normalizeArabic } from "./normalizeArabic.js";
import { getScopedGroup, resolveBotScope, getScopeKey } from "./botScope.js";
import { getTemplateText } from "./messageTemplates.js";
import { IDENTITY, DEVELOPER } from "./theme.js";

const MAX_RULES_COUNT = 40;
const MAX_SINGLE_RULE_LEN = 300;
const MAX_FULL_RULES_LEN = 2500;
const MAX_TEMPLATE_FIELD_LEN = 240;
const INVITE_DEDUP_TTL_MS = 60 * 1000;
const MISSING_RULES_ALERT_COOLDOWN_MS = 5 * 60 * 1000;

export const DEFAULT_INVITE_TEMPLATE = Object.freeze({
  title: "📜 أهلاً بك في عالم موساشي!",
  intro: "قبل الانضمام، يرجى قراءة القوانين:",
  footerWarning: "⚠️ دخولك للمجموعة يعني اطلاعك\nعلى القوانين والتزامك بها.",
});

const NUMBER_EMOJIS = ["", "1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"];

const inviteDedupCache = new Map();
const missingRulesAlertCache = new Map();

function flushSafe() {
  try { global.db?.touch?.(); } catch {}
  try { global.db?.flushSync?.(); } catch {}
}

export function clearRulesRuntimeState() {
  inviteDedupCache.clear();
  missingRulesAlertCache.clear();
}

export function validGroupInviteLink(value) {
  try {
    const url = new URL(String(value || "").trim());
    return (
      url.protocol === "https:" &&
      ["chat.whatsapp.com", "www.whatsapp.com"].includes(url.hostname) &&
      /\/(?:[A-Za-z0-9]{10,}|[A-Za-z0-9_-]+)$/u.test(url.pathname)
    );
  } catch {
    return false;
  }
}

export function formatRuleNumberEmoji(num) {
  const n = Number(num);
  if (Number.isInteger(n) && n >= 1 && n <= 10) return NUMBER_EMOJIS[n];
  return `${n}.`;
}

function parseArabicInt(raw) {
  return Number(String(raw || "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
}

function stripLeadingNumber(line) {
  return String(line || "")
    .replace(/^\s*(?:[0-9٠-٩]+[.)\-–—]*|[1-9]️⃣|🔟)\s*/u, "")
    .trim();
}

function canonicalJid(jid) {
  const s = String(jid || "").trim();
  if (!s) return "";
  if (s.includes("@")) {
    const [user, server] = s.split("@");
    return `${String(user || "").split(":")[0]}@${server}`;
  }
  const digits = s.replace(/\D/g, "");
  return digits ? `${digits}@s.whatsapp.net` : "";
}

function sameId(a, b) {
  const ca = canonicalJid(a);
  const cb = canonicalJid(b);
  if (!ca || !cb) return false;
  if (ca === cb) return true;
  const da = ca.split("@")[0].replace(/\D/g, "");
  const db = cb.split("@")[0].replace(/\D/g, "");
  return Boolean(da && db && da === db);
}

const ROLE_ALIASES = new Map([
  ["الاستقبال", "reception"],
  ["استقبال", "reception"],
  ["مجموعه_الاستقبال", "reception"],
  ["reception", "reception"],
  ["الرئيسيه", "primary"],
  ["رئيسيه", "primary"],
  ["الاساسيه", "primary"],
  ["اساسيه", "primary"],
  ["المجموعه_الرئيسيه", "primary"],
  ["primary", "primary"],
  ["الشخصيات", "characters"],
  ["شخصيات", "characters"],
  ["عالم_الشخصيات", "characters"],
  ["مجموعه_الشخصيات", "characters"],
  ["characters", "characters"],
  ["الاداره", "management"],
  ["اداره", "management"],
  ["مجموعه_الاداره", "management"],
  ["management", "management"],
]);

/**
 * يحلّل اسم دور اختياري (الاستقبال / الرئيسية / الشخصيات) إلى معرّف مجموعته المعيّن.
 */
export function resolveRoleKey(token) {
  const norm = normalizeArabic(String(token || "").replace(/\s+/g, "_"));
  return ROLE_ALIASES.get(norm) || null;
}

export function resolveRulesTargetGroup(currentChatId, roleOrToken = "", { scope = null, managementIndex = 1 } = {}) {
  const roleKey = resolveRoleKey(roleOrToken);
  if (!roleKey) {
    const currentRole = getGroupRole(currentChatId, scope);
    return {
      ok: Boolean(currentChatId && String(currentChatId).endsWith("@g.us")),
      chatId: currentChatId || "",
      roleKey: currentRole,
      roleName: currentRole ? GROUP_ROLES[currentRole]?.name : "",
      explicitRole: false,
      error: "نفّذ الأمر داخل المجموعة أو حدّد دورها (الاستقبال / الرئيسية / الإدارة / الشخصيات).",
    };
  }

  if (roleKey === "management") {
    const mgmtList = listManagementGroups(scope);
    const idx = Math.max(1, parseArabicInt(managementIndex) || 1);
    const entry = mgmtList[idx - 1];
    if (!entry) {
      return {
        ok: false,
        chatId: "",
        roleKey,
        roleName: GROUP_ROLES.management.name,
        explicitRole: true,
        error: mgmtList.length
          ? `⚠️ رقم مجموعة الإدارة غير موجود. عدد مجموعات الإدارة المسجّلة: *${mgmtList.length}*.`
          : "⚠️ لم يتم إضافة أي *مجموعة إدارة* بعد. استخدم *.اضافة مجموعة ادارة* داخل مجموعة الإدارة أولاً.",
      };
    }
    return {
      ok: true,
      chatId: entry.chatId,
      roleKey,
      roleName: mgmtList.length > 1 ? `${GROUP_ROLES.management.name} #${idx}` : GROUP_ROLES.management.name,
      explicitRole: true,
    };
  }

  const cfg = getConfiguredGroups(scope);
  const targetJid = cfg[roleKey];
  if (!targetJid) {
    const roleMeta = GROUP_ROLES[roleKey];
    return {
      ok: false,
      chatId: "",
      roleKey,
      roleName: roleMeta?.name || roleKey,
      explicitRole: true,
      error: `⚠️ لم يتم تعيين *${roleMeta?.name || roleKey}* بعد. استخدم أمر التعيين داخلها أولاً (مثال: *.تعيين ${roleMeta?.name || roleKey}*).`,
    };
  }

  return {
    ok: true,
    chatId: targetJid,
    roleKey,
    roleName: GROUP_ROLES[roleKey]?.name || "",
    explicitRole: true,
  };
}

/**
 * إذا بدأ النص باسم أحد الأدوار (الاستقبال / الرئيسية / الإدارة / الشخصيات)، يفصله ويعيد المجموعة المستهدفة وبقية النص.
 */
export function extractOptionalRolePrefix(rawText, currentChatId, { scope = null } = {}) {
  const trimmed = String(rawText || "").trim();
  if (!trimmed) {
    return { ...resolveRulesTargetGroup(currentChatId, "", { scope }), rest: "" };
  }
  const parts = trimmed.split(/\s+/);
  const maybeRole = resolveRoleKey(parts[0]);
  if (maybeRole) {
    let managementIndex = 1;
    let restStart = 1;
    if (maybeRole === "management" && parts[1] && /^[0-9٠-٩]+$/u.test(parts[1])) {
      managementIndex = parseArabicInt(parts[1]) || 1;
      restStart = 2;
    }
    const resolved = resolveRulesTargetGroup(currentChatId, parts[0], { scope, managementIndex });
    return { ...resolved, rest: parts.slice(restStart).join(" ").trim() };
  }
  return { ...resolveRulesTargetGroup(currentChatId, "", { scope }), rest: trimmed };
}

/**
 * يتحقق من صلاحية المالك أو المشرف المصرح له (مع تطبيق نظام المشرفين المعتمدين إن كان مفعّلاً).
 */
export function checkRulesAdminPermission(m, { bot = null, conn = null } = {}) {
  if (m?.isOwner) return { allowed: true, reason: "owner" };
  if (m?.sender) {
    return isAuthorizedForAdminCommand(m, { bot, conn });
  }
  if (m?.isAdmin) return { allowed: true, reason: "admin_flag" };
  return { allowed: false, reason: "not_authorized" };
}

function ensureRulesBucket(chatId, scope = null) {
  const group = getScopedGroup(chatId, scope, { create: true }) || {};

  if (!Array.isArray(group.rulesList)) {
    group.rulesList = [];
    // ترحيل آمن وغير مدمّر لأي نص قوانين قديم محفوظ في group.rules
    if (typeof group.rules === "string" && group.rules.trim()) {
      const legacyLines = group.rules
        .split(/\r?\n/)
        .map(stripLeadingNumber)
        .filter(Boolean)
        .slice(0, MAX_RULES_COUNT);
      const now = Date.now();
      for (const text of legacyLines) {
        group.rulesList.push({
          text: text.slice(0, MAX_SINGLE_RULE_LEN),
          addedBy: "migrated",
          addedAt: now,
          updatedAt: now,
        });
      }
    }
  }
  return group;
}

function syncPlainRulesMirror(group) {
  if (!group.rulesList || !group.rulesList.length) {
    delete group.rules;
    return;
  }
  group.rules = group.rulesList.map((r, i) => `${i + 1}. ${r.text}`).join("\n");
}

export function getInviteTemplate(chatId, scope = null) {
  const group = chatId ? getScopedGroup(chatId, scope, { create: false }) : null;
  const tpl = group?.rulesTemplate && typeof group.rulesTemplate === "object" ? group.rulesTemplate : {};
  return {
    title: String(tpl.title || "").trim() || DEFAULT_INVITE_TEMPLATE.title,
    intro: String(tpl.intro || "").trim() || DEFAULT_INVITE_TEMPLATE.intro,
    footerWarning: String(tpl.footerWarning || "").trim() || DEFAULT_INVITE_TEMPLATE.footerWarning,
    customized: Boolean(tpl.title || tpl.intro || tpl.footerWarning),
  };
}

export function updateInviteTemplate(chatId, patch = {}, { scope = null } = {}) {
  if (!chatId) return { ok: false, error: "معرّف المجموعة غير صالح." };
  const group = ensureRulesBucket(chatId, scope);
  const tpl = (group.rulesTemplate = { ...(group.rulesTemplate || {}) });

  for (const field of ["title", "intro", "footerWarning"]) {
    if (patch[field] === undefined) continue;
    const val = String(patch[field] || "").trim();
    if (val.length < 3) return { ok: false, error: "النص قصير جداً (3 أحرف على الأقل)." };
    if (val.length > MAX_TEMPLATE_FIELD_LEN) {
      return { ok: false, error: `النص طويل جداً (الحد الأقصى ${MAX_TEMPLATE_FIELD_LEN} حرفاً).` };
    }
    tpl[field] = val;
  }

  tpl.updatedAt = Date.now();
  flushSafe();
  return { ok: true, template: getInviteTemplate(chatId, scope) };
}

export function resetInviteTemplate(chatId, { scope = null } = {}) {
  if (!chatId) return { ok: false, error: "معرّف المجموعة غير صالح." };
  const group = ensureRulesBucket(chatId, scope);
  delete group.rulesTemplate;
  flushSafe();
  return { ok: true, template: getInviteTemplate(chatId, scope) };
}

export function getGroupInviteLink(chatId, scope = null) {
  if (!chatId) return "";
  const group = getScopedGroup(chatId, scope, { create: false }) || {};
  const isSub = resolveBotScope(scope).isSubBot;
  return String(
    group.rulesInviteLink ||
      group.primaryInviteLink ||
      group.receptionInviteLink ||
      (!isSub && chatId === global.db?.settings?.receptionMainGroupJid ? global.db?.settings?.receptionMainGroupInvite : "") ||
      ""
  ).trim();
}

export function setGroupInviteLink(chatId, rawLink, { syncRoleFields = true, scope = null } = {}) {
  if (!chatId) return { ok: false, error: "معرّف المجموعة غير صالح." };
  const link = String(rawLink || "").trim();
  if (!validGroupInviteLink(link)) {
    return { ok: false, error: "❌ أرسل رابط دعوة واتساب صالحاً يبدأ بـ `https://chat.whatsapp.com/...`" };
  }
  const group = ensureRulesBucket(chatId, scope);
  group.rulesInviteLink = link;
  group.rulesIncludeLink = true;
  if (syncRoleFields) {
    const role = getGroupRole(chatId, scope);
    if (role === "primary") {
      group.primaryInviteLink = link;
    } else if (role === "reception") {
      group.receptionInviteLink = link;
    }
  }
  flushSafe();
  return { ok: true, link, chatId, role: getGroupRole(chatId, scope) };
}

export function getGroupRules(chatId, scope = null) {
  if (!chatId) {
    return {
      items: [],
      inviteLink: "",
      includeInviteLink: true,
      enabled: true,
      attachWithInvite: true,
      template: getInviteTemplate("", scope),
    };
  }
  const group = ensureRulesBucket(chatId, scope);
  return {
    items: group.rulesList.map((r, i) => ({ number: i + 1, ...r })),
    inviteLink: getGroupInviteLink(chatId, scope),
    includeInviteLink: group.rulesIncludeLink !== false,
    enabled: isFeatureEnabled("rules", { chatId, isGroup: true, bot: scope }),
    attachWithInvite: isFeatureEnabled("rules_with_invite", { chatId, isGroup: true, bot: scope }),
    template: getInviteTemplate(chatId, scope),
  };
}

export function addGroupRule(chatId, rawText, { addedBy = "", now = Date.now(), scope = null } = {}) {
  if (!chatId) return { ok: false, error: "معرّف المجموعة غير صالح." };
  const text = String(rawText || "").trim();
  if (text.length < 3) return { ok: false, error: "اكتب نص القانون بوضوح (3 أحرف على الأقل)." };
  if (text.length > MAX_SINGLE_RULE_LEN) {
    return { ok: false, error: `نص القانون طويل جداً (الحد الأقصى ${MAX_SINGLE_RULE_LEN} حرفاً).` };
  }

  const group = ensureRulesBucket(chatId, scope);
  if (group.rulesList.length >= MAX_RULES_COUNT) {
    return { ok: false, error: `تم الوصول للحد الأقصى لعدد القوانين (${MAX_RULES_COUNT}). احذف قانوناً قديماً أولاً.` };
  }

  const entry = { text, addedBy: String(addedBy || ""), addedAt: now, updatedAt: now };
  group.rulesList.push(entry);
  syncPlainRulesMirror(group);
  flushSafe();
  return { ok: true, number: group.rulesList.length, rule: entry, total: group.rulesList.length };
}

export function editGroupRule(chatId, ruleNumber, rawText, { updatedBy = "", now = Date.now(), scope = null } = {}) {
  if (!chatId) return { ok: false, error: "معرّف المجموعة غير صالح." };
  const num = parseArabicInt(ruleNumber);
  const text = String(rawText || "").trim();
  if (!Number.isInteger(num) || num < 1) return { ok: false, error: "أدخل رقم قانون صحيحاً (مثال: 1)." };
  if (text.length < 3) return { ok: false, error: "اكتب النص الجديد للقانون (3 أحرف على الأقل)." };
  if (text.length > MAX_SINGLE_RULE_LEN) {
    return { ok: false, error: `نص القانون طويل جداً (الحد الأقصى ${MAX_SINGLE_RULE_LEN} حرفاً).` };
  }

  const group = ensureRulesBucket(chatId, scope);
  if (num > group.rulesList.length) {
    return { ok: false, error: `❌ لا يوجد قانون برقم *${num}*. عدد القوانين الحالية: *${group.rulesList.length}*.` };
  }

  const oldText = group.rulesList[num - 1].text;
  group.rulesList[num - 1] = {
    ...group.rulesList[num - 1],
    text,
    updatedBy: String(updatedBy || ""),
    updatedAt: now,
  };
  syncPlainRulesMirror(group);
  flushSafe();
  return { ok: true, number: num, oldText, newText: text };
}

export function deleteGroupRule(chatId, ruleNumber, { scope = null } = {}) {
  if (!chatId) return { ok: false, error: "معرّف المجموعة غير صالح." };
  const num = parseArabicInt(ruleNumber);
  const group = ensureRulesBucket(chatId, scope);
  if (!Number.isInteger(num) || num < 1 || num > group.rulesList.length) {
    return { ok: false, error: `❌ رقم القانون غير موجود. المتاح من 1 إلى ${group.rulesList.length}.` };
  }

  const [removed] = group.rulesList.splice(num - 1, 1);
  syncPlainRulesMirror(group);
  flushSafe();
  return { ok: true, number: num, removed, remaining: group.rulesList.length };
}

export function reorderGroupRule(chatId, fromNumber, toNumber, { scope = null } = {}) {
  if (!chatId) return { ok: false, error: "معرّف المجموعة غير صالح." };
  const from = parseArabicInt(fromNumber);
  const to = parseArabicInt(toNumber);
  const group = ensureRulesBucket(chatId, scope);
  const total = group.rulesList.length;

  if (total < 2) {
    return { ok: false, error: "⚠️ يلزم وجود قانونَين على الأقل لإعادة الترتيب." };
  }
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < 1 || from > total || to > total) {
    return { ok: false, error: `❌ الأرقام غير صالحة. أدخل رقمين بين *1* و *${total}*.` };
  }
  if (from === to) {
    return { ok: false, error: "ℹ️ القانون موجود بالفعل في نفس الترتيب." };
  }

  const [moved] = group.rulesList.splice(from - 1, 1);
  group.rulesList.splice(to - 1, 0, moved);
  syncPlainRulesMirror(group);
  flushSafe();
  return { ok: true, from, to, rule: moved, total };
}

export function setFullGroupRules(chatId, rawText, { updatedBy = "", now = Date.now(), scope = null } = {}) {
  if (!chatId) return { ok: false, error: "معرّف المجموعة غير صالح." };
  const text = String(rawText || "").trim();
  if (!text) return { ok: false, error: "اكتب نص القوانين بعد الأمر." };
  if (text.length > MAX_FULL_RULES_LEN) {
    return { ok: false, error: `القوانين طويلة جداً (الحد الأقصى ${MAX_FULL_RULES_LEN} حرفاً).` };
  }

  const group = ensureRulesBucket(chatId, scope);
  const lines = text
    .split(/\r?\n/)
    .map(stripLeadingNumber)
    .filter(Boolean)
    .slice(0, MAX_RULES_COUNT);

  group.rulesList = lines.map((line) => ({
    text: line.slice(0, MAX_SINGLE_RULE_LEN),
    addedBy: String(updatedBy || ""),
    addedAt: now,
    updatedAt: now,
  }));
  syncPlainRulesMirror(group);
  flushSafe();
  return { ok: true, count: group.rulesList.length };
}

export function clearGroupRules(chatId, { scope = null } = {}) {
  if (!chatId) return { ok: false, error: "معرّف المجموعة غير صالح." };
  const group = ensureRulesBucket(chatId, scope);
  const removedCount = group.rulesList.length;
  group.rulesList = [];
  delete group.rules;
  flushSafe();
  return { ok: true, removedCount };
}

export function setRulesInviteLink(chatId, rawLink, { scope = null } = {}) {
  return setGroupInviteLink(chatId, rawLink, { syncRoleFields: true, scope });
}

export function clearRulesInviteLink(chatId, { scope = null } = {}) {
  if (!chatId) return { ok: false, error: "معرّف المجموعة غير صالح." };
  const group = ensureRulesBucket(chatId, scope);
  delete group.rulesInviteLink;
  flushSafe();
  return { ok: true };
}

export async function resolveEffectiveRulesLink(chatId, conn = null, { scope = null } = {}) {
  if (!chatId) return "";
  const saved = getGroupInviteLink(chatId, scope);
  if (saved) return saved;
  if (typeof conn?.groupInviteCode === "function") {
    try {
      const code = await conn.groupInviteCode(chatId);
      if (code) return `https://chat.whatsapp.com/${code}`;
    } catch {}
  }
  return "";
}

/**
 * ينسّق قائمة القوانين المرقّمة لإدارة المجموعة (.قائمة القوانين).
 */
export function formatRulesNumberedList(chatId, { groupName = "", scope = null } = {}) {
  const data = getGroupRules(chatId, scope);
  const roleKey = getGroupRole(chatId, scope);
  const roleLabel = roleKey ? GROUP_ROLES[roleKey]?.name : "";
  const headerName = groupName || roleLabel || "المجموعة";

  if (!data.items.length) {
    return {
      ok: false,
      empty: true,
      text: [
        `╭━━━ ${IDENTITY.botName} ━━━╮`,
        `┃ 📜 قائمة قوانين: *${headerName}*`,
        `┃`,
        `┃ 📭 لا توجد قوانين مسجلة لهذه المجموعة بعد.`,
        `┃ ➕ لإضافة قانون: *.إضافة قانون <نص القانون>*`,
        `╰━━━━━━━━━━━━━━━━━━━━━━╯`,
      ].join("\n"),
    };
  }

  const numbered = data.items.map((r) => `┃ ${formatRuleNumberEmoji(r.number)} ${r.text}`);
  const lines = [
    `╭━━━ ${IDENTITY.botName} ━━━╮`,
    `┃ 📜 قائمة قوانين *${headerName}* (${data.items.length})`,
    `┃`,
    ...numbered,
    `┃`,
    `┃ ⚙️ إرفاق القوانين مع الرابط: ${data.attachWithInvite ? "🟢 مفعّل" : "🔴 متوقف"}`,
    `┃ 🔗 رابط الدعوة: ${data.inviteLink ? "✅ محفوظ" : "⚠️ غير معيّن"}`,
    `┃ 💡 للتعديل: *.تعديل قانون <رقم> <نص>* · *.حذف قانون <رقم>* · *.ترتيب قانون <من> <إلى>*`,
    `╰━━━━━━━━━━━━━━━━━━━━━━╯`,
  ];
  return { ok: true, count: data.items.length, text: lines.join("\n") };
}

/**
 * ينسّق عرض القوانين (.القوانين / .قوانين).
 */
export function formatGroupRulesMessage(chatId, { groupName = "", inviteLink = "", scope = null } = {}) {
  const data = getGroupRules(chatId, scope);
  if (!data.enabled) {
    return { ok: false, disabled: true, text: formatFeatureDisabledMessage("rules", ".تفعيل القوانين") };
  }
  if (!data.items.length) {
    return {
      ok: false,
      empty: true,
      text: [
        `╭━━━ ${IDENTITY.botName} ━━━╮`,
        `┃ 📜 قوانين المجموعة`,
        `┃ 📭 لم يضف المشرفون قوانين لهذه المجموعة بعد.`,
        `┃ لإضافة قانون: *.إضافة قانون <نص القانون>*`,
        `╰━━━━━━━━━━━━━━━━━━━━━━╯`,
      ].join("\n"),
    };
  }

  const tpl = data.template;
  const roleKey = getGroupRole(chatId, scope);
  const displayGroup = groupName || (roleKey ? GROUP_ROLES[roleKey]?.name : "المجموعة");
  const numbered = data.items.map((r) => `┃ ${formatRuleNumberEmoji(r.number)} ${r.text}`);
  const link = inviteLink || (data.includeInviteLink ? data.inviteLink : "");
  const warningLines = tpl.footerWarning.split(/\r?\n/).map((l) => `┃ ${l}`);

  const lines = [
    `╭━━━ ${IDENTITY.botName} ━━━╮`,
    `┃ 📜 قوانين ${displayGroup}`,
    `┃ ${tpl.intro}`,
    `┃`,
    ...numbered,
    `┃`,
    ...warningLines,
    ...(link ? [`┃`, `┃ 🔗 رابط الانضمام:`, `┃ ${link}`] : []),
    `╰━━━━━━━━━━━━━━━━━━━━━━╯`,
  ];

  return { ok: true, count: data.items.length, inviteLink: link, text: lines.join("\n") };
}

/**
 * يبني رسالة دعوة المجموعة مرفقة بقوانينها المستقلة في نفس الرسالة.
 * - إذا كانت ميزة إرفاق القوانين مع الرابط مفعّلة ولا توجد قوانين مسجلة -> يرفض إرسال الرابط وحده ولا يخترع قوانين وهمية.
 * - إذا كانت ميزة إرفاق القوانين مع الرابط متوقفة -> يرسل رابط الدعوة نظيفاً بدون قوانين.
 */
export function buildInviteWithRulesMessage(
  targetChatId,
  {
    inviteLink = "",
    groupName = "",
    nickname = "",
    welcomeText = "",
    fallbackRulesText = "",
    overrideRulesText = "",
    scope = null,
  } = {}
) {
  const data = getGroupRules(targetChatId, scope);
  const attachEnabled = isFeatureEnabled("rules_with_invite", { chatId: targetChatId, isGroup: true, bot: scope });
  const link = String(inviteLink || data.inviteLink || "").trim();
  const roleKey = getGroupRole(targetChatId, scope);
  const roleName = roleKey ? GROUP_ROLES[roleKey]?.name : "";
  const displayGroup = groupName || roleName || "";

  if (!attachEnabled) {
    const lines = [
      `╭━━━ ${IDENTITY.botName} ━━━╮`,
      ...(displayGroup ? [`┃ ⛩️ *${displayGroup}*`] : []),
      ...(nickname ? [`┃ 🎭 اللقب المسجّل: *${nickname}*`] : []),
      ...(welcomeText ? [`┃ ${welcomeText}`] : []),
      `┃ 🔗 رابط الانضمام:`,
      `┃ ${link || "غير معيّن"}`,
      `╰━━━━━━━━━━━━━━━━━━━━━━╯`,
    ];
    return {
      ok: true,
      rulesAttached: false,
      missingRules: false,
      inviteLink: link,
      text: lines.join("\n"),
    };
  }

  // استخراج القوانين المسجّلة فعلياً فقط (ممنوع اختراع قوانين وهمية)
  let ruleLines = [];
  if (typeof overrideRulesText === "string" && overrideRulesText.trim()) {
    const parsedOverride = overrideRulesText
      .split(/\r?\n/)
      .map(stripLeadingNumber)
      .filter(Boolean)
      .slice(0, MAX_RULES_COUNT);
    ruleLines = parsedOverride.map((line, i) => `┃ ${formatRuleNumberEmoji(i + 1)} ${line}`);
  } else {
    ruleLines = data.items.map((r) => `┃ ${formatRuleNumberEmoji(r.number)} ${r.text}`);
    if (!ruleLines.length && typeof fallbackRulesText === "string" && fallbackRulesText.trim()) {
      const parsedFallback = fallbackRulesText
        .split(/\r?\n/)
        .map(stripLeadingNumber)
        .filter(Boolean)
        .slice(0, MAX_RULES_COUNT);
      ruleLines = parsedFallback.map((line, i) => `┃ ${formatRuleNumberEmoji(i + 1)} ${line}`);
    }
  }

  if (!ruleLines.length) {
    return {
      ok: false,
      missingRules: true,
      rulesAttached: false,
      targetChatId,
      groupName: displayGroup || targetChatId,
      inviteLink: link,
    };
  }

  const tpl = data.template;
  const warningLines = tpl.footerWarning.split(/\r?\n/).map((l) => `┃ ${l}`);
  const lines = [
    `╭━━━ ${IDENTITY.botName} ━━━╮`,
    `┃ ${tpl.title}`,
    ...(displayGroup ? [`┃ ⛩️ *${displayGroup}*`] : []),
    ...(nickname ? [`┃ 🎭 اللقب المعتمد: *${nickname}*`] : []),
    ...(welcomeText ? [`┃ ${welcomeText}`] : []),
    `┃`,
    `┃ ${tpl.intro}`,
    `┃`,
    ...ruleLines,
    `┃`,
    ...warningLines,
    ...(link ? [`┃`, `┃ 🔗 رابط الانضمام:`, `┃ ${link}`] : []),
    `╰━━━━━━━━━━━━━━━━━━━━━━╯`,
  ];

  return {
    ok: true,
    rulesAttached: true,
    missingRules: false,
    count: ruleLines.length,
    inviteLink: link,
    text: lines.join("\n"),
  };
}

/**
 * ينبّه مالك البوت (والمطور إن اختلفا) عند محاولة إرسال رابط دعوة لمجموعة بدون قوانين مسجّلة.
 */
export async function notifyOwnerMissingRules(
  conn,
  bot,
  targetChatId,
  { groupName = "", requestedBy = "", now = Date.now() } = {}
) {
  const alertKey = `${getScopeKey(bot)}:${targetChatId}`;
  const lastAt = missingRulesAlertCache.get(alertKey) || 0;
  if (now - lastAt < MISSING_RULES_ALERT_COOLDOWN_MS) {
    return { notified: false, throttled: true };
  }

  if (typeof conn?.sendMessage !== "function") {
    return { notified: false, throttled: false };
  }

  const scope = resolveBotScope(bot);
  const ownerInfo = resolveInstanceOwner({ bot, conn });
  const ownerJid = scope.isSubBot
    ? (ownerInfo?.ownerJid || bot?.config?.owners?.[0]?.jid || null)
    : (ownerInfo?.ownerJid || global.db?.settings?.ownerJid || bot?.config?.owners?.[0]?.jid || null);
  const recipients = [];
  if (ownerJid) recipients.push(canonicalJid(ownerJid));
  if (!scope.isSubBot && DEVELOPER?.jid) {
    const devJid = canonicalJid(DEVELOPER.jid);
    if (devJid && !recipients.some((r) => sameId(r, devJid))) recipients.push(devJid);
  }
  const mgmtJids = getAlertManagementGroupJids({
    alertType: "missingRules",
    excludeChatId: targetChatId,
    scope: bot,
  });
  for (const mj of mgmtJids) {
    if (!recipients.includes(mj)) recipients.push(mj);
  }
  if (!recipients.length) return { notified: false, throttled: false };

  const roleKey = getGroupRole(targetChatId, bot);
  const roleLabel = roleKey ? GROUP_ROLES[roleKey]?.name : "";
  const label = groupName || roleLabel || targetChatId;
  const alertText = [
    `╭━━━ 🚨 تنبيه نظام القوانين ━━━╮`,
    `┃ 🔱 ${IDENTITY.botName}`,
    `┃`,
    `┃ ⚠️ جرت محاولة إرسال رابط دعوة لمجموعة *${label}*،`,
    `┃ لكن *لا توجد قوانين مسجّلة* لهذه المجموعة حتى الآن!`,
    `┃`,
    `┃ 🛡️ لم يتم إرسال الرابط منفرداً ولم تُنشأ قوانين وهمية.`,
    ...(requestedBy ? [`┃ 👤 الطلب من: @${canonicalJid(requestedBy).split("@")[0]}`] : []),
    `┃ ➕ أضف القوانين عبر: *.إضافة قانون <نص القانون>*`,
    `╰━━━━━━━━━━━━━━━━━━━━━━╯`,
  ].join("\n");

  let sent = false;
  for (const r of recipients) {
    try {
      await conn.sendMessage(r, {
        text: alertText,
        mentions: requestedBy ? [canonicalJid(requestedBy)] : [],
      });
      sent = true;
    } catch {}
  }

  if (sent) missingRulesAlertCache.set(alertKey, now);
  return { notified: sent, throttled: false, recipients };
}

function pruneInviteDedup(now) {
  for (const [k, exp] of inviteDedupCache.entries()) {
    if (exp <= now) inviteDedupCache.delete(k);
  }
}

/**
 * الدالة المركزية الموحّدة لإرسال رابط دعوة أي مجموعة مرفقاً بقوانينها المستقلة:
 * - تمنع التكرار عند إعادة المحاولة (Dedup).
 * - تمنع إرسال الرابط وحده إذا كانت ميزة إرفاق القوانين مفعّلة دون وجود قوانين مسجّلة، وتنبّه المالك فوراً.
 */
export async function sendGroupInviteWithRules({
  conn,
  bot = null,
  recipientChat,
  targetGroupJid,
  inviteLink = "",
  groupName = "",
  nickname = "",
  welcomeText = "",
  fallbackRulesText = "",
  overrideRulesText = "",
  dedupKey = "",
  quoted = null,
  mentions = [],
  now = Date.now(),
  requestedBy = "",
} = {}) {
  const target = targetGroupJid || recipientChat;
  if (!recipientChat || !target) {
    return { ok: false, error: "تعذّر تحديد المجموعة المستهدفة." };
  }

  let effectiveLink = String(inviteLink || "").trim();
  if (!effectiveLink) {
    effectiveLink = await resolveEffectiveRulesLink(target, conn, { scope: bot });
  }
  if (!effectiveLink) {
    return {
      ok: false,
      noLink: true,
      noticeText: "⚠️ لا يوجد رابط دعوة محفوظ لهذه المجموعة بعد. استخدم *.تعيين رابط المجموعة <الرابط>* أو امنح البوت صلاحية الإشراف.",
    };
  }

  pruneInviteDedup(now);
  const cacheKey = `${getScopeKey(bot)}::${canonicalJid(recipientChat) || recipientChat}::${target}::${dedupKey || effectiveLink}`;
  if (inviteDedupCache.has(cacheKey)) {
    return { ok: true, deduplicated: true, inviteLink: effectiveLink };
  }

  let resolvedGroupName = groupName;
  if (!resolvedGroupName) {
    const roleKey = getGroupRole(target, bot);
    if (roleKey) resolvedGroupName = GROUP_ROLES[roleKey]?.name || "";
    else if (typeof conn?.groupMetadata === "function") {
      try {
        const meta = await conn.groupMetadata(target);
        resolvedGroupName = meta?.subject || "";
      } catch {}
    }
  }

  // داخل الجروبات: يُرسل الرابط وحده بدون قوانين حسب طلب صاحب البوت.
  if (String(recipientChat || "").endsWith("@g.us")) {
    if (typeof conn?.sendMessage !== "function") {
      return { ok: false, error: "وسيلة الإرسال غير متاحة حالياً." };
    }
    const groupInviteText = getTemplateText(bot, "group_invite", {
      group: resolvedGroupName || "المجموعة",
      link: effectiveLink,
    });
    let privateRulesText = "";
    try {
      const builtPrivate = buildInviteWithRulesMessage(target, {
        inviteLink: effectiveLink,
        groupName: resolvedGroupName,
        nickname,
        welcomeText,
        fallbackRulesText,
        overrideRulesText,
        scope: bot,
      });
      if (builtPrivate?.ok && builtPrivate.rulesAttached) privateRulesText = builtPrivate.text;
    } catch {}
    const groupMentions = mentions?.length ? [...new Set(mentions.filter(Boolean))] : [];
    try {
      const attachEnabled = isFeatureEnabled("rules_with_invite", { chatId: target, isGroup: true, bot });
      const rulesData = getGroupRules(target, bot);
      const hasOverride = typeof overrideRulesText === "string" && overrideRulesText.trim();
      const hasFallback = typeof fallbackRulesText === "string" && fallbackRulesText.trim();
      if (attachEnabled && !rulesData?.items?.length && !hasOverride && !hasFallback) {
        await notifyOwnerMissingRules(conn, bot, target, {
          groupName: resolvedGroupName,
          requestedBy,
          now,
        });
      }
    } catch {}
    inviteDedupCache.set(cacheKey, now + INVITE_DEDUP_TTL_MS);
    try {
      await conn.sendMessage(
        recipientChat,
        {
          text: groupInviteText,
          ...(groupMentions.length ? { mentions: groupMentions } : {}),
        },
        quoted ? { quoted } : {}
      );
    } catch (err) {
      inviteDedupCache.delete(cacheKey);
      throw err;
    }
    return {
      ok: true,
      deduplicated: false,
      rulesAttached: false,
      inviteLink: effectiveLink,
      text: groupInviteText,
      privateText: privateRulesText,
    };
  }

  const built = buildInviteWithRulesMessage(target, {
    inviteLink: effectiveLink,
    groupName: resolvedGroupName,
    nickname,
    welcomeText,
    fallbackRulesText,
    overrideRulesText,
    scope: bot,
  });

  if (built.missingRules) {
    const alert = await notifyOwnerMissingRules(conn, bot, target, {
      groupName: resolvedGroupName,
      requestedBy,
      now,
    });
    return {
      ok: false,
      blockedNoRules: true,
      ownerNotified: alert.notified,
      throttledAlert: alert.throttled,
      noticeText:
        "⚠️ لا توجد قوانين مسجّلة لهذه المجموعة بعد، ولأن ميزة *إرفاق القوانين مع الرابط* مفعّلة لم يُرسل الرابط منفرداً.\n📩 تم إرسال تنبيه إلى مالك البوت لإضافة القوانين أولاً عبر *.إضافة قانون <نص القانون>*.",
    };
  }

  if (typeof conn?.sendMessage !== "function") {
    return { ok: false, error: "وسيلة الإرسال غير متاحة حالياً." };
  }

  // حجز مفتاح منع التكرار قبل الإرسال لمنع التكرار المتزامن أثناء إعادة المحاولة
  inviteDedupCache.set(cacheKey, now + INVITE_DEDUP_TTL_MS);
  try {
    await conn.sendMessage(
      recipientChat,
      {
        text: built.text,
        ...(mentions?.length ? { mentions: [...new Set(mentions.filter(Boolean))] } : {}),
      },
      quoted ? { quoted } : {}
    );
  } catch (err) {
    inviteDedupCache.delete(cacheKey);
    throw err;
  }

  return {
    ok: true,
    deduplicated: false,
    rulesAttached: built.rulesAttached,
    inviteLink: effectiveLink,
    text: built.text,
  };
}

export default {
  DEFAULT_INVITE_TEMPLATE,
  validGroupInviteLink,
  formatRuleNumberEmoji,
  resolveRoleKey,
  resolveRulesTargetGroup,
  extractOptionalRolePrefix,
  checkRulesAdminPermission,
  getInviteTemplate,
  updateInviteTemplate,
  resetInviteTemplate,
  getGroupInviteLink,
  setGroupInviteLink,
  getGroupRules,
  addGroupRule,
  editGroupRule,
  deleteGroupRule,
  reorderGroupRule,
  setFullGroupRules,
  clearGroupRules,
  setRulesInviteLink,
  clearRulesInviteLink,
  resolveEffectiveRulesLink,
  formatRulesNumberedList,
  formatGroupRulesMessage,
  buildInviteWithRulesMessage,
  notifyOwnerMissingRules,
  sendGroupInviteWithRules,
  clearRulesRuntimeState,
};
