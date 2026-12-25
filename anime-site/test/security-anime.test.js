import { test, before, after } from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/* Security regression tests (isolated: stub upstreams + temp data dir only). */
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = 'http://127.0.0.1:18991';
const ADMIN = { 'Content-Type': 'application/json', 'x-admin-token': 'test-token' };
let stub, app, dataDir, cookie = '', bearer = '';
const jikanPaths = [];
let translateCalls = 0;

const media = id => ({
  id, title: { romaji: 'Anime ' + id, english: 'Anime ' + id, native: '' },
  coverImage: { extraLarge: '', large: '', color: '#7c5cff' }, bannerImage: '',
  description: `An English story number ${id} about brave heroes and a long journey.`,
  averageScore: 80, popularity: 10, favourites: 1, episodes: 12, duration: 24,
  season: 'FALL', seasonYear: 2026, format: 'TV', status: 'RELEASING',
  genres: ['Action'], studios: { nodes: [] }, nextAiringEpisode: null, trailer: null
});

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'musashi-anime-sec-'));
  fs.writeFileSync(path.join(dataDir, 'news.json'), '[]');
  stub = http.createServer((req, res) => {
    let body = ''; req.on('data', c => body += c); req.on('end', () => {
      const send = obj => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      if (req.url.startsWith('/translate')) {
        translateCalls++;
        return send({ translated: 'قصة عربية عن أبطال شجعان ورحلة طويلة مليئة بالمغامرات.' });
      }
      if (req.url.startsWith('/jikan/')) {
        jikanPaths.push(req.url);
        if (/^\/jikan\/anime\/\d+\/full$/.test(req.url)) return send({ data: {
          mal_id: 5, title: 'Jikan Anime', title_english: 'Jikan Anime', synopsis: 'قصة عربية جاهزة لا تحتاج ترجمة أبدًا هنا.',
          images: { jpg: { large_image_url: '', image_url: '' } }, episodes: 12, score: 8,
          genres: [], studios: [], relations: [] } });
        if (/^\/jikan\/characters\/\d+\/full$/.test(req.url)) return send({ data: {
          mal_id: 7, name: 'Hero', name_kanji: '', nicknames: [], about: 'وصف عربي جاهز للشخصية دون ترجمة.',
          images: { jpg: { image_url: '' } }, favorites: 3, anime: [], manga: [], voices: [] } });
        return send({ data: [] });
      }
      // AniList stub
      let variables = {};
      try { variables = JSON.parse(body || '{}').variables || {}; } catch {}
      const id = Number(variables.id) || 1;
      return send({ data: { Media: { ...media(id),
        characters: { edges: [] }, staff: { edges: [] },
        relations: { edges: [] }, recommendations: { edges: [] }, externalLinks: [] } } });
    });
  });
  await new Promise(r => stub.listen(18992, r));
  const cleanEnv = { ...process.env };
  for (const k of ['GEMINI_API_KEY','GOOGLE_GENERATIVE_AI_API_KEY','GOOGLE_API_KEY','GROQ_API_KEY',
    'OPENROUTER_API_KEY','OPENAI_API_KEY','AI_API_KEY','AI_KEY','TRANSLATE_API_KEY',
    'TRANSLATE_BASE_URL','ANASTASIA_API_BASE','ANASTASIA_API_KEY']) delete cleanEnv[k];
  app = spawn('node', ['server.js'], { cwd: ROOT, env: { ...cleanEnv,
    NODE_ENV: 'development', PORT: '18991', ADMIN_TOKEN: 'test-token', DATA_DIR: dataDir,
    ANILIST_API_URL: 'http://127.0.0.1:18992/graphql',
    JIKAN_API_URL: 'http://127.0.0.1:18992/jikan',
    TRANSLATE_API_URL: 'http://127.0.0.1:18992/translate',
    TRANSLATE_FREE_FALLBACK: '0', TRANSLATE_MAX_PER_HOUR: '6' } });
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(APP + '/api/health'); if (r.ok) break; } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  const reg = await fetch(APP + '/api/auth/register', { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'أمني', email: 'sec@example.com', password: 'pass1234', confirm: 'pass1234' }) });
  assert.equal(reg.status, 201);
  const regJ = await reg.json();
  assert.equal(regJ.needsVerification, true); assert.ok(!regJ.sessionToken);
  const ver = await fetch(APP + '/api/auth/verify', { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'sec@example.com', code: regJ.devCode }) });
  assert.equal(ver.status, 200);
  cookie = (ver.headers.get('set-cookie') || '').split(';')[0];
  bearer = (await ver.json()).sessionToken;
  assert.ok(cookie.includes('man_session=') && bearer);
});
after(() => { app?.kill(); stub?.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

const sync = headers => fetch(APP + '/api/me/sync', { method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify({ library: {}, savedNews: {} }) });

test('CSRF: cookie mutations need same Origin/Referer; Bearer and admin exempt', async () => {
  assert.equal((await sync({ Cookie: cookie, Origin: 'https://evil.example' })).status, 403);
  assert.equal((await sync({ Cookie: cookie, Referer: 'https://evil.example/page' })).status, 403);
  assert.equal((await sync({ Cookie: cookie, 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.equal((await sync({ Cookie: cookie, Origin: APP })).status, 200);
  assert.equal((await sync({ Cookie: cookie, Referer: APP + '/anime/' })).status, 200);
  // proxied public host is honoured via x-forwarded-host
  assert.equal((await sync({ Cookie: cookie, Origin: 'https://musashi.example',
    'x-forwarded-host': 'musashi.example', 'x-forwarded-proto': 'https' })).status, 200);
  assert.equal((await sync({ Authorization: 'Bearer ' + bearer, Origin: 'https://evil.example' })).status, 200);
  const adminDel = await fetch(APP + '/api/admin/comments/nope',
    { method: 'DELETE', headers: { ...ADMIN, Origin: 'https://evil.example' } });
  assert.equal(adminDel.status, 200); // custom admin header: not a CSRF vector
  // guest mutations with a foreign Origin are refused too
  const guest = await fetch(APP + '/api/comments', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: JSON.stringify({ targetType: 'anime', targetId: 'al-1', name: 'x', text: 'y' }) });
  assert.equal(guest.status, 403);
});

test('progress/stats: logical caps, completed=total, invented ids dropped', async () => {
  const r = await fetch(APP + '/api/me/sync', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ mode: 'replace', savedNews: {}, library: {
      'al-1': { status: 'watching', title: 'A', progress: 99999, episodes: 12, duration: 99999 },
      'al-2': { status: 'completed', title: 'B', progress: 3, episodes: 24, duration: 24 },
      'evil-1': { status: 'watching', title: 'Fake', progress: 10000, episodes: 10000 },
      '__proto__': { status: 'watching', title: 'pollution', progress: 1 }
    } }) });
  assert.equal(r.status, 200);
  const lib = (await r.json()).user.library;
  assert.equal(lib['al-1'].progress, 12);      // never above declared total
  assert.equal(lib['al-1'].duration, 600);     // minutes-per-episode cap
  assert.equal(lib['al-2'].progress, 24);      // completed means the whole total
  assert.ok(!('evil-1' in lib) && !({}).pollution);
  const prof = await fetch(APP + '/api/me/profile', { method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ username: 'sec_user' }) });
  assert.equal(prof.status, 200);
  const pub = await (await fetch(APP + '/api/users/sec_user')).json();
  assert.equal(pub.stats.episodesWatched, 36); // 12 + 24, sanitized server-side
});

test('views/visits: repeat viewer is not counted again', async () => {
  const created = await fetch(APP + '/api/news', { method: 'POST', headers: ADMIN,
    body: JSON.stringify({ title: 'خبر أمني', body: 'نص', category: 'general' }) });
  assert.equal(created.status, 201);
  const id = (await created.json()).item.id;
  const ua = { 'User-Agent': 'viewer-one/1.0' };
  assert.equal((await (await fetch(APP + '/api/news/' + id, { headers: ua })).json()).item.views, 1);
  assert.equal((await (await fetch(APP + '/api/news/' + id, { headers: ua })).json()).item.views, 1);
  assert.equal((await (await fetch(APP + '/api/news/' + id,
    { headers: { 'User-Agent': 'viewer-two/1.0' } })).json()).item.views, 2);
  assert.equal((await (await fetch(APP + '/api/news/' + id, { headers: ADMIN })).json()).item.views, 2);
  const track = p => fetch(APP + '/api/track', { method: 'POST',
    headers: { 'Content-Type': 'application/json', ...ua }, body: JSON.stringify({ path: p }) })
    .then(r => r.json());
  const t1 = await track('/sec-home');
  const t2 = await track('/sec-home');
  assert.equal(t2.visits, t1.visits);
  const t3 = await track('/sec-other');
  assert.equal(t3.visits, t1.visits + 1);
});

test('translation: members only, cached, hourly quota budget, rate limit', async () => {
  const guest = await fetch(APP + '/api/anime/al-1/translate', { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(guest.status, 401);
  assert.equal(translateCalls, 0); // guest spent no quota
  const mine = () => fetch(APP + '/api/anime/al-1/translate', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: '{}' });
  const first = await mine();
  assert.equal(first.status, 200);
  const firstItem = (await first.json()).item;
  assert.ok(firstItem.descriptionAr);
  assert.ok(!firstItem.titleAr, 'anime titles are never machine-translated');
  assert.equal(translateCalls, 1); // synopsis only, titles stay original
  assert.equal((await mine()).status, 200);
  assert.equal(translateCalls, 1); // served from the persistent cache
  // Guest detail reads auto-translate in the background (pending first,
  // then warmed), bounded by the same hourly budget (6): five more
  // synopses spend it, the next detail stays pending with no new call.
  const warmedDetail = async id => {
    let item;
    for (let i = 0; i < 40; i++) {
      item = (await (await fetch(APP + '/api/anime/' + id)).json()).item;
      if (item.descriptionAr) break;
      await new Promise(r => setTimeout(r, 300));
    }
    return item;
  };
  for (const id of ['al-2', 'al-3', 'al-4', 'al-5', 'al-6'])
    assert.ok((await warmedDetail(id)).descriptionAr, id + ' warmed');
  assert.equal(translateCalls, 6);
  const over = await (await fetch(APP + '/api/anime/al-7')).json();
  assert.equal(over.item.descriptionAr, null); // budget exhausted: pending
  await new Promise(r => setTimeout(r, 2500)); // past the warm-queue delay
  const over2 = await (await fetch(APP + '/api/anime/al-7')).json();
  assert.equal(over2.item.descriptionAr, null);
  assert.equal(translateCalls, 6); // still no provider call past the budget
  // per-account rate limit on the forced endpoint (10/min)
  let limited = false;
  for (let i = 0; i < 12; i++) if ((await mine()).status === 429) { limited = true; break; }
  assert.ok(limited);
});

test('image uploads: magic bytes must match the declared type', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
  const htmlAsPng = 'data:image/png;base64,' + Buffer.from('<html><script>alert(1)</script></html>').toString('base64');
  const jpegBytes = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);
  const jpegAsPng = 'data:image/png;base64,' + jpegBytes.toString('base64');
  const avatar = dataUrl => fetch(APP + '/api/me/avatar', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ dataUrl }) });
  assert.equal((await avatar(htmlAsPng)).status, 400);
  assert.equal((await avatar(jpegAsPng)).status, 400); // real image, wrong declared type
  const ok = await avatar(png);
  assert.equal(ok.status, 200);
  assert.ok((await ok.json()).user.avatar.startsWith('/media/'));
  const gif = 'data:image/gif;base64,' + Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(32)]).toString('base64');
  const svgAsGif = 'data:image/gif;base64,' + Buffer.from('<svg onload=alert(1)></svg>padding').toString('base64');
  const upload = dataUrl => fetch(APP + '/api/admin/media/upload', { method: 'POST',
    headers: ADMIN, body: JSON.stringify({ dataUrl, name: 'x' }) });
  assert.equal((await upload(svgAsGif)).status, 400);
  assert.equal((await upload(gif)).status, 201);
});

test('upstream ids: traversal rejected before any upstream call, valid ids work', async () => {
  for (const p of ['/api/anime/jk-..%2F..%2Ftop%2Fanime', '/api/anime/jk-..%2Fcharacters',
                   '/api/anime/al-1%2F..%2F..', '/api/anime/jk-0', '/api/anime/xyz-1',
                   '/api/character/jk-char-..%2F..%2Ftop', '/api/character/char-abc']) {
    assert.equal((await fetch(APP + p)).status, 404, p);
  }
  assert.deepEqual(jikanPaths, []); // nothing reached the upstream
  const det = await fetch(APP + '/api/anime/jk-5');
  assert.equal(det.status, 200);
  assert.equal((await det.json()).item.id, 'jk-5');
  assert.ok(jikanPaths.includes('/jikan/anime/5/full'));
  const chr = await fetch(APP + '/api/character/jk-char-7');
  assert.equal(chr.status, 200);
  assert.equal((await chr.json()).item.id, 'jk-char-7');
});

test('CSP without inline script; session token never persisted in localStorage', async () => {
  const r = await fetch(APP + '/');
  const csp = r.headers.get('content-security-policy') || '';
  assert.ok(csp.includes("script-src 'self';"), csp);
  assert.ok(!/script-src[^;]*unsafe-inline/.test(csp), csp);
  assert.ok(csp.includes("style-src-elem 'self'"), csp);
  const js = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  assert.ok(!js.includes("store.set('session'") && !js.includes("store.get('session'"));
  assert.ok(js.includes('memorySessionToken'));
  assert.ok(!js.includes('onclick="') && !js.includes('onerror="'));
  const offline = fs.readFileSync(path.join(ROOT, 'public', 'offline.html'), 'utf8');
  assert.ok(!offline.includes('<style') && !offline.includes('onclick=') && !/<script>/.test(offline));
});
