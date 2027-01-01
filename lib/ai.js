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
  if (has((e) => e?.code === "AI_PROXY" || e?.proxyUsed)) return "❌ تعذّر الوصول إلى المساعد موساشي عبر مسار الاتصال الحالي. اطلب من المالك فحص اتصال الاستضافة ثم أعد المحاولة.";
  if (has((e) => e?.status === 401 || /API_KEY_INVALID|api key not valid|invalid api key|incorrect api key/i.test(detail(e)))) return "❌ مفتاح المساعد موساشي مرفوض. اطلب من المالك تحديثه ثم أعد المحاولة.";
  if (has((e) => (e?.status === 403 || /PERMISSION_DENIED/i.test(detail(e))) && /location|region|country|not supported/i.test(detail(e)))) return "❌ خدمة المساعد موساشي غير متاحة من موقع خادم الاستضافة الحالي. اطلب من المالك فحص الاتصال ثم أعد المحاولة.";
  if (has((e) => e?.status === 403 || /PERMISSION_DENIED/i.test(detail(e)))) return "❌ رُفض الوصول بمفتاح المساعد موساشي الحالي. اطلب من المالك مراجعته ثم أعد المحاولة.";
  if (has((e) => e?.status === 429 || /RESOURCE_EXHAUSTED|quota|rate.?limit|مزدحم|402/i.test(detail(e)))) return "❌ استُنفدت حصة المساعد موساشي الحالية أو ازدحم مؤقتاً — انتظر قليلاً ثم حاول مجدداً.";
  if (has((e) => e?.status === 404 || /NOT_FOUND|no longer available/i.test(detail(e)))) return "❌ إعداد المساعد موساشي الحالي غير متاح بعد الآن. اطلب من المالك تحديثه ثم أعد المحاولة.";
  if (has((e) => e?.timedOut)) return "❌ انتهت مهلة انتظار المساعد موساشي قبل وصول الرد — اتصال الخادم بطيء أو الخدمة مزدحمة؛ حاول مجدداً، وإن تكرر فافحص شبكة الاستضافة.";
  if (has((e) => /ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(`${e?.causeCode || ""} ${detail(e)}`))) return "❌ تعذّر الوصول إلى المساعد موساشي: خادم الاستضافة لا يحلّ أسماء النطاقات (DNS) حالياً — افحص اتصال الخادم بالإنترنت وإعدادات DNS ثم حاول مجدداً.";
  if (has((e) => e?.status >= 500)) return "❌ خدمة المساعد موساشي متعطلة أو مزدحمة مؤقتاً من جهتها — حاول بعد دقائق، فإن استمر فالمشكلة ليست في إعداداتك.";
  if (has((e) => e?.status === 400)) return "❌ رفضت خدمة المساعد موساشي إعداد الطلب الحالي. اطلب من المالك مراجعته ثم أعد المحاولة.";
  if (!errors.length || has((e) => /لا يوجد مفتاح/.test(detail(e)))) return "❌ المساعد موساشي غير مهيأ بعد. اطلب من المالك تهيئته ثم أعد المحاولة.";
  return "❌ تعذّر الوصول إلى المساعد موساشي من خادم الاستضافة — حاول مجدداً بعد قليل.";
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

const IMAGE_UNAVAILABLE =
  "توليد الصور يحتاج تهيئة رسمية للمساعد موساشي. لا تُرسل صورة مولّدة من خدمة غير رسمية.";

function officialImageSize(width, height) {
  const w = Number(width) || 1024;
  const h = Number(height) || 1024;
  if (h > w * 1.15) return "1024x1792";
  if (w > h * 1.15) return "1792x1024";
  return "1024x1024";
}

/**
 * توليد الصور يتم عبر الواجهة الرسمية فقط عند وجود مفتاح.
 * لا يُبنى رابط خدمة صور غير رسمية.
 */
export function buildImageUrl() {
  throw new AiError(IMAGE_UNAVAILABLE);
}

/** يولّد صورة عبر الواجهة الرسمية إن توفّر المفتاح، وإلا يرفض بلا شبكة غير رسمية */
export async function generateImage(prompt, options = {}) {
  const key = envKey("OPENAI_API_KEY");
  if (!key) throw new AiError(IMAGE_UNAVAILABLE);

  const styleText = options.style ? IMAGE_STYLES[options.style] || options.style : "";
  const fullPrompt = [String(prompt || "").trim(), styleText].filter(Boolean).join(", ");
  if (fullPrompt.length < 3) throw new AiError("الوصف قصير جداً لتوليد صورة.");

  const timeout = options.timeout || 90000;
  const size = officialImageSize(options.width, options.height);
  const data = await postJson(
    "https://api.openai.com/v1/images/generations",
    {
      model: cleanModel(process.env.OPENAI_IMAGE_MODEL) || "dall-e-3",
      prompt: fullPrompt.slice(0, 3500),
      size,
      n: 1,
      response_format: "b64_json",
    },
    { headers: { authorization: `Bearer ${key}` }, timeout },
  );
  const b64 = data?.data?.[0]?.b64_json;
  if (!b64) throw new AiError("تعذّر توليد الصورة من التهيئة الرسمية.");
  const buffer = Buffer.from(String(b64), "base64");
  if (buffer.length < 100) throw new AiError("تعذّر توليد الصورة من التهيئة الرسمية.");
  return { buffer, mimetype: "image/png", seed: null, model: "official" };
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

function bufferFromDataUri(imageDataUri) {
  const match = String(imageDataUri || "").match(/^data:([^;,]+);base64,([\s\S]+)$/i);
  if (!match) return null;
  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length) return null;
  return { mime: match[1] || "image/jpeg", buffer };
}

async function localVisionFallback(buffer, mime) {
  const sharpMod = await import("sharp");
  const sharp = sharpMod.default || sharpMod;
  const meta = await sharp(buffer).metadata().catch(() => ({}));
  let ocrText = "";
  try {
    const { ocrImageWithFallback } = await import("./apiHelper.js");
    ocrText = await ocrImageWithFallback(buffer).catch(() => "");
  } catch {
    ocrText = "";
  }
  return [
    "تعذّر التحليل البصري الكامل الآن.",
    `وصف محلي فقط: الأبعاد ${meta.width || 0}×${meta.height || 0}، الصيغة ${meta.format || mime}.`,
    ocrText ? `النص الظاهر في الصورة:\n${ocrText}` : "لم يظهر نص واضح داخل الصورة.",
  ].join("\n");
}

/**
 * فهم صورة عبر التهيئة الرسمية فقط. بلا مفتاح رسمي لا تُرفع الصورة إلى خدمة غير رسمية.
 * @param {string} prompt سؤال المستخدم عن الصورة
 * @param {string} imageDataUri صورة بصيغة data:image/...;base64,...
 * @returns {Promise<string>}
 */
export async function aiVision(prompt, imageDataUri, { system, timeout = 60000 } = {}) {
  const parsed = bufferFromDataUri(imageDataUri);
  if (!parsed) throw new AiError("تعذّر قراءة الصورة المرفقة.");

  const key = assistantKey();
  if (key) {
    let lastVisionError;
    for (const model of assistantModels()) {
      try {
        const data = await postJson(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
            contents: [{
              parts: [
                { text: String(prompt || "اشرح هذه الصورة بالتفصيل").trim() },
                { inline_data: { mime_type: parsed.mime, data: parsed.buffer.toString("base64") } },
              ],
            }],
          },
          { headers: { "x-goog-api-key": key }, timeout },
        );
        const reply = data?.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("").trim();
        if (reply) return reply;
        lastVisionError = new Error("رد فارغ");
      } catch (err) {
        lastVisionError = err;
        if (err?.status === 401 || err?.status === 403) break;
      }
    }
    if (lastVisionError) {
      return localVisionFallback(parsed.buffer, parsed.mime);
    }
  }

  return localVisionFallback(parsed.buffer, parsed.mime);
}
