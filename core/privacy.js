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

/** اسم العرض الآمن: اللقب المحفوظ إن وُجد وإلا الرمز المقنّع — لا أرقام أبدًا. */
export function displayJid(jid, storedName = "") {
  const name = String(storedName || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 32);
  return name || maskJid(jid);
}
