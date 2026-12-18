'use strict';
/*
 * Service Worker — المرحلة 4 (PWA) وكاش ذكي وتحديثات المرحلة د.
 * SW_VERSION يزامنه tools/build.mjs من package.json عند كل بناء.
 *
 * الاستراتيجية:
 * - هيكل التطبيق (index.html + manifest + icons) يُخزَّن مسبقًا في كاش
 *   مرقّم النسخة؛ عند رفع النسخة تُحذف كاشات الهيكل القديمة في
 *   activate، ويبقى كاش الصور (أسماء ملفات الرفع عشوائية وimmutable).
 * - التنقّل (navigation): شبكة أولًا، وعند انقطاعها يُقدَّم الهيكل
 *   المخزّن ليعمل التطبيق والفصول المحمّلة دون إنترنت.
 * - الأيقونات/المانيفست: stale-while-revalidate.
 * - صور الصفحات/الأغلفة المرفوعة (/uploads/، عناصر img من نفس
 *   الأصل فقط): cache-first في كاش صور مستقل بحد أقصى 120 صورة
 *   و8MB للصورة الواحدة وانتهاء 7 أيام (من ترويسة Date المخزّنة)،
 *   فيُعاد جلب المنتهية من الشبكة مع بديل المخزّنة عند الانقطاع.
 *   صور أصل آخر لا تُخزَّن (ردود معتمة لا يُعرف حجمها).
 * - API (/api/) وversion.json وreleases.json وأي طلب غير GET أو
 *   يحمل Authorization أو من أصل آخر: شبكة فقط، لا تُخزَّن أبدًا —
 *   لا بيانات حساب/جلسة في الكاش، وفحص الإصدار لا يرى نسخة قديمة.
 *   صفحات الفصول المحمّلة للقراءة دون إنترنت تُحفظ في IndexedDB من
 *   الواجهة نفسها (حجم محسوب وحذف/استئناف لكل صفحة)، لا هنا.
 * - التحديث فوري: skipWaiting تلقائيًا عند التثبيت + clients.claim
 *   عند التفعيل، والواجهة تعيد التحميل مرة واحدة عند controllerchange
 *   ما لم يكن المستخدم وسط نموذج (حينها شريط تحديث ثابت). النطاق
 *   القانوني داخل البوت /manga/ — تسجيل قديم بنطاق الجذر لا يتدخل
 *   في صفحات خارج /manga أبدًا (حارس نطاق في fetch).
 * - Web Push: عرض إشعار الفصل الجديد وفتح صفحة العمل عند النقر.
 */
var SW_VERSION = 'v8.2';
var SHELL_CACHE = 'regressor-shell-' + SW_VERSION;
var IMAGE_CACHE = 'regressor-images-v1';
var IMAGE_CACHE_MAX_ENTRIES = 120;
var IMAGE_CACHE_MAX_BYTES = 8 * 1024 * 1024;
var IMAGE_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
var SHELL_ASSETS = [
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './icons/favicon-16.png',
  './assets/musashi-logo.jpg',
  './assets/musashi-display.jpg'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(function (cache) {
      /* كل أصل على حدة: غياب أصل واحد لا يُفشل تثبيت الـ SW كله */
      return Promise.all(SHELL_ASSETS.map(function (url) {
        return cache.add(url).catch(function () { /* أصل اختياري */ });
      }));
    }).then(function () {
      /* تحديث فوري بلا انتظار إغلاق كل التبويبات */
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(names.map(function (name) {
        if ((name.indexOf('regressor-shell-') === 0 &&
             name !== SHELL_CACHE) ||
            (name.indexOf('regressor-images-') === 0 &&
             name !== IMAGE_CACHE)) {
          return caches.delete(name);
        }
        return null;
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isApiOrVersion(url) {
  return url.pathname.indexOf('/api/') >= 0 ||
    /(^|\/)version\.json$/.test(url.pathname) ||
    /(^|\/)releases\.json$/.test(url.pathname);
}
function isUploadImage(url) {
  return url.pathname.indexOf('/uploads/') >= 0 &&
    /\.(png|jpe?g|webp|gif|avif)$/i.test(url.pathname);
}
/* تقليم كاش الصور لحد العدد: الأقدم إدخالًا يُحذف أولًا. */
function trimImageCache(cache) {
  if (!cache.keys || !cache.delete) return Promise.resolve();
  return cache.keys().then(function (keys) {
    var excess = keys.length - IMAGE_CACHE_MAX_ENTRIES;
    if (excess <= 0) return null;
    return Promise.all(keys.slice(0, excess).map(function (key) {
      return cache.delete(key);
    }));
  }).catch(function () { /* التقليم تحسين لا شرط */ });
}
function imageResponseFresh(res) {
  var date = res && res.headers && res.headers.get
    ? res.headers.get('date') : null;
  if (!date) return true;
  var at = Date.parse(date);
  return !isFinite(at) || (Date.now() - at) < IMAGE_CACHE_MAX_AGE_MS;
}
function cacheImageResponse(cache, req, res) {
  if (!res || !res.ok) return Promise.resolve();
  var len = res.headers && res.headers.get
    ? Number(res.headers.get('content-length')) : 0;
  if (len && len > IMAGE_CACHE_MAX_BYTES) return Promise.resolve();
  var copy = res.clone ? res.clone() : res;
  return cache.put(req, copy).then(function () {
    return trimImageCache(cache);
  }).catch(function () { /* امتلاء الكاش لا يكسر القراءة */ });
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;               /* شبكة فقط */
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return; /* أصل آخر: شبكة فقط */
  /* حارس نطاق: تسجيل قديم بنطاق الجذر (/) لا يمس صفحات البوت الأخرى
     (/bank /anime /panel…) ولا يخزّن HTMLها كهيكل مانجا. التشغيل
     المستقل يبقى: /app و/index.html وأصول PWA الجذرية مسموحة. */
  var scopePath = new URL(self.registration.scope).pathname;
  if (scopePath === '/' &&
      url.pathname.indexOf('/manga') !== 0 &&
      url.pathname !== '/app' &&
      url.pathname !== '/index.html' &&
      url.pathname !== '/manifest.webmanifest' &&
      url.pathname !== '/sw.js' &&
      url.pathname.indexOf('/icons/') !== 0 &&
      url.pathname.indexOf('/assets/') !== 0 &&
      url.pathname.indexOf('/uploads/') !== 0 &&
      url.pathname.indexOf('/api/') !== 0) return;
  if (isApiOrVersion(url)) return;    /* API/فحص إصدار: شبكة فقط */
  if (req.headers && req.headers.get &&
      req.headers.get('authorization')) return;    /* لا كاش لبيانات مصادقة */

  if (req.mode === 'navigate') {
    /* شبكة أولًا حتى يصل التحديث، والهيكل المخزّن بديلًا دون إنترنت */
    event.respondWith(
      fetch(req).then(function (res) {
        var type = res && res.headers && res.headers.get
          ? (res.headers.get('content-type') || '') : '';
        if (res && res.ok && type.indexOf('text/html') >= 0 &&
            (url.pathname.indexOf('/manga') === 0 ||
             url.pathname === '/app' || url.pathname === '/index.html')) {
          var copy = res.clone();
          caches.open(SHELL_CACHE).then(function (cache) {
            cache.put('./index.html', copy);
          });
        }
        return res;
      }).catch(function () {
        return caches.match('./index.html', { ignoreSearch: true })
          .then(function (cached) {
            return cached || new Response(
              '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8">' +
              '<title>Musashi</title><body style="background:#000;color:#fff;' +
              'font-family:sans-serif;text-align:center;padding:40px">' +
              '<h1>لا اتصال بالإنترنت</h1><p>افتح التطبيق مرة واحدة وأنت متصل ' +
              'ليُخزَّن هيكله، ثم ستعمل قراءة الفصول المحمّلة دون إنترنت.</p>',
              { headers: { 'content-type': 'text/html; charset=utf-8' } });
          });
      })
    );
    return;
  }

  /* صور صفحات/أغلفة مرفوعة من عناصر img: cache-first بحدود.
     طلبات fetch البرمجية (تحميل فصل) تمر للشبكة كما كانت. */
  if (isUploadImage(url) && req.destination === 'image') {
    event.respondWith(
      caches.open(IMAGE_CACHE).then(function (cache) {
        return cache.match(req, { ignoreSearch: true })
          .then(function (cached) {
            if (cached && imageResponseFresh(cached)) return cached;
            return fetch(req).then(function (res) {
              return cacheImageResponse(cache, req, res)
                .then(function () { return res; });
            }).catch(function () {
              if (cached) return cached;
              throw new Error('image_offline');
            });
          });
      })
    );
    return;
  }

  var isShellAsset = /(\/manifest\.webmanifest|\/icons\/[^/]+\.png|\/favicon[^/]*\.png)$/
    .test(url.pathname);
  if (isShellAsset) {
    /* stale-while-revalidate: فوري من الكاش + تحديث في الخلفية */
    event.respondWith(
      caches.match(req, { ignoreSearch: true }).then(function (cached) {
        var network = fetch(req).then(function (res) {
          if (res && res.ok) {
            var copy = res.clone();
            caches.open(SHELL_CACHE).then(function (cache) {
              cache.put(req, copy);
            });
          }
          return res;
        }).catch(function () { return cached; });
        return cached || network;
      })
    );
  }
  /* بقية طلبات نفس الأصل: شبكة افتراضيًا بلا تدخل */
});

/* ---------- Web Push: إشعارات فصول جديدة ---------- */
self.addEventListener('push', function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = {}; }
  var title = data.title || 'فصل جديد';
  var options = {
    body: data.body || 'صدر فصل جديد لعمل في مفضلتك',
    icon: './icons/icon-192.png',
    badge: './icons/favicon-32.png',
    dir: 'rtl',
    lang: 'ar',
    tag: data.tag || 'new-chapter',
    renotify: true,
    data: { url: data.url || './index.html#/notifications' }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var target = new URL(
    (event.notification.data && event.notification.data.url) ||
      './index.html#/notifications',
    self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then(function (clients) {
        for (var i = 0; i < clients.length; i++) {
          var client = clients[i];
          if (client.url.indexOf(self.registration.scope) === 0 &&
              'focus' in client) {
            if ('navigate' in client) client.navigate(target);
            return client.focus();
          }
        }
        return self.clients.openWindow(target);
      })
  );
});

self.addEventListener('pushsubscriptionchange', function (event) {
  /* انتهى الاشتراك أو تغيّر: أعِد الاشتراك بنفس المفتاح وأبلغ الواجهة
   * المفتوحة لتسجّله في الباكند (المفضلة مرتبطة بالاشتراك هناك). */
  var oldSub = event.oldSubscription;
  var key = oldSub && oldSub.options && oldSub.options.applicationServerKey;
  event.waitUntil(
    self.registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key
    }).then(function (sub) {
      return self.clients.matchAll({ type: 'window' }).then(function (clients) {
        clients.forEach(function (client) {
          client.postMessage({
            type: 'push-subscription-changed',
            subscription: sub.toJSON ? sub.toJSON() : null,
            oldEndpoint: oldSub ? oldSub.endpoint : null
          });
        });
      });
    }).catch(function () { /* ستعيد الواجهة الاشتراك عند فتحها */ })
  );
});
