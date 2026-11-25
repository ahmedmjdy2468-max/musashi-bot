/**
 * 🔱 MUSASHI BOT · core/messageDedup.js
 * منع معالجة نفس الرسالة أكثر من مرة (عند إعادة الاتصال أو التكرار الشبكي)
 * باستخدام مخزن LRU محدود الحجم وزمن انتهاء TTL لمنع تضخم الذاكرة.
 */
const MAX_SEEN = 2000;
const TTL_MS = 5 * 60 * 1000;

const seenMessages = new Map(); // id -> timestamp

export function markAndCheckDuplicateMessage(messageId, now = Date.now()) {
  const id = String(messageId || "").trim();
  if (!id) return false;

  const prev = seenMessages.get(id);
  if (prev !== undefined && now - prev < TTL_MS) {
    return true;
  }

  seenMessages.set(id, now);
  if (seenMessages.size > MAX_SEEN) {
    for (const [k, ts] of seenMessages) {
      if (now - ts >= TTL_MS || seenMessages.size > MAX_SEEN) {
        seenMessages.delete(k);
      }
      if (seenMessages.size <= MAX_SEEN * 0.85) break;
    }
  }
  return false;
}

export function clearMessageDedup() {
  seenMessages.clear();
}

export function getDedupCacheSize() {
  return seenMessages.size;
}
