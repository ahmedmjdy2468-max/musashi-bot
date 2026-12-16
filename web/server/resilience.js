// طبقة صمود موقع التنصيب: أخطاء عربية بسبب حقيقي + خطوة تالية، مهلات،
// health خفيف، وحارس عملية بحدود. بلا اعتماديات — قابلة للاختبار معزولة.

const AR = {
  timeout: "انتهت مهلة العملية قبل أن يرد واتساب/الخادم — انتظر لحظات ثم حاول مرة واحدة من جديد. إن تكرر، أعد تشغيل البوت من الاستضافة.",
  whatsapp: "البوت الرئيسي غير متصل بواتساب الآن، فلا يمكن إرسال الكود — تأكد أن البوت الرئيسي يعمل ومقترن، ثم اطلب كودًا جديدًا.",
  initializing: "البوت ما زال يُهيّئ البوتات الفرعية — انتظر حتى يكتمل الإقلاع (نحو دقيقة) ثم حاول مجددًا.",
  io: "تعذّر حفظ بيانات الموقع على قرص الاستضافة (مساحة ممتلئة أو صلاحيات) — حرّر مساحة وتأكد أن مجلد البيانات قابل للكتابة، ثم أعد المحاولة.",
  adapter: "تعذّر تنفيذ العملية في محرك البوتات الفرعية — انتظر لحظات وحاول مجددًا. إن تكرر، أعد تشغيل البوت من الاستضافة.",
  internal: "حدث عطل داخلي في خادم الموقع وسُجّل في سجل الخادم — حاول مجددًا بعد لحظات. إن تكرر، أعد تشغيل البوت من الاستضافة.",
};

export function redactForLog(value) {
  return String(value ?? "")
    .replace(/\b\d{8,15}\b/g, (m) => `${m.slice(0, 3)}***${m.slice(-3)}`)
    .replace(/(code|token|secret|password|api[_-]?key)\s*[:=]\s*\S+/gi, "$1=[محجوب]")
    .slice(0, 300);
}

export function logSafe(context, err, logger = console) {
  try {
    const code = err?.code ? ` code=${redactForLog(err.code)}` : "";
    logger.error(`[WEB][${context}]${code} ${redactForLog(err?.message || err || "unknown")}`);
  } catch { /* التسجيل نفسه لا يكسر الطلب أبدًا */ }
}

/** تصنيف خطأ إلى رد عربي مفهوم. context: auth|install|stats|music|adapter|internal */
export function classifyError(err, context = "internal") {
  const msg = String(err?.message || err || "");
  const code = String(err?.code || "");
  if (code === "TIMEOUT" || /timed?\s*out|timeout|مهلة/i.test(msg))
    return { status: 504, error: "TIMEOUT", message: AR.timeout, retryable: true };
  if (code === "INITIALIZING" || /يُهيّئ|initializ|not ready/i.test(msg))
    return { status: 503, error: "INITIALIZING", message: AR.initializing, retryable: true };
  if (/غير متصل|not connected|connection closed|connection lost|socket.*closed|not open|stream errored|428|515/i.test(msg) || ["ECONNRESET", "EPIPE"].includes(code))
    return { status: 503, error: context === "auth" ? "MAIN_OFFLINE" : "WHATSAPP_OFFLINE", message: AR.whatsapp, retryable: true };
  if (["EACCES", "EPERM", "EROFS", "ENOSPC", "EIO"].includes(code))
    return { status: 503, error: "STORAGE", message: AR.io, retryable: true };
  if (context === "adapter" || context === "install")
    return { status: 502, error: "ADAPTER", message: AR.adapter, retryable: true };
  return { status: 500, error: "INTERNAL", message: AR.internal, retryable: true };
}

export function sendClassifiedError(res, err, context = "internal", logger = console) {
  const c = classifyError(err, context);
  logSafe(context, err, logger);
  if (res.headersSent || res.writableEnded) { try { res.end(); } catch {} return c; }
  try { res.status(c.status).json({ ok: false, error: c.error, message: c.message, retryable: c.retryable }); }
  catch { try { res.end(); } catch {} }
  return c;
}

/** مهلة صلبة على عملية قد تعلّق (إرسال واتساب، إقران). لا تلغي العملية الأصلية. */
export function withTimeout(fn, ms, label = "operation") {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const e = new Error(`timeout: ${label} after ${ms}ms`);
      e.code = "TIMEOUT";
      reject(e);
    }, ms);
    timer.unref?.();
  });
  return Promise.race([Promise.resolve().then(fn), timeout]).finally(() => clearTimeout(timer));
}

/** حالة بوت لا ترمي أبدًا: محوّل مكسور = unknown مع بديل من السجل إن وُجد. */
export function safeState(adapter, phone, fallback = "none", logger = console) {
  try {
    const s = adapter?.state?.(phone);
    return typeof s === "string" && s ? s : fallback;
  } catch (e) {
    logSafe("adapter.state", e, logger);
    return fallback;
  }
}

/** health خفيف: لا قاعدة، لا محوّل، لا ذكاء اصطناعي — يرد حتى لو تعطّل الباقي. */
export function healthHandler(_req, res) {
  res.setHeader?.("Cache-Control", "no-store");
  res.status(200).json({ ok: true, service: "musashi-site", uptimeSec: Math.floor(process.uptime()), ts: Date.now() });
}

const STREAM_RE = /\/(events|stream)(\?|$)/;
/** مهلة طلبات API المعلّقة (عدا SSE وبث الصوت). */
export function requestTimeoutMiddleware(ms = 30_000, logger = console) {
  return (req, res, next) => {
    if (STREAM_RE.test(req.url || "") || /\/audio(\?|$)/.test(req.url || "")) return next();
    const timer = setTimeout(() => {
      if (!res.headersSent && !res.writableEnded) {
        logSafe("request-timeout", new Error(`${req.method} ${String(req.url || "").split("?")[0]}`), logger);
        try { res.status(504).json({ ok: false, error: "TIMEOUT", message: AR.timeout, retryable: true }); } catch {}
      }
    }, ms);
    timer.unref?.();
    const clear = () => clearTimeout(timer);
    res.once?.("finish", clear);
    res.once?.("close", clear);
    next();
  };
}

/**
 * حارس عملية بحدود: استثناء واحد لا يقتل الموقع، لكن سيل استثناءات يعني
 * عملية زومبي ترد 502 — عندها خروج نظيف ليعيد المشرف (الاستضافة/pm2) التشغيل.
 * idempotent عبر global حتى لا تتضاعف المستمعات عند إعادة الاستدعاء.
 */
export function installProcessGuards({ logger = console, maxInWindow = 10, windowMs = 60_000, onFatal, onError, proc = process } = {}) {
  if (global.__mstProcessGuards) return global.__mstProcessGuards;
  const hits = [];
  const guard = (kind) => (err) => {
    try { onError?.(kind, err); } catch {}
    logSafe(kind, err, logger);
    const t = Date.now();
    hits.push(t);
    while (hits.length && t - hits[0] > windowMs) hits.shift();
    if (hits.length > maxInWindow) {
      logger.error(`[WEB][fatal] ${hits.length} أخطاء غير ملتقطة خلال ${Math.round(windowMs / 1000)}ث — خروج لإعادة تشغيل نظيفة من المشرف.`);
      if (onFatal) onFatal(err);
      else proc.exit(1);
    }
  };
  proc.on("uncaughtException", guard("uncaughtException"));
  proc.on("unhandledRejection", guard("unhandledRejection"));
  global.__mstProcessGuards = { hits };
  return global.__mstProcessGuards;
}
