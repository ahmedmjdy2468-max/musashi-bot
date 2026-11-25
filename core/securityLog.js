/**
 * 🔱 MUSASHI BOT · core/securityLog.js
 * سجل الأحداث الأمنية الموحّد (محدود الحجم لحماية RAM والقرص).
 */
const MAX_SECURITY_EVENTS = 300;

function ensureLogs() {
  if (!global.db) global.db = {};
  if (!Array.isArray(global.db.securityLogs)) {
    global.db.securityLogs = [];
  }
  return global.db.securityLogs;
}

export function recordSecurityEvent({
  chatId = "",
  sender = "",
  type = "violation",
  reason = "",
  action = "warn",
  count = 0,
} = {}) {
  const logs = ensureLogs();
  const entry = {
    at: Date.now(),
    chatId: String(chatId || ""),
    sender: String(sender || ""),
    type: String(type || "violation"),
    reason: String(reason || ""),
    action: String(action || "warn"),
    count: Number(count) || 0,
  };
  logs.push(entry);
  if (logs.length > MAX_SECURITY_EVENTS) {
    logs.splice(0, logs.length - MAX_SECURITY_EVENTS);
  }
  global.db?.touch?.();
  return entry;
}

export function getSecurityEvents({ chatId = null, limit = 15 } = {}) {
  const logs = ensureLogs();
  const filtered = chatId ? logs.filter((e) => e.chatId === chatId) : logs;
  return filtered.slice(-Math.max(1, limit)).reverse();
}

export function getSecuritySummary() {
  const logs = ensureLogs();
  const byType = {};
  for (const e of logs) {
    byType[e.type] = (byType[e.type] || 0) + 1;
  }
  return { total: logs.length, byType };
}
