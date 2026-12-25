/**
 * 🛡️ MUSASHI BOT · lib/bank/idempotency.js
 * منع تكرار عمليات المون (واتساب + ويب) بمفتاح دائم داخل UltraDB:
 * - المفتاح مرتبط ببصمة العملية كاملة: الفاعل + نوع العملية + المبلغ + الهدف.
 * - نفس المفتاح ونفس البصمة = إعادة النتيجة الأصلية (برسالتها العربية) دون تنفيذ ثانٍ.
 * - نفس المفتاح وبصمة مختلفة (مبلغ/هدف آخر) = تعارض صريح، لا نجاح صامت ولا خصم.
 * - لا يُحفظ المفتاح الخام ولا معرّف الفاعل نصياً — تجزئة SHA-256 فقط.
 * - سجل محدود زمنيًا: ينتهي بعد 7 أيام، وسقف لكل فاعل مع حد أدنى زمني
 *   لا يُخلى قبله — لا حذف عالمي فوري للأقدم يمسّ سجلات غيره.
 * - حجز pending ذري قبل التنفيذ في الويب: متزامن بنفس المفتاح ينتظر/409
 *   ولا ينفّذ ثانيًا، وpending العالق ينتهي بعد دقائق من انهيار محتمل.
 */
import crypto from "node:crypto";

export const IDEMPOTENCY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const IDEMPOTENCY_MAX_PER_ACTOR = 500;
export const IDEMPOTENCY_MIN_RETENTION_MS = 24 * 60 * 60 * 1000;
export const IDEMPOTENCY_PENDING_TTL_MS = 5 * 60 * 1000;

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

const actorHash = (actor) => hash(normPart(actor));

function prune(store, now) {
  for (const [k, rec] of Object.entries(store)) {
    if (!rec || typeof rec !== "object") { delete store[k]; continue; }
    const age = now - Number(rec.at || 0);
    // pending عالق من انهيار بين الحجز والحفظ: ينتهي سريعًا حتى لا يحبس
    // المفتاح أيامًا، لكن بعد مهلة تتجاوز أي تنفيذ شرعي متوقع.
    if (rec.pending ? age > IDEMPOTENCY_PENDING_TTL_MS : age > IDEMPOTENCY_TTL_MS) delete store[k];
  }
  // سقف لكل فاعل فقط، ولا إخلاء قبل حد الاحتفاظ الأدنى: نشاط غيرك لا
  // يستطيع إخلاء سجلك الحديث، ونشاطك الكثيف لا يخلي سجلاتك الحديثة أيضًا.
  const byActor = new Map();
  for (const [k, rec] of Object.entries(store)) {
    if (!rec.a) continue; // سجلات قديمة بلا بصمة فاعل: TTL وحده يحكمها
    if (!byActor.has(rec.a)) byActor.set(rec.a, []);
    byActor.get(rec.a).push(k);
  }
  for (const keys of byActor.values()) {
    if (keys.length <= IDEMPOTENCY_MAX_PER_ACTOR) continue;
    keys.sort((a, b) => Number(store[a].at || 0) - Number(store[b].at || 0));
    let excess = keys.length - IDEMPOTENCY_MAX_PER_ACTOR;
    for (const k of keys) {
      if (excess <= 0) break;
      if (store[k].pending) continue;
      if (now - Number(store[k].at || 0) < IDEMPOTENCY_MIN_RETENTION_MS) break;
      delete store[k];
      excess -= 1;
    }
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
  if (rec.pending) {
    const fpPending = idempotencyFingerprint({ actor, op, amount, target, extra });
    if (rec.fp !== fpPending) {
      return {
        conflict: true, ok: false, code: "idempotency_conflict",
        error: "🛡️ هذا المفتاح مستخدم لعملية مختلفة جارية — لم يُخصم شيء.",
      };
    }
    return {
      pending: true, ok: false, code: "idempotency_pending",
      error: "⏳ هذه العملية جارية الآن — انتظر لحظة ثم أعد المحاولة بنفس المفتاح.",
    };
  }
  const fp = idempotencyFingerprint({ actor, op, amount, target, extra });
  if (rec.fp !== fp) {
    return {
      conflict: true, ok: false, code: "idempotency_conflict",
      error: "🛡️ هذا المفتاح استُخدم لعملية مختلفة (مبلغ أو هدف آخر) — لم يُخصم شيء. أعد المحاولة من جديد إن قصدت عملية جديدة.",
    };
  }
  return { duplicate: true, result: { ...rec.result, duplicate: true } };
}

const RESULT_FIELDS = ["ok", "amount", "fee", "tax", "net", "wallet", "balance", "bank", "toBankId", "message", "job", "grant"];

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
    a: actorHash(actor),
    at: now,
    result: clean,
  };
  prune(store, now);
  db.touch?.();
  return true;
}

/**
 * حجز pending ذري قبل التنفيذ (ويب): الفحص والحجز متزامنان في عملية
 * واحدة فلا يجتازهما طلبان معًا. المتزامن يرجع pending/409 لا تنفيذًا ثانيًا.
 * @returns {null|{reserved:true}|{duplicate:true,result:object}|{conflict:true,...}|{pending:true,...}}
 * null = بلا مفتاح، نفّذ بلا حجز.
 */
export function reserveIdempotent(db, opts = {}) {
  const { actor, key, op, amount, target, extra, now = Date.now() } = opts;
  if (!key || !actor) return null;
  const prior = checkIdempotent(db, opts);
  if (prior) return prior;
  const store = storeOf(db);
  if (!store) return null;
  store[recordKey(actor, key)] = {
    fp: idempotencyFingerprint({ actor, op, amount, target, extra }),
    a: actorHash(actor),
    at: now,
    pending: true,
  };
  db.touch?.();
  return { reserved: true };
}

/** إكمال الحجز بالنتيجة: نجاح يُحفظ، وفشل يحرر الحجز فلا يُحبس. */
export function completeIdempotent(db, opts = {}) {
  const { actor, key, result } = opts;
  if (!key || !actor) return false;
  if (result?.ok) return recordIdempotent(db, opts);
  return releaseIdempotent(db, opts);
}

/** تحرير حجز pending فقط — لا يمسّ نتيجة مكتملة أبدًا. */
export function releaseIdempotent(db, { actor, key } = {}) {
  if (!key || !actor) return false;
  const store = storeOf(db);
  if (!store) return false;
  const k = recordKey(actor, key);
  if (!store[k]?.pending) return false;
  delete store[k];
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
  const prior = reserveIdempotent(db, opts);
  if (prior?.conflict || prior?.pending) return prior;
  if (prior?.duplicate) return prior.result;
  let result;
  try {
    result = fn();
  } catch (e) {
    releaseIdempotent(db, opts);
    throw e;
  }
  if (result?.ok && result.duplicate && !result.message) {
    result = { ...result, message: duplicateMessage(result) };
  }
  completeIdempotent(db, { ...opts, result });
  return result;
}
