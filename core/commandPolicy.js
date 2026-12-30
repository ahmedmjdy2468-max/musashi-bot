/**
 * 🔱 MUSASHI BOT · core/commandPolicy.js
 * طبقة سياسة أوامر نظيفة (clean-room) مستوحاة وظيفيًا من توثيق meowsab
 * v2.6.3 (docs/plugins.md) دون نسخ كود: الحزمة المدمجة المشوّشة في
 * core/meowsab.js لا تعرف allowed/denied/timeout/retry، فتُفرض هنا حول
 * execute لكل أمر مسجّل دون لمس الحزمة أو كسر الأوامر الحالية:
 * - allowed: قائمة محادثات فقط (jid كامل، رقم مجرّد، أو لاحقة مثل @g.us).
 * - denied: محادثات ممنوعة أبدًا. allowed تُفحص أولًا ثم denied.
 * - timeout: ثوانٍ لكل محاولة؛ التجاوز = محاولة فاشلة.
 * - retry: محاولات إضافية بعد الرمي/التجاوز (المجموع 1+retry).
 * أمر بلا هذه الحقول يعمل كما كان تمامًا. الرفض صامت (false) كي لا
 * يتسرب وجود الأمر لمحادثة ممنوعة، ولا يُفتح أي مسار اقتران هنا.
 */
const MAX_TIMEOUT_SEC = 600;
const MAX_RETRY = 5;

const asList = (v) => (v == null ? [] : Array.isArray(v) ? v : [v])
  .map((x) => String(x || "").trim()).filter(Boolean);

/** هل يطابق إدخال allowed/denied محادثة؟ jid، رقم مجرّد، أو لاحقة @... */
export function matchesChat(entry, chat) {
  const e = String(entry || "").trim();
  const c = String(chat || "").trim();
  if (!e || !c) return false;
  if (e.startsWith("@")) return c.endsWith(e);
  if (e.includes("@")) return c === e;
  const bare = c.split("@")[0].split(":")[0];
  return bare === e.replace(/\D/g, "") && /^\d+$/.test(e.replace(/\D/g, ""));
}

/** allowed أولًا (إن وُجدت يجب أن تطابق) ثم denied (أي تطابق يمنع). */
export function isChatAllowed(command, chat) {
  const allowed = asList(command?.allowed);
  if (allowed.length && !allowed.some((e) => matchesChat(e, chat))) return false;
  return !asList(command?.denied).some((e) => matchesChat(e, chat));
}

export function policyLimits(command) {
  const t = Number(command?.timeout);
  const r = Number(command?.retry);
  return {
    timeoutMs: Number.isFinite(t) && t > 0 ? Math.min(t, MAX_TIMEOUT_SEC) * 1000 : 0,
    retry: Number.isFinite(r) && r > 0 ? Math.min(Math.floor(r), MAX_RETRY) : 0,
  };
}

/** تشغيل fn مع مهلة لكل محاولة وإعادة عند الفشل؛ آخر خطأ يُرمى كما هو. */
export async function runWithTimeoutRetry(fn, { timeoutMs = 0, retry = 0 } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retry; attempt++) {
    try {
      if (!timeoutMs) return await fn(attempt);
      let timer;
      try {
        return await Promise.race([
          Promise.resolve().then(() => fn(attempt)),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(Object.assign(
              new Error(`command timeout after ${timeoutMs}ms`), { code: "COMMAND_TIMEOUT" })), timeoutMs);
            timer.unref?.();
          }),
        ]);
      } finally { clearTimeout(timer); }
    } catch (error) { lastError = error; }
  }
  throw lastError;
}

/** تغليف execute لأمر واحد مرة واحدة؛ يحفظ this والوسائط والقيمة الراجعة. */
export function wrapCommand(command) {
  if (!command || typeof command.execute !== "function" || command.__musashiPolicy) return command;
  const original = command.execute;
  command.execute = async function (msg, ...rest) {
    const chat = msg?.chat || msg?.from || msg?.key?.remoteJid || "";
    if (!isChatAllowed(command, chat)) return false;
    return runWithTimeoutRetry(() => original.call(this, msg, ...rest), policyLimits(command));
  };
  command.__musashiPolicy = true;
  return command;
}

/**
 * تثبيت السياسة على commandSystem: تغليف المسجّل حاليًا واعتراض register
 * للقادم (إعادة تحميل الوحدات). آمن للتكرار ولا يرمي أبدًا.
 */
export function installCommandPolicy(commandSystem) {
  try {
    if (!commandSystem || commandSystem.__musashiCommandPolicy) return Boolean(commandSystem);
    const registry = commandSystem.registry;
    const registerTarget = registry && typeof registry.register === "function" ? registry : commandSystem;
    if (typeof registerTarget.register === "function") {
      const originalRegister = registerTarget.register.bind(registerTarget);
      registerTarget.register = (command, ...rest) => originalRegister(wrapCommand(command), ...rest);
    }
    for (const command of commandSystem.getAll?.(true, false) || []) wrapCommand(command);
    commandSystem.__musashiCommandPolicy = true;
    return true;
  } catch {
    return false;
  }
}

export default { matchesChat, isChatAllowed, policyLimits, runWithTimeoutRetry, wrapCommand, installCommandPolicy };
