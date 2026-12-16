/**
 * 🔒 MUSASHI BOT · core/privacy.js
 * سياسة الخصوصية: رقم هاتف العضو (JID) يبقى مخزّنًا داخليًا في UltraDB فقط،
 * ولا يظهر أبدًا في أي واجهة أو رسالة أو ملف شخصي — يُعرض لقبه إن وُجد،
 * وإلا يظهر رمز مقنّع مثل: 9665••••01.
 */

/** إخفاء رقم الهاتف في رمز مقنّع آمن للعرض. */
export function maskJid(jid) {
  const raw = String(jid || "").split("@")[0].replace(/\D/g, "");
  if (!raw) return "عضو";
  if (raw.length <= 6) return `${raw.slice(0, 2)}••••`;
  return `${raw.slice(0, 4)}••••${raw.slice(-2)}`;
}

/** هل هذا «الاسم» رقم هاتف كامل متنكّر؟ (أرقام فقط/بمقدمة + أو سلسلة أرقام طويلة) */
export function isPhoneLikeName(value) {
  const s = String(value || "").trim();
  if (!s) return false;
  const digits = s.replace(/\D/g, "");
  if (digits.length >= 7 && /^[+\d][\d\s\-()]*$/.test(s)) return true;
  return /\d{9,}/.test(s.replace(/[\s\-()]/g, ""));
}

/**
 * اسم العرض الآمن: اللقب المحفوظ إن وُجد وإلا الرمز المقنّع — لا أرقام أبدًا.
 * الاسم المحفوظ نفسه قد يكون رقم الهاتف (pushName غائب فحُفظ الرقم) — يُرفض ويُقنَّع.
 */
export function displayJid(jid, storedName = "") {
  const name = String(storedName || "").replace(/[\u0000-\u001f<>@]/g, "").trim().slice(0, 32);
  if (!name || isPhoneLikeName(name)) return maskJid(jid);
  return name;
}

/** اسم آمن من سجل المستخدم بأي حقل وُجد (name/pushName/لقب ساموراي) وإلا مقنّع. */
export function safeUserName(db, jid) {
  const u = db?.users?.[jid] || {};
  for (const cand of [u.name, u.pushName, u.samurai?.displayName]) {
    const n = displayJid(jid, cand);
    if (n !== maskJid(jid)) return n;
  }
  return maskJid(jid);
}

/** هل يتسرّب رقم كامل لأيٍّ من هؤلاء في نص؟ (لاختبارات الخصوصية والحرّاس) */
export function containsFullPhone(text, jids = []) {
  const s = String(text || "");
  return (jids || []).some((jid) => {
    const raw = String(jid || "").split("@")[0].replace(/\D/g, "");
    return raw.length >= 7 && s.includes(raw);
  });
}
