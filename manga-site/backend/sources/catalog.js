'use strict';
/*
 * محوّل «كتالوج الموقع» المرخّص — المصدر المرخّص المنفّذ فعليًا
 * في المرحلة 3، مسجّل عبر registerLicensed في sources/index.js
 * بنفس الواجهة الموحدة:
 *   search(query, opts?) / getManga(id) / getChapters(mangaId)
 *   getPages(chapterId)  / healthCheck(force?)
 *
 * المحتوى من باكند صاحب الموقع نفسه: أعمال وفصول وصفحات أدخلها
 * المالك/المشرف عبر API الإدارة لأنه يملك حق نشرها. لا جلب من أي
 * مصدر مانجا خارجي هنا. كل دالة تمر عبر طبقة الطلبات المشتركة
 * (كاش TTL + Rate Limit + Retry) وتُبطل كاشها عند تعديل المشرف
 * (invalidateCatalogCache).
 *
 * chapterId في getPages: إما '<workId>:<chapterNumber>' أو معرّف
 * الفصل نفسه (UUID من getChapters).
 */
const { request, cacheClear } = require('./request-layer');
const catalog = require('../lib/catalog');

const CATALOG_SOURCE_ID = 'catalog';
const TTL_MS = 30 * 1000;
/* كتالوج محلي: حد معدل خفيف حتى لا تختنق الترقيمات المتتالية،
   لكن الطابور التسلسلي وإعادة المحاولة يبقيان من الطبقة المشتركة. */
const LAYER_OPTS = { ttlMs: TTL_MS, minIntervalMs: 20, attempts: 2 };

function notFound(what) {
  const e = new Error(what + ' غير موجود في كتالوج الموقع.');
  e.httpStatus = 404;
  e.error = 'not_found';
  return e;
}

function createCatalogAdapter(db) {
  const adapter = {
    id: CATALOG_SOURCE_ID,
    name: 'كتالوج الموقع',
    status: 'working',
    lastChecked: null,

    /* بحث بترقيم: opts {page, limit, genre, status, year, sort}
       يعيد {works, page, limit, total, totalPages, hasMore} */
    search(query, opts) {
      opts = opts || {};
      const key = 'catalog:search:' + JSON.stringify({
        q: String(query || ''), page: opts.page || 1,
        limit: opts.limit || 24, genre: opts.genre || '',
        status: opts.status || '', year: opts.year || '',
        sort: opts.sort || 'updated',
      });
      return request(CATALOG_SOURCE_ID, key, async () =>
        catalog.listWorks(db, { ...opts, q: query }), LAYER_OPTS);
    },

    getManga(id) {
      return request(CATALOG_SOURCE_ID, 'catalog:work:' + id, async () => {
        const row = catalog.getWorkRow(db, id, false);
        if (!row) throw notFound('العمل');
        return catalog.serializeWork(db, row);
      }, LAYER_OPTS);
    },

    getChapters(mangaId) {
      return request(CATALOG_SOURCE_ID, 'catalog:chapters:' + mangaId,
        async () => {
          const row = catalog.getWorkRow(db, mangaId, false);
          if (!row) throw notFound('العمل');
          return catalog.listChapters(db, mangaId, false);
        }, LAYER_OPTS);
    },

    /* يعيد روابط صور الصفحات مرتبة: [{id, pageNumber, url, ...}] */
    getPages(chapterId) {
      return request(CATALOG_SOURCE_ID, 'catalog:pages:' + chapterId,
        async () => {
          let chapter = null;
          const raw = String(chapterId || '');
          const sep = raw.lastIndexOf(':');
          if (sep > 0 && /^\d+$/.test(raw.slice(sep + 1))) {
            chapter = catalog.getChapterRow(
              db, raw.slice(0, sep), Number(raw.slice(sep + 1)), false);
          } else {
            const row = db.prepare(
              'SELECT * FROM catalog_chapters WHERE id = ?').get(raw);
            if (row && row.published &&
                catalog.getWorkRow(db, row.work_id, false)) chapter = row;
          }
          if (!chapter) throw notFound('الفصل');
          return catalog.listPages(db, chapter.id);
        }, LAYER_OPTS);
    },

    /* واجهة المحلّل الموحدة فوق نفس الكتالوج المرخّص */
    popular(page) { return adapter.search('', { page: page || 1, sort: 'chapters' }); },
    latest(page) { return adapter.search('', { page: page || 1, sort: 'updated' }); },
    details(idOrUrl) { return adapter.getManga(idOrUrl); },
    chapters(idOrUrl) { return adapter.getChapters(idOrUrl); },
    pageImage(chapterIdOrUrl) { return adapter.getPages(chapterIdOrUrl); },

    async healthCheck(force) {
      const res = await request(CATALOG_SOURCE_ID, 'catalog:health',
        async () => {
          const works = db.prepare(
            'SELECT COUNT(*) AS c FROM catalog_works WHERE published = 1')
            .get().c;
          const chapters = db.prepare(
            'SELECT COUNT(*) AS c FROM catalog_chapters WHERE published = 1')
            .get().c;
          return {
            id: CATALOG_SOURCE_ID, name: adapter.name, ok: true,
            status: 'working', documentedStatus: 'working',
            via: 'catalog', httpStatus: 200, responseMs: 0,
            lastChecked: Date.now(), works, chapters,
            detail: works
              ? 'كتالوج الموقع المرخّص يعمل: ' + works + ' عمل منشور.'
              : 'كتالوج الموقع المرخّص يعمل لكنه فارغ بعد — ' +
                'يدخل المالك أعماله من صفحة الإدارة.',
          };
        }, { ...LAYER_OPTS, force: !!force });
      adapter.lastChecked = res.lastChecked;
      adapter.status = res.status;
      return res;
    },
  };
  return adapter;
}

/* يُستدعى بعد أي تعديل إداري على الكتالوج حتى لا يخدم الكاش قديمًا */
function invalidateCatalogCache() {
  cacheClear('catalog:');
}

module.exports = { createCatalogAdapter, invalidateCatalogCache, CATALOG_SOURCE_ID };
