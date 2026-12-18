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

function transporter() {
  const nodemailer = require('nodemailer');
  const port = Number(process.env.SMTP_PORT) || 587;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE === '1' || port === 465,
    requireTLS: !(process.env.SMTP_SECURE === '1' || port === 465),
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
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
  try { await transporter().sendMail(opts); mailLog('sent'); return { sent: true }; }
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
  smtpConfigured, isProduction, isDevFallback,
  sendResetEmail, sendVerificationEmail,
  mailHealth: () => ({ configured: smtpConfigured(), host: process.env.SMTP_HOST || null,
    port: Number(process.env.SMTP_PORT) || 587, last: lastMailResult }),
};
