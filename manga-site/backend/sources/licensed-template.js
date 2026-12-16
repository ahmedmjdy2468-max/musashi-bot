'use strict';
/*
 * قالب محوّل مصدر مرخّص خارجي — انسخ هذا الملف وسمِّه باسم مصدرك،
 * املأ الدوال بطلبات API رسمي، ثم سجّله في app.js (أو sources/index.js):
 *
 *   const { registerLicensed } = require('./sources');
 *   const mySource = require('./sources/my-licensed-source');
 *   registerLicensed(mySource.id, mySource);
 *
 * استخدمه فقط لمصدر تملك إذنًا صريحًا منه أو API رسميًا موثّقًا
 * (راجع شروط الاستخدام وحدود المعدل عند المزوّد، وضع مفاتيح API
 * في متغيرات بيئة لا في الكود). لا كشط، لا تجاوز Cloudflare أو أي
 * حماية، لا endpoints مخفية، لا cookies/tokens من جلسات بشرية.
 *
 * الواجهة الموحدة المطلوبة (نفس واجهة كتالوج الموقع في catalog.js
 * ونفس SOURCE_ADAPTER.registerLicensed في الواجهة الأمامية):
 *   search(query, opts?)   -> Promise<{works, page, limit, total, hasMore}>
 *   getManga(id)           -> Promise<MangaDetails>
 *                             {id, title, author, description, genres,
 *                              status, year, coverUrl, chapterCount, ...}
 *   getChapters(mangaId)   -> Promise<Chapter[]>
 *                             [{id, workId, number, title, pageCount}]
 *   getPages(chapterId)    -> Promise<Page[]>
 *                             [{id, pageNumber, url}] روابط صور مرتبة
 *   healthCheck(force?)    -> Promise<{ok, status, lastChecked, detail}>
 *                             (اختيارية؛ بدونها يُفحص رابط المصدر)
 *
 * مرّر كل طلب شبكي عبر طبقة الطلبات المشتركة لتحصل على الكاش
 * وحد المعدل وإعادة المحاولة بتراجع أسي مجانًا:
 *
 *   const { request } = require('./request-layer');
 *   search(query, opts) {
 *     return request(this.id, 'search:' + query + ':' + ((opts||{}).page||1),
 *       async () => {
 *         const res = await fetch(
 *           API_BASE + '/search?q=' + encodeURIComponent(query),
 *           { headers: { authorization:
 *               'Bearer ' + process.env.MY_SOURCE_API_KEY } });
 *         if (!res.ok) {
 *           const e = new Error('http ' + res.status);
 *           e.httpStatus = res.status; // 4xx لا تُعاد محاولتها
 *           throw e;
 *         }
 *         const json = await res.json();
 *         return { works: json.results.map(toManga), page: 1,
 *                  limit: json.results.length, total: json.total,
 *                  hasMore: false };
 *       },
 *       { ttlMs: 10 * 60 * 1000, minIntervalMs: 1000, attempts: 3 });
 *   }
 *
 * ملاحظات:
 * - النتائج المخزنة في الكاش تحمل cached/cacheUpdatedAt؛ التزم
 *   بحدود معدل المزوّد المعلنة في minIntervalMs.
 * - أخطاء «غير موجود» ارمِها بـ httpStatus=404 حتى لا تُعاد محاولتها.
 * - روابط الصفحات يجب أن تكون مما يسمح به إذنك/API المزوّد،
 *   لا روابط مسحوبة من صفحات محمية.
 */

const NOT_IMPLEMENTED =
  'قالب غير منفّذ: املأ الدوال بطلبات API رسمي لمصدر تملك إذنًا له.';

module.exports = {
  id: 'my-licensed-source',
  name: 'مصدري المرخّص',
  status: 'partial',
  lastChecked: null,

  async search(query, opts) { throw new Error(NOT_IMPLEMENTED); },
  async getManga(id) { throw new Error(NOT_IMPLEMENTED); },
  async getChapters(mangaId) { throw new Error(NOT_IMPLEMENTED); },
  async getPages(chapterId) { throw new Error(NOT_IMPLEMENTED); },
  async healthCheck(force) { throw new Error(NOT_IMPLEMENTED); },
};
