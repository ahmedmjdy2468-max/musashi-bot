/**
 * 🔱 MUSASHI BOT · core/antiBot.js
 * نظام مضاد البوتات (Anti-Bot) الواقعي والمتوافق مع قدرات منصة WhatsApp:
 * - لا يدّعي كشف البوتات بشكل قطعي، ولا يعتمد أبداً على الاسم أو الصورة الشخصية.
 * - يعتمد على مؤشرات تقنية وسلوكية موثوقة تدعمها المنصة (قائمة الحظر المؤكد، أنماط معرّف الرسالة في bot-patterns.json،
 *   ومعدل محاولات الانضمام/الخروج المتكرر).
 * - لا يطرد الأعضاء الحقيقيين تلقائياً لمجرد الاشتباه بهم — يعتمد افتراضياً «وضع المراجعة قبل الطرد» (review)
 *   مع تسجيل المحاولات المشبوهة وإشعار المالك/المشرفين.
 * - يستثني دائماً حساب البوت نفسه، المالك، المطور، مشرفي المجموعة، المشرفين المعتمدين، وقائمة الاستثناءات.
 */
import { isFeatureEnabled } from "./features.js";
import {
  canonicalJid,
  jidDigits,
  participantJids,
  loadBotPatterns,
  matchBotPatterns,
  matchBotNameRules,
  matchBotPatternRules,
  findMemberRecord,
  isWhitelisted,
  isAdminParticipant,
  isBotSelfParticipant,
} from "./botDiscovery.js";
import { isProtectedAccount, isTrustedAdmin, formatArabicDateTime } from "./trustedAdmins.js";
import { resolveInstanceOwner } from "./config.js";
import { recordSecurityEvent } from "./securityLog.js";
import { getScopedGroup, getScopedGroupsMap, resolveBotScope, isUnscopedSubBot, getScopeKey } from "./botScope.js";
import { getAlertManagementGroupJids } from "./groupRoles.js";
import { IDENTITY, DEVELOPER } from "./theme.js";

const MAX_SUSPICIOUS_EVENTS = 100;
const KICK_LOG_MAX = 50;
const ALERT_COOLDOWN_MS = 15 * 60 * 1000;
const JOIN_BURST_WINDOW_MS = 3 * 60 * 1000;
const JOIN_BURST_THRESHOLD = 3;
export const VERIFICATION_TIMEOUT_MS = 3 * 60 * 1000;
export const VERIFICATION_MAX_ATTEMPTS = 3;

const alertCooldowns = new Map();
const joinAttemptTracker = new Map();
const sweeperTimers = new Map();

function ensureAntiBotState(chatId, scope = null) {
  const group = getScopedGroup(chatId, scope, { create: true }) || {};
  if (!group.botDiscovery || typeof group.botDiscovery !== "object" || Array.isArray(group.botDiscovery)) {
    group.botDiscovery = { members: {}, whitelist: [] };
  }
  if (!Array.isArray(group.botDiscovery.whitelist)) group.botDiscovery.whitelist = [];
  if (!group.botDiscovery.members || typeof group.botDiscovery.members !== "object") group.botDiscovery.members = {};
  if (!Array.isArray(group.blockedBotJids)) group.blockedBotJids = [];
  if (!Array.isArray(group.antibotKickLog)) group.antibotKickLog = [];

  if (!group.antiBotState || typeof group.antiBotState !== "object" || Array.isArray(group.antiBotState)) {
    group.antiBotState = {
      mode: "review",
      suspiciousEvents: [],
      pendingReviews: {},
      pendingVerifications: {},
    };
  }
  if (!["review", "strict_confirmed"].includes(group.antiBotState.mode)) {
    group.antiBotState.mode = "review";
  }
  if (!Array.isArray(group.antiBotState.suspiciousEvents)) group.antiBotState.suspiciousEvents = [];
  if (!group.antiBotState.pendingReviews || typeof group.antiBotState.pendingReviews !== "object") {
    group.antiBotState.pendingReviews = {};
  }
  if (!group.antiBotState.pendingVerifications || typeof group.antiBotState.pendingVerifications !== "object") {
    group.antiBotState.pendingVerifications = {};
  }

  return { group, state: group.antiBotState, discovery: group.botDiscovery };
}

function flushSafe() {
  try { global.db?.touch?.(); } catch {}
  try { global.db?.flushSync?.(); } catch {}
}

function sameId(a, b) {
  const ca = canonicalJid(a);
  const cb = canonicalJid(b);
  if (ca && cb && ca === cb) return true;
  const da = jidDigits(ca);
  const db = jidDigits(cb);
  return Boolean(da && db && da === db);
}

/**
 * يتحقق مما إذا كان الحساب مستثنى بالكامل من مضاد البوتات:
 * البوت نفسه · المالك · المطور · مشرف المجموعة · المشرف المعتمد · قائمة الاستثناءات.
 */
export function isAntiBotExempt(chatId, participantOrJid, { bot = null, conn = null, extraAliases = [] } = {}) {
  const obj = typeof participantOrJid === "string"
    ? { id: participantOrJid }
    : (participantOrJid || {});
  const allIds = [...new Set([...participantJids(obj), ...extraAliases.map(canonicalJid).filter(Boolean)])];
  if (!allIds.length) return true;

  if (isBotSelfParticipant(obj, conn)) return true;
  if (isAdminParticipant(obj)) return true;

  for (const id of allIds) {
    if (isProtectedAccount(id, { bot, conn, chatId, participant: obj })) return true;
    if (chatId && isTrustedAdmin(chatId, id, { bot, conn, extraAliases: allIds })) return true;
  }

  const group = getScopedGroup(chatId, bot, { create: false });
  if (group?.botDiscovery && isWhitelisted(group.botDiscovery, obj)) return true;
  if (group?.botDiscovery && allIds.some((id) => isWhitelisted(group.botDiscovery, id))) return true;

  return false;
}

export function isConfirmedBlockedBot(chatId, participantOrJid, extraAliases = [], scope = null) {
  const group = getScopedGroup(chatId, scope, { create: false });
  const blocked = Array.isArray(group?.blockedBotJids) ? group.blockedBotJids : [];
  if (!blocked.length) return false;
  const ids = typeof participantOrJid === "string"
    ? [canonicalJid(participantOrJid), ...extraAliases.map(canonicalJid)]
    : [...participantJids(participantOrJid), ...extraAliases.map(canonicalJid)];
  return ids.filter(Boolean).some((id) => blocked.some((b) => sameId(id, b)));
}

/**
 * ذاكرة عابرة للمجموعات: هل طُرِد هذا الحساب سابقاً كتلقائي مؤكد في مجموعة أخرى
 * داخل نفس النسخة (نفس النطاق)؟ يُستخدم لكشف البوت المتكرر فوراً عند أول ظهور.
 */
export function isKnownBotInAnyGroup(chatId, participantOrJid, extraAliases = [], scope = null) {
  const obj = typeof participantOrJid === "string" ? { id: participantOrJid } : (participantOrJid || {});
  const ids = [...participantJids(obj), ...extraAliases.map(canonicalJid)].filter(Boolean);
  if (!ids.length) return false;
  const groupsMap = getScopedGroupsMap(scope) || {};
  for (const gid of Object.keys(groupsMap)) {
    if (chatId && String(gid) === String(chatId)) continue;
    const blocked = Array.isArray(groupsMap[gid]?.blockedBotJids) ? groupsMap[gid].blockedBotJids : [];
    if (!blocked.length) continue;
    if (blocked.some((b) => ids.some((id) => sameId(id, b)))) return true;
  }
  return false;
}

export function addAntiBotWhitelist(chatId, targetJid, scope = null) {
  const jid = canonicalJid(targetJid);
  if (!chatId || !jid) return { ok: false, error: "تعذّر تحديد الحساب المطلوب استثناؤه." };
  const { discovery, state } = ensureAntiBotState(chatId, scope);
  if (discovery.whitelist.some((x) => sameId(x, jid))) {
    return { ok: false, duplicate: true, error: "هذا الحساب موجود بالفعل في قائمة الاستثناءات." };
  }
  discovery.whitelist.push(jid);
  // إزالة أي مراجعة معلّقة لهذا الحساب بعد استثنائه
  for (const key of Object.keys(state.pendingReviews)) {
    if (sameId(key, jid)) delete state.pendingReviews[key];
  }
  flushSafe();
  return { ok: true, jid, count: discovery.whitelist.length };
}

export function removeAntiBotWhitelist(chatId, targetJid, scope = null) {
  const jid = canonicalJid(targetJid);
  if (!chatId || !jid) return { ok: false, error: "تعذّر تحديد الحساب." };
  const { discovery } = ensureAntiBotState(chatId, scope);
  const before = discovery.whitelist.length;
  discovery.whitelist = discovery.whitelist.filter((x) => !sameId(x, jid));
  if (discovery.whitelist.length === before) {
    return { ok: false, notFound: true, error: "هذا الحساب غير موجود في قائمة الاستثناءات." };
  }
  flushSafe();
  return { ok: true, jid, count: discovery.whitelist.length };
}

export function listAntiBotWhitelist(chatId, scope = null) {
  if (!chatId) return [];
  const { discovery } = ensureAntiBotState(chatId, scope);
  return [...discovery.whitelist];
}

export function dismissPendingBotReview(chatId, targetJid, scope = null) {
  const jid = canonicalJid(targetJid);
  if (!chatId || !jid) return false;
  const { state } = ensureAntiBotState(chatId, scope);
  let removed = false;
  for (const key of Object.keys(state.pendingReviews)) {
    if (sameId(key, jid)) {
      delete state.pendingReviews[key];
      removed = true;
    }
  }
  if (removed) flushSafe();
  return removed;
}

export function logAntiBotKick(chatId, { jid, indicators = [], confidence = "confirmed", action = "kick", now = Date.now(), scope = null }) {
  const canon = canonicalJid(jid);
  if (!chatId || !canon) return null;
  const { group } = ensureAntiBotState(chatId, scope);
  if (!Array.isArray(group.antibotKickLog)) group.antibotKickLog = [];
  const entry = {
    at: now,
    jid: canon,
    phone: jidDigits(canon) || String(canon).split("@")[0],
    indicators: [...indicators],
    confidence,
    action,
    undone: false,
    undoneAt: null,
    undoneBy: null,
  };
  group.antibotKickLog.push(entry);
  if (group.antibotKickLog.length > KICK_LOG_MAX) {
    group.antibotKickLog.splice(0, group.antibotKickLog.length - KICK_LOG_MAX);
  }
  flushSafe();
  return entry;
}

export function listAntiBotKickLog(chatId, scope = null) {
  if (!chatId) return [];
  const { group } = ensureAntiBotState(chatId, scope);
  return [...(Array.isArray(group.antibotKickLog) ? group.antibotKickLog : [])].reverse();
}

/**
 * التراجع عن طرد تلقائي لمكافح البوتات: يزيل الحساب من قائمة الحظر الآلي،
 * يضيفه إلى قائمة الاستثناءات، ويحاول إعادة إضافته إلى المجموعة عبر واتساب.
 */
export async function undoAntiBotKick(chatId, targetJid, { bot = null, conn = null, undoneBy = null } = {}) {
  const jid = canonicalJid(targetJid);
  if (!chatId || !jid) return { ok: false, error: "تعذّر تحديد الحساب المطلوب التراجع عن طرده." };
  const { group } = ensureAntiBotState(chatId, bot);
  const digits = jidDigits(jid);
  const matchBlocked = (b) => (digits ? jidDigits(b) === digits : sameId(b, jid));

  const blocked = Array.isArray(group.blockedBotJids) ? group.blockedBotJids : [];
  const inBlocked = blocked.some(matchBlocked);
  const kickEntry = (Array.isArray(group.antibotKickLog) ? group.antibotKickLog : [])
    .filter((e) => e && !e.undone && sameId(e.jid, jid))
    .sort((a, b) => Number(b.at || 0) - Number(a.at || 0))[0] || null;

  if (!inBlocked && !kickEntry) {
    return { ok: false, notFound: true, error: "لا يوجد طرد مسجّل لهذا الحساب في هذه المجموعة." };
  }

  if (Array.isArray(group.blockedBotJids)) {
    group.blockedBotJids = group.blockedBotJids.filter((b) => !matchBlocked(b));
  }
  if (kickEntry) {
    kickEntry.undone = true;
    kickEntry.undoneAt = Date.now();
    kickEntry.undoneBy = undoneBy ? canonicalJid(undoneBy) : null;
  }

  const wl = addAntiBotWhitelist(chatId, jid, bot);

  let readded = false;
  let readdError = null;
  if (typeof conn?.groupParticipantsUpdate === "function") {
    try {
      const result = await conn.groupParticipantsUpdate(chatId, [jid], "add");
      readded = !Array.isArray(result) || !result.some((r) => r && String(r?.status || "") !== "200");
    } catch (error) {
      readdError = error?.message || "تعذّرت إعادة الإضافة";
    }
  }

  recordSecurityEvent({
    chatId,
    sender: undoneBy ? canonicalJid(undoneBy) : jid,
    type: "antibot_kick_undone",
    reason: `تراجع عن طرد مكافح البوتات لـ @${jidDigits(jid) || jid.split("@")[0]}`,
    action: readded ? "undo_kick_readded" : "undo_kick_whitelisted",
  });
  flushSafe();
  return { ok: true, jid, readded, whitelisted: Boolean(wl?.ok || wl?.duplicate), readdError };
}

function recordJoinBurst(chatId, jid, now = Date.now(), scope = null) {
  const key = `${getScopeKey(scope)}:${chatId}:${jidDigits(jid) || canonicalJid(jid)}`;
  const arr = (joinAttemptTracker.get(key) || []).filter((t) => now - t <= JOIN_BURST_WINDOW_MS);
  arr.push(now);
  joinAttemptTracker.set(key, arr);
  return arr.length;
}

/**
 * يفحص الحساب وفق مؤشرات تقنية وسلوكية موثوقة فقط (لا يعتمد أبداً على الاسم أو الصورة).
 * يرجع: { confidence: "none" | "suspicious" | "confirmed", indicators: string[] }
 */
export function inspectAccountIndicators(chatId, participantOrJid, {
  messageId = null,
  isBaileysFlag = false,
  trackJoinAttempt = false,
  extraAliases = [],
  now = Date.now(),
  scope = null,
  strict = false,
} = {}) {
  const { discovery } = ensureAntiBotState(chatId, scope);
  const obj = typeof participantOrJid === "string" ? { id: participantOrJid } : (participantOrJid || {});
  const primaryJid = participantJids(obj)[0] || canonicalJid(typeof participantOrJid === "string" ? participantOrJid : "");
  const indicators = [];
  let confirmed = false;

  // 1) قائمة الحظر المؤكد يدوياً في هذه المجموعة
  if (isConfirmedBlockedBot(chatId, obj, extraAliases, scope)) {
    confirmed = true;
    indicators.push("الحساب مدرج مسبقاً في قائمة الحسابات الآلية المحظورة لهذه المجموعة");
  }

  // 1.5) ذاكرة عابرة للمجموعات: مطرود مؤكد من مجموعة أخرى بنفس النسخة → كشف فوري
  if (!confirmed && isKnownBotInAnyGroup(chatId, obj, extraAliases, scope)) {
    confirmed = true;
    indicators.push("الحساب مطرود مسبقاً كتلقائي مؤكد من مجموعة أخرى بنفس النسخة");
  }

  // 2) فحص معرّف الرسالة ضد قواعد bot-patterns.json (سواء الرسالة الحالية أو أول رسالة مسجّلة)
  const memberRecord = findMemberRecord(discovery, obj);
  const { rules, nameRules } = loadBotPatterns();
  const checkedId = messageId || memberRecord?.firstMessageId || null;
  let strictPatternMatched = false;
  if (checkedId && rules.length) {
    const matchedRules = matchBotPatternRules(checkedId, rules);
    for (const rule of matchedRules) {
      indicators.push(rule.reason);
      if (strict && rule.strict) strictPatternMatched = true;
    }
  }

  // 2.5) name-based signal: stored pushName vs bot name rules
  if (memberRecord?.pushName && nameRules.length) {
    const nameMatches = matchBotNameRules(memberRecord.pushName, nameRules);
    for (const reason of nameMatches) indicators.push(`${reason} ("${memberRecord.pushName}")`);
  }

  // 3) مؤشر مكتبة Baileys البرمجي في الرسالة
  if (isBaileysFlag) {
    indicators.push("بصمة إرسال آلي (isBaileys) على بنية الرسالة");
  }

  // 4) محاولات انضمام متكررة سريعة خلال نافذة قصيرة
  if (trackJoinAttempt && primaryJid) {
    const burst = recordJoinBurst(chatId, primaryJid, now, scope);
    if (burst >= JOIN_BURST_THRESHOLD) {
      indicators.push(`تكرار محاولات الانضمام بسرعة غير معتادة (${burst} مرات خلال 3 دقائق)`);
    }
  }

  if (strictPatternMatched) confirmed = true;

  const uniqueIndicators = [...new Set(indicators)];
  const confidence = confirmed
    ? "confirmed"
    : uniqueIndicators.length > 0
      ? "suspicious"
      : "none";

  return { jid: primaryJid, confidence, indicators: uniqueIndicators };
}

function recordAntiBotEvent(chatId, { jid, source, indicators, confidence, action, now = Date.now(), scope = null }) {
  const { state } = ensureAntiBotState(chatId, scope);
  const phone = jidDigits(jid) || String(jid || "").split("@")[0];
  const entry = {
    at: now,
    jid: canonicalJid(jid),
    phone,
    source,
    indicators: [...indicators],
    confidence,
    action,
  };
  state.suspiciousEvents.push(entry);
  if (state.suspiciousEvents.length > MAX_SUSPICIOUS_EVENTS) {
    state.suspiciousEvents.splice(0, state.suspiciousEvents.length - MAX_SUSPICIOUS_EVENTS);
  }

  if (confidence === "suspicious" || action === "pending_review") {
    const existing = state.pendingReviews[entry.jid];
    state.pendingReviews[entry.jid] = {
      jid: entry.jid,
      phone,
      firstDetectedAt: existing?.firstDetectedAt || now,
      lastDetectedAt: now,
      indicators: [...new Set([...(existing?.indicators || []), ...indicators])],
      confidence,
      source,
    };
  }

  recordSecurityEvent({
    chatId,
    sender: entry.jid,
    type: "antibot",
    reason: indicators.join(" + ") || "نشاط آلي مشتبه به",
    action,
  });
  flushSafe();
  return entry;
}

async function notifyOwnerOrAdmins(conn, bot, chatId, text, mentions = []) {
  if (typeof conn?.sendMessage !== "function") return false;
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
    alertType: "antiBot",
    excludeChatId: chatId,
    scope: bot,
  });
  for (const mj of mgmtJids) {
    if (!recipients.includes(mj)) recipients.push(mj);
  }
  let notified = false;
  for (const r of recipients) {
    try {
      await conn.sendMessage(r, {
        text,
        mentions: [...new Set(mentions.filter(Boolean))],
      });
      notified = true;
    } catch {}
  }
  return notified;
}

async function checkBotAdmin(conn, chatId) {
  if (typeof conn?.groupMetadata !== "function") return { isBotAdmin: false, groupName: chatId };
  try {
    const meta = await conn.groupMetadata(chatId);
    const parts = Array.isArray(meta?.participants) ? meta.participants : [];
    const self = parts.find((p) => isBotSelfParticipant(p, conn));
    return {
      isBotAdmin: Boolean(self && isAdminParticipant(self)),
      groupName: meta?.subject || chatId,
    };
  } catch {
    return { isBotAdmin: false, groupName: chatId };
  }
}

/**
 * يفحص طلبات الانضمام (group.join-request) عند تفعيل مضاد البوتات:
 * - يستثني الحسابات المحمية والإدارة والمستثنيين.
 * - يرفض الحسابات المحظورة المؤكدة فقط (إن سمحت صلاحيات البوت)، ويسجّل الحالات المشبوهة للمراجعة مع إشعار المالك.
 */
export async function handleAntiBotJoinRequest(ctx, { groupJid, candidates = [], now = Date.now() } = {}) {
  if (!groupJid || !candidates.length || isUnscopedSubBot(ctx)) return { blocked: false, suspicious: false };
  const conn = ctx?.sock || ctx?.conn;
  const bot = ctx?.bot || ctx;
  if (!isFeatureEnabled("antibot", { chatId: groupJid, isGroup: true, bot })) return { blocked: false, suspicious: false };

  const primary = canonicalJid(candidates[0]);
  if (isAntiBotExempt(groupJid, primary, { bot, conn, extraAliases: candidates })) {
    return { blocked: false, suspicious: false, exempt: true };
  }

  const inspection = inspectAccountIndicators(groupJid, primary, {
    trackJoinAttempt: true,
    extraAliases: candidates,
    now,
    scope: bot,
  });
  if (inspection.confidence === "none") return { blocked: false, suspicious: false };

  const { groupName } = await checkBotAdmin(conn, groupJid);
  const phone = jidDigits(primary) || primary.split("@")[0];

  if (inspection.confidence === "confirmed") {
    let rejected = false;
    if (typeof conn?.groupRequestParticipantsUpdate === "function") {
      for (const cand of candidates) {
        try {
          await conn.groupRequestParticipantsUpdate(groupJid, [cand], "reject");
          rejected = true;
          break;
        } catch {}
      }
    }
    recordAntiBotEvent(groupJid, {
      jid: primary,
      source: "join_request",
      indicators: inspection.indicators,
      confidence: "confirmed",
      action: rejected ? "reject_join_request" : "alert_only",
      now,
      scope: bot,
    });
    const alertText = [
      `╭─━─┈─┈─⟞ 🤖 تنبيه مضاد البوتات ⟝─┈─┈─━─╮`,
      `┃ 📍 المجموعة: *${groupName}*`,
      `┃ 🚫 تم رصد طلب انضمام من حساب آلي محظور مؤكد: @${phone}`,
      `┃ 🔎 المؤشر: ${inspection.indicators.join(" • ")}`,
      `┃ 🛡️ الإجراء: ${rejected ? "✅ تم رفض طلب الانضمام تلقائياً" : "⚠️ تعذّر الرفض (تأكد من إشراف البوت)"}`,
      `┃ 🕒 الوقت: ${formatArabicDateTime(now)}`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n");
    const ownerNotified = await notifyOwnerOrAdmins(conn, bot, groupJid, alertText, [primary]);
    return { blocked: true, rejected, suspicious: true, ownerNotified, indicators: inspection.indicators };
  }

  // اشتباه غير قطعي -> وضع المراجعة بدون طرد أو رفض عشوائي للأعضاء الحقيقيين
  recordAntiBotEvent(groupJid, {
    jid: primary,
    source: "join_request",
    indicators: inspection.indicators,
    confidence: "suspicious",
    action: "pending_review",
    now,
    scope: bot,
  });
  const alertText = [
    `╭─━─┈─┈─⟞ 🤖 تنبيه مراجعة — مضاد البوتات ⟝─┈─┈─━─╮`,
    `┃ 📍 المجموعة: *${groupName}*`,
    `┃ ⚠️ محاولة انضمام مشبوهة (للمراجعة): @${phone}`,
    `┃ 🔎 المؤشرات: ${inspection.indicators.join(" • ")}`,
    `┃ ℹ️ *تنبيه:* هذه مؤشرات تقنية تقريبية وليست إثباتاً قطعياً؛ لم يُطرد تلقائياً.`,
    `┃ 📌 للمراجعة: *.مراجعة البوتات* · للاستثناء: *.استثناء @${phone}*`,
    `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
  ].join("\n");
  const ownerNotified = await notifyOwnerOrAdmins(conn, bot, groupJid, alertText, [primary]);
  return { blocked: false, suspicious: true, ownerNotified, indicators: inspection.indicators };
}

/**
 * يفحص الأعضاء الجدد عند دخول المجموعة (eventType === "add") عند تفعيل مضاد البوتات:
 * - يستثني دائماً البوت والإدارة المعتمدة والمالك والمطور وقائمة الاستثناءات.
 * - الحساب المحظور المؤكد يُزال إن كان البوت مشرفاً؛ بينما المشتبه به يُسجّل للمراجعة ويُبلغ المالك دون طرد تلقائي.
 */
export async function handleAntiBotGroupJoin(ctx, event, { now = Date.now() } = {}) {
  const chatId = event?.chat || event?.id;
  if (!chatId || isUnscopedSubBot(ctx)) return { checked: 0, flagged: [] };
  const conn = ctx?.sock || ctx?.conn;
  const bot = ctx?.bot || ctx;
  if (!isFeatureEnabled("antibot", { chatId, isGroup: true, bot })) return { checked: 0, flagged: [] };

  const participants = Array.isArray(event?.participants) ? event.participants : [];
  if (!participants.length) return { checked: 0, flagged: [] };

  const { isBotAdmin, groupName } = await checkBotAdmin(conn, chatId);
  const flagged = [];

  const strictKick = isFeatureEnabled("antibot_strict", { chatId, isGroup: true, bot });

  for (const p of participants) {
    const obj = typeof p === "string" ? { id: p } : (p || {});
    const jid = participantJids(obj)[0] || canonicalJid(typeof p === "string" ? p : "");
    if (!jid) continue;

    if (isAntiBotExempt(chatId, obj, { bot, conn })) continue;

    const inspection = inspectAccountIndicators(chatId, obj, { trackJoinAttempt: true, now, scope: bot, strict: strictKick });

    // إذا لم يكن محظوراً مؤكداً ولكن «تحقق مضاد البوتات» مفعّل لهذه المجموعة -> أرسل تحدي التحقق البشري
    if (inspection.confidence !== "confirmed" && isFeatureEnabled("antibot_verify", { chatId, isGroup: true, bot })) {
      await startAntiBotVerification(ctx, chatId, jid, { now });
    }

    if (inspection.confidence === "none") continue;

    const phone = jidDigits(jid) || jid.split("@")[0];
    let removed = false;
    let action = "pending_review";

    if (inspection.confidence === "confirmed" && isBotAdmin && typeof conn?.groupParticipantsUpdate === "function") {
      try {
        await conn.groupParticipantsUpdate(chatId, [jid], "remove");
        removed = true;
        action = "removed_confirmed_bot";
      } catch {
        action = "remove_failed_alert";
      }
    }

    recordAntiBotEvent(chatId, {
      jid,
      source: "group_add",
      indicators: inspection.indicators,
      confidence: inspection.confidence,
      action,
      now,
      scope: bot,
    });

    if (removed) {
      logAntiBotKick(chatId, { jid, indicators: inspection.indicators, confidence: inspection.confidence, action, now, scope: bot });
    }

    const alertText = [
      `╭─━─┈─┈─⟞ 🤖 مضاد البوتات — انضمام جديد ⟝─┈─┈─━─╮`,
      `┃ 📍 المجموعة: *${groupName}*`,
      `┃ 👤 الحساب: @${phone}`,
      `┃ 📊 التصنيف: ${inspection.confidence === "confirmed" ? "🚫 محظور مؤكد" : "⚠️ مشتبه به (وضع المراجعة)"}`,
      `┃ 🔎 المؤشرات: ${inspection.indicators.join(" • ")}`,
      `┃ 🛡️ الإجراء: ${removed ? "✅ تم الطرد (محظور مؤكد)" : "📋 أُضيف لقائمة المراجعة دون طرد تلقائي"}`,
      `┃ 📌 للأوامر: *.مراجعة البوتات* · *.استثناء @${phone}*`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n");

    const ownerNotified = await notifyOwnerOrAdmins(conn, bot, chatId, alertText, [jid]);
    flagged.push({ jid, confidence: inspection.confidence, removed, ownerNotified, indicators: inspection.indicators });
  }

  return { checked: participants.length, flagged };
}

/**
 * رصد الرسائل أثناء تفعيل مضاد البوتات (يُستدعى من modules/auto/noBots.js).
 * الحسابات المؤكدة (قائمة الحظر اليدوية أو مطابقة قواعد صارمة عند تشغيل antibot_strict)
 * تُطرد فوراً عند أول رسالة إذا كان البوت مشرفاً، وتُضاف لقائمة حظر المجموعة.
 * الحسابات المشتبه بها فقط تُسجَّل لمراجعة المالك دون طرد (بتبريد 15 دقيقة).
 */
export async function handleAntiBotMessageObservation(m, { conn, bot, now = Date.now() } = {}) {
  if (!m?.isGroup || !m?.chat || !m?.sender || isUnscopedSubBot(bot)) return { flagged: false };
  if (!isFeatureEnabled("antibot", { chatId: m.chat, isGroup: true, bot })) return { flagged: false };

  const aliases = [m.sender, m.key?.participant, m.key?.participantAlt].filter(Boolean);
  if (m.fromMe || m.key?.fromMe || m.isAdmin || m.isOwner || isAntiBotExempt(m.chat, m.sender, { bot, conn, extraAliases: aliases })) {
    return { flagged: false, exempt: true };
  }

  const strictKick = isFeatureEnabled("antibot_strict", { chatId: m.chat, isGroup: true, bot });
  const inspection = inspectAccountIndicators(m.chat, m.sender, {
    messageId: m.key?.id || null,
    isBaileysFlag: Boolean(m.isBaileys),
    extraAliases: aliases,
    now,
    scope: bot,
    strict: strictKick,
  });
  if (inspection.confidence === "none") return { flagged: false };

  const senderJid = canonicalJid(m.sender);
  const phone = jidDigits(senderJid) || senderJid.split("@")[0];

  let removed = false;
  if (inspection.confidence === "confirmed" && typeof conn?.groupParticipantsUpdate === "function") {
    try {
      const { isBotAdmin } = await checkBotAdmin(conn, m.chat);
      if (isBotAdmin) {
        await conn.groupParticipantsUpdate(m.chat, [senderJid], "remove");
        removed = true;
        const group = getScopedGroup(m.chat, bot, { create: true });
        if (group) {
          group.blockedBotJids ||= [];
          const digits = jidDigits(senderJid);
          if (digits && !group.blockedBotJids.some((b) => jidDigits(b) === digits)) {
            group.blockedBotJids.push(senderJid);
          }
        }
        try { global.db?.flushSync?.(); } catch {}
      }
    } catch (error) {
      console.error("[anti-bot] instant kick failed:", error?.message || error);
    }
  }

  if (removed) {
    logAntiBotKick(m.chat, { jid: senderJid, indicators: inspection.indicators, confidence: inspection.confidence, action: "removed_confirmed_bot_message", now, scope: bot });
    recordAntiBotEvent(m.chat, {
      jid: senderJid,
      source: "message_indicator",
      indicators: inspection.indicators,
      confidence: inspection.confidence,
      action: "removed_confirmed_bot_message",
      now,
      scope: bot,
    });
    const kickText = [
      `╭─┈─┈─❰ 🤖 مضاد البوتات — طرد فوري ❱─┈─┈─╮`,
      `┃ 📍 المجموعة: *${m.subject || m.chat}*`,
      `┃ 👤 الحساب الآلي المُطرد: @${phone}`,
      `┃ 🔍 المؤشرات: ${inspection.indicators.join(" • ")}`,
      `┃ 🛡️ الإجراء: ✅ تم الطرد فوراً عند أول رسالة وحظره من المجموعة`,
      `┃ 📌 للاستثناء قبل رجوعه: *.استثناء @${phone}*`,
      `┃ 🔄 للتراجع عن الطرد إن كان خطأ: *.تراجع_طرد @${phone}*`,
      `╰─┈─┈─❰ ⚔️ ❱─┈─┈─╯`,
    ].join("\n");
    const ownerNotified = await notifyOwnerOrAdmins(conn, bot, m.chat, kickText, [senderJid]);
    return { flagged: true, kicked: true, removed: true, ownerNotified, confidence: inspection.confidence, indicators: inspection.indicators };
  }

  const coolKey = `${getScopeKey(bot)}:${m.chat}:${jidDigits(senderJid) || senderJid}`;
  const lastAlert = alertCooldowns.get(coolKey) || 0;
  if (now - lastAlert < ALERT_COOLDOWN_MS) {
    return { flagged: true, throttled: true, confidence: inspection.confidence, indicators: inspection.indicators };
  }
  alertCooldowns.set(coolKey, now);

  recordAntiBotEvent(m.chat, {
    jid: senderJid,
    source: "message_indicator",
    indicators: inspection.indicators,
    confidence: inspection.confidence,
    action: "pending_review",
    now,
    scope: bot,
  });

  const alertText = [
    `╭─┈─┈─❰ 🤖 تنبيه مضاد البوتات (وضع المراجعة) ❱─┈─┈─╮`,
    `┃ 📍 المجموعة: *${m.subject || m.chat}*`,
    `┃ 👤 الحساب المشتبه به: @${phone}`,
    `┃ 🔍 المؤشرات المرصودة: ${inspection.indicators.join(" • ")}`,
    `┃ ℹ️ لم يُنفّذ أي طرد تلقائي حافظاً على الأعضاء الحقيقيين.`,
    `┃ 📌 للمراجعة: *.مراجعة البوتات* · للاستثناء: *.استثناء @${phone}* · للفحص: *.كشف_البوتات*`,
    `╰─┈─┈─❰ ⚔️ ❱─┈─┈─╯`,
  ].join("\n");
  const ownerNotified = await notifyOwnerOrAdmins(conn, bot, m.chat, alertText, [senderJid]);

  return { flagged: true, throttled: false, ownerNotified, confidence: inspection.confidence, indicators: inspection.indicators };
}

function toAsciiDigits(str) {
  return String(str || "")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .trim();
}

/**
 * يبدأ تحدي التحقق البشري البسيط لعضو جديد في مجموعة مفعّل فيها antibot_verify (مستقل لكل مجموعة).
 */
export async function startAntiBotVerification(ctx, chatId, memberJid, { now = Date.now(), a = null, b = null } = {}) {
  const jid = canonicalJid(memberJid);
  if (!chatId || !jid || isUnscopedSubBot(ctx)) return { ok: false };
  const conn = ctx?.sock || ctx?.conn;
  const bot = ctx?.bot || ctx;
  if (isAntiBotExempt(chatId, jid, { bot, conn })) return { ok: false, exempt: true };

  const { state } = ensureAntiBotState(chatId, bot);
  const n1 = Number.isInteger(a) ? a : (2 + Math.floor(Math.random() * 7));
  const n2 = Number.isInteger(b) ? b : (1 + Math.floor(Math.random() * 8));
  const expected = String(n1 + n2);
  const phone = jidDigits(jid) || jid.split("@")[0];

  const challenge = {
    jid,
    phone,
    question: `${n1} + ${n2}`,
    expectedAnswer: expected,
    attempts: 0,
    maxAttempts: VERIFICATION_MAX_ATTEMPTS,
    createdAt: now,
    expiresAt: now + VERIFICATION_TIMEOUT_MS,
  };
  state.pendingVerifications[jid] = challenge;
  flushSafe();

  if (typeof conn?.sendMessage === "function") {
    try {
      await conn.sendMessage(chatId, {
        text: [
          `╭─━─┈─┈─⟞ 🤖 تحقق الهوية — مضاد البوتات ⟝─┈─┈─━─╮`,
          `┃ أهلاً @${phone}!`,
          `┃ للتأكد أنك عضو حقيقي، أرسل ناتج العملية التالية خلال *3 دقائق*:`,
          `┃`,
          `┃ 🧮 كم ناتج: *${challenge.question} = ؟*`,
          `┃ *(أرسل الرقم فقط، لديك ${challenge.maxAttempts} محاولات)*`,
          `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
        ].join("\n"),
        mentions: [jid],
      });
    } catch {}
  }

  return { ok: true, challenge };
}

/**
 * يتحقق من رد العضو على تحدي التحقق البشري، ويطرده فقط عند الفشل المؤكد وامتلاك البوت صلاحية الإشراف.
 */
export async function handleAntiBotVerificationMessage(m, { conn, bot, now = Date.now() } = {}) {
  if (!m?.isGroup || !m?.chat || !m?.sender || isUnscopedSubBot(bot)) return { handled: false };
  const jid = canonicalJid(m.sender);
  const { state } = ensureAntiBotState(m.chat, bot);
  const key = Object.keys(state.pendingVerifications).find((k) => sameId(k, jid));
  if (!key) return { handled: false };

  const challenge = state.pendingVerifications[key];
  if (isAntiBotExempt(m.chat, jid, { bot, conn })) {
    delete state.pendingVerifications[key];
    flushSafe();
    return { handled: false, exempt: true };
  }

  const rawText = toAsciiDigits(m.body || m.text || "");
  if (!rawText) return { handled: false };

  // التحقق من الإجابة الصحيحة
  const extractedNum = rawText.match(/^\d+$/) ? rawText : null;
  if (extractedNum === challenge.expectedAnswer) {
    delete state.pendingVerifications[key];
    recordAntiBotEvent(m.chat, {
      jid,
      source: "verification_pass",
      indicators: ["اجتاز التحقق البشري بنجاح"],
      confidence: "none",
      action: "verified_human",
      now,
      scope: bot,
    });
    await m.reply?.(`✅ أهلاً بك @${challenge.phone}! تم التحقق من هويتك بنجاح.`);
    return { handled: true, passed: true };
  }

  // لا نسمح للحساب بتجاوز التحقق عبر إرسال أوامر أو نصوص عشوائية
  challenge.attempts = Number(challenge.attempts || 0) + 1;
  const remaining = Math.max(0, Number(challenge.maxAttempts || VERIFICATION_MAX_ATTEMPTS) - challenge.attempts);

  if (remaining > 0) {
    flushSafe();
    await m.reply?.(`⚠️ إجابة غير صحيحة @${challenge.phone}. كم ناتج *${challenge.question}*؟ (المحاولات المتبقية: *${remaining}*)`);
    return { handled: true, passed: false, remaining };
  }

  // فشل التحقق بعد استنفاد جميع المحاولات
  delete state.pendingVerifications[key];
  const { isBotAdmin, groupName } = await checkBotAdmin(conn, m.chat);
  let removed = false;
  if (isBotAdmin && typeof conn?.groupParticipantsUpdate === "function") {
    try {
      await conn.groupParticipantsUpdate(m.chat, [jid], "remove");
      removed = true;
    } catch {}
  }

  recordAntiBotEvent(m.chat, {
    jid,
    source: "verification_failed",
    indicators: [`فشل في اجتياز التحقق البشري (${challenge.maxAttempts} محاولات)`],
    confidence: "confirmed",
    action: removed ? "kicked_verification_failed" : "alert_verification_failed",
    now,
    scope: bot,
  });

  if (removed) {
    logAntiBotKick(m.chat, { jid, indicators: ["فشل في اجتياز التحقق البشري"], confidence: "confirmed", action: "kicked_verification_failed", now, scope: bot });
  }

  await notifyOwnerOrAdmins(
    conn,
    bot,
    m.chat,
    [
      `╭─━─┈─┈─⟞ 🤖 فشل التحقق البشري ⟝─┈─┈─━─╮`,
      `┃ 📍 المجموعة: *${groupName}*`,
      `┃ 👤 الحساب: @${challenge.phone}`,
      `┃ 🛡️ الإجراء: ${removed ? "✅ تم الطرد لفشل التحقق" : "⚠️ تعذّر الطرد (البوت ليس مشرفاً)"}`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n"),
    [jid]
  );

  return { handled: true, passed: false, failed: true, removed };
}

/**
 * يعالج تحديات التحقق البشري المنتهية المهلة بدون إجابة عبر مجموعات هذا البوت فقط.
 */
export async function sweepExpiredBotVerifications(ctx, { now = Date.now() } = {}) {
  const conn = ctx?.sock || ctx?.conn;
  const bot = ctx?.bot || ctx;
  if (isUnscopedSubBot(bot)) return [];
  const groups = getScopedGroupsMap(bot);
  const expiredResults = [];

  for (const [chatId, grp] of Object.entries(groups)) {
    const pv = grp?.antiBotState?.pendingVerifications;
    if (!pv || typeof pv !== "object") continue;
    for (const [key, ch] of Object.entries({ ...pv })) {
      if (!ch || Number(ch.expiresAt || 0) > now) continue;
      delete pv[key];
      if (isAntiBotExempt(chatId, ch.jid || key, { bot, conn })) continue;

      const { isBotAdmin, groupName } = await checkBotAdmin(conn, chatId);
      let removed = false;
      if (isBotAdmin && typeof conn?.groupParticipantsUpdate === "function") {
        try {
          await conn.groupParticipantsUpdate(chatId, [ch.jid || key], "remove");
          removed = true;
        } catch {}
      }

      recordAntiBotEvent(chatId, {
        jid: ch.jid || key,
        source: "verification_timeout",
        indicators: ["انتهت مهلة التحقق البشري دون استجابة"],
        confidence: "confirmed",
        action: removed ? "kicked_verification_timeout" : "alert_verification_timeout",
        now,
        scope: bot,
      });

      if (removed) {
        logAntiBotKick(chatId, { jid: ch.jid || key, indicators: ["انتهت مهلة التحقق البشري دون استجابة"], confidence: "confirmed", action: "kicked_verification_timeout", now, scope: bot });
      }

      await notifyOwnerOrAdmins(
        conn,
        bot,
        chatId,
        `🤖 *انتهت مهلة التحقق البشري* في *${groupName}* للحساب @${ch.phone} — الإجراء: ${removed ? "✅ تم الطرد" : "⚠️ تعذّر الطرد (تحقق من إشراف البوت)"}.`,
        [ch.jid || key]
      );
      expiredResults.push({ chatId, jid: ch.jid || key, removed });
    }
  }

  if (expiredResults.length) flushSafe();
  return expiredResults;
}

export function startAntiBotVerificationSweeper(sock, bot) {
  const key = getScopeKey(bot);
  if (sweeperTimers.has(key)) return false;
  const timer = setInterval(() => {
    void sweepExpiredBotVerifications({ sock, bot }).catch(() => {});
  }, 30_000);
  timer.unref?.();
  sweeperTimers.set(key, timer);
  return true;
}

export function stopAntiBotVerificationSweeper(bot = null) {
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

export function getAntiBotStatus(chatId, scope = null) {
  const { group, state, discovery } = ensureAntiBotState(chatId, scope);
  const enabled = isFeatureEnabled("antibot", { chatId, isGroup: true, bot: scope });
  const verifyEnabled = isFeatureEnabled("antibot_verify", { chatId, isGroup: true, bot: scope });
  return {
    enabled,
    verifyEnabled,
    mode: state.mode,
    whitelistCount: discovery.whitelist.length,
    blockedCount: group.blockedBotJids.length,
    kickLogCount: Array.isArray(group.antibotKickLog) ? group.antibotKickLog.length : 0,
    suspiciousEventsCount: state.suspiciousEvents.length,
    pendingReviewsCount: Object.keys(state.pendingReviews).length,
    pendingVerificationsCount: Object.keys(state.pendingVerifications || {}).length,
    trackedMembersCount: Object.keys(discovery.members).length,
    pendingReviews: Object.values(state.pendingReviews).sort((a, b) => Number(b.lastDetectedAt || 0) - Number(a.lastDetectedAt || 0)),
    recentEvents: state.suspiciousEvents.slice(-10).reverse(),
  };
}

export function clearAntiBotRuntimeTrackers() {
  alertCooldowns.clear();
  joinAttemptTracker.clear();
  stopAntiBotVerificationSweeper();
}

export default {
  isAntiBotExempt,
  isConfirmedBlockedBot,
  addAntiBotWhitelist,
  logAntiBotKick,
  listAntiBotKickLog,
  undoAntiBotKick,
  removeAntiBotWhitelist,
  listAntiBotWhitelist,
  dismissPendingBotReview,
  inspectAccountIndicators,
  handleAntiBotJoinRequest,
  handleAntiBotGroupJoin,
  handleAntiBotMessageObservation,
  startAntiBotVerification,
  handleAntiBotVerificationMessage,
  sweepExpiredBotVerifications,
  startAntiBotVerificationSweeper,
  stopAntiBotVerificationSweeper,
  getAntiBotStatus,
  clearAntiBotRuntimeTrackers,
};
