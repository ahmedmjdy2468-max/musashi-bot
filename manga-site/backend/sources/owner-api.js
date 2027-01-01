'use strict';
/*
 * محوّل مصدر يملكه صاحب الموقع — API خاص به بمفتاح بيئة.
 * العقد المتوقع (JSON):
 *   GET {base}/search?q=&page=&limit=
 *   GET {base}/works/:id
 *   GET {base}/works/:id/chapters
 *   GET {base}/works/:id/chapters/:number/pages
 *   GET {base}/latest?page=
 *   GET {base}/popular?page=
 * Authorization: Bearer OWNER_SOURCE_API_KEY
 * بلا رابط أو مفتاح: لا طلب شبكة، وحالة غير متاح صادقة.
 */

const { request } = require('./request-layer');
const { fetchJson } = require('./http-json');
const { ownerSourceConfig, unavailableError } = require('../lib/source-config');
const { assertOwnerApiUrl, isPublicHttpsUrl } = require('../lib/safe-url');

const PREFIX = 'own-';
const ID_RE = /^[a-z0-9][a-z0-9_-]{0,62}$/i;
const LAYER = { ttlMs: 30 * 1000, minIntervalMs: 200, attempts: 2 };

function toWorkId(id) {
  const raw = String(id || '');
  return raw.startsWith(PREFIX) ? raw : PREFIX + raw;
}

function fromWorkId(id) {
  const raw = String(id || '');
  const inner = raw.startsWith(PREFIX) ? raw.slice(PREFIX.length) : raw;
  return ID_RE.test(inner) ? inner : null;
}

function cleanWork(raw) {
  if (!raw || raw.id == null) return null;
  const inner = fromWorkId(raw.id) || (ID_RE.test(String(raw.id)) ? String(raw.id) : null);
  if (!inner) return null;
  const cover = String(raw.coverUrl || '');
  return {
    id: toWorkId(inner),
    source: 'owner',
    sourceName: 'مصدر المالك',
    title: String(raw.title || '').slice(0, 200),
    author: String(raw.author || '').slice(0, 120),
    description: String(raw.description || raw.desc || '').slice(0, 4000),
    genres: Array.isArray(raw.genres) ? raw.genres.map(String).slice(0, 12) : [],
    status: raw.status || 'ongoing',
    year: raw.year || null,
    coverUrl: isPublicHttpsUrl(cover) || cover.startsWith('/') ? cover : '',
    chapterCount: Number(raw.chapterCount || raw.chapters) || 0,
    latestChapter: raw.latestChapter != null ? Number(raw.latestChapter) || null : null,
    updatedAt: Number(raw.updatedAt) || 0,
    createdAt: Number(raw.createdAt) || 0,
  };
}

function createOwnerApiAdapter(options) {
  options = options || {};
  const fetchImpl = options.fetchImpl || fetch;

  function cfg() { return ownerSourceConfig(); }

  function ensureAvailable() {
    const c = cfg();
    if (!c.available) throw unavailableError(c);
    assertOwnerApiUrl(c.apiBase);
    return c;
  }

  async function ownerGet(path, params) {
    const c = ensureAvailable();
    const qs = params ? new URLSearchParams(params).toString() : '';
    const url = c.apiBase + path + (qs ? '?' + qs : '');
    return fetchJson(fetchImpl, url, {
      headers: { authorization: 'Bearer ' + String(process.env.OWNER_SOURCE_API_KEY || '').trim() },
    });
  }

  const adapter = {
    id: 'owner',
    name: 'مصدر المالك',
    url: '',
    status: 'partial',
    lastChecked: null,

    availability() { return cfg(); },

    search(query, opts) {
      opts = opts || {};
      const page = Math.max(1, Number(opts.page) || 1);
      const limit = Math.min(50, Math.max(1, Number(opts.limit) || 24));
      const key = 'owner:search:' + JSON.stringify({
        q: String(query || ''), page, limit,
      });
      return request('owner', key, async () => {
        const json = await ownerGet('/search', {
          q: String(query || ''), page: String(page), limit: String(limit),
        });
        const works = (json.works || json.results || []).map(cleanWork).filter(Boolean);
        const total = Number(json.total) || works.length;
        return {
          works, page, limit, total,
          totalPages: Math.max(1, Math.ceil(total / limit) || 1),
          hasMore: !!json.hasMore || page * limit < total,
        };
      }, LAYER);
    },

    getManga(id) {
      const inner = fromWorkId(id);
      return request('owner', 'owner:work:' + id, async () => {
        if (!inner) {
          const e = new Error('العمل غير موجود في مصدر المالك.');
          e.httpStatus = 404;
          throw e;
        }
        const json = await ownerGet('/works/' + encodeURIComponent(inner));
        const work = cleanWork(json.work || json);
        if (!work) {
          const e = new Error('العمل غير موجود في مصدر المالك.');
          e.httpStatus = 404;
          throw e;
        }
        return work;
      }, LAYER);
    },

    getChapters(mangaId) {
      const inner = fromWorkId(mangaId);
      return request('owner', 'owner:chapters:' + mangaId, async () => {
        if (!inner) {
          const e = new Error('العمل غير موجود في مصدر المالك.');
          e.httpStatus = 404;
          throw e;
        }
        const json = await ownerGet('/works/' + encodeURIComponent(inner) + '/chapters');
        return (json.chapters || []).map((c) => ({
          id: String(c.id || (toWorkId(inner) + ':' + c.number)),
          workId: toWorkId(inner),
          number: Number(c.number),
          title: String(c.title || ''),
          pageCount: Number(c.pageCount) || 0,
        })).filter((c) => Number.isInteger(c.number) && c.number >= 1);
      }, LAYER);
    },

    getPages(chapterId) {
      const raw = String(chapterId || '');
      return request('owner', 'owner:pages:' + raw, async () => {
        const sep = raw.lastIndexOf(':');
        if (sep < 1 || !/^\d+$/.test(raw.slice(sep + 1))) {
          const e = new Error('الفصل غير موجود في مصدر المالك.');
          e.httpStatus = 404;
          throw e;
        }
        const inner = fromWorkId(raw.slice(0, sep));
        const number = raw.slice(sep + 1);
        if (!inner) {
          const e = new Error('الفصل غير موجود في مصدر المالك.');
          e.httpStatus = 404;
          throw e;
        }
        const json = await ownerGet(
          '/works/' + encodeURIComponent(inner) + '/chapters/' +
          encodeURIComponent(number) + '/pages');
        return (json.pages || []).map((p, i) => {
          const url = String(p.url || '');
          return {
            id: String(p.id || ('p' + (i + 1))),
            pageNumber: Number(p.pageNumber) || (i + 1),
            url: isPublicHttpsUrl(url) || url.startsWith('/') ? url : '',
          };
        }).filter((p) => p.url);
      }, LAYER);
    },

    popular(page) { return adapter.search('', { page: page || 1 }); },
    latest(page) { return adapter.search('', { page: page || 1 }); },

    async healthCheck() {
      const c = cfg();
      if (!c.available) {
        return {
          id: 'owner', name: 'مصدر المالك', ok: false, status: 'down',
          lastChecked: Date.now(), detail: c.unavailableDetail,
          available: false, unavailableReason: c.unavailableReason,
        };
      }
      try {
        await ownerGet('/search', { q: '', page: '1', limit: '1' });
        adapter.status = 'working';
        adapter.lastChecked = Date.now();
        return {
          id: 'owner', name: 'مصدر المالك', ok: true, status: 'working',
          lastChecked: adapter.lastChecked,
          detail: 'واجهة مصدر المالك ترد.',
          available: true,
        };
      } catch (e) {
        adapter.status = 'down';
        adapter.lastChecked = Date.now();
        return {
          id: 'owner', name: 'مصدر المالك', ok: false, status: 'down',
          lastChecked: adapter.lastChecked,
          detail: e && e.detail ? e.detail : 'تعذّر الوصول إلى مصدر المالك.',
          available: false,
          unavailableReason: (e && e.error) || 'source_unreachable',
        };
      }
    },
  };

  return adapter;
}

module.exports = { createOwnerApiAdapter, toWorkId, fromWorkId, PREFIX };
