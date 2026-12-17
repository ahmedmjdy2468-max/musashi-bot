'use strict';
/* حركة تسجيل موساشي: نقاط كلمة المرور تتمدد لخانات رمز (6 أرقام)
 * ثم علامة صح عند نجاح التحقق فقط. اختبارات نصية ومنطقية على
 * المصدر src/ وعلى الناتج المبني index.html معًا. */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');
const js = fs.readFileSync(
  path.join(ROOT, 'src', 'js', '90-features-init.js'), 'utf8');
const css = fs.readFileSync(
  path.join(ROOT, 'src', 'css', 'app.css'), 'utf8');
const built = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

test('خانات OTP: 6 خانات بأسماء وصول وone-time-code ولوحة أرقام', () => {
  assert.ok(js.includes('function otpBoxesHTML'));
  assert.ok(js.includes("for(var i=0;i<6;i++)"));
  assert.ok(js.includes('class="otp-box'));
  assert.ok(js.includes('inputmode="numeric"'));
  assert.ok(js.includes("'one-time-code'"));
  assert.ok(js.includes('maxlength="1"'));
  assert.ok(js.includes('role="group"'));
  assert.ok(js.includes('aria-labelledby="verifyCodeLabel"'));
  assert.ok(js.includes('aria-live="polite"'));
  /* الحقل المخفي verifyCode يبقى مصدر قيمة الإرسال كما كان */
  assert.ok(js.includes('<input type="hidden" id="verifyCode"'));
  assert.ok(js.includes("$('#verifyCode').value.trim()"));
});

test('إدخال ولصق وحذف وأسهم وتنقل وإرسال تلقائي', () => {
  assert.ok(js.includes("document.addEventListener('paste'"));
  assert.ok(js.includes('otpSetFrom(digits.length>=6?0:i,digits)'),
    'لصق رمز كامل يبدأ من أول خانة');
  assert.ok(js.includes("e.key==='Backspace'"));
  assert.ok(js.includes("e.key==='ArrowRight'"));
  assert.ok(js.includes("e.key==='ArrowLeft'"));
  assert.ok(js.includes("e.key==='Home'"));
  assert.ok(js.includes("e.key==='End'"));
  assert.ok(js.includes('function otpAutoSubmit'));
  assert.ok(js.includes("$('#verifySubmit')"), 'زر إرسال واضح يبقى');
  assert.ok(js.includes('id="verifySubmit"'));
});

test('المورف من خطوة كلمة المرور وعلامة الصح بعد نجاح السيرفر فقط', () => {
  assert.ok(js.includes('ui.otpMorph=true'));
  assert.ok(css.includes('@keyframes otpDotGrow'));
  assert.ok(css.includes('.otp-morph .otp-box'));
  const apiAt = js.indexOf("api('/api/auth/verify-email'");
  const checkAt = js.indexOf('otpPlaySuccess()', apiAt);
  assert.ok(apiAt > -1 && checkAt > apiAt,
    'الصح تُشغَّل بعد رد التحقق لا قبله');
  assert.ok(css.includes('@keyframes otpDraw'));
  assert.ok(css.includes('.otp-done .otp-check'));
});

test('الخطأ يهزّ ويحمّر دون فقدان الأرقام، وإعادة الإرسال محفوظة', () => {
  const shake = js.slice(js.indexOf('function otpShake'),
    js.indexOf('function otpClearError'));
  assert.ok(shake.includes("classList.add('otp-error')"));
  assert.ok(shake.includes("classList.add('otp-shake')"));
  assert.ok(!shake.includes(".value=''"),
    'الهزة لا تمسح الأرقام المدخلة');
  assert.ok(css.includes('@keyframes otpShake'));
  assert.ok(js.includes('codeDraft'), 'المسودة تبقى بعد إعادة الإرسال');
  assert.ok(js.includes('resend-code'));
  assert.ok(js.includes('startResendCountdown'));
});

test('تقليل الحركة وعرض الجوال بلا قص', () => {
  assert.ok(css.includes('@media (prefers-reduced-motion:reduce)'));
  assert.ok(css.includes('.otp-wrap{position:relative;display:flex'));
  assert.ok(css.includes('min-width:0;width:auto;max-width:56px'),
    'الخانات تنكمش داخل 360px');
});

test('لا كسر لعين كلمة المرور ولا معايير القوة', () => {
  assert.ok(js.includes('toggle-password'));
  assert.ok(js.includes('passwordFieldHTML'));
  assert.ok(js.includes('refreshPasswordCriteria'));
  assert.ok(js.includes('data-crit='));
});

test('الناتج المبني index.html يحمل الحركة كاملة', () => {
  for (const needle of ['otp-box', 'otpDotGrow', 'otpPlaySuccess',
    'one-time-code', 'otp-check-mark'])
    assert.ok(built.includes(needle), 'index.html ينقصه ' + needle);
});

test('otpDigits: أرقام عربية مشرقية ونص مختلط', () => {
  const start = js.indexOf('function otpDigits');
  const end = js.indexOf('function otpBoxes()');
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(js.slice(start, end), ctx);
  assert.strictEqual(ctx.otpDigits('١٢٣٤٥٦'), '123456');
  assert.strictEqual(ctx.otpDigits('code: 12-34 56'), '123456');
  assert.strictEqual(ctx.otpDigits(''), '');
  assert.strictEqual(ctx.otpDigits(null), '');
});
