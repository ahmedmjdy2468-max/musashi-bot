# 📱 تطبيق مانجا موساشي (Android APK)

- أوامر البوت `.مانجا_ويب` و`.ويب_مانجا` (و`.المانها_الويب`) ترسل بطاقة بزر
  CTA أخضر إلى صفحة تحميل التطبيق `/manga/download` — لا رابط طويل/توكن/رقم ظاهر.
- صفحة التحميل عربية RTL: اسم/أيقونة/إصدار/حجم فعلي/زر تحميل APK/خطوات
  تثبيت أندرويد والسماح بالتثبيت من المتصفح/زر فتح الموقع كبديل ثانوي.
- `GET /manga/download/apk` يقدم الـAPK نفسه
  (`application/vnd.android.package-archive` + `Content-Disposition`).
- الـAPK محفوظ في `lib/mangaApp/musashi-manga.apk.b64` (نص base64، نفس نمط
  أصول الصور في المشروع) مع `musashi-manga.meta.json`؛ الحجم المعروض من
  الملف الفعلي. تحديثه: انظر `android-app/README.md`.
- التطبيق (`android-app/`، Java + WebView) يفتح خدمة Musashi الحية نفسها
  (`https://musashi.cc.cd/manga`، قابل للتغيير في `strings.xml` قبل البناء):
  الموقع والباكند والحسابات والمكتبة كما هي، وزر «فتح الموقع» يبقى بديلًا.
- التوقيع **debug** قابل للتثبيت المباشر — ليس توقيع متجر، ولا keystore في المستودع.
- بناء جديد: Workflow «بناء تطبيق مانجا موساشي» في GitHub Actions أو محليًا
  (انظر `android-app/README.md`).
