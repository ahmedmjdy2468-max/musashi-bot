'use strict';
/* اختبارات المرحلة ب — ملف ومزامنة ومستويات:
 * شارات خادمية فقط، نبضات جلسات قراءة بحدودها، ستريك وفصول
 * موثقة، مستويات/رتب بعتبات، مزامنة جهازين وطابور دون إنترنت.
 * HTTP حقيقي بساعة خادمية محقونة + منطق واجهة من index.html. */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

process.env.ADMIN_EMAIL = 'boss@example.com';
delete process.env.SMTP_HOST;
process.env.NODE_ENV = 'test';
delete process.env.READING_DAILY_CAP_SEC;

const { createApp } = require('../app');
const reading = require('../lib/reading');

let server, base, tmpDir, db;
const tokens = {};
const _today = new Date();
let fakeNow = Date.UTC(_today.getUTCFullYear(), _today.getUTCMonth(),
  _today.getUTCDate(), 12, 0, 0);
const DAY = 86400000;
const dayKey = (ts) => new Date(ts).toISOString().slice(0, 10);

async function req(method, url, body, token) {
  const res = await fetch(base + url, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: 'Bearer ' + token } : {}),
    },
    body: body == null ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch (e) { /* بلا جسم */ }
  return { status: res.status, json };
}
async function register(email, username) {
  const r = await req('POST', '/api/auth/register', {
    email, username, password: 'reader-pass-1',
    displayName: username, gender: 'male', birth: '2000-01-01',
  });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const v = await req('POST', '/api/auth/verify-email',
    { email, code: r.json.devCode });
  assert.equal(v.status, 200);
  return v.json;
}
async function openSession(token, chapter) {
  const r = await req('POST', '/api/reading/sessions',
    { workId: 'work-b', chapter: chapter || 1 }, token);
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return r.json.session.sessionId;
}
async function heartbeat(token, sid, seq, extra) {
  return req('POST', '/api/reading/sessions/' + sid + '/heartbeat',
    Object.assign({ seq }, extra || {}), token);
}

before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manga-phaseb-'));
  const app = createApp({ dbPath: path.join(tmpDir, 'test.db'),
    now: () => fakeNow });
  db = app.locals.db;
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = 'http://127.0.0.1:' + server.address().port;
  tokens.admin = (await register('boss@example.com', 'boss')).token;
  const u1 = await register('one@example.com', 'readerone');
  tokens.u1 = u1.token; tokens.u1Id = u1.user.id;
  const u2 = await register('two@example.com', 'readertwo');
  tokens.u2 = u2.token; tokens.u2Id = u2.user.id;
  const work = await req('POST', '/api/admin/catalog/works',
    { id: 'work-b', title: 'Work B', genres: ['Action'] }, tokens.admin);
  assert.equal(work.status, 201);
  for (const n of [1, 2, 3]) {
    const ch = await req('POST', '/api/admin/catalog/works/work-b/chapters',
      { number: n, pages: [{ url: 'https://example.com/p' + n + '.jpg' }] },
      tokens.admin);
    assert.equal(ch.status, 201);
  }
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('ترحيل قاعدة قائمة: أعمدة شارات وجداول قراءة تُضاف بلا كسر', () => {
  const { DatabaseSync } = require('node:sqlite');
  const { openDb } = require('../lib/db');
  const file = path.join(tmpDir, 'old.db');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE users (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE,
    username TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user',
    bio TEXT NOT NULL DEFAULT '', gender TEXT NOT NULL DEFAULT '',
    birth TEXT NOT NULL DEFAULT '', avatar_grad INTEGER NOT NULL DEFAULT 0,
    cover_grad INTEGER NOT NULL DEFAULT 0,
    privacy_json TEXT NOT NULL DEFAULT '{}',
    email_verified_at INTEGER,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    INSERT INTO users (id,email,username,display_name,password_hash,
      email_verified_at,created_at,updated_at)
    VALUES ('u-old','old@example.com','oldreader','قديم','x',1,1,1);`);
  old.close();
  const migrated = openDb(file);
  const cols = migrated.prepare('PRAGMA table_info(users)').all()
    .map((c) => c.name);
  assert.ok(cols.includes('badge_developer'));
  assert.ok(cols.includes('badge_premium'));
  const row = migrated.prepare(
    'SELECT badge_developer, badge_premium FROM users WHERE id = ?')
    .get('u-old');
  assert.deepEqual([row.badge_developer, row.badge_premium], [0, 0]);
  for (const table of ['reading_sessions', 'reading_days',
    'completed_chapters']) {
    assert.ok(migrated.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name=?")
      .get(table), table);
  }
  migrated.close();
});

test('مستويات ورتب: عتبات ساعات موثقة وتقدم', () => {
  const at = (h) => reading.levelInfo(h * 3600);
  assert.equal(at(0).rank, 'NOOB'); assert.equal(at(0).level, 1);
  assert.equal(at(1.99).rank, 'NOOB');
  assert.equal(at(2).rank, 'F');
  assert.equal(at(10).rank, 'E');
  assert.equal(at(25).rank, 'D');
  assert.equal(at(50).rank, 'C');
  assert.equal(at(100).rank, 'B');
  assert.equal(at(200).rank, 'A');
  assert.equal(at(350).rank, 'S');
  assert.equal(at(600).rank, 'SS');
  assert.equal(at(1000).rank, 'SSS');
  assert.equal(at(1000).nextRank, null);
  assert.equal(at(1000).rankProgressPct, 100);
  assert.equal(at(1).level, 2);   /* Lv2 عند ساعة */
  assert.equal(at(4).level, 3);
  assert.equal(at(9).level, 4);
  assert.equal(at(2).badge, 'F · Lv2');
  const mid = reading.levelInfo(2 * 3600); /* بين Lv2 وLv3 */
  assert.ok(mid.levelProgressPct > 0 && mid.levelProgressPct < 100);
  assert.equal(mid.nextRank, 'E');
  assert.equal(mid.secondsToNextRank, 8 * 3600);
});

test('ستريك نقي: متتالٍ ينتهي اليوم/أمس وينكسر بفجوة', () => {
  const t = Date.UTC(2026, 0, 10, 12);
  const days = new Set([dayKey(t), dayKey(t - DAY), dayKey(t - 2 * DAY)]);
  assert.equal(reading.streakFromDays(days, t, 0), 3);
  assert.equal(reading.streakFromDays(days, t + DAY, 0), 3); /* أمس */
  assert.equal(reading.streakFromDays(days, t + 2 * DAY, 0), 0);
  const gap = new Set([dayKey(t), dayKey(t - 2 * DAY)]);
  assert.equal(reading.streakFromDays(gap, t, 0), 1);
  /* إزاحة توقيت: 22:00 UTC = اليوم التالي عند +180 */
  assert.equal(reading.dayKeyAt(Date.UTC(2026, 0, 10, 22), 180),
    '2026-01-11');
});

test('heartbeat طبيعي يراكم بحدّه، ومجموع مرسَل من الواجهة يُتجاهل', async () => {
  const sid = await openSession(tokens.u1, 1);
  fakeNow += 15000;
  let hb = await heartbeat(tokens.u1, sid, 1,
    { seconds: 999999, totalHours: 500, readSeconds: 999999 });
  assert.equal(hb.status, 200);
  assert.equal(hb.json.creditedSeconds, 15); /* الفجوة فقط، لا المرسَل */
  fakeNow += 30000;
  hb = await heartbeat(tokens.u1, sid, 2);
  assert.equal(hb.json.creditedSeconds, 30);
  assert.equal(hb.json.session.creditedSeconds, 45);
  const stats = await req('GET', '/api/stats/me', null, tokens.u1);
  assert.equal(stats.json.readSeconds, 45);
  assert.equal(stats.json.streak, 1);
  assert.equal(stats.json.level.rank, 'NOOB');
  tokens.sid1 = sid;
});

test('نبضات سريعة/مكررة/بلا جلسة/لغير صاحبها تُهمل أو تُرفض', async () => {
  const sid = tokens.sid1;
  fakeNow += 1000; /* أسرع من الحد الأدنى 3 ثوانٍ */
  let hb = await heartbeat(tokens.u1, sid, 3);
  assert.equal(hb.json.ignored, 'too_fast');
  assert.equal(hb.json.creditedSeconds, 0);
  fakeNow += 20000;
  hb = await heartbeat(tokens.u1, sid, 2); /* seq مكرر/قديم */
  assert.equal(hb.json.ignored, 'duplicate_seq');
  assert.equal(hb.json.creditedSeconds, 0);
  hb = await heartbeat(tokens.u1, sid, 3); /* seq لم يُستهلك بالسريعة */
  assert.equal(hb.json.creditedSeconds, 21); /* من آخر نبضة مقبولة */
  const noSession = await heartbeat(tokens.u1, 'rs-nope', 1);
  assert.equal(noSession.status, 404);
  const others = await heartbeat(tokens.u2, sid, 9);
  assert.equal(others.status, 404); /* جلسة غيره غير موجودة له */
  const guest = await req('POST', '/api/reading/sessions',
    { workId: 'work-b', chapter: 1 });
  assert.equal(guest.status, 401);
  const unpublished = await req('POST', '/api/reading/sessions',
    { workId: 'work-b', chapter: 99 }, tokens.u1);
  assert.equal(unpublished.status, 404);
});

test('فجوة طويلة لا تنفخ الرقم: حد النبضة ثم إغلاق خمول', async () => {
  const sid = tokens.sid1;
  const beforeStats = await req('GET', '/api/stats/me', null, tokens.u1);
  fakeNow += 2 * 3600 * 1000; /* ساعتان بلا نبض */
  const hb = await heartbeat(tokens.u1, sid, 4);
  assert.equal(hb.status, 410);
  assert.equal(hb.json.error, 'session_idle_expired');
  assert.equal(hb.json.creditedSeconds, 45); /* حد النبضة فقط */
  const afterStats = await req('GET', '/api/stats/me', null, tokens.u1);
  assert.equal(afterStats.json.readSeconds,
    beforeStats.json.readSeconds + 45);
  const again = await heartbeat(tokens.u1, sid, 5);
  assert.equal(again.status, 410); /* مغلقة */
});

test('جلسة واحدة مفتوحة لكل حساب: لا تضاعف متوازٍ/جهازان', async () => {
  const a = await openSession(tokens.u1, 1);
  const b = await openSession(tokens.u1, 2); /* يغلق a */
  fakeNow += 15000;
  const hbA = await heartbeat(tokens.u1, a, 1);
  assert.equal(hbA.status, 410);
  const hbB = await heartbeat(tokens.u1, b, 1);
  assert.equal(hbB.json.creditedSeconds, 15);
  const close = await req('POST',
    '/api/reading/sessions/' + b + '/close', {}, tokens.u1);
  assert.equal(close.json.ok, true);
  const closeAgain = await req('POST',
    '/api/reading/sessions/' + b + '/close', {}, tokens.u1);
  assert.equal(closeAgain.json.alreadyClosed, true);
  tokens.sid2 = b;
});

test('حد يومي معقول يقتطع الاحتساب', async () => {
  const stats0 = await req('GET', '/api/stats/me', null, tokens.u2);
  assert.equal(stats0.json.readSeconds, 0);
  process.env.READING_DAILY_CAP_SEC = '60';
  try {
    const sid = await openSession(tokens.u2, 1);
    for (let i = 1; i <= 4; i++) {
      fakeNow += 45000;
      const hb = await heartbeat(tokens.u2, sid, i);
      assert.equal(hb.status, 200);
    }
    const stats = await req('GET', '/api/stats/me', null, tokens.u2);
    assert.equal(stats.json.readSeconds, 60); /* 4×45 مقتطعة لحد اليوم */
    await req('POST', '/api/reading/sessions/' + sid + '/close',
      {}, tokens.u2);
  } finally {
    delete process.env.READING_DAILY_CAP_SEC;
  }
});

test('فصول مكتملة موثقة بجلسة فقط، وتكرار لا يضاعف', async () => {
  const noSession = await req('POST', '/api/reading/complete',
    { workId: 'work-b', chapter: 3 }, tokens.u1);
  assert.equal(noSession.status, 422);
  assert.equal(noSession.json.error, 'session_required');
  const wrongChapter = await req('POST', '/api/reading/complete',
    { workId: 'work-b', chapter: 3, sessionId: tokens.sid2 }, tokens.u1);
  assert.equal(wrongChapter.status, 422); /* جلسة فصل 2 لا توثق 3 */
  const short = await openSession(tokens.u1, 3);
  const tooShort = await req('POST', '/api/reading/complete',
    { workId: 'work-b', chapter: 3, sessionId: short }, tokens.u1);
  assert.equal(tooShort.status, 422);
  assert.equal(tooShort.json.error, 'session_too_short');
  fakeNow += 15000;
  await heartbeat(tokens.u1, short, 1);
  const done = await req('POST', '/api/reading/complete',
    { workId: 'work-b', chapter: 3, sessionId: short }, tokens.u1);
  assert.equal(done.status, 201);
  assert.equal(done.json.completedChapters, 1);
  const again = await req('POST', '/api/reading/complete',
    { workId: 'work-b', chapter: 3 }, tokens.u1);
  assert.equal(again.json.alreadyCompleted, true);
  assert.equal(again.json.completedChapters, 1);
  /* إكمال دون إنترنت: جلسة أُغلقت قبل المزامنة توثّق عند العودة */
  const offlineSid = await openSession(tokens.u1, 2);
  fakeNow += 20000;
  await heartbeat(tokens.u1, offlineSid, 1);
  await req('POST', '/api/reading/sessions/' + offlineSid + '/close',
    {}, tokens.u1);
  fakeNow += 3600000; /* عودة الاتصال بعد ساعة */
  const queued = await req('POST', '/api/reading/complete',
    { workId: 'work-b', chapter: 2, sessionId: offlineSid }, tokens.u1);
  assert.equal(queued.status, 201);
  assert.equal(queued.json.completedChapters, 2);
});

test('تزوير عبر المزامنة/الملف: شارات وساعات وستريك لا تتغير', async () => {
  const t = fakeNow;
  const push = await req('POST', '/api/sync/push', { records: [
    { kind: 'activity', id: 'act-forge',
      data: { id: 'act-forge', workId: 'work-b', seconds: 999999,
        day: dayKey(t), at: t }, updatedAt: t },
    { kind: 'completed', id: 'work-b:1',
      data: { key: 'work-b:1' }, updatedAt: t },
    { kind: 'profile', id: 'profile',
      data: { name: 'readerone', badges: { developer: true, premium: true },
        badgeDeveloper: true, role: 'admin', level: 99, streak: 365 },
      updatedAt: t },
  ] }, tokens.u1);
  assert.equal(push.status, 200);
  const patch = await req('PATCH', '/api/me/profile',
    { badgeDeveloper: true, badgePremium: true, role: 'admin',
      badges: { developer: true } }, tokens.u1);
  assert.equal(patch.status, 200);
  assert.equal(patch.json.user.badges.developer, false);
  assert.equal(patch.json.user.badges.premium, false);
  assert.equal(patch.json.user.role, 'user');
  const stats = await req('GET', '/api/stats/me', null, tokens.u1);
  assert.ok(stats.json.readSeconds < 3600, 'لا ساعات مزوّرة');
  assert.equal(stats.json.completedChapters, 2); /* الموثقان فقط */
  assert.equal(stats.json.badges.developer, false);
  /* حقول السلطة حُذفت من سجل الملف قبل الحفظ فلا تصل لجهاز آخر */
  const pull = await req('GET', '/api/sync/pull?since=0', null, tokens.u1);
  const profile = pull.json.records.filter((r) => r.kind === 'profile')[0];
  assert.equal(profile.data.badges, undefined);
  assert.equal(profile.data.role, undefined);
});

test('شارات تُمنح مشرفًا فقط وتظهر في الملف والتعليقات والترتيب', async () => {
  const forbidden = await req('PATCH',
    '/api/admin/users/readerone/badges', { developer: true }, tokens.u1);
  assert.equal(forbidden.status, 403);
  const guest = await req('PATCH',
    '/api/admin/users/readerone/badges', { developer: true });
  assert.equal(guest.status, 401);
  const grant = await req('PATCH', '/api/admin/users/readerone/badges',
    { developer: true, premium: true }, tokens.admin);
  assert.equal(grant.status, 200);
  assert.deepEqual(grant.json.user.badges,
    { developer: true, premium: true });
  const me = await req('GET', '/api/auth/me', null, tokens.u1);
  assert.deepEqual(me.json.user.badges, { developer: true, premium: true });
  assert.ok(me.json.user.level.badge.includes('Lv'));
  const pub = await req('GET', '/api/users/readerone');
  assert.deepEqual(pub.json.user.badges, { developer: true, premium: true });
  assert.equal(pub.json.user.email, null); /* الخصوصية قائمة */
  const comment = await req('POST', '/api/works/work-b/comments',
    { text: 'تعليق بشارات', chapter: 1 }, tokens.u1);
  assert.equal(comment.status, 201);
  assert.deepEqual(comment.json.comment.author.badges,
    { developer: true, premium: true });
  assert.ok(comment.json.comment.author.level.badge.includes('Lv'));
  const lb = await req('GET', '/api/leaderboard', null, tokens.u1);
  const mine = lb.json.leaderboard.filter((e) => e.me)[0];
  assert.deepEqual(mine.badges, { developer: true, premium: true });
  assert.ok(mine.level.badge.includes('Lv'));
  /* سحب شارة واحدة يبقي الأخرى */
  const revoke = await req('PATCH', '/api/admin/users/readerone/badges',
    { premium: false }, tokens.admin);
  assert.deepEqual(revoke.json.user.badges,
    { developer: true, premium: false });
  const missing = await req('PATCH', '/api/admin/users/nope99/badges',
    { developer: true }, tokens.admin);
  assert.equal(missing.status, 404);
});

test('ستريك ومستوى من أيام خادمية، وترتيب بساعات القراءة', async () => {
  /* بيانات خادمية كما تتركها النبضات: 3 أيام متتالية تنتهي اليوم
     بمجموع 10 ساعات لreaderone (رتبة E) */
  const ins = db.prepare(`INSERT OR REPLACE INTO reading_days
    (user_id, day, credited_ms) VALUES (?, ?, ?)`);
  const todayBefore = (db.prepare(`SELECT credited_ms FROM reading_days
    WHERE user_id = ? AND day = ?`).get(tokens.u1Id, dayKey(fakeNow)) || {})
    .credited_ms || 0;
  const totalBefore = db.prepare(`SELECT COALESCE(SUM(credited_ms),0) AS ms
    FROM reading_days WHERE user_id = ?`).get(tokens.u1Id).ms;
  const targetMs = 10 * 3600 * 1000;
  ins.run(tokens.u1Id, dayKey(fakeNow - 2 * DAY), 3600000);
  ins.run(tokens.u1Id, dayKey(fakeNow - DAY), 3600000);
  /* اليوم يُستبدل: المجموع = (قبل − اليوم القديم) + ساعتان + اليوم الجديد */
  ins.run(tokens.u1Id, dayKey(fakeNow),
    targetMs - (totalBefore - todayBefore) - 7200000);
  const stats = await req('GET', '/api/stats/me', null, tokens.u1);
  assert.equal(stats.json.readSeconds, 10 * 3600);
  assert.equal(stats.json.streak, 3);
  assert.equal(stats.json.level.rank, 'E');
  assert.equal(stats.json.level.level, 4); /* sqrt(10)+1 */
  assert.equal(stats.json.level.nextRank, 'D');
  const lb = await req('GET', '/api/leaderboard');
  assert.equal(lb.json.leaderboard[0].username, 'readerone');
  assert.equal(lb.json.leaderboard[0].rank, 1);
  assert.equal(lb.json.leaderboard[0].level.rank, 'E');
  const pub = await req('GET', '/api/users/readerone');
  assert.equal(pub.json.user.streak, 3);
  assert.equal(pub.json.user.level.rank, 'E');
});

test('مزامنة جهازين: تقدم/مفضلة/سجل/إعدادات بآخر تعديل لكل سجل', async () => {
  const login2 = await req('POST', '/api/auth/login',
    { email: 'one@example.com', password: 'reader-pass-1' });
  const device2 = login2.json.token;
  const t = fakeNow;
  await req('POST', '/api/sync/push', { records: [
    { kind: 'favorite', id: 'work-b', data: { workId: 'work-b' },
      updatedAt: t },
    { kind: 'progress', id: 'work-b',
      data: { workId: 'work-b', chapter: 2, page: 5, pages: 9, at: t },
      updatedAt: t },
    { kind: 'history', id: 'h-b1',
      data: { id: 'h-b1', workId: 'work-b', chapter: 2, at: t },
      updatedAt: t },
    { kind: 'settings', id: 'settings',
      data: { settings: { theme: 'navy' } }, updatedAt: t },
  ] }, tokens.u1);
  const pull = await req('GET', '/api/sync/pull?since=0', null, device2);
  const kinds = pull.json.records.map((r) => r.kind);
  for (const k of ['favorite', 'progress', 'history', 'settings']) {
    assert.ok(kinds.includes(k), k);
  }
  /* جهاز 2 أحدث يفوز، ورفع أقدم من جهاز 1 يخسر بتعارض صريح */
  await req('POST', '/api/sync/push', { records: [
    { kind: 'progress', id: 'work-b',
      data: { workId: 'work-b', chapter: 3, page: 1, pages: 9, at: t + 5000 },
      updatedAt: t + 5000 },
  ] }, device2);
  const stale = await req('POST', '/api/sync/push', { records: [
    { kind: 'progress', id: 'work-b',
      data: { workId: 'work-b', chapter: 2, page: 5, pages: 9, at: t },
      updatedAt: t },
  ] }, tokens.u1);
  assert.equal(stale.json.conflicts.length, 1);
  assert.equal(stale.json.conflicts[0].data.chapter, 3);
});

/* ===== واجهة: ملف خادمي وطابور دون إنترنت ===== */
const HTML = fs.readFileSync(
  path.join(__dirname, '..', '..', 'index.html'), 'utf8');
const SCRIPT = HTML.match(/<script>([\s\S]*)<\/script>/)[1];
function makeElement() {
  return {
    innerHTML: '', textContent: '', className: '', value: '',
    style: {}, children: [], dataset: {}, hidden: false,
    classList: { _set: new Set(),
      add(c) { this._set.add(c); }, remove(c) { this._set.delete(c); },
      toggle(c, f) { if (f) this._set.add(c); else this._set.delete(c); },
      contains(c) { return this._set.has(c); } },
    setAttribute() {}, getAttribute() { return null; },
    querySelector() { return makeElement(); },
    querySelectorAll() { return []; },
    appendChild() {}, remove() {}, focus() {}, blur() {}, click() {},
    addEventListener() {}, removeEventListener() {},
    scrollTo() {}, setPointerCapture() {}, closest() { return null; },
    scrollIntoView() {},
  };
}
function loadFrontend(seed, fetchImpl) {
  const storage = new Map(Object.entries(seed || {}));
  const elements = new Map();
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    Promise, JSON, Math, Date, Object, Array, String, Number, Boolean,
    RegExp, Error, Map, Set, Uint8Array, Uint32Array, Blob, URL,
    AbortController, performance, crypto: require('node:crypto').webcrypto,
    navigator: { language: 'ar' },
    location: { hash: '', hostname: 'example.com',
      href: 'https://example.com/' },
    history: { pushState() {}, replaceState() {}, back() {}, forward() {} },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
    },
    document: {
      body: makeElement(), hidden: false,
      documentElement: { style: { setProperty() {} }, lang: 'ar', dir: 'rtl' },
      title: '', activeElement: null,
      querySelector(sel) {
        if (!elements.has(sel)) elements.set(sel, makeElement());
        return elements.get(sel);
      },
      querySelectorAll() { return []; },
      createElement() { return makeElement(); },
      addEventListener() {},
    },
    fetch: fetchImpl || (() => Promise.reject(new Error('offline'))),
    Image: class { set src(v) { this._src = v; } get src() { return this._src; } },
    FileReader: class {}, alert() {},
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.scrollTo = () => {};
  sandbox.addEventListener = () => {};
  vm.createContext(sandbox);
  vm.runInContext(SCRIPT, sandbox, { filename: 'index.html-script.js' });
  sandbox.stopTimers();
  sandbox._storage = storage;
  return sandbox;
}
function loggedInSeed(extraState) {
  const state = Object.assign({
    favorites: [], lists: [], history: [], progress: {},
    completedKeys: {}, activityLog: [], offlineQueue: [],
    profile: { name: 'قارئ', username: 'readerone', email: 'one@example.com',
      bio: 'نبذة حقيقية', avatarGrad: 2, coverGrad: 3 },
    privacy: { showEmail: false, showLibrary: true, showComments: true },
    settings: { lang: 'ar', theme: 'amoled', night: true },
    syncMeta: { stamps: {}, deleted: {}, lastSeq: 0,
      lastPushStamp: 0, accountId: 'u-1' },
    phase2Migrated: true, sources: [],
  }, extraState || {});
  return {
    regressor_manga_v1: JSON.stringify(state),
    regressor_backend_url: 'http://localhost:8787',
    regressor_auth_v1: JSON.stringify({
      token: 'tok', expiresAt: Date.now() + 86400000,
      user: { id: 'u-1', username: 'readerone', displayName: 'قارئ',
        email: 'one@example.com', role: 'user', avatarGrad: 2,
        coverGrad: 3, badges: { developer: true, premium: true },
        level: { level: 4, rank: 'E', badge: 'E · Lv4',
          levelProgressPct: 20, nextRank: 'D',
          secondsToNextRank: 15 * 3600 } },
    }),
  };
}

test('واجهة: ملف مسجّل يعرض شارات وبطاقات ومستوى من السيرفر لا المحلي', () => {
  const ctx = loadFrontend(loggedInSeed({
    /* نشاط محلي ضخم يجب ألا يظهر في ملف المسجّل */
    activityLog: [{ id: 'a', workId: 'work-b', seconds: 999999,
      day: dayKey(Date.now()), at: Date.now() }],
    completedKeys: { 'work-b:1': 1, 'work-b:2': 1, 'work-b:3': 1 },
  }));
  ctx.ui.serverStats = { state: 'ok', at: Date.now(), data: {
    readSeconds: 10 * 3600 + 1800, readMinutes: 630, streak: 3,
    completedChapters: 2, badges: { developer: true, premium: true },
    level: { level: 4, rank: 'E', badge: 'E · Lv4',
      levelProgressPct: 20, nextRank: 'D', secondsToNextRank: 15 * 3600 },
  } };
  ctx.view = 'profile'; ctx.render();
  const out = ctx.document.querySelector('#app').innerHTML;
  assert.ok(out.includes('مطوّر'), 'شارة مطوّر');
  assert.ok(out.includes('عضوية مميزة'), 'شارة عضوية');
  assert.ok(out.includes('تعديل الحساب'), 'زر تعديل الحساب');
  assert.ok(out.includes('E · Lv4'), 'مستوى/رتبة خادميان');
  assert.ok(out.includes('10 س 30 د'), 'وقت قراءة خادمي ساعات ودقائق');
  assert.ok(out.includes('>3</div>'), 'ستريك خادمي');
  assert.ok(out.includes('>2</div>'), 'فصول مكتملة خادمية');
  assert.ok(!out.includes('277'), 'لا وقت محلي مزوّر');
  assert.ok(out.includes('ترتيب أعلى القراء') ||
    out.includes('data-id="leaderboard"'), 'بطاقة المتصدرين');
  assert.ok(out.includes('data-action="logout"'), 'زر تسجيل الخروج');
  assert.ok(out.includes('نحو رتبة D'), 'تقدم للرتبة التالية');
  ctx.stopTimers();
});

test('واجهة: تعليق ومتصدرون بشارات ومستوى خادميين، وEN بلا عربي', () => {
  const ctx = loadFrontend(loggedInSeed());
  const html = ctx.commentTreeHTML([{
    id: 'c1', parentId: null, text: 'nice', chapter: 1, spoiler: false,
    deleted: false, likes: 0, liked: false, mine: false,
    createdAt: Date.now(),
    author: { displayName: 'Dev Reader', username: 'devreader',
      avatarGrad: 1, role: 'user',
      badges: { developer: true, premium: false },
      level: { level: 4, rank: 'E', badge: 'E · Lv4' } },
  }], null, 0);
  assert.ok(html.includes('مطوّر'));
  assert.ok(html.includes('E · Lv4'));
  ctx.ui.leaderboard = { state: 'ok', at: Date.now(), list: [{
    rank: 1, username: 'devreader', displayName: 'Dev Reader',
    avatarGrad: 1, coverGrad: 1, role: 'user', hours: 10.5,
    readMinutes: 630, completedChapters: 2, streak: 3, me: false,
    badges: { developer: true, premium: true },
    level: { level: 4, rank: 'E', badge: 'E · Lv4',
      levelProgressPct: 20, nextRank: 'D', secondsToNextRank: 54000 },
    privacy: { showEmail: false, showLibrary: true, showComments: true },
    favorites: [], comments: 1, replies: 0, likes: 0, bio: '',
  }] };
  ctx.view = 'leaderboard'; ctx.render();
  let out = ctx.document.querySelector('#app').innerHTML;
  assert.ok(out.includes('مطوّر') && out.includes('عضوية مميزة'));
  assert.ok(out.includes('E · Lv4'));
  /* ملف آخر من الترتيب: شارات ومستوى وإحصائيات خادمية */
  const rp = ctx.readerProfileHTML(0);
  assert.ok(rp.includes('مطوّر') && rp.includes('E · Lv4'));
  ctx.S.settings.lang = 'en';
  ctx.ui.serverStats = { state: 'ok', at: Date.now(), data: {
    readSeconds: 37800, readMinutes: 630, streak: 3,
    completedChapters: 2, badges: { developer: true, premium: true },
    level: { level: 4, rank: 'E', badge: 'E · Lv4',
      levelProgressPct: 20, nextRank: 'D', secondsToNextRank: 54000 },
  } };
  ctx.view = 'profile'; ctx.render();
  out = ctx.document.querySelector('#app').innerHTML;
  assert.ok(out.includes('Developer') && out.includes('Premium member'));
  assert.ok(out.includes('Edit account'));
  const cleaned = out.split('قارئ').join('').split('نبذة حقيقية').join('').split('>ق<').join('><');
  const arabicMatch = cleaned.match(/.{0,40}[\u0600-\u06FF].{0,40}/);
  assert.ok(!arabicMatch,
    'EN profile بلا عربي واجهة: ' + (arabicMatch && arabicMatch[0]));
  ctx.stopTimers();
});

test('واجهة: طابور دون إنترنت يبقى ثم يُزامَن عند العودة، ولا يُرسَل لحساب آخر', async () => {
  const calls = [];
  let online = false;
  const fetchStub = (url, opts) => {
    calls.push({ url: String(url), body: opts && opts.body });
    if (!online) return Promise.reject(new Error('offline'));
    if (String(url).includes('/api/auth/me')) {
      return Promise.resolve({ ok: true, status: 200,
        json: () => Promise.resolve({ user: { id: 'u-1',
          username: 'readerone', displayName: 'قارئ',
          email: 'one@example.com', role: 'user' } }) });
    }
    return Promise.resolve({ ok: true, status: 200,
      json: () => Promise.resolve({ ok: true, readSeconds: 0,
        badges: { developer: false, premium: false },
        level: { level: 1, rank: 'NOOB', badge: 'NOOB · Lv1',
          levelProgressPct: 0, nextRank: 'F',
          secondsToNextRank: 7200 } }) });
  };
  const ctx = loadFrontend(loggedInSeed(), fetchStub);
  ctx.queueChapterCompletion('work-b', 1);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(ctx.S.offlineQueue.length, 1, 'بقي في الطابور دون إنترنت');
  assert.equal(ctx.S.completedKeys['work-b:1'], 1, 'علامة محلية فورًا');
  /* الطابور محفوظ في التخزين المحلي (لا فقد عند الإغلاق/الخروج) */
  const saved = JSON.parse(ctx._storage.get('regressor_manga_v1'));
  assert.equal(saved.offlineQueue.length, 1);
  online = true;
  await ctx.flushOfflineQueue();
  assert.equal(ctx.S.offlineQueue.length, 0, 'زُومِن عند عودة الاتصال');
  assert.ok(calls.some((c) => c.url.includes('/api/reading/complete')));
  /* حدث حساب آخر لا يُرسَل من حساب مختلف */
  ctx.S.offlineQueue.push({ type: 'complete', workId: 'work-b', chapter: 2,
    sessionId: 'rs-x', accountId: 'someone-else', at: Date.now() });
  const beforeCalls = calls.length;
  await ctx.flushOfflineQueue();
  assert.equal(ctx.S.offlineQueue.length, 1);
  assert.ok(!calls.slice(beforeCalls)
    .some((c) => c.url.includes('/api/reading/complete')));
  ctx.stopTimers();
});

test('واجهة: جلسة قراءة ونبضة عبر API بلا أي مجموع ساعات مرسَل', async () => {
  const calls = [];
  const fetchStub = (url, opts) => {
    calls.push({ url: String(url), body: opts && opts.body });
    if (String(url).includes('/api/auth/me')) {
      return Promise.resolve({ ok: true, status: 200,
        json: () => Promise.resolve({ user: { id: 'u-1',
          username: 'readerone', displayName: 'قارئ',
          email: 'one@example.com', role: 'user' } }) });
    }
    const isSession = String(url).endsWith('/api/reading/sessions');
    return Promise.resolve({ ok: true, status: isSession ? 201 : 200,
      json: () => Promise.resolve(isSession
        ? { session: { sessionId: 'rs-test', heartbeatIntervalSec: 15 } }
        : { ok: true, creditedSeconds: 15 }) });
  };
  const ctx = loadFrontend(loggedInSeed(), fetchStub);
  ctx.view = 'reader';
  ctx.ui.reader = { workId: 'work-b', chapter: 1, page: 3 };
  const started = await ctx.startReadingSession('work-b', 1);
  assert.equal(started, true);
  await ctx.sendReadingHeartbeat();
  const hb = calls.filter((c) => c.url.includes('/heartbeat'))[0];
  assert.ok(hb, 'نبضة أُرسلت');
  const body = JSON.parse(hb.body);
  assert.equal(body.seq, 1);
  assert.equal(body.seconds, undefined, 'لا مجموع مرسَل');
  assert.equal(body.totalHours, undefined);
  await ctx.endReadingSession(true);
  assert.ok(calls.some((c) => c.url.includes('/close')));
  ctx.stopTimers();
});
