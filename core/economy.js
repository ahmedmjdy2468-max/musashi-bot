/**
 * 🗡️ MUSASHI BOT · core/economy.js
 * الطبقة المالية الموحدة (المرحلة 4 من RPG Overhaul).
 *
 * - كل كتابة مباشرة على user.cookies يجب أن تمر من هنا حتى تُسجَّل في دفتر
 *   المعاملات (core/transactions.js) إلزامياً.
 * - هذه الدوال *لا تقفل* بنفسها (المستدعي يقفل أصلاً عبر withLock —
 *   منع reentrant). الأنظمة الجديدة (أكواد/فعاليات) تستخدم withLock
 *   حول spend + grant معاً.
 * - دوال آمنة تماماً: لا تلقي استثناءات أبداً، وتُرجع { ok:false, ... } عند الفشل.
 * - صفر تغيير سلوكي على الأنظمة القائمة: نفس النتيجة النهائية على الرصيد،
 *   والفرق الوحيد هو تسجيل العملية في الدفتر.
 */

import { ensureUserRecord } from "./samurai.js";
import { recordTransaction } from "./transactions.js";

/** حساب المستخدم مع تهيئة المحفظة إن لزم (قراءة/كتابة داخل قفل المستدعي). */
export function ensureEconomyUser(jid) {
  if (!jid || typeof jid !== "string") return null;
  const user = ensureUserRecord(jid);
  if (!user) return null;
  const balance = Number(user.cookies);
  if (!Number.isFinite(balance)) user.cookies = 0;
  return user;
}

/** رصيد المستخدم الحالي (كوكيز). */
export function getCookies(jid) {
  const user = ensureEconomyUser(jid);
  if (!user) return 0;
  return Math.max(0, Math.floor(Number(user.cookies) || 0));
}

/**
 * إضافة كوكيز مع تسجيل إلزامي في الدفتر.
 * @param {string} jid
 * @param {number} amount    المبلغ (موجب)
 * @param {object} [opts]    { type, note, at, counterparty, source }
 * @returns {{ok:boolean, balance?:number, amount?:number, error?:string}}
 */
export function earnCookies(jid, amount, opts = {}) {
  const amt = Math.floor(Number(amount) || 0);
  if (!jid || typeof jid !== "string") return { ok: false, error: "معرّف مستخدم غير صالح." };
  if (amt <= 0) return { ok: false, error: "المبلغ يجب أن يكون عدداً موجباً." };

  const user = ensureEconomyUser(jid);
  if (!user) return { ok: false, error: "تعذّر الوصول إلى الحساب." };

  user.cookies = (Math.max(0, Math.floor(Number(user.cookies) || 0))) + amt;
  recordTransaction(jid, {
    type: String(opts.type || "earn").slice(0, 40),
    direction: "in",
    amount: amt,
    counterparty: opts.counterparty || "",
    note: String(opts.note || opts.source || "").slice(0, 120),
    at: opts.at || Date.now(),
  });
  global.db?.touch?.();
  return { ok: true, amount: amt, balance: Math.floor(Number(user.cookies) || 0) };
}

/**
 * خصم كوكيز مع تسجيل إلزامي في الدفتر (يفحص الرصيد أولاً).
 * @returns {{ok:boolean, balance?:number, amount?:number, error?:string}}
 */
export function spendCookies(jid, amount, opts = {}) {
  const amt = Math.floor(Number(amount) || 0);
  if (!jid || typeof jid !== "string") return { ok: false, error: "معرّف مستخدم غير صالح." };
  if (amt <= 0) return { ok: false, error: "المبلغ يجب أن يكون عدداً موجباً." };

  const user = ensureEconomyUser(jid);
  if (!user) return { ok: false, error: "تعذّر الوصول إلى الحساب." };

  const balance = Math.max(0, Math.floor(Number(user.cookies) || 0));
  if (balance < amt) {
    return { ok: false, error: "رصيدك غير كافٍ.", balance, amount: amt };
  }

  user.cookies = balance - amt;
  recordTransaction(jid, {
    type: String(opts.type || "spend").slice(0, 40),
    direction: "out",
    amount: amt,
    counterparty: opts.counterparty || "",
    note: String(opts.note || opts.source || "").slice(0, 120),
    at: opts.at || Date.now(),
  });
  global.db?.touch?.();
  return { ok: true, amount: amt, balance: Math.floor(Number(user.cookies) || 0) };
}

/**
 * تحويل مباشر بين مستخدمين داخل قفل المستدعي (يُستخدم من أنظمة
 * تدير أقفالها بنفسها مثل أكواد الجوائز). لا أقفال داخلية.
 * @returns {{ok:boolean, senderBalance?:number, receiverBalance?:number, error?:string}}
 */
export function transferCookies(fromJid, toJid, amount, opts = {}) {
  const amt = Math.floor(Number(amount) || 0);
  if (!fromJid || !toJid || typeof fromJid !== "string" || typeof toJid !== "string") {
    return { ok: false, error: "معرّفات مستخدمين غير صالحة." };
  }
  if (fromJid === toJid) return { ok: false, error: "لا يمكنك التحويل لنفسك." };
  if (amt <= 0) return { ok: false, error: "المبلغ يجب أن يكون عدداً موجباً." };

  const sender = ensureEconomyUser(fromJid);
  const receiver = ensureEconomyUser(toJid);
  if (!sender || !receiver) return { ok: false, error: "تعذّر الوصول إلى الحسابات." };

  const senderBalance = Math.max(0, Math.floor(Number(sender.cookies) || 0));
  if (senderBalance < amt) {
    return { ok: false, error: "رصيدك غير كافٍ.", senderBalance, amount: amt };
  }

  sender.cookies = senderBalance - amt;
  receiver.cookies = (Math.max(0, Math.floor(Number(receiver.cookies) || 0))) + amt;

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
    senderBalance: Math.floor(Number(sender.cookies) || 0),
    receiverBalance: Math.floor(Number(receiver.cookies) || 0),
  };
}

/** توزيع كوكيز على عدة مستخدمين (دفعات المطور/الفعاليات) — داخل قفل المستدعي. */
export function distributeCookies(jids, amount, opts = {}) {
  const results = [];
  const list = Array.isArray(jids) ? jids : [jids];
  for (const jid of list) {
    if (!jid || typeof jid !== "string") {
      results.push({ jid: String(jid || ""), ok: false, error: "معرّف غير صالح." });
      continue;
    }
    const r = earnCookies(jid, amount, { ...opts, type: opts.type || "distribute" });
    results.push({ jid, ...r });
  }
  return results;
}
