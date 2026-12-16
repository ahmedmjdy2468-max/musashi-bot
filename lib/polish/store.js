/**
 * 🔱 MUSASHI BOT · lib/polish/store.js
 * مساعد تخزين دائم: كل محركات polish تكتب تحت global.db.polish
 * (UltraDB يحفظ تلقائياً عند touch) أو تحت مخزن مُحقن في الاختبارات.
 * لا بيانات وهمية: تبدأ فارغة تماماً.
 */

export function polishStore(db = globalThis.db) {
  if (!db || typeof db !== "object") {
    // بيئة بلا قاعدة (اختبار/تشغيل جزئي): مخزن ذاكرة مؤقت صريح
    if (!globalThis.__polishMemStore) globalThis.__polishMemStore = {};
    db = globalThis.__polishMemStore;
  }
  if (!db.polish || typeof db.polish !== "object") db.polish = {};
  return db.polish;
}

export function touch(db = globalThis.db) {
  try { db?.touch?.(); } catch { /* الحفظ الدوري في UltraDB يغطي الباقي */ }
}

export function dayKey(now = Date.now()) {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

export function isJid(value) {
  return typeof value === "string" && /^[\w.\-]+@(s\.whatsapp\.net|lid|g\.us)$/.test(value);
}
