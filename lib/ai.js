/**
 * 🔱 MUSASHI BOT — طبقة الذكاء الاصطناعي الموحّدة
 * ------------------------------------------------------------
 * محادثة نصية + توليد صور، بعدة مزوّدين وترتيب أولوية:
 *   1) Pollinations (مجاني، بلا مفتاح)   ← الافتراضي
 *   2) Groq       (إن وُجد GROQ_API_KEY)
 *   3) Gemini     (إن وُجد GEMINI_API_KEY)
 *   4) OpenAI     (إن وُجد OPENAI_API_KEY)
 *
 * كل الدوال تُرجع نصاً/بُفَراً جاهزاً، وتُطلق خطأً عربياً واضحاً عند الفشل.
 */
import { IDENTITY } from "../core/theme.js";
import { MENU_BORDER, creditLine } from "../core/menuStyle.js";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const DEFAULT_SYSTEM = `أنت MUSASHI BOT، مساعد ذكي عربي داخل واتساب، من تطوير فريق MUSASHI.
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

async function postJson(url, body, { headers = {}, timeout = 45000 } = {}) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": UA, ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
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
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) throw new Error("لا يوجد مفتاح");
  const data = await postJson(
    "https://api.groq.com/openai/v1/chat/completions",
    { model: process.env.GROQ_MODEL || model, messages, temperature: 0.8 },
    { headers: { authorization: `Bearer ${key}` }, timeout }
  );
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error("رد فارغ");
  return String(text).trim();
}

async function viaGemini(messages, { timeout = 45000 } = {}) {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new Error("لا يوجد مفتاح");
  const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";
  const system = messages.find((m) => m.role === "system")?.content || "";
  const conversation = messages
    .filter((m) => m.role !== "system")
    .map((m) => `${m.role === "assistant" ? "assistant" : "user"}: ${m.content}`)
    .join("\n");

  const data = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
    { contents: [{ parts: [{ text: `${system}\n\n${conversation}` }] }] },
    { timeout }
  );
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("\n");
  if (!text) throw new Error("رد فارغ");
  return String(text).trim();
}

async function viaOpenRouter(messages, { timeout = 45000 } = {}) {
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (!key) throw new Error("لا يوجد مفتاح");
  const data = await postJson(
    "https://openrouter.ai/api/v1/chat/completions",
    {
      model: process.env.OPENROUTER_MODEL || "openai/gpt-4o-mini",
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

async function viaOpenAi(messages, { timeout = 45000 } = {}) {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new Error("لا يوجد مفتاح");
  const data = await postJson(
    "https://api.openai.com/v1/chat/completions",
    { model: process.env.OPENAI_MODEL || "gpt-4o-mini", messages, temperature: 0.8 },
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
  const keyed = ["openrouter", "groq", "gemini", "openai"].filter(
    (name) => process.env[`${name.toUpperCase()}_API_KEY`]?.trim()
  );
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
        const msg = String(err?.message || err);
        errors.push(`${name}: ${msg}`);

        // حصة مجانية منتهية أو مفتاح خاطئ → لا فائدة من إعادة المحاولة
        if (/402|FREE_LIMIT|401|403|مزدحم/i.test(msg)) break;

        if (attempt < 2) await sleep(700 * attempt);
      }
    }
  }

  const quotaOnly = errors.length > 0 && errors.every((e) => /402|FREE_LIMIT|مزدحم/i.test(e));
  const hint = quotaOnly
    ? "\n\n💡 الخدمة المجانية مزدحمة (ردّ واحد كل 45 ثانية). أضف مفتاحاً مجانياً من Groq أو Google Gemini في ملف .env ليعمل الذكاء الاصطناعي بلا قيود."
    : "";

  throw new AiError(
    `❌ تعذّر الحصول على رد من خدمات الذكاء الاصطناعي حالياً.${hint}\n> ${errors.slice(0, 3).join("\n> ")}`
  );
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
        const res = await fetch(url, {
          headers: { "user-agent": UA },
          signal: AbortSignal.timeout(timeout),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const type = res.headers.get("content-type") || "";
        const buf = Buffer.from(await res.arrayBuffer());
        if (!type.startsWith("image/") || buf.length < 5_000) throw new Error("استجابة غير صورية");
        return { buffer: buf, mimetype: type.split(";")[0], url, seed, model };
      } catch (err) {
        errors.push(`${model}: ${err?.message || err}`);
        if (attempt < 2) await sleep(err?.message?.includes("402") ? 4000 : 1200);
      }
    }
  }

  throw new AiError(
    `❌ تعذّر توليد الصورة حالياً (ضغط على الخدمة المجانية).\n> ${errors.slice(0, 3).join("\n> ")}\n\n💡 حاول بعد دقيقة، أو أضف مفتاحاً في .env.`
  );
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
