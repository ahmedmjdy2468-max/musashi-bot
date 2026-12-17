'use strict';
/* أيقونات SVG متحركة أصلية: وسم data-icon + pathLength + حركات CSS */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'css', 'app.css'), 'utf8');

test('ic() يوسم الأيقونة باسمها ويضيف pathLength للرسم', () => {
  assert.ok(html.includes('data-icon="'), 'data-icon في ic()');
  assert.ok(html.includes('pathLength="1"'), 'pathLength للرسم الخطي');
});
test('حركات مخصصة للتنقل والبحث والمفضلة والحفظ والجرس والتنزيل والمشاركة', () => {
  for (const n of ['search', 'home', 'heart', 'bookmark', 'bell', 'download', 'share', 'user'])
    assert.ok(css.includes(`[data-icon="${n}"]`), n);
  for (const k of ['icPop', 'icBell', 'icDrop', 'icDraw'])
    assert.ok(css.includes('@keyframes ' + k), k);
});
test('تقليل الحركة يوقف حركات الأيقونات', () => {
  assert.ok(/prefers-reduced-motion:reduce\)\{svg\.ic\[data-icon\]/.test(css));
});
test('لا مكتبات ولا نسخ Figma', () => {
  assert.ok(!/figma|lottie/i.test(css.slice(css.indexOf('أيقونات SVG متحركة'))));
});
