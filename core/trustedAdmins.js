/**
 * 🔱 MUSASHI BOT · core/trustedAdmins.js
 * نظام إدارة المشرفين المعتمدين وحماية الإشراف:
 * - تسجيل وحذف وعرض وفحص حالة المشرفين المعتمدين لكل مجموعة مع حفظ اسم المضيف وتاريخ/وقت الإضافة.
 * - منع تسجيل نفس الشخص مرتين (بالرقم أو JID أو LID).
 * - حماية صارمة للمالك والمطور والحسابات المحمية والبوت ومنشئ المجموعة (superadmin).
 * - اكتشاف المشرفين غير المسجلين والترقيات غير المعتمدة وإبلاغ المالك وسحب الإشراف تلقائياً ضمن صلاحيات واتساب الفعلية.
 */
import { isInstanceOwner, isDeveloper, resolveInstanceOwner, normalizeJid } from "./config.js";
import { isFeatureEnabled } from "./features.js";
import { recordSecurityEvent } from "./securityLog.js";
import { logAdminAction } from "./auditLog.js";
import { getScopedGroup, getScopedGroupsMap, resolveBotScope, isUnscopedSubBot, getScopeKey } from "./botScope.js";
import { getAlertManagementGroupJids } from "./groupRoles.js";
import { IDENTITY, DEVELOPER } from "./theme.js";

const PASSIVE_ALERT_COOLDOWN_MS = 10 * 60 * 1000;
const SWEEPER_INTERVAL_MS = 5 * 60 * 1000;
const passiveAlertTracker = new Map();
const sweeperTimers = new Map();

function resolveUserDisplayInfo(chatId, jid, extraName = "", scope = null) {
  const clean = cleanUserJid(jid);
  const phone = extractPhoneDigits(clean) || String(clean).split("@")[0] || "غير معروف";
  const grp = chatId ? getScopedGroup(chatId, scope, { create: false }) : null;
  const nick =
    grp?.nicknames?.[clean]?.nickname ||
    (typeof grp?.nicknames?.[clean] === "string" ? grp.nicknames[clean] : "") ||
    grp?.receptionMembers?.[clean]?.nickname ||
    grp?.linkedReceptionMembers?.[clean]?.nickname ||
    "";
  const dbName = global.db?.users?.[clean]?.name || global.db?.users?.[clean]?.pushName || "";
  const name = String(extraName || nick || dbName || "").trim() || phone;
  return { jid: clean, phone, name };
}

export function cleanUserJid(input) {
  if (!input) return "";
  const raw = String(input).trim();
  if (!raw) return "";
  if (raw.endsWith("@lid")) return raw.replace(/:\d+(?=@)/u, "");
  const norm = normalizeJid(raw);
  if (norm?.jid) return norm.jid;
  const digits = raw.split(":")[0].split("@")[0].replace(/\D/g, "");
  return digits.length >= 7 ? `${digits}@s.whatsapp.net` : raw.replace(/:\d+(?=@)/u, "");
}

export function extractPhoneDigits(input) {
  if (!input) return "";
  const raw = String(input).trim().split(":")[0].split("@")[0];
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 7 ? digits : "";
}

function sameIdentity(a, b, extraA = [], extraB = []) {
  const listA = [a, ...extraA].filter(Boolean);
  const listB = [b, ...extraB].filter(Boolean);
  for (const x of listA) {
    const cx = cleanUserJid(x);
    const dx = extractPhoneDigits(x);
    for (const y of listB) {
      const cy = cleanUserJid(y);
      const dy = extractPhoneDigits(y);
      if (cx && cy && cx === cy) return true;
      if (dx && dy && dx === dy) return true;
    }
  }
  return false;
}

function ensureGroupBucket(chatId, scope = null) {
  const group = getScopedGroup(chatId, scope, { create: true }) || {};
  if (!group.trustedAdmins || typeof group.trustedAdmins !== "object" || Array.isArray(group.trustedAdmins)) {
    group.trustedAdmins = {};
  }
  if (!Array.isArray(group.trustedAdminLogs)) {
    group.trustedAdminLogs = [];
  }
  // ترحيل آمن غير مدمّر لقائمة authorizedPromoters القديمة إن وجدت
  if (Array.isArray(group.authorizedPromoters) && group.authorizedPromoters.length) {
    for (const legacyJid of group.authorizedPromoters) {
      const jid = cleanUserJid(legacyJid);
      if (!jid || group.trustedAdmins[jid]) continue;
      group.trustedAdmins[jid] = {
        jid,
        lid: jid.endsWith("@lid") ? jid : null,
        phone: extractPhoneDigits(jid),
        name: jid.split("@")[0],
        addedBy: "system:migrated",
        addedByName: "ترحيل تلقائي",
        addedAt: Date.now(),
      };
    }
  }
  return group;
}

export function appendTrustedAdminLog(
  chatId,
  {
    type,
    actor = "",
    actorName = "",
    actorPhone = "",
    actorTrusted = null,
    target = "",
    targetName = "",
    targetPhone = "",
    detail = "",
    action = "",
    at = Date.now(),
    bot = null,
    scope = null,
  } = {}
) {
  if (!chatId) return null;
  const group = ensureGroupBucket(chatId, scope || bot);
  const entry = {
    at,
    type: String(type || "event"),
    actor: cleanUserJid(actor) || String(actor || ""),
    ...(actorName ? { actorName: String(actorName) } : {}),
    ...(actorPhone ? { actorPhone: String(actorPhone) } : {}),
    ...(actorTrusted !== null && actorTrusted !== undefined ? { actorTrusted: Boolean(actorTrusted) } : {}),
    target: cleanUserJid(target) || String(target || ""),
    ...(targetName ? { targetName: String(targetName) } : {}),
    ...(targetPhone ? { targetPhone: String(targetPhone) } : {}),
    detail: String(detail || ""),
    action: String(action || ""),
  };
  group.trustedAdminLogs.push(entry);
  if (group.trustedAdminLogs.length > 100) {
    group.trustedAdminLogs.splice(0, group.trustedAdminLogs.length - 100);
  }
  global.db?.touch?.();
  return entry;
}

export function getTrustedAdminLogs(chatId, limit = 15, scope = null) {
  if (!chatId) return [];
  const group = ensureGroupBucket(chatId, scope);
  return group.trustedAdminLogs.slice(-Math.max(1, limit)).reverse();
}

export function isProtectedAccount(jid, { bot = null, conn = null, chatId = null, participant = null } = {}) {
  if (!jid && !participant) return false;
  const candidateList = [
    jid,
    participant?.id,
    participant?.jid,
    participant?.phoneNumber,
    participant?.lid,
  ].filter(Boolean);

  // 1) المالك والمطور
  for (const cand of candidateList) {
    if (isInstanceOwner(cand, { bot, conn })) return true;
    if (isDeveloper(cand)) return true;
  }

  // 2) البوت نفسه
  const botIds = [conn?.user?.id, conn?.user?.lid, bot?.sock?.user?.id, bot?.sock?.user?.lid].filter(Boolean);
  for (const cand of candidateList) {
    if (botIds.some((bid) => sameIdentity(cand, bid))) return true;
  }

  // 3) المطور وملاك النسخة الإضافيون
  const ownerIds = [
    DEVELOPER?.jid,
    DEVELOPER?.lid,
    global.db?.settings?.ownerJid,
    global.db?.settings?.ownerLid,
    ...(Array.isArray(global.db?.settings?.owners) ? global.db.settings.owners.flatMap((o) => [o?.jid, o?.lid]) : []),
    ...(Array.isArray(bot?.config?.owners) ? bot.config.owners.flatMap((o) => [o?.jid, o?.lid]) : []),
  ].filter(Boolean);

  for (const cand of candidateList) {
    if (ownerIds.some((oid) => sameIdentity(cand, oid))) return true;
  }

  // 4) قائمة الحسابات المحمية المخصصة في المجموعة
  if (chatId) {
    const grp = getScopedGroup(chatId, bot, { create: false });
    const protectedList = Array.isArray(grp?.protectedAdmins) ? grp.protectedAdmins : [];
    for (const cand of candidateList) {
      if (protectedList.some((pid) => sameIdentity(cand, pid))) return true;
    }
  }

  return false;
}

export function findTrustedAdminEntry(chatId, targetJid, extraAliases = [], scope = null) {
  if (!chatId || !targetJid) return null;
  const group = ensureGroupBucket(chatId, scope);
  for (const [key, entry] of Object.entries(group.trustedAdmins)) {
    if (!entry) continue;
    if (sameIdentity(targetJid, entry.jid || key, extraAliases, [entry.lid, entry.phone])) {
      return { key, entry };
    }
  }
  return null;
}

export function isTrustedAdmin(chatId, targetJid, { bot = null, conn = null, extraAliases = [] } = {}) {
  if (!targetJid) return false;
  if (isProtectedAccount(targetJid, { bot, conn, chatId })) return true;
  return Boolean(findTrustedAdminEntry(chatId, targetJid, extraAliases, bot));
}

export function registerTrustedAdmin(chatId, {
  targetJid,
  targetLid = null,
  targetName = "",
  addedBy,
  addedByName = "",
  now = Date.now(),
  bot = null,
  scope = null,
} = {}) {
  if (!chatId) return { ok: false, error: "معرّف المجموعة غير صالح." };
  const jid = cleanUserJid(targetJid);
  if (!jid) return { ok: false, error: "تعذّر تحديد العضو المطلوب تسجيله." };

  const activeScope = scope || bot;
  const group = ensureGroupBucket(chatId, activeScope);
  const existing = findTrustedAdminEntry(chatId, jid, [targetLid].filter(Boolean), activeScope);
  if (existing) {
    return {
      ok: false,
      duplicate: true,
      entry: existing.entry,
      error: `⚠️ العضو @${existing.entry.phone || existing.entry.jid.split("@")[0]} مسجّل بالفعل في قائمة المشرفين المعتمدين.`,
    };
  }

  const phone = extractPhoneDigits(jid) || jid.split("@")[0];
  const entry = {
    jid,
    lid: targetLid ? cleanUserJid(targetLid) : (jid.endsWith("@lid") ? jid : null),
    phone,
    name: String(targetName || phone).trim().slice(0, 60),
    addedBy: cleanUserJid(addedBy) || "unknown",
    addedByName: String(addedByName || (addedBy ? cleanUserJid(addedBy).split("@")[0] : "المالك")).trim().slice(0, 60),
    addedAt: now,
  };

  group.trustedAdmins[jid] = entry;
  global.db?.touch?.();
  try { global.db?.flushSync?.(); } catch {}
  logAdminAction(entry.addedBy, "register_trusted_admin", jid, { phone, addedAt: now }, chatId);
  recordSecurityEvent({
    chatId,
    sender: entry.addedBy,
    type: "trusted_admin_added",
    reason: `تسجيل المشرف المعتمد @${phone}`,
    action: "register",
  });
  appendTrustedAdminLog(chatId, {
    type: "register",
    actor: entry.addedBy,
    target: jid,
    detail: `اعتماد @${phone}`,
    action: "register",
    at: now,
    scope: activeScope,
  });
  return { ok: true, entry };
}

export function removeTrustedAdmin(chatId, targetJid, { actorJid = "", bot = null, conn = null, scope = null } = {}) {
  if (!chatId) return { ok: false, error: "معرّف المجموعة غير صالح." };
  const jid = cleanUserJid(targetJid);
  if (!jid) return { ok: false, error: "تعذّر تحديد المشرف المطلوب حذفه." };

  const activeScope = scope || bot;
  if (isProtectedAccount(jid, { bot: activeScope, conn, chatId })) {
    return { ok: false, protected: true, error: "⛔ لا يمكن حذف المالك أو المطور أو الحسابات المحمية." };
  }

  const group = ensureGroupBucket(chatId, activeScope);
  const found = findTrustedAdminEntry(chatId, jid, [], activeScope);
  if (!found) {
    return { ok: false, notFound: true, error: "❌ هذا العضو غير موجود في قائمة المشرفين المعتمدين." };
  }

  delete group.trustedAdmins[found.key];
  global.db?.touch?.();
  try { global.db?.flushSync?.(); } catch {}
  logAdminAction(cleanUserJid(actorJid) || "owner", "remove_trusted_admin", found.entry.jid, {}, chatId);
  recordSecurityEvent({
    chatId,
    sender: cleanUserJid(actorJid),
    type: "trusted_admin_removed",
    reason: `حذف المشرف المعتمد @${found.entry.phone || found.entry.jid.split("@")[0]}`,
    action: "remove",
  });
  appendTrustedAdminLog(chatId, {
    type: "remove",
    actor: actorJid,
    target: found.entry.jid,
    detail: `إزالة اعتماد @${found.entry.phone}`,
    action: "remove",
    scope: activeScope,
  });
  return { ok: true, removed: found.entry };
}

export function listTrustedAdmins(chatId, scope = null) {
  if (!chatId) return [];
  const group = ensureGroupBucket(chatId, scope);
  return Object.values(group.trustedAdmins)
    .filter(Boolean)
    .sort((a, b) => Number(a.addedAt || 0) - Number(b.addedAt || 0));
}

export function getTrustedAdminStatus(chatId, targetJid, { bot = null, conn = null, extraAliases = [] } = {}) {
  const jid = cleanUserJid(targetJid);
  if (!jid) return { status: "invalid", registered: false, protected: false, entry: null };
  if (isProtectedAccount(jid, { bot, conn, chatId })) {
    return { status: "protected", registered: true, protected: true, entry: null, jid };
  }
  const found = findTrustedAdminEntry(chatId, jid, extraAliases, bot);
  if (found) {
    return { status: "registered", registered: true, protected: false, entry: found.entry, jid: found.entry.jid };
  }
  return { status: "unregistered", registered: false, protected: false, entry: null, jid };
}

/**
 * يتحقق مما إذا كان المرسل مخوّلاً بتنفيذ أوامر الإدارة في المجموعة.
 */
export function isAuthorizedForAdminCommand(m, { bot = null, conn = null } = {}) {
  if (!m?.sender) return { allowed: false, reason: "no_sender" };
  if (m.isOwner || isProtectedAccount(m.sender, { bot, conn, chatId: m.chat })) {
    return { allowed: true, reason: "owner_or_protected" };
  }
  if (!m.isGroup) return { allowed: false, reason: "not_group" };
  if (!m.isAdmin) return { allowed: false, reason: "not_whatsapp_admin" };

  const strict = isFeatureEnabled("strict_trusted_admins", { chatId: m.chat, isGroup: true, bot });
  const guard = isFeatureEnabled("admin_guard", { chatId: m.chat, isGroup: true, bot });
  if (!strict && !guard) {
    return { allowed: true, reason: "whatsapp_admin" };
  }

  const trusted = isTrustedAdmin(m.chat, m.sender, {
    bot,
    conn,
    extraAliases: [m.key?.participant, m.key?.participantAlt].filter(Boolean),
  });
  if (trusted) return { allowed: true, reason: "trusted_admin" };
  return { allowed: false, reason: "unregistered_admin" };
}

function resolveOwnerAlertTarget({ bot = null, conn = null } = {}) {
  const resolved = resolveInstanceOwner({ bot, conn });
  const scope = resolveBotScope(bot);
  if (scope.isSubBot) {
    return resolved?.ownerJid || bot?.config?.owners?.[0]?.jid || null;
  }
  return resolved?.ownerJid || global.db?.settings?.ownerJid || bot?.config?.owners?.[0]?.jid || null;
}

export function formatArabicDateTime(ts) {
  if (!ts) return "غير محدد";
  try {
    return new Date(ts).toLocaleString("ar-EG", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return new Date(ts).toISOString();
  }
}

async function notifyOwner(conn, bot, text, mentions = [], { sourceChatId = "" } = {}) {
  if (typeof conn?.sendMessage !== "function") return false;
  const scope = resolveBotScope(bot);
  const ownerJid = resolveOwnerAlertTarget({ bot, conn });
  const recipients = [];
  if (ownerJid) recipients.push(cleanUserJid(ownerJid));
  if (!scope.isSubBot && DEVELOPER?.jid) {
    const devClean = cleanUserJid(DEVELOPER.jid);
    if (devClean && !recipients.some((r) => sameIdentity(r, devClean))) {
      recipients.push(devClean);
    }
  }
  const mgmtJids = getAlertManagementGroupJids({
    alertType: "trustedAdmins",
    excludeChatId: sourceChatId,
    scope: bot,
  });
  for (const mj of mgmtJids) {
    if (!recipients.includes(mj)) recipients.push(mj);
  }
  if (!recipients.length) return false;
  let sentAny = false;
  for (const target of recipients) {
    try {
      await conn.sendMessage(target, {
        text,
        mentions: [...new Set(mentions.filter(Boolean))],
      });
      sentAny = true;
    } catch (err) {
      console.error("[MUSASHI][trustedAdmins] Alert failed:", err?.message || err);
    }
  }
  return sentAny;
}

async function checkBotIsGroupAdmin(conn, chatId) {
  if (typeof conn?.groupMetadata !== "function") return { isBotAdmin: false, metadata: null };
  try {
    const metadata = await conn.groupMetadata(chatId);
    const participants = Array.isArray(metadata?.participants) ? metadata.participants : [];
    const botIds = [conn?.user?.id, conn?.user?.lid].filter(Boolean);
    const self = participants.find((p) =>
      botIds.some((bid) => sameIdentity(bid, p?.id, [], [p?.jid, p?.phoneNumber, p?.lid]))
    );
    const isBotAdmin = Boolean(self && (self.admin === "admin" || self.admin === "superadmin"));
    return { isBotAdmin, metadata };
  } catch {
    return { isBotAdmin: false, metadata: null };
  }
}

/**
 * يعالج حدث ترقية عضو إلى مشرف (group-participants.update -> promote).
 * إذا قام مشرف بترقية شخص غير مسجّل في المشرفين المعتمدين، يُسجّل الحدث ويُبلّغ المالك باسم المرقّي والمرقّى،
 * ويسحب إشراف الشخص غير المعتمد إذا كانت صلاحيات البوت تسمح بذلك (دون سحب المالك أو المطور أو الحسابات المحمية).
 */
export async function handleUnauthorizedPromotion(ctx, event) {
  const chatId = event?.chat || event?.id;
  if (!chatId || isUnscopedSubBot(ctx)) return { handled: false, actions: [] };

  const conn = ctx?.sock || ctx?.conn;
  const bot = ctx?.bot || ctx;
  const guardOn = isFeatureEnabled("admin_guard", { chatId, isGroup: true, bot });
  if (!guardOn) return { handled: false, actions: [] };

  const promoterRaw = event?.author || null;
  const promoter = cleanUserJid(promoterRaw);

  // إذا كان المالك أو المطور هو من نفّذ الترقية فلا نعارضه
  if (promoter && isProtectedAccount(promoter, { bot, conn, chatId })) {
    return { handled: false, reason: "promoted_by_owner_or_protected", actions: [] };
  }

  const rawParticipants = Array.isArray(event?.participants) ? event.participants : [];
  const { isBotAdmin, metadata } = await checkBotIsGroupAdmin(conn, chatId);
  const groupName = event?.subject || metadata?.subject || chatId;
  const liveParticipants = Array.isArray(metadata?.participants) ? metadata.participants : [];

  const actions = [];

  for (const item of rawParticipants) {
    const targetRaw = typeof item === "string" ? item : (item?.phoneNumber || item?.id || item?.jid);
    const target = cleanUserJid(targetRaw);
    if (!target) continue;

    const aliases = typeof item === "object"
      ? [item?.id, item?.jid, item?.phoneNumber, item?.lid].filter(Boolean)
      : [targetRaw];

    // لا نسحب أبداً المالك أو المطور أو البوت أو الحسابات المحمية أو المشرف المسجّل
    if (isProtectedAccount(target, { bot, conn, chatId }) || isTrustedAdmin(chatId, target, { bot, conn, extraAliases: aliases })) {
      continue;
    }

    const liveP = liveParticipants.find((p) =>
      sameIdentity(target, p?.id, aliases, [p?.jid, p?.phoneNumber, p?.lid])
    );
    const isCreator = liveP?.admin === "superadmin";

    let demoteStatus = "لم يُسحب (البوت ليس مشرفاً في المجموعة)";
    let demoted = false;

    if (isCreator) {
      demoteStatus = "تعذّر السحب (منشئ المجموعة superadmin محمي على مستوى منصة واتساب)";
    } else if (isBotAdmin && typeof conn?.groupParticipantsUpdate === "function") {
      try {
        await conn.groupParticipantsUpdate(chatId, [target], "demote");
        demoted = true;
        demoteStatus = "✅ تم سحب الإشراف تلقائياً من الشخص غير المعتمد";
      } catch (err) {
        demoteStatus = `⚠️ تعذّر سحب الإشراف من واتساب (${err?.message || "صلاحيات غير كافية"})`;
      }
    }

    const promoterInfo = promoter ? resolveUserDisplayInfo(chatId, promoter, "", bot) : null;
    const promoterIsTrusted = promoter ? isTrustedAdmin(chatId, promoter, { bot, conn }) : false;
    const targetInfo = resolveUserDisplayInfo(chatId, target, "", bot);

    recordSecurityEvent({
      chatId,
      sender: promoter || target,
      type: "unauthorized_promote",
      reason: `ترقية غير معتمدة: ${promoterInfo ? `${promoterInfo.name} (@${promoterInfo.phone})` : "غير معروف"} رقّى ${targetInfo.name} (@${targetInfo.phone})`,
      action: demoted ? "auto_demote" : "alert_only",
    });
    appendTrustedAdminLog(chatId, {
      type: "unauthorized_promote",
      actor: promoter || "unknown",
      actorName: promoterInfo?.name || "غير متاح",
      actorPhone: promoterInfo?.phone || "",
      actorTrusted: promoterIsTrusted,
      target,
      targetName: targetInfo.name,
      targetPhone: targetInfo.phone,
      detail: `ترقية غير معتمدة لـ @${targetInfo.phone} بواسطة ${promoterInfo ? `@${promoterInfo.phone} (${promoterInfo.name})` : "غير متاح"}`,
      action: demoted ? "auto_demote" : "alert_only",
      scope: bot,
    });

    const promoterLine = promoterInfo
      ? `@${promoterInfo.phone} (${promoterInfo.name}) — *${promoterIsTrusted ? "مشرف معتمد" : "غير مسجّل كمعتمد"}*\n┃ 🆔 معرّف المرقّي: \`${promoterInfo.jid}\``
      : "غير متاح من واتساب";

    const alertText = [
      `╭─━─┈─┈─⟞ 🚨 تنبيه أمني ⟝─┈─┈─━─╮`,
      `┃ 🔱 ${IDENTITY.botName} — حماية الإشراف`,
      `╰─━─┈─┈─⟞ 🟣 ⟝─┈─┈─━─╯`,
      `┃ ⚠️ تم رصد *ترقية إشراف غير معتمدة*!`,
      `┃`,
      `┃ 📍 المجموعة: *${groupName}*`,
      `┃ 👤 من قام بالترقية: ${promoterLine}`,
      `┃ 🎯 الشخص الذي تمت ترقيته: @${targetInfo.phone} (${targetInfo.name})`,
      `┃ 🕒 الوقت: ${formatArabicDateTime(Date.now())}`,
      `┃ 🛡️ الإجراء: ${demoteStatus}`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n");

    const ownerNotified = await notifyOwner(conn, bot, alertText, [promoter, target].filter(Boolean), { sourceChatId: chatId });
    actions.push({
      promoter: promoter || null,
      promoterInfo,
      promoterIsTrusted,
      promoted: target,
      targetInfo,
      demoted,
      demoteStatus,
      ownerNotified,
    });
  }

  return { handled: actions.length > 0, actions };
}

/**
 * يفحص جميع مشرفي المجموعة الفعليين ويكتشف أي مشرف غير مسجّل في قائمة المشرفين المعتمدين،
 * يبلّغ المالك، ويسحب إشرافه تلقائياً إن سمحت صلاحيات واتساب والبوت (دون لمس المالك/المطور/المنشئ).
 */
export async function scanAndEnforceUnregisteredAdmins(ctx, chatId, {
  autoDemote = true,
  notifyOwnerFlag = true,
} = {}) {
  const conn = ctx?.sock || ctx?.conn;
  const bot = ctx?.bot || ctx;
  if (!chatId || typeof conn?.groupMetadata !== "function") {
    return { ok: false, error: "تعذّر قراءة بيانات مشرفي المجموعة حالياً." };
  }

  let metadata;
  try {
    metadata = await conn.groupMetadata(chatId);
  } catch (err) {
    return { ok: false, error: `تعذّر جلب أعضاء المجموعة: ${err?.message || "خطأ اتصال"}` };
  }

  const participants = Array.isArray(metadata?.participants) ? metadata.participants : [];
  const botIds = [conn?.user?.id, conn?.user?.lid].filter(Boolean);
  const selfP = participants.find((p) =>
    botIds.some((bid) => sameIdentity(bid, p?.id, [], [p?.jid, p?.phoneNumber, p?.lid]))
  );
  const isBotAdmin = Boolean(selfP && (selfP.admin === "admin" || selfP.admin === "superadmin"));
  const groupName = metadata?.subject || chatId;

  const unregistered = [];
  const demoted = [];
  const skipped = [];

  for (const p of participants) {
    if (p?.admin !== "admin" && p?.admin !== "superadmin") continue;
    const jid = cleanUserJid(p?.phoneNumber || p?.id || p?.jid);
    if (!jid) continue;
    const aliases = [p?.id, p?.jid, p?.phoneNumber, p?.lid].filter(Boolean);

    if (isProtectedAccount(jid, { bot, conn, chatId, participant: p })) continue;
    if (isTrustedAdmin(chatId, jid, { bot, conn, extraAliases: aliases })) continue;

    const item = {
      jid,
      phone: extractPhoneDigits(jid) || jid.split("@")[0],
      isCreator: p.admin === "superadmin",
      demoted: false,
      reason: "",
    };

    if (item.isCreator) {
      item.reason = "منشئ المجموعة (واتساب لا يسمح بسحب إشراف المنشئ)";
      skipped.push(item);
    } else if (autoDemote && isBotAdmin && typeof conn?.groupParticipantsUpdate === "function") {
      try {
        await conn.groupParticipantsUpdate(chatId, [jid], "demote");
        item.demoted = true;
        item.reason = "تم سحب الإشراف تلقائياً";
        demoted.push(item);
      } catch (err) {
        item.reason = `تعذّر السحب (${err?.message || "رفض من واتساب"})`;
        skipped.push(item);
      }
    } else if (!isBotAdmin) {
      item.reason = "البوت ليس مشرفاً في المجموعة";
      skipped.push(item);
    } else {
      item.reason = "رصد فقط (السحب التلقائي معطّل)";
      skipped.push(item);
    }

    unregistered.push(item);
    recordSecurityEvent({
      chatId,
      sender: jid,
      type: "unregistered_admin_detected",
      reason: `مشرف غير مسجّل @${item.phone} — ${item.reason}`,
      action: item.demoted ? "auto_demote" : "alert",
    });
  }

  let ownerNotified = false;
  if (notifyOwnerFlag && unregistered.length > 0) {
    const lines = unregistered.map(
      (u, idx) => `┃ ${idx + 1}. @${u.phone} — ${u.demoted ? "✅ تم السحب" : `⚠️ ${u.reason}`}`
    );
    const alertText = [
      `╭─━─┈─┈─⟞ 🛡️ تقرير تدقيق المشرفين ⟝─┈─┈─━─╮`,
      `┃ 📍 المجموعة: *${groupName}*`,
      `┃ 🚨 تم اكتشاف *${unregistered.length}* مشرف غير مسجّل:`,
      ...lines,
      `┃ 🕒 الوقت: ${formatArabicDateTime(Date.now())}`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n");
    ownerNotified = await notifyOwner(conn, bot, alertText, unregistered.map((u) => u.jid), { sourceChatId: chatId });
  }

  return {
    ok: true,
    groupName,
    isBotAdmin,
    unregistered,
    demoted,
    skipped,
    ownerNotified,
  };
}

/**
 * كشف سلبي عند تفاعل مشرف واتساب غير مسجّل أثناء تفعيل حماية المشرفين المعتمدين (مع تبريد لمنع إغراق المالك).
 */
export async function detectUnregisteredAdminOnActivity(m, { conn, bot }) {
  if (!m?.isGroup || !m?.isAdmin || !m?.sender || isUnscopedSubBot(bot)) return { detected: false };
  if (!isFeatureEnabled("admin_guard", { chatId: m.chat, isGroup: true, bot })) return { detected: false };

  const aliases = [m.key?.participant, m.key?.participantAlt].filter(Boolean);
  if (isProtectedAccount(m.sender, { bot, conn, chatId: m.chat })) return { detected: false };
  if (isTrustedAdmin(m.chat, m.sender, { bot, conn, extraAliases: aliases })) return { detected: false };

  const trackKey = `${getScopeKey(bot)}:${m.chat}:${cleanUserJid(m.sender)}`;
  const lastAt = passiveAlertTracker.get(trackKey) || 0;
  const now = Date.now();
  if (now - lastAt < PASSIVE_ALERT_COOLDOWN_MS) {
    return { detected: true, throttled: true };
  }
  passiveAlertTracker.set(trackKey, now);

  const { isBotAdmin, metadata } = await checkBotIsGroupAdmin(conn, m.chat);
  const target = cleanUserJid(m.sender);
  const liveP = (metadata?.participants || []).find((p) =>
    sameIdentity(target, p?.id, aliases, [p?.jid, p?.phoneNumber, p?.lid])
  );
  const isCreator = liveP?.admin === "superadmin";

  let demoted = false;
  let statusText = "البوت ليس مشرفاً — تعذّر سحب الإشراف تلقائياً";
  if (isCreator) {
    statusText = "منشئ المجموعة (واتساب لا يسمح بسحب إشراف المنشئ)";
  } else if (isBotAdmin && typeof conn?.groupParticipantsUpdate === "function") {
    try {
      await conn.groupParticipantsUpdate(m.chat, [target], "demote");
      demoted = true;
      statusText = "✅ تم سحب الإشراف تلقائياً";
    } catch (err) {
      statusText = `⚠️ تعذّر سحب الإشراف (${err?.message || "رفض من واتساب"})`;
    }
  }

  recordSecurityEvent({
    chatId: m.chat,
    sender: target,
    type: "unregistered_admin_detected",
    reason: `مشرف غير معتمد @${target.split("@")[0]} — ${statusText}`,
    action: demoted ? "auto_demote" : "alert",
  });

  const ownerNotified = await notifyOwner(
    conn,
    bot,
    [
      `╭─━─┈─┈─⟞ 🚨 مشرف غير مسجّل ⟝─┈─┈─━─╮`,
      `┃ 📍 المجموعة: *${metadata?.subject || m.chat}*`,
      `┃ 👤 المشرف غير المعتمد: @${target.split("@")[0]}`,
      `┃ 🛡️ الإجراء: ${statusText}`,
      `┃ 🕒 الوقت: ${formatArabicDateTime(now)}`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n"),
    [target],
    { sourceChatId: m.chat }
  );

  return { detected: true, demoted, statusText, ownerNotified };
}

/**
 * يفحص دورياً جميع المجموعات التي فعّلت حماية الإشراف (admin_guard) داخل نطاق هذا البوت فقط.
 */
export async function sweepUnregisteredAdminsAcrossGroups(ctx) {
  const bot = ctx?.bot || ctx;
  if (isUnscopedSubBot(bot)) return [];
  const groups = getScopedGroupsMap(bot);
  const results = [];
  for (const chatId of Object.keys(groups)) {
    if (!String(chatId).endsWith("@g.us")) continue;
    if (!isFeatureEnabled("admin_guard", { chatId, isGroup: true, bot })) continue;
    try {
      const res = await scanAndEnforceUnregisteredAdmins(ctx, chatId, {
        autoDemote: true,
        notifyOwnerFlag: true,
      });
      if (res?.ok && res.unregistered?.length) {
        results.push({ chatId, ...res });
      }
    } catch {}
  }
  return results;
}

export function startTrustedAdminSweeper(sock, bot) {
  const key = getScopeKey(bot);
  if (sweeperTimers.has(key)) return false;
  const timer = setInterval(() => {
    void sweepUnregisteredAdminsAcrossGroups({ sock, bot }).catch(() => {});
  }, SWEEPER_INTERVAL_MS);
  timer.unref?.();
  sweeperTimers.set(key, timer);
  return true;
}

export function stopTrustedAdminSweeper(bot = null) {
  if (bot) {
    const key = getScopeKey(bot);
    const t = sweeperTimers.get(key);
    if (t) {
      clearInterval(t);
      sweeperTimers.delete(key);
    }
    return;
  }
  for (const t of sweeperTimers.values()) clearInterval(t);
  sweeperTimers.clear();
}

export function clearTrustedAdminRuntimeState() {
  passiveAlertTracker.clear();
  stopTrustedAdminSweeper();
}

export default {
  cleanUserJid,
  extractPhoneDigits,
  isProtectedAccount,
  isTrustedAdmin,
  registerTrustedAdmin,
  removeTrustedAdmin,
  listTrustedAdmins,
  getTrustedAdminStatus,
  isAuthorizedForAdminCommand,
  handleUnauthorizedPromotion,
  scanAndEnforceUnregisteredAdmins,
  sweepUnregisteredAdminsAcrossGroups,
  startTrustedAdminSweeper,
  stopTrustedAdminSweeper,
  detectUnregisteredAdminOnActivity,
  formatArabicDateTime,
  appendTrustedAdminLog,
  getTrustedAdminLogs,
  clearTrustedAdminRuntimeState,
};
