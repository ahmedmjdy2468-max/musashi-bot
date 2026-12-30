/**
 * 🔱 MUSASHI BOT — المساعد موساشي (طبقة موحّدة)
 * ------------------------------------------------------------
 * محادثة نصية + توليد صور. المزود والنموذج تفاصيل داخلية لا تظهر في أي
 * واجهة؛ كل فشل يُطلق سبباً عربياً حقيقياً قابلاً للتصرف بلا كشف مفتاح.
 */
import { IDENTITY } from "../core/theme.js";
import { MENU_BORDER, creditLine } from "../core/menuStyle.js";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const DEFAULT_SYSTEM = `أنت المساعد موساشي، مساعد ذكي عربي داخل واتساب، من تطوير فريق MUSASHI. لا تذكر اسم أي مزود أو نموذج ذكاء اصطناعي أبداً؛ إن سُئلت فأنت «المساعد موساشي» فقط.
تحدث بالعربية الفصحى المبسطة، بأسلوب محترم وواضح ومختصر.
لا تذكر أي بوت أو مطور آخر. إذا لم تعرف الإجابة فقل ذلك بصراحة.`;

export class AiError extends Error {
  constructor(message, { provider } = {}) {
    super(message);
    this.name = "AiError";
    this.provider = provider;
  }
}

/* ────────────────────────── أدوات ────────────────────────── */

/** قيمة بيئة نظيفة: بلا مسافات طرفية وبلا اقتباس محيط (خطأ نسخ شائع). */
export function cleanEnvValue(value) {
  let v = String(value ?? "").trim();
  if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) v = v.slice(1, -1).trim();
  return v;
}
const envKey = (...names) => {
  for (const n of names) { const v = cleanEnvValue(process.env[n]); if (v) return v; }
  return "";
};
/** مفتاح المساعد بأيٍّ من أسماء المتغيرات الشائعة الموثّقة. */
export const assistantKey = () => envKey("GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY", "GOOGLE_API_KEY");

const DEPRECATED_MODEL = /^gemini-(1\.|2\.0|3\.)/i;
const cleanModel = (m) => cleanEnvValue(m).replace(/^models\//i, "").trim();
/** نماذج المحاولة: متغير البيئة الموثّق (إن لم يكن متقادماً) ثم الحالي وبديله. */
export function assistantModels() {
  const wanted = [cleanModel(process.env.GEMINI_MODEL), "gemini-2.5-flash", "gemini-2.5-flash-lite"];
  return wanted.filter((m, i, a) => m && !DEPRECATED_MODEL.test(m) && a.indexOf(m) === i);
}

// fetch في Node لا يقرأ HTTPS_PROXY تلقائياً؛ بدونه يفشل المساعد على
// استضافات لا تخرج للإنترنت إلا عبر بروكسي رغم سلامة المفتاح.
export function proxyFor(url, env = process.env) {
  let host = "";
  try { host = new URL(url).hostname.toLowerCase(); } catch { return ""; }
  const noProxy = cleanEnvValue(env?.NO_PROXY || env?.no_proxy).toLowerCase();
  if (noProxy.split(",").map((x) => x.trim().replace(/^\./, "")).some((x) => x && (x === "*" || host === x || host.endsWith(`.${x}`)))) return "";
  return cleanEnvValue(env?.HTTPS_PROXY || env?.https_proxy || env?.ALL_PROXY || env?.all_proxy || env?.HTTP_PROXY || env?.http_proxy);
}
const dispatcherCache = new Map();
export async function dispatcherFor(proxyUrl) {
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

async function postJson(url, body, { headers = {}, timeout = 45000 } = {}) {
  const proxy = proxyFor(url);
  let res;
  try {
    const dispatcher = await dispatcherFor(proxy);
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": UA, ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
      ...(dispatcher ? { dispatcher } : {}),
    });
  } catch (e) {
    if (e?.code === "AI_PROXY") throw e;
    const err = new Error(String(e?.cause?.message || e?.message || "network"));
    err.causeCode = String(e?.cause?.code || e?.code || "");
    err.proxyUsed = Boolean(proxy);
    err.timedOut = e?.name === "TimeoutError" || e?.name === "AbortError";
    throw err;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}`);
    err.status = res.status;
    err.detail = `${data?.error?.status || ""} ${data?.error?.message || ""}`;
    err.retryAfter = res.headers?.get?.("retry-after") || "";
    throw err;
  }
  return data;
}

/** سبب عربي حقيقي قابل للتصرف من أخطاء المحاولات — بلا اسم مزود/نموذج/مفتاح. */
export function assistantFailure(errors = []) {
  const has = (fn) => errors.some(fn);
  const detail = (e) => String(e?.detail || e?.message || "");
  if (has((e) => e?.code === "AI_PROXY" || e?.proxyUsed)) return "❌ تعذّر الوصول إلى المساعد موساشي عبر البروكسي المضبوط في ملف البيئة — تحقق من عنوان HTTPS_PROXY وبياناته وأنه يعمل، وتأكد أن اعتماديات البوت مثبّتة كاملة (npm install)، أو احذفه إن كان الخادم يتصل مباشرة، ثم أعد تشغيل البوت.";
  if (has((e) => e?.status === 401 || /API_KEY_INVALID|api key not valid|invalid api key|incorrect api key/i.test(detail(e)))) return "❌ مفتاح المساعد موساشي مرفوض: تأكد أنك نسخته كاملاً بلا مسافات أو علامات اقتباس، وأنه مفعّل، ثم حدّثه في ملف البيئة (.env) وأعد تشغيل البوت.";
  if (has((e) => (e?.status === 403 || /PERMISSION_DENIED/i.test(detail(e))) && /location|region|country|not supported/i.test(detail(e)))) return "❌ خدمة المساعد موساشي غير متاحة من موقع خادم الاستضافة الحالي — جرّب استضافة في منطقة أخرى أو مرّر الاتصال عبر بروكسي (HTTPS_PROXY في ملف البيئة) ثم أعد التشغيل.";
  if (has((e) => e?.status === 403 || /PERMISSION_DENIED/i.test(detail(e)))) return "❌ رُفض الوصول بمفتاح المساعد موساشي الحالي: تحقق أن الخدمة مفعّلة لهذا المفتاح وأنه غير مقيّد بنطاق أو عنوان آخر، أو أنشئ مفتاحاً جديداً وحدّثه في ملف البيئة (.env) ثم أعد تشغيل البوت.";
  if (has((e) => e?.status === 429 || /RESOURCE_EXHAUSTED|quota|rate.?limit|مزدحم|402/i.test(detail(e)))) return "❌ استُنفدت حصة المساعد موساشي الحالية أو ازدحم مؤقتاً — انتظر قليلاً ثم حاول مجدداً، وإن تكرر فانتظر تجدّد الحصة أو استخدم مفتاحاً آخر في ملف البيئة (.env).";
  if (has((e) => e?.status === 404 || /NOT_FOUND|no longer available/i.test(detail(e)))) return "❌ إعداد المساعد موساشي الحالي غير متاح بعد الآن: اترك متغير النموذج في ملف البيئة (.env) فارغاً ليُستخدم الإعداد الحالي المدعوم، ثم أعد تشغيل البوت.";
  if (has((e) => e?.timedOut)) return "❌ انتهت مهلة انتظار المساعد موساشي قبل وصول الرد — اتصال الخادم بطيء أو الخدمة مزدحمة؛ حاول مجدداً، وإن تكرر فافحص شبكة الاستضافة.";
  if (has((e) => /ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(`${e?.causeCode || ""} ${detail(e)}`))) return "❌ تعذّر الوصول إلى المساعد موساشي: خادم الاستضافة لا يحلّ أسماء النطاقات (DNS) حالياً — افحص اتصال الخادم بالإنترنت وإعدادات DNS ثم حاول مجدداً.";
  if (has((e) => e?.status >= 500)) return "❌ خدمة المساعد موساشي متعطلة أو مزدحمة مؤقتاً من جهتها — حاول بعد دقائق، فإن استمر فالمشكلة ليست في إعداداتك.";
  if (has((e) => e?.status === 400)) return "❌ رفضت خدمة المساعد موساشي إعداد الطلب الحالي: اترك متغير النموذج في ملف البيئة (.env) فارغاً ليُستخدم الإعداد المدعوم، ثم أعد تشغيل البوت وحاول مجدداً.";
  if (!errors.length || has((e) => /لا يوجد مفتاح/.test(detail(e)))) return "❌ المساعد موساشي غير مهيأ بعد: أضف مفتاح المساعد في ملف البيئة (.env) كما هو موثّق في .env.example، ثم أعد تشغيل البوت.";
  return "❌ تعذّر الوصول إلى المساعد موساشي من خادم الاستضافة — افحص اتصال الخادم بالإنترنت، وإن كانت الاستضافة تتطلب بروكسي فاضبط HTTPS_PROXY في ملف البيئة (.env) ثم أعد التشغيل.";
}

/* ────────────────────────── المزوّدون ────────────────────────── */

/**
 * Pollinations المجاني يسمح بردّ واحد كل 45 ثانية لكل IP.
 * نمنع استهلاك الحصة بأخطاء 402 متكررة عبر بوابة زمنية بسيطة.
 */
let lastPollinationsAt = 0;
const POLLINATIONS_MIN_GAP = 45_000;

async function pollinationsGate() {
  const wait = lastPollinationsAt + POLLINATIONS_MIN_GAP - Date.now();
  if (wait <= 0) {
    lastPollinationsAt = Date.now();
    return;
  }
  // انتظار قصير مقبول، وإلا نفشل سريعاً لنجرّب مزوّداً آخر
  if (wait <= 8_000) {
    await sleep(wait);
    lastPollinationsAt = Date.now();
    return;
  }
  throw new Error("الحد المجاني مزدحم");
}

async function viaPollinations(messages, { timeout = 45000, model = "openai" } = {}) {
  await pollinationsGate();
  const data = await postJson(
    "https://text.pollinations.ai/openai",
    { model, messages, temperature: 0.8 },
    { timeout }
  );
  const text = data?.choices?.[0]?.message?.content;
  if (!text || !String(text).trim()) throw new Error("رد فارغ");
  return String(text).trim();
}

async function viaGroq(messages, { timeout = 45000, model = "llama-3.3-70b-versatile" } = {}) {
  const key = envKey("GROQ_API_KEY");
  if (!key) throw new Error("لا يوجد مفتاح");
  const data = await postJson(
    "https://api.groq.com/openai/v1/chat/completions",
    { model: cleanModel(process.env.GROQ_MODEL) || model, messages, temperature: 0.8 },
    { headers: { authorization: `Bearer ${key}` }, timeout }
  );
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error("رد فارغ");
  return String(text).trim();
}

async function viaGemini(messages, { timeout = 45000 } = {}) {
  const key = assistantKey();
  if (!key) throw new Error("لا يوجد مفتاح");
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
  const contents = messages.filter((m) => m.role !== "system").map((m) => ({
    role: m.role === "assistant" ? "model" : "user", parts: [{ text: String(m.content) }],
  }));
  let last;
  for (const model of assistantModels()) {
    try {
      const data = await postJson(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        { contents, ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}) },
        { headers: { "x-goog-api-key": key }, timeout }
      );
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("").trim();
      if (text) return text;
      const block = data?.promptFeedback?.blockReason || data?.candidates?.[0]?.finishReason;
      if (/SAFETY|BLOCK|PROHIBITED|RECITATION/i.test(String(block || ""))) {
        const e = new Error("رفض المساعد موساشي هذا المحتوى تحديداً — أعد صياغة سؤالك بصورة أخرى وحاول مجدداً.");
        e.code = "AI_BLOCKED"; throw e;
      }
      last = new Error("رد فارغ");
    } catch (e) {
      if (e?.code === "AI_BLOCKED" || e?.status === 401 || e?.status === 403) throw e;
      last = e; // نموذج غير متاح/حصة/شبكة: جرّب البديل التالي
    }
  }
  throw last || new Error("رد فارغ");
}

async function viaOpenRouter(messages, { timeout = 45000 } = {}) {
  const key = envKey("OPENROUTER_API_KEY");
  if (!key) throw new Error("لا يوجد مفتاح");
  const data = await postJson(
    "https://openrouter.ai/api/v1/chat/completions",
    {
      model: cleanModel(process.env.OPENROUTER_MODEL) || "openai/gpt-4o-mini",
      messages,
      temperature: 0.8,
    },
    {
      headers: {
        authorization: `Bearer ${key}`,
        "HTTP-Referer": process.env.BOT_CHANNEL_URL || "https://musashi.bot",
        "X-Title": "MUSASHI BOT",
      },
      timeout,
    }
  );
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error("رد فارغ");
  return String(text).trim();
}


/**
 * بوابة AI متوافقة مع OpenAI (مثل EdgeOne AI Gateway) — fallback اختياري.
 * تُفعَّل فقط باكتمال URL+KEY+MODEL في بيئة الاستضافة؛ أي نقص/رابط غير
 * آمن يعطّلها بصمت وتكمل السلسلة الحالية. لا يُعاد المفتاح من هذه الدالة.
 */
export function aiGatewayConfig(env = process.env) {
  const rawUrl = cleanEnvValue(env.AI_GATEWAY_URL);
  const key = cleanEnvValue(env.AI_GATEWAY_API_KEY);
  const model = cleanModel(env.AI_GATEWAY_MODEL);
  if (!rawUrl || !key || !model) return null;
  let url;
  try { url = new URL(rawUrl); } catch { return null; }
  const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) return null;
  if (url.username || url.password || url.search || url.hash) return null;
  const path = url.pathname.replace(/\/+$/, "");
  url.pathname = path.endsWith("/chat/completions") ? path : `${path}/chat/completions`;
  return { url: url.toString(), model };
}

async function viaGateway(messages, { timeout = 45000 } = {}) {
  const cfg = aiGatewayConfig();
  if (!cfg) throw new Error("لا يوجد مفتاح");
  const data = await postJson(
    cfg.url,
    { model: cfg.model, messages, temperature: 0.8 },
    { headers: { authorization: `Bearer ${cleanEnvValue(process.env.AI_GATEWAY_API_KEY)}` }, timeout }
  );
  const text = data?.choices?.[0]?.message?.content;
  if (!text || !String(text).trim()) throw new Error("رد فارغ");
  return String(text).trim();
}

async function viaOpenAi(messages, { timeout = 45000 } = {}) {
  const key = envKey("OPENAI_API_KEY");
  if (!key) throw new Error("لا يوجد مفتاح");
  const data = await postJson(
    "https://api.openai.com/v1/chat/completions",
    { model: cleanModel(process.env.OPENAI_MODEL) || "gpt-4o-mini", messages, temperature: 0.8 },
    { headers: { authorization: `Bearer ${key}` }, timeout }
  );
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error("رد فارغ");
  return String(text).trim();
}

/* ────────────────────────── الواجهة العامة ────────────────────────── */

/**
 * محادثة نصية موحّدة.
 * @param {string} text رسالة المستخدم
 * @param {object} options { system, model, history, timeout, providers }
 * @returns {Promise<string>}
 */
export async function aiChat(text, options = {}) {
  const {
    system = DEFAULT_SYSTEM,
    model,
    history = [],
    timeout = 45000,
  } = options;

  // الأولوية للمزوّدين المفتاحيّين (أسرع وأكثر استقراراً)، ثم المجاني
  const hasKey = {
    gemini: Boolean(assistantKey()),
    groq: Boolean(envKey("GROQ_API_KEY")),
    openrouter: Boolean(envKey("OPENROUTER_API_KEY")),
    openai: Boolean(envKey("OPENAI_API_KEY")),
    gateway: Boolean(aiGatewayConfig()),
  };
  const preferred = cleanEnvValue(process.env.AI_PROVIDER).toLowerCase();
  const keyed = [...new Set([preferred, "gemini", "groq", "gateway", "openrouter", "openai"])].filter((n) => hasKey[n]);
  const providers = options.providers || (keyed.length ? [...keyed, "pollinations"] : ["pollinations"]);

  const messages = [
    ...(system ? [{ role: "system", content: system }] : []),
    ...history.slice(-12).map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content })),
    { role: "user", content: String(text ?? "").trim() },
  ];

  const runners = {
    pollinations: () => viaPollinations(messages, { timeout, model }),
    groq: () => viaGroq(messages, { timeout, model }),
    gemini: () => viaGemini(messages, { timeout }),
    openai: () => viaOpenAi(messages, { timeout }),
    openrouter: () => viaOpenRouter(messages, { timeout }),
    gateway: () => viaGateway(messages, { timeout }),
  };

  const errors = [];
  for (const name of providers) {
    const run = runners[name];
    if (!run) continue;

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const reply = await run();
        if (reply) return reply;
      } catch (err) {
        if (err?.code === "AI_BLOCKED") throw new AiError(`❌ ${err.message}`);
        errors.push(err);
        // مفتاح مرفوض/حصة/إعداد غير متاح → البديل التالي لا إعادة نفس المحاولة
        if ([400, 401, 402, 403, 404, 429].includes(err?.status) || /مزدحم/.test(String(err?.message || ""))) break;
        if (attempt < 2) await sleep(700 * attempt);
      }
    }
  }

  throw new AiError(assistantFailure(errors));
}

export const askAI = aiChat;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ────────────────────────── الذاكرة ────────────────────────── */

const conversations = new Map();
const MAX_TURNS = 10;
const TTL_MS = 3 * 60 * 60 * 1000;

function memoryKey(persona, sender) {
  return `${persona}:${sender}`;
}

export function getHistory(persona, sender) {
  const key = memoryKey(persona, sender);
  const entry = conversations.get(key);
  if (!entry) return [];
  if (Date.now() - entry.updatedAt > TTL_MS) {
    conversations.delete(key);
    return [];
  }
  return entry.turns;
}

export function pushHistory(persona, sender, userText, assistantText) {
  const key = memoryKey(persona, sender);
  const turns = getHistory(persona, sender);
  turns.push({ role: "user", content: userText });
  turns.push({ role: "assistant", content: assistantText });
  while (turns.length > MAX_TURNS * 2) turns.shift();
  conversations.set(key, { turns, updatedAt: Date.now() });
}

export function clearHistory(persona, sender) {
  const key = memoryKey(persona, sender);
  const had = conversations.delete(key);
  return had;
}

export function clearAllHistory() {
  const count = conversations.size;
  conversations.clear();
  return count;
}

/** محادثة بذاكرة تلقائية لكل مرسل */
export async function aiChatWithMemory(text, { persona = "musashi", sender = "unknown", system, model, timeout } = {}) {
  const history = getHistory(persona, sender);
  const reply = await aiChat(text, { system, model, history, timeout });
  pushHistory(persona, sender, text, reply);
  return reply;
}

/* ────────────────────────── توليد الصور ────────────────────────── */

export const IMAGE_STYLES = {
  anime: "anime style, detailed, vibrant colors, studio quality",
  realistic: "photorealistic, 8k, sharp focus, natural lighting",
  cinematic: "cinematic lighting, dramatic composition, film still",
  cyberpunk: "cyberpunk neon, futuristic, glowing accents",
  watercolor: "soft watercolor painting, gentle brush strokes",
  "3d": "3d render, octane, soft shadows, high detail",
  logo: "minimal vector logo, clean background, flat design",
  manga: "japanese manga ink style, black and white, screentone",
};

/**
 * يبني رابط صورة مولّدة من Pollinations.
 * @returns {string} URL
 */
export function buildImageUrl(prompt, options = {}) {
  const {
    width = 1024,
    height = 1024,
    model = "flux",
    seed,
    style = null,
    nologo = true,
  } = options;

  const styleText = style ? IMAGE_STYLES[style] || style : "";
  const fullPrompt = [String(prompt || "").trim(), styleText].filter(Boolean).join(", ");
  const params = new URLSearchParams({
    width: String(width),
    height: String(height),
    model,
    enhance: "true",
  });
  if (seed !== undefined && seed !== null) params.set("seed", String(seed));
  if (nologo) params.set("nologo", "true");

  return `https://image.pollinations.ai/prompt/${encodeURIComponent(fullPrompt)}?${params.toString()}`;
}

/** ينزّل الصورة المولّدة كـ Buffer مع تحقق من أنها صورة فعلية */
export async function generateImage(prompt, options = {}) {
  const { timeout = 90000, ...rest } = options;
  const models = [rest.model || "flux", "turbo", "sana"].filter((m, i, arr) => arr.indexOf(m) === i);
  const errors = [];

  for (const model of models) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const seed = rest.seed ?? Math.floor(Math.random() * 1_000_000);
      const url = buildImageUrl(prompt, { ...rest, model, seed });
      try {
        const dispatcher = await dispatcherFor(proxyFor(url));
        const res = await fetch(url, {
          headers: { "user-agent": UA },
          signal: AbortSignal.timeout(timeout),
          ...(dispatcher ? { dispatcher } : {}),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const type = res.headers.get("content-type") || "";
        const buf = Buffer.from(await res.arrayBuffer());
        if (!type.startsWith("image/") || buf.length < 5_000) throw new Error("استجابة غير صورية");
        return { buffer: buf, mimetype: type.split(";")[0], url, seed, model };
      } catch (err) {
        errors.push(err);
        if (attempt < 2) await sleep(err?.message?.includes("402") ? 4000 : 1200);
      }
    }
  }

  throw new AiError("❌ تعذّر توليد الصورة حالياً: خدمة الصور مزدحمة أو غير متاحة من خادم الاستضافة — حاول بعد دقيقة، وإن تكرر فافحص اتصال الخادم بالإنترنت.");
}

/* ────────────────────────── تلميحات جاهزة ────────────────────────── */

export function aiFooter() {
  return `> *${IDENTITY.signature}*`;
}

/* ─────────────────────────── صناديق شات AI (نمط MUSASHI) ─────────────────────────── */

const AI_BOT_MARK = "*𝐌𝐔𝐒𝐀𝐒𝐇𝐈 𝐁𝐎𝐓" + "*";

/** إعادة ضبط بوابة Pollinations الزمنية (للاختبارات) */
export function resetPollinationsGate() {
  lastPollinationsAt = 0;
}

/** صندوق «جاري التفكير...» الذي يُعدَّل لاحقًا بالرد */
export function aiLoadingBox() {
  return [
    MENU_BORDER,
    "> ┃ ⌯💭︙ جـاري الـتـفـكـيـر...",
    `> ${AI_BOT_MARK}`,
    MENU_BORDER,
    `> ${creditLine()}`,
  ].join("\n");
}

/** صندوق الرد النهائي: ما قاله المستخدم ثم رد الذكاء الاصطناعي */
export function aiReplyBox({ userText = "", answer = "" } = {}) {
  const lines = [MENU_BORDER];
  if (userText) {
    lines.push("> ┃ ⌯👤︙ *انـت*", String(userText).slice(0, 500), "> ┃");
  }
  lines.push(
    "> ┃ ⌯🌀︙ *الـرد*",
    String(answer || "").trim().slice(0, 4000),
    "> ┃",
    `> ${AI_BOT_MARK}`,
    MENU_BORDER,
    `> ${creditLine()}`,
  );
  return lines.join("\n");
}

/** صندوق شرح الاستخدام (الشات بلا توكن + أمر المسح) */
export function aiUsageBox({ title = "شـات AI", cmd, extra = [] } = {}) {
  return [
    MENU_BORDER,
    `> ┃ ⌯🤖︙ *${title}*`,
    ...extra.map((row) => `> ┃ ⌯${row}`),
    `> ┃ ⌯✎︙ \`.${cmd} اكتب سؤالك\``,
    `> ┃ ⌯🔄︙ \`.${cmd} مسح\` — مـحـادثـة جـديـدة`,
    "> ┃ ⌯💡︙ بـدون تـوكـن",
    `> ${AI_BOT_MARK}`,
    MENU_BORDER,
    `> ${creditLine()}`,
  ].join("\n");
}

/** صندوق قصير لرسالة نظام (مثل تأكيد المسح) */
export function aiMiniBox(icon, line) {
  return [
    MENU_BORDER,
    `> ┃ ⌯${icon}︙ ${line}`,
    `> ${AI_BOT_MARK}`,
    MENU_BORDER,
    `> ${creditLine()}`,
  ].join("\n");
}

/**
 * فهم صورة (Vision) عبر Pollinations — يُرسل الصورة كـ data URI مع السؤال.
 * @param {string} prompt سؤال المستخدم عن الصورة
 * @param {string} imageDataUri صورة بصيغة data:image/...;base64,...
 * @returns {Promise<string>}
 */
export async function aiVision(prompt, imageDataUri, { system, timeout = 60000 } = {}) {
  const messages = [
    { role: "system", content: system || DEFAULT_SYSTEM },
    {
      role: "user",
      content: [
        { type: "text", text: String(prompt || "اشرح هذه الصورة بالتفصيل").trim() },
        { type: "image_url", image_url: { url: String(imageDataUri || "") } },
      ],
    },
  ];
  await pollinationsGate();
  const data = await postJson(
    "https://text.pollinations.ai/openai",
    { model: "openai", messages },
    { timeout }
  );
  const text = data?.choices?.[0]?.message?.content;
  if (!text || !String(text).trim()) throw new Error("رد فارغ");
  return String(text).trim();
}
