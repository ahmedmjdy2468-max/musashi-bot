/**
 * 🛠️ MUSASHI BOT · core/devpanel.js
 * لوحة المطور — منطق مشترك بين واتساب والويب (لا منطق مكرر):
 * - وضع الصيانة: يُطفئ كل الأوامر مؤقتاً عدا قائمة مستثناة (أوامر المالك والطوارئ)
 *   عبر before hook في modules/auto/00-maintenance.js — والرد رسالة أنيقة موحّدة.
 * - سجل مطور (devLog آخر 50 عملية: تشغيل/إيقاف صيانة، من الويب أم المحادثة).
 * - إحصائيات مجمّعة (مستخدمون/مجموعات/بنك/ذاكرة/وقت التشغيل) لكل من البطاقة والصفحة.
 * الحالة تُخزَّن في global.db.settings.maintenance — تبقى بعد إعادة التشغيل (UltraDB).
 */
import { resolveInstanceOwner, isInstanceOwner, isPrimaryBotOwner } from "./config.js";

export const DEV_LOG_LIMIT = 50;
export const DEV_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // جلسة لوحة الويب 7 أيام (مفتوحة عملياً بطلب المالك)

/** أوامر تبقى تعمل أثناء الصيانة (المالك + الطوارئ + القوائم الأساسية). */
export const MAINTENANCE_EXEMPT = new Set([
  "اوامر", "الاوامر", "القائمه", "قائمه", "القائمة_الرئيسيه", "menu", "المهام",
  "مساعده", "help", "شرح", "بحث_امر",
  "المطور", "مطور", "المالك", "لوحه_المطور", "لوحة_المطور", "صيانه", "صيانة",
  "الوضع", "تفعيل", "التفعيل", "تعطيل", "ايقاف", "تشغيل", "تحكم", "الميزات", "ميزات", "features",
  "بنج", "ping", "تشخيص", "بوم", "الاعدادات", "لوحه", "اسم_المالك", "احصائيات", "stats",
]);

/* ═══════════ تخزين ═══════════ */

function settingsStore() {
  global.db ??= {};
  global.db.settings ??= {};
  return global.db.settings;
}

function devStore() {
  const s = settingsStore();
  s.maintenance ??= { on: false, reason: "", since: 0 };
  s.devLog ??= [];
  return s;
}

export function getMaintenance() {
  const s = devStore();
  return {
    on: s.maintenance.on === true,
    reason: String(s.maintenance.reason || ""),
    since: Number(s.maintenance.since || 0),
  };
}

export function isMaintenanceOn() {
  return devStore().maintenance.on === true;
}

/** تشغيل/إيقاف الصيانة — ذري وبسيط. reason اختياري. */
export function setMaintenance(on, reason = "", { source = "chat" } = {}) {
  const s = devStore();
  s.maintenance = {
    on: on === true,
    reason: on === true ? String(reason || "").slice(0, 120) : "",
    since: on === true ? Date.now() : 0,
  };
  global.db.touch?.();
  pushDevLog({ op: on ? "تشغيل الصيانة" : "إيقاف الصيانة", source, by: "" });
  return getMaintenance();
}

export function pushDevLog(entry) {
  const s = devStore();
  s.devLog.push({ at: Date.now(), ...entry });
  if (s.devLog.length > DEV_LOG_LIMIT) s.devLog.splice(0, s.devLog.length - DEV_LOG_LIMIT);
  global.db.touch?.();
}

export function getDevLog(limit = 20) {
  const log = devStore().devLog;
  return log.slice(-Math.max(1, Math.min(limit, DEV_LOG_LIMIT))).reverse();
}

/** هل يُسمح لهذا الأمر أثناء الصيانة؟ (المالك يمر دائماً — يُفحص في الـ hook) */
export function isCommandExemptFromMaintenance(command) {
  return MAINTENANCE_EXEMPT.has(String(command || "").toLowerCase());
}

/** التحقق أن المُصدِر مالك أساسي (للوحة الويب — بلا bot/conn). */
export function isDevOwnerJid(jid) {
  try {
    return Boolean(isPrimaryBotOwner(jid, {}) || isInstanceOwner(jid, {}));
  } catch {
    return false;
  }
}

/* ═══════════ إحصائيات ═══════════ */

function fmtUptime(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h}س ${String(m).padStart(2, "0")}د`;
}

/** إحصائيات مجمّعة للبطاقة وصفحة الويب — نفس المصدر تماماً. */
export function collectDevStats() {
  const db = global.db || {};
  const users = Object.keys(db.users || {}).length;
  const groups = Object.keys(db.groups || {}).length;
  let bankTotal = 0;
  for (const acc of Object.values(db.bank?.accounts || {})) bankTotal += Number(acc?.balance || 0);
  const history = db.games?.history || {};
  let gameRounds = 0;
  for (const list of Object.values(history)) gameRounds += Array.isArray(list) ? list.length : 0;
  const maint = getMaintenance();
  let memRss = 0;
  try { memRss = Math.round(process.memoryUsage().rss / 1024 / 1024); } catch {}
  return {
    users,
    groups,
    bankTotal,
    gameRounds,
    uptimeSec: Math.floor(process.uptime()),
    uptimeLabel: fmtUptime(process.uptime()),
    memRss,
    nodeVersion: process.version,
    maintenance: maint,
  };
}

/** اسم المالك الحالي (للعرض في البطاقة والصفحة). */
export function devOwnerName({ bot, conn } = {}) {
  try {
    return resolveInstanceOwner({ bot, conn })?.ownerName || "المالك";
  } catch {
    return "المالك";
  }
}
