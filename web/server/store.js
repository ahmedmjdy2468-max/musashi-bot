import fs from "node:fs";
import path from "node:path";

const EMPTY = () => ({
  bots: {},          // phone -> { id, phone, status, createdAt, connectedAt, updatedAt }
  sessions: {},      // sha256(sid) -> { role, phone?, exp, createdAt }
  complaints: [],
  devChats: {},      // phone -> [{ id, from: 'owner'|'dev', text, ts }]
  announcements: [],
  events: [],
  chat: [],
  chatUsers: {},     // uid -> { id, name, avatar, phoneMasked, createdAt }
  mutes: {},         // uid -> until(ms) | 0 (دائم)
  audit: [],         // سجل تدقيق لوحة المطور: { id, ts, action, target, result, detail }
  settings: {},      // إعدادات لوحة المطور: { devPasswordHash?, userRules?: { maskedPhone: { blocked, note } } }
  seq: 1,
});

/** تخزين JSON بسيط وذري. استبدله بـ UltraDB لاحقاً دون تغيير بقية الكود. */
export function createStore(file) {
  let data = EMPTY();
  if (file) {
    try {
      data = { ...EMPTY(), ...JSON.parse(fs.readFileSync(file, "utf8")) };
      // تطبيع الأشكال: نسخة مستعادة/معدّلة يدويًا بحقول null كانت تُسقط
      // /api/stats وكل مسار يفترض كائنًا/مصفوفة.
      const empty = EMPTY();
      for (const k of Object.keys(empty)) {
        const wantArray = Array.isArray(empty[k]);
        if (wantArray ? !Array.isArray(data[k]) : (typeof data[k] !== typeof empty[k] || data[k] === null)) {
          console.error(`[store] حقل ${k} بشكل غير صالح — أُعيد لقيمته الفارغة دون مسح بقية البيانات.`);
          data[k] = empty[k];
        }
      }
    } catch (e) {
      if (e.code !== "ENOENT") {
        // لا نمسح قاعدة تالفة بصمت: نحفظها جانبًا للاسترجاع اليدوي
        const aside = `${file}.corrupt-${Date.now()}.json`;
        try { fs.renameSync(file, aside); console.error("[store] قاعدة بيانات تالفة حُفظت في", aside, "وبدأنا بقاعدة فارغة."); }
        catch { console.error("[store] تعذّرت قراءة قاعدة البيانات وحفظ نسختها التالفة:", e.message); }
      }
    }
  }
  let timer = null;
  let lastFlushErrorAt = 0;
  const flush = () => {
    if (!file) return true;
    clearTimeout(timer);
    timer = null;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = file + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
      fs.renameSync(tmp, file);
      return true;
    } catch (e) {
      // كان هذا يرمي داخل مؤقّت save() فيقتل العملية (502). الآن: سجل واضح
      // بمعدل محدود + إعادة محاولة، والبيانات باقية في الذاكرة.
      if (Date.now() - lastFlushErrorAt > 60_000) {
        lastFlushErrorAt = Date.now();
        console.error(`[store] تعذّر حفظ قاعدة موقع التنصيب (${e.code || e.message}) — تحقق من مساحة الاستضافة وصلاحيات مجلد البيانات. ستُعاد المحاولة تلقائيًا.`);
      }
      if (!timer) { timer = setTimeout(() => { try { flush(); } catch {} }, 5_000); timer.unref?.(); }
      throw e;
    }
  };
  return {
    data,
    nextId: () => data.seq++,
    save() {
      if (file && !timer) { timer = setTimeout(() => { try { flush(); } catch { /* سُجّل وجُدولت إعادة المحاولة */ } }, 250); timer.unref?.(); }
    },
    flush,
  };
}
