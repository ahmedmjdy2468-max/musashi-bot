'use strict';
/* كتالوج مصادر بعيد: مخطط/كاش/إعادة/احتياط/مطابقة/رفض غير المرخّص/
 * مرخّص/SSRF/لا بروكسي/واجهة. بلا شبكة حقيقية (fetch وDNS بدائل). */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const sc = require('../sources/source-catalog');
const ROOT = path.join(__dirname, '..', '..');
const RAW = 'https://raw.githubusercontent.com/u/r/main/sources.json';

function def(over) {
  return {
    id: 'lek', name: 'مانجا ليك', baseUrl: 'https://mangaleknet.com',
    sExt: 'MAD', headers: {}, sorts: ['الأحدث'], sortUrls: [''],
    listUrl: '', tagPrefix: '', genre: [], genreUrls: [],
    olds: ['https://lekmanga.online'], ...(over || {}),
  };
}
const jsonRes = (status, body) => ({
  ok: status >= 200 && status < 300, status,
  headers: { get: () => null }, json: async () => body,
  body: { cancel: async () => {} },
});

test('مخطط دقيق: صالح يمر، وحقول ناقصة/زائدة/أنواع خاطئة تُتخطى بتشخيص', () => {
  const ok = sc.validateSources([def()]);
  assert.equal(ok.sources.length, 1);
  assert.equal(ok.sources[0].contentAllowed, false);
  assert.match(ok.sources[0].reason, /غير مرخّص/);
  const bad = sc.validateSources([
    { id: 'x' }, def({ id: 'y', extra: 1 }),
    def({ id: 'z', sorts: [1] }), 'nope',
  ]);
  assert.equal(bad.sources.length, 0);
  assert.equal(bad.diagnostics.length, 4);
  assert.equal(sc.validateSources({}).diagnostics.length, 1);
});

test('HTTPS فقط (localhost استثناء)، أزواج متساوية، مكرر يُبلَّغ', () => {
  const r = sc.validateSources([
    def({ id: 'a', baseUrl: 'http://evil.example' }),
    def({ id: 'b', baseUrl: 'http://localhost:8787' }),
    def({ id: 'c', sorts: ['x', 'y'], sortUrls: [''] }),
    def({ id: 'd', genre: ['x'], genreUrls: [] }),
    def({ id: 'b' }),
    def({ id: 'e', olds: ['http://old.example'] }),
  ]);
  assert.deepEqual(r.sources.map((s) => s.id), ['b']);
  assert.ok(r.diagnostics.some((d) =>
    d.errors.some((e) => /مكرر/.test(e))));
});

test('sExt غير معروف معروف-غير-مرخّص، والترويسات الحساسة تُحذف', () => {
  const r = sc.validateSources([def({
    sExt: 'Unknown',
    headers: { Referer: 'https://x', Cookie: 'a=b',
      Authorization: 'Bearer t', 'X-Ok': '1' },
  })]);
  assert.equal(r.sources[0].recognized, false);
  assert.equal(r.sources[0].contentAllowed, false);
  assert.deepEqual(r.sources[0].headers, { 'X-Ok': '1' });
});

test('رابط الكتالوج raw.githubusercontent.com HTTPS فقط', () => {
  assert.equal(sc.validateCatalogUrl(RAW).ok, true);
  for (const u of ['http://raw.githubusercontent.com/u/r/main/s.json',
    'https://github.com/u/r/raw/main/s.json',
    'https://raw.githubusercontent.com.evil.example/s.json', '']) {
    assert.equal(sc.validateCatalogUrl(u).ok, false, u);
  }
});

test('مطابقة baseUrl وolds للتعرّف فقط', () => {
  const { sources } = sc.validateSources([def()]);
  assert.equal(sc.matchSourceUrl(sources,
    'https://mangaleknet.com/manga/x').matched, 'baseUrl');
  assert.equal(sc.matchSourceUrl(sources,
    'https://lekmanga.online/x').matched, 'olds');
  assert.equal(sc.matchSourceUrl(sources, 'https://other.example'), null);
});

test('كاش TTL + إعادة 3 بتراجع أسي + لا إعادة عند 4xx + احتياط قديم', async () => {
  let calls = 0; const sleeps = [];
  let mode = 'flaky';
  const cat = sc.createRemoteCatalog({
    ttlMs: 1000, now: () => 5000,
    sleep: async (ms) => { sleeps.push(ms); },
    fetchImpl: async () => {
      calls++;
      if (mode === 'flaky' && calls < 3) return jsonRes(500, {});
      if (mode === 'down') throw new Error('network');
      if (mode === 'missing') return jsonRes(404, {});
      return jsonRes(200, [def()]);
    },
  });
  const first = await cat.refresh(RAW, false);
  assert.equal(first.sources.length, 1);
  assert.equal(calls, 3);
  assert.deepEqual(sleeps, [500, 1000]);
  await cat.refresh(RAW, false); // داخل TTL: بلا جلب
  assert.equal(calls, 3);
  mode = 'down';
  const stale = await cat.refresh(RAW, true);
  assert.equal(stale.stale, true);
  assert.equal(stale.sources.length, 1);
  mode = 'missing';
  const before404 = calls;
  const stale404 = await cat.refresh(RAW, true);
  assert.equal(calls, before404 + 1); // 4xx بلا إعادة
  assert.equal(stale404.stale, true);
  assert.equal(cat.listSources().length, 1);
  assert.equal(cat.getSource('lek').name, 'مانجا ليك');
});

test('MAD/Them/غير المعروف يرفض كل عمليات المحتوى بسبب عربي', async () => {
  for (const sExt of ['MAD', 'Them', 'Unknown']) {
    const { sources } = sc.validateSources([def({ sExt })]);
    const parser = sc.parserFor(sources[0], null);
    for (const m of ['search', 'popular', 'latest', 'details',
      'chapters', 'pageImage']) {
      await assert.rejects(parser[m]('x'), /غير مرخّص/, sExt + '.' + m);
    }
  }
});

test('المحلّل المرخّص: بحث/شائع/أحدث/تفاصيل/فصول/صور عبر كتالوج الموقع', async () => {
  const calls = [];
  const adapter = {
    search: async (q, o) => { calls.push(['search', q, o]); return { works: [] }; },
    getManga: async (id) => ({ id }),
    getChapters: async (id) => [{ id: id + ':1' }],
    getPages: async (id) => [{ url: '/uploads/' + id }],
  };
  const { sources } = sc.validateSources([def({
    id: 'musashi-catalog', sExt: 'Licensed',
    baseUrl: 'https://example.com', olds: [],
  })]);
  const parser = sc.parserFor(sources[0], adapter);
  await parser.search('x', 2);
  await parser.popular(1);
  await parser.latest(1);
  assert.equal((await parser.details('w1')).id, 'w1');
  assert.equal((await parser.chapters('w1')).length, 1);
  assert.equal((await parser.pageImage('w1:1')).length, 1);
  assert.deepEqual(calls.map((c) => c[2].sort),
    [undefined, 'chapters', 'updated']);
});

test('SSRF: IP خاص ومضيف يحلّ لخاص وتحويل لخاص محظورة، بلا ترويسات تعريف', async () => {
  assert.equal(sc.isPrivateIp('127.0.0.1'), true);
  assert.equal(sc.isPrivateIp('192.168.1.5'), true);
  assert.equal(sc.isPrivateIp('8.8.8.8'), false);
  const { sources } = sc.validateSources([def({
    headers: { Referer: 'https://evil', Cookie: 'a=b' },
  })]);
  let seenHeaders = null;
  const pub = await sc.probeHealth(sources[0], {
    lookup: async () => [{ address: '93.184.216.34' }],
    fetchImpl: async (url, opts) => {
      seenHeaders = opts.headers;
      return jsonRes(200, {});
    },
  });
  assert.equal(pub.status, 'partial');
  assert.deepEqual(Object.keys(seenHeaders), ['user-agent']);
  const priv = await sc.probeHealth(sources[0], {
    lookup: async () => [{ address: '10.0.0.9' }],
    fetchImpl: async () => { throw new Error('must not fetch'); },
  });
  assert.equal(priv.status, 'down');
  const redir = await sc.probeHealth(sources[0], {
    lookup: async () => [{ address: '93.184.216.34' }],
    fetchImpl: async () => ({
      ok: false, status: 302,
      headers: { get: () => 'https://127.0.0.1/admin' },
      body: { cancel: async () => {} },
    }),
  });
  assert.equal(redir.status, 'down');
  const prot = await sc.probeHealth(sources[0], {
    lookup: async () => [{ address: '93.184.216.34' }],
    fetchImpl: async () => jsonRes(403, {}),
  });
  assert.equal(prot.status, 'protected');
  assert.equal(sc.STATUS_AR[prot.status], 'محمي');
});

test('المثال sources.example.json صالح بالمخطط الدقيق', () => {
  const data = JSON.parse(fs.readFileSync(
    path.join(ROOT, 'sources.example.json'), 'utf8'));
  const r = sc.validateSources(data);
  assert.equal(r.diagnostics.length, 0, JSON.stringify(r.diagnostics));
  assert.ok(r.sources.length >= 6 && r.sources.length <= 10);
  assert.equal(r.sources.filter((s) => s.licensed).length, 1);
  for (const s of data) {
    assert.deepEqual(Object.keys(s).sort(),
      sc.SOURCE_FIELDS.slice().sort());
  }
});

test('واجهة أمامية: كاش/إعادة/احتياط/مطابقة/رفض ونصوص عربية', async () => {
  const src = fs.readFileSync(
    path.join(ROOT, 'src/js/25-source-catalog.js'), 'utf8');
  const store = new Map();
  const sandbox = {
    console, Promise, JSON, Math, Date, Object, Array, String, Number,
    Boolean, RegExp, Error, URL, setTimeout, clearTimeout,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    },
    tt: (ar) => ar, esc: (s) => String(s), ic: () => '',
    num: (n) => String(n), ui: {},
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  const cat = sandbox.SourceCatalog;
  assert.equal(cat.setUrl('https://evil.example/s.json').ok, false);
  assert.equal(cat.setUrl(RAW).ok, true);
  let calls = 0; const sleeps = [];
  cat._deps.sleep = async (ms) => { sleeps.push(ms); };
  cat._deps.now = () => 10000;
  cat._deps.fetch = async () => {
    calls++;
    if (calls < 3) return jsonRes(503, {});
    return jsonRes(200, [def(), def({ id: 'them1', sExt: 'Them' })]);
  };
  const st = await cat.refresh(false);
  assert.equal(st.sources.length, 2);
  assert.deepEqual(sleeps, [500, 1000]);
  await cat.refresh(false);
  assert.equal(calls, 3); // كاش TTL
  cat._deps.fetch = async () => { throw new Error('offline'); };
  const stale = await cat.refresh(true);
  assert.equal(stale.stale, true);
  assert.equal(cat.matchUrl('https://lekmanga.online/x').matched, 'olds');
  const parser = sandbox.sourceParserFor(cat.getSource('them1'));
  await assert.rejects(parser.search('x'), /غير مرخّص/);
  const card = sandbox.sourceCatalogCardHTML();
  for (const txt of ['كتالوج المصادر البعيد', 'رابط كتالوج المصادر',
    'تحديث الآن', 'آخر تحديث', 'حالة النسخة', 'مانجا ليك',
    'فحص الصحة', 'لا يُجلب منها محتوى']) {
    assert.ok(card.includes(txt), txt);
  }
  assert.equal(cat.statusLabel('working'), 'يعمل');
  assert.equal(cat.statusLabel('partial'), 'جزئي');
  assert.equal(cat.statusLabel('down'), 'متوقف');
  assert.equal(cat.statusLabel('protected'), 'محمي');
  assert.equal(cat.statusLabel('unknown'), 'غير معروف');
  assert.ok(card.includes('غير مرخّص'));
  assert.ok(!card.includes('>MAD<'));
  assert.ok(!card.includes('>Them<'));
});

test('افتراضي مدمج: 22 مصدرًا بلا رابط، مرخّص واحد، وغير المرخّص يرفض المحتوى', async () => {
  const raw = JSON.parse(fs.readFileSync(
    path.join(ROOT, 'sources.arabic.json'), 'utf8'));
  assert.equal(raw.length, 22);
  const cat = sc.createRemoteCatalog({
    fetchImpl: async () => { throw new Error('no network expected'); },
  });
  const out = await cat.refresh('');
  assert.equal(out.isDefault, true);
  assert.equal(out.sources.length, 22);
  assert.equal(out.diagnostics.length, 0);
  assert.equal(out.sources.filter((x) => x.licensed).length, 1);
  assert.equal(cat.state().count, 22);
  assert.equal(cat.state().isDefault, true);
  const mad = out.sources.find((x) => x.sExt === 'MAD');
  await assert.rejects(sc.parserFor(mad, null).search('x'), /غير مرخّص/);
  await assert.rejects(cat.refresh('https://evil.example/s.json'),
    /raw\.githubusercontent/);
});

test('واجهة: المصادر الافتراضية تظهر بلا رابط محفوظ', async () => {
  let src = fs.readFileSync(
    path.join(ROOT, 'src/js/25-source-catalog.js'), 'utf8');
  const defs = fs.readFileSync(
    path.join(ROOT, 'sources.arabic.json'), 'utf8');
  src = src.replace('/*__DEFAULT_SOURCES__*/[]', defs);
  const store = new Map();
  const sandbox = {
    console, Promise, JSON, Math, Date, Object, Array, String, Number,
    Boolean, RegExp, Error, URL, setTimeout, clearTimeout,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    },
    tt: (ar) => ar, esc: (s) => String(s), ic: () => '',
    num: (n) => String(n), ui: {},
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  const cat = sandbox.SourceCatalog;
  assert.equal(cat.getUrl(), '');
  assert.equal(cat.listSources().length, 22);
  assert.equal(cat.defaultCount(), 22);
  const st = await cat.refresh(false);
  assert.equal(st.isDefault, true);
  assert.equal(st.sources.length, 22);
  const card = sandbox.sourceCatalogCardHTML();
  assert.ok(card.includes('افتراضي مدمج'));
  assert.ok(card.includes('مانجا ليك'));
  assert.ok(card.includes('فحص الصحة'));
});

/* ----- تكامل الباكند ----- */
process.env.NODE_ENV = 'test';
const { createApp } = require('../app');
let server, base, tmpDir;
const healthSeen = [];
before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'manga-srccat-'));
  const app = createApp({
    dbPath: path.join(tmpDir, 'test.db'),
    uploadsDir: path.join(tmpDir, 'uploads'),
    sourceCatalog: {
      lookup: async () => [{ address: '93.184.216.34' }],
      fetchImpl: async (url, opts) => {
        if (String(url).startsWith('https://raw.githubusercontent.com')) {
          return jsonRes(200, [def(),
            def({ id: 'musashi-catalog', sExt: 'Licensed',
              baseUrl: 'https://example.com', olds: [] })]);
        }
        healthSeen.push({ url, headers: opts.headers });
        return jsonRes(200, {});
      },
    },
  });
  await new Promise((r) => { server = app.listen(0, r); });
  base = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  await new Promise((r) => server.close(r));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
async function req(method, url, body) {
  const res = await fetch(base + url, {
    method, headers: { 'content-type': 'application/json' },
    body: body == null ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

test('API: كتالوج بعيد + صحة تعريف + مرخّص يعمل + غير مرخّص 501', async () => {
  const dflt = await req('GET', '/api/sources/catalog');
  assert.equal(dflt.status, 200);
  assert.equal(dflt.json.sources.length, 22);
  assert.equal(dflt.json.isDefault, true);
  const dfltState = await req('GET', '/api/sources/catalog/state');
  assert.equal(dfltState.json.count, 22);
  assert.equal(dfltState.json.isDefault, true);
  const bad = await req('GET',
    '/api/sources/catalog?url=' + encodeURIComponent('https://evil.example/s.json'));
  assert.equal(bad.status, 400);
  const cat = await req('GET',
    '/api/sources/catalog?url=' + encodeURIComponent(RAW));
  assert.equal(cat.status, 200);
  assert.equal(cat.json.sources.length, 2);
  const health = await req('POST', '/api/sources/catalog/health',
    { url: RAW, id: 'lek', headers: { Referer: 'https://evil' } });
  assert.equal(health.json.status, 'partial');
  assert.equal(health.json.statusAr, 'جزئي');
  assert.deepEqual(Object.keys(healthSeen[0].headers), ['user-agent']);
  const unknown = await req('POST', '/api/sources/catalog/health',
    { url: RAW, id: 'nope' });
  assert.equal(unknown.status, 404);
  for (const p of ['/api/sources/catalog/popular',
    '/api/sources/catalog/latest',
    '/api/sources/catalog/search?q=x']) {
    const r = await req('GET', p);
    assert.equal(r.status, 200, p);
    assert.deepEqual(r.json.works, []);
  }
  const details = await req('GET', '/api/sources/catalog/details/nope');
  assert.equal(details.status, 404);
  const unlicensed = await req('GET', '/api/sources/tek/popular');
  assert.equal(unlicensed.status, 501);
  assert.match(unlicensed.json.detail, /غير مربوط|مرخّص/);
});

test('لا بروكسي عام: رابط/ترويسات حرة تُرفض صراحة', async () => {
  for (const p of ['/api/proxy?url=https://mangaleknet.com',
    '/api/sources/proxy?url=https://mangaleknet.com']) {
    const r = await req('GET', p);
    assert.equal(r.status, 403, p);
    assert.equal(r.json.error, 'proxy_forbidden');
  }
  const post = await req('POST', '/api/proxy',
    { url: 'https://mangaleknet.com', headers: { Referer: 'x' } });
  assert.equal(post.status, 403);
  const appSrc = fs.readFileSync(
    path.join(ROOT, 'backend/app.js'), 'utf8');
  assert.ok(!/req\.(query|body)\.headers/.test(appSrc),
    'لا تمرير ترويسات عميل في app.js');
});
