/* Static checks for the liquid-glass motion layer (tabs / stars / save-fav / comment dock). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
const glassCss = css.slice(css.indexOf('Liquid glass motion'), css.indexOf('أنيميشن تحميل بهوية موساشي')).replace(/\/\*[\s\S]*?\*\//g, '');
const helper = app.slice(app.indexOf('Liquid glass motion'), app.indexOf('episode progress controls'));

test('library and profile tabs are liquid with tab semantics', () => {
  assert.match(app, /tabs liquid-tabs lib-tabs" data-glide-key="library" role="tablist"/);
  assert.match(app, /role="tab" aria-selected="\$\{filter === k\}"/);
  assert.match(app, /tabs liquid-tabs profile-tabs" data-glide-key="profile" role="tablist"/);
  assert.match(helper, /tab-glide/);
  assert.match(helper, /sessionStorage/); // glide resumes across hash navigation
  assert.match(helper, /ArrowRight/); assert.match(helper, /ArrowLeft/);
  assert.match(helper, /document\.documentElement\.dir === 'rtl'/);
});

test('star rating previews fill on hover, touch and focus', () => {
  assert.match(helper, /enhanceStars/);
  assert.match(helper, /pointerenter/); assert.match(helper, /pointerdown/); assert.match(helper, /'focus'/);
  assert.match(helper, /dataset\.preview/);
  for (let n = 1; n <= 5; n++) assert.ok(glassCss.includes(`.stars[data-preview="${n}"]`), `preview ${n}`);
});

test('save/favorite buttons are lightly magnetic, fine pointers only', () => {
  assert.match(helper, /MAGNET_SEL = '\.card-fav,\.nc-fav,\.hero-fav,#favBtn,#saveBtn'/);
  assert.match(helper, /e\.pointerType !== 'mouse'/);
  assert.match(app, /if \(cur\.fav\) popEl\(b\)/);
  assert.match(css, /\.magnet-on\{transform:translate\(var\(--mx/);
});

test('comment dock magnifies and reply exposes aria-expanded', () => {
  assert.match(app, /data-reply="\$\{esc\(c\.id\)\}" aria-expanded="false"/);
  assert.match(app, /setAttribute\('aria-expanded', 'true'\)/);
  assert.match(glassCss, /\.comment-acts\{display:inline-flex/);
  assert.match(glassCss, /\.comment-acts:has\(\.c-act:hover\)/);
});

test('glass layer: reduced motion, small phones, no wide blur, no new fonts, no auth code', () => {
  assert.ok(glassCss.length > 500);
  assert.match(glassCss, /@media\(prefers-reduced-motion:reduce\)/);
  assert.match(glassCss, /\.tab-glide\{transition:none!important\}/);
  assert.match(glassCss, /@media\(max-width:430px\)/);
  assert.ok(!glassCss.includes('backdrop-filter'), 'no new backdrop-filter');
  assert.ok(!glassCss.includes('font-family'), 'no new fonts');
  assert.ok(!/password|register|forgot/i.test(helper), 'motion helper must not touch auth');
  assert.match(helper, /prefers-reduced-motion: reduce/);
});
