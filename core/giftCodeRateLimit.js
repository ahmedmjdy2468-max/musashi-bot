/**
 * 🎁 MUSASHI BOT · core/giftCodeRateLimit.js
 * حدّ محاولات استبدال أكواد الهدايا وقفل تصاعدي ضد التخمين.
 * - لكل هوية قانونية: 5 فشل/10 دقائق → قفل 15 دقيقة يتضاعف حتى 4 ساعات.
 * - ميزانية محادثة (50/10د) وعامة (200/10د) ضد الحسابات المتعددة، بقفل قصير
 *   5 دقائق حتى لا يُعاقب المشروعون طويلًا بهجوم غيرهم.
 * - الحالة دائمة في db.giftCodeAttempts وتُحفظ فورًا (flushSync) عند كل
 *   فشل محتسب وتصفير، فلا يفكّها انهيار/إعادة تشغيل قبل الحفظ المؤجل.
 * - الإخلاء لا يمس قفلًا نشطًا أو تصعيدًا حديثًا أو فشلًا داخل النافذة؛
 *   عند امتلاء المخزن بسجلات محمية يُرفض الجديد (فشل مغلق) بدل فك قفل.
 */
export const GIFT_MAX_FAILS = 5;
export const GIFT_FAIL_WINDOW_MS = 10 * 60 * 1000;
export const GIFT_BASE_LOCK_MS = 15 * 60 * 1000;
export const GIFT_MAX_LOCK_MS = 4 * 60 * 60 * 1000;
export const GIFT_CHAT_MAX_FAILS = 50;
export const GIFT_GLOBAL_MAX_FAILS = 200;
export const GIFT_BUDGET_LOCK_MS = 5 * 60 * 1000;
const MAX_TRACKED = 5000;
const ESCALATION_TTL_MS = 24 * 60 * 60 * 1000;
export const GIFT_GLOBAL_KEY = "__global__";
export const giftChatKey = (chatJid) => (chatJid ? `chat:${String(chatJid)}` : null);

function storeOf(db) {
  if (!db || typeof db !== "object") return null;
  if (!db.giftCodeAttempts || typeof db.giftCodeAttempts !== "object" || Array.isArray(db.giftCodeAttempts)) {
    db.giftCodeAttempts = {};
  }
  return db.giftCodeAttempts;
}

function persist(db) {
  db.touch?.();
  try { db.flushSync?.(); } catch { /* UltraDB يسجّل فشل الحفظ ويبقي dirty لإعادة المحاولة */ }
}

/** تطبيع سجل محمّل: طوابع مستقبلية/تالفة تُسقط، والقيم تُحصر بنطاقات آمنة. */
function normalizeRec(rec, now) {
  if (!rec || typeof rec !== "object" || Array.isArray(rec)) return null;
  rec.fails = (Array.isArray(rec.fails) ? rec.fails : [])
    .map(Number)
    .filter((t) => Number.isFinite(t) && t <= now && now - t < GIFT_FAIL_WINDOW_MS)
    .slice(-1000);
  const lockedUntil = Number(rec.lockedUntil);
  rec.lockedUntil = Number.isFinite(lockedUntil) && lockedUntil > 0
    ? Math.min(lockedUntil, now + GIFT_MAX_LOCK_MS)
    : 0;
  const lockCount = Number(rec.lockCount);
  rec.lockCount = Number.isSafeInteger(lockCount) ? Math.min(5, Math.max(0, lockCount)) : 0;
  return rec;
}

function isProtected(rec, now) {
  return rec.lockedUntil > now
    || rec.fails.length > 0
    || (rec.lockCount > 0 && rec.lockedUntil + ESCALATION_TTL_MS > now);
}

/** إخلاء المنتهي فقط عند الحاجة؛ لا يمس المحمي أبدًا. يعيد هل توجد خانة. */
function ensureCapacity(store, key, now) {
  if (store[key] || Object.keys(store).length < MAX_TRACKED) return true;
  for (const [k, raw] of Object.entries(store)) {
    const rec = normalizeRec(raw, now);
    if (!rec || !isProtected(rec, now)) delete store[k];
    if (Object.keys(store).length < MAX_TRACKED) return true;
  }
  return Object.keys(store).length < MAX_TRACKED;
}

function stateOf(rec, now, maxFails) {
  if (!rec) return { locked: false, retryAfterMs: 0, failsLeft: maxFails };
  if (rec.lockedUntil > now) return { locked: true, retryAfterMs: rec.lockedUntil - now, failsLeft: 0 };
  return { locked: false, retryAfterMs: 0, failsLeft: Math.max(0, maxFails - rec.fails.length) };
}

export function giftAttemptState(db, key, { now = Date.now(), maxFails = GIFT_MAX_FAILS } = {}) {
  const store = storeOf(db);
  if (!store || !key) return { locked: false, retryAfterMs: 0, failsLeft: maxFails };
  const rec = normalizeRec(store[key], now);
  if (!rec) {
    delete store[key];
    // مخزن ممتلئ بسجلات محمية: فشل مغلق لهوية جديدة بدل إخلاء قفل نشط
    if (!ensureCapacity(store, key, now)) return { locked: true, retryAfterMs: 60_000, failsLeft: 0, capacity: true };
    return { locked: false, retryAfterMs: 0, failsLeft: maxFails };
  }
  store[key] = rec;
  return stateOf(rec, now, maxFails);
}

export function recordGiftFailure(db, key, { now = Date.now(), maxFails = GIFT_MAX_FAILS, baseLockMs = GIFT_BASE_LOCK_MS, maxLockMs = GIFT_MAX_LOCK_MS } = {}) {
  const store = storeOf(db);
  if (!store || !key) return { locked: false, retryAfterMs: 0, failsLeft: maxFails };
  let rec = normalizeRec(store[key], now);
  if (!rec) {
    if (!ensureCapacity(store, key, now)) return { locked: true, retryAfterMs: 60_000, failsLeft: 0, capacity: true };
    rec = { fails: [], lockedUntil: 0, lockCount: 0 };
    store[key] = rec;
  }
  if (rec.lockedUntil > now) return stateOf(rec, now, maxFails);
  rec.fails.push(now);
  if (rec.fails.length >= maxFails) {
    rec.lockCount = Math.min(5, rec.lockCount + 1);
    rec.lockedUntil = now + Math.min(maxLockMs, baseLockMs * 2 ** (rec.lockCount - 1));
    rec.fails = [];
  }
  persist(db);
  return stateOf(rec, now, maxFails);
}

export function clearGiftFailures(db, key) {
  const store = storeOf(db);
  if (store && key && store[key]) {
    delete store[key];
    persist(db);
  }
}

export function giftLockMessage(retryAfterMs) {
  const minutes = Math.max(1, Math.ceil(Number(retryAfterMs || 0) / 60000));
  return `🔒 محاولات كثيرة بأكواد غير صحيحة — قُفل استبدال الأكواد مؤقتاً لحماية الجوائز. حاول بعد *${minutes} دقيقة*.`;
}
