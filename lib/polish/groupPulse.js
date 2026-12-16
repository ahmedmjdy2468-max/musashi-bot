/**
 * 🔱 MUSASHI BOT · lib/polish/groupPulse.js
 * «نبض المجموعة»: إحصائيات أعمق من التقرير الأسبوعي الحالي
 * (core/groupWeeklyStats.js) دون تكراره: ساعات الذروة، أيام النشاط،
 * تنوّع الأعضاء، ونموّ الأسبوع مقابل سابقه. تنفيذ أصلي.
 * يُغذّى بخطّاف واحد: noteGroupPulse(chatId, {sender, isCommand, isMedia})
 * من معالج الرسائل (انظر INSTALL.md). بلا تغذية يعرض حالة فارغة صادقة.
 */
import { polishStore, touch, dayKey } from "./store.js";

export const PULSE_KEEP_DAYS = 35;
export const PULSE_TOP_MEMBERS = 5;

function pulseRoot(db) {
  const root = polishStore(db);
  if (!root.groupPulse || typeof root.groupPulse !== "object") root.groupPulse = {};
  return root.groupPulse;
}

function ensureGroup(db, chatId) {
  const root = pulseRoot(db);
  if (!root[chatId] || typeof root[chatId] !== "object") {
    root[chatId] = { days: {}, hours: Array(24).fill(0), members: {}, total: 0 };
  }
  const g = root[chatId];
  if (!Array.isArray(g.hours) || g.hours.length !== 24) g.hours = Array(24).fill(0);
  if (!g.days || typeof g.days !== "object") g.days = {};
  if (!g.members || typeof g.members !== "object") g.members = {};
  return g;
}

function prune(g, now) {
  const cutoff = dayKey(now - PULSE_KEEP_DAYS * 86400000);
  for (const day of Object.keys(g.days)) if (day < cutoff) delete g.days[day];
}

/**
 * تسجيل نشاط رسالة واحدة. tzOffsetHours: إزاحة توقيت المجموعة عن UTC
 * (عُمان +4 افتراضياً بما يناسب جمهور البوت؛ قابلة للتغيير من المستدعي).
 */
export function noteGroupPulse(chatId, { sender = "", isCommand = false, isMedia = false, db, now = Date.now(), tzOffsetHours = 4 } = {}) {
  if (!chatId || !String(chatId).endsWith("@g.us")) return false;
  const g = ensureGroup(db, chatId);
  const today = dayKey(now);
  const day = g.days[today] || (g.days[today] = { messages: 0, commands: 0, media: 0, members: {} });
  day.messages += 1;
  if (isCommand) day.commands += 1;
  if (isMedia) day.media += 1;
  if (sender) {
    day.members[sender] = 1;
    g.members[sender] = (Number(g.members[sender]) || 0) + 1;
  }
  const hour = (new Date(now).getUTCHours() + tzOffsetHours + 24) % 24;
  g.hours[hour] += 1;
  g.total = (Number(g.total) || 0) + 1;
  prune(g, now);
  touch(db);
  return true;
}

function sumRange(g, fromDay, toDay) {
  let messages = 0, commands = 0, media = 0, activeDays = 0;
  const members = new Set();
  for (const [day, d] of Object.entries(g.days)) {
    if (day < fromDay || day > toDay) continue;
    messages += d.messages || 0; commands += d.commands || 0; media += d.media || 0;
    if ((d.messages || 0) > 0) activeDays += 1;
    for (const jid of Object.keys(d.members || {})) members.add(jid);
  }
  return { messages, commands, media, activeDays, uniqueMembers: members.size };
}

export function getGroupPulse(chatId, { db, now = Date.now() } = {}) {
  if (!chatId || !String(chatId).endsWith("@g.us")) return null;
  const g = ensureGroup(db, chatId);
  prune(g, now);
  const today = dayKey(now);
  const weekAgo = dayKey(now - 6 * 86400000);
  const prevFrom = dayKey(now - 13 * 86400000);
  const prevTo = dayKey(now - 7 * 86400000);
  const week = sumRange(g, weekAgo, today);
  const prev = sumRange(g, prevFrom, prevTo);
  const growthPct = prev.messages > 0
    ? Math.round(((week.messages - prev.messages) / prev.messages) * 100)
    : null;
  let peakHour = -1, peakCount = 0;
  g.hours.forEach((count, hour) => { if (count > peakCount) { peakCount = count; peakHour = hour; } });
  const topMembers = Object.entries(g.members)
    .map(([jid, count]) => ({ jid, count: Number(count) || 0 }))
    .sort((a, b) => b.count - a.count)
    .slice(0, PULSE_TOP_MEMBERS);
  return {
    hasData: (Number(g.total) || 0) > 0,
    total: Number(g.total) || 0,
    today: g.days[today] ? { messages: g.days[today].messages || 0, commands: g.days[today].commands || 0 } : { messages: 0, commands: 0 },
    week, prevWeekMessages: prev.messages, growthPct,
    peakHour: peakCount > 0 ? peakHour : null,
    topMembers,
  };
}
