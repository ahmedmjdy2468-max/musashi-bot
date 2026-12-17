'use strict';
/* اختبارات المرحلة أ — حساب سحابي: تحقق بريد برمز مهشّم، اسم مستخدم
 * بصيغة (. _ -) وفحص حي بحد معدل، كلمة مرور 4/4 خادميًا، جنس
 * وتاريخ ميلاد بحد عمر 13، قفل دخول تصاعدي، ترحيل حسابات قائمة
 * كمفعّلة، ومنطق واجهة التسجيل (معايير/نطاقات/قصّ دائري).
 * HTTP حقيقي على قاعدة ذاكرة؛ بديل التطوير يعيد devCode عند NODE_ENV=test هنا. */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

process.env.NODE_ENV = 'test';
delete process.env.SMTP_HOST;
delete process.env.ADMIN_EMAIL;

const { createApp } = require('../app');
const { openDb } = require('../lib/db');
const { hashPassword } = require('../lib/security');

let server, base, db;
const GOOD = { gender: 'male', birth: '2000-01-01' };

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
async function register(email, username, extra) {
  return req('POST', '/api/auth/register', {
    email, username, password: 'reader-pass-1',
    displayName: 'قارئ', ...GOOD, ...(extra || {}),
  });
}

before(async () => {
  db = openDb(':memory:');
  const app = createApp({ db });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('تسجيل كامل: رمز تحقق مهشّم، دخول قبل التفعيل مرفوض، ثم تفعيل ودخول', async () => {
  const reg = await register('phasea@example.com', 'phase.a_1-x');
  assert.equal(reg.status, 201);
  assert.equal(reg.json.verificationRequired, true);
  assert.equal(reg.json.token, undefined, 'لا جلسة قبل التفعيل');
  assert.equal(reg.json.user.emailVerified, false);
  assert.equal(reg.json.user.gender, 'male');
  assert.equal(reg.json.user.birth, '2000-01-01');
  assert.match(reg.json.devCode, /^\d{6}$/, 'بديل تطوير بلا SMTP');

  /* الرمز في القاعدة مهشّم HMAC فقط، لا نصيًا */
  const row = db.prepare('SELECT * FROM email_verifications').get();
  assert.match(row.code_hash, /^[0-9a-f]{64}$/);
  assert.notEqual(row.code_hash, reg.json.devCode);
  assert.ok(row.expires_at > Date.now(), 'له انتهاء صلاحية');

  /* دخول قبل التفعيل: كلمة صحيحة -> 403 واضح، خاطئة -> 401 عام */
  const early = await req('POST', '/api/auth/login',
    { email: 'phasea@example.com', password: 'reader-pass-1' });
  assert.equal(early.status, 403);
  assert.equal(early.json.error, 'email_not_verified');
  assert.equal(early.json.verificationRequired, true);
  const earlyWrong = await req('POST', '/api/auth/login',
    { email: 'phasea@example.com', password: 'wrong-pass-1' });
  assert.equal(earlyWrong.status, 401);
  assert.equal(earlyWrong.json.error, 'invalid_credentials');

  /* ملف عام وترتيب: غير المفعّل لا يظهر */
  const pub = await req('GET', '/api/users/phase.a_1-x');
  assert.equal(pub.status, 404);

  const wrong = await req('POST', '/api/auth/verify-email',
    { email: 'phasea@example.com', code: '000000' === reg.json.devCode ? '111111' : '000000' });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.json.error, 'invalid_code');
  assert.equal(wrong.json.attemptsLeft, 4);

  const ok = await req('POST', '/api/auth/verify-email',
    { email: 'phasea@example.com', code: reg.json.devCode });
  assert.equal(ok.status, 200);
  assert.ok(ok.json.token, 'التفعيل يصدر جلسة');
  assert.equal(ok.json.user.emailVerified, true);

  const me = await req('GET', '/api/auth/me', null, ok.json.token);
  assert.equal(me.json.user.username, 'phase.a_1-x');

  const login = await req('POST', '/api/auth/login',
    { email: 'phase.a_1-x', password: 'reader-pass-1' });
  assert.equal(login.status, 200, 'دخول باسم فيه . _ - يعمل');

  const again = await req('POST', '/api/auth/verify-email',
    { email: 'phasea@example.com', code: reg.json.devCode });
  assert.equal(again.status, 409);
  assert.equal(again.json.error, 'email_already_verified');
});

test('اسم مستخدم: صيغة (. _ -) وتفرّد وحجز وحد معدل فحص', async () => {
  for (const bad of ['ab', 'a'.repeat(33), 'ahmed!', 'a b', 'a@b', 'اسم-عربي']) {
    const r = await req('GET', '/api/usernames/' + encodeURIComponent(bad) + '/check');
    assert.equal(r.status, 400, bad);
    assert.equal(r.json.error, 'invalid_username');
    assert.equal(r.json.valid, false);
  }
  const free = await req('GET', '/api/usernames/new.reader-2/check');
  assert.deepEqual(
    { valid: free.json.valid, available: free.json.available },
    { valid: true, available: true });
  const taken = await req('GET', '/api/usernames/PHASE.A_1-X/check');
  assert.equal(taken.json.available, false, 'تفرّد غير حساس لحالة الأحرف');
  const reserved = await req('GET', '/api/usernames/admin/check');
  assert.equal(reserved.json.available, false);

  const dup = await register('dup@example.com', 'Phase.A_1-X');
  assert.equal(dup.status, 409);
  assert.equal(dup.json.error, 'username_taken');

  /* حد معدل الفحص على نسخة تطبيق جديدة (عدّاد نظيف) */
  process.env.USERNAME_CHECK_RATE_PER_MIN = '3';
  const app2 = createApp({ db: openDb(':memory:') });
  const srv2 = await new Promise((resolve) => {
    const s = app2.listen(0, () => resolve(s));
  });
  try {
    const b2 = 'http://127.0.0.1:' + srv2.address().port;
    const statuses = [];
    for (let i = 0; i < 5; i++) {
      const r = await fetch(b2 + '/api/usernames/reader' + i + '/check');
      statuses.push(r.status);
    }
    assert.deepEqual(statuses.slice(0, 3), [200, 200, 200]);
    assert.equal(statuses[3], 429);
  } finally {
    delete process.env.USERNAME_CHECK_RATE_PER_MIN;
    await new Promise((resolve) => srv2.close(resolve));
  }
});

test('كلمة مرور 4/4 خادميًا: كل معيار ناقص يُرفض ولو تجاوز الواجهة', async () => {
  const cases = [
    ['a1!', 3],            /* قصيرة */
    ['abcdefgh', 2],       /* بلا رقم/رمز */
    ['abcd1234', 3],       /* بلا رمز خاص */
    ['abcd!@#$', 3],       /* بلا رقم */
    ['1234!@#$', 3],       /* بلا حرف */
  ];
  for (let i = 0; i < cases.length; i++) {
    const r = await register('weak' + i + '@example.com', 'weakuser' + i,
      { password: cases[i][0] });
    assert.equal(r.status, 400, cases[i][0]);
    assert.equal(r.json.error, 'weak_password');
    assert.equal(r.json.criteria.score, cases[i][1]);
    assert.equal(r.json.criteria.ok, false);
  }
  const okReg = await register('strong@example.com', 'stronguser',
    { password: 'abcd123!' });
  assert.equal(okReg.status, 201);

  /* الاستعادة تفرض السياسة نفسها */
  const forgot = await req('POST', '/api/auth/forgot',
    { email: 'phasea@example.com' });
  assert.ok(forgot.json.devToken);
  const weakReset = await req('POST', '/api/auth/reset',
    { token: forgot.json.devToken, newPassword: 'onlyletters' });
  assert.equal(weakReset.status, 400);
  assert.equal(weakReset.json.error, 'weak_password');
});

test('جنس وتاريخ ميلاد وعمر 13 خادميًا', async () => {
  const noGender = await req('POST', '/api/auth/register', {
    email: 'nog@example.com', username: 'nogender',
    password: 'reader-pass-1', birth: '2000-01-01',
  });
  assert.equal(noGender.status, 400);
  assert.equal(noGender.json.error, 'invalid_gender');
  const badGender = await register('badg@example.com', 'badgender',
    { gender: 'other' });
  assert.equal(badGender.json.error, 'invalid_gender');

  const badBirth = await register('badb@example.com', 'badbirth',
    { birth: '2000-02-30' });
  assert.equal(badBirth.json.error, 'invalid_birth');
  const noBirth = await req('POST', '/api/auth/register', {
    email: 'nob@example.com', username: 'nobirth',
    password: 'reader-pass-1', gender: 'female',
  });
  assert.equal(noBirth.json.error, 'invalid_birth');

  /* أقل من 13 بيوم واحد يُرفض، و13 تمامًا اليوم يُقبل */
  const t = new Date();
  const fmt = (d) => d.toISOString().slice(0, 10);
  const exactly13 = new Date(Date.UTC(
    t.getUTCFullYear() - 13, t.getUTCMonth(), t.getUTCDate()));
  const under13 = new Date(exactly13.getTime() + 24 * 3600 * 1000);
  const young = await register('young@example.com', 'youngreader',
    { gender: 'female', birth: fmt(under13) });
  assert.equal(young.status, 400);
  assert.equal(young.json.error, 'underage');
  const just13 = await register('just13@example.com', 'just13reader',
    { gender: 'female', birth: fmt(exactly13) });
  assert.equal(just13.status, 201);
});

test('رمز منتهٍ ومحاولات زائدة وإعادة إرسال بمهلة', async () => {
  const reg = await register('expiry@example.com', 'expiryuser');
  assert.equal(reg.status, 201);

  /* إعادة إرسال فورية: مهلة افتراضية 60 ثانية */
  const tooSoon = await req('POST', '/api/auth/resend-verification',
    { email: 'expiry@example.com' });
  assert.equal(tooSoon.status, 429);
  assert.equal(tooSoon.json.error, 'resend_too_soon');
  assert.ok(tooSoon.json.retryAfterSec > 0);

  /* انتهاء الصلاحية */
  db.prepare(`UPDATE email_verifications SET expires_at = ?
    WHERE user_id = (SELECT id FROM users WHERE email = ?)`)
    .run(Date.now() - 1000, 'expiry@example.com');
  const expired = await req('POST', '/api/auth/verify-email',
    { email: 'expiry@example.com', code: reg.json.devCode });
  assert.equal(expired.status, 400);
  assert.equal(expired.json.error, 'code_expired');

  /* إعادة إرسال بعد المهلة (مهلة صفر في الاختبار) تبطل القديم */
  process.env.VERIFY_RESEND_COOLDOWN_SEC = '0';
  try {
    const resent = await req('POST', '/api/auth/resend-verification',
      { email: 'expiry@example.com' });
    assert.equal(resent.status, 200);
    assert.match(resent.json.devCode, /^\d{6}$/);

    /* محاولات خاطئة حتى الحد: الخامسة تقفل الرمز */
    const wrongCode = resent.json.devCode === '000000' ? '111111' : '000000';
    let last;
    for (let i = 0; i < 5; i++) {
      last = await req('POST', '/api/auth/verify-email',
        { email: 'expiry@example.com', code: wrongCode });
    }
    assert.equal(last.status, 429);
    assert.equal(last.json.error, 'too_many_attempts');
    const correctTooLate = await req('POST', '/api/auth/verify-email',
      { email: 'expiry@example.com', code: resent.json.devCode });
    assert.equal(correctTooLate.status, 400, 'الرمز المقفل لا يعمل ولو صحيحًا');

    /* رمز جديد بعد القفل يعمل */
    const resent2 = await req('POST', '/api/auth/resend-verification',
      { email: 'expiry@example.com' });
    const ok = await req('POST', '/api/auth/verify-email',
      { email: 'expiry@example.com', code: resent2.json.devCode });
    assert.equal(ok.status, 200);
  } finally {
    delete process.env.VERIFY_RESEND_COOLDOWN_SEC;
  }

  /* إعادة إرسال لبريد غير موجود: رد عام بلا كشف وبلا رمز */
  const ghost = await req('POST', '/api/auth/resend-verification',
    { email: 'ghost@example.com' });
  assert.equal(ghost.status, 200);
  assert.equal(ghost.json.devCode, undefined);
});

test('إنتاج بلا SMTP: لا يُسرَّب رمز تحقق ولا استعادة في الرد أبدًا', async () => {
  process.env.NODE_ENV = 'production';
  try {
    const reg = await register('prod@example.com', 'produser');
    assert.equal(reg.status, 201);
    assert.equal(reg.json.devCode, undefined);
    assert.equal(reg.json.mailSent, false);
    const forgot = await req('POST', '/api/auth/forgot',
      { email: 'phasea@example.com' });
    assert.equal(forgot.json.devToken, undefined);
    const ghost = await req('POST', '/api/auth/forgot',
      { email: 'ghost2@example.com' });
    assert.equal(ghost.json.ok, forgot.json.ok, 'لا كشف لوجود الحساب');
  } finally {
    process.env.NODE_ENV = 'test';
  }
});

test('ترحيل حسابات قائمة: مفعّلة تلقائيًا ولا تُقفل، والجديد يبقى غير مفعّل', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manga-phasea-'));
  const dbPath = path.join(tmpDir, 'old.db');
  try {
    /* قاعدة بمخطط ما قبل المرحلة أ (بلا email_verified_at) */
    const { DatabaseSync } = require('node:sqlite');
    const old = new DatabaseSync(dbPath);
    old.exec(`CREATE TABLE users (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user',
      bio TEXT NOT NULL DEFAULT '', gender TEXT NOT NULL DEFAULT '',
      birth TEXT NOT NULL DEFAULT '',
      avatar_grad INTEGER NOT NULL DEFAULT 0,
      cover_grad INTEGER NOT NULL DEFAULT 0,
      privacy_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);`);
    const created = Date.now() - 86400000;
    old.prepare(`INSERT INTO users (id, email, username, display_name,
      password_hash, role, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'admin', ?, ?)`)
      .run('u-old', 'old@example.com', 'oldreader', 'قارئ قديم',
        await hashPassword('old-pass-123'), created, created);
    old.close();

    const migrated = openDb(dbPath);
    const row = migrated.prepare(
      'SELECT email_verified_at FROM users WHERE id = ?').get('u-old');
    assert.equal(row.email_verified_at, created, 'القديم مفعّل بوقت إنشائه');
    migrated.close();

    const app = createApp({ dbPath });
    const srv = await new Promise((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const b = 'http://127.0.0.1:' + srv.address().port;
    try {
      const login = await fetch(b + '/api/auth/login', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          { email: 'old@example.com', password: 'old-pass-123' }),
      });
      assert.equal(login.status, 200, 'الحساب القديم يدخل بلا رمز');
      const reg = await fetch(b + '/api/auth/register', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'new@example.com', username: 'newreader',
          password: 'reader-pass-1', gender: 'female', birth: '2001-01-01',
        }),
      });
      assert.equal(reg.status, 201);
    } finally {
      await new Promise((resolve) => srv.close(resolve));
    }
    /* إعادة فتح القاعدة لا تفعّل الجديد غير المفعّل */
    const reopened = openDb(dbPath);
    const newRow = reopened.prepare(
      "SELECT email_verified_at FROM users WHERE email = 'new@example.com'")
      .get();
    assert.equal(newRow.email_verified_at, null);
    reopened.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('قفل دخول تصاعدي لكل حساب، وحساب آخر من نفس IP لا يُقفل', async () => {
  db.prepare('DELETE FROM login_failures').run();
  const reg = await register('lock@example.com', 'lockuser');
  const verified = await req('POST', '/api/auth/verify-email',
    { email: 'lock@example.com', code: reg.json.devCode });
  assert.equal(verified.status, 200);

  for (let i = 0; i < 5; i++) {
    const bad = await req('POST', '/api/auth/login',
      { email: 'lock@example.com', password: 'wrong-pass-' + i });
    assert.equal(bad.status, 401);
  }
  const locked = await req('POST', '/api/auth/login',
    { email: 'lock@example.com', password: 'reader-pass-1' });
  assert.equal(locked.status, 429, 'حتى كلمة المرور الصحيحة تُرفض أثناء القفل');
  assert.equal(locked.json.error, 'login_locked');
  assert.ok(locked.json.retryAfterSec > 0);

  const other = await req('POST', '/api/auth/login',
    { email: 'phasea@example.com', password: 'reader-pass-1' });
  assert.equal(other.status, 200, 'عتبة IP أعلى فلا يُقفل الجميع');
});

/* ---------- منطق واجهة التسجيل (تحميل سكربت index.html فعليًا) ---------- */
function loadFrontend() {
  const html = fs.readFileSync(
    path.join(__dirname, '..', '..', 'index.html'), 'utf8');
  const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
  const storage = new Map([
    ['regressor_backend_url', 'http://localhost:8787'],
  ]);
  const makeElement = () => ({
    innerHTML: '', textContent: '', className: '', value: '', style: {},
    dataset: {},
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); },
      remove(c) { this._set.delete(c); },
      toggle(c, force) { if (force) this._set.add(c); else this._set.delete(c); },
      contains(c) { return this._set.has(c); },
    },
    setAttribute() {}, getAttribute() { return null; },
    querySelector() { return makeElement(); },
    querySelectorAll() { return []; },
    appendChild() {}, remove() {}, focus() {}, blur() {}, click() {},
    addEventListener() {}, removeEventListener() {},
    closest() { return null; },
  });
  const elements = new Map();
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    Promise, JSON, Math, Date, Object, Array, String, Number, Boolean,
    RegExp, Error, Map, Set, Uint8Array, Uint32Array, Blob, URL,
    AbortController, performance, crypto: require('node:crypto').webcrypto,
    navigator: { language: 'ar' },
    location: { hash: '', hostname: 'example.com', href: 'https://example.com/' },
    history: { pushState() {}, replaceState() {}, back() {}, forward() {} },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
    },
    document: {
      body: makeElement(),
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
    fetch: () => Promise.reject(new Error('offline in test')),
    Image: class { set src(v) { this._src = v; } get src() { return this._src; } },
    FileReader: class {},
    alert() {},
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.scrollTo = () => {};
  sandbox.addEventListener = () => {};
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox, { filename: 'index.html-script.js' });
  sandbox.stopTimers();
  return sandbox;
}

test('واجهة: معايير كلمة مرور ونطاقات بريد واسم وعمر وقصّ دائري', () => {
  const ctx = loadFrontend();
  assert.deepEqual(
    { ...ctx.passwordCriteria('') },
    { length: false, letter: false, digit: false, special: false, score: 0, ok: false });
  assert.equal(ctx.passwordCriteria('abcd123!').score, 4);
  assert.equal(ctx.passwordCriteria('abcd123!').ok, true);
  assert.equal(ctx.passwordCriteria('abcdefgh').score, 2);

  assert.equal(ctx.emailWithDomain('ahmed', 'gmail.com'), 'ahmed@gmail.com');
  assert.equal(ctx.emailWithDomain('ahmed@', 'outlook.com'), 'ahmed@outlook.com');
  assert.equal(ctx.emailWithDomain('ahmed@hot', 'hotmail.com'), 'ahmed@hotmail.com');
  assert.equal(ctx.emailWithDomain('ahmed@gmail.com', 'microsoft.com'),
    'ahmed@microsoft.com');
  assert.deepEqual(
    ctx.EMAIL_DOMAIN_SUGGESTIONS.map((d) => d[0]),
    ['Gmail', 'Outlook', 'Hotmail', 'Microsoft']);

  assert.equal(ctx.isValidUsername('a.b_c-d'), true);
  assert.equal(ctx.isValidUsername('Ahmed.1'), true, 'تطبيع لصغيرة');
  assert.equal(ctx.isValidUsername('ab'), false);
  assert.equal(ctx.isValidUsername('a b'), false);

  const t = new Date();
  const exactly13 = new Date(Date.UTC(
    t.getUTCFullYear() - 13, t.getUTCMonth(), t.getUTCDate()));
  assert.equal(ctx.birthAgeOk(exactly13.toISOString().slice(0, 10)), true);
  assert.equal(ctx.birthAgeOk(
    new Date(exactly13.getTime() + 86400000).toISOString().slice(0, 10)), false);

  /* قصّ دائري: تقييد الإزاحة والتكبير داخل الدائرة */
  const c = { imgW: 800, imgH: 400, view: 264, scale: 0.01, tx: 50, ty: 50 };
  ctx.clampCropState(c);
  assert.equal(c.scale, 264 / 400, 'أدنى تكبير يغطي الدائرة');
  assert.equal(c.tx, 0);
  assert.equal(c.ty, 0);
  const r = ctx.cropSourceRect(
    { imgW: 800, imgH: 400, view: 264, scale: 264 / 400, tx: -100, ty: 0 });
  assert.equal(Math.round(r.w), 400);
  assert.equal(Math.round(r.h), 400);
  assert.ok(r.x > 0 && r.x + r.w <= 800);
});

test('واجهة: شاشة إنشاء حساب كاملة ولوحة تفعيل، عربي وإنجليزي', () => {
  const ctx = loadFrontend();
  ctx.ui.authTab = 'register';
  const ar = ctx.vAuth();
  for (const needle of [
    'regAvatarFile', 'reg-avatar-cam', 'regName', 'regUser',
    'regUserStatus', 'regEmail', 'data-action="email-domain"',
    'gmail.com', 'outlook.com', 'hotmail.com', 'microsoft.com',
    'regPass', 'toggle-password', 'regPassCriteria', 'data-crit="special"',
    'name="regGender"', 'value="male"', 'value="female"', 'regBirth',
    'id="regSubmit" disabled',
  ]) assert.ok(ar.includes(needle), 'AR ينقصه ' + needle);
  assert.ok(ar.includes('0 من 4'), 'عداد معايير يبدأ 0 من 4');

  ctx.ui.pendingVerify = {
    email: 'a@example.com', devCode: '123456', resendAfterSec: 60,
  };
  ctx.ui.authTab = 'verify';
  const verify = ctx.vAuth();
  assert.ok(verify.includes('verifyCode'));
  assert.ok(verify.includes('resend-code'));
  assert.ok(verify.includes('123456'), 'رمز التطوير ظاهر في وضع التطوير');

  ctx.S.settings.lang = 'en';
  ctx.ui.authTab = 'register';
  const en = ctx.vAuth();
  assert.ok(!/[\u0600-\u06FF]/.test(en), 'EN بلا عربي واجهة');
  assert.ok(en.includes('0 of 4'));
  assert.ok(en.includes('Create account and send verification code'));
});
