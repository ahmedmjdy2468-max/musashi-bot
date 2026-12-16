'use strict';
/*
 * إرسال بريد استعادة كلمة المرور ورمز تحقق البريد (المرحلة أ)
 * عبر SMTP اختياري من متغيرات البيئة:
 *   SMTP_HOST, SMTP_PORT (افتراضي 587), SMTP_SECURE=1 للمنفذ 465,
 *   SMTP_USER, SMTP_PASS, MAIL_FROM
 * بلا SMTP: في التطوير (NODE_ENV != production) يُعاد الرمز في رد
 * الطلب (devToken/devCode) ويُطبع في سجل السيرفر؛ في الإنتاج لا
 * يُسرَّب الرمز أبدًا في الرد ويُسجَّل تحذير فقط — اضبط SMTP قبل
 * الإطلاق وإلا لن تصل رموز التحقق/الاستعادة للمستخدمين.
 */
function smtpConfigured() {
  return !!process.env.SMTP_HOST;
}
function isProduction() {
  return process.env.NODE_ENV === 'production';
}

function transporter() {
  const nodemailer = require('nodemailer');
  const port = Number(process.env.SMTP_PORT) || 587;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE === '1' || port === 465,
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' }
      : undefined,
  });
}
function mailFrom() {
  return process.env.MAIL_FROM || process.env.SMTP_USER || 'no-reply@localhost';
}

async function sendResetEmail(email, token) {
  if (!smtpConfigured()) return { sent: false, reason: 'smtp_not_configured' };
  await transporter().sendMail({
    from: mailFrom(),
    to: email,
    subject: 'استعادة كلمة مرور Musashi',
    text: 'رمز استعادة كلمة المرور (صالح لمدة ساعة واحدة):\n\n' + token +
      '\n\nإن لم تطلب الاستعادة فتجاهل هذه الرسالة.',
  });
  return { sent: true };
}

async function sendVerificationEmail(email, code, ttlMinutes) {
  if (!smtpConfigured()) return { sent: false, reason: 'smtp_not_configured' };
  await transporter().sendMail({
    from: mailFrom(),
    to: email,
    subject: 'رمز تحقق بريدك في Musashi',
    text: 'رمز تحقق بريدك الإلكتروني لتفعيل حسابك في Musashi ' +
      '(صالح لمدة ' + ttlMinutes + ' دقيقة):\n\n' + code +
      '\n\nإن لم تنشئ هذا الحساب فتجاهل هذه الرسالة.',
  });
  return { sent: true };
}

module.exports = {
  smtpConfigured, isProduction, sendResetEmail, sendVerificationEmail,
};
