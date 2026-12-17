// ─────────────────────────────────────────────
//  Al-Jin · lib/llm.js
//  One chat helper for subtitles, .trt and .bot (المساعد موساشي): internal fallbacks only.
//  The live model list is read from the API, each model has its own rate limit, so when one is
//  busy the next model is tried instantly. Plain fetch, no npm packages.
//    purpose 'fast'    → smallest/fastest models first (chat)
//    purpose 'quality' → biggest models first (translation)
// ─────────────────────────────────────────────
import { aiChat as musashiAiChat, assistantFailure, cleanEnvValue, proxyFor, dispatcherFor } from './ai.js';
import { getVar } from '../core/vars.js';
const aiKey = (name) => cleanEnvValue(getVar(name, ''));
/** مفتاح المساعد بأيٍّ من أسماء المتغيرات الشائعة الموثّقة (vars أو بيئة). */
const assistantKey = () => aiKey('GEMINI_API_KEY') || aiKey('GOOGLE_GENERATIVE_AI_API_KEY') || aiKey('GOOGLE_API_KEY');
const aiChat = async (messages) => {
  const list = Array.isArray(messages) ? messages : [{ role: 'user', content: String(messages || '') }];
  const system = list.filter((m) => m.role === 'system').map((m) => m.content).join('\n').trim();
  const nonSystem = list.filter((m) => m.role !== 'system');
  const lastUser = nonSystem.length ? nonSystem[nonSystem.length - 1] : { content: '' };
  const history = nonSystem.slice(0, -1);
  const res = await musashiAiChat(String(lastUser.content || ''), {
    ...(system ? { system } : {}),
    history,
  });
  return { text: typeof res === 'string' ? res : res?.text || '', model: 'musashi-ai' };
};

const GROQ = 'https://api.groq.com/openai/v1';
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models';
const FAST = ['llama-3.1-8b-instant', 'openai/gpt-oss-20b', 'llama-3.3-70b-versatile', 'meta-llama/llama-4-scout-17b-16e-instruct', 'openai/gpt-oss-120b', 'qwen/qwen3-32b', 'moonshotai/kimi-k2-instruct'];
const QUALITY = ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'meta-llama/llama-4-maverick-17b-128e-instruct', 'moonshotai/kimi-k2-instruct-0905', 'moonshotai/kimi-k2-instruct', 'meta-llama/llama-4-scout-17b-16e-instruct', 'qwen/qwen3-32b', 'openai/gpt-oss-20b', 'llama-3.1-8b-instant'];
const SKIP = /whisper|guard|tts|playai|orpheus|compound|safeguard|embed|distil|allam/i;
const MAX_TRIES = 6;

const parked = new Map();                       // "provider:model" → until (ms)
const isParked = (k) => (parked.get(k) || 0) > Date.now();
const park = (k, sec) => parked.set(k, Date.now() + sec * 1000);
export const _resetLlm = () => { parked.clear(); cache = { at: 0, ids: [] }; };

async function call(url, { method = 'POST', headers = {}, body, timeout = 60000 } = {}) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeout);
  try {
    const dispatcher = await dispatcherFor(proxyFor(url));
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined, signal: ac.signal, ...(dispatcher ? { dispatcher } : {}) });
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch {}
    if (!res.ok) {
      const e = new Error(`HTTP ${res.status}`);
      e.status = res.status; e.detail = `${json?.error?.status || ''} ${json?.error?.message || json?.message || ''}`;
      e.retryAfter = Number(res.headers.get('retry-after')) || 0;
      throw e;
    }
    return json ?? {};
  } catch (e) {
    if (e?.name === 'AbortError') { const t = new Error('timed out'); t.status = 408; throw t; }
    throw e;
  } finally { clearTimeout(timer); }
}

const clean = (t) => String(t || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

let cache = { at: 0, ids: [] };
async function groqModels(key) {
  if (Date.now() - cache.at < 3600_000 && cache.ids.length) return cache.ids;
  try {
    const j = await call(`${GROQ}/models`, { method: 'GET', headers: { Authorization: `Bearer ${key}` }, timeout: 10000 });
    const ids = (j.data || []).filter((m) => m.active !== false && !SKIP.test(m.id)).map((m) => m.id);
    if (ids.length) cache = { at: Date.now(), ids };
    return ids;
  } catch { return cache.ids; }
}

export async function groqChat(messages, { purpose = 'fast', maxTokens = 1024, temperature = 0.3 } = {}) {
  const key = aiKey('GROQ_API_KEY');
  if (!key) throw Object.assign(new Error('لا يوجد مفتاح'), { status: -1 });
  const live = await groqModels(key);
  const pref = purpose === 'quality' ? QUALITY : FAST;
  const order = live.length ? [...pref.filter((m) => live.includes(m)), ...live.filter((m) => !pref.includes(m))] : pref;
  const notes = [];
  let tries = 0;
  for (const model of order) {
    if (isParked(`groq:${model}`)) continue;
    if (tries++ >= MAX_TRIES) break;
    try {
      const j = await call(`${GROQ}/chat/completions`, { headers: { Authorization: `Bearer ${key}` }, body: { model, messages, temperature, max_tokens: maxTokens } });
      const text = clean(j?.choices?.[0]?.message?.content);
      if (text) return { text };
      notes.push('empty');
    } catch (e) {
      if (e.status === 401 || e.status === 403) throw e;
      park(`groq:${model}`, e.status === 429 ? Math.min(120, e.retryAfter || 45) : (e.status === 404 || e.status === 400) ? 3600 : 30);
      notes.push(e.status === 429 ? 'rate-limited' : 'failed'); if (!notes.status) notes.status = e.status; if (!notes.detail) notes.detail = e.detail || '';
    }
  }
  throw Object.assign(new Error('assistant unavailable'), { status: notes.status, detail: notes.detail });
}

export async function geminiChat(messages, { purpose = 'fast', maxTokens = 1024, temperature = 0.3 } = {}) {
  const key = assistantKey();
  if (!key) throw Object.assign(new Error('لا يوجد مفتاح'), { status: -1 });
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
  const contents = messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.content) }] }));
  const envModel = cleanEnvValue(getVar('GEMINI_MODEL', '')).replace(/^models\//i, '');
  const current = purpose === 'quality' ? ['gemini-3.8-flash', 'gemini-3.5-flash-lite'] : ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];
  const models = [envModel, ...current].filter((m, i, a) => m && !/^gemini-(1\.|2\.0|2\.5)/i.test(m) && a.indexOf(m) === i);
  let last;
  for (const model of models) {
    if (isParked(`gemini:${model}`)) continue;
    try {
      const j = await call(`${GEMINI}/${model}:generateContent`, {
        headers: { 'x-goog-api-key': key },
        body: { contents, ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), generationConfig: { temperature, maxOutputTokens: maxTokens } },
      });
      const text = clean((j?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join(''));
      if (text) return { text };
      last = new Error('رد فارغ');
    } catch (e) {
      last = e;
      if (e.status === 401 || e.status === 403) throw e;
      park(`gemini:${model}`, e.status === 429 ? 60 : 30);
    }
  }
  throw last || new Error('المساعد مزدحم مؤقتاً');
}

/** المساعد موساشي: بدائل داخلية متتابعة. يرجع { text } أو يرمي سبباً عربياً حقيقياً بلا اسم مزود/نموذج. */
export async function smartChat(messages, opts = {}) {
  const errors = [];
  const steps = [
    [() => groqChat(messages, opts), () => !!aiKey('GROQ_API_KEY')],
    [() => geminiChat(messages, opts), () => !!assistantKey()],
    [async () => { const r = await aiChat(messages, { maxTokens: opts.maxTokens || 1024 }); return { text: r.text }; }, () => true],
  ];
  for (const [run, ready] of steps) {
    if (!ready()) continue;
    try { return await run(); } catch (e) { errors.push(e); }
  }
  throw new Error(assistantFailure(errors));
}
