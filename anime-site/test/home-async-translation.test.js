import { test, before, after } from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/* Regression 2026-12-18: /api/home awaited translation of ~100 list
   synopses+titles and blew the 30s proxy timeout («تعذّر جلب البيانات»)
   while /health stayed green. Lists must return cached/pending instantly
   and warm the persistent cache in the background. */
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = 'http://127.0.0.1:18992';
let stub, app, dataDir, translateCalls = 0;

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'musashi-anime-home-async-'));
  fs.writeFileSync(path.join(dataDir, 'news.json'), '[]');
  const media = id => ({ id, title: { romaji: 'Brave Heroes', english: 'Brave Heroes', native: '' },
    coverImage: { extraLarge: '', large: '' }, bannerImage: '',
    description: 'An English story about brave heroes on a long journey across the sea.',
    averageScore: 87, popularity: 10, favourites: 1, episodes: 12, duration: 24,
    season: 'FALL', seasonYear: 2026, format: 'TV', status: 'RELEASING', genres: ['Action'],
    studios: { nodes: [] }, nextAiringEpisode: null, trailer: null });
  const page = n => ({ media: Array.from({ length: n }, (_, i) => media(i + 1)) });
  stub = http.createServer((req, res) => {
    let body = ''; req.on('data', c => body += c); req.on('end', () => {
      const send = obj => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      if (req.url.startsWith('/translate')) {
        translateCalls++;
        // slow provider: awaiting this per list item is the old bug
        return setTimeout(() => send({ translated: 'قصة عربية عن أبطال شجعان في رحلة طويلة عبر البحر.' }), 3000);
      }
      return send({ data: {
        trending: page(12), latest: page(12), currentSeason: page(18), upcoming: page(12),
        popular: page(12), topRated: page(12), newest: page(12), manga: page(12),
        characters: { characters: [] }, airing: { airingSchedules: [] }, genres: ['Action']
      } });
    });
  });
  await new Promise(r => stub.listen(18991, r));
  const cleanEnv = { ...process.env };
  for (const k of ['GEMINI_API_KEY','GOOGLE_GENERATIVE_AI_API_KEY','GOOGLE_API_KEY','GROQ_API_KEY',
    'OPENROUTER_API_KEY','OPENAI_API_KEY','AI_API_KEY','AI_KEY','TRANSLATE_API_KEY',
    'SMTP_HOST','SMTP_USER','SMTP_PASS']) delete cleanEnv[k];
  app = spawn('node', ['server.js'], { cwd: ROOT, env: { ...cleanEnv,
    NODE_ENV: 'development', PORT: '18992', ADMIN_TOKEN: 'test-token', DATA_DIR: dataDir,
    ANILIST_API_URL: 'http://127.0.0.1:18991/graphql', JIKAN_API_URL: 'http://127.0.0.1:9',
    TRANSLATE_API_URL: 'http://127.0.0.1:18991/translate', TRANSLATE_FREE_FALLBACK: '0' } });
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(APP + '/api/health'); if (r.ok) break; } catch {}
    await new Promise(r => setTimeout(r, 250));
  }
});
after(() => { app?.kill(); stub?.close(); });

test('home returns fast with pending translation, then cache warms in background', async () => {
  const t0 = Date.now();
  const r = await fetch(APP + '/api/home');
  const elapsed = Date.now() - t0;
  assert.equal(r.status, 200);
  const home = await r.json();
  assert.ok(elapsed < 2000, `home took ${elapsed}ms, must not wait on translation`);
  assert.equal(home.trending.length, 12);
  assert.equal(home.trending[0].translationStatus, 'pending');
  assert.equal(home.trending[0].descriptionAr, null);
  assert.ok(home.featured.length > 0);
  // background warming: same text deduped across all lists, cached soon after
  let warmed = null;
  for (let i = 0; i < 40 && !warmed; i++) {
    await new Promise(r2 => setTimeout(r2, 500));
    const h = await (await fetch(APP + '/api/home')).json();
    if (h.trending[0].descriptionAr) warmed = h.trending[0];
  }
  assert.ok(warmed, 'background translation never warmed the cache');
  assert.match(warmed.descriptionAr, /قصة عربية/);
  assert.equal(warmed.translationStatus, 'cached');
  assert.ok(translateCalls <= 4, `expected deduped warming, got ${translateCalls} provider calls`);
});
