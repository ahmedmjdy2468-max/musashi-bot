/**
 * 🗡️ MUSASHI BOT · core/economy.js
 * الطبقة المالية الموحدة — العملة: «المون» 🪙 (文) بدل المون.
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

import { createHash } from "node:crypto";
import { ensureUserRecord } from "./samurai.js";
import { recordTransaction } from "./transactions.js";
import { creditBalance, debitBalance, getBalance, MAX_SINGLE_DELTA, setBalance } from "../lib/economy/currency.js";


// ─── Idempotency لائتمان earnMon ───
// السجل والرصيد في نفس UltraDB: حجز pending يُحفظ flushSync قبل الائتمان،
// ثم completed+الرصيد في حفظ واحد. انهيار قبل الحفظ الثاني يترك على القرص
// pending ورصيدًا قديمًا فتُنفَّذ المحاولة بأمان؛ وبعده تعيد duplicate بلا ائتمان.
const EARN_IDEM_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const EARN_IDEM_MIN_KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const EARN_IDEM_MAX = 20000;

function earnIdemStore() {
  if (!global.db || typeof global.db !== "object") return null;
  if (!global.db.earnIdempotency || typeof global.db.earnIdempotency !== "object" ||
      Array.isArray(global.db.earnIdempotency)) global.db.earnIdempotency = {};
  return global.db.earnIdempotency;
}
function pruneEarnIdem(store, now) {
  const entries = Object.entries(store);
  for (const [hash, rec] of entries) {
    const at = Number(rec?.at) || 0;
    if (rec?.status === "completed" && at && now - at > EARN_IDEM_TTL_MS) delete store[hash];
  }
  let size = Object.keys(store).length;
  if (size < EARN_IDEM_MAX) return true;
  const evictable = Object.entries(store)
    .filter(([, rec]) => rec?.status === "completed" && now - (Number(rec.at) || now) > EARN_IDEM_MIN_KEEP_MS)
    .sort((a, b) => (Number(a[1].at) || 0) - (Number(b[1].at) || 0));
  for (const [hash] of evictable) {
    if (size < EARN_IDEM_MAX) break;
    delete store[hash]; size--;
  }
  return size < EARN_IDEM_MAX;
}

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
 * مبلغ صارم: عدد صحيح موجب آمن فقط ضمن سقف العملية الواحدة
 * (MAX_SINGLE_DELTA في currency.js). تُرفض الأنواع الشاذة التي كان
 * Number() يحوّلها بصمت: "1e9" و[5000] وtrue و5000.5 و"5000" —
 * لا تحويل ضمني أبداً؛ المستدعي يمرّر عدداً صحيحاً داخلياً.
 * الصفر مرفوض أيضاً (المستدعون الحاليون يتوقعون ok:false عنده).
 */
function strictMonAmount(amount) {
  return typeof amount === "number" && Number.isSafeInteger(amount) &&
    amount > 0 && amount <= MAX_SINGLE_DELTA ? amount : null;
}

/**
 * إضافة مون مع تسجيل إلزامي في الدفتر.
 * @param {string} jid
 * @param {number} amount    المبلغ (موجب)
 * @param {object} [opts]    { type, note, at, counterparty, source }
 * @returns {{ok:boolean, balance?:number, amount?:number, error?:string}}
 */
export function earnMon(jid, amount, opts = {}) {
  const amt = strictMonAmount(amount);
  if (!jid || typeof jid !== "string") return { ok: false, error: "معرّف مستخدم غير صالح." };
  if (amt === null) return { ok: false, error: "المبلغ يجب أن يكون عدداً صحيحاً موجباً." };
  const type = String(opts.type || "earn").slice(0, 40);
  const rawKey = opts.idempotencyKey ?? opts.eventId;
  let store = null, hash = null, record = null;
  if (rawKey !== undefined && rawKey !== null && rawKey !== "") {
    if (typeof rawKey !== "string" || rawKey.length > 200) {
      return { ok: false, error: "مفتاح idempotency غير صالح." };
    }
    store = earnIdemStore();
    if (!store || typeof global.db.flushSync !== "function") {
      return { ok: false, error: "تعذّر حفظ سجل idempotency." };
    }
    hash = createHash("sha256").update(rawKey).digest("hex");
    record = store[hash];
    if (record && (record.jid !== jid || record.amount !== amt || record.type !== type)) {
      return { ok: false, conflict: true, error: "مفتاح idempotency مستخدم لعملية مختلفة." };
    }
    if (record?.status === "completed") {
      const user = ensureEconomyUser(jid);
      return { ok: true, duplicate: true, amount: amt,
        balance: user ? Math.floor(getBalance(user) || 0) : record.balance };
    }
    if (!record) {
      if (!pruneEarnIdem(store, Date.now())) {
        return { ok: false, error: "سجل idempotency ممتلئ مؤقتًا." };
      }
      record = { status: "pending", jid, amount: amt, type, at: Date.now() };
      store[hash] = record;
      if (global.db.flushSync() !== true) {
        delete store[hash];
        return { ok: false, error: "تعذّر حفظ حجز idempotency." };
      }
    }
  }

  const user = ensureEconomyUser(jid);
  if (!user) return { ok: false, error: "تعذّر الوصول إلى الحساب." };

  const credited = creditBalance(user, amt, { source: type });
  if (!credited.ok) return { ok: false, error: credited.error || "تعذّر إضافة المبلغ.", balance: credited.balance };
  recordTransaction(jid, {
    type,
    direction: "in",
    amount: amt,
    counterparty: opts.counterparty || "",
    note: String(opts.note || opts.source || "").slice(0, 120),
    at: opts.at || Date.now(),
  });
  const balance = Math.floor(getBalance(user) || 0);
  if (record) {
    record.status = "completed"; record.balance = balance; record.at = Date.now();
    // فشل هذا الحفظ لا يلغي نجاحًا في الذاكرة: على القرص يبقى pending مع
    // الرصيد القديم، فاستئناف ما بعد الانهيار ينفّذ مرة واحدة فقط.
    global.db.flushSync();
  } else {
    global.db?.touch?.();
  }
  return { ok: true, amount: amt, balance };
}

/**
 * خصم مون مع تسجيل إلزامي في الدفتر (يفحص الرصيد أولاً).
 * @returns {{ok:boolean, balance?:number, amount?:number, error?:string}}
 */
export function spendMon(jid, amount, opts = {}) {
  const amt = strictMonAmount(amount);
  if (!jid || typeof jid !== "string") return { ok: false, error: "معرّف مستخدم غير صالح." };
  if (amt === null) return { ok: false, error: "المبلغ يجب أن يكون عدداً صحيحاً موجباً." };

  const user = ensureEconomyUser(jid);
  if (!user) return { ok: false, error: "تعذّر الوصول إلى الحساب." };

  const debited = debitBalance(user, amt, { source: String(opts.type || "spend").slice(0, 40) });
  if (!debited.ok) {
    return { ok: false, error: debited.error || "رصيدك غير كافٍ.", balance: debited.balance, amount: amt };
  }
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
  const amt = strictMonAmount(amount);
  if (!fromJid || !toJid || typeof fromJid !== "string" || typeof toJid !== "string") {
    return { ok: false, error: "معرّفات مستخدمين غير صالحة." };
  }
  if (fromJid === toJid) return { ok: false, error: "لا يمكنك التحويل لنفسك." };
  if (amt === null) return { ok: false, error: "المبلغ يجب أن يكون عدداً صحيحاً موجباً." };

  const sender = ensureEconomyUser(fromJid);
  const receiver = ensureEconomyUser(toJid);
  if (!sender || !receiver) return { ok: false, error: "تعذّر الوصول إلى الحسابات." };

  const debited = debitBalance(sender, amt, { source: String(opts.type || "transfer").slice(0, 40) });
  if (!debited.ok) {
    return { ok: false, error: debited.error || "رصيدك غير كافٍ.", senderBalance: debited.balance, amount: amt };
  }
  const credited = creditBalance(receiver, amt, { source: String(opts.type || "transfer").slice(0, 40) });
  if (!credited.ok) {
    // لا يحدث عملياً (نفس المبلغ الصارم) — إعادة الخصم حتى لا يضيع مون.
    creditBalance(sender, amt, { source: "transfer_rollback" });
    return { ok: false, error: credited.error || "تعذّر إتمام التحويل.", senderBalance: Math.floor(getBalance(sender) || 0), amount: amt };
  }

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
    const key = opts.idempotencyKey ?? opts.eventId;
    const r = earnMon(jid, amount, { ...opts, type: opts.type || "distribute",
      ...(key ? { idempotencyKey: `${key}:${jid}` } : {}) });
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
