import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('v3 home: Arabic RTL, characters and team prominent, no vendor wording', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public', 'styles.css'), 'utf8');
  assert.match(html, /lang="ar"/);
  assert.match(html, /dir="rtl"/);
  assert.ok(html.includes('أفضل الشخصيات'));
  assert.ok(html.includes('فريق موساشي'));
  assert.ok(html.includes('أفضل عشرة'));
  assert.ok(!html.includes('Top 10'));
  assert.ok(js.includes('teamBlock'));
  assert.ok(js.includes("apiSafe('/api/team'"));
  assert.ok(js.includes("['characters'"));
  assert.ok(js.includes("['team'"));
  assert.ok(css.includes('.team-home'));
  assert.ok(css.includes('.section.spotlight'));
  assert.ok(!/AniList|Jikan|Kitsu/.test(js + html));
  assert.ok(!html.includes('langBtn'));
  assert.ok(js.includes("teamBadge('founder')"));
  assert.match(js, /referrerpolicy="no-referrer"/);
  assert.match(js, /decoding="async"/);
});
