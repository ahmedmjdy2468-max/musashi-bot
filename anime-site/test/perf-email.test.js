import { test, before, after } from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = 'http://127.0.0.1:18997';
const ADMIN = { 'Content-Type': 'application/json', 'x-admin-token': 'test-token' };
let stub, app, dataDir;
const user = (id, email, createdAt, verifyExp) => ({
  id, name: 'Old Pending', username: '', bio: '', email, salt: 'x', passHash: 'y',
  avatar: '', cover: '', role: 'member', banned: false, sessions: [],
  emailVerified: false, verify: { codeHash: 'z', exp: verifyExp, attempts: 0, sentAt: createdAt },
  privacy: {}, following: [], library: {}, savedNews: {}, createdAt, updatedAt: createdAt
});

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'musashi-anime-perf-'));
  fs.writeFileSync(path.join(dataDir, 'news.json'), '[]');
  const now = Date.now();
  fs.writeFileSync(path.join(dataDir, 'store.json'), JSON.stringify({
    users: [
      user('stale-1', 'stale@example.com', now - 8 * 86400e3, now - 1000),
      user('expired-1', 'expired@example.com', now - 3600e3, now - 1000),
      user('fresh-1', 'fresh@example.com', now - 60e3, now + 600e3)
    ]
  }));
  stub = http.createServer((req, res) => {
    let body = ''; req.on('data', c => body += c); req.on('end', () => {
      const item = { id: 1, title: { romaji: 'Test Anime', english: 'Test Anime', native: 'x' },
        coverImage: { extraLarge: '', large: '', color: '#000' }, bannerImage: '',
        description: 'Story '.repeat(400), averageScore: 87, popularity: 1, favourites: 1,
        trending: 1, episodes: 12, duration: 24, season: 'FALL', seasonYear: 2026,
        format: 'TV', status: 'RELEASING', genres: ['Action'], updatedAt: 1,
        studios: { nodes: [] }, nextAiringEpisode: null, trailer: null };
      const page = { media: [item], pageInfo: { hasNextPage: false } };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: { Page: { ...page, airingSchedules: [] },
        trending: page, latest: page, currentSeason: page, upcoming: page,
        popular: page, topRated: page, newest: page, manga: page,
        characters: { characters: [], pageInfo: {} },
        airing: { airingSchedules: [] }, genres: ['Action'] } }));
    });
  });
  await new Promise(r => stub.listen(18996, r));
  const env = { ...process.env, NODE_ENV: 'development', PORT: '18997',
    ADMIN_TOKEN: 'test-token', DATA_DIR: dataDir, TRANSLATE_FREE_FALLBACK: '0',
    ANILIST_API_URL: 'http://127.0.0.1:18996', KITSU_API_URL: 'http://127.0.0.1:9' };
  for (const k of ['SMTP_HOST','SMTP_USER','SMTP_PASS','GEMINI_API_KEY','GOOGLE_API_KEY']) delete env[k];
  app = spawn('node', ['server.js'], { cwd: ROOT, env });
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(APP + '/api/health'); if (r.ok) break; } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
});
after(() => { app?.kill(); stub?.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

test('catalog JSON is gzipped with short public cache; private stays no-store', async () => {
  const raw = await new Promise((resolve, reject) => {
    http.get(APP + '/api/home', { headers: { 'Accept-Encoding': 'gzip' } }, res => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ res, buf: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
  assert.equal(raw.res.headers['content-encoding'], 'gzip');
  const json = JSON.parse(zlib.gunzipSync(raw.buf).toString());
  assert.ok(json.trending.length >= 1);
  const warming = json.trending.some(i => i.translationStatus === 'pending' || i.translationStatus === 'failed');
  if (warming) assert.equal(raw.res.headers['cache-control'], 'no-store');
  else assert.match(raw.res.headers['cache-control'], /^public, max-age=60/);
  const priv = await fetch(APP + '/api/admin/users', { headers: ADMIN });
  assert.equal(priv.headers.get('cache-control'), 'no-store');
  const js = await new Promise((resolve, reject) => {
    http.get(APP + '/app.js', { headers: { 'Accept-Encoding': 'gzip' } }, res => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ res, buf: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
  assert.equal(js.res.headers['content-encoding'], 'gzip');
  assert.ok(zlib.gunzipSync(js.buf).toString().includes('cleanupPending'));
});

test('stale pending auto-cleaned; expired pending replaced on register', async () => {
  const users = await (await fetch(APP + '/api/admin/users', { headers: ADMIN })).json();
  assert.ok(!users.items.some(u => u.email === 'stale@example.com'), 'stale >7d removed at startup');
  assert.equal(users.items.find(u => u.email === 'fresh@example.com')?.emailVerified, false);
  const reg = await fetch(APP + '/api/auth/register', { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Ahmed New', email: 'expired@example.com',
      password: 'pass1234', confirm: 'pass1234' }) });
  assert.equal(reg.status, 201);
  const j = await reg.json();
  assert.equal(j.needsVerification, true);
  assert.ok(j.devCode, 'fresh code issued in dev');
  const after2 = await (await fetch(APP + '/api/admin/users', { headers: ADMIN })).json();
  assert.equal(after2.items.filter(u => u.email === 'expired@example.com').length, 1);
  const fresh = await fetch(APP + '/api/auth/register', { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Fresh One', email: 'fresh@example.com',
      password: 'pass1234', confirm: 'pass1234' }) });
  assert.equal(fresh.status, 409); // code still valid: not replaced
});

test('admin bulk cleanup endpoint + SMTP health in sources', async () => {
  const r = await fetch(APP + '/api/admin/users/cleanup-pending',
    { method: 'POST', headers: ADMIN, body: '{}' });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).ok, true);
  const src = await (await fetch(APP + '/api/admin/sources', { headers: ADMIN })).json();
  assert.equal(src.mail.configured, false);
  assert.ok('last' in src.mail);
  assert.ok(!JSON.stringify(src.mail).includes('pass'));
});
