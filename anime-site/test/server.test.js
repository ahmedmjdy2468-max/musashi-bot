import { test, before, after } from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const media = (id, title) => ({
  id, title: { romaji: title, english: title, native: 'テスト' },
  coverImage: { extraLarge: 'https://example.com/c.jpg', large: 'https://example.com/c.jpg', color: '#8b5cff' },
  bannerImage: 'https://example.com/b.jpg', description: 'Story <br>text', averageScore: 87,
  popularity: 1000, favourites: 321, trending: 5, episodes: 12, duration: 24, season: 'FALL', seasonYear: 2026,
  format: 'TV', status: 'RELEASING', genres: ['Action'], updatedAt: 1766000000,
  siteUrl: 'https://anilist.co/anime/' + id, studios: { nodes: [{ name: 'Studio Test' }] },
  nextAiringEpisode: { episode: 7, airingAt: Math.floor(Date.now() / 1000) + 86400 },
  trailer: { id: 'abc123', site: 'youtube', thumbnail: '' }
});
const page = items => ({ media: items, results: items, characters: items, pageInfo: { hasNextPage: false, currentPage: 1 } });
let stub, app, dataDir;
const APP = 'http://127.0.0.1:18999';
const ADMIN = { 'Content-Type': 'application/json', 'x-admin-token': 'test-token' };
const post = (p, body, headers = { 'Content-Type': 'application/json' }) =>
  fetch(APP + p, { method: 'POST', headers, body: JSON.stringify(body) });

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'musashi-anime-test-'));
  fs.writeFileSync(path.join(dataDir, 'news.json'), '[]');
  stub = http.createServer((req, res) => {
    let body = ''; req.on('data', c => body += c); req.on('end', () => {
      const { query } = JSON.parse(body || '{}');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (query.includes('Character(id')) {
        res.end(JSON.stringify({ data: { Character: { id: 11, name: { full: 'Hero', native: '主人公', alternative: ['The Brave'] },
          image: { large: 'https://example.com/h.jpg' }, favourites: 99, description: 'A brave hero.',
          media: { edges: [{ characterRole: 'MAIN', voiceActorRoles: [{ voiceActor: { name: { full: 'VA One' }, image: { large: '' } } }],
            node: { id: 1, title: { romaji: 'Test Anime', english: 'Test Anime' },
            coverImage: { large: 'https://example.com/c.jpg' }, format: 'TV', status: 'RELEASING', averageScore: 87, season: 'FALL', seasonYear: 2026 } }] } } } }));
      } else if ((query.includes('characters(sort:FAVOURITES_DESC)') && !query.includes('trending:')) || (query.includes('characters(search') && !query.includes('studios(search') && !query.includes('trending:'))) {
        res.end(JSON.stringify({ data: { Page: { characters: [
          { id: 11, name: { full: 'Hero', native: '主人公' }, image: { large: 'https://example.com/h.jpg' }, favourites: 99 },
          { id: 12, name: { full: 'Rival', native: 'ライバル' }, image: { large: '' }, favourites: 50 }] } } }));
      } else if (query.includes('Media(id')) {
        res.end(JSON.stringify({ data: { Media: { ...media(1, 'Test Anime'),
          characters: { edges: [{ role: 'MAIN', node: { id: 11, name: { full: 'Hero', native: '主人公' }, image: { large: '' }, favourites: 99, description: 'A brave hero who never gives up.' }, voiceActors: [{ name: { full: 'VA One' }, image: { large: '' } }] }] },
          staff: { edges: [{ role: 'Director', node: { name: { full: 'Dir One' }, image: { large: '' } } }, { role: 'Director', node: { name: { full: 'Dir One' }, image: { large: '' } } }] },
          relations: { edges: [{ relationType: 'SEQUEL', node: { id: 2, title: { romaji: 'Test 2' }, coverImage: { large: '' }, format: 'TV', status: 'NOT_YET_RELEASED' } }] },
          recommendations: { edges: [{ node: { mediaRecommendation: { id: 3, title: { romaji: 'Rec Anime' }, coverImage: { large: '' }, averageScore: 90, format: 'TV', status: 'FINISHED' } } }] },
          externalLinks: [] } } }));
      } else if (query.includes('studios(search')) { // /api/search/all
        res.end(JSON.stringify({ data: {
          anime: { results: [{ id: 1, title: { romaji: 'Test Anime', english: 'Test Anime' }, coverImage: { large: 'https://example.com/c.jpg' }, format: 'TV', seasonYear: 2026, status: 'RELEASING' }] },
          manga: { results: [{ id: 5, title: { romaji: 'Test Manga', english: 'Test Manga' }, coverImage: { large: '' }, format: 'MANGA', status: 'RELEASING' }] },
          characters: { results: [{ id: 11, name: { full: 'Hero', native: '主人公' }, image: { large: '' }, favourites: 99 }] },
          studios: { results: [{ id: 7, name: 'Studio Test', favourites: 42 }] }
        } }));
      } else { // home + generic Page queries: superset payload
        const items = [media(1, 'Test Anime'), media(2, 'Second Anime')];
        const chars = [{ id: 11, name: { full: 'Hero', native: '主人公' }, image: { large: 'https://example.com/h.jpg' }, favourites: 99 }];
        res.end(JSON.stringify({ data: {
          Page: { ...page(items), airingSchedules: [{ episode: 7, airingAt: Math.floor(Date.now() / 1000) + 3600, media: media(1, 'Test Anime') }] },
          trending: page(items), latest: page(items), currentSeason: page(items), upcoming: page(items),
          popular: page(items), topRated: page(items), newest: page(items), manga: page(items),
          characters: page(chars),
          airing: { airingSchedules: [{ episode: 7, airingAt: Math.floor(Date.now() / 1000) + 3600, media: media(1, 'Test Anime') }] },
          genres: ['Action', 'Comedy', 'Drama']
        } }));
      }
    });
  });
  await new Promise(r => stub.listen(18998, r));
  const cleanEnv = { ...process.env };
  for (const k of ['GEMINI_API_KEY','GOOGLE_GENERATIVE_AI_API_KEY','GOOGLE_API_KEY','GROQ_API_KEY','OPENROUTER_API_KEY','OPENAI_API_KEY','AI_API_KEY','AI_KEY','TRANSLATE_API_KEY','TRANSLATE_API_URL','TRANSLATE_BASE_URL','ANASTASIA_API_BASE','ANASTASIA_API_KEY']) delete cleanEnv[k];
  app = spawn('node', ['server.js'], { cwd: ROOT, env: { ...cleanEnv, NODE_ENV: 'development', PORT: '18999', ADMIN_TOKEN: 'test-token', DATA_DIR: dataDir, TRANSLATE_FREE_FALLBACK: '0', ANILIST_API_URL: 'http://127.0.0.1:18998', KITSU_API_URL: 'http://127.0.0.1:9' } });
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(APP + '/api/health'); if (r.ok) break; } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
});
after(() => { app?.kill(); stub?.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

test('health + anastasia adapter disabled by default', async () => {
  const j = await (await fetch(APP + '/api/health')).json();
  assert.equal(j.ok, true); assert.equal(j.anastasiaAdapter, undefined);
  const a = await (await fetch(APP + '/api/anastasia/news')).json();
  assert.equal(a.enabled, false);
});

test('home expanded sections + legacy aliases', async () => {
  const home = await (await fetch(APP + '/api/home')).json();
  assert.equal(home.provider, undefined);
  assert.equal(home.trending[0].source, 'catalog');
  // Legacy duplicate aliases (season/updated) were slimmed out of the
  // payload; the frontend normHome reads currentSeason/updates directly.
  for (const k of ['featured', 'trending', 'latest', 'currentSeason', 'upcoming', 'popular', 'topRated', 'newest', 'manga', 'characters', 'genres', 'updates', 'seasonMeta']) {
    assert.ok(k in home, 'missing ' + k);
  }
  assert.equal(home.trending[0].id, 'al-1');
  assert.equal(home.trending[0].score, 87);
  assert.equal(home.trending[0].favourites, 321);
  assert.equal(home.characters[0].name, 'Hero');
  assert.ok(home.genres.includes('Action'));
  assert.equal(home.updates[0].source, 'airing');
  assert.equal(home.updates[0].episode, 7);
  assert.equal(home.featured[0].pinned, false); // no pins yet -> trending fallback
});

test('search/top/season/schedule/details normalized from AniList', async () => {
  const search = await (await fetch(APP + '/api/search?q=test&genre=Action')).json();
  assert.equal(search.items.length, 2);
  const top = await (await fetch(APP + '/api/top')).json();
  assert.ok(top.items.length >= 1);
  const season = await (await fetch(APP + '/api/season?which=upcoming')).json();
  assert.ok(season.items.length >= 1);
  const sched = await (await fetch(APP + '/api/schedule')).json();
  assert.equal(sched.items[0].nextAiring.episode, 7);
  assert.equal(sched.items[0].episode, 7);
  assert.ok(sched.items[0].time.includes('T'));
  assert.equal(sched.items[0].status, 'RELEASING');
  const det = await (await fetch(APP + '/api/anime/al-1')).json();
  assert.equal(det.item.titles.romaji, 'Test Anime');
  assert.equal(det.item.favourites, 321);
  assert.equal(det.item.characters[0].voice.name, 'VA One');
  assert.equal(det.item.staff[0].name, 'Dir One');
  assert.equal(det.item.relations[0].id, 'al-2');
  assert.equal(det.item.recommendations[0].id, 'al-3');
  assert.equal(det.item.trailer.id, 'abc123');
  assert.ok(Array.isArray(det.item.relatedNews));
  assert.ok(!det.item.description.includes('<'));
});

let newsId, articleId;
test('news/articles CRUD, filters, views, related', async () => {
  const bad = await post('/api/news', { title: 'x', body: 'y' });
  assert.equal(bad.status, 403); // publishing is editors/admin only (v2.5.0)
  assert.equal((await bad.json()).error, 'publish_forbidden');
  const ok = await post('/api/news', {
    title: 'خبر اختبار عاجل', summary: 'ملخص', body: 'نص الخبر', category: 'breaking',
    type: 'news', author: 'موساشي', tags: ['Test Anime'], animeId: 'al-1', breaking: true, featured: true
  }, ADMIN);
  assert.equal(ok.status, 201);
  const { item } = await ok.json(); newsId = item.id;
  assert.equal(item.category, 'breaking'); assert.equal(item.views, 0);

  const art = await post('/api/news', { title: 'تحليل الحلقة', body: 'تحليل', category: 'analysis', type: 'article', tags: ['Test Anime'] }, ADMIN);
  assert.equal(art.status, 201);
  articleId = (await art.json()).item.id;

  const byCat = await (await fetch(APP + '/api/news?category=breaking')).json();
  assert.ok(byCat.items.some(n => n.id === newsId));
  const byType = await (await fetch(APP + '/api/news?type=article')).json();
  assert.ok(byType.items.every(n => n.type === 'article'));
  assert.ok(byType.items.some(n => n.id === articleId));
  const byBreaking = await (await fetch(APP + '/api/news?breaking=1')).json();
  assert.ok(byBreaking.items.every(n => n.breaking));
  const byQ = await (await fetch(APP + '/api/news?q=' + encodeURIComponent('تحليل'))).json();
  assert.ok(byQ.items.some(n => n.id === articleId));

  const one = await (await fetch(APP + '/api/news/' + newsId)).json();
  assert.equal(one.item.views, 1);
  assert.ok(one.related.some(n => n.id === articleId)); // shared tag
  const two = await (await fetch(APP + '/api/news/' + newsId)).json();
  assert.equal(two.item.views, 1); // same viewer within the window: no repeat count
  const otherViewer = await (await fetch(APP + '/api/news/' + newsId,
    { headers: { 'User-Agent': 'another-viewer/1.0' } })).json();
  assert.equal(otherViewer.item.views, 2); // a different viewer really increments + persists
  assert.equal((await fetch(APP + '/api/news/nope')).status, 404);

  const put = await fetch(APP + '/api/news/' + newsId, { method: 'PUT', headers: ADMIN, body: JSON.stringify({ title: 'عنوان محدّث' }) });
  assert.equal(put.status, 200);
  assert.equal((await put.json()).item.title, 'عنوان محدّث');

  // relatedNews on anime details picks up animeId link
  const det = await (await fetch(APP + '/api/anime/al-1')).json();
  assert.ok(det.item.relatedNews.some(n => n.id === newsId));
});

test('global search unifies anime/manga/characters/studios + local', async () => {
  const j = await (await fetch(APP + '/api/search/all?q=Test')).json();
  assert.equal(j.anime[0].type, 'anime'); assert.equal(j.anime[0].id, 'al-1');
  assert.equal(j.manga[0].type, 'manga');
  assert.equal(j.characters[0].type, 'character'); assert.equal(j.characters[0].title, 'Hero');
  assert.equal(j.studios[0].type, 'studio'); assert.equal(j.studios[0].title, 'Studio Test');
  assert.match(j.anime[0].subtitle, /مسلسل تلفزيوني/);
  assert.match(j.anime[0].subtitle, /يُعرض الآن/);
  assert.doesNotMatch(j.anime[0].subtitle, /TV|RELEASING|FINISHED/);
  assert.match(j.manga[0].subtitle, /مانغا/);
  assert.match(j.studios[0].subtitle, /معجب/);
  for (const r of j.results) for (const k of ['type', 'id', 'title', 'image', 'subtitle']) assert.ok(k in r);
  const local = await (await fetch(APP + '/api/search/all?q=' + encodeURIComponent('تحليل'))).json();
  assert.ok(local.articles.some(a => a.id === articleId && a.type === 'article'));
  assert.equal((await fetch(APP + '/api/search/all')).status, 400);
});

test('comments post/list + admin moderation', async () => {
  const c = await post('/api/comments', { targetType: 'news', targetId: newsId, name: 'أحمد', text: 'تعليق جميل' });
  assert.equal(c.status, 201);
  const { item } = await c.json();
  const list = await (await fetch(APP + `/api/comments?targetType=news&targetId=${newsId}`)).json();
  assert.ok(list.items.some(x => x.id === item.id));
  assert.equal((await post('/api/comments', { targetType: 'news', targetId: newsId, name: '', text: '' })).status, 400);
  assert.equal((await fetch(APP + '/api/admin/comments')).status, 401);
  const all = await (await fetch(APP + '/api/admin/comments', { headers: ADMIN })).json();
  assert.ok(all.items.some(x => x.id === item.id));
  const del = await fetch(APP + '/api/admin/comments/' + item.id, { method: 'DELETE', headers: ADMIN });
  assert.equal(del.status, 200);
  const list2 = await (await fetch(APP + `/api/comments?targetType=news&targetId=${newsId}`)).json();
  assert.ok(!list2.items.some(x => x.id === item.id));
});

test('track + overview reflect real store data', async () => {
  const t1 = await (await post('/api/track', { path: '/' })).json();
  const t2 = await (await post('/api/track', { path: '/news' })).json();
  assert.equal(t2.visits, t1.visits + 1);
  const ov = await (await fetch(APP + '/api/admin/overview', { headers: ADMIN })).json();
  assert.ok(ov.visits >= 2);
  assert.equal(ov.news.count, 2);
  assert.ok(ov.news.totalViews >= 2);
  assert.equal((await fetch(APP + '/api/admin/overview')).status, 401);
});

let cookie = '';
const authPost = (p, body, ck = cookie) => fetch(APP + p, { method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(ck ? { Cookie: ck } : {}) }, body: JSON.stringify(body) });
const grabCookie = r => (r.headers.get('set-cookie') || '').split(';')[0];

test('accounts: register, duplicate, weak, login wrong/right, session, merge lists', async () => {
  assert.equal((await authPost('/api/auth/register', { name: 'أحمد', email: 'bad', password: 'pass1234' }, '')).status, 400);
  assert.equal((await authPost('/api/auth/register', { name: 'أحمد', email: 'a@b.com', password: 'short' }, '')).status, 400);
  const reg = await authPost('/api/auth/register', { name: 'أحمد', email: 'Ahmed@Example.com', password: 'pass1234', confirm: 'pass1234',
    library: { 'al-1': { status: 'watching', fav: true, rating: 5, title: 'Test Anime' } },
    savedNews: { n1: { title: 'خبر', savedAt: 1 } } }, '');
  assert.equal(reg.status, 201);
  const regJ = await reg.json();
  assert.equal(regJ.needsVerification, true); assert.ok(!regJ.sessionToken);
  assert.ok(!(reg.headers.get('set-cookie') || '').includes('man_session='));
  // unverified cannot log in yet
  const early = await authPost('/api/auth/login', { email: 'ahmed@example.com', password: 'pass1234' }, '');
  assert.equal(early.status, 403); assert.equal((await early.json()).error, 'email_unverified');
  const ver = await authPost('/api/auth/verify', { email: 'ahmed@example.com', code: regJ.devCode }, '');
  assert.equal(ver.status, 200);
  cookie = grabCookie(ver); assert.ok(cookie.startsWith('man_session='));
  const { user } = await ver.json();
  assert.equal(user.email, 'ahmed@example.com');
  assert.equal(user.library['al-1'].fav, true);
  assert.ok(!('passHash' in user) && !('salt' in user) && !('sessions' in user));
  assert.equal((await authPost('/api/auth/register', { name: 'xx', email: 'ahmed@example.com', password: 'pass1234' }, '')).status, 409);
  assert.equal((await authPost('/api/auth/login', { email: 'ahmed@example.com', password: 'wrong123' }, '')).status, 401);
  const login = await authPost('/api/auth/login', { email: 'ahmed@example.com', password: 'pass1234',
    library: { 'al-2': { status: 'planned', title: 'Second' } } }, '');
  assert.equal(login.status, 200);
  cookie = grabCookie(login);
  const lu = (await login.json()).user;
  assert.ok(lu.library['al-1'] && lu.library['al-2']); // local merged, nothing lost
  const me = await (await fetch(APP + '/api/auth/me', { headers: { Cookie: cookie } })).json();
  assert.equal(me.user.name, 'أحمد');
  assert.equal((await fetch(APP + '/api/auth/me')).status, 401);
  // sync replace (status/rating/fav/save)
  const sync = await authPost('/api/me/sync', { mode: 'replace',
    library: { 'al-1': { status: 'completed', fav: true, rating: 4, title: 'Test Anime' } }, savedNews: {} });
  assert.equal((await sync.json()).user.library['al-1'].status, 'completed');
});

test('profile edit, username unique, avatar upload/delete, password, comment identity', async () => {
  const put = await fetch(APP + '/api/me/profile', { method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ name: 'أحمد موساشي', username: 'ahmed_m', bio: 'محب أنمي', email: 'ahmed@example.com' }) });
  assert.equal(put.status, 200);
  assert.equal((await put.json()).user.username, 'ahmed_m');
  const png = 'data:image/png;base64,' + Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]).toString('base64');
  const av = await authPost('/api/me/avatar', { dataUrl: png });
  assert.equal(av.status, 200);
  const avUser = (await av.json()).user;
  assert.ok(avUser.avatar.startsWith('/media/avatar-'));
  assert.equal((await fetch(APP + avUser.avatar)).status, 200);
  const c = await authPost('/api/comments', { targetType: 'anime', targetId: 'al-9', name: 'مزيف', text: 'تعليقي' });
  const item = (await c.json()).item;
  assert.equal(item.name, 'أحمد موساشي'); assert.equal(item.avatar, avUser.avatar);
  const mine = await (await fetch(APP + '/api/me/comments', { headers: { Cookie: cookie } })).json();
  assert.ok(mine.items.some(x => x.id === item.id));
  const delAv = await fetch(APP + '/api/me/avatar', { method: 'DELETE', headers: { Cookie: cookie } });
  assert.equal((await delAv.json()).user.avatar, '');
  // email change requires current password
  const badEmail = await fetch(APP + '/api/me/profile', { method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ name: 'أحمد موساشي', email: 'new@example.com', currentPassword: 'nope1234' }) });
  assert.equal(badEmail.status, 401);
});

test('forgot/reset with dev code, admin users search/ban, logout, delete account', async () => {
  const forgot = await authPost('/api/auth/forgot', { email: 'ahmed@example.com' }, '');
  const fj = await forgot.json();
  assert.ok(fj.devCode && fj.devCode.length === 6);
  assert.equal((await authPost('/api/auth/reset', { email: 'ahmed@example.com', code: '000000', password: 'newpass123' }, '')).status, 400);
  const reset = await authPost('/api/auth/reset', { email: 'ahmed@example.com', code: fj.devCode, password: 'newpass123' }, '');
  assert.equal(reset.status, 200);
  cookie = grabCookie(reset);
  const users = await (await fetch(APP + '/api/admin/users?q=ahmed', { headers: ADMIN })).json();
  assert.equal(users.items.length, 1);
  assert.ok(!('passHash' in users.items[0]));
  const uid = users.items[0].id;
  const ban = await fetch(APP + '/api/admin/users/' + uid, { method: 'PUT', headers: ADMIN, body: JSON.stringify({ banned: true, role: 'editor' }) });
  assert.equal((await ban.json()).item.banned, true);
  assert.equal((await fetch(APP + '/api/auth/me', { headers: { Cookie: cookie } })).status, 401); // sessions killed
  await fetch(APP + '/api/admin/users/' + uid, { method: 'PUT', headers: ADMIN, body: JSON.stringify({ banned: false }) });
  const login = await authPost('/api/auth/login', { email: 'ahmed@example.com', password: 'newpass123' }, '');
  assert.equal(login.status, 200); cookie = grabCookie(login);
  const out = await authPost('/api/auth/logout', {});
  assert.equal(out.status, 200);
  assert.equal((await fetch(APP + '/api/auth/me', { headers: { Cookie: cookie } })).status, 401);
  const login2 = await authPost('/api/auth/login', { email: 'ahmed@example.com', password: 'newpass123' }, '');
  cookie = grabCookie(login2);
  assert.equal((await fetch(APP + '/api/me', { method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ password: 'wrong123' }) })).status, 401);
  const del = await fetch(APP + '/api/me', { method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ password: 'newpass123' }) });
  assert.equal(del.status, 200);
  assert.equal((await authPost('/api/auth/login', { email: 'ahmed@example.com', password: 'newpass123' }, '')).status, 401);
});

test('admin collections CRUD + site-config + featured pin + manual episode in schedule', async () => {
  const ad = await post('/api/admin/ads', { title: 'بنر', image: 'https://example.com/ad.jpg', link: 'https://example.com', active: true }, ADMIN);
  assert.equal(ad.status, 201);
  const ann = await post('/api/admin/announcements', { text: 'شريط عاجل', active: true }, ADMIN);
  assert.equal(ann.status, 201);
  const feat = await post('/api/admin/featured', { animeId: 'al-1', title: 'Test Anime', cover: 'https://example.com/c.jpg' }, ADMIN);
  assert.equal(feat.status, 201);
  const cat = await post('/api/admin/categories', { name: 'أخبار الألعاب', slug: 'games' }, ADMIN);
  assert.equal(cat.status, 201);
  const airingAt = new Date(Date.now() + 2 * 3600e3).toISOString();
  const ep = await post('/api/admin/manualEpisodes', { title: 'حلقة يدوية', episode: 3, airingAt }, ADMIN);
  assert.equal(ep.status, 201);
  assert.equal((await post('/api/admin/ads', {}, ADMIN)).status, 400); // required fields
  assert.equal((await post('/api/admin/ads', { title: 'x' })).status, 401);

  const cfg = await (await fetch(APP + '/api/site-config')).json();
  assert.equal(cfg.ads.length, 1);
  assert.equal(cfg.announcements[0].text, 'شريط عاجل');
  assert.ok(cfg.categories.some(c => c.slug === 'breaking' && c.builtin));
  assert.ok(cfg.categories.some(c => c.slug === 'games' && !c.builtin));
  assert.equal(cfg.manualEpisodes.length, 1);

  const home = await (await fetch(APP + '/api/home')).json();
  assert.equal(home.featured[0].pinned, true);
  assert.equal(home.featured[0].animeId, 'al-1');

  const sched = await (await fetch(APP + '/api/schedule')).json();
  const manual = sched.items.find(i => i.source === 'manual');
  assert.ok(manual); assert.equal(manual.episode, 3); assert.equal(manual.status, 'SCHEDULED');

  // PUT + DELETE on a collection
  const adId = (await ad.clone().json()).item.id;
  const put = await fetch(APP + '/api/admin/ads/' + adId, { method: 'PUT', headers: ADMIN, body: JSON.stringify({ active: false }) });
  assert.equal((await put.json()).item.active, false);
  const cfg2 = await (await fetch(APP + '/api/site-config')).json();
  assert.equal(cfg2.ads.length, 0); // inactive hidden publicly
  const del = await fetch(APP + '/api/admin/ads/' + adId, { method: 'DELETE', headers: ADMIN });
  assert.equal(del.status, 200);
  const ads = await (await fetch(APP + '/api/admin/ads', { headers: ADMIN })).json();
  assert.equal(ads.items.length, 0);

  // custom category usable for news
  const n = await post('/api/news', { title: 'خبر ألعاب', body: 'نص', category: 'games' }, ADMIN);
  assert.equal((await n.json()).item.category, 'games');
});

test('media upload serves file, rejects non-images and traversal', async () => {
  const png = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');
  const up = await post('/api/admin/media/upload', { name: 'pic.png', dataUrl: png }, ADMIN);
  assert.equal(up.status, 201);
  const { item } = await up.json();
  assert.ok(item.url.startsWith('/media/') && item.url.endsWith('.png'));
  const file = await fetch(APP + item.url);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-type'), 'image/png');
  const bad = await post('/api/admin/media/upload', { name: 'x.txt', dataUrl: 'data:text/plain;base64,aGk=' }, ADMIN);
  assert.equal(bad.status, 400);
  assert.equal((await post('/api/admin/media/upload', { name: 'p', dataUrl: png })).status, 401);
  const trav = await fetch(APP + '/media/..%2fstore.json');
  assert.ok([400, 404].includes(trav.status));
  const mediaList = await (await fetch(APP + '/api/admin/media', { headers: ADMIN })).json();
  assert.ok(mediaList.items.some(m => m.id === item.id));
});

test('news delete + static site + SPA fallback', async () => {
  const del = await fetch(APP + '/api/news/' + articleId, { method: 'DELETE', headers: ADMIN });
  assert.equal(del.status, 200);
  const list = await (await fetch(APP + '/api/news')).json();
  assert.ok(!list.items.some(n => n.id === articleId));
  const homeRes = await fetch(APP + '/');
  assert.equal(homeRes.status, 200);
  assert.ok((await homeRes.text()).toLowerCase().includes('<html'));
  const js = await fetch(APP + '/app.js'); assert.equal(js.status, 200);
  const spa = await (await fetch(APP + '/some/route')).text();
  assert.ok(spa.toLowerCase().includes('<html'));
});

test('comment rate limit kicks in', async () => {
  let limited = false;
  for (let i = 0; i < 8; i++) {
    const r = await post('/api/comments', { targetType: 'anime', targetId: 'al-1', name: 'سبام', text: 'x' + i });
    if (r.status === 429) { limited = true; break; }
  }
  assert.ok(limited);
});

/* ---------------- v2.2.0 features ---------------- */
let cookieA = '', cookieB = '', userAId = '', userBId = '';
const asUser = ck => ({ 'Content-Type': 'application/json', Cookie: ck });
const getJson = async (p, headers) => (await fetch(APP + p, headers ? { headers } : undefined)).json();
const myNotifs = ck => getJson('/api/me/notifications', { Cookie: ck });

test('v2.2 library fields sanitized + merge keeps higher progress', async () => {
  const health = await getJson('/api/health');
  assert.equal(health.version, '3.15.2');
  const soon = Math.floor(Date.now() / 1000) + 12 * 3600;
  const far = Math.floor(Date.now() / 1000) + 10 * 86400;
  const reg = await authPost('/api/auth/register', { name: 'سارة', email: 'sara@example.com', password: 'pass1234',
    library: { 'al-1': { status: 'watching', title: 'Test; Anime, X', progress: 5, episodes: 12,
      genres: ['Action', 'Drama', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], duration: 24,
      nextAiring: { episode: 8, airingAt: soon }, updatedAt: 1000 } } }, '');
  assert.equal(reg.status, 201);
  const regAJ = await reg.json();
  const verA = await authPost('/api/auth/verify', { email: 'sara@example.com', code: regAJ.devCode,
    library: { 'al-1': { status: 'watching', title: 'Test; Anime, X', progress: 5, episodes: 12,
      genres: ['Action', 'Drama', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], duration: 24,
      nextAiring: { episode: 8, airingAt: soon }, updatedAt: 1000 } } }, '');
  assert.equal(verA.status, 200);
  cookieA = grabCookie(verA);
  const ua = (await verA.json()).user; userAId = ua.id;
  assert.equal(ua.library['al-1'].progress, 5);
  assert.equal(ua.library['al-1'].episodes, 12);
  assert.equal(ua.library['al-1'].genres.length, 8); // capped
  assert.equal(ua.library['al-1'].duration, 24);
  assert.deepEqual(ua.privacy, { publicProfile: true, showLists: true, showStats: true });
  assert.deepEqual(ua.following, []);
  assert.equal(ua.followersCount, 0);
  // merge with lower progress but newer timestamp: progress must not drop
  const merged = await authPost('/api/me/sync', { library: {
    'al-1': { status: 'watching', title: 'Test; Anime, X', progress: 3, episodes: 0, genres: [], duration: 0, updatedAt: 9999999999999 },
    'al-2': { status: 'planned', title: 'Clamp', progress: 999999, episodes: -4, duration: -1, cover: '//evil.example/x.jpg' },
    '__proto__': { status: 'watching', title: 'pollution' }
  } }, cookieA);
  const lib = (await merged.json()).user.library;
  assert.equal(lib['al-1'].progress, 5);
  assert.equal(lib['al-1'].episodes, 12);
  assert.equal(lib['al-1'].duration, 24);
  assert.equal(lib['al-2'].progress, 10000); // clamped
  assert.equal(lib['al-2'].episodes, 0);
  assert.equal(lib['al-2'].cover, ''); // protocol-relative URL rejected
  assert.ok(!Object.prototype.hasOwnProperty.call(lib, '__proto__') && !({}).pollution);
  // final library for episode-notification + ICS tests
  await authPost('/api/me/sync', { mode: 'replace', savedNews: {}, library: {
    'al-1': { status: 'watching', fav: true, rating: 5, title: 'Test; Anime, X', progress: 7, episodes: 12,
      genres: ['Action', 'Drama'], duration: 24, nextAiring: { episode: 8, airingAt: soon } },
    'al-3': { status: 'planned', title: 'Far Anime', progress: 0, episodes: 0, genres: [], duration: 0,
      nextAiring: { episode: 1, airingAt: far } }
  } }, cookieA);
  const regB = await authPost('/api/auth/register', { name: 'عمر', email: 'omar@example.com', password: 'pass1234' }, '');
  assert.equal(regB.status, 201);
  const verB = await authPost('/api/auth/verify', { email: 'omar@example.com', code: (await regB.json()).devCode }, '');
  assert.equal(verB.status, 200);
  cookieB = grabCookie(verB);
  userBId = (await verB.json()).user.id;
  for (const [ck, name, username] of [[cookieA, 'سارة', 'sara_a'], [cookieB, 'عمر', 'omar_b']]) {
    const r = await fetch(APP + '/api/me/profile', { method: 'PUT', headers: asUser(ck),
      body: JSON.stringify({ name, username, bio: 'نبذة' }) });
    assert.equal(r.status, 200);
  }
});

let draftId, scheduledId, publishedId;
test('draft/scheduled news hidden publicly, publish transition notifies all users', async () => {
  const before = (await myNotifs(cookieA)).items.filter(n => n.type === 'news').length;
  const draft = await post('/api/news', { title: 'مسودة سرية فريدة', body: 'نص', status: 'draft', featured: true }, ADMIN);
  assert.equal(draft.status, 201);
  const draftItem = (await draft.json()).item; draftId = draftItem.id;
  assert.equal(draftItem.status, 'draft');
  const sched = await post('/api/news', { title: 'خبر مجدول فريد', body: 'نص', status: 'published',
    publishAt: Date.now() + 86400e3 }, ADMIN);
  scheduledId = (await sched.json()).item.id;
  const pub = await getJson('/api/news');
  assert.ok(!pub.items.some(n => n.id === draftId || n.id === scheduledId));
  const feat = await getJson('/api/news?featured=1');
  assert.ok(!feat.items.some(n => n.id === draftId));
  assert.equal((await fetch(APP + '/api/news/' + draftId)).status, 404);
  assert.equal((await fetch(APP + '/api/news/' + scheduledId)).status, 404);
  const adminView = await fetch(APP + '/api/news/' + draftId, { headers: ADMIN });
  assert.equal(adminView.status, 200);
  assert.equal((await adminView.json()).item.views, 0); // admin preview does not count views
  assert.equal((await fetch(APP + '/api/news?admin=1')).status, 403); // publishers only
  const all = await getJson('/api/news?admin=1', ADMIN);
  assert.ok(all.items.some(n => n.id === draftId) && all.items.some(n => n.id === scheduledId));
  const search = await getJson('/api/search/all?q=' + encodeURIComponent('مسودة سرية'));
  assert.ok(!search.news.some(n => n.id === draftId));
  // no notification for draft/scheduled yet
  assert.equal((await myNotifs(cookieA)).items.filter(n => n.type === 'news').length, before);
  // publish the draft -> both users notified, type news
  const put = await fetch(APP + '/api/news/' + draftId, { method: 'PUT', headers: ADMIN,
    body: JSON.stringify({ status: 'published' }) });
  assert.equal(put.status, 200);
  publishedId = draftId;
  const notifsA = (await myNotifs(cookieA)).items.filter(n => n.type === 'news');
  assert.equal(notifsA.length, before + 1);
  assert.equal(notifsA[0].href, '#/news/' + draftId);
  assert.ok((await myNotifs(cookieB)).items.some(n => n.type === 'news' && n.href === '#/news/' + draftId));
  assert.equal((await fetch(APP + '/api/news/' + draftId)).status, 200);
  // editing a published item does not re-notify
  await fetch(APP + '/api/news/' + draftId, { method: 'PUT', headers: ADMIN, body: JSON.stringify({ title: 'مسودة سرية فريدة محدثة' }) });
  assert.equal((await myNotifs(cookieA)).items.filter(n => n.type === 'news').length, before + 1);
});

let parentCommentId;
test('comments: reply/like/report/hidden + notifications', async () => {
  const c = await authPost('/api/comments', { targetType: 'news', targetId: newsId, text: 'تعليق سارة' }, cookieA);
  assert.equal(c.status, 201);
  const parent = (await c.json()).item; parentCommentId = parent.id;
  assert.equal(parent.parentId, ''); assert.equal(parent.likeCount, 0); assert.equal(parent.hidden, false);
  assert.ok(!('reports' in parent) && !('likes' in parent));
  // guest cannot reply / like / report
  assert.equal((await post('/api/comments', { targetType: 'news', targetId: newsId, name: 'زائر', text: 'رد', parentId: parentCommentId })).status, 401);
  assert.equal((await post(`/api/comments/${parentCommentId}/like`, {})).status, 401);
  assert.equal((await post(`/api/comments/${parentCommentId}/report`, { reason: 'x' })).status, 401);
  // reply on wrong target rejected
  assert.equal((await authPost('/api/comments', { targetType: 'anime', targetId: 'al-1', text: 'رد', parentId: parentCommentId }, cookieB)).status, 400);
  const reply = await authPost('/api/comments', { targetType: 'news', targetId: newsId, text: 'رد عمر', parentId: parentCommentId }, cookieB);
  assert.equal(reply.status, 201);
  assert.equal((await reply.json()).item.parentId, parentCommentId);
  assert.ok((await myNotifs(cookieA)).items.some(n => n.type === 'reply'));
  // like toggle + notify once per liker
  const like1 = await (await authPost(`/api/comments/${parentCommentId}/like`, {}, cookieB)).json();
  assert.equal(like1.liked, true); assert.equal(like1.likeCount, 1);
  const unlike = await (await authPost(`/api/comments/${parentCommentId}/like`, {}, cookieB)).json();
  assert.equal(unlike.liked, false); assert.equal(unlike.likeCount, 0);
  await authPost(`/api/comments/${parentCommentId}/like`, {}, cookieB);
  assert.equal((await myNotifs(cookieA)).items.filter(n => n.type === 'like').length, 1);
  const listB = await getJson(`/api/comments?targetType=news&targetId=${newsId}`, { Cookie: cookieB });
  const seen = listB.items.find(x => x.id === parentCommentId);
  assert.equal(seen.likeCount, 1); assert.equal(seen.likedByMe, true);
  assert.ok(!('reports' in seen));
  // report requires reason, one per user, visible to admin only
  assert.equal((await authPost(`/api/comments/${parentCommentId}/report`, {}, cookieB)).status, 400);
  const rep = await (await authPost(`/api/comments/${parentCommentId}/report`, { reason: 'إساءة' }, cookieB)).json();
  assert.equal(rep.reportCount, 1);
  const rep2 = await (await authPost(`/api/comments/${parentCommentId}/report`, { reason: 'سبب محدث' }, cookieB)).json();
  assert.equal(rep2.reportCount, 1);
  const adminList = await getJson('/api/admin/comments', ADMIN);
  const adminSeen = adminList.items.find(x => x.id === parentCommentId);
  assert.equal(adminSeen.reports.length, 1); assert.equal(adminSeen.reports[0].reason, 'سبب محدث');
  // hide -> invisible publicly, visible to admin, then unhide
  const hide = await fetch(APP + '/api/admin/comments/' + parentCommentId,
    { method: 'PUT', headers: ADMIN, body: JSON.stringify({ hidden: true }) });
  assert.equal((await hide.json()).item.hidden, true);
  const pubList = await getJson(`/api/comments?targetType=news&targetId=${newsId}`);
  assert.ok(!pubList.items.some(x => x.id === parentCommentId));
  const adminTarget = await getJson(`/api/comments?targetType=news&targetId=${newsId}`, ADMIN);
  assert.ok(adminTarget.items.some(x => x.id === parentCommentId && x.hidden));
  await fetch(APP + '/api/admin/comments/' + parentCommentId,
    { method: 'PUT', headers: ADMIN, body: JSON.stringify({ hidden: false }) });
});

let publicListId;
test('custom lists CRUD + owner-only', async () => {
  assert.equal((await post('/api/me/lists', { name: 'x' })).status, 401);
  assert.equal((await authPost('/api/me/lists', { name: '' }, cookieA)).status, 400);
  const created = await authPost('/api/me/lists', { name: 'أفضل 2026', desc: 'قائمتي', privacy: 'public' }, cookieA);
  assert.equal(created.status, 201);
  const list = (await created.json()).item; publicListId = list.id;
  assert.equal(list.privacy, 'public'); assert.deepEqual(list.items, []);
  const priv = await authPost('/api/me/lists', { name: 'سرية', privacy: 'private' }, cookieA);
  const privId = (await priv.json()).item.id;
  const add = await authPost(`/api/me/lists/${publicListId}/items`,
    { id: 'al-1', title: 'Test Anime', cover: 'https://example.com/c.jpg' }, cookieA);
  assert.equal(add.status, 201);
  assert.equal((await add.json()).added, true);
  const dup = await authPost(`/api/me/lists/${publicListId}/items`, { id: 'al-1', title: 'Test Anime' }, cookieA);
  assert.equal(dup.status, 200);
  assert.equal((await dup.json()).item.items.length, 1);
  // other user cannot read/modify/delete
  assert.equal((await fetch(APP + '/api/me/lists/' + publicListId, { headers: { Cookie: cookieB } })).status, 404);
  assert.equal((await fetch(APP + '/api/me/lists/' + publicListId, { method: 'PUT', headers: asUser(cookieB), body: '{}' })).status, 404);
  assert.equal((await fetch(APP + '/api/me/lists/' + publicListId, { method: 'DELETE', headers: { Cookie: cookieB } })).status, 404);
  const mine = await getJson('/api/me/lists', { Cookie: cookieA });
  assert.equal(mine.items.length, 2);
  const put = await fetch(APP + '/api/me/lists/' + privId, { method: 'PUT', headers: asUser(cookieA),
    body: JSON.stringify({ name: 'سرية محدثة' }) });
  assert.equal((await put.json()).item.name, 'سرية محدثة');
  const delItem = await fetch(APP + `/api/me/lists/${publicListId}/items`, { method: 'DELETE',
    headers: asUser(cookieA), body: JSON.stringify({ id: 'al-1' }) });
  assert.equal(delItem.status, 200);
  assert.equal((await delItem.json()).item.items.length, 0);
  await authPost(`/api/me/lists/${publicListId}/items`, { id: 'al-2', title: 'Second' }, cookieA);
  const delList = await fetch(APP + '/api/me/lists/' + privId, { method: 'DELETE', headers: { Cookie: cookieA } });
  assert.equal(delList.status, 200);
  assert.equal((await getJson('/api/me/lists', { Cookie: cookieA })).items.length, 1);
});

test('public profile, privacy, follow toggle + notification', async () => {
  const prof = await getJson('/api/users/sara_a');
  assert.equal(prof.user.username, 'sara_a');
  assert.equal(prof.isFollowing, false);
  assert.equal(prof.stats.libraryCount, 2);
  assert.equal(prof.stats.watching, 1);
  assert.equal(prof.stats.episodesWatched, 7);
  assert.equal(prof.lists.watching[0].id, 'al-1');
  assert.equal(prof.lists.favorites.length, 1);
  assert.ok(prof.customLists.some(l => l.id === publicListId));
  assert.equal((await fetch(APP + '/api/users/nobody_here')).status, 404);
  assert.equal((await post('/api/users/sara_a/follow', {})).status, 401);
  assert.equal((await authPost('/api/users/sara_a/follow', {}, cookieA)).status, 400); // self
  const follow = await (await authPost('/api/users/sara_a/follow', {}, cookieB)).json();
  assert.equal(follow.following, true); assert.equal(follow.followersCount, 1);
  assert.ok((await myNotifs(cookieA)).items.some(n => n.type === 'follow'));
  const profB = await getJson('/api/users/sara_a', { Cookie: cookieB });
  assert.equal(profB.isFollowing, true);
  assert.equal(profB.user.followersCount, 1);
  const unfollow = await (await authPost('/api/users/sara_a/follow', {}, cookieB)).json();
  assert.equal(unfollow.following, false); assert.equal(unfollow.followersCount, 0);
  await authPost('/api/users/sara_a/follow', {}, cookieB);
  // private profile: basics only for others, full for owner; partial PUT keeps name
  const putPriv = await fetch(APP + '/api/me/profile', { method: 'PUT', headers: asUser(cookieA),
    body: JSON.stringify({ privacy: { publicProfile: false } }) });
  const putUser = (await putPriv.json()).user;
  assert.equal(putUser.name, 'سارة');
  assert.equal(putUser.privacy.publicProfile, false);
  assert.equal(putUser.privacy.showLists, true);
  const guestView = await getJson('/api/users/sara_a');
  assert.equal(guestView.stats, null); assert.equal(guestView.lists, null);
  assert.deepEqual(guestView.customLists, []);
  assert.ok(!('bio' in guestView.user) && !('email' in guestView.user));
  const ownerView = await getJson('/api/users/sara_a', { Cookie: cookieA });
  assert.equal(ownerView.isOwner, true); assert.ok(ownerView.stats);
  // showLists off
  await fetch(APP + '/api/me/profile', { method: 'PUT', headers: asUser(cookieA),
    body: JSON.stringify({ privacy: { publicProfile: true, showLists: false } }) });
  const noLists = await getJson('/api/users/sara_a');
  assert.equal(noLists.lists, null); assert.deepEqual(noLists.customLists, []);
  assert.ok(noLists.stats);
  await fetch(APP + '/api/me/profile', { method: 'PUT', headers: asUser(cookieA),
    body: JSON.stringify({ privacy: { publicProfile: true, showLists: true, showStats: true } }) });
});

test('notifications: episode alerts deduped, read one/all', async () => {
  const first = await myNotifs(cookieA);
  const eps = first.items.filter(n => n.type === 'episode');
  assert.equal(eps.length, 1); // al-1 within 48h, al-3 far future excluded
  assert.equal(eps[0].href, '#/anime/al-1');
  const second = await myNotifs(cookieA);
  assert.equal(second.items.filter(n => n.type === 'episode').length, 1); // dedupe
  assert.ok(second.unread >= 1 && second.items.length <= 50);
  const unreadBefore = second.unread;
  const target = second.items.find(n => !n.read);
  const readOne = await (await authPost('/api/me/notifications/read', { id: target.id }, cookieA)).json();
  assert.equal(readOne.unread, unreadBefore - 1);
  assert.equal((await authPost('/api/me/notifications/read', { id: 'nope' }, cookieA)).status, 404);
  assert.equal((await authPost('/api/me/notifications/read', {}, cookieA)).status, 400);
  const readAll = await (await authPost('/api/me/notifications/read', { all: true }, cookieA)).json();
  assert.equal(readAll.unread, 0);
  assert.equal((await fetch(APP + '/api/me/notifications')).status, 401);
});

test('ICS calendar from library + manual episodes, escaped', async () => {
  assert.equal((await fetch(APP + '/api/me/calendar.ics')).status, 401);
  const res = await fetch(APP + '/api/me/calendar.ics', { headers: { Cookie: cookieA } });
  assert.equal(res.status, 200);
  assert.ok(res.headers.get('content-type').includes('text/calendar'));
  const ics = await res.text();
  assert.ok(ics.startsWith('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('SUMMARY:Test\\; Anime\\, X'));
  assert.ok(/DTSTART:\d{8}T\d{6}Z/.test(ics));
  assert.ok(ics.includes('حلقة يدوية')); // manual episode from admin collections test
  assert.ok(ics.includes('X-WR-CALNAME:موساشي أنمي'));
  assert.ok(ics.includes('موعد حلقة من موساشي أنمي') || ics.includes('حلقة قادمة من مكتبتك في موساشي أنمي'));
  assert.ok(!ics.includes('MUSASHI ANIME'));
  assert.ok(ics.trimEnd().endsWith('END:VCALENDAR'));
});

test('SEO robots/sitemap + security headers', async () => {
  const robots = await (await fetch(APP + '/robots.txt')).text();
  assert.ok(robots.includes('Disallow: /anime/api/'));
  assert.ok(robots.includes('Sitemap: http://127.0.0.1:18999/anime/sitemap.xml'));
  const sitemapRes = await fetch(APP + '/sitemap.xml');
  assert.ok(sitemapRes.headers.get('content-type').includes('xml'));
  const sitemap = await sitemapRes.text();
  assert.ok(sitemap.includes('/anime/#/news/' + newsId));
  assert.ok(!sitemap.includes(scheduledId)); // scheduled not listed
  for (const p of ['/', '/api/health']) {
    const r = await fetch(APP + p);
    const csp = r.headers.get('content-security-policy') || '';
    assert.ok(csp.includes('https://fonts.googleapis.com'), p + ' csp fonts');
    assert.ok(csp.includes("img-src 'self' https: data:"), p + ' csp img');
    assert.ok(csp.includes("script-src 'self';"), p + ' csp has no inline script');
    assert.ok(!/script-src[^;]*unsafe-inline/.test(csp), p + ' csp script-src strict');
    assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(r.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.ok((r.headers.get('permissions-policy') || '').includes('camera=()'));
  }
});

test('admin overview visitsByDay + counts, backup export/import preserves sessions', async () => {
  await post('/api/track', { path: '/v22' });
  const ov = await getJson('/api/admin/overview', ADMIN);
  const today = new Date().toISOString().slice(0, 10);
  assert.ok(ov.visitsByDay[today] >= 1);
  assert.ok(ov.counts.notifications >= 1);
  assert.ok(ov.counts.customLists >= 1);
  assert.ok(ov.counts.commentReports >= 1);
  assert.equal(ov.news.scheduled, 1);
  assert.equal((await fetch(APP + '/api/admin/backup')).status, 401);
  const backup = await getJson('/api/admin/backup', ADMIN);
  assert.equal(backup.version, '2.3.0');
  const raw = JSON.stringify(backup);
  for (const secret of ['passHash', '"salt"', '"sessions"', '"reset"']) assert.ok(!raw.includes(secret), secret);
  assert.ok(backup.store.users.some(u => u.id === userAId));
  assert.ok(backup.news.some(n => n.id === newsId));
  assert.equal((await post('/api/admin/backup/import', { store: { users: 'nope' } }, ADMIN)).status, 400);
  assert.equal((await post('/api/admin/backup/import', { hello: 1 }, ADMIN)).status, 400);
  // import with accounts absent: content replaced, current accounts/sessions preserved
  const wiped = await post('/api/admin/backup/import',
    { store: { comments: [], notifications: [], customLists: [] }, news: backup.news }, ADMIN);
  assert.equal(wiped.status, 200);
  assert.equal((await fetch(APP + '/api/auth/me', { headers: { Cookie: cookieA } })).status, 200);
  const afterWipe = await getJson('/api/admin/comments', ADMIN);
  assert.equal(afterWipe.items.length, 0);
  // restore full backup: comments return, session still valid, login still works
  const restored = await post('/api/admin/backup/import', backup, ADMIN);
  assert.equal(restored.status, 200);
  const counts = (await restored.json()).counts;
  assert.ok(counts.comments >= 1 && counts.users >= 2);
  assert.equal((await fetch(APP + '/api/auth/me', { headers: { Cookie: cookieA } })).status, 200);
  const relogin = await authPost('/api/auth/login', { email: 'sara@example.com', password: 'pass1234' }, '');
  assert.equal(relogin.status, 200);
});

test('audit: body limits, bad json, malformed cookie, traversal, bad search params', async () => {
  const huge = await fetch(APP + '/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: 'x'.repeat(300000) }) });
  assert.equal(huge.status, 413);
  const badJson = await fetch(APP + '/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops' });
  assert.equal(badJson.status, 400);
  const arrayBody = await fetch(APP + '/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '[1,2]' });
  assert.equal(arrayBody.status, 200); // non-object JSON treated as {}
  const badCookie = await fetch(APP + '/api/auth/me', { headers: { Cookie: 'man_session=%E0%A4%A' } });
  assert.equal(badCookie.status, 401);
  const trav = await (await fetch(APP + '/..%2fserver.js')).text();
  assert.ok(!trav.includes('createServer'));
  const badSearch = await fetch(APP + '/api/search?season=HACKED&status=NOPE&page=-5&year=abc');
  assert.equal(badSearch.status, 200);
  const badNewsId = await fetch(APP + '/api/news/%E0%A4%A');
  assert.equal(badNewsId.status, 404);
});

test('bot embedding: /anime prefix stripped, webp served from .b64, .b64 not exposed', async () => {
  const page = await fetch(APP + '/anime/');
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(html.includes('/anime/styles.css') && html.includes('/anime/app.js'), 'assets carry /anime prefix');
  const health = await (await fetch(APP + '/anime/api/health')).json();
  assert.equal(health.ok, true); assert.equal(health.basePath, '/anime');
  const bare = await fetch(APP + '/anime');
  assert.equal(bare.status, 200);
  for (const name of ['hero-art', 'poster-neon', 'poster-witch', 'poster-mecha']) {
    const r = await fetch(`${APP}/anime/${name}.webp`);
    assert.equal(r.status, 200, name);
    assert.equal(r.headers.get('content-type'), 'image/webp', name);
    const buf = Buffer.from(await r.arrayBuffer());
    assert.equal(buf.subarray(0, 4).toString(), 'RIFF', name + ' is real webp bytes');
    assert.equal(buf.subarray(8, 12).toString(), 'WEBP', name);
    assert.equal((await fetch(`${APP}/anime/${name}.webp.b64`)).status, 404, name + '.b64 hidden');
  }
  const js = await (await fetch(APP + '/anime/app.js')).text();
  assert.ok(js.includes("const BASE = '/anime'"), 'frontend base prefix');
});

test('v2.3 sources: real status, anastasia disabled, translation unconfigured without key', async () => {
  await fetch(APP + '/api/home'); // ensure AniList was really used
  const pub = await (await fetch(APP + '/api/sources')).json();
  assert.ok(!JSON.stringify(pub).match(/AniList|Jikan|Kitsu|API/i), 'public sources hide vendor and API wording');
  assert.equal(pub.translation.configured, false);
  const j = await (await fetch(APP + '/api/sources', { headers: ADMIN })).json();
  const byId = Object.fromEntries(j.sources.map(x => [x.id, x]));
  assert.equal(byId.anilist.role, 'primary');
  assert.equal(byId.anilist.status, 'ok');
  assert.ok(byId.anilist.lastOkAt > 0);
  assert.equal(byId.jikan, undefined);
  assert.equal(byId.kitsu.role, 'fallback');
  assert.equal(byId.local.role, 'editorial');
  assert.equal(byId.anastasia.status, 'disabled');
  assert.equal(byId.anastasia.configured, false);
  assert.ok(byId.anastasia.noteAr.includes('لا توجد واجهة API عامة موثقة'));
  assert.equal(j.translation.configured, false);
  const health = await (await fetch(APP + '/api/health')).json();
  assert.equal(health.translationConfigured, false);
  assert.equal(health.catalog, 'ok');
  assert.equal(health.sources, undefined);
});

test('v2.3 no key: honest unavailable state, original kept, translate button endpoint explains', async () => {
  const det = await (await fetch(APP + '/api/anime/al-1')).json();
  assert.equal(det.item.descriptionAr, null);
  assert.equal(det.item.translationStatus, 'unavailable');
  assert.ok(det.item.descriptionOriginal.includes('Story'));
  assert.equal(det.item.characters[0].descriptionAr, null);
  assert.equal(det.item.characters[0].translationStatus, 'unavailable');
  assert.equal((await post('/api/anime/al-1/translate', {})).status, 401); // guests cannot spend quota
  const r = await post('/api/anime/al-1/translate', {}, ADMIN);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.item.translationStatus, 'unavailable');
  assert.equal(j.item.descriptionAr, null);
});

test('v2.3 manual override wins over translation and persists in data/translations.json', async () => {
  const put = await fetch(APP + '/api/admin/overrides/al-1', {
    method: 'PUT', headers: ADMIN,
    body: JSON.stringify({ titleAr: 'أنمي الاختبار', descriptionAr: 'قصة عربية كتبتها الإدارة يدويًا.' })
  });
  assert.equal(put.status, 200);
  const det = await (await fetch(APP + '/api/anime/al-1')).json();
  assert.equal(det.item.titleAr, 'أنمي الاختبار');
  assert.equal(det.item.descriptionAr, 'قصة عربية كتبتها الإدارة يدويًا.');
  assert.equal(det.item.translationStatus, 'manual');
  const list = await (await fetch(APP + '/api/admin/overrides', { headers: ADMIN })).json();
  assert.equal(list.items[0].animeId, 'al-1');
  const onDisk = JSON.parse(fs.readFileSync(path.join(dataDir, 'translations.json'), 'utf8'));
  assert.equal(onDisk.overrides['al-1'].titleAr, 'أنمي الاختبار');
  const backup = await (await fetch(APP + '/api/admin/backup', { headers: ADMIN })).json();
  assert.equal(backup.translations.overrides['al-1'].descriptionAr, 'قصة عربية كتبتها الإدارة يدويًا.');
  const del = await fetch(APP + '/api/admin/overrides/al-1', { method: 'DELETE', headers: ADMIN });
  assert.equal(del.status, 200);
  const det2 = await (await fetch(APP + '/api/anime/al-1')).json();
  assert.equal(det2.item.translationStatus, 'unavailable');
  assert.ok(!det2.item.titleAr);
});

test('v2.3 translation cache: second request makes no translator call', async () => {
  let calls = 0;
  const translator = http.createServer((req, res) => {
    let body = ''; req.on('data', c => body += c); req.on('end', () => {
      calls += 1;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ translated: 'هذه ترجمة عربية كاملة للقصة والوصف من خادم الاختبار.' }));
    });
  });
  await new Promise(r => translator.listen(18997, r));
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'musashi-anime-tr-'));
  fs.writeFileSync(path.join(dir2, 'news.json'), '[]');
  const cleanEnv = { ...process.env };
  for (const k of ['GEMINI_API_KEY','GOOGLE_GENERATIVE_AI_API_KEY','GOOGLE_API_KEY','GROQ_API_KEY','OPENROUTER_API_KEY','OPENAI_API_KEY','AI_API_KEY','AI_KEY']) delete cleanEnv[k];
  const app2 = spawn('node', ['server.js'], { cwd: ROOT, env: { ...cleanEnv, NODE_ENV: 'development', PORT: '18996',
    ADMIN_TOKEN: 'test-token', DATA_DIR: dir2, ANILIST_API_URL: 'http://127.0.0.1:18998',
    KITSU_API_URL: 'http://127.0.0.1:9', TRANSLATE_API_URL: 'http://127.0.0.1:18997/translate' } });
  try {
    for (let i = 0; i < 40; i++) {
      try { const r = await fetch('http://127.0.0.1:18996/api/health'); if (r.ok) break; } catch {}
      await new Promise(r => setTimeout(r, 200));
    }
    const health = await (await fetch('http://127.0.0.1:18996/api/health')).json();
    assert.equal(health.translationConfigured, true);
    // Detail reads never wait on translation: first response is pending,
    // the priority warm queue fills story + character in the background.
    let det1;
    for (let i = 0; i < 40; i++) {
      det1 = await (await fetch('http://127.0.0.1:18996/api/anime/al-1')).json();
      if (det1.item.descriptionAr && det1.item.characters[0].descriptionAr) break;
      await new Promise(r => setTimeout(r, 300));
    }
    assert.ok(det1.item.descriptionAr.includes('ترجمة عربية'));
    assert.ok(det1.item.characters[0].descriptionAr.includes('ترجمة عربية'));
    assert.ok(!det1.item.titleAr, 'anime titles are never machine-translated');
    // let any in-flight warm job settle before counting cache behaviour
    for (let i = 0, prev = -1; i < 20 && calls !== prev; i++) {
      prev = calls;
      await new Promise(r => setTimeout(r, 400));
    }
    const afterFirst = calls;
    assert.ok(afterFirst >= 2, 'story + character translated once each');
    const det2 = await (await fetch('http://127.0.0.1:18996/api/anime/al-1')).json();
    assert.equal(det2.item.descriptionAr, det1.item.descriptionAr);
    assert.equal(calls, afterFirst, 'second request served from persistent cache, no new call');
    const onDisk = JSON.parse(fs.readFileSync(path.join(dir2, 'translations.json'), 'utf8'));
    assert.ok(Object.keys(onDisk.entries).length >= 2, 'cache persisted to data/translations.json');
    const src = await (await fetch('http://127.0.0.1:18996/api/sources')).json();
    assert.equal(src.translation.configured, true);
    assert.ok(src.translation.cached >= 2);
  } finally {
    app2.kill(); translator.close();
    fs.rmSync(dir2, { recursive: true, force: true });
  }
});

test('v2.3 overflow hardening + Arabic labels in frontend assets', async () => {
  const css = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
  assert.ok(css.includes('*,*::before,*::after{box-sizing:border-box}'));
  assert.ok(css.includes('.auth-art-text{inset-inline:0'), 'auth hero text pinned inside card');
  assert.ok(css.includes('overflow-x:clip'));
  assert.ok(css.includes('overflow-wrap:break-word'));
  assert.ok(css.includes('minmax(min(272px,100%),1fr)'), 'grids never exceed viewport');
  assert.ok(!/width:\s*100vw/.test(css), 'no 100vw fixed width');
  const js = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  for (const label of ['أكشن', 'مسلسل تلفزيوني', 'جزء لاحق', 'رئيسي', 'جارٍ تجهيز القصة بالعربية تلقائيًا', 'جارٍ تجهيز وصف الشخصية بالعربية تلقائيًا', 'حول موساشي أنمي']) {
    assert.ok(js.includes(label), 'missing Arabic label: ' + label);
  }
  // automatic translation replaced the manual buttons for good
  assert.ok(!js.includes('ترجم للعربية') && !js.includes('عرض النص الأصلي'), 'no manual translate/original buttons');
  assert.ok(!/GEMINI|GROQ|OPENAI|OPENROUTER/.test(js), 'provider names never reach the UI');
});


test('v2.4 auth through /anime prefix: cookie + bearer fallback, session, logout', async () => {
  const email = 'proxy-' + Date.now() + '@mail.com';
  const reg = await fetch(APP + '/anime/api/auth/register', { method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-proto': 'https' },
    body: JSON.stringify({ name: 'Proxy User', email, password: 'pass1234', confirm: 'pass1234', library: {}, savedNews: {} }) });
  assert.equal(reg.status, 201);
  const regJ = await reg.json();
  assert.equal(regJ.needsVerification, true);
  const ver = await fetch(APP + '/anime/api/auth/verify', { method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-proto': 'https' },
    body: JSON.stringify({ email, code: regJ.devCode }) });
  assert.equal(ver.status, 200);
  const cookie = ver.headers.get('set-cookie') || '';
  assert.ok(cookie.includes('man_session='), 'session cookie set');
  assert.ok(/SameSite=Lax/.test(cookie) && /Secure/.test(cookie), 'cookie flags for https webview');
  const j = await ver.json();
  assert.ok(j.sessionToken, 'bearer fallback token returned for cookie-blocking webviews');
  // cookie path (as browser sends after proxy Path=/anime/ rewrite)
  const meCookie = await fetch(APP + '/anime/api/auth/me', { headers: { Cookie: cookie.split(';')[0] } });
  assert.equal(meCookie.status, 200);
  // bearer path (cookie blocked)
  const meBearer = await fetch(APP + '/anime/api/auth/me', { headers: { Authorization: 'Bearer ' + j.sessionToken } });
  assert.equal(meBearer.status, 200);
  assert.equal((await meBearer.json()).user.email, email);
  const out = await fetch(APP + '/anime/api/auth/logout', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + j.sessionToken }, body: '{}' });
  assert.equal(out.status, 200);
  const after = await fetch(APP + '/anime/api/auth/me', { headers: { Authorization: 'Bearer ' + j.sessionToken } });
  assert.equal(after.status, 401, 'session really ended');
  const bad = await post('/api/auth/login', { email, password: 'wrong123' });
  assert.equal(bad.status, 401);
  assert.ok((await bad.json()).message.includes('غير صحيحة'), 'clear Arabic error');
});

test('v2.4 characters list/search/detail enterable with works + voice actors', async () => {
  const list = await (await fetch(APP + '/api/characters')).json();
  assert.equal(list.items[0].id, 'char-11');
  assert.equal(list.items[0].name, 'Hero');
  const search = await (await fetch(APP + '/api/characters?q=Hero')).json();
  assert.ok(search.items.length >= 1);
  const det = await (await fetch(APP + '/api/character/char-11')).json();
  assert.equal(det.item.name, 'Hero');
  assert.equal(det.item.media[0].id, 'al-1', 'work is enterable');
  assert.equal(det.item.media[0].role, 'MAIN');
  assert.equal(det.item.voiceActors[0].name, 'VA One');
  const missing = await fetch(APP + '/api/character/nope');
  assert.equal(missing.status, 404);
});

test('v2.4 team page payload + staff dedupe + warm public copy', async () => {
  const team = await (await fetch(APP + '/api/team')).json();
  assert.equal(team.founder.name, 'Musashi');
  assert.ok(Array.isArray(team.members));
  for (const m of team.members) assert.ok(['مشرف عام', 'محرر'].includes(m.teamRole));
  const det = await (await fetch(APP + '/api/anime/al-1')).json();
  assert.equal(det.item.staff.filter(x => x.name === 'Dir One').length, 1, 'staff not duplicated');
  const js = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  assert.ok(!/AniList|Jikan/.test(js), 'no source names in public frontend');
  assert.ok(!/AniList|Jikan/.test(html), 'no source names in public shell/footer');
  for (const label of ['أفضل الشخصيات', 'فريق موساشي', 'أعمالي وأتابعها', '${fmtNum(prog)} من ${fmtNum(total)} حلقة', 'حلقة', 'بيتٌ عربي لعشّاق الأنمي', '#/character/', '#/team']) {
    assert.ok(js.includes(label) || html.includes(label), 'missing: ' + label);
  }
  assert.ok(js.includes("credentials: 'same-origin'"), 'fetch sends cookies explicitly');
  assert.ok(js.includes('Authorization'), 'bearer fallback wired');
});

test('حقول كلمة المرور في الأنمي لها عين بعيدة عن النقاط', () => {
  const app = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public/styles.css'), 'utf8');
  assert.ok(app.includes('enhancePasswords'));
  assert.ok(css.includes('.pass-wrap input{direction:ltr;text-align:left;padding-left:58px!important'));
  assert.ok(css.includes('.pass-toggle{position:absolute;left:4px;'));
});

test('أنيميشن تحميل موساشي في الواجهة والأنماط', () => {
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
  assert.match(app, /musashiLoader/);
  assert.match(css, /\.musashi-loader \.mon-coin/);
  assert.match(css, /katanaSlash/);
  assert.match(css, /prefers-reduced-motion:reduce\)\{\.musashi-loader/);
});

test('legal pages: routes, footer links, operator/date/email, full Arabic content', async () => {
  const js = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
  // router wired for the three hash routes
  assert.match(js, /path === 'privacy' \|\| path === 'terms' \|\| path === 'copyright'\) viewLegal\(app, path\)/);
  assert.match(js, /function viewLegal\(app, kind\)/);
  // footer links to all three
  for (const r of ['#/privacy', '#/terms', '#/copyright']) assert.ok(html.includes(`href="${r}"`), 'footer link ' + r);
  // filled facts, no placeholders left in the legal copy
  for (const fact of ['أحمد (موساشي)', 'musashiwebsite.com@gmail.com', '18 ديسمبر 2026', 'اليمن'])
    assert.ok(js.includes(fact), 'legal fact: ' + fact);
  const legalBlock = js.slice(js.indexOf('/* ---------- Legal pages'), js.indexOf('async function viewCharacters'));
  assert.ok(legalBlock.length > 4000, 'legal content present');
  assert.ok(!/\[(التاريخ|البريد|الاسم|بريد التواصل|بريد الحقوق|عند إضافتها)[^\]]*\]/.test(legalBlock), 'no unfilled placeholders');
  assert.ok(!/API|HttpOnly|localStorage|IndexedDB/.test(legalBlock), 'no technical wording in legal pages');
  // privacy essentials
  for (const t of ['سياسة الخصوصية', 'وش نجمع', 'ما نبيع بياناتك', '13 سنة فأكثر', 'ملفي ← الإعدادات ← حذف الحساب'])
    assert.ok(legalBlock.includes(t), 'privacy: ' + t);
  // terms essentials: community, moon/gacha, machine translation
  for (const t of ['شروط الاستخدام', 'قواعد المجتمع', 'المون والغاتشا', 'ليس لها أي قيمة مالية',
    'لا تُشترى ولا تُباع ولا تُستبدل بمال', 'الترجمة الآلية', 'مترجمة آليًا', 'قوانين اليمن'])
    assert.ok(legalBlock.includes(t), 'terms: ' + t);
  // copyright essentials
  for (const t of ['إبلاغ حقوق النشر', 'وش ترسل في البلاغ', 'رابط المحتوى المخالف', 'البلاغات الكاذبة'])
    assert.ok(legalBlock.includes(t), 'copyright: ' + t);
  // cross links between legal pages
  for (const k of ['privacy', 'terms', 'copyright']) assert.ok(legalBlock.includes(`['${k}',`), 'legal tab ' + k);
  assert.ok(legalBlock.includes('href="#/${k}"'), 'legal tabs link to hash routes');
  assert.ok(legalBlock.includes('href="#/privacy"') && legalBlock.includes('href="#/copyright"'), 'inline legal cross links');
  // mobile-safe legal styles (no fixed wide widths, wraps long email)
  assert.match(css, /\.legal\{max-width:860px/);
  assert.match(css, /\.legal-sec p,\.legal-sec li\{[^}]*overflow-wrap:anywhere/);
  assert.match(css, /@media\(max-width:480px\)\{[^}]*\.legal-tabs a\{flex:1 1 100%/s);
  // SPA shell still serves (hash routes are client-side)
  const shell = await fetch(APP + '/anime/');
  assert.equal(shell.status, 200);
});

test('register consent: required checkbox with legal links, submit blocked without it', () => {
  const js = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
  assert.match(js, /<input type="checkbox" name="consent" required>/);
  assert.ok(js.includes('<a href="#/terms">${ar ? \'شروط الاستخدام\''), 'terms link at register');
  assert.ok(js.includes('<a href="#/privacy">${ar ? \'سياسة الخصوصية\''), 'privacy link at register');
  // guard runs before the register request and consent is not sent to the server
  const guard = js.indexOf("form.querySelector('[name=consent]')?.checked");
  const req = js.indexOf("api('/api/auth/register'");
  assert.ok(guard > 0 && req > guard, 'consent guard precedes register request');
  assert.ok(js.includes('delete data.consent;'), 'consent flag not posted');
  assert.match(css, /\.consent-row\{[^}]*flex-wrap:wrap/);
});

test('luxury palettes: optional, CTA-only loud color, WCAG, default unchanged', () => {
  const js = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  assert.ok(html.includes('id="paletteBtn"') && html.includes('id="palettePanel"'), 'palette picker in shell');
  assert.ok(js.includes("store.get('theme', 'dark')"), 'default stays Musashi dark');
  assert.ok(css.includes('--violet:#7c3aed;--pink:#ec4899'), 'default identity untouched');
  assert.ok(css.includes('--cta:#2ecc71;--on-cta:#10151c'), 'default primary buttons are green');
  assert.ok(js.includes("id:'dark'") && js.includes("cta:'#2ecc71', onCta:'#10151c'"), 'default palette preview matches green CTA');
  const lum = hex => {
    const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map(x => x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const contrast = (a, b) => {
    const x = lum(a), y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  assert.ok(contrast('#10151c', '#2ecc71') >= 4.5, 'default cta text');
  for (const id of ['lux-cream', 'lux-navy', 'lux-charcoal']) {
    const block = css.match(new RegExp('html\\[data-theme="' + id + '"\\]\\{([^}]*)\\}'))[1];
    const v = {};
    for (const m of block.matchAll(/(--[\w-]+):(#[0-9a-fA-F]{6})/g)) v[m[1]] = m[2];
    assert.ok(js.includes("id:'" + id + "'"), id + ' in picker');
    assert.ok(contrast(v['--ink'], v['--bg']) >= 4.5, id + ' ink/bg');
    assert.ok(contrast(v['--muted'], v['--surface']) >= 4.5, id + ' muted/surface');
    assert.ok(contrast(v['--cta'], v['--on-cta']) >= 4.5, id + ' cta text');
    assert.equal(v['--pink'], v['--accent'], id + ' accents harmonious, not loud');
  }
  assert.ok(css.includes('.btn{display:inline-flex;align-items:center;gap:8px;background:var(--cta,var(--grad))'),
    'loud color on primary buttons only');
  assert.ok(js.includes('data-palette') && js.includes("addEventListener('mouseenter', preview)"),
    'live preview before choosing');
  assert.ok(js.includes("store.set('theme', theme)"), 'preference saved');
});
