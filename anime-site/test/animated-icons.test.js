import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');

test('icon() يوسم الأيقونة باسمها ويضيف pathLength للرسم', () => {
  assert.ok(app.includes('data-icon="${n}"'));
  assert.ok(app.includes('<path pathLength="1"'));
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
