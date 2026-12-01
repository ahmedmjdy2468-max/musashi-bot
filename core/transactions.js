/**
 * 🗡 MUSASHI BOT · core/transactions.js
 * سجل المعاملات المالية الموحد (دفتر حسابات دائم داخل UltraDB).
 * - كل عملية كوكيز (منح، شراء، تحويل، سحب غاتشا) تُسجَّل هنا.
 * - سجل محدود الحجم لكل مستخدم + سجل عالمي أخير لحماية RAM والقرص.
 * - لا يُلقي أخطاء أبداً: تسجيل المعاملة لا يجوز أن يعطّل العملية المالية نفسها.
 */

const MAX_PER_USER = 50;
const MAX_GLOBAL = 400;

function ensureStore() {
  if (!global.db) return null;
  if (!global.db.transactions || typeof global.db.transactions !== "object") {
    global.db.transactions = {};
  }
  if (!Array.isArray(global.db.recentTransactions)) {
    global.db.recentTransactions = [];
  }
  return global.db;
}

/**
 * تسجيل معاملة مالية.
 * @param {string} jid      حساب صاحب المحفظة الأساسي.
 * @param {object} opts     { type, direction: "in"|"out", amount, counterparty, note, at }
 */
export function recordTransaction(jid, { type = "general", direction = "in", amount = 0, counterparty = "", note = "", at = Date.now() } = {}) {
  try {
    const db = ensureStore();
    if (!db) return null;
    const amt = Math.floor(Number(amount) || 0);
    if (!jid || typeof jid !== "string" || !amt) return null;

    const entry = {
      at,
      type: String(type).slice(0, 40),
      dir: direction === "out" ? "out" : "in",
      amount: amt,
      counterparty: String(counterparty || "").slice(0, 64),
      note: String(note || "").slice(0, 120),
    };

    const userLog = db.transactions[jid];
    if (Array.isArray(userLog)) {
      userLog.push(entry);
      if (userLog.length > MAX_PER_USER) userLog.splice(0, userLog.length - MAX_PER_USER);
    } else {
      db.transactions[jid] = [entry];
    }

    const recent = db.recentTransactions;
    recent.push({ ...entry, jid });
    if (recent.length > MAX_GLOBAL) recent.splice(0, recent.length - MAX_GLOBAL);

    global.db?.touch?.();
    return entry;
  } catch {
    return null;
  }
}

/** آخر معاملات مستخدم معين (الأحدث أولاً). */
export function getUserTransactions(jid, limit = 10) {
  const log = global.db?.transactions?.[jid];
  if (!Array.isArray(log) || !log.length) return [];
  return log.slice(-Math.max(1, Math.min(limit, MAX_PER_USER))).reverse();
}

/** آخر المعاملات العالمية (الأحدث أولاً). */
export function getRecentTransactions(limit = 10) {
  const recent = global.db?.recentTransactions;
  if (!Array.isArray(recent) || !recent.length) return [];
  return recent.slice(-Math.max(1, Math.min(limit, MAX_GLOBAL))).reverse();
}

/** ملخص دفتر المستخدم: إجمالي الداخل والخارج حسب النوع. */
export function getUserLedgerSummary(jid) {
  const log = global.db?.transactions?.[jid];
  const summary = { totalIn: 0, totalOut: 0, count: 0, byType: {} };
  if (!Array.isArray(log)) return summary;
  for (const e of log) {
    summary.count += 1;
    summary.byType[e.type] = summary.byType[e.type] || { in: 0, out: 0 };
    if (e.dir === "in") {
      summary.totalIn += e.amount;
      summary.byType[e.type].in += e.amount;
    } else {
      summary.totalOut += e.amount;
      summary.byType[e.type].out += e.amount;
    }
  }
  return summary;
}

export function clearTransactions() {
  if (!global.db) return;
  global.db.transactions = {};
  global.db.recentTransactions = [];
  global.db?.touch?.();
}

export default {
  recordTransaction,
  getUserTransactions,
  getRecentTransactions,
  getUserLedgerSummary,
  clearTransactions,
};
