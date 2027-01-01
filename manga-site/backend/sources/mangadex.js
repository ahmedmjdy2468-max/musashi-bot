'use strict';
/*
 * محوّل MangaDex الرسمي — واجهة api.mangadex.org العامة فقط.
 * محتوى آمن (contentRating=safe)، بلا فصول خارجية (externalUrl)،
 * بلا كشط صفحات الموقع. التفعيل: MANGADEX_ENABLED=1.
 * مفتاح اختياري MANGADEX_API_KEY يُرسل إن وُجد ولا يُعاد للعميل.
 */

const { request } = require('./request-layer');
const { fetchJson } = require('./http-json');
const { mangadexConfig, unavailableError } = require('../lib/source-config');

const PREFIX = 'mdx-';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LAYER = { ttlMs: 60 * 1000, minIntervalMs: 250, attempts: 2 };

function toWorkId(uuid) { return PREFIX + String(uuid || '').toLowerCase(); }

function fromWorkId(id) {
  const raw = String(id || '');
  const uuid = raw.startsWith(PREFIX) ? raw.slice(PREFIX.length) : raw;
  return UUID_RE.test(uuid) ? uuid.toLowerCase() : null;
}

function pickTitle(title, altTitles) {
  if (title && typeof title === 'object') {
    if (title.ar) return String(title.ar);
    if (title.en) return String(title.en);
    const first = Object.values(title).find((v) => typeof v === 'string' && v.trim());
    if (first) return first;
  }
  if (typeof title === 'string' && title.trim()) return title;
  const alts = Array.isArray(altTitles) ? altTitles : [];
  for (const item of alts) {
    if (item && item.ar) return String(item.ar);
    if (item && item.en) return String(item.en);
  }
  return 'بدون عنوان';
}

function coverUrlOf(item) {
  const rels = Array.isArray(item && item.relationships) ? item.relationships : [];
  const cover = rels.find((r) => r && r.type === 'cover_art');
  const file = cover && cover.attributes && cover.attributes.fileName;
  if (!item || !item.id || !file) return '';
  return 'https://uploads.mangadex.org/covers/' + item.id + '/' + file + '.512.jpg';
}

function authorOf(item) {
  const rels = Array.isArray(item && item.relationships) ? item.relationships : [];
  const author = rels.find((r) => r && r.type === 'author');
  return (author && author.attributes && author.attributes.name) || '';
}

function genresOf(item) {
  const tags = item && item.attributes && Array.isArray(item.attributes.tags)
    ? item.attributes.tags : [];
  return tags.map((t) => {
    const name = t && t.attributes && t.attributes.name;
    return (name && (name.ar || name.en)) || '';
  }).filter(Boolean).slice(0, 8);
}

function serializeManga(item) {
  const a = (item && item.attributes) || {};
  const uuid = item && item.id;
  return {
    id: toWorkId(uuid),
    source: 'mangadex',
    sourceName: 'MangaDex',
    title: pickTitle(a.title, a.altTitles),
    author: authorOf(item),
    description: String((a.description && (a.description.ar || a.description.en)) || '').trim(),
    genres: genresOf(item),
    status: a.status || 'ongoing',
    year: a.year || null,
    coverUrl: coverUrlOf(item),
    chapterCount: 0,
    latestChapter: a.lastChapter && /^\d+$/.test(String(a.lastChapter))
      ? Number(a.lastChapter) : null,
    updatedAt: a.updatedAt ? Date.parse(a.updatedAt) || 0 : 0,
    createdAt: a.createdAt ? Date.parse(a.createdAt) || 0 : 0,
    officialUrl: 'https://mangadex.org/title/' + uuid,
  };
}

function authHeaders(cfg) {
  const headers = {};
  const key = String(process.env.MANGADEX_API_KEY || '').trim();
  if (key) headers.authorization = 'Bearer ' + key;
  return headers;
}

function createMangaDexAdapter(options) {
  options = options || {};
  const fetchImpl = options.fetchImpl || fetch;

  function cfg() { return mangadexConfig(); }

  function ensureAvailable() {
    const c = cfg();
    if (!c.available) throw unavailableError(c);
    return c;
  }

  async function mdGet(path, params) {
    const c = ensureAvailable();
    let qs = '';
    if (params instanceof URLSearchParams) qs = params.toString();
    else if (params) {
      const sp = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) {
        if (Array.isArray(v)) v.forEach((item) => sp.append(k, item));
        else if (v != null) sp.append(k, String(v));
      }
      qs = sp.toString();
    }
    const url = c.apiBase + path + (qs ? '?' + qs : '');
    return fetchJson(fetchImpl, url, { headers: authHeaders(c) });
  }

  const adapter = {
    id: 'mangadex',
    name: 'MangaDex',
    url: 'https://mangadex.org',
    status: 'working',
    lastChecked: null,

    availability() { return cfg(); },

    search(query, opts) {
      opts = opts || {};
      const page = Math.max(1, Number(opts.page) || 1);
      const limit = Math.min(32, Math.max(1, Number(opts.limit) || 24));
      const key = 'mangadex:search:' + JSON.stringify({
        q: String(query || ''), page, limit, sort: opts.sort || 'updated',
      });
      return request('mangadex', key, async () => {
        ensureAvailable();
        const offset = (page - 1) * limit;
        const params = {
          limit: String(limit),
          offset: String(offset),
          'includes[]': 'cover_art',
          'contentRating[]': 'safe',
          hasAvailableChapters: 'true',
        };
        if (query) params.title = String(query).slice(0, 80);
        if (opts.sort === 'chapters') params['order[followedCount]'] = 'desc';
        else if (opts.sort === 'title') params['order[title]'] = 'asc';
        else params['order[latestUploadedChapter]'] = 'desc';
        const json = await mdGet('/manga', params);
        const works = (json.data || []).map(serializeManga);
        const total = Number(json.total) || works.length;
        return {
          works, page, limit, total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
          hasMore: offset + works.length < total,
        };
      }, LAYER);
    },

    getManga(id) {
      const uuid = fromWorkId(id);
      return request('mangadex', 'mangadex:work:' + id, async () => {
        ensureAvailable();
        if (!uuid) {
          const e = new Error('العمل غير موجود في المصدر الرسمي.');
          e.httpStatus = 404;
          throw e;
        }
        const json = await mdGet('/manga/' + uuid, {
          'includes[]': ['cover_art', 'author', 'artist'],
        });
        if (!json.data) {
          const e = new Error('العمل غير موجود في المصدر الرسمي.');
          e.httpStatus = 404;
          throw e;
        }
        return serializeManga(json.data);
      }, LAYER).then(async (work) => {
        const chapters = await adapter.getChapters(work.id);
        work.chapterCount = chapters.length;
        work.latestChapter = chapters.length
          ? chapters.reduce((m, c) => Math.max(m, c.number), 0) : work.latestChapter;
        return work;
      });
    },

    getChapters(mangaId) {
      const uuid = fromWorkId(mangaId);
      return request('mangadex', 'mangadex:chapters:' + mangaId, async () => {
        ensureAvailable();
        if (!uuid) {
          const e = new Error('العمل غير موجود في المصدر الرسمي.');
          e.httpStatus = 404;
          throw e;
        }
        const params = new URLSearchParams();
        params.set('limit', '500');
        params.set('order[chapter]', 'asc');
        params.append('translatedLanguage[]', 'ar');
        params.append('translatedLanguage[]', 'en');
        params.append('contentRating[]', 'safe');
        const json = await mdGet('/manga/' + uuid + '/feed', params);
        const byNumber = new Map();
        for (const item of json.data || []) {
          const a = item.attributes || {};
          if (a.externalUrl) continue;
          if (!/^\d+$/.test(String(a.chapter || ''))) continue;
          const number = Number(a.chapter);
          if (!Number.isInteger(number) || number < 1 || number > 100000) continue;
          const langRank = a.translatedLanguage === 'ar' ? 0 : 1;
          const prev = byNumber.get(number);
          if (prev && prev.langRank <= langRank) continue;
          byNumber.set(number, {
            id: item.id,
            workId: toWorkId(uuid),
            number,
            title: String(a.title || '').trim(),
            pageCount: Number(a.pages) || 0,
            lang: a.translatedLanguage || '',
            langRank,
            publishedAt: a.publishAt ? Date.parse(a.publishAt) || 0 : 0,
          });
        }
        return [...byNumber.values()]
          .sort((a, b) => a.number - b.number)
          .map((c) => {
            const out = Object.assign({}, c);
            delete out.langRank;
            return out;
          });
      }, LAYER);
    },

    async getPages(chapterId) {
      ensureAvailable();
      const raw = String(chapterId || '');
      let chapterUuid = raw;
      const sep = raw.lastIndexOf(':');
      if (sep > 0 && /^\d+$/.test(raw.slice(sep + 1))) {
        const workId = raw.slice(0, sep);
        const number = Number(raw.slice(sep + 1));
        const chapters = await adapter.getChapters(workId);
        const chapter = chapters.filter((c) => c.number === number)[0];
        if (!chapter) {
          const e = new Error('الفصل غير موجود في المصدر الرسمي.');
          e.httpStatus = 404;
          throw e;
        }
        chapterUuid = chapter.id;
      }
      if (!UUID_RE.test(chapterUuid)) {
        const e = new Error('الفصل غير موجود في المصدر الرسمي.');
        e.httpStatus = 404;
        throw e;
      }
      return request('mangadex', 'mangadex:pages:' + chapterUuid, async () => {
        const json = await mdGet('/at-home/server/' + chapterUuid);
        const base = json.baseUrl;
        const hash = json.chapter && json.chapter.hash;
        const files = json.chapter && json.chapter.data;
        if (!base || !hash || !Array.isArray(files) || !files.length) {
          const e = new Error('لا صفحات متاحة لهذا الفصل من المصدر الرسمي.');
          e.httpStatus = 404;
          throw e;
        }
        return files.map((file, i) => ({
          id: chapterUuid + '-' + (i + 1),
          pageNumber: i + 1,
          url: base.replace(/\/+$/, '') + '/data/' + hash + '/' + file,
        }));
      }, { ttlMs: 45 * 1000, minIntervalMs: 250, attempts: 2 });
    },

    popular(page) {
      return adapter.search('', { page: page || 1, sort: 'chapters' });
    },
    latest(page) {
      return adapter.search('', { page: page || 1, sort: 'updated' });
    },

    async healthCheck() {
      const c = cfg();
      if (!c.available) {
        return {
          id: 'mangadex', name: 'MangaDex', ok: false, status: 'down',
          lastChecked: Date.now(), detail: c.unavailableDetail,
          available: false, unavailableReason: c.unavailableReason,
        };
      }
      try {
        await mdGet('/manga', { limit: '1', 'contentRating[]': 'safe' });
        adapter.status = 'working';
        adapter.lastChecked = Date.now();
        return {
          id: 'mangadex', name: 'MangaDex', ok: true, status: 'working',
          lastChecked: adapter.lastChecked,
          detail: 'واجهة MangaDex الرسمية ترد.',
          available: true,
        };
      } catch (e) {
        adapter.status = 'down';
        adapter.lastChecked = Date.now();
        return {
          id: 'mangadex', name: 'MangaDex', ok: false, status: 'down',
          lastChecked: adapter.lastChecked,
          detail: 'تعذّر الوصول إلى واجهة MangaDex الرسمية.',
          available: false, unavailableReason: 'source_unreachable',
        };
      }
    },
  };

  return adapter;
}

module.exports = { createMangaDexAdapter, toWorkId, fromWorkId, PREFIX };
