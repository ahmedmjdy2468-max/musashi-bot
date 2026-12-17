'use strict';
/* حارس SMTP/الإنتاج: رموز التحقق والاستعادة (devCode/devToken) لا
 * تظهر في الرد إلا عند NODE_ENV=development/test صراحةً. غياب
 * NODE_ENV (حال الاستضافة قبل إصلاح المشرف) = لا تسريب، وفشل إرسال
 * SMTP المضبوط لا يفتح البديل أيضًا. SMTP ناقص (مضيف بلا مصادقة)
 * = غير مضبوط وmailSent=false بصدق. */
const { test, before, after } = require('node:test');
const assert = require('node:assert');

process.env.NODE_ENV = 'test';
for (const k of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER',
  'SMTP_PASS', 'MAIL_FROM', 'ADMIN_EMAIL']) delete process.env[k];

const { createApp } = require('../app');
const { openDb } = require('../lib/db');
const mailer = require('../lib/mailer');

let server, base;
const GOOD = { gender: 'male', birth: '2000-01-01' };

async function req(method, url, body) {
  const res = await fetch(base + url, {
    method, headers: { 'content-type': 'application/json' },
    body: body == null ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch (e) { /* بلا جسم */ }
  return { status: res.status, json };
}
function register(email, username) {
  return req('POST', '/api/auth/register', {
    email, username, password: 'reader-pass-1',
    displayName: 'قارئ', ...GOOD,
  });
}
function clearSmtp() {
  for (const k of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS']) {
    delete process.env[k];
  }
}
/* SMTP مكتمل الشكل لكن الإرسال يفشل فورًا (منفذ مغلق محليًا) */
function failingSmtp() {
  process.env.SMTP_HOST = '127.0.0.1';
  process.env.SMTP_PORT = '1';
  process.env.SMTP_USER = 'you@gmail.com';
  process.env.SMTP_PASS = 'app-password-placeholder';
}

before(async () => {
  const app = createApp({ db: openDb(':memory:') });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  process.env.NODE_ENV = 'test';
  clearSmtp();
  await new Promise((resolve) => server.close(resolve));
});

test('وحدة: isDevFallback صريح فقط، وsmtpConfigured يتطلب HOST+USER+PASS', () => {
  for (const [env, want] of [[undefined, false], ['production', false],
    ['staging', false], ['development', true], ['test', true]]) {
    if (env === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = env;
    assert.equal(mailer.isDevFallback(), want, 'NODE_ENV=' + env);
  }
  process.env.NODE_ENV = 'test';
  clearSmtp();
  assert.equal(mailer.smtpConfigured(), false, 'لا شيء');
  process.env.SMTP_HOST = 'smtp.gmail.com';
  assert.equal(mailer.smtpConfigured(), false, 'مضيف وحده لا يكفي');
  process.env.SMTP_USER = 'you@gmail.com';
  assert.equal(mailer.smtpConfigured(), false, 'بلا كلمة مرور لا يكفي');
  process.env.SMTP_PASS = 'app-password-placeholder';
  assert.equal(mailer.smtpConfigured(), true, 'الثلاثة معًا');
  clearSmtp();
});

test('NODE_ENV غير مضبوط وبلا SMTP: لا devCode ولا devToken', async () => {
  delete process.env.NODE_ENV;
  clearSmtp();
  try {
    const reg = await register('unset@example.com', 'unsetuser');
    assert.equal(reg.status, 201);
    assert.equal(reg.json.devCode, undefined);
    assert.equal(reg.json.mailSent, false);
    const forgot = await req('POST', '/api/auth/forgot',
      { email: 'unset@example.com' });
    assert.equal(forgot.json.ok, true);
    assert.equal(forgot.json.devToken, undefined);
  } finally { process.env.NODE_ENV = 'test'; }
});

test('SMTP مضبوط والإرسال يفشل: لا تسريب في production ولا عند غياب NODE_ENV', async () => {
  failingSmtp();
  try {
    process.env.NODE_ENV = 'production';
    const reg = await register('prodfail@example.com', 'prodfail');
    assert.equal(reg.status, 201);
    assert.equal(reg.json.devCode, undefined);
    assert.equal(reg.json.mailSent, false);
    const forgot = await req('POST', '/api/auth/forgot',
      { email: 'prodfail@example.com' });
    assert.equal(forgot.json.devToken, undefined);

    delete process.env.NODE_ENV;
    const reg2 = await register('unsetfail@example.com', 'unsetfail');
    assert.equal(reg2.status, 201);
    assert.equal(reg2.json.devCode, undefined);
    assert.equal(reg2.json.mailSent, false);
    const forgot2 = await req('POST', '/api/auth/forgot',
      { email: 'unsetfail@example.com' });
    assert.equal(forgot2.json.devToken, undefined);
  } finally {
    process.env.NODE_ENV = 'test';
    clearSmtp();
  }
});

test('SMTP ناقص (مضيف فقط) في production: mailSent=false ولا رمز', async () => {
  process.env.NODE_ENV = 'production';
  clearSmtp();
  process.env.SMTP_HOST = 'smtp.gmail.com';
  try {
    const reg = await register('hostonly@example.com', 'hostonly');
    assert.equal(reg.status, 201);
    assert.equal(reg.json.devCode, undefined);
    assert.equal(reg.json.mailSent, false);
  } finally {
    process.env.NODE_ENV = 'test';
    clearSmtp();
  }
});

test('development/test صراحةً: بديل التطوير ما زال يعمل بلا SMTP', async () => {
  clearSmtp();
  process.env.NODE_ENV = 'development';
  try {
    const reg = await register('devmode@example.com', 'devmode');
    assert.equal(reg.status, 201);
    assert.match(reg.json.devCode, /^\d{6}$/);
    process.env.NODE_ENV = 'test';
    const forgot = await req('POST', '/api/auth/forgot',
      { email: 'devmode@example.com' });
    assert.ok(forgot.json.devToken, 'devToken في test');
  } finally { process.env.NODE_ENV = 'test'; }
});
