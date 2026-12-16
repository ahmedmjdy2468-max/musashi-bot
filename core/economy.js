/**
 * 🗡️ MUSASHI BOT · core/economy.js
 * الطبقة المالية الموحدة — العملة: «المون» 🪙 (文) بدل الكوكيز.
 *
 * - الرصيد يُخزَّن في user.mon (يُهاجَر من user.cookies عبر
 *   lib/economy/currency.js — getBalance يقرأ القديم إن لم يُهاجَر بعد،
 *   وكل كتابة هنا تنقل المستخدم تلقائياً للمفتاح الجديد).
 * - كل كتابة على الرصيد تمر من هنا حتى تُسجَّل في دفتر المعاملات
 *   (core/transactions.js) إلزامياً.
 * - هذه الدوال *لا تقفل* بنفسها (المستدعي يقفل أصلاً عبر withLock —
 *   منع reentrant).
 * - دوال آمنة تماماً: لا تلقي استثناءات أبداً، وتُرجع { ok:false, ... } عند الفشل.
 * - الأسماء القديمة (earnCookies إلخ) باقية كمرادفات تصدير حتى لا ينكسر
 *   أي مستدعٍ لم يُحدَّث بعد.
 */

import { ensureUserRecord } from "./samurai.js";
import { recordTransaction } from "./transactions.js";
import { getBalance, setBalance } from "../lib/economy/currency.js";

/** حساب المستخدم مع تهيئة المحفظة إن لزم (قراءة/كتابة داخل قفل المستدعي). */
export function ensureEconomyUser(jid) {
  if (!jid || typeof jid !== "string") return null;
  const user = ensureUserRecord(jid);
  if (!user) return null;
  // تطبيع: أي رصيد قديم (cookies) يُقرأ ويُكتب في mon عند أول لمسة.
  setBalance(user, getBalance(user));
  return user;
}

/** رصيد المستخدم الحالي (مون). */
export function getMon(jid) {
  const user = ensureEconomyUser(jid);
  if (!user) return 0;
  return Math.max(0, Math.floor(getBalance(user) || 0));
}

/**
 * إضافة مون مع تسجيل إلزامي في الدفتر.
 * @param {string} jid
 * @param {number} amount    المبلغ (موجب)
 * @param {object} [opts]    { type, note, at, counterparty, source }
 * @returns {{ok:boolean, balance?:number, amount?:number, error?:string}}
 */
export function earnMon(jid, amount, opts = {}) {
  const amt = Math.floor(Number(amount) || 0);
  if (!jid || typeof jid !== "string") return { ok: false, error: "معرّف مستخدم غير صالح." };
  if (amt <= 0) return { ok: false, error: "المبلغ يجب أن يكون عدداً موجباً." };

  const user = ensureEconomyUser(jid);
  if (!user) return { ok: false, error: "تعذّر الوصول إلى الحساب." };

  setBalance(user, Math.max(0, Math.floor(getBalance(user) || 0)) + amt);
  recordTransaction(jid, {
    type: String(opts.type || "earn").slice(0, 40),
    direction: "in",
    amount: amt,
    counterparty: opts.counterparty || "",
    note: String(opts.note || opts.source || "").slice(0, 120),
    at: opts.at || Date.now(),
  });
  global.db?.touch?.();
  return { ok: true, amount: amt, balance: Math.floor(getBalance(user) || 0) };
}

/**
 * خصم مون مع تسجيل إلزامي في الدفتر (يفحص الرصيد أولاً).
 * @returns {{ok:boolean, balance?:number, amount?:number, error?:string}}
 */
export function spendMon(jid, amount, opts = {}) {
  const amt = Math.floor(Number(amount) || 0);
  if (!jid || typeof jid !== "string") return { ok: false, error: "معرّف مستخدم غير صالح." };
  if (amt <= 0) return { ok: false, error: "المبلغ يجب أن يكون عدداً موجباً." };

  const user = ensureEconomyUser(jid);
  if (!user) return { ok: false, error: "تعذّر الوصول إلى الحساب." };

  const balance = Math.max(0, Math.floor(getBalance(user) || 0));
  if (balance < amt) {
    return { ok: false, error: "رصيدك غير كافٍ.", balance, amount: amt };
  }

  setBalance(user, balance - amt);
  recordTransaction(jid, {
    type: String(opts.type || "spend").slice(0, 40),
    direction: "out",
    amount: amt,
    counterparty: opts.counterparty || "",
    note: String(opts.note || opts.source || "").slice(0, 120),
    at: opts.at || Date.now(),
  });
  global.db?.touch?.();
  return { ok: true, amount: amt, balance: Math.floor(getBalance(user) || 0) };
}

/**
 * تحويل مباشر بين مستخدمين داخل قفل المستدعي (يُستخدم من أنظمة
 * تدير أقفالها بنفسها مثل أكواد الجوائز). لا أقفال داخلية.
 * @returns {{ok:boolean, senderBalance?:number, receiverBalance?:number, error?:string}}
 */
export function transferMon(fromJid, toJid, amount, opts = {}) {
  const amt = Math.floor(Number(amount) || 0);
  if (!fromJid || !toJid || typeof fromJid !== "string" || typeof toJid !== "string") {
    return { ok: false, error: "معرّفات مستخدمين غير صالحة." };
  }
  if (fromJid === toJid) return { ok: false, error: "لا يمكنك التحويل لنفسك." };
  if (amt <= 0) return { ok: false, error: "المبلغ يجب أن يكون عدداً موجباً." };

  const sender = ensureEconomyUser(fromJid);
  const receiver = ensureEconomyUser(toJid);
  if (!sender || !receiver) return { ok: false, error: "تعذّر الوصول إلى الحسابات." };

  const senderBalance = Math.max(0, Math.floor(getBalance(sender) || 0));
  if (senderBalance < amt) {
    return { ok: false, error: "رصيدك غير كافٍ.", senderBalance, amount: amt };
  }

  setBalance(sender, senderBalance - amt);
  setBalance(receiver, Math.max(0, Math.floor(getBalance(receiver) || 0)) + amt);

  const note = String(opts.note || "").slice(0, 120);
  recordTransaction(fromJid, {
    type: String(opts.type || "transfer").slice(0, 40),
    direction: "out",
    amount: amt,
    counterparty: toJid,
    note,
    at: opts.at || Date.now(),
  });
  recordTransaction(toJid, {
    type: String(opts.type || "transfer").slice(0, 40),
    direction: "in",
    amount: amt,
    counterparty: fromJid,
    note,
    at: opts.at || Date.now(),
  });
  global.db?.touch?.();
  return {
    ok: true,
    amount: amt,
    senderBalance: Math.floor(getBalance(sender) || 0),
    receiverBalance: Math.floor(getBalance(receiver) || 0),
  };
}

/** توزيع مون على عدة مستخدمين (دفعات المطور/الفعاليات) — داخل قفل المستدعي. */
export function distributeMon(jids, amount, opts = {}) {
  const results = [];
  const list = Array.isArray(jids) ? jids : [jids];
  for (const jid of list) {
    if (!jid || typeof jid !== "string") {
      results.push({ jid: String(jid || ""), ok: false, error: "معرّف غير صالح." });
      continue;
    }
    const r = earnMon(jid, amount, { ...opts, type: opts.type || "distribute" });
    results.push({ jid, ...r });
  }
  return results;
}

// ─── مرادفات توافقية بالأسماء القديمة (لا تُستخدم في كود جديد) ───
export const getCookies = getMon;
export const earnCookies = earnMon;
export const spendCookies = spendMon;
export const transferCookies = transferMon;
export const distributeCookies = distributeMon;
