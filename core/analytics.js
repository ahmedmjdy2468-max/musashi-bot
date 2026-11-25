/**
 * 🔱 MUSASHI BOT · core/analytics.js
 * نظام الإحصائيات التحليلية وسجل الأخطاء المنقّى للمالك (محدود الحجم، بدون كشف أسرار أو بيانات حساسة).
 */
const MAX_KEYS = 400;
const MAX_RECENT_ERRORS = 50;

function sanitizeErrorText(raw) {
  return String(raw || "")
    .replace(/(Bearer\s+)[A-Za-z0-9._\-]+/gi, "$1[REDACTED]")
    .replace(/([A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASS|AUTH)[A-Z0-9_]*\s*[=:]\s*)[^\s,;]+/gi, "$1[REDACTED]")
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, "[REDACTED_API_KEY]")
    .replace(/sk-[0-9A-Za-z\-_]{16,}/g, "[REDACTED_API_KEY]")
    .replace(/gsk_[0-9A-Za-z\-_]{16,}/g, "[REDACTED_API_KEY]")
    .slice(0, 260);
}

function ensureAnalytics() {
  if (!global.db) global.db = {};
  if (!global.db.analytics || typeof global.db.analytics !== "object") {
    global.db.analytics = {};
  }
  const a = global.db.analytics;
  if (!a.commands || typeof a.commands !== "object") a.commands = {};
  if (!a.groups || typeof a.groups !== "object") a.groups = {};
  if (!a.users || typeof a.users !== "object") a.users = {};
  if (!Array.isArray(a.recentErrors)) a.recentErrors = [];
  if (typeof a.totalMessages !== "number") a.totalMessages = 0;
  if (typeof a.totalViolations !== "number") a.totalViolations = 0;
  if (typeof a.duplicatesDeleted !== "number") a.duplicatesDeleted = 0;
  if (typeof a.totalErrors !== "number") a.totalErrors = 0;
  return a;
}

function pruneMap(obj, maxKeys = MAX_KEYS) {
  const entries = Object.entries(obj);
  if (entries.length <= maxKeys) return;
  entries.sort((a, b) => Number(b[1] || 0) - Number(a[1] || 0));
  for (const [k] of entries.slice(maxKeys)) delete obj[k];
}

export function trackMessageActivity({ chatId = "", sender = "", isGroup = false } = {}) {
  const a = ensureAnalytics();
  a.totalMessages += 1;
  if (isGroup && chatId) {
    a.groups[chatId] = (Number(a.groups[chatId]) || 0) + 1;
    pruneMap(a.groups);
  }
  if (sender) {
    a.users[sender] = (Number(a.users[sender]) || 0) + 1;
    pruneMap(a.users);
  }
  global.db?.touch?.();
}

export function trackCommandUsage(command) {
  const cmd = String(command || "").trim().toLowerCase();
  if (!cmd) return;
  const a = ensureAnalytics();
  a.commands[cmd] = (Number(a.commands[cmd]) || 0) + 1;
  pruneMap(a.commands);
  global.db?.touch?.();
}

export function trackViolation({ isDuplicate = false } = {}) {
  const a = ensureAnalytics();
  a.totalViolations += 1;
  if (isDuplicate) a.duplicatesDeleted += 1;
  global.db?.touch?.();
}

export function trackError(details = null) {
  const a = ensureAnalytics();
  a.totalErrors += 1;
  if (details && typeof details === "object") {
    a.recentErrors.push({
      at: Date.now(),
      command: String(details.command || "system").slice(0, 40),
      file: String(details.file || "runtime").slice(0, 80),
      error: sanitizeErrorText(details.error?.message || details.error || "Unknown error"),
    });
    if (a.recentErrors.length > MAX_RECENT_ERRORS) {
      a.recentErrors.splice(0, a.recentErrors.length - MAX_RECENT_ERRORS);
    }
  }
  global.db?.touch?.();
}

export function recordCommandError({ command = "system", file = "runtime", error = "" } = {}) {
  trackError({ command, file, error });
}

export function getRecentErrors(limit = 15) {
  const a = ensureAnalytics();
  return a.recentErrors.slice(-Math.max(1, Math.min(MAX_RECENT_ERRORS, limit))).reverse();
}

export function clearRecentErrors() {
  const a = ensureAnalytics();
  a.recentErrors = [];
  global.db?.touch?.();
}

export function getAnalyticsSnapshot() {
  const a = ensureAnalytics();
  const top = (obj, n = 5) =>
    Object.entries(obj || {})
      .sort((x, y) => Number(y[1] || 0) - Number(x[1] || 0))
      .slice(0, n);

  return {
    totalMessages: a.totalMessages,
    totalViolations: a.totalViolations,
    duplicatesDeleted: a.duplicatesDeleted,
    totalErrors: a.totalErrors,
    recentErrorsCount: a.recentErrors.length,
    topCommands: top(a.commands, 6),
    topGroups: top(a.groups, 5),
    topUsers: top(a.users, 5),
  };
}
