# 📱 تطبيق مانجا موساشي (Android)

تطبيق أندرويد خفيف (Java + WebView، بلا مكتبات خارجية) يفتح خدمة Musashi
الحية نفسها (`https://app.musashi.cc.cd/manga` افتراضيًا) داخل التطبيق:
نفس الموقع والباكند والحسابات والمكتبة — بلا أي محتوى داخل التطبيق.

- الاسم: **مانجا موساشي** · الحزمة: `com.musashi.manga` · الإصدار `1.0.0`
- شاشة بداية عربية، صفحة خطأ اتصال عربية مع إعادة محاولة، شريط تقدم.
- زر رجوع أندرويد يتنقل داخل التطبيق أولًا.
- روابط خدمة موساشي تبقى داخل التطبيق؛ الروابط الخارجية تفتح في المتصفح/تطبيقاتها.
- رفع صور/ملفات (منتقي ملفات النظام) وتنزيل CBZ/ZIP/ملفات إلى مجلد التنزيلات.
- أيقونة موساشي الحالية (أصول `.b64` تُفك قبل البناء).

## البناء

```bash
cd android-app
bash decode-assets.sh
gradle assembleDebug            # APK تجريبي قابل للتثبيت المباشر
# تغيير عنوان الخدمة: عدّل app_url في app/src/main/res/values/strings.xml
```

الناتج: `app/build/outputs/apk/debug/app-debug.apk`

> التوقيع الحالي **debug** (قابل للتثبيت المباشر من صفحة التحميل) وليس توقيع
> متجر. لا يوجد أي keystore خاص في المستودع؛ توقيع إصدار رسمي يتم خارجيًا.

## النشر في البوت

صفحة التحميل `/manga/download` وملف الـAPK يقدّمهما البوت نفسه
(`lib/mangaAppDownload.js`). الـAPK المنشور محفوظ نصيًا في
`lib/mangaApp/musashi-manga.apk.b64` مع `musashi-manga.meta.json`
(الإصدار/الحجم/SHA-256). لتحديثه بعد بناء جديد:

```bash
base64 -w 76 app/build/outputs/apk/debug/app-debug.apk > ../lib/mangaApp/musashi-manga.apk.b64
# ثم حدّث versionName/versionCode/sha256 في ../lib/mangaApp/musashi-manga.meta.json
```

أو شغّل Workflow «بناء تطبيق مانجا موساشي» في GitHub Actions ونزّل الـAPK
من Artifacts. أوامر البوت `.مانجا_ويب` و`.ويب_مانجا` ترسل زر التحميل.
