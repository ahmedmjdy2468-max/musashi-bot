'use strict';
/* اختبارات المرحلة ج — إشعارات وتعليقات وخصوصية:
 * جرس لكل عمل باشتراك خادمي وإلغاء صريح يلغي ضمني المفضلة،
 * إشعارات داخل الموقع بتبويبين تُنشأ خادميًا عند النشر وPush
 * محاكى (fetch محقون، لا جهاز حقيقي) للمشتركين فقط مع تنظيف
 * المنتهي، خصوصية بريد/مكتبة/تعليقات لا تسرّب في API لغير
 * صاحبها، إعجاب/عدم إعجاب متنافيان بعدّادات خادمية، ترتيب
 * الأحدث/الأكثر تفاعلًا (صافي الإعجاب ثم الأحدث) بترقيم،
 * سبويلر محجوب حتى الضغط في كل مواضع العرض، وواجهة VM. */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

process.env.ADMIN_EMAIL = 'boss-c@example.com';
process.env.NODE_ENV = 'test';
process.env.COMMENT_RATE_PER_MIN = '100';
delete process.env.SMTP_HOST;
delete process.env.VAPID_PUBLIC_KEY;
delete process.env.VAPID_PRIVATE_KEY;

const { createApp } = require('../app');
const pushLib = require('../lib/push');

let server, base, tmpDir, db, app;
const tokens = {};
const _today = new Date();
let fakeNow = Date.UTC(_today.getUTCFullYear(), _today.getUTCMonth(),
  _today.getUTCDate(), 12, 0, 0);
const tick = (ms) => { fakeNow += ms || 60000; };

/* Push محاكى خادميًا: fetch محقون يسجل نقاط النهاية فقط،
   لا يُرسَل شيء لجهاز حقيقي أبدًا في الاختبارات */
const pushKeys = pushLib.generateVapidKeys();
const sentPushes = [];
let goneEndpoint = null;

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
function makeReceiver() {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    endpoint: 'https://push.example.com/sub/' +
      crypto.randomBytes(6).toString('hex'),
    keys: {
      p256dh: ecdh.getPublicKey().toString('base64url'),
      auth: crypto.randomBytes(16).toString('base64url'),
    },
  };
}
async function subscribeDevice(receiver, favorites, token) {
  const r = await req('POST', '/api/push/subscribe',
    { subscription: receiver, favorites }, token);
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return receiver.endpoint;
}
const devices = {};
async function publishChapter(workId, number, published) {
  const r = await req('POST',
    '/api/admin/catalog/works/' + workId + '/chapters',
    { number, published: published !== false, pages: [] }, tokens.admin);
  assert.equal(r.status, 201, JSON.stringify(r.json));
  await app.locals.lastPushPromise;
  return r.json.chapter;
}
async function notifications(token, kind) {
  const r = await req('GET',
    '/api/notifications?limit=100' + (kind ? '&kind=' + kind : ''),
    null, token);
  assert.equal(r.status, 200);
  return r.json;
}

before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manga-phasec-'));
  app = createApp({
    dbPath: path.join(tmpDir, 'test.db'),
    uploadsDir: path.join(tmpDir, 'uploads'),
    now: () => fakeNow,
    push: {
      publicKey: pushKeys.publicKey,
      privateKey: pushKeys.privateKey,
      subject: 'mailto:boss-c@example.com',
      fetchImpl: async (endpoint) => {
        sentPushes.push(endpoint);
        return { status: endpoint === goneEndpoint ? 410 : 201 };
      },
    },
  });
  db = app.locals.db;
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = 'http://127.0.0.1:' + server.address().port;
  tokens.admin = (await register('boss-c@example.com', 'bossc')).token;
  const u1 = await register('fan@example.com', 'fanone');
  tokens.u1 = u1.token; tokens.u1Id = u1.user.id;
  const u2 = await register('two-c@example.com', 'twoc');
  tokens.u2 = u2.token; tokens.u2Id = u2.user.id;
  const u3 = await register('three-c@example.com', 'threec');
  tokens.u3 = u3.token; tokens.u3Id = u3.user.id;
  for (const id of ['work-c', 'work-d']) {
    const w = await req('POST', '/api/admin/catalog/works',
      { id, title: id === 'work-c' ? 'Work C' : 'Work D' }, tokens.admin);
    assert.equal(w.status, 201);
  }
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('ترحيل قاعدة قائمة: جداول المرحلة ج وإعجاب قديم يصبح صوتًا', () => {
  const { DatabaseSync } = require('node:sqlite');
  const { openDb } = require('../lib/db');
  const file = path.join(tmpDir, 'old-c.db');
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
    CREATE TABLE comments (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, work_id TEXT NOT NULL,
      chapter INTEGER, parent_id TEXT, text TEXT NOT NULL,
      spoiler INTEGER NOT NULL DEFAULT 0,
      deleted INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE comment_likes (
      comment_id TEXT NOT NULL, user_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (comment_id, user_id));
    INSERT INTO users (id,email,username,display_name,password_hash,
      email_verified_at,created_at,updated_at)
      VALUES ('u-old','old-c@example.com','oldc','قديم','x',1,1,1);
    INSERT INTO comments (id,user_id,work_id,text,created_at,updated_at)
      VALUES ('c-old','u-old','work-c','نص',1,1);
    INSERT INTO comment_likes (comment_id,user_id,created_at)
      VALUES ('c-old','u-old',5);`);
  old.close();
  const migrated = openDb(file);
  for (const table of ['comment_votes',
    'work_notification_subscriptions', 'notifications']) {
    assert.ok(migrated.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name=?")
      .get(table), table);
  }
  const cols = migrated.prepare('PRAGMA table_info(users)').all()
    .map((c) => c.name);
  assert.ok(cols.includes('notification_settings_json'));
  const vote = migrated.prepare(
    'SELECT value FROM comment_votes WHERE comment_id = ?').get('c-old');
  assert.equal(vote.value, 1, 'الإعجاب القديم رُحّل صوتًا +1');
  migrated.close();
  /* إعادة الفتح لا تكرر ولا تطغى */
  const again = openDb(file);
  assert.equal(again.prepare(
    'SELECT COUNT(*) AS c FROM comment_votes').get().c, 1);
  again.close();
});

test('جرس لكل عمل: اشتراك/إلغاء خادمي، مفضلة ضمنية، وإلغاء صريح يلغيها', async () => {
  /* ضيف: لا اشتراك خادمي، وحالته صادقة */
  const guestState = await req('GET',
    '/api/works/work-c/notification-subscription');
  assert.equal(guestState.json.subscription.guest, true);
  assert.equal(guestState.json.subscription.subscribed, false);
  const guestPut = await req('PUT',
    '/api/works/work-c/notification-subscription',
    { subscribed: true });
  assert.equal(guestPut.status, 401);

  /* u1 يشترك بالجرس صراحة */
  let r = await req('PUT', '/api/works/work-c/notification-subscription',
    { subscribed: true }, tokens.u1);
  assert.equal(r.json.subscription.subscribed, true);
  assert.equal(r.json.subscription.source, 'bell');
  r = await req('GET', '/api/works/work-c/notification-subscription',
    null, tokens.u1);
  assert.equal(r.json.subscription.subscribed, true);

  /* u2: مفضلة فقط = مشترك ضمني كما في المرحلة 4 */
  await req('POST', '/api/sync/push', { records: [
    { kind: 'favorite', id: 'work-c', data: { workId: 'work-c' },
      updatedAt: fakeNow }] }, tokens.u2);
  r = await req('GET', '/api/works/work-c/notification-subscription',
    null, tokens.u2);
  assert.equal(r.json.subscription.subscribed, true);
  assert.equal(r.json.subscription.source, 'favorite');

  /* u2 يلغي بالجرس: إلغاء صريح يلغي الضمني رغم بقاء المفضلة */
  r = await req('PUT', '/api/works/work-c/notification-subscription',
    { subscribed: false }, tokens.u2);
  assert.equal(r.json.subscription.subscribed, false);
  assert.equal(r.json.subscription.source, 'bell-off');
  r = await req('GET', '/api/works/work-c/notification-subscription',
    null, tokens.u2);
  assert.equal(r.json.subscription.subscribed, false);

  /* u3 لا شيء: غير مشترك */
  r = await req('GET', '/api/works/work-c/notification-subscription',
    null, tokens.u3);
  assert.equal(r.json.subscription.subscribed, false);
  assert.equal(r.json.subscription.source, 'none');

  /* قائمة اشتراكاتي: الصريح والضمني مميزان */
  const list = await req('GET', '/api/me/notification-subscriptions',
    null, tokens.u1);
  assert.ok(list.json.subscriptions.some(
    (s) => s.workId === 'work-c' && s.subscribed && s.explicit));
  const bad = await req('PUT',
    '/api/works/work-c/notification-subscription',
    { subscribed: 'yes' }, tokens.u1);
  assert.equal(bad.status, 400);
});

test('نشر فصل: إشعار داخلي وPush للمشتركين فقط، مسودة صامتة، بلا تكرار', async () => {
  devices.u1 = await subscribeDevice(makeReceiver(), [], tokens.u1);
  /* جهاز u2 قائمته قديمة تتضمن العمل رغم إلغائه الصريح */
  devices.u2 = await subscribeDevice(makeReceiver(), ['work-c'], tokens.u2);
  /* جهاز u3 غير المشترك بقائمة قديمة أيضًا */
  devices.u3 = await subscribeDevice(makeReceiver(), ['work-c'], tokens.u3);
  /* جهاز ضيف اشترك بقائمة أعماله */
  devices.guest = await subscribeDevice(makeReceiver(), ['work-c']);
  devices.other = await subscribeDevice(makeReceiver(), ['work-d']);

  const draft = await publishChapter('work-c', 1, false);
  assert.equal(sentPushes.length, 0, 'المسودة لا تُشعر أحدًا');
  assert.equal((await notifications(tokens.u1, 'chapters'))
    .notifications.length, 0);

  const patch = await req('PATCH',
    '/api/admin/catalog/chapters/' + draft.id,
    { published: true }, tokens.admin);
  assert.equal(patch.status, 200);
  const result = await app.locals.lastPushPromise;
  assert.equal(result.created, 1, 'إشعار داخلي واحد للمشترك u1 فقط');
  assert.deepEqual(sentPushes.slice().sort(),
    [devices.u1, devices.guest].sort(),
    'Push لجهاز المشترك وجهاز الضيف المشترك فقط');

  const u1Notifs = await notifications(tokens.u1, 'chapters');
  assert.equal(u1Notifs.notifications.length, 1);
  assert.equal(u1Notifs.notifications[0].type, 'new_chapter');
  assert.equal(u1Notifs.notifications[0].chapter, 1);
  assert.equal(u1Notifs.notifications[0].read, false);
  assert.equal(u1Notifs.counts.chapters.unread, 1);
  assert.equal(u1Notifs.counts.unread, 1);
  /* من ألغى وغير المشترك والناشر: لا شيء */
  for (const token of [tokens.u2, tokens.u3, tokens.admin]) {
    assert.equal((await notifications(token, 'chapters'))
      .notifications.length, 0);
  }

  /* إلغاء نشر ثم إعادة نشر نفس الفصل: لا إشعار مكرر */
  await req('PATCH', '/api/admin/catalog/chapters/' + draft.id,
    { published: false }, tokens.admin);
  await req('PATCH', '/api/admin/catalog/chapters/' + draft.id,
    { published: true }, tokens.admin);
  const again = await app.locals.lastPushPromise;
  assert.equal(again.created, 0, 'مفتاح منع التكرار يعمل');
  assert.equal((await notifications(tokens.u1, 'chapters'))
    .notifications.length, 1);
});

test('إعداد عام للفصول يُحترم داخليًا وPush، و410 ينظّف الاشتراك', async () => {
  let r = await req('PATCH', '/api/me/notification-settings',
    { chapters: false }, tokens.u1);
  assert.equal(r.json.notificationSettings.chapters, false);
  assert.equal(r.json.notificationSettings.interactions, true);
  const beforePush = sentPushes.length;
  await publishChapter('work-c', 2);
  /* u1 معطّل عامًا: لا داخلي ولا Push له؛ الضيف ما زال يصله */
  assert.equal((await notifications(tokens.u1, 'chapters'))
    .notifications.length, 1);
  assert.ok(!sentPushes.slice(beforePush).includes(devices.u1));
  assert.ok(sentPushes.slice(beforePush).includes(devices.guest));

  /* إعادة التفعيل عبر مزامنة إعدادات الجهاز تنعكس خادميًا */
  await req('POST', '/api/sync/push', { records: [
    { kind: 'settings', id: 'settings',
      data: { settings: { notifChapters: true } },
      updatedAt: fakeNow + 1000 }] }, tokens.u1);
  r = await req('GET', '/api/me/notification-settings', null, tokens.u1);
  assert.equal(r.json.notificationSettings.chapters, true);

  /* جهاز الضيف يرد 410: يُحذف ولا يُحاوَل بعده */
  goneEndpoint = devices.guest;
  await publishChapter('work-c', 3);
  goneEndpoint = null;
  assert.equal((await notifications(tokens.u1, 'chapters'))
    .notifications.length, 2, 'الفصل 3 وصل داخليًا بعد إعادة التفعيل');
  const beforeNext = sentPushes.length;
  await publishChapter('work-c', 4);
  assert.ok(!sentPushes.slice(beforeNext).includes(devices.guest),
    'اشتراك 410 حُذف');
  assert.ok(sentPushes.slice(beforeNext).includes(devices.u1));

  /* إلغاء الجرس بعد الاشتراك يوقف كل شيء */
  await req('DELETE', '/api/works/work-c/notification-subscription',
    null, tokens.u1);
  const beforeOff = sentPushes.length;
  await publishChapter('work-c', 5);
  assert.equal((await notifications(tokens.u1, 'chapters'))
    .notifications.length, 3, 'لا إشعار جديد بعد إلغاء الجرس');
  assert.ok(!sentPushes.slice(beforeOff).includes(devices.u1));
  /* إعادة الاشتراك للاختبارات التالية */
  await req('PUT', '/api/works/work-c/notification-subscription',
    { subscribed: true }, tokens.u1);
});

test('صفحة إشعارات: تبويبان وعدّادات وقراءة وحذف وملكية', async () => {
  const all = await notifications(tokens.u1);
  assert.equal(all.counts.chapters.total, 3);
  assert.equal(all.counts.interactions.total, 0);
  const first = all.notifications[0];
  /* غير الصاحب لا يقرأ ولا يحذف إشعاري */
  const foreignRead = await req('POST',
    '/api/notifications/' + first.id + '/read', {}, tokens.u2);
  assert.equal(foreignRead.status, 404);
  const foreignDel = await req('DELETE',
    '/api/notifications/' + first.id, null, tokens.u2);
  assert.equal(foreignDel.status, 404);
  /* قراءة واحد ثم الكل في تبويب */
  let r = await req('POST', '/api/notifications/' + first.id + '/read',
    {}, tokens.u1);
  assert.equal(r.json.notification.read, true);
  assert.equal(r.json.counts.unread, 2);
  r = await req('POST', '/api/notifications/read-all',
    { kind: 'chapters' }, tokens.u1);
  assert.equal(r.json.marked, 2);
  assert.equal(r.json.counts.unread, 0);
  /* حذف واحد */
  r = await req('DELETE', '/api/notifications/' + first.id, null, tokens.u1);
  assert.equal(r.json.counts.chapters.total, 2);
  /* ضيف لا صفحة إشعارات خادمية */
  assert.equal((await req('GET', '/api/notifications')).status, 401);
});

test('تفاعلات: رد وإعجاب يُشعران، عدم إعجاب وذاتي وتكرار لا', async () => {
  tick();
  const c = await req('POST', '/api/works/work-c/comments',
    { text: 'تعليق صاحب الإشعارات', chapter: 1 }, tokens.u1);
  assert.equal(c.status, 201);
  const cid = c.json.comment.id;
  tokens.u1Comment = cid;

  tick();
  const reply = await req('POST', '/api/works/work-c/comments',
    { text: 'رد عليك', parentId: cid }, tokens.u2);
  assert.equal(reply.status, 201);
  let inter = await notifications(tokens.u1, 'interactions');
  assert.equal(inter.notifications.length, 1);
  assert.equal(inter.notifications[0].type, 'comment_reply');
  assert.equal(inter.notifications[0].actorName, 'twoc');

  await req('POST', '/api/comments/' + cid + '/like', {}, tokens.u2);
  inter = await notifications(tokens.u1, 'interactions');
  assert.equal(inter.notifications.length, 2);
  assert.equal(inter.notifications[0].type, 'comment_like');
  /* إلغاء إعجاب ثم إعجاب مجددًا: لا إشعار مكرر من نفس الشخص */
  await req('POST', '/api/comments/' + cid + '/like', {}, tokens.u2);
  await req('POST', '/api/comments/' + cid + '/like', {}, tokens.u2);
  inter = await notifications(tokens.u1, 'interactions');
  assert.equal(inter.notifications.length, 2);
  /* عدم إعجاب لا يُشعر، وإعجاب الذات لا يُشعر */
  await req('POST', '/api/comments/' + cid + '/dislike', {}, tokens.u3);
  await req('POST', '/api/comments/' + cid + '/like', {}, tokens.u1);
  inter = await notifications(tokens.u1, 'interactions');
  assert.equal(inter.notifications.length, 2);

  /* إعداد التفاعلات العام يعطّل إنشاءها */
  await req('PATCH', '/api/me/notification-settings',
    { interactions: false }, tokens.u1);
  tick();
  await req('POST', '/api/works/work-c/comments',
    { text: 'رد آخر', parentId: cid }, tokens.u3);
  inter = await notifications(tokens.u1, 'interactions');
  assert.equal(inter.notifications.length, 2);
  await req('PATCH', '/api/me/notification-settings',
    { interactions: true }, tokens.u1);
});

test('خصوصية خادمية: المخفي لا يظهر في API لغير صاحبه ويظهر لصاحبه', async () => {
  /* u1: مفضلة وتعليق ونشاط قراءة ليظهر في الترتيب */
  await req('POST', '/api/sync/push', { records: [
    { kind: 'favorite', id: 'work-d', data: { workId: 'work-d' },
      updatedAt: fakeNow }] }, tokens.u1);
  const day = new Date(fakeNow).toISOString().slice(0, 10);
  db.prepare(`INSERT OR REPLACE INTO reading_days
    (user_id, day, credited_ms) VALUES (?, ?, ?)`)
    .run(tokens.u1Id, day, 3600000);
  let r = await req('PATCH', '/api/me/profile', { privacy: {
    showEmail: false, showLibrary: false, showComments: false } },
    tokens.u1);
  assert.deepEqual(r.json.user.privacy,
    { showEmail: false, showLibrary: false, showComments: false });

  for (const token of [null, tokens.u2]) {
    const pub = await req('GET', '/api/users/fanone', null, token);
    assert.equal(pub.json.user.email, null);
    assert.equal(pub.json.user.favorites, null);
    assert.equal(pub.json.user.comments, null);
    assert.equal(pub.json.user.replies, null);
    assert.equal(pub.json.user.likes, null);
    assert.equal(pub.json.user.dislikes, null);
    const raw = JSON.stringify(pub.json);
    assert.ok(!raw.includes('fan@example.com'), 'لا بريد مسرّب');
    assert.ok(!raw.includes('work-d'), 'لا مكتبة مسرّبة');
    const comments = await req('GET', '/api/users/fanone/comments',
      null, token);
    assert.equal(comments.json.private, true);
    assert.deepEqual(comments.json.comments, []);
    assert.ok(!JSON.stringify(comments.json)
      .includes('تعليق صاحب الإشعارات'), 'لا نص تعليق مسرّب');
    const lb = await req('GET', '/api/leaderboard', null, token);
    const entry = lb.json.leaderboard
      .filter((e) => e.username === 'fanone')[0];
    assert.ok(entry, 'يظهر في الترتيب بساعاته');
    assert.equal(entry.email, null);
    assert.equal(entry.favorites, null);
    assert.equal(entry.comments, null);
    assert.equal(entry.likes, null);
    assert.ok(!JSON.stringify(entry).includes('fan@example.com'));
    assert.ok(!JSON.stringify(entry).includes('work-d'));
  }

  /* صاحب الحساب يرى كل شيء */
  const mine = await req('GET', '/api/users/fanone', null, tokens.u1);
  assert.equal(mine.json.user.email, 'fan@example.com');
  assert.ok(mine.json.user.favorites.includes('work-d'));
  assert.ok(mine.json.user.comments >= 1);
  const myComments = await req('GET', '/api/users/fanone/comments',
    null, tokens.u1);
  assert.equal(myComments.json.private, false);
  assert.ok(myComments.json.comments
    .some((c) => c.text.includes('تعليق صاحب الإشعارات')));

  /* إظهار البريد فقط (دمج جزئي): الباقي يبقى مخفيًا */
  await req('PATCH', '/api/me/profile',
    { privacy: { showEmail: true } }, tokens.u1);
  const pub2 = await req('GET', '/api/users/fanone');
  assert.equal(pub2.json.user.email, 'fan@example.com');
  assert.equal(pub2.json.user.favorites, null);
  assert.equal(pub2.json.user.comments, null);
  /* إعادة الإظهار الكامل لبقية الاختبارات */
  await req('PATCH', '/api/me/profile', { privacy: {
    showEmail: false, showLibrary: true, showComments: true } },
    tokens.u1);
  const pub3 = await req('GET', '/api/users/fanone');
  assert.ok(pub3.json.user.favorites.includes('work-d'));
  assert.ok(pub3.json.user.comments >= 1);
});

test('إعجاب/عدم إعجاب: تبديل وإلغاء متنافيان وعدّادات خادمية', async () => {
  tick();
  const c = await req('POST', '/api/works/work-d/comments',
    { text: 'تعليق تصويت', spoiler: true }, tokens.u1);
  const cid = c.json.comment.id;
  assert.equal(c.json.comment.spoiler, true);
  assert.deepEqual([c.json.comment.likes, c.json.comment.dislikes,
    c.json.comment.score, c.json.comment.myVote], [0, 0, 0, 0]);

  let r = await req('POST', '/api/comments/' + cid + '/like', {}, tokens.u2);
  assert.deepEqual([r.json.comment.likes, r.json.comment.dislikes,
    r.json.comment.liked, r.json.comment.disliked], [1, 0, true, false]);
  /* عدم إعجاب يلغي الإعجاب (تنافٍ) */
  r = await req('POST', '/api/comments/' + cid + '/dislike', {}, tokens.u2);
  assert.deepEqual([r.json.comment.likes, r.json.comment.dislikes,
    r.json.comment.score, r.json.comment.myVote], [0, 1, -1, -1]);
  /* تكرار عدم الإعجاب يلغيه */
  r = await req('POST', '/api/comments/' + cid + '/dislike', {}, tokens.u2);
  assert.deepEqual([r.json.comment.likes, r.json.comment.dislikes,
    r.json.comment.myVote], [0, 0, 0]);
  /* تعيين صريح مكرر لا يضاعف */
  await req('POST', '/api/comments/' + cid + '/vote',
    { value: 1 }, tokens.u2);
  r = await req('POST', '/api/comments/' + cid + '/vote',
    { value: 1 }, tokens.u2);
  assert.equal(r.json.comment.likes, 1);
  r = await req('POST', '/api/comments/' + cid + '/vote',
    { value: 0 }, tokens.u2);
  assert.equal(r.json.comment.likes, 0);
  const bad = await req('POST', '/api/comments/' + cid + '/vote',
    { value: 5 }, tokens.u2);
  assert.equal(bad.status, 400);
  assert.equal((await req('POST', '/api/comments/' + cid + '/dislike',
    {})).status, 401);

  /* حذف تعليقي: لا تصويت بعده ونصه يختفي */
  const del = await req('DELETE', '/api/comments/' + cid, null, tokens.u1);
  assert.equal(del.status, 200);
  assert.equal((await req('POST', '/api/comments/' + cid + '/like',
    {}, tokens.u2)).status, 404);
  assert.equal((await req('POST', '/api/comments/' + cid + '/dislike',
    {}, tokens.u2)).status, 404);
  const list = await req('GET', '/api/works/work-d/comments');
  assert.ok(!JSON.stringify(list.json).includes('تعليق تصويت'));
});

test('ترتيب الأحدث/الأكثر تفاعلًا وترقيم ونطاق خادمي', async () => {
  /* جذور على work-d بفصل 7: D الأقدم صافي +3، A صافي +2،
     B أحدث من A صافي +2 (تعادل: الأحدث أولًا)، C الأحدث صافي -1 */
  const mk = async (text, token) => {
    tick();
    const r = await req('POST', '/api/works/work-d/comments',
      { text, chapter: 7 }, token);
    assert.equal(r.status, 201);
    return r.json.comment.id;
  };
  const dId = await mk('جذر D', tokens.u1);
  const aId = await mk('جذر A', tokens.u1);
  const bId = await mk('جذر B', tokens.u2);
  const cId = await mk('جذر C', tokens.u3);
  for (const token of [tokens.u1, tokens.u2, tokens.u3]) {
    await req('POST', '/api/comments/' + dId + '/vote',
      { value: 1 }, token);
  }
  for (const token of [tokens.u2, tokens.u3]) {
    await req('POST', '/api/comments/' + aId + '/vote',
      { value: 1 }, token);
    await req('POST', '/api/comments/' + bId + '/vote',
      { value: 1 }, token);
  }
  await req('POST', '/api/comments/' + cId + '/vote',
    { value: -1 }, tokens.u1);
  /* رد على D يتبع أصله في صفحته */
  tick();
  await req('POST', '/api/works/work-d/comments',
    { text: 'رد على D', parentId: dId }, tokens.u2);
  /* تعليق عمل بلا فصل للنطاق */
  tick();
  const workOnly = await req('POST', '/api/works/work-d/comments',
    { text: 'تعليق عمل عام' }, tokens.u1);

  const rootsOf = (json) => json.comments
    .filter((c) => !c.parentId).map((c) => c.id);
  let r = await req('GET',
    '/api/works/work-d/comments?sort=top&scope=chapters&chapter=7');
  assert.deepEqual(rootsOf(r.json), [dId, bId, aId, cId],
    'الأكثر تفاعلًا: صافي الإعجاب ثم الأحدث');
  assert.equal(r.json.pagination.sort, 'top');
  assert.equal(r.json.pagination.totalRoots, 4);
  assert.ok(r.json.comments.some((c) => c.text === 'رد على D'));
  const dJson = r.json.comments.filter((c) => c.id === dId)[0];
  assert.deepEqual([dJson.likes, dJson.dislikes, dJson.score], [3, 0, 3]);
  /* مستوى/شارات الكاتب بجانب اسمه كما في المرحلة ب */
  assert.ok(dJson.author.level.badge.includes('Lv'));
  assert.ok('developer' in dJson.author.badges);

  r = await req('GET',
    '/api/works/work-d/comments?sort=newest&scope=chapters&chapter=7');
  assert.deepEqual(rootsOf(r.json), [cId, bId, aId, dId],
    'الأحدث أولًا');

  /* ترقيم سليم: صفحتان بلا تداخل ولا فقد */
  const p1 = await req('GET',
    '/api/works/work-d/comments?sort=top&scope=chapters&chapter=7&limit=2&page=1');
  const p2 = await req('GET',
    '/api/works/work-d/comments?sort=top&scope=chapters&chapter=7&limit=2&page=2');
  assert.deepEqual(rootsOf(p1.json), [dId, bId]);
  assert.deepEqual(rootsOf(p2.json), [aId, cId]);
  assert.equal(p1.json.pagination.totalPages, 2);
  assert.ok(p1.json.comments.some((c) => c.text === 'رد على D'),
    'الردود في صفحة أصلها');
  assert.ok(!p2.json.comments.some((c) => c.text === 'رد على D'));

  /* نطاق العمل فقط */
  r = await req('GET', '/api/works/work-d/comments?scope=work');
  assert.deepEqual(rootsOf(r.json), [workOnly.json.comment.id]);
  assert.ok(r.json.counts.chapters >= 4 && r.json.counts.work >= 1);
});

test('بلا VAPID: إشعار داخلي يُنشأ عند النشر رغم غياب Push', async () => {
  const app2 = createApp({ dbPath: ':memory:',
    uploadsDir: path.join(tmpDir, 'uploads2'), push: {} });
  const srv = await new Promise((resolve) => {
    const s = app2.listen(0, () => resolve(s)); });
  const b = 'http://127.0.0.1:' + srv.address().port;
  const call = async (method, url, body, token) => {
    const res = await fetch(b + url, { method,
      headers: { 'content-type': 'application/json',
        ...(token ? { authorization: 'Bearer ' + token } : {}) },
      body: body == null ? undefined : JSON.stringify(body) });
    return { status: res.status, json: await res.json() };
  };
  try {
    const admin = await call('POST', '/api/auth/register', {
      email: 'boss-c@example.com', username: 'bossc2',
      password: 'reader-pass-1', displayName: 'boss',
      gender: 'male', birth: '2000-01-01' });
    const adminToken = (await call('POST', '/api/auth/verify-email',
      { email: 'boss-c@example.com', code: admin.json.devCode }))
      .json.token;
    const fan = await call('POST', '/api/auth/register', {
      email: 'fan2@example.com', username: 'fan2',
      password: 'reader-pass-1', displayName: 'fan2',
      gender: 'female', birth: '2000-01-01' });
    const fanToken = (await call('POST', '/api/auth/verify-email',
      { email: 'fan2@example.com', code: fan.json.devCode })).json.token;
    await call('POST', '/api/admin/catalog/works',
      { id: 'work-x', title: 'Work X' }, adminToken);
    await call('PUT', '/api/works/work-x/notification-subscription',
      { subscribed: true }, fanToken);
    await call('POST', '/api/admin/catalog/works/work-x/chapters',
      { number: 1, pages: [] }, adminToken);
    const result = await app2.locals.lastPushPromise;
    assert.equal(result.skipped, true, 'Push غير مهيأ');
    assert.equal(result.created, 1, 'لكن الإشعار الداخلي أُنشئ');
    const list = await call('GET', '/api/notifications?kind=chapters',
      null, fanToken);
    assert.equal(list.json.notifications.length, 1);
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
});

/* ---------- واجهة VM ---------- */
const SITE_DIR = path.join(__dirname, '..', '..');
const HTML = fs.readFileSync(path.join(SITE_DIR, 'index.html'), 'utf8');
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
    AbortController, performance, crypto: crypto.webcrypto,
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

test('واجهة: جرس ضيف محلي موثّق وجرس مسجّل بحالته، وسبويلر وديسلايك', () => {
  const ctx = loadFrontend(
    { regressor_backend_url: 'http://localhost:8787' });
  const work = { id: 'work-c', title: 'Work C', latestChapter: 3 };
  let card = ctx.bellCardHTML(work);
  assert.ok(card.includes('غير مفعّلة'));
  assert.ok(card.includes('على هذا الجهاز فقط'), 'حفظ محلي موثّق للضيف');
  assert.ok(card.includes('data-action="toggle-bell"'));
  ctx.ACTIONS['toggle-bell']('work-c');
  assert.deepEqual([...ctx.S.bellLocal], ['work-c']);
  card = ctx.bellCardHTML(work);
  assert.ok(card.includes('محفوظة على هذا الجهاز فقط'));
  assert.ok(card.includes('aria-pressed="true"'));
  ctx.ACTIONS['toggle-bell']('work-c');
  assert.deepEqual([...ctx.S.bellLocal], []);

  /* مسجّل: حالة من السيرفر (مفضلة ضمنية) ظاهرة */
  ctx.AUTH = { token: 'x', user: { id: 'u1', username: 'fanone' } };
  ctx.ui.bellState['work-c'] = { state: 'ok', at: Date.now(),
    subscribed: true, source: 'favorite' };
  card = ctx.bellCardHTML(work);
  assert.ok(card.includes('مفعّلة'));
  assert.ok(card.includes('في مفضلتك'));
  ctx.ui.bellState['work-c'] = { state: 'ok', at: Date.now(),
    subscribed: false, source: 'bell-off' };
  card = ctx.bellCardHTML(work);
  assert.ok(card.includes('غير مفعّلة'));

  /* تعليق سبويلر: محجوب حتى الضغط + زر عدم إعجاب بعدّاده */
  const html = ctx.commentTreeHTML([{
    id: 'c1', parentId: null, text: 'سر خطير', chapter: 1,
    spoiler: true, deleted: false, likes: 2, dislikes: 1, score: 1,
    liked: false, disliked: true, mine: false, createdAt: Date.now(),
    author: { displayName: 'Fan', username: 'fanone', avatarGrad: 1,
      role: 'user', badges: { developer: false, premium: true },
      level: { level: 2, rank: 'F', badge: 'F · Lv2' } },
  }], null, 0);
  assert.ok(html.includes('spoiler-text'));
  assert.ok(html.includes('data-action="reveal-spoiler"'));
  assert.ok(html.includes('data-action="dislike-comment"'));
  assert.ok(html.includes('dislike-btn on'));
  assert.ok(html.includes('F · Lv2'));
  ctx.stopTimers();
});

test('واجهة: صفحة إشعارات مدمجة بلا تكرار وEN بلا عربي', async () => {
  const ctx = loadFrontend();
  ctx.AUTH = { token: 'x', user: { id: 'u1', username: 'fanone' } };
  ctx.S.notifications = [{
    id: 'n-local', kind: 'chapters', workId: 'work-c',
    text: 'فصل جديد من Work C: الفصل 3', at: Date.now() - 1000,
    read: false, textKey: 'notif.newChapter',
    textParams: { title: 'Work C', chapter: 3 },
  }];
  ctx.ui.serverNotifs = { state: 'ok', at: Date.now(),
    counts: { chapters: { total: 1, unread: 1 },
      interactions: { total: 1, unread: 1 }, total: 2, unread: 2 },
    list: [
      { id: 'nt-1', kind: 'chapters', type: 'new_chapter',
        workId: 'work-c', workTitle: 'Work C', chapter: 3,
        read: false, createdAt: Date.now() },
      { id: 'nt-2', kind: 'interactions', type: 'comment_reply',
        workId: 'work-c', actorName: 'Two', read: false,
        createdAt: Date.now() },
    ] };
  const merged = ctx.mergedNotifications();
  assert.equal(merged.length, 2, 'المحلي المكرر لنفس الفصل محذوف');
  assert.equal(ctx.unreadCount(), 2);
  ctx.ui.notifTab = 'interactions';
  let html = ctx.vNotifications();
  assert.ok(html.includes('ردّ Two على تعليقك'));
  assert.ok(html.includes('غير مقروء'));
  ctx.ui.notifTab = 'chapters';
  html = ctx.vNotifications();
  assert.ok(html.includes('فصل جديد من Work C'));
  /* إنجليزية: نصوص المرحلة ج مترجمة بلا عربي واجهة */
  ctx.S.settings.lang = 'en';
  html = ctx.vNotifications();
  assert.ok(html.includes('New chapter of Work C'));
  assert.ok(html.includes('unread'));
  const card = ctx.bellCardHTML({ id: 'work-c', title: 'Work C' });
  assert.ok(card.includes('Notifications for this title'));
  assert.ok(!/[\u0600-\u06FF]/.test(card), 'بطاقة الجرس EN بلا عربي');
  ctx.stopTimers();
});
