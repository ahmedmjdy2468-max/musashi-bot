'use strict';
/* اختبارات انحدار أمان المانجا:
 * 1) لا مشرف لأول مسجّل — ADMIN_EMAIL أو ADMIN_SETUP_TOKEN فقط.
 * 2) SSRF عبر Push endpoint: حظر خاص/محلي نحويًا وDNS عند
 *    الاشتراك والإرسال، بلا تحويلات، وحذف الاشتراك المحظور.
 * 3) حجز أسماء بمصادقة موثّقة ولاسم صاحب الحساب فقط، وحساب
 *    غير مفعّل لا يحجز اسمه/بريده للأبد.
 * 4) CSP ببصمات sha256 بلا unsafe-inline للسكربت.
 * 5) قيم رقمية بأنواع شاذة تُرفض لا تُحوَّل بصمت.
 * بيانات تجريبية فقط، قواعد ذاكرة، بلا شبكة خارجية (DNS محقون). */
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.NODE_ENV = 'test';
for (const k of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'ADMIN_EMAIL',
  'ADMIN_SETUP_TOKEN', 'UNVERIFIED_ACCOUNT_TTL_HOURS']) {
  delete process.env[k];
}

const { createApp } = require('../app');
const pushLib = require('../lib/push');
const catalogLib = require('../lib/catalog');

const GOOD = { gender: 'male', birth: '2000-01-01' };
/* ساعة محقونة تبدأ من الآن الحقيقي: verifyJwt يقارن exp بساعة
 * النظام، فماضٍ بعيد يجعل كل جلسة منتهية فورًا */
let fakeNow = Date.now();

async function startApp(options) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manga-sec-test-'));
  const app = createApp({
    dbPath: ':memory:',
    uploadsDir: path.join(tmpDir, 'uploads'),
    now: () => fakeNow,
    ...(options || {}),
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = 'http://127.0.0.1:' + server.address().port;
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
    return { status: res.status, json, headers: res.headers };
  }
  async function registerVerified(email, username, extra) {
    const reg = await req('POST', '/api/auth/register', {
      email, username, password: 'reader-pass-1',
      displayName: username, ...GOOD, ...(extra || {}),
    });
    assert.equal(reg.status, 201, JSON.stringify(reg.json));
    const ver = await req('POST', '/api/auth/verify-email',
      { email, code: reg.json.devCode });
    assert.equal(ver.status, 200, JSON.stringify(ver.json));
    return { reg, token: ver.json.token, user: ver.json.user };
  }
  return {
    app, base, req, registerVerified, db: app.locals.db,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

function makeReceiver(endpoint) {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    endpoint,
    keys: {
      p256dh: ecdh.getPublicKey().toString('base64url'),
      auth: crypto.randomBytes(16).toString('base64url'),
    },
  };
}

/* ---------- 1) الأدمن الأول ---------- */

test('أول مسجّل في قاعدة فارغة مستخدم عادي لا مشرف', async () => {
  delete process.env.ADMIN_EMAIL;
  delete process.env.ADMIN_SETUP_TOKEN;
  const ctx = await startApp();
  try {
    const first = await ctx.registerVerified(
      'first@example.com', 'firstuser');
    assert.equal(first.reg.json.user.role, 'user');
    assert.equal(first.user.role, 'user');
    const denied = await ctx.req('POST', '/api/admin/announcements',
      { title: 'x', body: 'y' }, first.token);
    assert.equal(denied.status, 403, 'لا صلاحية إدارة لأول مسجّل');
  } finally { await ctx.close(); }
});

test('رمز إعداد ADMIN_SETUP_TOKEN: الصحيح قبل وجود مشرف فقط', async () => {
  delete process.env.ADMIN_EMAIL;
  process.env.ADMIN_SETUP_TOKEN = 'setup-secret-0123456789';
  const ctx = await startApp();
  try {
    const wrong = await ctx.registerVerified(
      'wrong@example.com', 'wrongtoken',
      { adminSetupToken: 'setup-secret-9999999999' });
    assert.equal(wrong.user.role, 'user', 'رمز خاطئ = عادي');
    const owner = await ctx.registerVerified(
      'owner@example.com', 'siteowner',
      { adminSetupToken: 'setup-secret-0123456789' });
    assert.equal(owner.user.role, 'admin', 'رمز صحيح ولا مشرف بعد = مشرف');
    const late = await ctx.registerVerified(
      'late@example.com', 'latecomer',
      { adminSetupToken: 'setup-secret-0123456789' });
    assert.equal(late.user.role, 'user',
      'الرمز لا يعمل بعد وجود مشرف ولو صحيحًا');
    const ok = await ctx.req('POST', '/api/admin/announcements',
      { title: 'مرحبا', body: 'نص' }, owner.token);
    assert.equal(ok.status, 201);
  } finally {
    delete process.env.ADMIN_SETUP_TOKEN;
    await ctx.close();
  }
});

test('رمز إعداد قصير في البيئة لا يمنح مشرفًا ولو طابق', async () => {
  process.env.ADMIN_SETUP_TOKEN = 'short';
  const ctx = await startApp();
  try {
    const u = await ctx.registerVerified(
      'shorty@example.com', 'shorty', { adminSetupToken: 'short' });
    assert.equal(u.user.role, 'user');
  } finally {
    delete process.env.ADMIN_SETUP_TOKEN;
    await ctx.close();
  }
});

test('ADMIN_EMAIL ما زال يمنح مشرفًا (بعد تحقق البريد)', async () => {
  process.env.ADMIN_EMAIL = 'boss@example.com';
  const ctx = await startApp();
  try {
    const boss = await ctx.registerVerified('boss@example.com', 'theboss');
    assert.equal(boss.user.role, 'admin');
    const other = await ctx.registerVerified(
      'other@example.com', 'otheruser');
    assert.equal(other.user.role, 'user');
  } finally {
    delete process.env.ADMIN_EMAIL;
    await ctx.close();
  }
});

/* ---------- 2) SSRF عبر Push ---------- */

test('Push: نقاط خاصة/محلية/ملتوية تُرفض نحويًا', () => {
  const keys = makeReceiver('https://push.example.com/x').keys;
  const bad = [
    'http://push.example.com/x',
    'https://127.0.0.1/x',
    'https://127.0.0.1:8443/admin',
    'https://0x7f.0.0.1/x', /* يطبّعها URL إلى 127.0.0.1 */
    'https://2130706433/x', /* 127.0.0.1 كعدد واحد */
    'https://0177.0.0.1/x', /* أوكتال */
    'https://[::1]/x',
    'https://[::ffff:127.0.0.1]/x',
    'https://[fe80::1]/x',
    'https://[fd00::1]/x',
    'https://10.0.0.5/x',
    'https://172.16.0.1/x',
    'https://192.168.1.1/x',
    'https://169.254.169.254/latest/meta-data/',
    'https://100.64.0.1/x',
    'https://0.0.0.0/x',
    'https://localhost/x',
    'https://localhost./x',
    'https://printer.local/x',
    'https://metadata.google.internal/x',
    'https://intranet/x', /* اسم بلا نطاق */
    'https://push.example.com:8443/x', /* منفذ غير 443 */
    'https://user:pass@push.example.com/x',
  ];
  for (const endpoint of bad) {
    assert.equal(pushLib.validateSubscription({ endpoint, keys }), null,
      endpoint);
  }
  /* أنواع شاذة للمفاتيح/النقطة تُرفض لا تُحوَّل */
  assert.equal(pushLib.validateSubscription(
    { endpoint: ['https://push.example.com/x'], keys }), null);
  assert.equal(pushLib.validateSubscription({
    endpoint: 'https://push.example.com/x',
    keys: { p256dh: [keys.p256dh], auth: keys.auth },
  }), null);
  assert.equal(pushLib.validateSubscription({
    endpoint: 'https://push.example.com/x',
    keys: { p256dh: 123, auth: keys.auth },
  }), null);
  /* صالح: نطاق عام وIP عام حرفي */
  assert.ok(pushLib.validateSubscription(
    { endpoint: 'https://push.example.com/x', keys }));
  assert.ok(pushLib.validateSubscription(
    { endpoint: 'https://8.8.8.8/x', keys }));
  assert.equal(pushLib.isPrivateIp('::ffff:8.8.8.8'), false);
  assert.equal(pushLib.isPrivateIp('2001:4860:4860::8888'), false);
  assert.equal(pushLib.isPrivateIp('203.0.113.9'), true);
});

test('Push: فحص DNS عند الاشتراك والإرسال يغلق الباب', async () => {
  const pushKeys = pushLib.generateVapidKeys();
  const cfg = pushLib.pushConfig({
    publicKey: pushKeys.publicKey, privateKey: pushKeys.privateKey,
    subject: 'mailto:owner@example.com',
  });
  const receiver = makeReceiver('https://evil.example.com/sub/1');
  const sub = {
    endpoint: receiver.endpoint,
    p256dh: receiver.keys.p256dh, auth: receiver.keys.auth,
  };
  let fetchCalls = 0;
  const spy = async () => { fetchCalls++; return { status: 201 }; };
  const privateLookup = async () => [{ address: '10.0.0.9', family: 4 }];
  const mixedLookup = async () => [
    { address: '93.184.216.34', family: 4 },
    { address: '192.168.0.1', family: 4 },
  ];
  const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];
  const failLookup = async () => { throw new Error('ENOTFOUND'); };

  for (const lookup of [privateLookup, mixedLookup, failLookup]) {
    assert.equal(await pushLib.resolvePublicPushEndpoint(
      receiver.endpoint, lookup), null);
    const out = await pushLib.sendPush(
      cfg, sub, { title: 'x' }, spy, { lookup });
    assert.equal(out.blocked, true);
  }
  assert.equal(fetchCalls, 0, 'لا POST وصل لأي مضيف محظور');

  /* نقطة داخلية حرفية تُحظر عند الإرسال حتى بلا lookup */
  const internal = await pushLib.sendPush(cfg, {
    ...sub, endpoint: 'https://169.254.169.254/latest/meta-data/',
  }, { title: 'x' }, spy);
  assert.equal(internal.blocked, true);
  assert.equal(fetchCalls, 0);

  /* عام: يُرسل مع منع التحويلات صراحة */
  let seenOpts = null;
  const out = await pushLib.sendPush(cfg, sub, { title: 'x' },
    async (endpoint, opts) => {
      fetchCalls++; seenOpts = opts; return { status: 201 };
    }, { lookup: publicLookup });
  assert.equal(out.status, 201);
  assert.equal(seenOpts.redirect, 'error');
  assert.equal(fetchCalls, 1);
});

test('Push: اشتراك DNS خاص يُرفض، وقديم داخلي يُحذف عند النشر', async () => {
  process.env.ADMIN_EMAIL = 'push-owner@example.com';
  const pushKeys = pushLib.generateVapidKeys();
  const sent = [];
  const ctx = await startApp({
    push: {
      publicKey: pushKeys.publicKey,
      privateKey: pushKeys.privateKey,
      subject: 'mailto:push-owner@example.com',
      fetchImpl: async (endpoint) => {
        sent.push(endpoint); return { status: 201 };
      },
      lookup: async (host) => host === 'evil.example.com'
        ? [{ address: '127.0.0.1', family: 4 }]
        : [{ address: '93.184.216.34', family: 4 }],
    },
  });
  try {
    const evil = await ctx.req('POST', '/api/push/subscribe', {
      subscription: makeReceiver('https://evil.example.com/sub/1'),
      favorites: ['alpha'],
    });
    assert.equal(evil.status, 400, 'DNS يحلّ لمحلي = رفض عند الاشتراك');
    const good = await ctx.req('POST', '/api/push/subscribe', {
      subscription: makeReceiver('https://push.example.com/sub/2'),
      favorites: ['alpha'],
    });
    assert.equal(good.status, 201);

    /* اشتراك قديم داخلي مزروع مباشرة في القاعدة (قبل الحظر) */
    const legacy = makeReceiver('https://127.0.0.1:8787/internal');
    ctx.db.prepare(`INSERT INTO push_subscriptions
      (endpoint, user_id, p256dh, auth, favorites_json, created_at, updated_at)
      VALUES (?, NULL, ?, ?, '["alpha"]', ?, ?)`)
      .run(legacy.endpoint, legacy.keys.p256dh, legacy.keys.auth,
        fakeNow, fakeNow);

    const admin = await ctx.registerVerified(
      'push-owner@example.com', 'pushowner');
    await ctx.req('POST', '/api/admin/catalog/works',
      { id: 'alpha', title: 'Alpha' }, admin.token);
    const ch = await ctx.req('POST', '/api/admin/catalog/works/alpha/chapters',
      { number: 1, published: true, pages: [] }, admin.token);
    assert.equal(ch.status, 201);
    await ctx.app.locals.lastPushPromise;
    assert.deepEqual(sent, ['https://push.example.com/sub/2'],
      'الإرسال للعام فقط، لا POST للداخلي');
    const left = ctx.db.prepare(
      'SELECT endpoint FROM push_subscriptions').all()
      .map((r) => r.endpoint);
    assert.deepEqual(left, ['https://push.example.com/sub/2'],
      'الاشتراك المحظور حُذف');
  } finally {
    delete process.env.ADMIN_EMAIL;
    await ctx.close();
  }
});

/* ---------- 3) حجز الأسماء ---------- */

test('حجز اسم: بلا مصادقة 401، لغيرك 403، لاسمك تأكيد ملكية', async () => {
  const ctx = await startApp();
  try {
    const anon = await ctx.req('POST', '/api/usernames/claim',
      { username: 'desired_name', ownerId: 'attacker-device-1' });
    assert.equal(anon.status, 401);
    const check = await ctx.req('GET', '/api/usernames/desired_name/check');
    assert.equal(check.json.available, true, 'الاسم لم يُحجز للغريب');

    const u = await ctx.registerVerified('claimer@example.com', 'claimer');
    const other = await ctx.req('POST', '/api/usernames/claim',
      { username: 'desired_name' }, u.token);
    assert.equal(other.status, 403);
    const own = await ctx.req('POST', '/api/usernames/claim',
      { username: 'claimer' }, u.token);
    assert.equal(own.status, 200);
    assert.equal(own.json.alreadyYours, true);
  } finally { await ctx.close(); }
});

test('حساب غير مفعّل لا يحجز الاسم للأبد: يتحرر بعد المهلة', async () => {
  const ctx = await startApp();
  try {
    const squat = await ctx.req('POST', '/api/auth/register', {
      email: 'squat@example.com', username: 'wanted_name',
      password: 'reader-pass-1', ...GOOD,
    });
    assert.equal(squat.status, 201);
    const blocked = await ctx.req('POST', '/api/auth/register', {
      email: 'real@example.com', username: 'wanted_name',
      password: 'reader-pass-1', ...GOOD,
    });
    assert.equal(blocked.status, 409, 'محجوز أثناء مهلة التفعيل');
    fakeNow += 73 * 3600 * 1000; /* بعد مهلة 72 ساعة الافتراضية */
    const freed = await ctx.req('POST', '/api/auth/register', {
      email: 'real@example.com', username: 'wanted_name',
      password: 'reader-pass-1', ...GOOD,
    });
    assert.equal(freed.status, 201, 'تحرر الاسم بعد انتهاء المهلة');
  } finally { await ctx.close(); }
});

/* ---------- 4) CSP ---------- */

test('CSP: بصمات sha256 بلا unsafe-inline للسكربت، meta = ترويسة', async () => {
  const ctx = await startApp();
  try {
    const res = await fetch(ctx.base + '/app');
    assert.equal(res.status, 200);
    const csp = res.headers.get('content-security-policy') || '';
    const html = await res.text();
    assert.ok(!/script-src[^;]*unsafe-inline/.test(csp),
      'لا unsafe-inline في script-src: ' + csp);
    assert.ok(!/style-src\s[^;]*unsafe-inline/.test(csp),
      'لا unsafe-inline في style-src نفسه');
    assert.ok(csp.includes("style-src-attr 'unsafe-inline'"),
      'المتبقي الموثق: سمات style فقط');
    assert.ok(!csp.includes(' http:;') && !csp.includes(' http: '),
      'لا http عام في connect-src');
    /* بصمات الترويسة تطابق محتوى الملف فعليًا وتطابق meta */
    for (const tag of ['script', 'style']) {
      const m = new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>')
        .exec(html);
      assert.ok(m, tag + ' داخلي موجود');
      const hash = "'sha256-" + crypto.createHash('sha256')
        .update(m[1], 'utf8').digest('base64') + "'";
      assert.ok(csp.includes(hash), 'بصمة ' + tag + ' في الترويسة');
      assert.ok(html.includes(hash), 'بصمة ' + tag + ' في meta');
    }
    assert.ok(!html.includes('__CSP_'), 'لا عناصر نائبة متبقية');
  } finally { await ctx.close(); }
});

/* ---------- 5) أنواع رقمية شاذة ---------- */

test('قيم رقمية شاذة الأنواع تُرفض في التصويت والتعليق والملف', async () => {
  process.env.ADMIN_EMAIL = 'num-owner@example.com';
  const ctx = await startApp();
  try {
    const admin = await ctx.registerVerified(
      'num-owner@example.com', 'numowner');
    await ctx.req('POST', '/api/admin/catalog/works',
      { id: 'alpha', title: 'Alpha' }, admin.token);
    await ctx.req('POST', '/api/admin/catalog/works/alpha/chapters',
      { number: 1, published: true, pages: [] }, admin.token);
    const u = await ctx.registerVerified('voter@example.com', 'voter');

    const comment = await ctx.req('POST', '/api/works/alpha/comments',
      { text: 'تعليق', chapter: 1 }, u.token);
    assert.equal(comment.status, 201);
    const cid = comment.json.comment.id;
    for (const value of [true, '1', [1], 1.5, '0x1', 2, null]) {
      const r = await ctx.req('POST', '/api/comments/' + cid + '/vote',
        { value }, u.token);
      assert.equal(r.status, 400, 'vote value=' + JSON.stringify(value));
    }
    const okVote = await ctx.req('POST', '/api/comments/' + cid + '/vote',
      { value: 1 }, u.token);
    assert.equal(okVote.status, 200);

    for (const chapter of [true, [2], '0x2', 1.9, '1e3']) {
      const r = await ctx.req('POST', '/api/works/alpha/comments',
        { text: 'x', chapter }, u.token);
      assert.equal(r.status, 400, 'chapter=' + JSON.stringify(chapter));
    }
    for (const avatarGrad of [true, '3', [3], 2.5, 8, -1]) {
      const r = await ctx.req('PATCH', '/api/me/profile',
        { avatarGrad }, u.token);
      assert.equal(r.status, 400,
        'avatarGrad=' + JSON.stringify(avatarGrad));
    }
    const okGrad = await ctx.req('PATCH', '/api/me/profile',
      { avatarGrad: 3 }, u.token);
    assert.equal(okGrad.status, 200);
    assert.equal(okGrad.json.user.avatarGrad, 3);

    /* جلسة قراءة: chapter شاذ مرفوض، وseq شاذ يُهمل لا يُحتسب */
    const badSession = await ctx.req('POST', '/api/reading/sessions',
      { workId: 'alpha', chapter: [1] }, u.token);
    assert.equal(badSession.status, 400);
    const session = await ctx.req('POST', '/api/reading/sessions',
      { workId: 'alpha', chapter: 1 }, u.token);
    assert.equal(session.status, 201);
    fakeNow += 10000;
    const badSeq = await ctx.req('POST',
      '/api/reading/sessions/' + session.json.session.sessionId +
      '/heartbeat', { seq: true, seconds: 999999 }, u.token);
    assert.equal(badSeq.json.ignored, 'duplicate_seq');
    assert.equal(badSeq.json.creditedSeconds, 0);
    const goodSeq = await ctx.req('POST',
      '/api/reading/sessions/' + session.json.session.sessionId +
      '/heartbeat', { seq: 1, seconds: 999999 }, u.token);
    assert.ok(goodSeq.json.creditedSeconds > 0 &&
      goodSeq.json.creditedSeconds <= 45,
      'الاحتساب من طوابع السيرفر وبحد النبضة لا من رقم العميل');
  } finally {
    delete process.env.ADMIN_EMAIL;
    await ctx.close();
  }
});

test('مزامنة: طابع مستقبلي ضخم لا يسمّم السجل', async () => {
  const ctx = await startApp();
  try {
    const u = await ctx.registerVerified('syncer@example.com', 'syncer');
    const poison = await ctx.req('POST', '/api/sync/push', {
      records: [{
        kind: 'favorite', id: 'alpha',
        data: { workId: 'alpha' }, updatedAt: 9999999999999,
      }],
    }, u.token);
    assert.equal(poison.status, 200);
    assert.deepEqual(poison.json.applied, [],
      'طابع مستقبلي ضخم يُهمل فلا يسمّم السجل');
    fakeNow += 60000;
    const normal = await ctx.req('POST', '/api/sync/push', {
      records: [{
        kind: 'favorite', id: 'beta',
        data: { workId: 'beta' }, updatedAt: fakeNow,
      }, {
        kind: 'favorite', id: 'gamma',
        data: { workId: 'gamma' }, updatedAt: '123',
      }],
    }, u.token);
    assert.deepEqual(normal.json.applied, ['favorite:beta'],
      'طابع نصي شاذ يُهمل');
  } finally { await ctx.close(); }
});

test('كتالوج: سنة/رقم فصل بأنواع شاذة تُرفض', () => {
  for (const year of [true, [2024], 2024.5, '0x7e8']) {
    assert.ok(catalogLib.validateWorkInput(
      { title: 'x', year }, false).error, 'year=' + JSON.stringify(year));
  }
  assert.equal(catalogLib.validateWorkInput(
    { title: 'x', year: '2024' }, false).value.year, 2024);
  for (const number of [true, [3], 3.5, '1e2', 0, -1]) {
    assert.ok(catalogLib.validateChapterInput({ number }, false).error,
      'number=' + JSON.stringify(number));
  }
  assert.equal(catalogLib.validateChapterInput(
    { number: 3 }, false).value.number, 3);
  assert.deepEqual(catalogLib.parsePagination(
    { page: ['2'], limit: { x: 1 } }),
    { page: 1, limit: 24, offset: 0 });
});
