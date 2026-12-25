import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
test('no manual translate/original buttons, auto Arabic, English original', () => {
  assert.ok(!app.includes('translateBtn'));
  assert.ok(!app.includes('originalBtn'));
  assert.ok(!app.includes('ترجم للعربية'));
  assert.ok(app.includes("/translate', { method: 'POST'"));
  assert.ok(app.includes("if (lang !== 'ar') return"));
});
test('character extra outside anchor, no nested links overlap', () => {
  assert.ok(app.includes('person-card'));
  assert.ok(app.includes('person-extra'));
  assert.ok(css.includes('.voice-links{display:flex;flex-wrap:wrap'));
});
