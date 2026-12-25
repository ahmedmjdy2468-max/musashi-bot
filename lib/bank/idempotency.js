/**
 * 🛡️ MUSASHI BOT · lib/bank/idempotency.js
 * منع تكرار عمليات المون (واتساب + ويب) بمفتاح دائم داخل UltraDB:
 * - المفتاح مرتبط ببصمة العملية كاملة: الفاعل + نوع العملية + المبلغ + الهدف.
 * - نفس المفتاح ونفس البصمة = إعادة النتيجة الأصلية (برسالتها العربية) دون تنفيذ ثانٍ.
 * - نفس المفتاح وبصمة مختلفة (مبلغ/هدف آخر) = تعارض صريح، لا نجاح صامت ولا خصم.
 * - لا يُحفظ المفتاح الخام ولا معرّف الفاعل نصياً — تجزئة SHA-256 فقط.
 * - سجل محدود: ينتهي بعد 7 أيام ويُقلَّم عند 3000 سجل حتى لا يتضخم القرص.
 */
import crypto from "node:crypto";

export const IDEMPOTENCY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const IDEMPOTENCY_MAX_RECORDS = 3000;

const hash = (value) => crypto.createHash("sha256").update(String(value)).digest("hex");
const normPart = (value) => String(value ?? "").trim().toLowerCase().slice(0, 128);

/** بصمة العملية: أي تغيير في المبلغ أو الهدف أو النوع يغيّرها. */
export function idempotencyFingerprint({ actor, op, amount, target, extra } = {}) {
  return hash([normPart(actor), normPart(op), normPart(amount), normPart(target), normPart(extra)].join("|"));
}

function storeOf(db) {
  if (!db || typeof db !== "object") return null;
  db.bank ??= { accounts: {}, stats: { transfers: 0, transferred: 0 } };
  if (!db.bank.idempotency || typeof db.bank.idempotency !== "object" || Array.isArray(db.bank.idempotency)) {
    db.bank.idempotency = {};
  }
  return db.bank.idempotency;
}

function prune(store, now) {
  for (const [k, rec] of Object.entries(store)) {
    if (!rec || typeof rec !== "object" || now - Number(rec.at || 0) > IDEMPOTENCY_TTL_MS) delete store[k];
  }
  const keys = Object.keys(store);
  if (keys.length > IDEMPOTENCY_MAX_RECORDS) {
    keys.sort((a, b) => Number(store[a].at || 0) - Number(store[b].at || 0));
    for (const k of keys.slice(0, keys.length - IDEMPOTENCY_MAX_RECORDS)) delete store[k];
  }
}

const recordKey = (actor, key) => hash(`${normPart(actor)}|${String(key).slice(0, 160)}`);

/**
 * فحص قبل التنفيذ.
 * @returns {null|{duplicate:true,result:object}|{conflict:true,ok:false,code:string,error:string}}
 * null = عملية جديدة (أو بلا مفتاح) ويجوز تنفيذها.
 */
export function checkIdempotent(db, { actor, key, op, amount, target, extra, now = Date.now() } = {}) {
  if (!key || !actor) return null;
  const store = storeOf(db);
  if (!store) return null;
  prune(store, now);
  const rec = store[recordKey(actor, key)];
  if (!rec) return null;
  const fp = idempotencyFingerprint({ actor, op, amount, target, extra });
  if (rec.fp !== fp) {
    return {
      conflict: true, ok: false, code: "idempotency_conflict",
      error: "🛡️ هذا المفتاح استُخدم لعملية مختلفة (مبلغ أو هدف آخر) — لم يُخصم شيء. أعد المحاولة من جديد إن قصدت عملية جديدة.",
    };
  }
  return { duplicate: true, result: { ...rec.result, duplicate: true } };
}

const RESULT_FIELDS = ["ok", "amount", "fee", "tax", "net", "wallet", "balance", "bank", "toBankId", "message"];

/** حفظ نتيجة ناجحة فقط — الفشل لا يُحبس، إعادة المحاولة بعد إصلاح السبب مشروعة. */
export function recordIdempotent(db, { actor, key, op, amount, target, extra, result, now = Date.now() } = {}) {
  if (!key || !actor || !result?.ok) return false;
  const store = storeOf(db);
  if (!store) return false;
  const clean = {};
  for (const field of RESULT_FIELDS) {
    if (result[field] !== undefined) clean[field] = field === "message" ? String(result[field]).slice(0, 300) : result[field];
  }
  if (!clean.message) clean.message = duplicateMessage(clean);
  store[recordKey(actor, key)] = {
    fp: idempotencyFingerprint({ actor, op, amount, target, extra }),
    at: now,
    result: clean,
  };
  prune(store, now);
  db.touch?.();
  return true;
}

/** رسالة عربية صحيحة لرد التكرار حتى لو جاءت النتيجة الداخلية بلا رسالة. */
export function duplicateMessage(result = {}) {
  const amount = Number(result.amount || 0);
  const amountText = amount ? ` بمبلغ *${amount.toLocaleString("en")} مون* 🪙` : "";
  const toText = result.toBankId ? ` إلى 🪪 *${result.toBankId}*` : "";
  return `✅ هذه العملية نُفّذت من قبل${amountText}${toText} — لم يُخصم شيء مرة ثانية.`;
}

/**
 * تنفيذ محمي: فحص ثم تنفيذ ثم حفظ، كلها داخل قفل المستدعي.
 * نتيجة داخلية مكررة بلا رسالة (حارس النواة القديم) تُستكمل برسالة صحيحة.
 */
export function runIdempotent(db, opts, fn) {
  const prior = checkIdempotent(db, opts);
  if (prior?.conflict) return prior;
  if (prior?.duplicate) return prior.result;
  const result = fn();
  if (result?.ok && result.duplicate && !result.message) {
    return { ...result, message: duplicateMessage(result) };
  }
  recordIdempotent(db, { ...opts, result });
  return result;
}
