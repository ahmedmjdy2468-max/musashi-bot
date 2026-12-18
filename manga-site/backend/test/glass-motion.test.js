'use strict';
/* حركات زجاجية سائلة للمانجا: تبويبات/زر حفظ/تقدّم حي.
 * اختبار ثابت: يتحقق من وجود الحركة وحدودها (transform فقط،
 * مؤشر دقيق، تقليل حركة) دون لمس منطق الحفظ أو التسجيل. */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const css = fs.readFileSync(path.join(root, 'src/css/app.css'), 'utf8');
const js = fs.readFileSync(
  path.join(root, 'src/js/96-glass-motion.js'), 'utf8');
const built = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('حبة تبويبات زجاجية تنزلق بـtransform فقط مع احتياط بلا JS', () => {
  assert.match(css, /\.glass-tab-pill\{[^}]*transition:transform/);
  assert.match(css, /\.tabs button\.on\{color:var\(--blue\)/);
  assert.match(js, /glass-tab-pill/);
  assert.match(js, /translateX\(' \+ prev\.x/);
  assert.match(js, /scaleX\(' \+[\s\S]*prev\.w \/ w/);
  assert.match(js, /aria-hidden/);
});

test('زر الحفظ مغناطيسي لمؤشر دقيق فقط وضغطة مرنة', () => {
  assert.match(js, /hover: hover\) and \(pointer: fine/);
  assert.match(js, /e\.pointerType !== 'mouse'/);
  assert.match(css, /\.save-chapter-btn:active[^{]*\{--press:\.93/);
  assert.match(css, /translate\(var\(--mag-x\),var\(--mag-y\)\)/);
});

test('تقدّم حفظ حي: تعبئة ونسبة وprogressbar ونبضة نجاح واحدة', () => {
  assert.match(css, /\.save-chapter-btn\.saving::before[^{]*\{[^}]*scaleX\(var\(--save-pct/);
  assert.match(css, /@keyframes glass-save-pulse/);
  assert.match(css, /\.glass-saved-pop\{animation:glass-saved-pop/);
  assert.match(js, /data-dl-bar/);
  assert.match(js, /aria-valuenow/);
  assert.match(js, /savingSeen/);
  /* لا منطق حفظ/تسجيل في ملف الحركة */
  assert.doesNotMatch(js, /indexedDB|startChapterDownload|otp|password/i);
});

test('تقليل الحركة وعدم إثقال: لا backdrop-filter ولا مكتبات جديدة', () => {
  const block = css.slice(css.indexOf('حركات زجاجية سائلة'), css.indexOf('أنيميشن تحميل بهوية موساشي'));
  assert.match(block, /prefers-reduced-motion:reduce/);
  assert.doesNotMatch(block, /backdrop-filter:/);
  assert.doesNotMatch(js, /import|require\(|https?:\/\//);
});

test('الحركة مضمّنة في index.html المبني', () => {
  assert.ok(built.includes('glass-tab-pill'));
  assert.ok(built.includes('glass-save-pct'));
});
