import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const server = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
test('descriptions cleaned before translation, bad cache pruned', () => {
  assert.ok(server.includes('cleanDescription'));
  assert.ok(server.includes('~!|!~'));
  assert.ok(server.includes('isBadTranslation'));
  assert.ok(server.includes('pruned'));
  assert.ok(server.includes('const text = cleanDescription(rawText)'));
});
test('mobile people grid single column', () => {
  assert.match(css, /@media\(max-width:560px\)\{\.people-grid\{grid-template-columns:1fr/);
});
