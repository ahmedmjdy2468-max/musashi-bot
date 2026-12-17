'use strict';
/* الصفحات القانونية + حذف حساب المانجا الحقيقي.
 * باكند HTTP حقيقي على قاعدة ذاكرة وبيانات تجريبية فقط، وواجهة
 * index.html المبنية تُحمَّل في vm ببدائل DOM خفيفة (كنمط frontend.test).
 * التشغيل: node --test test/legal.test.js (من مجلد backend) */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

process.env.NODE_ENV = 'test';
delete process.env.SMTP_HOST;
process.env.ADMIN_EMAIL = 'keeper@example.com';

const { createApp } = require('../app');
const { openDb } = require('../lib/db');

let server, base, db;
const PASS = 'Reader-pass-1';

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
async function makeUser(email, username) {
  const reg = await req('POST', '/api/auth/register', {
    email, username, password: PASS, displayName: username,
    gender: 'male', birth: '2000-01-01',
  });
  assert.equal(reg.status, 201, JSON.stringify(reg.json));
  const ver = await req('POST', '/api/auth/verify-email',
    { email, code: reg.json.devCode });
  assert.equal(ver.status, 200, JSON.stringify(ver.json));
  return { id: reg.json.user.id, token: ver.json.token };
}
const count = (sql, ...args) =>
  db.prepare(sql).get(...args).c;

before(async () => {
  db = openDb(':memory:');
  const app = createApp({ db });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('حذف الحساب: بلا مصادقة/بلا كلمة مرور/كلمة خاطئة تُرفض ولا تحذف', async () => {
  const keeper = await makeUser('keeper@example.com', 'keeper1');
  const gone = await makeUser('gone@example.com', 'goneuser1');
  global.__keeper = keeper; global.__gone = gone;

  const noAuth = await req('POST', '/api/auth/delete-account',
    { password: PASS });
  assert.equal(noAuth.status, 401);

  const noPass = await req('POST', '/api/auth/delete-account', {},
    gone.token);
  assert.equal(noPass.status, 400);
  assert.equal(noPass.json.error, 'password_required');

  const wrong = await req('POST', '/api/auth/delete-account',
    { password: 'Wrong-pass-9' }, gone.token);
  assert.equal(wrong.status, 401);
  assert.equal(wrong.json.error, 'invalid_password');

  /* الحساب والجلسة سليمان بعد الرفض */
  assert.equal(count('SELECT COUNT(*) c FROM users WHERE id=?', gone.id), 1);
  const me = await req('GET', '/api/auth/me', null, gone.token);
  assert.equal(me.status, 200);
});

test('حذف الحساب: كلمة صحيحة تحذف المستخدم وبياناته وتُلغي الجلسة دون كسر غيره', async () => {
  const keeper = global.__keeper, gone = global.__gone;
  const t0 = Date.now();
  /* بيانات مرتبطة حقيقية عبر API */
  const comment = await req('POST', '/api/works/hunter/comments',
    { text: 'تعليق سيُحذف مع الحساب' }, gone.token);
  assert.equal(comment.status, 201, JSON.stringify(comment.json));
  const keeperComment = await req('POST', '/api/works/hunter/comments',
    { text: 'تعليق يبقى' }, keeper.token);
  assert.equal(keeperComment.status, 201);
  const sync = await req('POST', '/api/sync/push', {
    records: [{ kind: 'list', id: 'list1',
      data: { name: 'قائمتي' }, updatedAt: t0 }],
  }, gone.token);
  assert.equal(sync.status, 200, JSON.stringify(sync.json));
  /* صفوف مرتبطة لا يصنعها API بسهولة في الاختبار: رموز/جلسة إضافية/
     Push/إشعار عنه عند غيره/بلاغ صفحة/عمل كتالوج منسوب له */
  const now = Date.now();
  db.prepare(`INSERT INTO password_resets
    (id,user_id,token_hash,created_at,expires_at) VALUES (?,?,?,?,?)`)
    .run('r-test', gone.id, 'x'.repeat(64), now, now + 3600e3);
  db.prepare(`INSERT INTO push_subscriptions
    (endpoint,user_id,p256dh,auth,created_at,updated_at)
    VALUES (?,?,?,?,?,?)`)
    .run('https://push.example/gone', gone.id, 'k', 'a', now, now);
  db.prepare(`INSERT INTO notifications
    (id,user_id,kind,type,actor_id,data_json,created_at)
    VALUES (?,?,?,?,?,?,?)`)
    .run('nt-test', keeper.id, 'interactions', 'comment_like', gone.id,
      JSON.stringify({ actorName: 'goneuser1' }), now);
  db.prepare(`INSERT INTO page_reports
    (id,work_id,chapter_number,page_number,reporter_user_id,reporter_key,
     reason,created_at) VALUES (?,?,?,?,?,?,?,?)`)
    .run('pr-test', 'hunter', 1, 1, gone.id, 'user:' + gone.id, '', now);
  db.prepare(`INSERT INTO catalog_works
    (id,title,created_by,created_at,updated_at) VALUES (?,?,?,?,?)`)
    .run('work-test', 'عمل مرخّص', gone.id, now, now);

  const del = await req('POST', '/api/auth/delete-account',
    { password: PASS }, gone.token);
  assert.equal(del.status, 200, JSON.stringify(del.json));
  assert.equal(del.json.ok, true);

  /* الجلسة ملغاة فعليًا والدخول مستحيل */
  const me = await req('GET', '/api/auth/me', null, gone.token);
  assert.equal(me.status, 401);
  const login = await req('POST', '/api/auth/login',
    { email: 'gone@example.com', password: PASS });
  assert.equal(login.status, 401);

  /* لا أثر للمستخدم ولا لبياناته المرتبطة */
  for (const [table, col] of [
    ['users', 'id'], ['sessions', 'user_id'],
    ['email_verifications', 'user_id'], ['password_resets', 'user_id'],
    ['sync_records', 'user_id'], ['comments', 'user_id'],
    ['push_subscriptions', 'user_id'], ['notifications', 'user_id'],
    ['username_claims', 'owner_id'],
  ]) {
    assert.equal(
      count(`SELECT COUNT(*) c FROM ${table} WHERE ${col}=?`, gone.id), 0,
      table + ' ما زال فيه صف للمحذوف');
  }
  assert.equal(count(
    'SELECT COUNT(*) c FROM notifications WHERE actor_id=?', gone.id), 0,
    'إشعار عند غيره ما زال يحمل اسمه');
  assert.equal(count(
    "SELECT COUNT(*) c FROM login_failures WHERE key=?",
    'acct:' + gone.id), 0);
  const report = db.prepare(
    'SELECT reporter_user_id, reporter_key FROM page_reports WHERE id=?')
    .get('pr-test');
  assert.equal(report.reporter_user_id, null);
  assert.equal(report.reporter_key, 'deleted-user');
  const work = db.prepare(
    'SELECT created_by FROM catalog_works WHERE id=?').get('work-test');
  assert.equal(work.created_by, null, 'العمل المرخّص يبقى بلا منشئ');

  /* غيره سليم: حسابه وتعليقه وجلسته */
  assert.equal(count('SELECT COUNT(*) c FROM users WHERE id=?', keeper.id), 1);
  assert.equal(count(
    'SELECT COUNT(*) c FROM comments WHERE user_id=?', keeper.id), 1);
  const keeperMe = await req('GET', '/api/auth/me', null, keeper.token);
  assert.equal(keeperMe.status, 200);

  /* اسم المستخدم تحرّر */
  const check = await req('GET', '/api/usernames/goneuser1/check');
  assert.equal(check.json.available, true);
});

/* ---------- الواجهة المبنية ---------- */
const html = fs.readFileSync(
  path.join(__dirname, '..', '..', 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];

function makeElement() {
  return {
    innerHTML: '', textContent: '', className: '', value: '',
    style: {}, children: [], dataset: {},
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
    scrollTo() {}, setPointerCapture() {},
    closest() { return null; }, scrollIntoView() {},
  };
}
function loadFrontend() {
  const storage = new Map();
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
  sandbox.__elements = elements;
  return sandbox;
}

test('الصفحات القانونية: مسارات ومحتوى كامل وروابط', () => {
  const ctx = loadFrontend();
  for (const v of ['privacy', 'terms', 'copyright']) {
    assert.equal(ctx.parseHash('#/' + v).view, v, 'مسار #/' + v);
    assert.equal(ctx.routeToHash({ view: v }), '#/' + v);
  }
  /* فتح مباشر قبل تهيئة ثوابت الوحدة الأخيرة: تهيئة كسولة */
  ctx.LEGAL_PAGES = undefined; ctx.LEGAL_EMAIL = undefined;
  ctx.LEGAL_OPERATOR = undefined; ctx.LEGAL_DATE = undefined;
  const privacy = ctx.vPrivacy();
  for (const s of ['سياسة الخصوصية', 'أحمد (موساشي)',
    'musashiwebsite.com@gmail.com', '18 ديسمبر 2026',
    'المانجا من الإعدادات ← حذف الحساب', '13 سنة']) {
    assert.ok(privacy.includes(s), 'الخصوصية ينقصها: ' + s);
  }
  const terms = ctx.vTerms();
  for (const s of ['شروط الاستخدام', 'قواعد المجتمع', 'المون',
    'ليس لها أي قيمة مالية', 'الغاتشا', 'قوانين سلطنة عُمان']) {
    assert.ok(terms.includes(s), 'الشروط ينقصها: ' + s);
  }
  const copyright = ctx.vCopyright();
  for (const s of ['إبلاغ حقوق النشر', 'musashiwebsite.com@gmail.com',
    'رابط المحتوى المخالف']) {
    assert.ok(copyright.includes(s), 'الحقوق ينقصها: ' + s);
  }
  /* روابط متبادلة + درج + إعدادات */
  for (const page of [privacy, terms, copyright]) {
    for (const v of ['privacy', 'terms', 'copyright']) {
      assert.ok(page.includes('data-id="' + v + '"'),
        'رابط ' + v + ' مفقود من صفحة قانونية');
    }
  }
  ctx.renderDrawer();
  const drawer = ctx.__elements.get('#drawer').innerHTML;
  for (const v of ['privacy', 'terms', 'copyright']) {
    assert.ok(drawer.includes('data-id="' + v + '"'),
      'رابط الدرج مفقود: ' + v);
  }
  const settings = ctx.legalSettingsHTML();
  for (const v of ['privacy', 'terms', 'copyright']) {
    assert.ok(settings.includes('data-id="' + v + '"'),
      'رابط الإعدادات مفقود: ' + v);
  }
  /* ضيف: لا زر حذف حساب */
  assert.ok(!settings.includes('data-action="delete-account"'));
});

test('خانة موافقة التسجيل إلزامية وتربط الشروط والخصوصية', () => {
  const ctx = loadFrontend();
  const consent = ctx.registerConsentHTML();
  assert.ok(consent.includes('type="checkbox" id="regConsent" required'));
  assert.ok(consent.includes('href="#/terms"'));
  assert.ok(consent.includes('href="#/privacy"'));
  /* النموذج المبني يستدعيها والحارس قبل الإرسال */
  assert.ok(html.includes('registerConsentHTML()+'));
  assert.ok(html.includes('if(!registerConsentOk())return;'));
  /* بلا خانة معلّمة: الحارس يرفض (عنصر وهمي غير معلّم) */
  assert.equal(ctx.registerConsentOk(), false);
});
