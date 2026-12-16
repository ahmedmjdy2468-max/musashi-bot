// مساعد الذكاء الاصطناعي للوحة: مزودون من مفاتيح البيئة فقط، بلا أسرار مضمّنة.
// الإعدادات غير الحساسة (مزود/نموذج/حرارة/تعليمات) تُحفظ في store.settings.ai.
export const AI_PROVIDERS = {
  gemini: { label: "Google Gemini", env: ["GEMINI_API_KEY", "GOOGLE_API_KEY"], defaultModel: "gemini-2.0-flash" },
  groq: { label: "Groq", env: ["GROQ_API_KEY"], defaultModel: "llama-3.3-70b-versatile" },
  openrouter: { label: "OpenRouter", env: ["OPENROUTER_API_KEY"], defaultModel: "openai/gpt-4o-mini" },
  openai: { label: "OpenAI", env: ["OPENAI_API_KEY"], defaultModel: "gpt-4o-mini" },
};
const OPENAI_COMPAT = {
  groq: "https://api.groq.com/openai/v1/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
  openai: "https://api.openai.com/v1/chat/completions",
};
export const AI_DEFAULTS = {
  provider: "gemini", model: "", temperature: 0.7,
  systemPrompt: "أنت مساعد موساشي الذكي داخل لوحة تحكم بوت واتساب عربي. أجب بالعربية بوضوح وإيجاز، وساعد في الإعدادات والأوامر وحل المشاكل.",
};
export function aiSettings(store) {
  const s = { ...AI_DEFAULTS, ...(store?.data?.settings?.ai || {}) };
  if (!AI_PROVIDERS[s.provider]) s.provider = "gemini";
  s.temperature = Math.min(2, Math.max(0, Number(s.temperature) || 0.7));
  return s;
}
export function aiKey(provider, env = process.env) {
  for (const name of AI_PROVIDERS[provider]?.env || []) if (env[name]) return env[name];
  return "";
}
export function aiStatus(store, env = process.env) {
  const s = aiSettings(store);
  return {
    settings: s,
    providers: Object.entries(AI_PROVIDERS).map(([id, p]) => ({
      id, label: p.label, configured: Boolean(aiKey(id, env)), defaultModel: p.defaultModel, envNames: p.env,
    })),
    configured: Boolean(aiKey(s.provider, env)),
  };
}
export class AiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
function mapHttp(status, bodyText) {
  if (status === 400) return new AiError(400, "AI_BAD_REQUEST", "رفض المزود الطلب — تحقق من اسم النموذج في إعدادات المساعد.");
  if (status === 401 || status === 403) return new AiError(502, "AI_KEY", "مفتاح الذكاء الاصطناعي مرفوض أو منتهي — حدّثه في ملف البيئة ثم أعد تشغيل البوت.");
  if (status === 404) return new AiError(502, "AI_MODEL", "النموذج المختار غير موجود عند المزود — غيّره من إعدادات المساعد.");
  if (status === 429) return new AiError(429, "AI_RATE", "تجاوزت حد طلبات المزود مؤقتًا — انتظر قليلًا أو بدّل المزود/النموذج.");
  if (status >= 500) return new AiError(502, "AI_PROVIDER", "خادم مزود الذكاء الاصطناعي متعطل مؤقتًا — حاول بعد قليل.");
  return new AiError(502, "AI_PROVIDER", `فشل طلب الذكاء الاصطناعي (رمز ${status}). ${String(bodyText || "").slice(0, 160)}`);
}
async function callOnce({ provider, model, key, messages, temperature, fetchImpl, timeoutMs }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    let res;
    if (provider === "gemini") {
      const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
      const contents = messages.filter((m) => m.role !== "system").map((m) => ({
        role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }],
      }));
      res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST", signal: ctrl.signal,
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({ contents, ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), generationConfig: { temperature } }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw mapHttp(res.status, data?.error?.message);
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("").trim();
      if (!text) throw new AiError(502, "AI_EMPTY", "رجع المزود برد فارغ — جرّب صياغة أخرى أو نموذجًا آخر.");
      return text;
    }
    res = await fetchImpl(OPENAI_COMPAT[provider], {
      method: "POST", signal: ctrl.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages, temperature }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw mapHttp(res.status, data?.error?.message);
    const text = data?.choices?.[0]?.message?.content?.trim();
    if (!text) throw new AiError(502, "AI_EMPTY", "رجع المزود برد فارغ — جرّب صياغة أخرى أو نموذجًا آخر.");
    return text;
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (e?.name === "AbortError") throw new AiError(504, "AI_TIMEOUT", "انتهت مهلة انتظار المزود — حاول مرة أخرى.");
    throw new AiError(502, "AI_NETWORK", "تعذّر الوصول إلى مزود الذكاء الاصطناعي — تحقق من شبكة الخادم.");
  } finally { clearTimeout(timer); }
}
export async function aiChat(store, history, { env = process.env, fetchImpl = fetch, timeoutMs = 30_000, overrides = {} } = {}) {
  const s = { ...aiSettings(store), ...overrides };
  if (!AI_PROVIDERS[s.provider]) throw new AiError(400, "AI_PROVIDER_ID", "مزود ذكاء اصطناعي غير معروف.");
  const key = aiKey(s.provider, env);
  if (!key) throw new AiError(503, "AI_NOT_CONFIGURED",
    `المساعد غير مهيأ: أضف ${AI_PROVIDERS[s.provider].env[0]} إلى ملف البيئة (.env) ثم أعد تشغيل البوت.`);
  const model = String(s.model || AI_PROVIDERS[s.provider].defaultModel).trim();
  const clean = (Array.isArray(history) ? history : [])
    .filter((m) => m && ["user", "assistant"].includes(m.role) && typeof m.content === "string" && m.content.trim())
    .slice(-12).map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  if (!clean.length || clean[clean.length - 1].role !== "user")
    throw new AiError(400, "AI_MESSAGE", "اكتب رسالة أولًا.");
  const messages = [{ role: "system", content: String(s.systemPrompt || AI_DEFAULTS.systemPrompt).slice(0, 2000) }, ...clean];
  const args = { provider: s.provider, model, key, messages, temperature: s.temperature, fetchImpl, timeoutMs };
  try { return { reply: await callOnce(args), provider: s.provider, model }; }
  catch (e) {
    // إعادة محاولة واحدة للأعطال المؤقتة فقط
    if (e instanceof AiError && ["AI_RATE", "AI_PROVIDER", "AI_NETWORK", "AI_TIMEOUT"].includes(e.code)) {
      await new Promise((r) => setTimeout(r, 800));
      return { reply: await callOnce(args), provider: s.provider, model };
    }
    throw e;
  }
}
export function saveAiSettings(store, patch) {
  const cur = aiSettings(store);
  const next = { ...cur };
  if (patch.provider !== undefined) {
    if (!AI_PROVIDERS[patch.provider]) throw new AiError(400, "AI_PROVIDER_ID", "مزود ذكاء اصطناعي غير معروف.");
    next.provider = patch.provider;
  }
  if (patch.model !== undefined) next.model = String(patch.model).trim().slice(0, 120);
  if (patch.temperature !== undefined) next.temperature = Math.min(2, Math.max(0, Number(patch.temperature) || 0));
  if (patch.systemPrompt !== undefined) next.systemPrompt = String(patch.systemPrompt).slice(0, 2000);
  store.data.settings.ai = next;
  store.flush(); // حفظ فوري يبقى بعد إعادة التشغيل
  return next;
}
