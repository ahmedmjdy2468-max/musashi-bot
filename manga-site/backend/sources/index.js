'use strict';
/*
 * سجل محوّلات المصادر — واجهة موحدة لكل مصدر:
 * {
 *   id, name,
 *   status: 'working' | 'partial' | 'down' | 'protected',
 *   lastChecked,
 *   search(query), getManga(id), getChapters(mangaId), getPages(chapterId),
 *   healthCheck(force?)
 * }
 *
 * الحالات الموثقة بفحص شبكي فعلي بتاريخ 2026-12-16
 * (طلب الصفحة الرئيسية و/wp-json/ وتسجيل رمز الحالة وCORS):
 *   مانجا ليك ومانجا العاشق: API عام متاح            -> working
 *   Team X وMangaSwat وAzora: ترد بلا API عام مكشوف  -> partial
 *   MangaTek وManga Starz: حماية Cloudflare/بوت      -> protected
 *   MangaDar: لا يرد                                 -> down
 *   Hijala: بلا رابط معروف                           -> down
 *
 * حدّ صارم للمصادر التسعة: فحص صحة فقط. لا كشط فصول/صفحات،
 * لا تجاوز Cloudflare، لا endpoints مخفية، لا cookies/tokens.
 * دوال محتواها ترفض حتى يُسجَّل محوّل مرخّص عبر registerLicensed
 * (انظر licensed-template.js) لمصدر تملك إذنًا أو API رسميًا له.
 *
 * المصدر المرخّص المنفّذ فعليًا (المرحلة 3): «كتالوج الموقع»
 * (sources/catalog.js) — محتوى صاحب الموقع نفسه من باكنده،
 * يُسجَّل من app.js عند الإقلاع لأنه يحتاج قاعدة البيانات.
 */

const { request, fetchStatus, fetchApiProbe } = require('./request-layer');

const LICENSED_REQUIRED_MSG =
  'غير مربوط: يحتاج مصدرًا بإذن أو API رسمي موثّق. ' +
  'سجّل محوّلًا مرخّصًا في backend/sources/index.js (انظر licensed-template.js).';

const SOURCES = [
  { id: 'teamx',  name: 'Team X',      url: 'https://fareeqx.com',    apiPath: null,       documentedStatus: 'partial',
    detail: 'الصفحة الرئيسية ترد 200، و/wp-json/ يرد 404؛ لا API عام مكشوف.' },
  { id: 'swat',   name: 'MangaSwat',   url: 'https://meshmanga.com',  apiPath: null,       documentedStatus: 'partial',
    detail: 'الصفحة الرئيسية ترد 200، و/wp-json/ يرد 404؛ لا API عام مكشوف.' },
  { id: 'tek',    name: 'MangaTek',    url: 'https://mangatek.com',   apiPath: null,       documentedStatus: 'protected',
    detail: 'الصفحة الرئيسية و/wp-json/ يردان 403 (Cloudflare Attention Required) من بيئة الفحص.' },
  { id: 'lek',    name: 'مانجا ليك',   url: 'https://mangaleknet.com', apiPath: '/wp-json/', documentedStatus: 'protected',
    detail: 'كان /wp-json/ يرد JSON، ومن 2026-12-18 كل نطاقاته ترد صفحة فحص بوت HTML — API محجوب حاليًا، فحص صحة فقط دون تجاوز.' },
  { id: 'starz',  name: 'Manga Starz', url: 'https://starzmanga.org', apiPath: null,       documentedStatus: 'protected',
    detail: 'الردود متذبذبة بين 403 وصفحة تحقق «One moment»؛ لا API مؤكد.' },
  { id: 'azora',  name: 'Azora',       url: 'https://azorafly.com',   apiPath: null,       documentedStatus: 'partial',
    detail: 'الصفحة الرئيسية ترد 200، و/wp-json/ يرد 404؛ لا API عام مكشوف.' },
  { id: 'asq',    name: 'مانجا العاشق', url: 'https://3asq.online',   apiPath: '/wp-json/', documentedStatus: 'working',
    detail: '/wp-json/ يرد 200 JSON وفيه wp-manga/v1 وwp/v2، وCORS يعكس Origin.' },
  { id: 'dar',    name: 'MangaDar',    url: 'https://mangadar.com',   apiPath: null,       documentedStatus: 'down',
    detail: 'رد 403 ثم فشل الاتصال؛ تعذّر تأكيد وجود API.' },
  { id: 'hijala', name: 'Hijala',      url: '',                       apiPath: null,       documentedStatus: 'down',
    detail: 'رابط هذا المصدر غير معروف بعد.' },
];

/*
 * محوّلات مرخّصة مسجّلة: { sourceId: adapterImpl }
 * التسجيل عبر registerLicensed(sourceId, impl) بنفس واجهة الواجهة
 * الأمامية (SOURCE_ADAPTER.registerLicensed). مثال لمصدر خارجي
 * رسمي بعد نسخ القالب وملئه:
 *   const mySource = require('./my-licensed-source');
 *   registerLicensed(mySource.id, mySource);
 */
const LICENSED_ADAPTERS = {};
const LICENSED_METHODS = ['search', 'getManga', 'getChapters', 'getPages'];

function registerLicensed(sourceId, impl) {
  for (const m of LICENSED_METHODS) {
    if (!impl || typeof impl[m] !== 'function') {
      throw new Error('المحوّل المرخّص ناقص: الدالة ' + m +
        ' مطلوبة في الواجهة الموحدة');
    }
  }
  LICENSED_ADAPTERS[sourceId] = impl;
  /* مصدر مرخّص جديد (مثل كتالوج الموقع) يدخل السجل كي تظهر
     صحته وحالته في GET /api/sources مثل بقية المصادر. */
  if (!REGISTRY[sourceId]) {
    REGISTRY[sourceId] = createAdapter({
      id: sourceId,
      name: impl.name || sourceId,
      url: impl.url || '',
      apiPath: null,
      documentedStatus: impl.status || 'working',
      detail: 'مصدر مرخّص مسجّل عبر registerLicensed.',
    });
  }
  REGISTRY[sourceId].licensed = true;
  return true;
}

function licensedCall(sourceId, method, args) {
  const impl = LICENSED_ADAPTERS[sourceId];
  if (!impl || typeof impl[method] !== 'function') {
    return Promise.reject(new Error(LICENSED_REQUIRED_MSG));
  }
  return impl[method].apply(impl, args);
}

/*
 * فحص صحة فعلي من السيرفر: نقطة API العامة إن وُجدت ثم جذر الموقع.
 * يعيد رمز الحالة الحقيقي (السيرفر لا يخضع لـCORS ولا لردود معتمة).
 * 403/429 من حماية يُبلَّغ protected كما هو — لا محاولة لتجاوزه.
 * أخطاء الشبكة و5xx تُرمى لتعيد طبقة الطلبات المحاولة بتراجع أسي.
 */
async function probeHealth(src) {
  const start = Date.now();
  const finish = (fields) => ({
    id: src.id,
    name: src.name,
    documentedStatus: src.documentedStatus,
    lastChecked: Date.now(),
    responseMs: Date.now() - start,
    ...fields,
  });

  if (src.apiPath) {
    const probe = await fetchApiProbe(src.url.replace(/\/+$/, '') + src.apiPath, 8000);
    const code = probe.status;
    if (code >= 200 && code < 300 && probe.isJson && !probe.challenge) {
      return finish({ ok: true, status: 'working', via: 'api', httpStatus: code,
        detail: 'API العام يرد ' + code + ' JSON.' });
    }
    if (code >= 200 && code < 300) {
      /* 200 بلا JSON = صفحة فحص بوت غالبًا (مانجا ليك 2026-12-18:
         كل نطاقاته ترد «One moment» HTML) — محمي، لا «شغال» كذبًا. */
      return finish({ ok: false, status: 'protected', via: 'api', httpStatus: code,
        detail: 'المصدر يرد ' + code + ' بصفحة فحص/HTML لا JSON — API محجوب حاليًا ولا يُتجاوز الحجب.' });
    }
    if (code >= 500) {
      const err = new Error('http ' + code);
      err.httpStatus = code;
      throw err;
    }
    if (code === 403 || code === 429) {
      return finish({ ok: false, status: 'protected', via: 'api', httpStatus: code,
        detail: 'الحماية ترد ' + code + '؛ لا يمكن تأكيد API ولا يُتجاوز الحجب.' });
    }
    // 4xx أخرى: أكمل لفحص الجذر
  }

  const code = await fetchStatus(src.url, 8000);
  if (code >= 200 && code < 400) {
    return finish({ ok: true, status: src.apiPath ? 'partial' : src.documentedStatus === 'working' ? 'working' : 'partial',
      via: 'root', httpStatus: code,
      detail: src.apiPath
        ? 'الموقع يرد ' + code + ' لكن API العام لم يرد بنجاح.'
        : 'الموقع يرد ' + code + '؛ لا API عام مكشوف معروف لهذا المصدر.' });
  }
  if (code === 403 || code === 429) {
    return finish({ ok: false, status: 'protected', via: 'root', httpStatus: code,
      detail: 'الحماية ترد ' + code + '؛ تُبلَّغ الحالة كما هي دون تجاوز.' });
  }
  if (code >= 500) {
    const err = new Error('http ' + code);
    err.httpStatus = code;
    throw err;
  }
  return finish({ ok: false, status: 'down', via: 'root', httpStatus: code,
    detail: 'الموقع يرد ' + code + '.' });
}

function createAdapter(src) {
  const adapter = {
    id: src.id,
    name: src.name,
    url: src.url,
    apiPath: src.apiPath,
    status: src.documentedStatus,
    documentedStatus: src.documentedStatus,
    detail: src.detail,
    lastChecked: null,

    search(query, opts) { return licensedCall(src.id, 'search', [query, opts]); },
    getManga(id) { return licensedCall(src.id, 'getManga', [id]); },
    getChapters(mangaId) { return licensedCall(src.id, 'getChapters', [mangaId]); },
    getPages(chapterId) { return licensedCall(src.id, 'getPages', [chapterId]); },
    /* واجهة المحلّل: MAD/Them/غير المرخّص يرفض كلها بنفس السبب */
    popular(page) {
      const impl = LICENSED_ADAPTERS[src.id];
      if (impl && typeof impl.popular === 'function') return impl.popular(page);
      return licensedCall(src.id, 'search', ['', { page: page || 1, sort: 'chapters' }]);
    },
    latest(page) {
      const impl = LICENSED_ADAPTERS[src.id];
      if (impl && typeof impl.latest === 'function') return impl.latest(page);
      return licensedCall(src.id, 'search', ['', { page: page || 1, sort: 'updated' }]);
    },
    details(idOrUrl) { return licensedCall(src.id, 'getManga', [idOrUrl]); },
    chapters(idOrUrl) { return licensedCall(src.id, 'getChapters', [idOrUrl]); },
    pageImage(chapterIdOrUrl) { return licensedCall(src.id, 'getPages', [chapterIdOrUrl]); },

    async healthCheck(force) {
      const impl = LICENSED_ADAPTERS[src.id];
      if (impl && typeof impl.healthCheck === 'function') {
        const res = await impl.healthCheck(force);
        adapter.status = res.status || adapter.status;
        adapter.lastChecked = res.lastChecked || Date.now();
        return res;
      }
      if (!src.url) {
        return {
          id: src.id, name: src.name, ok: false, status: 'down',
          documentedStatus: src.documentedStatus, via: null, httpStatus: null,
          responseMs: null, lastChecked: Date.now(), cached: false,
          detail: 'بلا رابط معروف؛ أضف الرابط أولًا.',
        };
      }
      try {
        const res = await request(
          src.id,
          'health:' + src.id + ':' + src.url,
          () => probeHealth(src),
          { force: !!force, ttlMs: 5 * 60 * 1000, minIntervalMs: 1500, attempts: 3 }
        );
        adapter.status = res.status;
        adapter.lastChecked = res.lastChecked;
        return res;
      } catch (err) {
        const res = {
          id: src.id, name: src.name, ok: false, status: 'down',
          documentedStatus: src.documentedStatus, via: null,
          httpStatus: err && err.httpStatus ? err.httpStatus : null,
          responseMs: null, lastChecked: Date.now(), cached: false,
          detail: 'تعذّر الاتصال بالمصدر بعد إعادة المحاولة: ' +
            (err && err.message ? err.message : 'خطأ شبكة'),
        };
        adapter.status = res.status;
        adapter.lastChecked = res.lastChecked;
        return res;
      }
    },
  };
  return adapter;
}

const REGISTRY = {};
for (const src of SOURCES) REGISTRY[src.id] = createAdapter(src);

function listSources() {
  return Object.values(REGISTRY).map((a) => {
    const impl = LICENSED_ADAPTERS[a.id];
    const avail = impl && typeof impl.availability === 'function'
      ? impl.availability() : null;
    const licensed = !!impl;
    return {
      id: a.id,
      name: a.name,
      url: a.url,
      apiPath: a.apiPath,
      status: a.status,
      documentedStatus: a.documentedStatus,
      detail: avail && avail.unavailableDetail ? avail.unavailableDetail : a.detail,
      lastChecked: a.lastChecked,
      licensed,
      available: avail ? !!avail.available : licensed,
      keyRequired: avail ? !!avail.keyRequired : false,
      keyConfigured: avail ? !!avail.keyConfigured : licensed,
      unavailableReason: avail
        ? (avail.unavailableReason || null)
        : (licensed ? null : 'licensed_required'),
      unavailableDetail: avail
        ? (avail.unavailableDetail || null)
        : (licensed ? null : LICENSED_REQUIRED_MSG),
      kind: avail ? avail.kind : (licensed ? 'licensed' : 'health-only'),
    };
  });
}

module.exports = { REGISTRY, LICENSED_ADAPTERS, registerLicensed, listSources, LICENSED_REQUIRED_MSG };
