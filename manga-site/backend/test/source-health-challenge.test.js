'use strict';
/* فحص صحة المصدر: صفحة فحص بوت 200 HTML ليست API شغالة.
 * (مانجا ليك 2026-12-18: كل نطاقاته ترد «One moment» بدل JSON) */
const { test } = require('node:test');
const assert = require('node:assert');
const { fetchApiProbe, looksLikeChallenge } = require('../sources/request-layer');

function mockFetch(status, contentType, body) {
  const original = global.fetch;
  global.fetch = async () => ({
    status,
    headers: { get: (h) => (h.toLowerCase() === 'content-type' ? contentType : null) },
    text: async () => body,
  });
  return () => { global.fetch = original; };
}

test('صفحة تحدي 200 HTML تُكشف ولا تُحسب JSON', async () => {
  const restore = mockFetch(200, 'text/html',
    '<!DOCTYPE html><title>One moment, please...</title>');
  try {
    const probe = await fetchApiProbe('https://example.com/wp-json/');
    assert.equal(probe.status, 200);
    assert.equal(probe.isJson, false);
    assert.equal(probe.challenge, true);
  } finally { restore(); }
});

test('JSON حقيقي يُحسب API شغالة', async () => {
  const restore = mockFetch(200, 'application/json; charset=UTF-8',
    '{"namespaces":["wp/v2"]}');
  try {
    const probe = await fetchApiProbe('https://example.com/wp-json/');
    assert.equal(probe.isJson, true);
    assert.equal(probe.challenge, false);
  } finally { restore(); }
});

test('looksLikeChallenge لا يلتقط محتوى عاديًا', () => {
  assert.equal(looksLikeChallenge('<html><title>مانجا</title>'), false);
  assert.equal(looksLikeChallenge('Attention Required!'), true);
});
