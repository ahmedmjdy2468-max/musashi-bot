// المساعد موساشي للوحة: المفاتيح من متغيرات البيئة فقط، بلا أسرار مضمّنة.
// اسم المزود والنموذج تفاصيل داخلية: لا تخرج في أي رد API أو واجهة مستخدم،
// وكل فشل يُرجع سبباً عربياً حقيقياً قابلاً للتصرف بلا كشف المفتاح.
export const ASSISTANT_NAME = "المساعد موساشي";

// ترتيب المتغيرات: الموثّق في .env.example أولاً، ثم الأسماء الشائعة الأخرى
// التي تقرأها أدوات التطوير المعروفة، حتى يعمل أي إعداد صحيح موجود أصلاً.
const AI_PROVIDERS = {
  gemini: {
    env: ["GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY", "GOOGLE_API_KEY"],
    modelEnv: "GEMINI_MODEL",
    // النموذج الافتراضي القديم أُوقف؛ الحالي المدعوم أولاً ثم بديل احتياطي.
    models: ["gemini-3.8-flash", "gemini-3.5-flash-lite"],
    url: (model) => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
  },
  groq: {
    env: ["GROQ_API_KEY"], modelEnv: "GROQ_MODEL",
    models: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
    url: () => "https://api.groq.com/openai/v1/chat/completions",
  },
  openrouter: {
    env: ["OPENROUTER_API_KEY"], modelEnv: "OPENROUTER_MODEL",
    models: ["openai/gpt-4o-mini"],
    url: () => "https://openrouter.ai/api/v1/chat/completions",
  },
  openai: {
    env: ["OPENAI_API_KEY"], modelEnv: "OPENAI_MODEL",
    models: ["gpt-4o-mini"],
    url: () => "https://api.openai.com/v1/chat/completions",
  },
};
const PROVIDER_ORDER = ["gemini", "groq", "openrouter", "openai"];

// نماذج متقادمة/موقوفة: إن وُجدت في إعداد محفوظ أو متغير بيئة تُستبدل تلقائياً
// بالحالي المدعوم بدل أن يفشل المساعد رغم سلامة المفتاح.
const DEPRECATED_MODEL = /^gemini-(1\.|2\.0|2\.5)/i;

export const AI_DEFAULTS = {
  provider: "gemini", model: "", temperature: 0.7,
  systemPrompt: "أنت المساعد موساشي داخل لوحة تحكم بوت واتساب عربي. أجب بالعربية بوضوح وإيجاز، وساعد في الإعدادات والأوامر وحل المشاكل.",
};

/** قيمة بيئة نظيفة: بلا مسافات طرفية وبلا علامات اقتباس محيطة (خطأ نسخ شائع). */
export function cleanEnvValue(value) {
  let v = String(value ?? "").trim();
  if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) {
    v = v.slice(1, -1).trim();
  }
  return v;
}

/** اسم نموذج نظيف: يقبل الصيغة المنسوخة من قوائم النماذج (models/…) أيضاً. */
export function cleanModelName(value) {
  return cleanEnvValue(value).replace(/^models\//i, "").trim();
}
const usableModel = (m) => Boolean(m) && !DEPRECATED_MODEL.test(m);

export function aiSettings(store, env = process.env) {
  const raw = store?.data?.settings?.ai || {};
  const s = { ...AI_DEFAULTS, ...raw };
  // مزود محفوظ صراحةً يبقى، وإلا يُحترم AI_PROVIDER الموثّق، وإلا الافتراضي.
  if (!AI_PROVIDERS[raw.provider]) {
    const fromEnv = cleanEnvValue(env?.AI_PROVIDER).toLowerCase();
    s.provider = AI_PROVIDERS[fromEnv] ? fromEnv : AI_DEFAULTS.provider;
  }
  s.model = usableModel(cleanModelName(s.model)) ? cleanModelName(s.model) : "";
  const t = Number(s.temperature);
  s.temperature = Number.isFinite(t) ? Math.min(2, Math.max(0, t)) : AI_DEFAULTS.temperature;
  return s;
}

export function aiKey(provider, env = process.env) {
  for (const name of AI_PROVIDERS[provider]?.env || []) {
    const v = cleanEnvValue(env?.[name]);
    if (v) return v;
  }
  return "";
}

/**
 * ترتيب المحاولة: المهيأ فعلياً فقط. إن كان المختار بلا مفتاح بينما غيره
 * مهيأ، يعمل المهيأ بدل الفشل — هذا كان سبب «يفشل رغم وجود مفتاح».
 */
export function providerOrder(settings, env = process.env) {
  const configured = PROVIDER_ORDER.filter((id) => aiKey(id, env));
  if (!configured.length) return [];
  return [settings.provider, ...configured].filter((id, i, arr) => configured.includes(id) && arr.indexOf(id) === i);
}

/** نماذج المحاولة لمزود: المحفوظ ثم متغير البيئة الموثّق ثم الحالي وبديله. */
export function modelCandidates(provider, settings, env = process.env) {
  const p = AI_PROVIDERS[provider];
  if (!p) return [];
  const wanted = [
    provider === settings.provider ? cleanModelName(settings.model) : "",
    cleanModelName(env?.[p.modelEnv]),
    ...p.models,
  ];
  return wanted.filter((m, i, arr) => usableModel(m) && arr.indexOf(m) === i);
}

/** الحالة العامة للواجهة: الاسم والتهيئة والإعدادات غير الحساسة فقط. */
export function aiStatus(store, env = process.env) {
  const s = aiSettings(store, env);
  return {
    name: ASSISTANT_NAME,
    configured: providerOrder(s, env).length > 0,
    settings: { temperature: s.temperature, systemPrompt: s.systemPrompt },
  };
}

export class AiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

// ───────────────────────── تصنيف الأخطاء ─────────────────────────
// لا يُعاد نص خطأ الخدمة الخام للمستخدم أبداً: قد يحمل اسم مزود/نموذج أو
// تفاصيل داخلية. يُصنَّف السبب الحقيقي ويُصاغ عربياً بما يمكن فعله.

function retryHint(data, headers) {
  const raw = headers?.get?.("retry-after") || data?.error?.details?.find((d) => d?.retryDelay)?.retryDelay || "";
  const sec = Math.ceil(Number(String(raw).replace(/s$/i, "")));
  return Number.isFinite(sec) && sec > 0 ? ` انتظر نحو ${sec} ثانية ثم حاول مجدداً.` : " انتظر قليلاً ثم حاول مجدداً.";
}

function mapHttp(status, data, headers) {
  const err = data?.error || {};
  const detail = `${err.status || ""} ${err.message || ""} ${JSON.stringify(err.details || "")}`;
  if (status === 401 || /API_KEY_INVALID|api key not valid|invalid api key|incorrect api key/i.test(detail)) {
    return new AiError(502, "AI_KEY",
      "مفتاح المساعد مرفوض: تأكد أنك نسخته كاملاً بلا مسافات أو علامات اقتباس، وأنه مفعّل، ثم حدّثه في ملف البيئة (.env) وأعد تشغيل البوت.");
  }
  if (status === 403 || /PERMISSION_DENIED/i.test(detail)) {
    if (/location|region|country|not supported|unsupported/i.test(detail)) {
      return new AiError(502, "AI_REGION",
        "خدمة المساعد غير متاحة من موقع خادم الاستضافة الحالي — جرّب استضافة في منطقة أخرى أو مرّر اتصال الخادم عبر بروكسي (HTTPS_PROXY في ملف البيئة) ثم أعد التشغيل.");
    }
    return new AiError(502, "AI_FORBIDDEN",
      "رُفض الوصول بمفتاح المساعد الحالي: تحقق أن الخدمة مفعّلة لهذا المفتاح وأنه غير مقيّد بنطاق أو عنوان آخر، أو أنشئ مفتاحاً جديداً وحدّثه في ملف البيئة (.env) ثم أعد تشغيل البوت.");
  }
  if (status === 404 || /NOT_FOUND|no longer available|not found.*model|model.*not found/i.test(detail)) {
    return new AiError(502, "AI_MODEL",
      "إعداد المساعد الحالي غير متاح بعد الآن: اترك متغير النموذج في ملف البيئة (.env) فارغاً ليُستخدم الإعداد الحالي المدعوم، أو حدّثه، ثم أعد تشغيل البوت.");
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|rate.?limit|quota/i.test(detail)) {
    const quota = /quota|billing|exceeded your current/i.test(detail);
    return new AiError(429, "AI_RATE", quota
      ? `استُنفدت حصة المساعد الحالية لهذا المفتاح — انتظر تجدّد الحصة أو فعّل خطة مدفوعة أو استخدم مفتاحاً آخر في ملف البيئة (.env).${retryHint(data, headers)}`
      : `المساعد مزدحم الآن بسبب كثرة الطلبات.${retryHint(data, headers)}`);
  }
  if (status === 400 || /INVALID_ARGUMENT/i.test(detail)) {
    return new AiError(400, "AI_BAD_REQUEST",
      "رفضت خدمة المساعد إعداد الطلب الحالي: اترك متغير النموذج في ملف البيئة (.env) فارغاً ليُستخدم الإعداد المدعوم، ثم أعد تشغيل البوت وحاول مجدداً.");
  }
  if (status >= 500) {
    return new AiError(502, "AI_PROVIDER",
      "خدمة المساعد متعطلة أو مزدحمة مؤقتاً من جهتها — حاول بعد دقائق، فإن استمر فالمشكلة ليست في إعداداتك.");
  }
  return new AiError(502, "AI_PROVIDER",
    `فشل طلب المساعد (رمز HTTP ${status}) — حاول مجدداً، فإن تكرر فافحص مفتاح المساعد واتصال الخادم في ملف البيئة (.env).`);
}

function mapNetwork(e, proxyUsed) {
  const code = String(e?.cause?.code || e?.code || "");
  const msg = String(e?.cause?.message || e?.message || "");
  if (e?.name === "AbortError" || e?.name === "TimeoutError" || /timed? ?out/i.test(msg)) {
    return new AiError(504, "AI_TIMEOUT",
      "انتهت مهلة انتظار المساعد قبل وصول الرد — اتصال الخادم بطيء أو الخدمة مزدحمة؛ حاول مجدداً، وإن تكرر فافحص شبكة الاستضافة.");
  }
  if (/CERT|TLS|SSL|UNABLE_TO_VERIFY/i.test(`${code} ${msg}`)) {
    return new AiError(502, "AI_NETWORK",
      "فشل التحقق من اتصال آمن بخدمة المساعد — غالباً ساعة خادم الاستضافة أو شهاداته؛ صحّح وقت الخادم وحدّث شهاداته ثم حاول مجدداً.");
  }
  if (proxyUsed || /proxy/i.test(msg)) {
    return new AiError(502, "AI_PROXY",
      "تعذّر الوصول إلى المساعد عبر البروكسي المضبوط في ملف البيئة — تحقق من عنوان HTTPS_PROXY وبياناته وأنه يعمل، وتأكد أن اعتماديات البوت مثبّتة كاملة (npm install)، أو احذفه إن كان الخادم يتصل مباشرة، ثم أعد تشغيل البوت.");
  }
  if (/ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(`${code} ${msg}`)) {
    return new AiError(502, "AI_NETWORK",
      "تعذّر الوصول إلى خدمة المساعد: خادم الاستضافة لا يحلّ أسماء النطاقات (DNS) حالياً — افحص اتصال الخادم بالإنترنت وإعدادات DNS ثم حاول مجدداً.");
  }
  return new AiError(502, "AI_NETWORK",
    "تعذّر الوصول إلى خدمة المساعد من خادم الاستضافة — افحص اتصال الخادم بالإنترنت، وإن كانت الاستضافة تتطلب بروكسي فاضبط HTTPS_PROXY في ملف البيئة (.env) ثم أعد التشغيل.");
}

// ───────────────────────── البروكسي ─────────────────────────
// fetch في Node لا يقرأ HTTPS_PROXY تلقائياً؛ بدونه يفشل المساعد على
// استضافات لا تخرج للإنترنت إلا عبر بروكسي رغم سلامة المفتاح.

export function proxyFor(url, env = process.env) {
  const noProxy = cleanEnvValue(env?.NO_PROXY || env?.no_proxy).toLowerCase();
  let host = "";
  try { host = new URL(url).hostname.toLowerCase(); } catch { return ""; }
  if (noProxy.split(",").map((s) => s.trim().replace(/^\./, "")).some((s) => s && (s === "*" || host === s || host.endsWith(`.${s}`)))) return "";
  return cleanEnvValue(env?.HTTPS_PROXY || env?.https_proxy || env?.ALL_PROXY || env?.all_proxy || env?.HTTP_PROXY || env?.http_proxy);
}

const dispatcherCache = new Map();
async function dispatcherFor(proxyUrl) {
  if (!proxyUrl) return undefined;
  if (!dispatcherCache.has(proxyUrl)) {
    dispatcherCache.set(proxyUrl, (async () => {
      let undici;
      try { undici = await import("undici"); } catch {
        // مكوّن البروكسي غير مثبّت: جرّب الاتصال المباشر بدل التعطيل الكامل؛
        // إن فشل سيُصنَّف السبب كبروكسي مع خطوة التثبيت.
        return undefined;
      }
      return new undici.ProxyAgent(proxyUrl);
    })());
  }
  return dispatcherCache.get(proxyUrl);
}

// ───────────────────────── الاستدعاء ─────────────────────────

async function callOnce({ provider, model, key, messages, temperature, fetchImpl, timeoutMs, env }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const url = AI_PROVIDERS[provider].url(model);
  const proxy = proxyFor(url, env);
  try {
    const dispatcher = await dispatcherFor(proxy);
    const init = { method: "POST", signal: ctrl.signal, ...(dispatcher ? { dispatcher } : {}) };
    let res;
    if (provider === "gemini") {
      const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
      const contents = messages.filter((m) => m.role !== "system").map((m) => ({
        role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }],
      }));
      res = await fetchImpl(url, {
        ...init,
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({ contents, ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), generationConfig: { temperature } }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw mapHttp(res.status, data, res.headers);
      const block = data?.promptFeedback?.blockReason || data?.candidates?.[0]?.finishReason;
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("").trim();
      if (!text && /SAFETY|BLOCK|PROHIBITED|RECITATION/i.test(String(block || ""))) {
        throw new AiError(422, "AI_BLOCKED", "رفض المساعد هذا المحتوى تحديداً — أعد صياغة سؤالك بصورة أخرى وحاول مجدداً.");
      }
      if (!text) throw new AiError(502, "AI_EMPTY", "رجع المساعد برد فارغ — قصّر سؤالك أو أعد صياغته وحاول مجدداً.");
      return text;
    }
    res = await fetchImpl(url, {
      ...init,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages, temperature }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw mapHttp(res.status, data, res.headers);
    const text = data?.choices?.[0]?.message?.content?.trim();
    if (!text) throw new AiError(502, "AI_EMPTY", "رجع المساعد برد فارغ — قصّر سؤالك أو أعد صياغته وحاول مجدداً.");
    return text;
  } catch (e) {
    if (e instanceof AiError) throw e;
    throw mapNetwork(e, Boolean(proxy));
  } finally { clearTimeout(timer); }
}

// أخطاء تستحق تجربة البديل التالي (نموذج/مفتاح آخر) بدل إظهارها فوراً.
const FALLBACK_CODES = new Set(["AI_MODEL", "AI_BAD_REQUEST", "AI_RATE", "AI_KEY", "AI_FORBIDDEN", "AI_REGION", "AI_EMPTY", "AI_PROVIDER", "AI_NETWORK", "AI_TIMEOUT", "AI_PROXY"]);
// عند فشل كل البدائل يُعرض السبب الأكثر قابلية للتصرف لا آخر خطأ عابر.
const ERROR_PRIORITY = ["AI_KEY", "AI_FORBIDDEN", "AI_REGION", "AI_PROXY", "AI_RATE", "AI_MODEL", "AI_BAD_REQUEST", "AI_NETWORK", "AI_TIMEOUT", "AI_PROVIDER", "AI_EMPTY"];

export async function aiChat(store, history, { env = process.env, fetchImpl = fetch, timeoutMs = 30_000, overrides = {} } = {}) {
  const s = { ...aiSettings(store, env), ...overrides };
  if (overrides.model !== undefined) s.model = usableModel(cleanModelName(overrides.model)) ? cleanModelName(overrides.model) : "";
  const clean = (Array.isArray(history) ? history : [])
    .filter((m) => m && ["user", "assistant"].includes(m.role) && typeof m.content === "string" && m.content.trim())
    .slice(-12).map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  if (!clean.length || clean[clean.length - 1].role !== "user") {
    throw new AiError(400, "AI_MESSAGE", "اكتب سؤالك للمساعد موساشي أولاً.");
  }
  const providers = providerOrder(s, env);
  if (!providers.length) {
    throw new AiError(503, "AI_NOT_CONFIGURED",
      "المساعد موساشي غير مهيأ بعد: أضف مفتاح المساعد في ملف البيئة (.env) كما هو موثّق في .env.example، ثم أعد تشغيل البوت.");
  }
  const messages = [{ role: "system", content: String(s.systemPrompt || AI_DEFAULTS.systemPrompt).slice(0, 2000) }, ...clean];
  const errors = [];
  for (const provider of providers) {
    for (const model of modelCandidates(provider, s, env)) {
      try {
        const reply = await callOnce({
          provider, model, key: aiKey(provider, env), messages,
          temperature: s.temperature, fetchImpl, timeoutMs, env,
        });
        return { reply, name: ASSISTANT_NAME };
      } catch (e) {
        if (!(e instanceof AiError) || !FALLBACK_CODES.has(e.code)) throw e;
        errors.push(e);
        // مفتاح مرفوض/محظور: بقية نماذج نفس المفتاح لن تنجح — للبديل التالي.
        if (["AI_KEY", "AI_FORBIDDEN", "AI_REGION", "AI_PROXY", "AI_NETWORK", "AI_TIMEOUT"].includes(e.code)) break;
      }
    }
  }
  errors.sort((a, b) => ERROR_PRIORITY.indexOf(a.code) - ERROR_PRIORITY.indexOf(b.code));
  throw errors[0];
}

export function saveAiSettings(store, patch) {
  const cur = aiSettings(store);
  const next = { ...cur };
  // provider/model يُقبلان داخلياً للتوافق فقط؛ الواجهة لا تعرضهما ولا تطلبهما.
  if (patch.provider !== undefined) {
    if (!AI_PROVIDERS[patch.provider]) throw new AiError(400, "AI_PROVIDER_ID", "إعداد المساعد المطلوب غير معروف — حدّث الصفحة وحاول مجدداً.");
    next.provider = patch.provider;
  }
  if (patch.model !== undefined) {
    const m = cleanModelName(patch.model);
    next.model = usableModel(m) ? m.slice(0, 120) : "";
  }
  if (patch.temperature !== undefined) {
    const t = Number(patch.temperature);
    next.temperature = Number.isFinite(t) ? Math.min(2, Math.max(0, t)) : cur.temperature;
  }
  if (patch.systemPrompt !== undefined) next.systemPrompt = String(patch.systemPrompt).slice(0, 2000);
  store.data.settings.ai = next;
  store.flush(); // حفظ فوري يبقى بعد إعادة التشغيل
  return next;
}
