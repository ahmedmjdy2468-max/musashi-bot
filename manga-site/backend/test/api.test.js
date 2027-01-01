'use strict';
/* اختبارات HTTP حقيقية للباكند (المرحلة 2) — قاعدة مؤقتة ومنفذ عشوائي.
 * التشغيل: npm test   (من مجلد backend) */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.BANNED_WORDS = 'كلمةمحظورة,bannedword';
process.env.COMMENT_RATE_PER_MIN = '3';
process.env.ADMIN_EMAIL = 'admin@example.com';
delete process.env.SMTP_HOST;
process.env.NODE_ENV = 'test';

const { createApp } = require('../app');

let server, base, tmpDir;
const tokens = {};
/* ساعة خادمية محقونة (المرحلة ب): منتصف نهار UTC اليوم حتى لا
   تعبر نبضات الاختبار حدّ اليوم، وتتقدم يدويًا بين النبضات */
const _today = new Date();
let fakeNow = Date.UTC(_today.getUTCFullYear(), _today.getUTCMonth(),
  _today.getUTCDate(), 12, 0, 0);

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

before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manga-backend-test-'));
  const app = createApp({ dbPath: path.join(tmpDir, 'test.db'),
    now: () => fakeNow });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('المصادر والصحة ما زالت تعمل (توافق مرحلة 1)', async () => {
  const list = await req('GET', '/api/sources');
  assert.equal(list.status, 200);
  assert.equal(list.json.sources.length, 12); /* التسعة + كتالوج + MangaDex + مصدر المالك */
  const ownerSrc = list.json.sources.filter((x) => x.id === 'owner')[0];
  assert.equal(ownerSrc.available, false);
  assert.equal(ownerSrc.keyConfigured, false);
  assert.equal(ownerSrc.keyConfigured, false);
  assert.ok(!JSON.stringify(list.json).includes('owner-secret'));
  const catalogSrc = list.json.sources.filter((x) => x.id === 'catalog')[0];
  assert.equal(catalogSrc.licensed, true);
  const health = await req('GET', '/api/sources/hijala/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.ok, false); /* بلا رابط: حالة صادقة */
  const unknown = await req('GET', '/api/sources/nope/health');
  assert.equal(unknown.status, 404);
  const root = await req('GET', '/');
  assert.equal(root.json.ok, true);
  const spec = await req('GET', '/api/openapi.json');
  assert.equal(spec.status, 200);
  assert.ok(spec.json.paths['/api/auth/register']);
  assert.ok(spec.json.paths['/api/catalog/works']);
  assert.ok(spec.json.paths['/api/admin/catalog/works']);
  assert.ok(spec.json.paths['/api/search']);
  assert.ok(spec.json.paths['/api/library']);
  assert.ok(spec.json.paths['/api/reader/works/{id}']);
});

test('ترتيب وتوصيات فارغة قبل أي بيانات حقيقية', async () => {
  const lb = await req('GET', '/api/leaderboard');
  assert.deepEqual(lb.json.leaderboard, []);
  const recs = await req('GET', '/api/recommendations');
  assert.deepEqual(recs.json.recommendations, []);
  const comments = await req('GET', '/api/works/hunter/comments');
  assert.deepEqual(comments.json.comments, []);
  assert.equal(comments.json.counts.all, 0);
});

test('تسجيل + تفرّد اسم مستخدم وبريد + مشرف ADMIN_EMAIL', async () => {
  const check = await req('GET', '/api/usernames/reader1/check');
  assert.equal(check.json.available, true);
  const reserved = await req('GET', '/api/usernames/admin/check');
  assert.equal(reserved.json.available, false);
  const invalid = await req('GET', '/api/usernames/ab/check');
  assert.equal(invalid.status, 400);

  const admin = await req('POST', '/api/auth/register', {
    email: 'admin@example.com', username: 'siteadmin',
    password: 'admin-pass-123', displayName: 'المشرف',
    gender: 'male', birth: '1990-01-01',
  });
  assert.equal(admin.status, 201);
  assert.equal(admin.json.user.role, 'admin');
  assert.equal(admin.json.verificationRequired, true);
  assert.equal(admin.json.token, undefined); /* لا جلسة قبل تفعيل البريد */
  const adminVerified = await req('POST', '/api/auth/verify-email',
    { email: 'admin@example.com', code: admin.json.devCode });
  assert.equal(adminVerified.status, 200);
  tokens.admin = adminVerified.json.token;

  const u1 = await req('POST', '/api/auth/register', {
    email: 'reader1@example.com', username: 'reader1',
    password: 'reader-pass-1', displayName: 'قارئ أول',
    gender: 'male', birth: '2000-05-05',
  });
  assert.equal(u1.status, 201);
  assert.equal(u1.json.user.role, 'user');
  const u1Verified = await req('POST', '/api/auth/verify-email',
    { email: 'reader1@example.com', code: u1.json.devCode });
  assert.equal(u1Verified.status, 200);
  tokens.u1 = u1Verified.json.token;

  const dupUser = await req('POST', '/api/auth/register', {
    email: 'other@example.com', username: 'Reader1', password: 'whatever-123', gender: 'female', birth: '2001-01-01',
  });
  assert.equal(dupUser.status, 409);
  assert.equal(dupUser.json.error, 'username_taken');
  const dupEmail = await req('POST', '/api/auth/register', {
    email: 'reader1@example.com', username: 'readerx', password: 'whatever-123', gender: 'female', birth: '2001-01-01',
  });
  assert.equal(dupEmail.status, 409);
  const weak = await req('POST', '/api/auth/register', {
    email: 'weak@example.com', username: 'weakuser', password: 'short', gender: 'male', birth: '2001-01-01',
  });
  assert.equal(weak.status, 400);

  const taken = await req('GET', '/api/usernames/reader1/check');
  assert.equal(taken.json.available, false);
  /* حجز الأسماء بمصادقة موثّقة ولاسم صاحب الحساب فقط:
     بلا جلسة 401، ولاسم غيرك 403، ولاسمك تأكيد ملكية */
  const claimAnon = await req('POST', '/api/usernames/claim',
    { username: 'free_name1', ownerId: 'owner-1234' });
  assert.equal(claimAnon.status, 401);
  const claimOther = await req('POST', '/api/usernames/claim',
    { username: 'free_name1' }, tokens.u1);
  assert.equal(claimOther.status, 403);
  const claimOwn = await req('POST', '/api/usernames/claim',
    { username: 'reader1' }, tokens.u1);
  assert.equal(claimOwn.status, 200);
  assert.equal(claimOwn.json.alreadyYours, true);
  const stillFree = await req('GET', '/api/usernames/free_name1/check');
  assert.equal(stillFree.json.available, true, 'لم يُحجز اسم الغير');
});

test('دخول خاطئ/صحيح + me + خروج حقيقي يلغي الجلسة', async () => {
  const bad = await req('POST', '/api/auth/login',
    { email: 'reader1@example.com', password: 'wrong-pass' });
  assert.equal(bad.status, 401);
  const good = await req('POST', '/api/auth/login',
    { email: 'reader1', password: 'reader-pass-1' });
  assert.equal(good.status, 200);
  const me = await req('GET', '/api/auth/me', null, good.json.token);
  assert.equal(me.json.user.username, 'reader1');
  const out = await req('POST', '/api/auth/logout', {}, good.json.token);
  assert.equal(out.status, 200);
  const afterOut = await req('GET', '/api/auth/me', null, good.json.token);
  assert.equal(afterOut.status, 401); /* الرمز نفسه لم يعد يعمل */
  /* جلسة التسجيل الأولى ما زالت صالحة */
  const me2 = await req('GET', '/api/auth/me', null, tokens.u1);
  assert.equal(me2.status, 200);
});

test('استعادة كلمة مرور: رمز مهشّم منتهٍ، استعمال واحد، إلغاء جلسات', async () => {
  const forgot = await req('POST', '/api/auth/forgot', { email: 'reader1@example.com' });
  assert.equal(forgot.status, 200);
  assert.ok(forgot.json.devToken, 'devToken في التطوير بلا SMTP');
  const ghost = await req('POST', '/api/auth/forgot', { email: 'ghost@example.com' });
  assert.equal(ghost.status, 200);
  assert.equal(ghost.json.devToken, undefined);

  const badReset = await req('POST', '/api/auth/reset',
    { token: 'r-nope.deadbeef', newPassword: 'new-pass-123' });
  assert.equal(badReset.status, 400);

  const reset = await req('POST', '/api/auth/reset',
    { token: forgot.json.devToken, newPassword: 'new-pass-123' });
  assert.equal(reset.status, 200);
  const reuse = await req('POST', '/api/auth/reset',
    { token: forgot.json.devToken, newPassword: 'another-123' });
  assert.equal(reuse.status, 400); /* استعمال واحد */
  const oldSession = await req('GET', '/api/auth/me', null, tokens.u1);
  assert.equal(oldSession.status, 401); /* أُلغيت كل الجلسات */
  const oldPass = await req('POST', '/api/auth/login',
    { email: 'reader1@example.com', password: 'reader-pass-1' });
  assert.equal(oldPass.status, 401);
  const newPass = await req('POST', '/api/auth/login',
    { email: 'reader1@example.com', password: 'new-pass-123' });
  assert.equal(newPass.status, 200);
  tokens.u1 = newPass.json.token;
});

test('مزامنة رفع/جلب من جهازين وآخر تحديث يفوز', async () => {
  const t0 = Date.now() - 100000;
  /* جهاز 1 يرفع مفضلة وتقدمًا وإعدادات ونشاطًا */
  const push1 = await req('POST', '/api/sync/push', {
    records: [
      { kind: 'favorite', id: 'hunter', data: { workId: 'hunter', at: t0 }, updatedAt: t0 },
      { kind: 'progress', id: 'hunter', data: { workId: 'hunter', chapter: 10, page: 3, pages: 9, at: t0 }, updatedAt: t0 },
      { kind: 'settings', id: 'settings', data: { settings: { theme: 'navy' } }, updatedAt: t0 },
      { kind: 'activity', id: 'act-1', data: { id: 'act-1', workId: 'hunter', seconds: 1800, day: new Date().toISOString().slice(0, 10), at: t0 }, updatedAt: t0 },
      { kind: 'completed', id: 'hunter:10', data: { key: 'hunter:10', at: t0 }, updatedAt: t0 },
      { kind: 'list', id: 'l-test', data: { id: 'l-test', name: 'قائمتي', items: ['hunter'] }, updatedAt: t0 },
      { kind: 'history', id: 'h-1', data: { id: 'h-1', workId: 'hunter', chapter: 10, at: t0 }, updatedAt: t0 },
    ],
  }, tokens.u1);
  assert.equal(push1.status, 200);
  assert.equal(push1.json.applied.length, 7);

  /* جهاز 2 (نفس الحساب) يجلب */
  const login2 = await req('POST', '/api/auth/login',
    { email: 'reader1@example.com', password: 'new-pass-123' });
  tokens.device2 = login2.json.token;
  const pull = await req('GET', '/api/sync/pull?since=0', null, tokens.device2);
  assert.equal(pull.json.records.length, 7);

  /* جهاز 2 يحدّث التقدم أحدث، ثم جهاز 1 يحاول رفع نسخة أقدم فتخسر */
  const t1 = t0 + 50000;
  await req('POST', '/api/sync/push', {
    records: [{ kind: 'progress', id: 'hunter', data: { workId: 'hunter', chapter: 12, page: 1, pages: 9, at: t1 }, updatedAt: t1 }],
  }, tokens.device2);
  const stale = await req('POST', '/api/sync/push', {
    records: [{ kind: 'progress', id: 'hunter', data: { workId: 'hunter', chapter: 10, page: 3, pages: 9, at: t0 }, updatedAt: t0 }],
  }, tokens.u1);
  assert.equal(stale.json.conflicts.length, 1);
  assert.equal(stale.json.conflicts[0].data.chapter, 12);

  /* حذف مفضلة (tombstone) ينتقل للجهاز الآخر */
  await req('POST', '/api/sync/push', {
    records: [{ kind: 'favorite', id: 'hunter', data: { workId: 'hunter' }, updatedAt: t1 + 1000, deleted: true }],
  }, tokens.device2);
  const pull2 = await req('GET', '/api/sync/pull?since=' + pull.json.seq, null, tokens.u1);
  assert.ok(pull2.json.records.some((r) => r.kind === 'favorite' && r.deleted));

  const unauth = await req('GET', '/api/sync/pull?since=0');
  assert.equal(unauth.status, 401);
});

test('ترتيب وإحصائيات من نبضات خادمية (لا من سجلات مزامنة)', async () => {
  /* سجلّا activity/completed المُزامَنان في الاختبار السابق حالة
     جهاز فقط: لا يصنعان ساعات ولا إكمالًا رسميًا (المرحلة ب) */
  const before = await req('GET', '/api/stats/me', null, tokens.u1);
  assert.equal(before.json.readMinutes, 0);
  assert.equal(before.json.completedChapters, 0);
  /* عمل وفصل منشوران ثم جلسة قراءة: 40 نبضة × 45 ثانية = 30 دقيقة
     يحتسبها السيرفر بطوابعه، وإكمال موثق بنفس الجلسة */
  const work = await req('POST', '/api/admin/catalog/works',
    { id: 'hunter', title: 'Hunter', genres: ['Action'] }, tokens.admin);
  assert.equal(work.status, 201);
  const ch = await req('POST', '/api/admin/catalog/works/hunter/chapters',
    { number: 10, pages: [{ url: 'https://example.com/p1.jpg' }] },
    tokens.admin);
  assert.equal(ch.status, 201);
  const session = await req('POST', '/api/reading/sessions',
    { workId: 'hunter', chapter: 10 }, tokens.u1);
  assert.equal(session.status, 201);
  const sid = session.json.session.sessionId;
  for (let i = 1; i <= 40; i++) {
    fakeNow += 45000;
    const hb = await req('POST',
      '/api/reading/sessions/' + sid + '/heartbeat', { seq: i }, tokens.u1);
    assert.equal(hb.json.creditedSeconds, 45);
  }
  const done = await req('POST', '/api/reading/complete',
    { workId: 'hunter', chapter: 10, sessionId: sid }, tokens.u1);
  assert.equal(done.status, 201);
  const lb = await req('GET', '/api/leaderboard', null, tokens.u1);
  assert.equal(lb.json.leaderboard.length, 1); /* المشرف بلا نشاط لا يظهر */
  assert.equal(lb.json.leaderboard[0].username, 'reader1');
  assert.equal(lb.json.leaderboard[0].readMinutes, 30);
  assert.equal(lb.json.leaderboard[0].completedChapters, 1);
  assert.equal(lb.json.leaderboard[0].streak, 1);
  assert.equal(lb.json.leaderboard[0].me, true);
  const stats = await req('GET', '/api/stats/me', null, tokens.u1);
  assert.equal(stats.json.readMinutes, 30);
  assert.equal(stats.json.todayMinutes, 30);
  assert.equal(stats.json.streak, 1);
  const pub = await req('GET', '/api/users/reader1');
  assert.equal(pub.json.user.readMinutes, 30);
  assert.equal(pub.json.user.email, null); /* الخصوصية: البريد مخفي افتراضيًا */
});

test('تعليق+رد+إعجاب+إبلاغ+حذف+سبويلر+كلمة محظورة+حد معدل', async () => {
  const u2 = await req('POST', '/api/auth/register', {
    email: 'reader2@example.com', username: 'reader2',
    password: 'reader-pass-2', displayName: 'قارئة ثانية',
    gender: 'female', birth: '2002-02-02',
  });
  const u2Verified = await req('POST', '/api/auth/verify-email',
    { email: 'reader2@example.com', code: u2.json.devCode });
  assert.equal(u2Verified.status, 200);
  tokens.u2 = u2Verified.json.token;

  const guest = await req('POST', '/api/works/hunter/comments', { text: 'مرحبًا' });
  assert.equal(guest.status, 401);

  const banned = await req('POST', '/api/works/hunter/comments',
    { text: 'فيه كلمةمحظورة هنا' }, tokens.u1);
  assert.equal(banned.status, 400);
  assert.equal(banned.json.error, 'banned_word');

  const c1 = await req('POST', '/api/works/hunter/comments',
    { text: 'فصل رائع!', chapter: 98, spoiler: true }, tokens.u1);
  assert.equal(c1.status, 201);
  assert.equal(c1.json.comment.spoiler, true);
  assert.equal(c1.json.comment.mine, true);

  const reply = await req('POST', '/api/works/hunter/comments',
    { text: 'أتفق معك', parentId: c1.json.comment.id }, tokens.u2);
  assert.equal(reply.status, 201);
  assert.equal(reply.json.comment.parentId, c1.json.comment.id);
  assert.equal(reply.json.comment.chapter, 98);

  const like = await req('POST', '/api/comments/' + c1.json.comment.id + '/like',
    {}, tokens.u2);
  assert.equal(like.json.comment.likes, 1);
  assert.equal(like.json.comment.liked, true);
  const unlike = await req('POST', '/api/comments/' + c1.json.comment.id + '/like',
    {}, tokens.u2);
  assert.equal(unlike.json.comment.likes, 0);
  await req('POST', '/api/comments/' + c1.json.comment.id + '/like', {}, tokens.u2);

  /* يراها الجميع بلا حساب */
  const seen = await req('GET', '/api/works/hunter/comments');
  assert.equal(seen.json.comments.length, 2);
  assert.equal(seen.json.counts.all, 2);

  const report = await req('POST', '/api/comments/' + reply.json.comment.id + '/report',
    { reason: 'إزعاج' }, tokens.u1);
  assert.equal(report.status, 201);
  const reportAgain = await req('POST', '/api/comments/' + reply.json.comment.id + '/report',
    { reason: 'مجددًا' }, tokens.u1);
  assert.equal(reportAgain.json.alreadyReported, true);

  const reportsForbidden = await req('GET', '/api/admin/reports', null, tokens.u1);
  assert.equal(reportsForbidden.status, 403);
  const reports = await req('GET', '/api/admin/reports', null, tokens.admin);
  assert.equal(reports.json.reports.length, 1);
  assert.equal(reports.json.reports[0].reporter, 'reader1');

  /* حذف من غير صاحب/مشرف ممنوع، والمشرف يحذف */
  const delForbidden = await req('DELETE', '/api/comments/' + reply.json.comment.id, null, tokens.u1);
  assert.equal(delForbidden.status, 403);
  const delAdmin = await req('DELETE', '/api/comments/' + reply.json.comment.id, null, tokens.admin);
  assert.equal(delAdmin.status, 200);

  /* حد المعدل: 3/دقيقة — u2 نشر ردًا واحدًا، نكمل حتى الحد ثم 429 */
  await req('POST', '/api/works/hunter/comments', { text: 'ثانٍ' }, tokens.u2);
  await req('POST', '/api/works/hunter/comments', { text: 'ثالث' }, tokens.u2);
  const limited = await req('POST', '/api/works/hunter/comments', { text: 'رابع' }, tokens.u2);
  assert.equal(limited.status, 429);
  assert.equal(limited.json.error, 'comment_rate_limited');

  /* صاحب التعليق يحذف تعليقه */
  const delMine = await req('DELETE', '/api/comments/' + c1.json.comment.id, null, tokens.u1);
  assert.equal(delMine.status, 200);
  const after = await req('GET', '/api/works/hunter/comments');
  assert.ok(!after.json.comments.some((c) => c.id === c1.json.comment.id && !c.deleted));
});

test('توصيات حقيقية + تصويت + حذف', async () => {
  const rec = await req('POST', '/api/recommendations',
    { from: 'hunter', to: 'swordgod', text: 'أقوى بطلين يبدآن من الصفر' }, tokens.u1);
  assert.equal(rec.status, 201);
  assert.equal(rec.json.recommendation.author, 'قارئ أول');
  const vote = await req('POST',
    '/api/recommendations/' + rec.json.recommendation.id + '/vote',
    { value: 1 }, tokens.u2);
  assert.equal(vote.json.recommendation.votes, 1);
  assert.equal(vote.json.recommendation.myVote, 1);
  const list = await req('GET', '/api/recommendations');
  assert.equal(list.json.recommendations.length, 1);
  const delForbidden = await req('DELETE',
    '/api/recommendations/' + rec.json.recommendation.id, null, tokens.u2);
  assert.equal(delForbidden.status, 403);
  const del = await req('DELETE',
    '/api/recommendations/' + rec.json.recommendation.id, null, tokens.u1);
  assert.equal(del.status, 200);
  const empty = await req('GET', '/api/recommendations');
  assert.deepEqual(empty.json.recommendations, []);
});

test('إشراف: ضبط كلمات محظورة من المشرف', async () => {
  const get = await req('GET', '/api/admin/moderation', null, tokens.admin);
  assert.ok(get.json.bannedWords.includes('bannedword'));
  const put = await req('PUT', '/api/admin/moderation',
    { bannedWords: ['جديدةمحظورة'] }, tokens.admin);
  assert.deepEqual(put.json.bannedWords, ['جديدةمحظورة']);
  const forbidden = await req('PUT', '/api/admin/moderation',
    { bannedWords: [] }, tokens.u1);
  assert.equal(forbidden.status, 403);
});

test('تعديل ملف واسم مستخدم بتفرّد السيرفر', async () => {
  const taken = await req('PATCH', '/api/me/profile',
    { username: 'reader2' }, tokens.u1);
  assert.equal(taken.status, 409);
  const ok = await req('PATCH', '/api/me/profile',
    { displayName: 'قارئ محدّث', bio: 'نبذة حقيقية' }, tokens.u1);
  assert.equal(ok.status, 200);
  assert.equal(ok.json.user.displayName, 'قارئ محدّث');
});
