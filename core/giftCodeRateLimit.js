/**
 * 🎁 MUSASHI BOT · core/giftCodeRateLimit.js
 * حدّ محاولات استبدال أكواد الهدايا وقفل تصاعدي ضد التخمين:
 * - 5 محاولات فاشلة (كود غير موجود/ملغي/منتهٍ/غير مخصص) خلال 10 دقائق
 *   تقفل الاستبدال 15 دقيقة، ويتضاعف القفل مع التكرار حتى 4 ساعات.
 * - النجاح يصفّر الفشل والقفل. الحالات المشروعة (سبق الاستخدام، نفاد
 *   الكود، مستوى غير كافٍ) لا تُحتسب فشلاً — لا تُعاقب لاعباً صادقاً.
 * - الحالة دائمة في db.giftCodeAttempts (UltraDB) فلا يفكّها إعادة تشغيل،
 *   ومحدودة الحجم بتنظيف السجلات المنتهية.
 */
export const GIFT_MAX_FAILS = 5;
export const GIFT_FAIL_WINDOW_MS = 10 * 60 * 1000;
export const GIFT_BASE_LOCK_MS = 15 * 60 * 1000;
export const GIFT_MAX_LOCK_MS = 4 * 60 * 60 * 1000;
const MAX_TRACKED = 5000;

function storeOf(db) {
  if (!db || typeof db !== "object") return null;
  if (!db.giftCodeAttempts || typeof db.giftCodeAttempts !== "object" || Array.isArray(db.giftCodeAttempts)) {
    db.giftCodeAttempts = {};
  }
  return db.giftCodeAttempts;
}

function prune(store, now) {
  for (const [jid, rec] of Object.entries(store)) {
    if (!rec || typeof rec !== "object") { delete store[jid]; continue; }
    rec.fails = (Array.isArray(rec.fails) ? rec.fails : []).filter((t) => now - Number(t) < GIFT_FAIL_WINDOW_MS);
    if (!rec.fails.length && Number(rec.lockedUntil || 0) + 24 * 60 * 60 * 1000 <= now) delete store[jid]; // عدّاد التصعيد يعيش يوماً
  }
  const keys = Object.keys(store);
  if (keys.length > MAX_TRACKED) {
    keys.sort((a, b) => Number(store[a].lockedUntil || 0) - Number(store[b].lockedUntil || 0));
    for (const k of keys.slice(0, keys.length - MAX_TRACKED)) delete store[k];
  }
}

/** حالة القفل الحالية: {locked, retryAfterMs, failsLeft} */
export function giftAttemptState(db, jid, { now = Date.now() } = {}) {
  const store = storeOf(db);
  if (!store || !jid) return { locked: false, retryAfterMs: 0, failsLeft: GIFT_MAX_FAILS };
  prune(store, now);
  const rec = store[jid];
  if (!rec) return { locked: false, retryAfterMs: 0, failsLeft: GIFT_MAX_FAILS };
  const lockedUntil = Number(rec.lockedUntil || 0);
  if (lockedUntil > now) return { locked: true, retryAfterMs: lockedUntil - now, failsLeft: 0 };
  return { locked: false, retryAfterMs: 0, failsLeft: Math.max(0, GIFT_MAX_FAILS - rec.fails.length) };
}

/** تسجيل محاولة فاشلة؛ يعيد الحالة بعدها (قد تبدأ القفل). */
export function recordGiftFailure(db, jid, { now = Date.now() } = {}) {
  const store = storeOf(db);
  if (!store || !jid) return { locked: false, retryAfterMs: 0, failsLeft: GIFT_MAX_FAILS };
  prune(store, now);
  const rec = store[jid] ??= { fails: [], lockedUntil: 0, lockCount: 0 };
  if (Number(rec.lockedUntil || 0) > now) return giftAttemptState(db, jid, { now });
  rec.fails.push(now);
  if (rec.fails.length >= GIFT_MAX_FAILS) {
    rec.lockCount = Math.min(5, Number(rec.lockCount || 0) + 1);
    const lockMs = Math.min(GIFT_MAX_LOCK_MS, GIFT_BASE_LOCK_MS * 2 ** (rec.lockCount - 1));
    rec.lockedUntil = now + lockMs;
    rec.fails = [];
  }
  db.touch?.();
  return giftAttemptState(db, jid, { now });
}

/** نجاح الاستبدال يصفّر الفشل والقفل التصاعدي. */
export function clearGiftFailures(db, jid) {
  const store = storeOf(db);
  if (store && jid && store[jid]) {
    delete store[jid];
    db.touch?.();
  }
}

/** رسالة قفل عربية بدقائق الانتظار. */
export function giftLockMessage(retryAfterMs) {
  const minutes = Math.max(1, Math.ceil(Number(retryAfterMs || 0) / 60000));
  return `🔒 محاولات كثيرة بأكواد غير صحيحة — قُفل استبدال الأكواد مؤقتاً لحماية الجوائز. حاول بعد *${minutes} دقيقة*.`;
}
