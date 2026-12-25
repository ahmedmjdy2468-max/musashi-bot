'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const mailer = require('../lib/mailer');
test('SMTP config: exact env names, Gmail app-password spaces stripped', () => {
  process.env.SMTP_HOST = 'smtp.gmail.com'; process.env.SMTP_PORT = '587';
  process.env.SMTP_SECURE = '0'; process.env.SMTP_USER = ' x@gmail.com ';
  process.env.SMTP_PASS = 'abcd efgh ijkl mnop';
  process.env.MAIL_FROM = 'Musashi <x@gmail.com>';
  const c = mailer.smtpConfig();
  assert.equal(mailer.smtpConfigured(), true);
  assert.equal(c.secure, false); assert.equal(c.user, 'x@gmail.com');
  assert.equal(c.pass, 'abcdefghijklmnop');
});
test('no nodemailer dependency in mailer (hosting installs root deps only)', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../lib/mailer.js'), 'utf8');
  assert.ok(!/^[^*]*require\('nodemailer'\)/m.test(src));
});
