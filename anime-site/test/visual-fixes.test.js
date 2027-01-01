import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');

test('password eye stays inside the field', () => {
  assert.match(css, /\.pass-wrap\{[^}]*width:100%/);
  assert.match(css, /\.pass-toggle\{left:6px/);
  assert.match(css, /\.auth-body[^{]*\{min-width:0/);
});
test('character images have no-referrer and initial fallback, never black circles', () => {
  assert.match(app, /class="char-img"[^>]*referrerpolicy="no-referrer"[^>]*data-initial/);
  assert.match(app, /classList\.contains\('char-img'\)/);
  assert.match(css, /\.person-circle \.ph[^{]*\{background:var\(--grad\)/);
});
test('team card is full width with real Musashi mark', () => {
  assert.match(css, /\.team-grid\{grid-template-columns:repeat\(auto-fit,minmax\(min\(240px,100%\),320px\)\)/);
  assert.match(app, /class="team-logo" src="\$\{BASE\}\/logo\.webp\?v=3\.14\.0"/);
});
test('nav active is exact and reapplied after chrome rebuild', () => {
  assert.match(app, /const target = alias\[path\] \|\| path/);
  assert.match(app, /aria-current/);
  assert.match(app, /markActive\(currentRoute\.split\('\/'\)\[0\]\)/);
});

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
test('character detail query uses voiceActorRoles on media edges (502 fix)', () => {
  assert.match(server, /voiceActorRoles\(language:JAPANESE\)/);
  assert.doesNotMatch(server.slice(server.indexOf('async function getCharacter')), /voiceActors\(language:JAPANESE\)\{ name/);
  assert.match(server, /err\.status = 503/);
});
test('Kitsu official fallback wired with health', () => {
  assert.match(server, /KITSU_URL/);
  assert.match(server, /normKitsu/);
  assert.match(server, /id: 'kitsu'/);
  assert.doesNotMatch(server, /api\.jikan\.moe|JIKAN_URL|function jikan\(/);
});
test('lists never block on translation: cached/pending + background warm', () => {
  assert.match(server, /scheduleArabicWarm\(items\)/);
  assert.match(server, /applyArabic\(i, \{ translate: false \}\)/);
  assert.doesNotMatch(server, /applyArabicList = items => Promise\.all\(\(items \|\| \[\]\)\.map\(i => applyArabic\(i, \{ translate: true \}\)\)\)/);
});

const indexHtml = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
test('hero LCP image is fetchpriority=high only on first draw, dots/thumbs are labelled', () => {
  assert.match(app, /fetchpriority="\$\{firstDraw \? 'high' : 'auto'\}" decoding="async"/);
  assert.match(app, /aria-current="true"/);
  assert.match(app, /lang === 'ar' \? 'شريحة' : 'Slide'/);
  assert.doesNotMatch(app, /aria-label="slide \$\{j \+ 1\}"/);
});
test('hero auto-rotate respects reduced motion and pauses on keyboard focus', () => {
  assert.match(app, /prefers-reduced-motion: reduce/);
  assert.match(app, /hero\.onfocusin/);
});
test('skip link reaches main content and is translated', () => {
  assert.match(indexHtml, /class="skip-link" href="#app" data-i18n="skip"/);
  assert.match(indexHtml, /<main id="app" tabindex="-1"/);
  assert.match(app, /skip:'تخطَّ إلى المحتوى'/);
  assert.match(app, /skip:'Skip to content'/);
  assert.match(css, /\.skip-link\{position:absolute/);
  assert.match(css, /\.skip-link:focus\{top:12px\}/);
});
