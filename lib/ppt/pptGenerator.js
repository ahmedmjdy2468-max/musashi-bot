// ─────────────────────────────────────────────
// Al-Jin · lib/ppt/pptGenerator.js
// المساعد موساشي: structured JSON output (internal provider details stay internal)
// ─────────────────────────────────────────────

import { GEMINI_SYSTEM_PROMPT } from './geminiSystemPrompt.js';
import { SLIDE_SCHEMA } from './slideSchema.js';
import { getVar } from '../../core/vars.js';
import { cleanEnvValue, proxyFor, dispatcherFor, assistantFailure } from '../ai.js';

export async function generateSlideData(parsedInput) {
  const apiKey = cleanEnvValue(getVar('GEMINI_API_KEY')) || cleanEnvValue(getVar('GOOGLE_GENERATIVE_AI_API_KEY')) || cleanEnvValue(getVar('GOOGLE_API_KEY'));
  if (!apiKey) throw new Error('المساعد موساشي غير مهيأ بعد: أضف مفتاح المساعد في ملف البيئة (.env) كما هو موثّق في .env.example، ثم أعد تشغيل البوت.');

  const { topic, subtopics, theme, slideCount } = parsedInput;

  const promptContent = `Generate a PowerPoint presentation structure for:
- Topic: ${topic}
- Key Subtopics to cover: ${subtopics || 'General overview and key details'}
- Desired Visual Theme Style: ${theme || 'Modern, clean, professional'}
- Target Slide Count: ${slideCount || 6}`;

  const payload = {
    contents: [
      {
        role: 'user',
        parts: [{ text: promptContent }]
      }
    ],
    systemInstruction: {
      parts: [{ text: GEMINI_SYSTEM_PROMPT }]
    },
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: SLIDE_SCHEMA,
      temperature: 0.7
    }
  };

  const models = ['gemini-3.8-flash', 'gemini-3.5-flash-lite'];
  let lastError = null;

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const dispatcher = await dispatcherFor(proxyFor(url));
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(payload),
        ...(dispatcher ? { dispatcher } : {}),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const e = new Error(`HTTP ${res.status}`);
        e.status = res.status;
        e.detail = `${data?.error?.status || ''} ${data?.error?.message || ''}`;
        throw e;
      }

      const json = await res.json();
      const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;

      if (!rawText) {
        throw new Error('رد فارغ');
      }

      const parsedData = JSON.parse(rawText);
      return parsedData;
    } catch (err) {
      console.error('[PPT] assistant attempt failed:', err?.status || err?.message);
      lastError = err;
    }
  }

  throw new Error(assistantFailure(lastError ? [lastError] : []).replace(/^❌\s*/, ''));
}
