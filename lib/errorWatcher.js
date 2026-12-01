/**
 * 🛡️ MUSASHI BOT · lib/errorWatcher.js
 * V6.4 — مراقب أخطاء استباقي: يراقب سجل الأخطاء المنقّى في core/analytics.js
 * وعند تجمّع أخطاء جديدة يفوق الحد المسموح يرسل تنبيهاً عربياً موجزاً للمالك
 * عبر قناة global.__mstNotify (النص مقتطع ومنقّى مسبقاً بلا أسرار).
 * إضافي بالكامل: لا يعدّل أي أمر قديم ولا يلمس UltraDB للقراءة فقط عبر getRecentErrors.
 */
import { getRecentErrors } from "../core/analytics.js";

export const ERROR_WATCH_INTERVAL_MS = 5 * 60 * 1000;
export const ERROR_WATCH_THRESHOLD = 5;
export const ERROR_WATCH_COOLDOWN_MS = 30 * 60 * 1000;
export const ERROR_WATCH_MAX_LINES = 10;
export const ERROR_WATCH_MAX_PENDING = 30;
export const ERROR_WATCH_MAX_SEEN = 500;

let seen = new Set();
let pending = [];
let lastNotifiedAt = 0;
let timer = null;

export function resolveOwnerJid() {
  return global.db?.settings?.ownerJid || "";
}

function signatureOf(rec) {
  return `${rec?.at || 0}|${rec?.file || "runtime"}|${rec?.command || "system"}|${rec?.error || ""}`;
}

function lineOf(rec, index) {
  return [
    `*${index + 1}.* 📂 \`${rec?.file || "runtime"}\` · 🌱 \`${rec?.command || "system"}\``,
    `   ❌ ${String(rec?.error || "غير محدد").slice(0, 120)}`,
  ].join("\n");
}

/**
 * فحص واحد للسجل — يعيد { notified, newErrors, pending } ويمكن استدعاؤه من الاختبارات مباشرة.
 */
export function checkErrorSpikeOnce(now = Date.now()) {
  const items = getRecentErrors(50) || [];
  const fresh = [];
  for (const rec of items) {
    const sig = signatureOf(rec);
    if (seen.has(sig)) continue;
    seen.add(sig);
    fresh.push(rec);
  }
  if (seen.size > ERROR_WATCH_MAX_SEEN) {
    seen = new Set([...seen].slice(-Math.floor(ERROR_WATCH_MAX_SEEN / 2)));
  }
  if (fresh.length) {
    pending.push(...fresh.map((rec, i) => ({ rec, sig: signatureOf(rec), i })));
    if (pending.length > ERROR_WATCH_MAX_PENDING) {
      pending = pending.slice(-ERROR_WATCH_MAX_PENDING);
    }
  }
  const result = { notified: false, newErrors: fresh.length, pending: pending.length };
  if (pending.length < ERROR_WATCH_THRESHOLD) return result;
  if (lastNotifiedAt && now - lastNotifiedAt < ERROR_WATCH_COOLDOWN_MS) return result;
  const ownerJid = resolveOwnerJid();
  const notify = global.__mstNotify;
  if (!ownerJid || typeof notify !== "function") return result;
  const lines = pending.slice(0, ERROR_WATCH_MAX_LINES).map((p, i) => lineOf(p.rec, i));
  const extra = pending.length - lines.length;
  const text = [
    `🚨 *مراقب الأخطاء:* رُصد ${pending.length} خطأ جديد خلال آخر فترة.`,
    ...lines,
    extra > 0 ? `… و${extra} أخطاء أخرى.` : "",
    `\n💡 استخدم \`.الايرورات\` لعرض السجل الكامل.`,
  ]
    .filter(Boolean)
    .join("\n");
  try {
    notify(ownerJid, text);
  } catch {}
  lastNotifiedAt = now;
  pending = [];
  result.notified = true;
  result.pending = 0;
  return result;
}

export function startErrorWatcher() {
  if (timer) return timer;
  timer = setInterval(() => {
    try {
      checkErrorSpikeOnce();
    } catch {}
  }, ERROR_WATCH_INTERVAL_MS);
  if (typeof timer.unref === "function") timer.unref();
  return timer;
}

export function stopErrorWatcher() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

export function resetErrorWatcherForTests() {
  stopErrorWatcher();
  seen = new Set();
  pending = [];
  lastNotifiedAt = 0;
}

const errorWatcher = {
  ERROR_WATCH_INTERVAL_MS,
  ERROR_WATCH_THRESHOLD,
  ERROR_WATCH_COOLDOWN_MS,
  resolveOwnerJid,
  checkErrorSpikeOnce,
  startErrorWatcher,
  stopErrorWatcher,
  resetErrorWatcherForTests,
};

export default errorWatcher;
