/**
 * User-facing copy sanitizer.
 * Strips provider names, env keys, tokens, signed query strings and raw JIDs
 * before a message is shown in WhatsApp or on a public page.
 */

const LEAK_PATTERNS = [
  [/GIPHY_API_KEY|TENOR_API_KEY/gi, "مفتاح الملصقات"],
  [/TELEGRAM_BOT_TOKEN/gi, "إعداد الحزم"],
  [/GEMINI_API_KEY|GROQ_API_KEY|OPENROUTER_API_KEY|OPENAI_API_KEY|AI_API_KEY/gi, "مفتاح المساعد"],
  [/\bGiphy\b/gi, "مكتبة الملصقات"],
  [/\bAniList\b/gi, "مصدر الأنمي"],
  [/\bJikan\b/gi, "المصدر الاحتياطي"],
  [/\bKitsu\b/gi, "المصدر الاحتياطي"],
  [/\bMyAnimeList\b/gi, "بطاقة العمل"],
  [/\bTrace\.moe\b/gi, "البحث باللقطة"],
  [/\bPollinations\b/gi, "المساعد موساشي"],
  [/\bNoTrack\b/gi, "المساعد موساشي"],
  [/\bOpenAI\b|\bChatGPT\b|\bGPT-?\d*\b/gi, "المساعد موساشي"],
  [/\bGemini\b|\bGroq\b|\bClaude\b|\bAnthropic\b/gi, "المساعد موساشي"],
  [/\bAPI\b/g, "الخدمة"],
];

const JID_RE = /\b\d{5,}(?::\d+)?@(?:s\.whatsapp\.net|lid|g\.us)\b/g;
const SIGNED_URL_RE = /https?:\/\/[^\s]+[?&](?:t|token|sig|signature|c|key)=[^\s]+/gi;
const BOT_TOKEN_URL_RE = /https?:\/\/api\.telegram\.org\/(?:file\/)?bot[^/\s]+\/[^\s]*/gi;
const BARE_URL_RE = /https?:\/\/[^\s]+/gi;
const ARABIC_RE = /[\u0600-\u06FF]/;

export function sanitizePublicText(input, fallback = "تعذّر إكمال الطلب الآن. حاول مرة أخرى بعد لحظات.") {
  let text = String(input ?? "").trim();
  if (!text) return fallback;
  text = text.replace(BOT_TOKEN_URL_RE, "رابط داخلي");
  text = text.replace(SIGNED_URL_RE, "رابط مختصر");
  text = text.replace(JID_RE, "عضو");
  for (const [re, replacement] of LEAK_PATTERNS) text = text.replace(re, replacement);
  text = text.replace(/\bHTTP\s+\d{3}\b/gi, "تعذّر الاتصال");
  return text.slice(0, 500) || fallback;
}

export function publicFailure(err, fallback) {
  return sanitizePublicText(err?.message || err, fallback);
}

/** رد عام: عربي بعد التنقية، وبلا روابط. النص الإنجليزي أو الفارغ يرجع للرسالة الاحتياطية. */
export function publicArabicFailure(err, fallback = "تعذّر إكمال الطلب الآن. حاول مرة أخرى بعد لحظات.") {
  const raw = String(err?.message || err || "").trim();
  if (!ARABIC_RE.test(raw)) return fallback;
  const clean = sanitizePublicText(raw, fallback).replace(BARE_URL_RE, "رابط");
  if (!ARABIC_RE.test(clean)) return fallback;
  return clean;
}

/** رسالة عامة عندما تكون خدمة الموقع غير جاهزة — بلا أسماء إعدادات. */
export const WEB_NOT_READY =
  "⚙️ خدمة الموقع غير جاهزة بعد. اطلب من المالك تهيئتها ثم أعد المحاولة.";
