/**
 * 🔱 MUSASHI BOT · core/locks.js
 * أقفال خفيفة بالذاكرة لمنع التزامن الخاطئ وتكرار التنفيذ (السحب · التبادل · المبارزات · الاستلام).
 */
const activeLocks = new Map();
const MAX_LOCK_MS = 15_000;

export function acquireLock(key, ttlMs = MAX_LOCK_MS) {
  const now = Date.now();
  const prev = activeLocks.get(key);
  if (prev && prev > now) return false;
  activeLocks.set(key, now + ttlMs);
  if (activeLocks.size > 3000) {
    for (const [k, exp] of activeLocks) {
      if (exp <= now) activeLocks.delete(k);
    }
  }
  return true;
}

export function releaseLock(key) {
  activeLocks.delete(key);
}

export async function withLock(key, fn, ttlMs = MAX_LOCK_MS) {
  if (!acquireLock(key, ttlMs)) {
    return { locked: true, result: null };
  }
  try {
    const result = await fn();
    return { locked: false, result };
  } finally {
    releaseLock(key);
  }
}

export function clearAllLocks() {
  activeLocks.clear();
}
