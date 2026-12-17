/* حركة تسجيل موساشي في استرداد MUSASHI ANIME: خانات رمز 6 أرقام
 * تتمدد من نقاط، وصح عند نجاح التحقق فقط، وخطأ يهزّ دون فقدان.
 * التشغيل: node --test test/otp-motion.test.js */
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const js = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');

test('خانات OTP في الاسترداد مع الحقل المخفي code', () => {
  assert.ok(js.includes('function otpBoxesHTML'));
  assert.ok(js.includes('function wireOtp'));
  assert.ok(js.includes("i === 0 ? 'one-time-code' : 'off'"));
  assert.ok(js.includes('inputmode="numeric"'));
  assert.ok(js.includes('<input type="hidden" name="code"'));
  assert.ok(js.includes('aria-live="polite"'));
  assert.ok(js.includes('role="group"'));
});

test('لصق وحذف وأسهم وتنقل لكلمة المرور عند الاكتمال', () => {
  assert.ok(js.includes("addEventListener('paste'"));
  assert.ok(js.includes('setFrom(d.length >= 6 ? 0 : i, d)'));
  assert.ok(js.includes("e.key === 'Backspace'"));
  assert.ok(js.includes("e.key === 'ArrowRight'"));
  assert.ok(js.includes("e.key === 'ArrowLeft'"));
  assert.ok(js.includes('focusPassword'));
});

test('المورف عند ظهور الرمز والصح بعد نجاح السيرفر فقط', () => {
  assert.ok(js.includes('otp.morph()'));
  assert.ok(css.includes('@keyframes otpDotGrow'));
  const apiAt = js.indexOf("api('/api/auth/reset'");
  const checkAt = js.indexOf('otp.success()', apiAt);
  assert.ok(apiAt > -1 && checkAt > apiAt,
    'الصح بعد رد الاسترداد لا قبله');
  assert.ok(css.includes('.otp-done .otp-check'));
});

test('الخطأ يهزّ دون مسح، وتقليل الحركة محترم', () => {
  const shake = js.slice(js.indexOf('shake(msg)'),
    js.indexOf('success()'));
  assert.ok(shake.includes("classList.add('otp-error')"));
  assert.ok(!shake.includes("value = ''"));
  assert.ok(css.includes('@media (prefers-reduced-motion:reduce)'));
  assert.ok(css.includes('min-width:0;width:auto;max-width:56px'));
});

test('otpDigits يقبل الأرقام العربية المشرقية', () => {
  const start = js.indexOf('function otpDigits');
  const end = js.indexOf('function otpBoxesHTML');
  const fn = new Function(js.slice(start, end) + ';return otpDigits;')();
  assert.strictEqual(fn('١٢٣٤٥٦'), '123456');
  assert.strictEqual(fn('a1b2'), '12');
});
