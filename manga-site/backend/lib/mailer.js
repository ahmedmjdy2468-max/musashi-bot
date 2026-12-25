'use strict';
/*
 * إرسال بريد استعادة كلمة المرور ورمز تحقق البريد (المرحلة أ)
 * عبر SMTP اختياري من متغيرات البيئة:
 *   SMTP_HOST, SMTP_PORT (افتراضي 587), SMTP_SECURE=1 للمنفذ 465,
 *   SMTP_USER, SMTP_PASS, MAIL_FROM
 * بلا SMTP كامل: بديل التطوير (devToken/devCode في رد الطلب وطباعته
 * في السجل) يعمل فقط إن كان NODE_ENV مضبوطًا صراحةً على
 * development أو test. في production — وكذلك إن لم يُضبط NODE_ENV
 * أصلًا (حال الاستضافة عادةً) — لا يُسرَّب الرمز أبدًا في الرد
 * ويُسجَّل تحذير فقط؛ اضبط SMTP قبل الإطلاق وإلا لن تصل رموز
 * التحقق/الاستعادة للمستخدمين.
 * SMTP يُعدّ مضبوطًا فقط باكتمال HOST+USER+PASS معًا (Gmail وكل
 * المزوّدين العمليين يتطلبون مصادقة)؛ مضيف وحده = غير مضبوط،
 * فيكون mailSent=false بصدق بدل فشل إرسال صامت.
 */
function smtpConfigured() {
  return !!(String(process.env.SMTP_HOST || '').trim() &&
    String(process.env.SMTP_USER || '').trim() &&
    String(process.env.SMTP_PASS || '').trim());
}
function isProduction() {
  return process.env.NODE_ENV === 'production';
}
/* بديل التطوير مفتوح صراحةً فقط — غياب NODE_ENV يعني إنتاجًا آمنًا */
function isDevFallback() {
  return process.env.NODE_ENV === 'development' ||
    process.env.NODE_ENV === 'test';
}

/* إرسال SMTP مباشر بلا اعتماديات: nodemailer معلن في package.json
 * الباكند المنفصل، والاستضافة تثبّت اعتماديات الجذر فقط، فكان
 * require('nodemailer') يفشل MODULE_NOT_FOUND ولا يصل أي بريد.
 * كلمات سر تطبيقات Gmail تُعرض بمسافات (xxxx xxxx...) — تُزال. */
function smtpConfig() {
  const port = Number(process.env.SMTP_PORT) || 587;
  return {
    host: String(process.env.SMTP_HOST || '').trim(), port,
    secure: process.env.SMTP_SECURE === '1' || process.env.SMTP_SECURE === 'true' || port === 465,
    user: String(process.env.SMTP_USER || '').trim(),
    pass: String(process.env.SMTP_PASS || '').replace(/\s+/g, ''),
    from: String(process.env.MAIL_FROM || process.env.SMTP_USER || '').trim(),
  };
}
async function rawSendMail(opts) {
  const net = require('node:net'), tls = require('node:tls'), crypto = require('node:crypto');
  const cfg = smtpConfig();
  const fromAddr = (/<([^>]+)>/.exec(cfg.from) || [])[1] || cfg.user;
  let sock = cfg.secure
    ? tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host })
    : net.connect({ host: cfg.host, port: cfg.port });
  let buf = ''; const waiters = [];
  const attach = sk => { sk.on('data', d => { buf += d.toString();
    let i; while ((i = buf.indexOf('\r\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 2);
      if (/^\d{3} /.test(line) && waiters.length) waiters.shift()(line); } });
    sk.on('error', e => { while (waiters.length) waiters.shift()('599 ' + (e.code || 'error')); }); };
  attach(sock);
  const reply = () => new Promise(r => { const t = setTimeout(() => r('599 timeout'), 12000);
    waiters.push(l => { clearTimeout(t); r(l); }); });
  const cmd = async c => { sock.write(c + '\r\n'); return reply(); };
  const ok = l => /^[23]/.test(l);
  const fail = (stage, line) => { const e = new Error(stage); e.responseCode = Number(String(line).slice(0, 3)) || undefined; e.code = stage; throw e; };
  try {
    const greet = await reply(); if (!ok(greet)) fail('greeting', greet);
    await cmd('EHLO musashi-manga');
    if (!cfg.secure) {
      const r = await cmd('STARTTLS'); if (!ok(r)) fail('starttls', r);
      const plain = sock; plain.removeAllListeners('data'); buf = '';
      sock = tls.connect({ socket: plain, servername: cfg.host });
      await new Promise((res, rej) => { sock.once('secureConnect', res); sock.once('error', rej); });
      attach(sock); await cmd('EHLO musashi-manga');
    }
    let r = await cmd('AUTH LOGIN'); if (!ok(r)) fail('auth', r);
    r = await cmd(Buffer.from(cfg.user).toString('base64')); if (!ok(r)) fail('auth-user', r);
    r = await cmd(Buffer.from(cfg.pass).toString('base64')); if (!ok(r)) fail('auth-pass', r);
    r = await cmd(`MAIL FROM:<${fromAddr}>`); if (!ok(r)) fail('mail-from', r);
    r = await cmd(`RCPT TO:<${opts.to}>`); if (!ok(r)) fail('rcpt', r);
    r = await cmd('DATA'); if (!/^3/.test(r)) fail('data', r);
    const fromName = (cfg.from.replace(/<[^>]*>/, '').trim() || 'Musashi');
    const fromHeader = /^[\x20-\x7e]*$/.test(fromName) ? `${fromName} <${fromAddr}>`
      : `=?UTF-8?B?${Buffer.from(fromName).toString('base64')}?= <${fromAddr}>`;
    const body64 = Buffer.from(String(opts.text), 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n');
    const msg = `From: ${fromHeader}\r\nTo: ${opts.to}\r\nSubject: =?UTF-8?B?${Buffer.from(opts.subject).toString('base64')}?=` +
      `\r\nDate: ${new Date().toUTCString()}\r\nMessage-ID: <${crypto.randomBytes(12).toString('hex')}@${(fromAddr.split('@')[1] || 'musashi.local')}>` +
      `\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${body64}\r\n.`;
    r = await cmd(msg); if (!ok(r)) fail('send', r);
    await cmd('QUIT');
  } finally { try { sock.destroy(); } catch {} }
}
function mailFrom() {
  return process.env.MAIL_FROM || process.env.SMTP_USER || 'no-reply@localhost';
}

let lastMailResult = { at: 0, ok: null, stage: 'never', code: '' };
function mailLog(stage, err) {
  const code = String(err?.responseCode || err?.code || '').slice(0, 24);
  lastMailResult = { at: Date.now(), ok: stage === 'sent', stage, code };
  console.warn(`[manga-mail] ${stage}${code ? ' code=' + code : ''} host=${process.env.SMTP_HOST || '-'} port=${process.env.SMTP_PORT || 587}`);
}
async function deliver(opts) {
  if (!smtpConfigured()) { mailLog('not-configured'); return { sent: false, reason: 'smtp_not_configured' }; }
  try { await rawSendMail(opts); mailLog('sent'); return { sent: true }; }
  catch (e) { mailLog('failed', e); return { sent: false, reason: 'mail_failed' }; }
}
async function sendResetEmail(email, token) {
  return deliver({
    from: mailFrom(),
    to: email,
    subject: 'استعادة كلمة مرور Musashi',
    text: 'رمز استعادة كلمة المرور (صالح لمدة ساعة واحدة):\n\n' + token +
      '\n\nإن لم تطلب الاستعادة فتجاهل هذه الرسالة.',
  });
}

async function sendVerificationEmail(email, code, ttlMinutes) {
  return deliver({
    from: mailFrom(),
    to: email,
    subject: 'رمز تحقق بريدك في Musashi',
    text: 'رمز تحقق بريدك الإلكتروني لتفعيل حسابك في Musashi ' +
      '(صالح لمدة ' + ttlMinutes + ' دقيقة):\n\n' + code +
      '\n\nإن لم تنشئ هذا الحساب فتجاهل هذه الرسالة.',
  });
}

module.exports = {
  smtpConfigured, isProduction, isDevFallback, smtpConfig,
  sendResetEmail, sendVerificationEmail,
  mailHealth: () => ({ configured: smtpConfigured(), host: process.env.SMTP_HOST || null,
    port: Number(process.env.SMTP_PORT) || 587, last: lastMailResult }),
};
