/**
 * 🔱 MUSASHI BOT · lib/webNotify.js
 * إشعارات واتساب بعد عمليات الويب (أسلحة/بنك/غاتشا) — لتوثيق العملية
 * خارج المتصفح في الخاص. الحقن يحدث من index.js عبر global.__mstNotify
 * (بنفس sock للبوت الرئيسي) — إن لم يُحقن تبقى العملية ناجحة بلا إشعار.
 */
export function notifyWhatsapp(jid, text) {
  try {
    if (!jid || !text) return false;
    if (typeof global.__mstNotify !== "function") return false;
    global.__mstNotify(jid, String(text).slice(0, 600));
    return true;
  } catch {
    return false;
  }
}
