'use strict';
/*
 * نقطة تشغيل باكند موقع المانجا (المرحلة 4).
 * التشغيل: npm install ثم npm start   (المنفذ الافتراضي 8787، أو PORT=xxxx)
 * يتطلب Node >= 22.5 (SQLite مدمجة node:sqlite).
 * الإعدادات بمتغيرات البيئة: انظر README.md و .env.example
 */
const { createApp } = require('./app');

const PORT = Number(process.env.PORT) || 8787;
// HOST=127.0.0.1 عند تشغيله من مشرف البوت (داخلي فقط، العام عبر /manga)
const HOST = process.env.HOST || undefined;
const app = createApp();

if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log('manga-site backend يعمل على http://localhost:' + PORT);
    console.log('  GET  /api/sources · /api/sources/:id/health');
    console.log('  POST /api/auth/register · /api/auth/login · /api/auth/logout');
    console.log('  POST /api/sync/push · GET /api/sync/pull');
    console.log('  GET  /api/leaderboard · /api/recommendations · /api/openapi.json');
    console.log('  GET  /api/catalog/works · /api/catalog/works/:id/chapters/:n/pages');
    console.log('  إدارة الكتالوج للمشرف من الواجهة: /app#/admin/catalog');
    console.log('  PWA: /manifest.webmanifest · /sw.js · /icons/ (تثبيت من المتصفح)');
    console.log(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
      ? '  Web Push مهيأ (VAPID) — إشعارات فصول جديدة للمفضلة'
      : '  [تنبيه] Web Push غير مهيأ: ولّد مفاتيح VAPID بـ npm run vapid');
    const mailer = require('./lib/mailer');
    if (mailer.isDevFallback() && !mailer.smtpConfigured()) {
      console.log('  [dev] لا SMTP كامل: رموز التحقق/الاستعادة تظهر في الرد (devCode/devToken) — development/test فقط');
    } else if (!mailer.smtpConfigured()) {
      console.log('  [تنبيه] SMTP غير مضبوط/ناقص (HOST+USER+PASS في بيئة البوت): رموز التحقق/الاستعادة لن تصل ولن تظهر في الرد');
    }
  });
}

module.exports = app;
