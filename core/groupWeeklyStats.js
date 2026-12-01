/**
 * 📊 MUSASHI BOT · core/groupWeeklyStats.js
 * V6.8 — إحصائيات المجموعات وتقارير النشاط الأسبوعية:
 * عدّادات أسبوعية لكل مجموعة (رسائل/أوامر/أكثر الأعضاء تفاعلاً) في UltraDB،
 * مع أرشفة تلقائية لآخر أسبوع عند بداية أسبوع جديد (الإثنين UTC) والاحتفاظ بآخر 4 أسابيع.
 * إضافي بالكامل: لا يعدّل أي نظام قديم — قراءة/كتابة مفاتيح جديدة فقط.
 */
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const GROUP_WEEKLY_KEEP_ARCHIVES = 4;
export const GROUP_WEEKLY_TOP_USERS = 5;

export function weekKey(now = Date.now()) {
  const d = new Date(now);
  const day = (d.getUTCDay() + 6) % 7;
  const monday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day);
  return `w${monday}`;
}

function stores() {
  if (!global.db) global.db = {};
  if (!global.db.groupWeekly || typeof global.db.groupWeekly !== "object") global.db.groupWeekly = {};
  if (!global.db.groupWeeklyArchive || typeof global.db.groupWeeklyArchive !== "object") {
    global.db.groupWeeklyArchive = {};
  }
  return { current: global.db.groupWeekly, archive: global.db.groupWeeklyArchive };
}

function topUsersOf(entry, limit = GROUP_WEEKLY_TOP_USERS) {
  return Object.entries(entry.users || {})
    .map(([jid, count]) => ({ jid, count: Number(count) || 0 }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

function ensureEntry(chatId, now) {
  const { current, archive } = stores();
  if (!current[chatId] || typeof current[chatId] !== "object") current[chatId] = {};
  const entry = current[chatId];
  const key = weekKey(now);
  if (entry.weekKey !== key) {
    if (entry.weekKey && Number(entry.messages || 0) > 0) {
      if (!archive[chatId] || typeof archive[chatId] !== "object") archive[chatId] = {};
      archive[chatId][entry.weekKey] = {
        messages: Number(entry.messages) || 0,
        commands: Number(entry.commands) || 0,
        topUsers: topUsersOf(entry),
      };
      const keys = Object.keys(archive[chatId]).sort();
      while (keys.length > GROUP_WEEKLY_KEEP_ARCHIVES) {
        delete archive[chatId][keys.shift()];
      }
    }
    entry.weekKey = key;
    entry.messages = 0;
    entry.commands = 0;
    entry.users = {};
    global.db?.touch?.();
  }
  if (!entry.users || typeof entry.users !== "object") entry.users = {};
  return entry;
}

export function noteGroupActivity(chatId, { sender = "", isCommand = false, now = Date.now() } = {}) {
  if (!chatId || !String(chatId).endsWith("@g.us")) return false;
  const entry = ensureEntry(chatId, now);
  entry.messages = (Number(entry.messages) || 0) + 1;
  if (isCommand) entry.commands = (Number(entry.commands) || 0) + 1;
  if (sender && typeof sender === "string") {
    entry.users[sender] = (Number(entry.users[sender]) || 0) + 1;
  }
  global.db?.touch?.();
  return true;
}

export function getGroupWeeklyReport(chatId, now = Date.now()) {
  if (!chatId) return null;
  const entry = ensureEntry(chatId, now);
  const { archive } = stores();
  const previousKey = weekKey(now - WEEK_MS);
  return {
    chatId,
    weekKey: entry.weekKey,
    messages: Number(entry.messages) || 0,
    commands: Number(entry.commands) || 0,
    topUsers: topUsersOf(entry),
    previous: archive?.[chatId]?.[previousKey] || null,
  };
}

export function resetGroupWeeklyStatsForTests() {
  if (global.db) {
    delete global.db.groupWeekly;
    delete global.db.groupWeeklyArchive;
  }
}

const groupWeeklyStats = {
  WEEK_MS,
  GROUP_WEEKLY_KEEP_ARCHIVES,
  GROUP_WEEKLY_TOP_USERS,
  weekKey,
  noteGroupActivity,
  getGroupWeeklyReport,
  resetGroupWeeklyStatsForTests,
};

export default groupWeeklyStats;
