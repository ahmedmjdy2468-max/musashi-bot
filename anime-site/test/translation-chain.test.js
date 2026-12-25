import { test } from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/* Provider chain: when MyMemory quota is exhausted, DeepL/Microsoft/
   LibreTranslate (own keys / self-host) must still deliver Arabic, and
   the permanent cache makes each text a one-time cost. */
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let portSeq = 18810;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function startApp(env) {
  const stubPort = portSeq++, appPort = portSeq++;
  const media = id => ({ id, title: { romaji: 'Brave Heroes', english: 'Brave Heroes', native: '' },
    coverImage: { extraLarge: '', large: '' }, bannerImage: '',
    description: 'An English story about brave heroes on a long journey across the sea.',
    averageScore: 87, popularity: 10, favourites: 1, episodes: 12, duration: 24,
    season: 'FALL', seasonYear: 2026, format: 'TV', status: 'RELEASING', genres: ['Action'],
    studios: { nodes: [] }, nextAiringEpisode: null, trailer: null });
  const page = n => ({ media: Array.from({ length: n }, (_, i) => media(i + 1)) });
  const stub = http.createServer((req, res) => {
    let body = ''; req.on('data', c => body += c); req.on('end', () => {
      const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      if (req.url.startsWith('/mm')) return send(429, { responseData: { translatedText: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY' }, responseStatus: 429 });
      if (req.url.startsWith('/deepl')) {
        assert.match(req.headers.authorization || '', /^DeepL-Auth-Key /);
        return send(200, { translations: [{ text: 'قصة عربية عن أبطال شجعان في رحلة طويلة عبر البحر.' }] });
      }
      if (req.url.startsWith('/ms')) return send(200, [{ translations: [{ text: 'قصة عربية عن أبطال شجعان في رحلة طويلة عبر البحر.' }] }]);
      if (req.url.startsWith('/lt')) return send(200, { translatedText: 'قصة عربية عن أبطال شجعان في رحلة طويلة عبر البحر.' });
      return send(200, { data: { trending: page(12), latest: page(12), currentSeason: page(18),
        upcoming: page(12), popular: page(12), topRated: page(12), newest: page(12), manga: page(12),
        characters: { characters: [] }, airing: { airingSchedules: [] }, genres: ['Action'] } });
    });
  });
  await new Promise(r => stub.listen(stubPort, r));
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'musashi-anime-chain-'));
  fs.writeFileSync(path.join(dataDir, 'news.json'), '[]');
  const clean = { ...process.env };
  for (const k of Object.keys(clean)) if (/API_KEY|TRANSLATE|LIBRE|DEEPL|MICROSOFT|AZURE|GEMINI|GROQ|OPENAI|OPENROUTER/.test(k)) delete clean[k];
  const app = spawn('node', ['server.js'], { cwd: ROOT, env: { ...clean, NODE_ENV: 'development',
    PORT: String(appPort), ADMIN_TOKEN: 'test-token', DATA_DIR: dataDir,
    ANILIST_API_URL: `http://127.0.0.1:${stubPort}/graphql`, JIKAN_API_URL: 'http://127.0.0.1:9',
    MYMEMORY_API_URL: `http://127.0.0.1:${stubPort}/mm`,
    ...Object.fromEntries(Object.entries(env).map(([k, v]) => [k, v.replaceAll('{stub}', String(stubPort))])) } });
  const base = `http://127.0.0.1:${appPort}`;
  for (let i = 0; i < 40; i++) { try { if ((await fetch(base + '/api/health')).ok) break; } catch {} await sleep(250); }
  return { base, stop: () => { app.kill(); stub.close(); } };
}
async function arabicAppears(base) {
  for (let i = 0; i < 24; i++) {
    const h = await (await fetch(base + '/api/home')).json();
    if (h.trending[0].descriptionAr) return h.trending[0].descriptionAr;
    await sleep(400);
  }
  return null;
}

test('DeepL key delivers Arabic despite MyMemory quota exhaustion', async () => {
  const { base, stop } = await startApp({ DEEPL_API_KEY: 'test:fx', DEEPL_API_URL: 'http://127.0.0.1:{stub}/deepl' });
  try { assert.match(await arabicAppears(base) || '', /قصة عربية/); } finally { stop(); }
});
test('Microsoft Translator key delivers Arabic', async () => {
  const { base, stop } = await startApp({ MICROSOFT_TRANSLATOR_KEY: 'test', MICROSOFT_TRANSLATOR_URL: 'http://127.0.0.1:{stub}/ms' });
  try { assert.match(await arabicAppears(base) || '', /قصة عربية/); } finally { stop(); }
});
test('self-hosted LibreTranslate URL delivers Arabic (unlimited route)', async () => {
  const { base, stop } = await startApp({ LIBRETRANSLATE_URL: 'http://127.0.0.1:{stub}/lt' });
  try { assert.match(await arabicAppears(base) || '', /قصة عربية/); } finally { stop(); }
});
