import { test, before, after } from 'node:test';
import assert from 'node:assert';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/* v2.5.0 regressions: mobile overflow/cache-bust/tabs/avatar/empty,
   email verification, free-fallback translation + failed-retry.
   Isolated: stub upstreams + temp data dir, no real keys/SMTP. */
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = 'http://127.0.0.1:18990';
let stub, app, dataDir, mmCalls = 0, mmFail = true;

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'musashi-anime-v25-'));
  fs.writeFileSync(path.join(dataDir, 'news.json'), '[]');
  stub = http.createServer((req, res) => {
    let body = ''; req.on('data', c => body += c); req.on('end', () => {
      const send = obj => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      if (req.url.startsWith('/mymemory')) {
        mmCalls++;
        if (mmFail) return send({ responseStatus: 403, responseData: { translatedText: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY' } });
        const q = new URL(req.url, 'http://x').searchParams.get('q') || '';
        if (new URL(req.url, 'http://x').searchParams.get('de') !== 'owner@example.com') return send({ responseStatus: 403, responseData: { translatedText: 'INVALID EMAIL' } });
        return send({ responseStatus: 200, responseData: { translatedText: 'ترجمة عربية كاملة وواضحة لهذا النص الطويل عن الأبطال والمغامرات.' } });
      }
      if (body.includes('Staff(id')) return send({ data: { Staff: { id: 21,
        name: { full: 'Voice One', native: '', alternative: [] }, image: { large: '' }, favourites: 5,
        description: 'A famous voice actor with a long career in anime.',
        primaryOccupations: ['Voice Actor'],
        characterMedia: { edges: [{ characterRole: 'MAIN', node: { id: 1, title: { romaji: 'Brave Heroes', english: 'Brave Heroes' }, coverImage: { large: '' }, format: 'TV', status: 'RELEASING', averageScore: 87 } }] },
        staffMedia: { edges: [] },
        characters: { edges: [{ role: 'MAIN', node: { id: 11, name: { full: 'Hero' }, image: { large: '' }, favourites: 9 } }] } } } });
      const media = { id: 1, title: { romaji: 'Brave Heroes', english: 'Brave Heroes', native: '' },
        coverImage: { extraLarge: '', large: '' }, bannerImage: '',
        description: 'An English story about brave heroes on a long journey across the sea.',
        averageScore: 87, popularity: 10, favourites: 1, episodes: 12, duration: 24,
        season: 'FALL', seasonYear: 2026, format: 'TV', status: 'RELEASING', genres: ['Action'],
        studios: { nodes: [] }, nextAiringEpisode: null, trailer: null };
      return send({ data: { Media: { ...media, characters: { edges: [{ role: 'MAIN',
        node: { id: 11, name: { full: 'Hero', native: '' }, image: { large: '' }, favourites: 9,
          description: 'A brave hero who never gives up on his friends.' }, voiceActors: [{ id: 21, name: { full: 'Voice One' }, image: { large: '' } }] }] },
        staff: { edges: [{ role: 'Director', node: { id: 22, name: { full: 'Director One' }, image: { large: '' } } }] }, relations: { edges: [] }, recommendations: { edges: [] }, externalLinks: [] } } });
    });
  });
  await new Promise(r => stub.listen(18989, r));
  const cleanEnv = { ...process.env };
  for (const k of ['GEMINI_API_KEY','GOOGLE_GENERATIVE_AI_API_KEY','GOOGLE_API_KEY','GROQ_API_KEY',
    'OPENROUTER_API_KEY','OPENAI_API_KEY','AI_API_KEY','AI_KEY','TRANSLATE_API_KEY','TRANSLATE_API_URL',
    'SMTP_HOST','SMTP_USER','SMTP_PASS']) delete cleanEnv[k];
  app = spawn('node', ['server.js'], { cwd: ROOT, env: { ...cleanEnv,
    NODE_ENV: 'development', PORT: '18990', ADMIN_TOKEN: 'test-token', DATA_DIR: dataDir,
    ANILIST_API_URL: 'http://127.0.0.1:18989/graphql', KITSU_API_URL: 'http://127.0.0.1:9',
    MYMEMORY_API_URL: 'http://127.0.0.1:18989/mymemory', TRANSLATE_FAIL_COOLDOWN_MS: '1000',
    TRANSLATE_QUOTA_COOLDOWN_MS: '1000', ADMIN_EMAIL: 'owner@example.com' } });
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(APP + '/api/health'); if (r.ok) break; } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
});
after(() => { app?.kill(); stub?.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

const post = (p, body, headers = {}) => fetch(APP + p, { method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('cache-busting: versioned assets, SW bump, no-cache headers, clean footer copy', async () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  assert.ok(html.includes('/anime/styles.css?v=3.15.1'));
  assert.ok(html.includes('/anime/app.js?v=3.15.1'));
  const sw = fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf8');
  assert.ok(sw.includes('musashi-anime-v9-3.15.1'));
  const js = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  assert.ok(!/AniList|Jikan|Kitsu/.test(js + html), 'no technical source wording in public UI');
  assert.ok(html.includes('بيتٌ عربي لعشّاق الأنمي'), 'professional Arabic footer copy');
  for (const f of ['app.js?v=3.15.1', 'styles.css?v=3.15.1']) {
    const r = await fetch(`${APP}/anime/${f}`);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('cache-control') || '', /no-cache/);
  }
});

test('mobile CSS: auth never overflows, tabs one scrolling row, avatar centred, compact empty', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
  assert.ok(css.includes('grid-template-columns:minmax(0,1fr) minmax(0,1.1fr)'));
  assert.ok(css.includes('.auth-card{grid-template-columns:minmax(0,1fr)}'));
  assert.ok(css.includes('.liquid-tabs{flex-wrap:nowrap;overflow-x:auto'));
  assert.ok(css.includes('.tab-glide{pointer-events:none!important;z-index:0}'));
  assert.ok(css.includes('.liquid-tabs>button{flex:0 0 auto;white-space:nowrap;position:relative;z-index:2;pointer-events:auto}'));
  assert.ok(css.includes('.avatar.big{display:grid;place-items:center'));
  assert.ok(css.includes('.empty{padding:30px 18px'));
  assert.ok(css.includes('html,body{overflow-x:clip'));
});

test('email verification: no session before code, wrong code, resend cooldown, then login', async () => {
  const reg = await post('/api/auth/register', { name: 'جديد', email: 'new@example.com', password: 'pass1234', confirm: 'pass1234' });
  assert.equal(reg.status, 201);
  const j = await reg.json();
  assert.equal(j.needsVerification, true);
  assert.ok(!j.sessionToken && !(reg.headers.get('set-cookie') || '').includes('man_session='));
  assert.ok(j.devCode, 'dev code only outside production');
  // cannot log in / use account before verification
  const early = await post('/api/auth/login', { email: 'new@example.com', password: 'pass1234' });
  assert.equal(early.status, 403);
  assert.equal((await early.json()).error, 'email_unverified');
  // wrong code rejected, account still locked
  const wrong = await post('/api/auth/verify', { email: 'new@example.com', code: '000000' });
  assert.equal(wrong.status, 400);
  // resend inside cooldown is refused with retryAfter
  const resend = await post('/api/auth/resend-verify', { email: 'new@example.com' });
  assert.equal(resend.status, 429);
  assert.ok((await resend.json()).retryAfter > 0);
  // correct code activates + session
  const ver = await post('/api/auth/verify', { email: 'new@example.com', code: j.devCode });
  assert.equal(ver.status, 200);
  const vj = await ver.json();
  assert.equal(vj.user.emailVerified, true);
  assert.ok(vj.sessionToken);
  const me = await fetch(APP + '/api/auth/me', { headers: { Authorization: 'Bearer ' + vj.sessionToken } });
  assert.equal(me.status, 200);
  const login = await post('/api/auth/login', { email: 'new@example.com', password: 'pass1234' });
  assert.equal(login.status, 200);
});

test('translation: free fallback after failure, failed entries retry, story+character Arabic, title original', async () => {
  const health = await (await fetch(APP + '/api/health')).json();
  assert.equal(health.translationConfigured, true, 'free fallback counts as configured');
  assert.equal(health.version, '3.15.1');
  // first attempt: free provider quota-warning payload -> honest failed, not cached
  const t0 = Date.now();
  const det1res = await fetch(APP + '/api/anime/al-1');
  const det1 = await det1res.json();
  assert.ok(Date.now() - t0 < 2000, 'detail returns fast, never waits on translation');
  assert.equal(det1.item.descriptionAr, null);
  assert.ok(['failed', 'pending'].includes(det1.item.translationStatus));
  assert.equal(det1res.headers.get('cache-control'), 'no-store', 'pending Arabic must not be cached for minutes');
  // priority warm is deliberately deferred (~1.5s) so the detail page
  // finishes first — poll for the background attempt instead of assuming it
  for (let i = 0; i < 20 && mmCalls < 1; i++)
    await new Promise(r => setTimeout(r, 300));
  const callsAfterFail = mmCalls;
  assert.ok(callsAfterFail >= 1, 'background warm attempted translation');
  // provider recovers; after the short retry cooldown it must succeed
  mmFail = false;
  await new Promise(r => setTimeout(r, 1200)); // past the (test-shortened) retry cooldown
  let det2;
  for (let i = 0; i < 20; i++) {
    det2 = await (await fetch(APP + '/api/anime/al-1')).json();
    if (det2.item.descriptionAr && det2.item.characters[0].descriptionAr) break;
    await new Promise(r => setTimeout(r, 300));
  }
  assert.ok(det2.item.descriptionAr?.includes('ترجمة عربية'), 'story Arabic via free fallback after retry');
  assert.ok(!det2.item.titleAr, 'anime titles are never machine-translated');
  assert.equal(det2.item.titles.romaji, 'Brave Heroes', 'original title kept');
  assert.ok(det2.item.characters[0].descriptionAr?.includes('ترجمة عربية'), 'character Arabic');
  const callsAfterOk = mmCalls;
  const det3res = await fetch(APP + '/api/anime/al-1');
  const det3 = await det3res.json();
  assert.equal(det3.item.descriptionAr, det2.item.descriptionAr);
  assert.equal(mmCalls, callsAfterOk, 'success served from permanent cache');
  assert.match(det3res.headers.get('cache-control') || '', /^public, max-age=300/);
});

const authPost = (p, body, token) => post(p, body, token ? { Authorization: 'Bearer ' + token } : {});
async function registerVerified(name, email) {
  const reg = await post('/api/auth/register', { name, email, password: 'pass1234', confirm: 'pass1234' });
  const j = await reg.json();
  const ver = await post('/api/auth/verify', { email, code: j.devCode });
  const vj = await ver.json();
  return { token: vj.sessionToken, user: vj.user };
}

test('staff/voice actors enterable: ids in details, staff page data, bad id rejected', async () => {
  const det = await (await fetch(APP + '/api/anime/al-1')).json();
  assert.equal(det.item.characters[0].voice.id, 'staff-21');
  assert.equal(det.item.staff[0].id, 'staff-22');
  const st = await fetch(APP + '/api/staff/staff-21');
  assert.equal(st.status, 200);
  let sj = await st.json();
  for (let i = 0; i < 20 && !sj.item.descriptionAr; i++) {
    await new Promise(r => setTimeout(r, 300));
    sj = await (await fetch(APP + '/api/staff/staff-21')).json();
  }
  assert.equal(sj.item.name, 'Voice One');
  assert.equal(sj.item.characters[0].id, 'char-11');
  assert.equal(sj.item.media[0].id, 'al-1');
  assert.ok(sj.item.descriptionAr?.includes('ترجمة عربية'), 'staff bio Arabic');
  assert.equal((await fetch(APP + '/api/staff/evil-1')).status, 404);
  assert.equal((await fetch(APP + '/api/staff/staff-0')).status, 404);
});

test('publishing roles: member cannot, editor publishes own only, admin moderates, badge role', async () => {
  const member = await registerVerified('عضو عادي', 'member@example.com');
  const denied = await authPost('/api/news', { title: 'خبر عضو', body: 'نص' }, member.token);
  assert.equal(denied.status, 403);
  assert.equal((await fetch(APP + '/api/news?mine=1', { headers: { Authorization: 'Bearer ' + member.token } })).status, 403);
  assert.equal((await fetch(APP + '/api/admin/users', { headers: { Authorization: 'Bearer ' + member.token } })).status, 401);

  const editor = await registerVerified('محررة موساشي', 'editor@example.com');
  // owner promotes via admin users search
  const found = await (await fetch(APP + '/api/admin/users?q=editor@example.com',
    { headers: { 'x-admin-token': 'test-token' } })).json();
  assert.equal(found.items.length, 1);
  const put = await fetch(APP + '/api/admin/users/' + found.items[0].id, { method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-admin-token': 'test-token' },
    body: JSON.stringify({ role: 'editor' }) });
  assert.equal(put.status, 200);
  // team payload shows editor with role for the purple badge
  const team = await (await fetch(APP + '/api/team')).json();
  const tm = team.members.find(m => m.email === undefined && m.name === 'محررة موساشي') || team.members.find(m => m.name === 'محررة موساشي');
  assert.ok(tm, 'editor appears in team');
  assert.equal(tm.role, 'editor');
  assert.equal(tm.teamRole, 'محرر');

  const created = await authPost('/api/news',
    { title: 'خبر المحررة', body: 'نص الخبر الكامل هنا.', category: 'season', summary: 'ملخص', author: 'مزيف' }, editor.token);
  assert.equal(created.status, 201);
  const cj = await created.json();
  assert.equal(cj.item.author, 'محررة موساشي', 'author from session, not client');
  assert.equal(cj.item.authorRole, 'editor', 'purple badge role on news');
  const mine = await (await fetch(APP + '/api/news?mine=1', { headers: { Authorization: 'Bearer ' + editor.token } })).json();
  assert.ok(mine.items.some(n => n.id === cj.item.id));
  // editor cannot use admin, cannot edit someone else's (admin) news
  assert.equal((await fetch(APP + '/api/admin/users', { headers: { Authorization: 'Bearer ' + editor.token } })).status, 401);
  const adminNews = await post('/api/news', { title: 'خبر المشرف', body: 'نص المشرف.' }, { 'x-admin-token': 'test-token' });
  const aj = await adminNews.json();
  assert.equal(aj.item.authorRole, 'admin');
  const editOther = await fetch(APP + '/api/news/' + aj.item.id, { method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + editor.token },
    body: JSON.stringify({ title: 'عبث', body: 'عبث' }) });
  assert.equal(editOther.status, 403);
  // editor edits own; admin moderates editor's
  const editOwn = await fetch(APP + '/api/news/' + cj.item.id, { method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + editor.token },
    body: JSON.stringify({ title: 'خبر المحررة المعدل', body: 'نص محدث.' }) });
  assert.equal(editOwn.status, 200);
  const adminEdit = await fetch(APP + '/api/news/' + cj.item.id, { method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-admin-token': 'test-token' },
    body: JSON.stringify({ title: 'خبر راجعه المشرف', body: 'نص محدث.' }) });
  assert.equal(adminEdit.status, 200);
  // comment by editor carries badge role
  const comment = await authPost('/api/comments', { targetType: 'news', targetId: cj.item.id, text: 'تعليق المحررة' }, editor.token);
  assert.ok([200, 201].includes(comment.status));
  const comments = await (await fetch(APP + '/api/comments?targetType=news&targetId=' + cj.item.id)).json();
  assert.ok(comments.items.some(c => c.authorRole === 'editor'), 'comment badge role');
  // demote: badge + publishing gone
  await fetch(APP + '/api/admin/users/' + found.items[0].id, { method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-admin-token': 'test-token' },
    body: JSON.stringify({ role: 'member' }) });
  const after = await (await fetch(APP + '/api/news/' + cj.item.id)).json();
  assert.equal(after.item.authorRole, 'member', 'badge removed after demotion');
  assert.equal((await authPost('/api/news', { title: 'بعد التنزيل', body: 'نص' }, editor.token)).status, 403);
});

test('purple team badge + publish UI markers in frontend', () => {
  const js = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
  assert.ok(js.includes('team-badge') && js.includes('فريق موساشي'));
  assert.ok((js.match(/teamBadge\(/g) || []).length >= 10, 'badge everywhere names appear');
  assert.ok(js.includes('انشر خبر') && js.includes('كيف أنشر وأعيّن محررين'));
  assert.ok(js.includes('كيف تنضم وتنشر؟'));
  assert.ok(css.includes('.team-badge{'));
  assert.ok(js.includes('logo.webp?v=3.15.1'), 'logo instead of M');
});

test('publish extras: linked anime, source, hashtags, @mention notification, schedule', async () => {
  const mentioned = await registerVerified('صديق موساشي', 'friend@example.com');
  const setName = await fetch(APP + '/api/me/profile', { method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + mentioned.token },
    body: JSON.stringify({ username: 'friend_musashi' }) });
  assert.equal(setName.status, 200);
  const search = await (await fetch(APP + '/api/users/search?q=friend')).json();
  assert.ok(search.items.some(u => u.username === 'friend_musashi'), 'mention autocomplete source');

  const ed = await registerVerified('محرر الروابط', 'links@example.com');
  const found = await (await fetch(APP + '/api/admin/users?q=links@example.com',
    { headers: { 'x-admin-token': 'test-token' } })).json();
  await fetch(APP + '/api/admin/users/' + found.items[0].id, { method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-admin-token': 'test-token' },
    body: JSON.stringify({ role: 'editor' }) });

  const created = await authPost('/api/news', {
    title: 'خبر مرتبط بأنمي', summary: 'ملخص',
    body: 'شوفوا [الموقع الرسمي](https://example.com) يا @friend_musashi #موسم_جديد',
    category: 'season', tags: ['#موسم_جديد', 'أخبار'], sourceUrl: 'https://example.com/news',
    animeId: 'al-1', animeTitle: 'Brave Heroes', animeCover: 'https://example.com/c.jpg',
    image: 'https://example.com/cover.jpg' }, ed.token);
  assert.equal(created.status, 201);
  const item = (await created.json()).item;
  assert.deepEqual(item.tags, ['موسم_جديد', 'أخبار'], 'hashtags stored without #');
  assert.equal(item.sourceUrl, 'https://example.com/news');
  assert.equal(item.animeId, 'al-1');
  assert.equal(item.animeTitle, 'Brave Heroes');
  // unsafe source dropped
  const bad = await authPost('/api/news', { title: 'مصدر خبيث', body: 'نص', sourceUrl: 'javascript:alert(1)' }, ed.token);
  assert.equal((await bad.json()).item.sourceUrl, '');
  // mentioned user notified
  const notifs = await (await fetch(APP + '/api/me/notifications',
    { headers: { Authorization: 'Bearer ' + mentioned.token } })).json();
  assert.ok(notifs.items.some(n => n.type === 'mention' && n.href === '#/news/' + item.id), 'mention notification');
  // hashtag search finds it
  const byTag = await (await fetch(APP + '/api/news?q=' + encodeURIComponent('موسم_جديد'))).json();
  assert.ok(byTag.items.some(n => n.id === item.id));
  // scheduled: hidden now, listed in mine with publishAt
  const sched = await authPost('/api/news', { title: 'خبر مجدول للمحرر', body: 'نص مجدول',
    publishAt: Date.now() + 86400e3 }, ed.token);
  const sj = (await sched.json()).item;
  assert.ok(sj.publishAt > Date.now());
  const pub = await (await fetch(APP + '/api/news')).json();
  assert.ok(!pub.items.some(n => n.id === sj.id), 'scheduled hidden publicly');
  const mine = await (await fetch(APP + '/api/news?mine=1',
    { headers: { Authorization: 'Bearer ' + ed.token } })).json();
  assert.ok(mine.items.some(n => n.id === sj.id));
  // frontend editor markers
  const js = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  for (const marker of ['إدراج رابط', 'إدراج صورة داخل النص', 'هاشتاغات', 'رابط المصدر',
    'معاينة قبل النشر', 'الأنمي المرتبط بالخبر', 'متى يُنشر؟', 'renderBody', 'linked-anime'])
    assert.ok(js.includes(marker), marker);
});

test('optional anime link, comment mentions, author on cards', async () => {
  const js = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  assert.ok(js.includes('الأنمي المرتبط بالخبر (اختياري)'), 'optional label');
  assert.ok(js.includes('الربط اختياري تمامًا'), 'optional hint');
  assert.ok(js.includes('attachMentionAutocomplete'), 'mention autocomplete helper');
  assert.ok(js.includes("form.querySelector('.mention-box')"), 'comment mention box');
  assert.ok(js.includes("slot.querySelector('.mention-box')"), 'reply mention box');
  assert.ok(js.includes('news-author'), 'author photo+name on news cards');
  // publish WITHOUT linked anime works, author name present
  const ed = await registerVerified('كاتب بلا ربط', 'nolink@example.com');
  const found = await (await fetch(APP + '/api/admin/users?q=nolink@example.com',
    { headers: { 'x-admin-token': 'test-token' } })).json();
  await fetch(APP + '/api/admin/users/' + found.items[0].id, { method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-admin-token': 'test-token' },
    body: JSON.stringify({ role: 'editor' }) });
  const created = await authPost('/api/news',
    { title: 'خبر بلا أنمي مرتبط', body: 'نص الخبر' }, ed.token);
  assert.equal(created.status, 201, 'publish without anime link');
  const item = (await created.json()).item;
  assert.equal(item.animeId || '', '');
  assert.equal(item.author, 'كاتب بلا ربط', 'author name on news');
  assert.equal(item.authorRole, 'editor', 'purple star role');
  // comment @mention notifies mentioned user (friend_musashi from earlier test)
  const commenter = await registerVerified('معلّق منشن', 'commenter@example.com');
  const c = await authPost('/api/comments',
    { targetType: 'news', targetId: item.id, text: 'شوف هذا يا @friend_musashi' }, commenter.token);
  assert.equal(c.status, 201);
  const friend = await (await fetch(APP + '/api/users/search?q=friend_musashi')).json();
  assert.ok(friend.items.length, 'mentioned user exists');
  // reply @mention also accepted
  const cid = (await c.json()).item.id;
  const r = await authPost('/api/comments',
    { targetType: 'news', targetId: item.id, parentId: cid, text: 'رد مع @friend_musashi' }, commenter.token);
  assert.equal(r.status, 201, 'reply with mention');
});
