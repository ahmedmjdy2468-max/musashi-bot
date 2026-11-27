/**
 * 🔱 MUSASHI BOT · core/groupTools.js
 * أدوات إدارة المجموعة المتقدمة (مستلهمة من DANUWA-MD + Al-Jin + Senku XMD + Seaavey)
 * - ملاحظات المجموعة (محفوظة في UltraDB)
 * - الردود التلقائية المخصصة لكل مجموعة (مع تبريد لمنع الإغراق)
 * - نظام الاستطلاعات والتصويت (محفوظ في UltraDB — صوت واحد لكل عضو)
 * - إدارة الكلمات الممنوعة المخصصة (مربوطة مباشرة بمحرك anti-insult.js دون تكرار)
 * - جدولة رسائل وإعلانات المجموعة (محفوظة في UltraDB وتُستعاد بعد إعادة التشغيل)
 */
import { normalizeArabic } from "./normalizeArabic.js";
import { parseReminderInput } from "../modules/tools/daily_utilities.js";

const MAX_NOTES_PER_GROUP = 40;
const MAX_AUTOREPLIES_PER_GROUP = 40;
const MAX_CUSTOM_BADWORDS = 100;
const MAX_SCHEDULED_PER_GROUP = 20;
const AUTOREPLY_COOLDOWN_MS = 8_000;

const lastAutoReplyAt = new Map(); // chatId:trigger -> ts
const scheduledTimers = new Map(); // scheduleId -> timeout

function ensureGroupBucket(chatId) {
  if (!chatId) return null;
  if (!global.db) global.db = {};
  if (!global.db.groups) global.db.groups = {};
  if (!global.db.groups[chatId]) global.db.groups[chatId] = {};
  return global.db.groups[chatId];
}

/* ═══════════════ 1. ملاحظات المجموعة ═══════════════ */

export function saveGroupNote(chatId, rawName, rawContent, authorJid = "") {
  const name = String(rawName || "").trim().slice(0, 32);
  const content = String(rawContent || "").trim().slice(0, 1500);
  if (!name || !content) return { ok: false, error: "اكتب اسم الملاحظة ومحتواها: *.حفظ_ملاحظة القوانين | يمنع السبام*" };

  const g = ensureGroupBucket(chatId);
  g.notes ||= {};
  const key = normalizeArabic(name);
  if (!g.notes[key] && Object.keys(g.notes).length >= MAX_NOTES_PER_GROUP) {
    return { ok: false, error: `وصلت المجموعة للحد الأقصى للملاحظات (${MAX_NOTES_PER_GROUP}).` };
  }
  g.notes[key] = { name, content, updatedBy: authorJid, updatedAt: Date.now() };
  global.db?.touch?.();
  return { ok: true, note: g.notes[key] };
}

export function getGroupNote(chatId, rawName) {
  const g = global.db?.groups?.[chatId];
  if (!g?.notes) return null;
  return g.notes[normalizeArabic(rawName)] || null;
}

export function listGroupNotes(chatId) {
  const g = global.db?.groups?.[chatId];
  if (!g?.notes) return [];
  return Object.values(g.notes).filter((n) => n && n.name);
}

export function deleteGroupNote(chatId, rawName) {
  const g = global.db?.groups?.[chatId];
  const key = normalizeArabic(rawName);
  if (!g?.notes || !g.notes[key]) return { ok: false, error: "لم يتم العثور على ملاحظة بهذا الاسم." };
  const removed = g.notes[key];
  delete g.notes[key];
  global.db?.touch?.();
  return { ok: true, removed };
}

/* ═══════════════ 2. الردود التلقائية للمجموعة ═══════════════ */

export function addGroupAutoReply(chatId, rawTrigger, rawResponse, authorJid = "") {
  const trigger = String(rawTrigger || "").trim().slice(0, 48);
  const response = String(rawResponse || "").trim().slice(0, 1000);
  if (trigger.length < 2 || !response) {
    return { ok: false, error: "اكتب الكلمة المفتاحية والرد مفصولين بـ |: *.اضف_رد السلام | وعليكم السلام 🌹*" };
  }
  const g = ensureGroupBucket(chatId);
  g.autoReplies ||= {};
  const key = normalizeArabic(trigger);
  if (!g.autoReplies[key] && Object.keys(g.autoReplies).length >= MAX_AUTOREPLIES_PER_GROUP) {
    return { ok: false, error: `وصلت المجموعة للحد الأقصى للردود التلقائية (${MAX_AUTOREPLIES_PER_GROUP}).` };
  }
  g.autoReplies[key] = { trigger, response, createdBy: authorJid, createdAt: Date.now() };
  global.db?.touch?.();
  return { ok: true, entry: g.autoReplies[key] };
}

export function listGroupAutoReplies(chatId) {
  const g = global.db?.groups?.[chatId];
  if (!g?.autoReplies) return [];
  return Object.values(g.autoReplies).filter((r) => r && r.trigger);
}

export function deleteGroupAutoReply(chatId, rawTrigger) {
  const g = global.db?.groups?.[chatId];
  const key = normalizeArabic(rawTrigger);
  if (!g?.autoReplies || !g.autoReplies[key]) {
    return { ok: false, error: "لا يوجد رد تلقائي مسجّل لهذه الكلمة." };
  }
  const removed = g.autoReplies[key];
  delete g.autoReplies[key];
  global.db?.touch?.();
  return { ok: true, removed };
}

export function matchGroupAutoReply(chatId, incomingText, now = Date.now()) {
  const g = global.db?.groups?.[chatId];
  if (!g?.autoReplies) return null;
  const norm = normalizeArabic(incomingText);
  if (!norm) return null;

  const entry = g.autoReplies[norm];
  if (!entry) return null;

  const cdKey = `${chatId}:${norm}`;
  const lastAt = Number(lastAutoReplyAt.get(cdKey) || 0);
  if (now - lastAt < AUTOREPLY_COOLDOWN_MS) return null;
  lastAutoReplyAt.set(cdKey, now);
  if (lastAutoReplyAt.size > 1000) {
    lastAutoReplyAt.delete(lastAutoReplyAt.keys().next().value);
  }
  return entry;
}

export function clearAutoReplyCooldowns() {
  lastAutoReplyAt.clear();
}

/* ═══════════════ 3. نظام الاستطلاعات والتصويت ═══════════════ */

export function createGroupPoll(chatId, creatorJid, question, options = []) {
  const q = String(question || "").trim().slice(0, 160);
  const opts = options.map((o) => String(o || "").trim().slice(0, 80)).filter(Boolean);
  if (!q || opts.length < 2 || opts.length > 6) {
    return {
      ok: false,
      error: "اكتب السؤال و2 إلى 6 خيارات مفصولة بـ |.\nمثال: *.استطلاع أفضل أنمي؟ | ون بيس | ناروتو | هجوم العمالقة*",
    };
  }
  const g = ensureGroupBucket(chatId);
  g.activePoll = {
    id: `poll_${Date.now().toString(36)}`,
    question: q,
    options: opts,
    votes: {}, // voterJid -> optionIndex
    creator: creatorJid,
    createdAt: Date.now(),
    closed: false,
  };
  global.db?.touch?.();
  return { ok: true, poll: g.activePoll };
}

export function voteInGroupPoll(chatId, voterJid, choiceNum) {
  const g = global.db?.groups?.[chatId];
  const poll = g?.activePoll;
  if (!poll || poll.closed) {
    return { ok: false, error: "📭 لا يوجد استطلاع مفتوح في المجموعة حالياً." };
  }
  const idx = Number(String(choiceNum || "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))) - 1;
  if (!Number.isInteger(idx) || idx < 0 || idx >= poll.options.length) {
    return { ok: false, error: `اختر رقماً بين *1* و *${poll.options.length}*.` };
  }
  poll.votes ||= {};
  const changed = Object.prototype.hasOwnProperty.call(poll.votes, voterJid);
  poll.votes[voterJid] = idx;
  global.db?.touch?.();
  return { ok: true, poll, optionIndex: idx, optionLabel: poll.options[idx], changed };
}

export function getGroupPollResults(chatId) {
  const poll = global.db?.groups?.[chatId]?.activePoll;
  if (!poll) return null;
  const votes = poll.votes || {};
  const totalVotes = Object.keys(votes).length;
  const counts = poll.options.map(() => 0);
  for (const idx of Object.values(votes)) {
    if (Number.isInteger(idx) && idx >= 0 && idx < counts.length) counts[idx] += 1;
  }
  const breakdown = poll.options.map((label, i) => {
    const count = counts[i];
    const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
    return { index: i + 1, label, count, pct };
  });
  return { poll, totalVotes, breakdown };
}

export function closeGroupPoll(chatId) {
  const g = global.db?.groups?.[chatId];
  if (!g?.activePoll) return { ok: false, error: "لا يوجد استطلاع نشط لإغلاقه." };
  const results = getGroupPollResults(chatId);
  g.activePoll.closed = true;
  global.db?.touch?.();
  return { ok: true, results };
}

/* ═══════════════ 4. الكلمات الممنوعة المخصصة (متصلة بـ anti-insult.js مع مستوى لكل كلمة) ═══════════════ */

export const BADWORD_LEVELS = Object.freeze({
  "خفيف": { key: "light", label: "خفيف — مسموح دون عقوبة" },
  "متوسط": { key: "medium", label: "متوسط — تحذير عند الإساءة المتكررة" },
  "شديد": { key: "severe", label: "شديد — حذف الرسالة وعقوبة حسب إعدادات المجموعة" },
});

export function normalizeBadWordLevel(rawLevel, fallback = "شديد") {
  const key = String(rawLevel || "").trim();
  if (BADWORD_LEVELS[key]) return key;
  const lowered = key.toLowerCase();
  if (lowered === "light") return "خفيف";
  if (lowered === "medium") return "متوسط";
  if (lowered === "severe") return "شديد";
  return fallback;
}

export function getCustomBadWordLevel(chatId, rawWord) {
  const norm = normalizeArabic(rawWord);
  const list = global.db?.groups?.[chatId]?.customInsultWords;
  if (!Array.isArray(list)) return null;
  const entry = list.find((e) => (typeof e === "string" ? normalizeArabic(e) === norm : normalizeArabic(e?.word || "") === norm));
  if (!entry) return null;
  return normalizeBadWordLevel(typeof entry === "string" ? "شديد" : entry?.level);
}

function entryWord(entry) {
  return typeof entry === "string" ? entry : String(entry?.word || "");
}

export function addCustomBadWord(chatId, rawWord, rawLevel = "شديد") {
  const word = String(rawWord || "").trim().slice(0, 40);
  if (word.length < 2) return { ok: false, error: "اكتب كلمة ممنوعة لا تقل عن حرفين." };
  const level = normalizeBadWordLevel(rawLevel);
  const g = ensureGroupBucket(chatId);
  if (!Array.isArray(g.customInsultWords)) g.customInsultWords = [];
  const norm = normalizeArabic(word);
  if (g.customInsultWords.some((e) => normalizeArabic(entryWord(e)) === norm)) {
    return { ok: false, error: `الكلمة *${word}* موجودة بالفعل في القائمة.` };
  }
  if (g.customInsultWords.length >= MAX_CUSTOM_BADWORDS) {
    return { ok: false, error: `وصلت القائمة للحد الأقصى (${MAX_CUSTOM_BADWORDS} كلمة).` };
  }
  g.customInsultWords.push({ word, level });
  global.db?.touch?.();
  return { ok: true, word, level, total: g.customInsultWords.length };
}

export function setCustomBadWordLevel(chatId, rawWord, rawLevel) {
  const norm = normalizeArabic(rawWord);
  const level = normalizeBadWordLevel(rawLevel, "");
  if (!level) {
    return { ok: false, error: `المستوى غير صالح. المتاح: *${Object.keys(BADWORD_LEVELS).join(" · ")}*.` };
  }
  const g = ensureGroupBucket(chatId);
  if (!Array.isArray(g.customInsultWords) || !g.customInsultWords.length) {
    return { ok: false, error: "قائمة الكلمات الممنوعة المخصصة فارغة." };
  }
  const entry = g.customInsultWords.find((e) => normalizeArabic(entryWord(e)) === norm);
  if (!entry) {
    return { ok: false, error: "الكلمة غير موجودة في قائمة الكلمات الممنوعة." };
  }
  if (typeof entry === "string") {
    const idx = g.customInsultWords.indexOf(entry);
    g.customInsultWords[idx] = { word: entry, level };
  } else {
    entry.level = level;
  }
  global.db?.touch?.();
  return { ok: true, word: entryWord(entry), level };
}

export function removeCustomBadWord(chatId, rawWord) {
  const g = global.db?.groups?.[chatId];
  if (!Array.isArray(g?.customInsultWords) || !g.customInsultWords.length) {
    return { ok: false, error: "قائمة الكلمات الممنوعة المخصصة فارغة." };
  }
  const norm = normalizeArabic(rawWord);
  const before = g.customInsultWords.length;
  g.customInsultWords = g.customInsultWords.filter((e) => normalizeArabic(entryWord(e)) !== norm);
  if (g.customInsultWords.length === before) {
    return { ok: false, error: "الكلمة غير موجودة في قائمة الكلمات الممنوعة." };
  }
  global.db?.touch?.();
  return { ok: true, remaining: g.customInsultWords.length };
}

export function listCustomBadWords(chatId) {
  const list = global.db?.groups?.[chatId]?.customInsultWords;
  if (!Array.isArray(list)) return [];
  return list.map((e) => (typeof e === "string" ? { word: e, level: "شديد" } : { word: String(e?.word || ""), level: normalizeBadWordLevel(e?.level) }));
}

/* ═══════════════════ 4.ب إعدادات وسجل منع الشتائم (سلّم العقوبات التدريجي) ═══════════════════ */

export const ANTIBAD_DEFAULTS = Object.freeze({ muteMinutes: 30, resetHours: 24, punishAdmins: false });
export const ANTIBAD_LIMITS = Object.freeze({ muteMinutes: [5, 1440], resetHours: [1, 720], logCap: 50 });

function clampInt(value, [min, max], fallback) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function getAntibadConfig(chatId) {
  const c = global.db?.groups?.[chatId]?.antibadConfig || {};
  return {
    muteMinutes: clampInt(c.muteMinutes, ANTIBAD_LIMITS.muteMinutes, ANTIBAD_DEFAULTS.muteMinutes),
    resetHours: clampInt(c.resetHours, ANTIBAD_LIMITS.resetHours, ANTIBAD_DEFAULTS.resetHours),
    punishAdmins: Boolean(c.punishAdmins),
  };
}

function setAntibadConfigField(chatId, field, value) {
  const g = ensureGroupBucket(chatId);
  const cfg = { ...(g.antibadConfig || {}), [field]: value };
  g.antibadConfig = cfg;
  global.db?.touch?.();
  return getAntibadConfig(chatId);
}

export function setAntibadMuteMinutes(chatId, minutes) {
  if (!Number.isFinite(Number(minutes))) {
    return { ok: false, error: `اكتب عدد الدقائق بالأرقام (بين *${ANTIBAD_LIMITS.muteMinutes[0]}* و *${ANTIBAD_LIMITS.muteMinutes[1]}*).` };
  }
  const cfg = setAntibadConfigField(chatId, "muteMinutes", clampInt(minutes, ANTIBAD_LIMITS.muteMinutes, ANTIBAD_DEFAULTS.muteMinutes));
  return { ok: true, muteMinutes: cfg.muteMinutes };
}

export function setAntibadResetHours(chatId, hours) {
  if (!Number.isFinite(Number(hours))) {
    return { ok: false, error: `اكتب عدد الساعات بالأرقام (بين *${ANTIBAD_LIMITS.resetHours[0]}* و *${ANTIBAD_LIMITS.resetHours[1]}*).` };
  }
  const cfg = setAntibadConfigField(chatId, "resetHours", clampInt(hours, ANTIBAD_LIMITS.resetHours, ANTIBAD_DEFAULTS.resetHours));
  return { ok: true, resetHours: cfg.resetHours };
}

export function toggleAntibadPunishAdmins(chatId, enabled) {
  const cfg = setAntibadConfigField(chatId, "punishAdmins", Boolean(enabled));
  return { ok: true, punishAdmins: cfg.punishAdmins };
}

export function pushBadWordLog(chatId, entry) {
  const g = ensureGroupBucket(chatId);
  if (!Array.isArray(g.badWordLog)) g.badWordLog = [];
  g.badWordLog.push({ at: Date.now(), ...entry });
  if (g.badWordLog.length > ANTIBAD_LIMITS.logCap) g.badWordLog = g.badWordLog.slice(-ANTIBAD_LIMITS.logCap);
  global.db?.touch?.();
}

export function getBadWordLog(chatId) {
  const log = global.db?.groups?.[chatId]?.badWordLog;
  return Array.isArray(log) ? [...log] : [];
}

export function clearAntibadOffenses(chatId, jid = null) {
  const g = global.db?.groups?.[chatId];
  if (!g) return { ok: false, cleared: 0 };
  let cleared = 0;
  if (jid) {
    if (g.badWordOffenses?.[jid]) { delete g.badWordOffenses[jid]; cleared = 1; }
  } else {
    cleared = Object.keys(g.badWordOffenses || {}).length;
    if (g.badWordOffenses) delete g.badWordOffenses;
  }
  global.db?.touch?.();
  return { ok: true, cleared };
}

/* ═══════════════ 5. جدولة رسائل المجموعة (مستمرة بعد إعادة التشغيل) ═══════════════ */

function ensureScheduledStore() {
  if (!global.db) global.db = {};
  if (!Array.isArray(global.db.scheduledMessages)) global.db.scheduledMessages = [];
  return global.db.scheduledMessages;
}

export function armScheduledRecord(record, conn) {
  if (!record?.id) return;
  if (scheduledTimers.has(record.id)) {
    clearTimeout(scheduledTimers.get(record.id));
  }
  const delay = Math.max(500, Number(record.sendAt || 0) - Date.now());
  const timer = setTimeout(async () => {
    scheduledTimers.delete(record.id);
    try {
      if (conn && typeof conn.sendMessage === "function") {
        await conn.sendMessage(record.chatId, {
          text: `📢 *رسالة مجدولة للمجموعة*\n\n${record.text}`,
        });
      }
    } catch {}
    const list = ensureScheduledStore();
    global.db.scheduledMessages = list.filter((x) => x.id !== record.id);
    global.db?.touch?.();
  }, delay);
  timer.unref?.();
  scheduledTimers.set(record.id, timer);
}

export function createScheduledMessage(chatId, creatorJid, durationRaw, messageText, conn, { now = Date.now() } = {}) {
  const parsed = parseReminderInput(`${String(durationRaw || "").trim()} ${String(messageText || "").trim()}`);
  if (!parsed) {
    return {
      ok: false,
      error: "صيغة المدة غير صحيحة.\nمثال: *.جدولة_رسالة 30د | تبدأ المسابقة الآن!*",
    };
  }
  const list = ensureScheduledStore();
  const groupCount = list.filter((x) => x.chatId === chatId).length;
  if (groupCount >= MAX_SCHEDULED_PER_GROUP) {
    return { ok: false, error: `بلغت المجموعة الحد الأقصى للرسائل المجدولة (${MAX_SCHEDULED_PER_GROUP}).` };
  }
  const record = {
    id: `sch_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    chatId,
    creatorJid,
    text: String(messageText || parsed.message).trim().slice(0, 1200),
    label: parsed.label,
    createdAt: now,
    sendAt: now + parsed.ms,
  };
  list.push(record);
  global.db?.touch?.();
  if (conn) armScheduledRecord(record, conn);
  return { ok: true, record };
}

export function listScheduledMessages(chatId) {
  return ensureScheduledStore().filter((x) => x && x.chatId === chatId);
}

export function deleteScheduledMessage(chatId, indexOrId) {
  const list = ensureScheduledStore();
  const groupItems = list.filter((x) => x && x.chatId === chatId);
  const num = Number(String(indexOrId || "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
  const target =
    (Number.isInteger(num) && num >= 1 && num <= groupItems.length ? groupItems[num - 1] : null) ||
    groupItems.find((x) => x.id === indexOrId);
  if (!target) return { ok: false, error: "لم يتم العثور على رسالة مجدولة بهذا الرقم." };

  if (scheduledTimers.has(target.id)) {
    clearTimeout(scheduledTimers.get(target.id));
    scheduledTimers.delete(target.id);
  }
  global.db.scheduledMessages = list.filter((x) => x.id !== target.id);
  global.db?.touch?.();
  return { ok: true, removed: target };
}

export function restoreScheduledMessages(conn, now = Date.now()) {
  const list = ensureScheduledStore();
  // الإبقاء على الرسائل التي لم يمضِ على موعدها أكثر من دقيقة واحدة فقط
  const valid = list.filter((x) => x && Number(x.sendAt) > now - 60_000);
  if (valid.length !== list.length) {
    global.db.scheduledMessages = valid;
    global.db?.touch?.();
  }
  for (const rec of valid) {
    armScheduledRecord(rec, conn);
  }
  return valid.length;
}

export function clearScheduledTimers() {
  for (const t of scheduledTimers.values()) clearTimeout(t);
  scheduledTimers.clear();
}
