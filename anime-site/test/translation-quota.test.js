import { test } from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/* Regression 2026-12-18 (live): every synopsis stayed translationStatus
   'pending' with cached=0 and lastError "free translation daily budget
   reached". The free provider's HTTP 429 quota body was discarded, failed
   chunks still burned the local daily budget, and the warm queue churned
   re-failing ~100 texts per home load. Quota must be recognised, must not
   burn budget, must stop the pipeline until the provider reset, and the
   queue must keep its jobs for the automatic resume. */
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let portSeq = 18710;

async function startApp({ mmHandler, description, env = {} }) {
  const stubPort = portSeq++, appPort = portSeq++;
  let mmCalls = 0;
  const media = id => ({ id, title: { romaji: 'Brave Heroes', english: 'Brave Heroes', native: '' },
    coverImage: { extraLarge: '', large: '' }, bannerImage: '',
    description,
    averageScore: 87, popularity: 10, favourites: 1, episodes: 12, duration: 24,
    season: 'FALL', seasonYear: 2026, format: 'TV', status: 'RELEASING', genres: ['Action'],
    studios: { nodes: [] }, nextAiringEpisode: null, trailer: null });
  const page = n => ({ media: Array.from({ length: n }, (_, i) => media(i + 1)) });
  const stub = http.createServer((req, res) => {
    let body = ''; req.on('data', c => body += c); req.on('end', () => {
      const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      if (req.url.startsWith('/mm')) { mmCalls++; return mmHandler(new URL(req.url, 'http://x'), send); }
      return send(200, { data: {
        trending: page(12), latest: page(12), currentSeason: page(18), upcoming: page(12),
        popular: page(12), topRated: page(12), newest: page(12), manga: page(12),
        characters: { characters: [] }, airing: { airingSchedules: [] }, genres: ['Action']
      } });
    });
  });
  await new Promise(r => stub.listen(stubPort, r));
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'musashi-anime-translate-quota-'));
  fs.writeFileSync(path.join(dataDir, 'news.json'), '[]');
  const cleanEnv = { ...process.env };
  for (const k of ['GEMINI_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY', 'GOOGLE_API_KEY', 'GROQ_API_KEY',
    'OPENROUTER_API_KEY', 'OPENAI_API_KEY', 'AI_API_KEY', 'AI_KEY', 'TRANSLATE_API_KEY',
    'TRANSLATE_API_URL', 'LIBRETRANSLATE_URL', 'TRANSLATE_CONTACT_EMAIL', 'ADMIN_EMAIL',
    'MAIL_FROM', 'SMTP_USER', 'TRANSLATE_FREE_DAILY_CHARS']) delete cleanEnv[k];
  const app = spawn('node', ['server.js'], { cwd: ROOT, env: { ...cleanEnv,
    NODE_ENV: 'development', PORT: String(appPort), ADMIN_TOKEN: 'test-token', DATA_DIR: dataDir,
    ANILIST_API_URL: `http://127.0.0.1:${stubPort}/graphql`, JIKAN_API_URL: 'http://127.0.0.1:9',
    MYMEMORY_API_URL: `http://127.0.0.1:${stubPort}/mm`, ...env } });
  const base = `http://127.0.0.1:${appPort}`;
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(base + '/api/health'); if (r.ok) break; } catch {}
    await new Promise(r => setTimeout(r, 250));
  }
  return { base, dataDir, mmCalls: () => mmCalls,
    stop: () => { app.kill(); stub.close(); } };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function poll(fn, tries = 24) {
  let last;
  for (let i = 0; i < tries; i++) { last = await fn(); if (last) return last; await sleep(400); }
  return last;
}

test('provider HTTP 429 quota: recognised, no budget burn, no churn, queue kept', async () => {
  const { base, mmCalls, stop } = await startApp({
    description: 'An English story about brave heroes on a long journey across the sea.',
    mmHandler: (u, send) => send(429, {
      responseData: { translatedText: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY. NEXT AVAILABLE IN  5 HOURS 00 MINUTES 00 SECONDS' },
      responseStatus: 429 })
  });
  try {
    const home = await (await fetch(base + '/api/home')).json();
    assert.equal(home.trending[0].translationStatus, 'pending');
    assert.equal(home.trending[0].descriptionAr, null);
    const tr = await poll(async () => {
      const s = await (await fetch(base + '/api/sources')).json();
      return s.translation.quotaRetryAt ? s.translation : null;
    });
    assert.ok(tr, 'quotaRetryAt never surfaced in /api/sources');
    assert.ok(tr.quotaRetryAt > Date.now() + 4 * 3600_000, 'retry should follow provider reset (~5h)');
    assert.equal(tr.dailyCharsUsed, 0, 'failed quota chunks must not burn the daily budget');
    assert.equal(tr.cached, 0);
    assert.equal(tr.aiConfigured, false);
    assert.ok(tr.warmQueued > 0, 'warm jobs must be kept for automatic resume, not dropped');
    // repeated home loads must not re-hammer the provider while blocked
    await fetch(base + '/api/home'); await fetch(base + '/api/home'); await sleep(1200);
    assert.equal(mmCalls(), 1, `expected a single provider probe, got ${mmCalls()}`);
  } finally { stop(); }
});

test('rejected contact email retries anonymously and Arabic is cached', async () => {
  const { base, stop } = await startApp({
    description: 'An English story about brave heroes on a long journey across the sea.',
    env: { SMTP_USER: 'bad@example.com' },
    mmHandler: (u, send) => u.searchParams.get('de')
      ? send(200, { responseData: { translatedText: 'INVALID EMAIL' }, responseStatus: 403 })
      : send(200, { responseData: { translatedText: 'قصة عربية عن أبطال شجعان في رحلة طويلة عبر البحر.' }, responseStatus: 200 })
  });
  try {
    await fetch(base + '/api/home');
    const warmed = await poll(async () => {
      const h = await (await fetch(base + '/api/home')).json();
      return h.trending[0].descriptionAr ? h.trending[0] : null;
    });
    assert.ok(warmed, 'Arabic never appeared after invalid-email retry');
    assert.match(warmed.descriptionAr, /قصة عربية/);
    const s = await (await fetch(base + '/api/sources')).json();
    assert.ok(s.translation.cached > 0);
    assert.ok(s.translation.dailyCharsUsed > 0, 'successful chunks spend budget');
    assert.equal(s.translation.contactEmailConfigured, true);
  } finally { stop(); }
});

test('daily cap: long synopsis makes partial chunk progress instead of whole-text rejection', async () => {
  const sentence = 'The brave heroes crossed the wide sea and faced the storm together. ';
  const { base, stop } = await startApp({
    description: sentence.repeat(16), // ~1100 chars, several chunks
    env: { TRANSLATE_FREE_DAILY_CHARS: '600' },
    mmHandler: (u, send) => send(200, {
      responseData: { translatedText: 'عبر الأبطال الشجعان البحر الواسع وواجهوا العاصفة معًا.' },
      responseStatus: 200 })
  });
  try {
    await fetch(base + '/api/home');
    const tr = await poll(async () => {
      const s = await (await fetch(base + '/api/sources')).json();
      return s.translation.quotaRetryAt ? s.translation : null;
    });
    assert.ok(tr, 'cap should surface as quota with a retry time');
    assert.ok(tr.cached >= 1, 'first chunk(s) must be cached before the cap stops the rest');
    assert.ok(tr.dailyCharsUsed > 0 && tr.dailyCharsUsed <= 600);
    assert.ok(tr.warmQueued > 0, 'remaining work stays queued for the daily reset');
  } finally { stop(); }
});
