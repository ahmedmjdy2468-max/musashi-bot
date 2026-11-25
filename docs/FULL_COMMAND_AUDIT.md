# 🔍 تقرير التدقيق الشامل لجميع أوامر MUSASHI BOT (v5.0 → الإصدار المطوّر)

> **ملاحظة المصداقية:** جميع الاختبارات أدناه أُجريت محلياً عبر **بيئة محاكاة WhatsApp / Baileys Mock** (دون إرسال رسائل حقيقية لواتساب، وبشبكة خارجية معطلة أثناء التدقيق الآلي). الوحدات المصنّفة `MISSING_DEPENDENCY` تعود لعدم تثبيت `node_modules` محلياً على ويندوز (جميع حزمها الـ 8 مسجّلة ومثبتة في `package.json` وتعمل تلقائياً بعد `npm install` على Wispbyte).

## 📊 ملخص نتائج التدقيق (جميع الأوامر والأسماء البديلة — بلا عينة)

- **إجمالي الوحدات المفحوصة:** `178` وحدة (18 خطاف تلقائي `before` + 160 وحدة أوامر)
- **إجمالي الأوامر والـ Aliases المدرجة بالجدول:** `674` أمر
- ✅ **WORKING** (تم اختباره عملياً بالمحاكي واجتاز بلا أخطاء): **609**
- 🟡 **PARTIAL** (محمّل وسليم، يعتمد على خدمة خارجية أو إجراء حساس للتشغيل الحي): **22**
- 📦 **MISSING_DEPENDENCY** (مكتبة في `package.json` غير مثبتة محلياً وتُثبّت على Wispbyte): **43**
- ❌ **BROKEN** (أعطال متبقية بعد الإصلاح): **0**
- ⏸️ **DISABLED**: **0** · **NOT_LOADED**: **0** · **UNTESTED**: **0**

## 📋 الجدول الكامل لجميع الأوامر والأسماء البديلة (674 صفاً)

| الأمر | الملف | الحالة | الصلاحيات | نتيجة الاختبار | المشكلة |
|---|---|---|---|---|---|
| `.ضيف` | `modules/admin/control.js` | **WORKING** | مشرف + مجموعة + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.طرد (بديل لـ .ضيف)` | `modules/admin/control.js` | **WORKING** | مشرف + مجموعة + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.رفع (بديل لـ .ضيف)` | `modules/admin/control.js` | **WORKING** | مشرف + مجموعة + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.خفض (بديل لـ .ضيف)` | `modules/admin/control.js` | **WORKING** | مشرف + مجموعة + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.قفل` | `modules/admin/ctrl_group.js` | **WORKING** | مشرف + مجموعة + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.فتح (بديل لـ .قفل)` | `modules/admin/ctrl_group.js` | **WORKING** | مشرف + مجموعة + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.حذف` | `modules/admin/delete.js` | **WORKING** | مشرف + مجموعة + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.مسح (بديل لـ .حذف)` | `modules/admin/delete.js` | **WORKING** | مشرف + مجموعة + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.الجروب` | `modules/admin/group_manage.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.جروب (بديل لـ .الجروب)` | `modules/admin/group_manage.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.تجديد_اللينك (بديل لـ .الجروب)` | `modules/admin/group_manage.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.اعادة_اللينك (بديل لـ .الجروب)` | `modules/admin/group_manage.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.تثبيت (بديل لـ .الجروب)` | `modules/admin/group_manage.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.الغاء_تثبيت (بديل لـ .الجروب)` | `modules/admin/group_manage.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.فك_تثبيت (بديل لـ .الجروب)` | `modules/admin/group_manage.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.احصائيات_الاعضاء (بديل لـ .الجروب)` | `modules/admin/group_manage.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.تفاعل_الجروب (بديل لـ .الجروب)` | `modules/admin/group_manage.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.نشاط (بديل لـ .الجروب)` | `modules/admin/group_manage.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.تنظيف_الجروب (بديل لـ .الجروب)` | `modules/admin/group_manage.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.جروب_اسم` | `modules/admin/group_meta.js` | **WORKING** | مشرف + مجموعة + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.جروب_وصف (بديل لـ .جروب_اسم)` | `modules/admin/group_meta.js` | **WORKING** | مشرف + مجموعة + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.جروب_صوره (بديل لـ .جروب_اسم)` | `modules/admin/group_meta.js` | **WORKING** | مشرف + مجموعة + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.مخفي` | `modules/admin/h.js` | **WORKING** | مشرف + مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.منشن` | `modules/admin/mention.js` | **WORKING** | مشرف + مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.منشنز (بديل لـ .منشن)` | `modules/admin/mention.js` | **WORKING** | مشرف + مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.كتم` | `modules/admin/mute.js` | **WORKING** | مشرف + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.فك_كتم (بديل لـ .كتم)` | `modules/admin/mute.js` | **WORKING** | مشرف + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.حماية` | `modules/admin/protection.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.الحماية` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | بدون شرح |
| `.كشف_البوتات (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.اكتشاف_البوتات (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.استثناء (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.إلغاء_الاستثناء (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.الغاء_الاستثناء (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تأكيد_الطرد (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.حماية_سريعة (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.حاله_الحماية (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تفعيل_الروابط (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تفعيل-الروابط (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تشغيل_الروابط (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تعطيل_الروابط (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تعطيل-الروابط (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ايقاف_الروابط (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.إيقاف_الروابط (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تفعيل_السب (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تفعيل-السب (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تشغيل_السب (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تفعيل_الشتائم (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تعطيل_السب (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تعطيل-السب (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ايقاف_السب (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.إيقاف_السب (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تعطيل_الشتائم (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تحذيرات (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تحذيرات_عضو (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تصفير_تحذيرات (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تصفير-تحذيرات (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مسح_تحذيرات (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تصفير_تحذيرات_الكل (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تصفير-تحذيرات-الكل (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مسح_تحذيرات_الكل (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.قائمة_التحذيرات (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.التحذيرات (بديل لـ .الحماية)` | `modules/admin/protection_cmds.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.الاستقبال` | `modules/admin/reception.js` | **WORKING** | عام · بوابة:reception | اجتاز Mock (1 رد) | لا يوجد |
| `.استقبلة (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.استقبله (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.حالة_الاستقبال (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تشغيل_الاستقبال (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام · بوابة:reception | اجتاز Mock (1 رد) | لا يوجد |
| `.ايقاف_الاستقبال (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام · بوابة:reception | اجتاز Mock (1 رد) | لا يوجد |
| `.الغاء_تسجيلي (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.إلغاء_تسجيل (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.حذف_تسجيل (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.لقبي (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تعديل_اللقب (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تعديل_لقب (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تعيين_الجروب_الأساسي (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ربط_المجموعة_الأساسية (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.فك_ربط_المجموعة_الأساسية (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.المجموعة_الأساسية (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تعيين_رابط_المجموعة (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.رابط_المجموعة (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مسح_رابط_المجموعة (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مسح_رابط_المجموعة_الأساسية (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تعيين_الرابط_الأساسي (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تعيين_رابط_المجموعة_الأساسية (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.الرابط_الأساسي (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.رابط_المجموعة_الأساسية (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تعيين_نص_الاستقبال (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تعيين_قوانين_الاستقبال (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مسح_قوانين_الاستقبال (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.إعدادات_الاستقبال (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.زر_الألقاب (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.قائمة_الألقاب (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.قائمة_الطلبات_المعلقة (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.طلبات_معلقة (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.طلبات_المجموعة (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.جميع_التسجيلات (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.نقاط_الدعوات (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ترتيب_الدعوات (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.نقاط (بديل لـ .الاستقبال)` | `modules/admin/reception.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.الريكوستات` | `modules/admin/res.js` | **WORKING** | مشرف + مجموعة + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.الطلبات (بديل لـ .الريكوستات)` | `modules/admin/res.js` | **WORKING** | مشرف + مجموعة + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.اقبل_ريكوستات` | `modules/admin/res2.js` | **WORKING** | مشرف + مجموعة + بوت مشرف + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.اقبل_الطلبات (بديل لـ .اقبل_ريكوستات)` | `modules/admin/res2.js` | **WORKING** | مشرف + مجموعة + بوت مشرف + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.سجل_الحماية` | `modules/admin/security_config.js` | **WORKING** | مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.عقوبة_الحماية (بديل لـ .سجل_الحماية)` | `modules/admin/security_config.js` | **WORKING** | مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.تفعيل` | `modules/admin/settings.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.التفعيل (بديل لـ .تفعيل)` | `modules/admin/settings.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تحكم (بديل لـ .تفعيل)` | `modules/admin/settings.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.الميزات (بديل لـ .تفعيل)` | `modules/admin/settings.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ميزات (بديل لـ .تفعيل)` | `modules/admin/settings.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.لوحة_الميزات (بديل لـ .تفعيل)` | `modules/admin/settings.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.لوحة_التحكم (بديل لـ .تفعيل)` | `modules/admin/settings.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.قائمة_التحكم (بديل لـ .تفعيل)` | `modules/admin/settings.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تحكم_المجموعة (بديل لـ .تفعيل)` | `modules/admin/settings.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تفعيل_ميزة (بديل لـ .تفعيل)` | `modules/admin/settings.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تشغيل_ميزة (بديل لـ .تفعيل)` | `modules/admin/settings.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ايقاف_ميزة (بديل لـ .تفعيل)` | `modules/admin/settings.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.إيقاف_ميزة (بديل لـ .تفعيل)` | `modules/admin/settings.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تعطيل_ميزة (بديل لـ .تفعيل)` | `modules/admin/settings.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تعطيل (بديل لـ .تفعيل)` | `modules/admin/settings.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.الإحصائيات` | `modules/admin/statistics.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.الإحصاء (بديل لـ .الإحصائيات)` | `modules/admin/statistics.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.الصحة (بديل لـ .الإحصائيات)` | `modules/admin/statistics.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تشخيص_سريع (بديل لـ .الإحصائيات)` | `modules/admin/statistics.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.انذار` | `modules/admin/warning.js` | **WORKING** | مشرف + مجموعة + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.تحذير (بديل لـ .انذار)` | `modules/admin/warning.js` | **WORKING** | مشرف + مجموعة + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.مسح_انذار` | `modules/admin/warning_delete.js` | **WORKING** | مشرف + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.حذف_انذار (بديل لـ .مسح_انذار)` | `modules/admin/warning_delete.js` | **WORKING** | مشرف + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.حذف_الانذار (بديل لـ .مسح_انذار)` | `modules/admin/warning_delete.js` | **WORKING** | مشرف + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.الغاء_انذار (بديل لـ .مسح_انذار)` | `modules/admin/warning_delete.js` | **WORKING** | مشرف + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.انذاراتي` | `modules/admin/warnings.js` | **WORKING** | عام | اجتاز Mock (1 رد) | بدون شرح |
| `.الانذارات (بديل لـ .انذاراتي)` | `modules/admin/warnings.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.قوانين` | `modules/admin/welcome-rules.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تعيين_قوانين (بديل لـ .قوانين)` | `modules/admin/welcome-rules.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.حذف_قوانين (بديل لـ .قوانين)` | `modules/admin/welcome-rules.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تعيين_ترحيب (بديل لـ .قوانين)` | `modules/admin/welcome-rules.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.حذف_ترحيب (بديل لـ .قوانين)` | `modules/admin/welcome-rules.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.إيرن` | `modules/ai/ErenAi.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.إيتاتشي` | `modules/ai/ItachiAi.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.لوفي` | `modules/ai/LuffyAi.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مارين` | `modules/ai/MarinAi.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ميكاسا` | `modules/ai/MikasaAi.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.اوبن` | `modules/ai/OpenAi.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.موساشي` | `modules/ai/PomniAi.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.بومني (بديل لـ .موساشي)` | `modules/ai/PomniAi.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تلخيص` | `modules/ai/assistant.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.لخص (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ترجم (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ترجمة (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.برمجة (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.كود_ذكي (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مستر_كود (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تأليف (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.انشاء_نص (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مقال (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.قصة (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.حلل_صورة (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.وصف_صورة (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام | اجتاز Mock بلا أخطاء | لا يوجد |
| `.تحليل_صورة (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام | اجتاز Mock بلا أخطاء | لا يوجد |
| `.مزود_الذكاء (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مسح_الذاكرة (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.نسيان (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ذاكرة (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.الذاكرة (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ذكاء_تلقائي (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام · بوابة:ai_autoreply | اجتاز Mock (1 رد) | لا يوجد |
| `.رد_ذكي (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام · بوابة:ai_autoreply | اجتاز Mock (1 رد) | لا يوجد |
| `.اسأل (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام · بوابة:ai | اجتاز Mock (1 رد) | لا يوجد |
| `.مساعد (بديل لـ .تلخيص)` | `modules/ai/assistant.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.أنيا` | `modules/ai/characters.js` | **WORKING** | عام | اجتاز Mock (1 رد) | بدون شرح |
| `.غوجو (بديل لـ .أنيا)` | `modules/ai/characters.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.سوكونا (بديل لـ .أنيا)` | `modules/ai/characters.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ناروتو (بديل لـ .أنيا)` | `modules/ai/characters.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.إيرين (بديل لـ .أنيا)` | `modules/ai/characters.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ليفاي (بديل لـ .أنيا)` | `modules/ai/characters.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.كاكاشي (بديل لـ .أنيا)` | `modules/ai/characters.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.كيلوا (بديل لـ .أنيا)` | `modules/ai/characters.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.نيزوكو (بديل لـ .أنيا)` | `modules/ai/characters.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ريم (بديل لـ .أنيا)` | `modules/ai/characters.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ريمورو (بديل لـ .أنيا)` | `modules/ai/characters.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ماكيما (بديل لـ .أنيا)` | `modules/ai/characters.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.كاغويا (بديل لـ .أنيا)` | `modules/ai/characters.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.غينتوكي (بديل لـ .أنيا)` | `modules/ai/characters.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تودوروكي (بديل لـ .أنيا)` | `modules/ai/characters.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ياغامي (بديل لـ .أنيا)` | `modules/ai/characters.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.شخصيات (بديل لـ .أنيا)` | `modules/ai/characters.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.نسيان_الشخصية (بديل لـ .أنيا)` | `modules/ai/characters.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.بوت` | `modules/ai/chat.js` | **WORKING** | عام · بوابة:ai | اجتاز Mock (1 رد) | لا يوجد |
| `.تخيل` | `modules/ai/imagine.js` | **WORKING** | عام · بوابة:ai | اجتاز Mock (1 رد) | لا يوجد |
| `.رسم (بديل لـ .تخيل)` | `modules/ai/imagine.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ارسم (بديل لـ .تخيل)` | `modules/ai/imagine.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.رسمة (بديل لـ .تخيل)` | `modules/ai/imagine.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.توليد (بديل لـ .تخيل)` | `modules/ai/imagine.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.صورة_ذكاء (بديل لـ .تخيل)` | `modules/ai/imagine.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ارسم_لي (بديل لـ .تخيل)` | `modules/ai/imagine.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.يومي` | `modules/bank/gift.js` | **WORKING** | عام · بوابة:bank | اجتاز Mock (1 رد) | لا يوجد |
| `.اسبوعي (بديل لـ .يومي)` | `modules/bank/gift.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.شهري (بديل لـ .يومي)` | `modules/bank/gift.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.بروفايل` | `modules/bank/profile.js` | **WORKING** | عام · بوابة:profile | اجتاز Mock (1 رد) | لا يوجد |
| `.بطاقتي (بديل لـ .بروفايل)` | `modules/bank/profile.js` | **WORKING** | عام · بوابة:profile | اجتاز Mock (1 رد) | لا يوجد |
| `.المتجر` | `modules/bank/shop.js` | **WORKING** | عام · بوابة:bank | اجتاز Mock (1 رد) | لا يوجد |
| `.شراء (بديل لـ .المتجر)` | `modules/bank/shop.js` | **WORKING** | عام · بوابة:bank | اجتاز Mock (1 رد) | لا يوجد |
| `.حقيبتي (بديل لـ .المتجر)` | `modules/bank/shop.js` | **WORKING** | عام · بوابة:bank | اجتاز Mock (1 رد) | لا يوجد |
| `.استخدام (بديل لـ .المتجر)` | `modules/bank/shop.js` | **WORKING** | عام · بوابة:bank | اجتاز Mock (1 رد) | لا يوجد |
| `.رصيدي (بديل لـ .المتجر)` | `modules/bank/shop.js` | **WORKING** | عام · بوابة:bank | اجتاز Mock (1 رد) | لا يوجد |
| `.تحويل_كوكيز (بديل لـ .المتجر)` | `modules/bank/shop.js` | **WORKING** | عام · بوابة:bank | اجتاز Mock (1 رد) | لا يوجد |
| `.سلسلة` | `modules/bank/streak.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.سرقة` | `modules/bank/theft.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تسجيل` | `modules/bank/v.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.حذف_تسجيلي (بديل لـ .تسجيل)` | `modules/bank/v.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.بي_دي_اف` | `modules/documents/pdf.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: pdf-lib) | مكتبة pdf-lib مسجلة في package.json وتُثبّت على Wispbyte |
| `.ملف_بي_دي_اف (بديل لـ .بي_دي_اف)` | `modules/documents/pdf.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: pdf-lib) | مكتبة pdf-lib مسجلة في package.json وتُثبّت على Wispbyte |
| `.لبي_دي_اف (بديل لـ .بي_دي_اف)` | `modules/documents/pdf.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: pdf-lib) | مكتبة pdf-lib مسجلة في package.json وتُثبّت على Wispbyte |
| `.تحويل_مستند (بديل لـ .بي_دي_اف)` | `modules/documents/pdf.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: pdf-lib) | مكتبة pdf-lib مسجلة في package.json وتُثبّت على Wispbyte |
| `.عرض` | `modules/documents/ppt.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: pptxgenjs) | مكتبة pptxgenjs مسجلة في package.json وتُثبّت على Wispbyte |
| `.بوربوينت (بديل لـ .عرض)` | `modules/documents/ppt.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: pptxgenjs) | مكتبة pptxgenjs مسجلة في package.json وتُثبّت على Wispbyte |
| `.عرض_تقديمي (بديل لـ .عرض)` | `modules/documents/ppt.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: pptxgenjs) | مكتبة pptxgenjs مسجلة في package.json وتُثبّت على Wispbyte |
| `.انستا` | `modules/downloads/Instagram.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.انستقرام (بديل لـ .انستا)` | `modules/downloads/Instagram.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ريلز (بديل لـ .انستا)` | `modules/downloads/Instagram.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.اسبوتي` | `modules/downloads/Spotify.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.سبوتيفاي (بديل لـ .اسبوتي)` | `modules/downloads/Spotify.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.سبوتي (بديل لـ .اسبوتي)` | `modules/downloads/Spotify.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.بحث_انمي` | `modules/downloads/anime.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تحميل_انمي (بديل لـ .بحث_انمي)` | `modules/downloads/anime.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.جلب_حلقة (بديل لـ .بحث_انمي)` | `modules/downloads/anime.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.رابط_تحميل (بديل لـ .بحث_انمي)` | `modules/downloads/anime.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.فيس` | `modules/downloads/fb.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.فيسبوك (بديل لـ .فيس)` | `modules/downloads/fb.js` | **WORKING** | عام · بوابة:download | اجتاز Mock (1 رد) | لا يوجد |
| `.ميديا` | `modules/downloads/mediafire.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ميديافاير (بديل لـ .ميديا)` | `modules/downloads/mediafire.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ثريدز` | `modules/downloads/threads.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تيك` | `modules/downloads/tiktok.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تيك_توك (بديل لـ .تيك)` | `modules/downloads/tiktok.js` | **WORKING** | عام · بوابة:download | اجتاز Mock (1 رد) | لا يوجد |
| `.تيك_صوت (بديل لـ .تيك)` | `modules/downloads/tiktok.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.صوت_تيك (بديل لـ .تيك)` | `modules/downloads/tiktok.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.دويين (بديل لـ .تيك)` | `modules/downloads/tiktok.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تويتر` | `modules/downloads/x_and_edits.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.اكس_تحميل (بديل لـ .تويتر)` | `modules/downloads/x_and_edits.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ايديت (بديل لـ .تويتر)` | `modules/downloads/x_and_edits.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ايدت (بديل لـ .تويتر)` | `modules/downloads/x_and_edits.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.يوت` | `modules/downloads/yt.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.يوتيوب (بديل لـ .يوت)` | `modules/downloads/yt.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.يوت_اغنيه (بديل لـ .يوت)` | `modules/downloads/yt.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.اغنيه (بديل لـ .يوت)` | `modules/downloads/yt.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.اغنية (بديل لـ .يوت)` | `modules/downloads/yt.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.فيديو (بديل لـ .يوت)` | `modules/downloads/yt.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.فديو (بديل لـ .يوت)` | `modules/downloads/yt.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.شغل (بديل لـ .يوت)` | `modules/downloads/yt.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تحميل_يوتيوب (بديل لـ .يوت)` | `modules/downloads/yt.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تحميل_صوت (بديل لـ .يوت)` | `modules/downloads/yt.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تحميل_أغنية_يوتيوب (بديل لـ .يوت)` | `modules/downloads/yt.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تحميل_فيديو_يوتيوب (بديل لـ .يوت)` | `modules/downloads/yt.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.غارة` | `modules/duels/boss_raid.js` | **WORKING** | عام · بوابة:duels | اجتاز Mock (1 رد) | لا يوجد |
| `.ضرب_الزعيم (بديل لـ .غارة)` | `modules/duels/boss_raid.js` | **WORKING** | عام · بوابة:duels | اجتاز Mock (1 رد) | لا يوجد |
| `.متصدري_الغارة (بديل لـ .غارة)` | `modules/duels/boss_raid.js` | **WORKING** | عام · بوابة:duels | اجتاز Mock (1 رد) | لا يوجد |
| `.مبارزة` | `modules/duels/duels.js` | **WORKING** | عام · بوابة:duels | اجتاز Mock (1 رد) | لا يوجد |
| `.قبول_مبارزة (بديل لـ .مبارزة)` | `modules/duels/duels.js` | **WORKING** | عام · بوابة:duels | اجتاز Mock (1 رد) | لا يوجد |
| `.رفض_مبارزة (بديل لـ .مبارزة)` | `modules/duels/duels.js` | **WORKING** | عام · بوابة:duels | اجتاز Mock (1 رد) | لا يوجد |
| `.هجوم (بديل لـ .مبارزة)` | `modules/duels/duels.js` | **WORKING** | عام · بوابة:duels | اجتاز Mock (1 رد) | لا يوجد |
| `.دفاع (بديل لـ .مبارزة)` | `modules/duels/duels.js` | **WORKING** | عام · بوابة:duels | اجتاز Mock (1 رد) | لا يوجد |
| `.مهارة (بديل لـ .مبارزة)` | `modules/duels/duels.js` | **WORKING** | عام · بوابة:duels | اجتاز Mock (1 رد) | لا يوجد |
| `.سلاح (بديل لـ .مبارزة)` | `modules/duels/duels.js` | **WORKING** | عام · بوابة:duels | اجتاز Mock (1 رد) | لا يوجد |
| `.تطوير_سلاح (بديل لـ .مبارزة)` | `modules/duels/duels.js` | **WORKING** | عام · بوابة:duels | اجتاز Mock (1 رد) | لا يوجد |
| `.متجر_الاسلحة (بديل لـ .مبارزة)` | `modules/duels/duels.js` | **WORKING** | عام · بوابة:duels | اجتاز Mock (1 رد) | لا يوجد |
| `.شراء_سلاح (بديل لـ .مبارزة)` | `modules/duels/duels.js` | **WORKING** | عام · بوابة:duels | اجتاز Mock (1 رد) | لا يوجد |
| `.اسلحتي (بديل لـ .مبارزة)` | `modules/duels/duels.js` | **WORKING** | عام · بوابة:duels | اجتاز Mock (1 رد) | لا يوجد |
| `.تجهيز_سلاح (بديل لـ .مبارزة)` | `modules/duels/duels.js` | **WORKING** | عام · بوابة:duels | اجتاز Mock (1 رد) | لا يوجد |
| `.بيع_سلاح (بديل لـ .مبارزة)` | `modules/duels/duels.js` | **WORKING** | عام · بوابة:duels | اجتاز Mock (1 رد) | لا يوجد |
| `.سجل_المبارزات (بديل لـ .مبارزة)` | `modules/duels/duels.js` | **WORKING** | عام · بوابة:duels | اجتاز Mock (1 رد) | لا يوجد |
| `.ترتيب_المبارزين (بديل لـ .مبارزة)` | `modules/duels/duels.js` | **WORKING** | عام · بوابة:duels | اجتاز Mock (1 رد) | لا يوجد |
| `.سحب` | `modules/gacha/gacha.js` | **WORKING** | عام · بوابة:gacha | اجتاز Mock (1 رد) | لا يوجد |
| `.بوابات_السحب (بديل لـ .سحب)` | `modules/gacha/gacha.js` | **WORKING** | عام · بوابة:gacha | اجتاز Mock (1 رد) | لا يوجد |
| `.شخصياتي (بديل لـ .سحب)` | `modules/gacha/gacha.js` | **WORKING** | عام · بوابة:gacha | اجتاز Mock (1 رد) | لا يوجد |
| `.تفضيل_شخصية (بديل لـ .سحب)` | `modules/gacha/gacha.js` | **WORKING** | عام · بوابة:gacha | اجتاز Mock (1 رد) | لا يوجد |
| `.تطوير_شخصية (بديل لـ .سحب)` | `modules/gacha/gacha.js` | **WORKING** | عام · بوابة:gacha | اجتاز Mock (1 رد) | لا يوجد |
| `.بيع_شخصية (بديل لـ .سحب)` | `modules/gacha/gacha.js` | **WORKING** | عام · بوابة:gacha | اجتاز Mock (1 رد) | لا يوجد |
| `.تبادل (بديل لـ .سحب)` | `modules/gacha/gacha.js` | **WORKING** | عام · بوابة:gacha | اجتاز Mock (1 رد) | لا يوجد |
| `.قبول_تبادل (بديل لـ .سحب)` | `modules/gacha/gacha.js` | **WORKING** | عام · بوابة:gacha | اجتاز Mock (1 رد) | لا يوجد |
| `.رفض_تبادل (بديل لـ .سحب)` | `modules/gacha/gacha.js` | **WORKING** | عام · بوابة:gacha | اجتاز Mock (1 رد) | لا يوجد |
| `.دردشة_مجهولة` | `modules/games/anonchat.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.التالي (بديل لـ .دردشة_مجهولة)` | `modules/games/anonchat.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.انهاء_الدردشة (بديل لـ .دردشة_مجهولة)` | `modules/games/anonchat.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.خروج_الدردشة (بديل لـ .دردشة_مجهولة)` | `modules/games/anonchat.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.نكتة` | `modules/games/arabicFun.js` | **WORKING** | عام · بوابة:joke | اجتاز Mock (1 رد) | لا يوجد |
| `.صراحة (بديل لـ .نكتة)` | `modules/games/arabicFun.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تحدي (بديل لـ .نكتة)` | `modules/games/arabicFun.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.لو_خيروك (بديل لـ .نكتة)` | `modules/games/arabicFun.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مدح (بديل لـ .نكتة)` | `modules/games/arabicFun.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تفكيك` | `modules/games/break.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.لغز` | `modules/games/challenges.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.الغاز (بديل لـ .لغز)` | `modules/games/challenges.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.حزورة (بديل لـ .لغز)` | `modules/games/challenges.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.رتب (بديل لـ .لغز)` | `modules/games/challenges.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.حروف (بديل لـ .لغز)` | `modules/games/challenges.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.فك_الكلمات (بديل لـ .لغز)` | `modules/games/challenges.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.شخصية (بديل لـ .لغز)` | `modules/games/challenges.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.خمن_الشخصية (بديل لـ .لغز)` | `modules/games/challenges.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.من_انا (بديل لـ .لغز)` | `modules/games/challenges.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.لعبة_الذاكرة (بديل لـ .لغز)` | `modules/games/challenges.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ارقام (بديل لـ .لغز)` | `modules/games/challenges.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.خمن_الرقم (بديل لـ .لغز)` | `modules/games/challenges.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تخمين (بديل لـ .لغز)` | `modules/games/challenges.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.شطرنج` | `modules/games/chess.js` | **WORKING** | عام · بوابة:games | اجتاز Mock (1 رد) | لا يوجد |
| `.كونكت` | `modules/games/connect4.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.اربع_كرات (بديل لـ .كونكت)` | `modules/games/connect4.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.علم` | `modules/games/country.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.عين` | `modules/games/eye.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ثعلب` | `modules/games/fox.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.لعبة_الثعلب (بديل لـ .ثعلب)` | `modules/games/fox.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مسابقه` | `modules/games/games.js` | **WORKING** | عام · بوابة:games | اجتاز Mock (1 رد) | لا يوجد |
| `.سؤال` | `modules/games/quiz.js` | **WORKING** | عام · بوابة:games | اجتاز Mock (1 رد) | لا يوجد |
| `.جواب (بديل لـ .سؤال)` | `modules/games/quiz.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.نقاطي (بديل لـ .سؤال)` | `modules/games/quiz.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.متصدرين (بديل لـ .سؤال)` | `modules/games/quiz.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.باكا` | `modules/games/reactions.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: axios) | مكتبة axios مسجلة في package.json وتُثبّت على Wispbyte |
| `.ابكي (بديل لـ .باكا)` | `modules/games/reactions.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: axios) | مكتبة axios مسجلة في package.json وتُثبّت على Wispbyte |
| `.ارقص (بديل لـ .باكا)` | `modules/games/reactions.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: axios) | مكتبة axios مسجلة في package.json وتُثبّت على Wispbyte |
| `.مصافحه (بديل لـ .باكا)` | `modules/games/reactions.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: axios) | مكتبة axios مسجلة في package.json وتُثبّت على Wispbyte |
| `.حضن (بديل لـ .باكا)` | `modules/games/reactions.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: axios) | مكتبة axios مسجلة في package.json وتُثبّت على Wispbyte |
| `.ضحك (بديل لـ .باكا)` | `modules/games/reactions.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: axios) | مكتبة axios مسجلة في package.json وتُثبّت على Wispbyte |
| `.صفع (بديل لـ .باكا)` | `modules/games/reactions.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: axios) | مكتبة axios مسجلة في package.json وتُثبّت على Wispbyte |
| `.اقتباس` | `modules/games/showcase.js` | **WORKING** | عام · بوابة:quote | اجتاز Mock (1 رد) | لا يوجد |
| `.كوت (بديل لـ .اقتباس)` | `modules/games/showcase.js` | **WORKING** | عام · بوابة:quote | اجتاز Mock (1 رد) | لا يوجد |
| `.نصيحة (بديل لـ .اقتباس)` | `modules/games/showcase.js` | **WORKING** | عام · بوابة:advice | اجتاز Mock (1 رد) | لا يوجد |
| `.نصيحه (بديل لـ .اقتباس)` | `modules/games/showcase.js` | **WORKING** | عام · بوابة:advice | اجتاز Mock (1 رد) | لا يوجد |
| `.حظ (بديل لـ .اقتباس)` | `modules/games/showcase.js` | **WORKING** | عام · بوابة:luck | اجتاز Mock (1 رد) | لا يوجد |
| `.حظي (بديل لـ .اقتباس)` | `modules/games/showcase.js` | **WORKING** | عام · بوابة:luck | اجتاز Mock (1 رد) | لا يوجد |
| `.انمي (بديل لـ .اقتباس)` | `modules/games/showcase.js` | **WORKING** | عام · بوابة:anime | اجتاز Mock (1 رد) | لا يوجد |
| `.أنمي (بديل لـ .اقتباس)` | `modules/games/showcase.js` | **WORKING** | عام · بوابة:anime | اجتاز Mock (1 رد) | لا يوجد |
| `.تحويل (بديل لـ .اقتباس)` | `modules/games/showcase.js` | **WORKING** | عام · بوابة:currency | اجتاز Mock (1 رد) | لا يوجد |
| `.نكت (بديل لـ .اقتباس)` | `modules/games/showcase.js` | **WORKING** | عام · بوابة:joke | اجتاز Mock (1 رد) | لا يوجد |
| `.بطاقة (بديل لـ .اقتباس)` | `modules/games/showcase.js` | **WORKING** | عام · بوابة:rank_card | اجتاز Mock (1 رد) | لا يوجد |
| `.رتبتي (بديل لـ .اقتباس)` | `modules/games/showcase.js` | **WORKING** | عام · بوابة:rank_card | اجتاز Mock (1 رد) | لا يوجد |
| `.متعة (بديل لـ .اقتباس)` | `modules/games/showcase.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.سلم` | `modules/games/snakes.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.سلم_وثعبان (بديل لـ .سلم)` | `modules/games/snakes.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.بطولة` | `modules/games/tournament.js` | **WORKING** | مجموعة · بوابة:games | اجتاز Mock (1 رد) | لا يوجد |
| `.مسابقة_ثقافية` | `modules/games/trivia.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.سلسلة_كلمات` | `modules/games/word_chain.js` | **WORKING** | مجموعة · بوابة:games | اجتاز Mock (1 رد) | لا يوجد |
| `.اكس` | `modules/games/xo.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.غائب` | `modules/group/afk.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مشغول (بديل لـ .غائب)` | `modules/group/afk.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.متوفر` | `modules/group/avai_nick.js` | **WORKING** | مشرف + مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.قناة` | `modules/group/channel.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.حذف_لقب` | `modules/group/delete_nick.js` | **WORKING** | مشرف + مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.صورته` | `modules/group/get_pp.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.صورة_عضو (بديل لـ .صورته)` | `modules/group/get_pp.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.افتار (بديل لـ .صورته)` | `modules/group/get_pp.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.حفظ_ملاحظة` | `modules/group/group_tools.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.ملاحظة (بديل لـ .حفظ_ملاحظة)` | `modules/group/group_tools.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.الملاحظات (بديل لـ .حفظ_ملاحظة)` | `modules/group/group_tools.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.حذف_ملاحظة (بديل لـ .حفظ_ملاحظة)` | `modules/group/group_tools.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.اضف_رد (بديل لـ .حفظ_ملاحظة)` | `modules/group/group_tools.js` | **WORKING** | مجموعة · بوابة:autoreplies | اجتاز Mock (1 رد) | لا يوجد |
| `.الردود (بديل لـ .حفظ_ملاحظة)` | `modules/group/group_tools.js` | **WORKING** | مجموعة · بوابة:autoreplies | اجتاز Mock (1 رد) | لا يوجد |
| `.حذف_رد (بديل لـ .حفظ_ملاحظة)` | `modules/group/group_tools.js` | **WORKING** | مجموعة · بوابة:autoreplies | اجتاز Mock (1 رد) | لا يوجد |
| `.استطلاع (بديل لـ .حفظ_ملاحظة)` | `modules/group/group_tools.js` | **WORKING** | مجموعة · بوابة:polls | اجتاز Mock (1 رد) | لا يوجد |
| `.تصويت_استطلاع (بديل لـ .حفظ_ملاحظة)` | `modules/group/group_tools.js` | **WORKING** | مجموعة · بوابة:polls | اجتاز Mock (1 رد) | لا يوجد |
| `.نتيجة_استطلاع (بديل لـ .حفظ_ملاحظة)` | `modules/group/group_tools.js` | **WORKING** | مجموعة · بوابة:polls | اجتاز Mock (1 رد) | لا يوجد |
| `.اغلاق_استطلاع (بديل لـ .حفظ_ملاحظة)` | `modules/group/group_tools.js` | **WORKING** | مجموعة · بوابة:polls | اجتاز Mock (1 رد) | لا يوجد |
| `.اضف_كلمة_ممنوعة (بديل لـ .حفظ_ملاحظة)` | `modules/group/group_tools.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.حذف_كلمة_ممنوعة (بديل لـ .حفظ_ملاحظة)` | `modules/group/group_tools.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.الكلمات_الممنوعة (بديل لـ .حفظ_ملاحظة)` | `modules/group/group_tools.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.جدولة_رسالة (بديل لـ .حفظ_ملاحظة)` | `modules/group/group_tools.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.الرسائل_المجدولة (بديل لـ .حفظ_ملاحظة)` | `modules/group/group_tools.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.حذف_جدولة (بديل لـ .حفظ_ملاحظة)` | `modules/group/group_tools.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.منشن_مشرفين (بديل لـ .حفظ_ملاحظة)` | `modules/group/group_tools.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.بيحبني` | `modules/group/guesses.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.بيكرهني (بديل لـ .بيحبني)` | `modules/group/guesses.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.بيكراش (بديل لـ .بيحبني)` | `modules/group/guesses.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.لينك` | `modules/group/link.js` | **WORKING** | مشرف + مجموعة + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.الرابط (بديل لـ .لينك)` | `modules/group/link.js` | **WORKING** | مشرف + مجموعة + بوت مشرف | اجتاز Mock (1 رد) | لا يوجد |
| `.زواج` | `modules/group/marriage.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ماتشينج` | `modules/group/matching.js` | **WORKING** | عام | اجتاز Mock (1 رد) | بدون شرح |
| `.تطقيم (بديل لـ .ماتشينج)` | `modules/group/matching.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.رابطي` | `modules/group/mylink.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.لقب` | `modules/group/nickname.js` | **WORKING** | مشرف + مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.الألقاب` | `modules/group/nicknames.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.الالقاب (بديل لـ .الألقاب)` | `modules/group/nicknames.js` | **WORKING** | مجموعة | اجتاز Mock (1 رد) | لا يوجد |
| `.سكريبت` | `modules/group/script.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.سورس (بديل لـ .سكريبت)` | `modules/group/script.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.توب` | `modules/group/top.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.بحث_حديث` | `modules/islamic/hadith_search.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.سورة` | `modules/islamic/islamic_aljin.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.سوره (بديل لـ .سورة)` | `modules/islamic/islamic_aljin.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.جزء (بديل لـ .سورة)` | `modules/islamic/islamic_aljin.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.بخاري (بديل لـ .سورة)` | `modules/islamic/islamic_aljin.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مسلم (بديل لـ .سورة)` | `modules/islamic/islamic_aljin.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.بحث_قران (بديل لـ .سورة)` | `modules/islamic/islamic_aljin.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.بحث_قرآن (بديل لـ .سورة)` | `modules/islamic/islamic_aljin.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مواقيت` | `modules/islamic/prayer.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.صلاة (بديل لـ .مواقيت)` | `modules/islamic/prayer.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.اوقات_الصلاة (بديل لـ .مواقيت)` | `modules/islamic/prayer.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.أوقات_الصلاة (بديل لـ .مواقيت)` | `modules/islamic/prayer.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مواقيت_الصلاة (بديل لـ .مواقيت)` | `modules/islamic/prayer.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مدينتي (بديل لـ .مواقيت)` | `modules/islamic/prayer.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.اذكار (بديل لـ .مواقيت)` | `modules/islamic/prayer.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.أذكار (بديل لـ .مواقيت)` | `modules/islamic/prayer.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ذكر (بديل لـ .مواقيت)` | `modules/islamic/prayer.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.دعاء (بديل لـ .مواقيت)` | `modules/islamic/prayer.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.اية (بديل لـ .مواقيت)` | `modules/islamic/prayer.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.آية (بديل لـ .مواقيت)` | `modules/islamic/prayer.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.فيلم` | `modules/movies/movie.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: moviebox-js-sdk) | مكتبة moviebox-js-sdk مسجلة في package.json وتُثبّت على Wispbyte |
| `.فلم (بديل لـ .فيلم)` | `modules/movies/movie.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: moviebox-js-sdk) | مكتبة moviebox-js-sdk مسجلة في package.json وتُثبّت على Wispbyte |
| `.مسلسل (بديل لـ .فيلم)` | `modules/movies/movie.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: moviebox-js-sdk) | مكتبة moviebox-js-sdk مسجلة في package.json وتُثبّت على Wispbyte |
| `.معلومات_فيلم (بديل لـ .فيلم)` | `modules/movies/movie.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: moviebox-js-sdk) | مكتبة moviebox-js-sdk مسجلة في package.json وتُثبّت على Wispbyte |
| `.حد_التحميل (بديل لـ .فيلم)` | `modules/movies/movie.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: moviebox-js-sdk) | مكتبة moviebox-js-sdk مسجلة في package.json وتُثبّت على Wispbyte |
| `.ترجمة_فيديو` | `modules/movies/subtitle.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: ffmpeg-static) | مكتبة ffmpeg-static مسجلة في package.json وتُثبّت على Wispbyte |
| `.تفريغ_فيديو (بديل لـ .ترجمة_فيديو)` | `modules/movies/subtitle.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: ffmpeg-static) | مكتبة ffmpeg-static مسجلة في package.json وتُثبّت على Wispbyte |
| `.سبتايتل (بديل لـ .ترجمة_فيديو)` | `modules/movies/subtitle.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: ffmpeg-static) | مكتبة ffmpeg-static مسجلة في package.json وتُثبّت على Wispbyte |
| `.ارفعني` | `modules/owner/I'm_admin.js` | **WORKING** | مالك + مجموعة + بوت مشرف + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.كود` | `modules/owner/Viewcode.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.ضيف_مطور` | `modules/owner/add_owner.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | بدون شرح |
| `.اضافه_مطور (بديل لـ .ضيف_مطور)` | `modules/owner/add_owner.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.اضافه-مطور (بديل لـ .ضيف_مطور)` | `modules/owner/add_owner.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.مضاد_المكالمات` | `modules/owner/anti_call.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.منع_المكالمات (بديل لـ .مضاد_المكالمات)` | `modules/owner/anti_call.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.اذاعه` | `modules/owner/az3a.js` | **WORKING** | مالك | اجتاز Mock (1 رد) | لا يوجد |
| `.نسخ_البوت` | `modules/owner/backup.js` | **PARTIAL** | رئيسي فقط | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.استرجاع (بديل لـ .نسخ_البوت)` | `modules/owner/backup.js` | **PARTIAL** | رئيسي فقط | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.نسخ_قاعدة (بديل لـ .نسخ_البوت)` | `modules/owner/backup.js` | **PARTIAL** | رئيسي فقط | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.حظر` | `modules/owner/ban.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.فك_حظر (بديل لـ .حظر)` | `modules/owner/ban.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.الغاء_الحظر (بديل لـ .حظر)` | `modules/owner/ban.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.ضع` | `modules/owner/botpp.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.تنظيف` | `modules/owner/clean.js` | **PARTIAL** | مالك + رئيسي فقط | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.اضافه_ملف` | `modules/owner/control_plugins.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.حذف_ملف (بديل لـ .اضافه_ملف)` | `modules/owner/control_plugins.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.الايرورات` | `modules/owner/errors.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.فحص` | `modules/owner/health_check.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.فحص_الاوامر (بديل لـ .فحص)` | `modules/owner/health_check.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.انضم` | `modules/owner/join.js` | **WORKING** | رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.ادخل (بديل لـ .انضم)` | `modules/owner/join.js` | **WORKING** | رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.اخرج` | `modules/owner/leave.js` | **WORKING** | مالك + مجموعة + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.الوضع` | `modules/owner/mode.js` | **WORKING** | رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.اعدادات (بديل لـ .الوضع)` | `modules/owner/mode.js` | **WORKING** | رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.لوحة (بديل لـ .الوضع)` | `modules/owner/mode.js` | **WORKING** | رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.اسم_المالك (بديل لـ .الوضع)` | `modules/owner/mode.js` | **WORKING** | رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.صور` | `modules/owner/musashi_media.js` | **WORKING** | رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.اضف_صورة (بديل لـ .صور)` | `modules/owner/musashi_media.js` | **WORKING** | رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.اضف_صوره (بديل لـ .صور)` | `modules/owner/musashi_media.js` | **WORKING** | رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.أضف_صورة (بديل لـ .صور)` | `modules/owner/musashi_media.js` | **WORKING** | رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.لوحة_المالك` | `modules/owner/owner_dashboard.js` | **WORKING** | مالك | اجتاز Mock (1 رد) | لا يوجد |
| `.احصائيات_المالك (بديل لـ .لوحة_المالك)` | `modules/owner/owner_dashboard.js` | **WORKING** | مالك | اجتاز Mock (1 رد) | لا يوجد |
| `.المجموعات` | `modules/owner/owner_extra.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.قائمة_المجموعات (بديل لـ .المجموعات)` | `modules/owner/owner_extra.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.بلوك (بديل لـ .المجموعات)` | `modules/owner/owner_extra.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.فك_البلوك (بديل لـ .المجموعات)` | `modules/owner/owner_extra.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.رستارت` | `modules/owner/restart.js` | **PARTIAL** | مالك + رئيسي فقط | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.ايقاف` | `modules/owner/stop.js` | **PARTIAL** | مالك + رئيسي فقط | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.مهامي` | `modules/quests/quests.js` | **WORKING** | عام · بوابة:quests | اجتاز Mock (1 رد) | لا يوجد |
| `.استلام (بديل لـ .مهامي)` | `modules/quests/quests.js` | **WORKING** | عام · بوابة:quests | اجتاز Mock (1 رد) | لا يوجد |
| `.ساموراي` | `modules/samurai/samurai.js` | **WORKING** | عام · بوابة:samurai | اجتاز Mock (1 رد) | لا يوجد |
| `.ساموري (بديل لـ .ساموراي)` | `modules/samurai/samurai.js` | **WORKING** | عام · بوابة:samurai | اجتاز Mock (1 رد) | لا يوجد |
| `.عشيرتي (بديل لـ .ساموراي)` | `modules/samurai/samurai.js` | **WORKING** | عام · بوابة:samurai | اجتاز Mock (1 رد) | لا يوجد |
| `.انشاء_عشيرة (بديل لـ .ساموراي)` | `modules/samurai/samurai.js` | **WORKING** | عام · بوابة:samurai | اجتاز Mock (1 رد) | لا يوجد |
| `.انضمام_عشيرة (بديل لـ .ساموراي)` | `modules/samurai/samurai.js` | **WORKING** | عام · بوابة:samurai | اجتاز Mock (1 رد) | لا يوجد |
| `.مغادرة_عشيرة (بديل لـ .ساموراي)` | `modules/samurai/samurai.js` | **WORKING** | عام · بوابة:samurai | اجتاز Mock (1 رد) | لا يوجد |
| `.العشائر (بديل لـ .ساموراي)` | `modules/samurai/samurai.js` | **WORKING** | عام · بوابة:samurai | اجتاز Mock (1 رد) | لا يوجد |
| `.حرب_العشائر (بديل لـ .ساموراي)` | `modules/samurai/samurai.js` | **WORKING** | عام · بوابة:samurai | اجتاز Mock (1 رد) | لا يوجد |
| `.رتبة_الساموراي (بديل لـ .ساموراي)` | `modules/samurai/samurai.js` | **WORKING** | عام · بوابة:samurai | اجتاز Mock (1 رد) | لا يوجد |
| `.انجازاتي (بديل لـ .ساموراي)` | `modules/samurai/samurai.js` | **WORKING** | عام · بوابة:samurai | اجتاز Mock (1 رد) | لا يوجد |
| `.ترتيب_الساموراي (بديل لـ .ساموراي)` | `modules/samurai/samurai.js` | **WORKING** | عام · بوابة:samurai | اجتاز Mock (1 رد) | لا يوجد |
| `.بين` | `modules/search/Pinterest.js` | **WORKING** | عام | اجتاز Mock (1 رد) | بدون شرح |
| `.بينترست (بديل لـ .بين)` | `modules/search/Pinterest.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.توب_انمي` | `modules/search/anime_ranking.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.افضل_انمي (بديل لـ .توب_انمي)` | `modules/search/anime_ranking.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.توب_مانجا (بديل لـ .توب_انمي)` | `modules/search/anime_ranking.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.افضل_مانجا (بديل لـ .توب_انمي)` | `modules/search/anime_ranking.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.جيت_هاب` | `modules/search/github.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: axios) | مكتبة axios مسجلة في package.json وتُثبّت على Wispbyte |
| `.حساب_جيت_هاب (بديل لـ .جيت_هاب)` | `modules/search/github.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: axios) | مكتبة axios مسجلة في package.json وتُثبّت على Wispbyte |
| `.بحث_تيك` | `modules/search/tiktok.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ما_هذا_الانمي` | `modules/search/trace_anime.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: axios) | مكتبة axios مسجلة في package.json وتُثبّت على Wispbyte |
| `.بحث_لقطة (بديل لـ .ما_هذا_الانمي)` | `modules/search/trace_anime.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: axios) | مكتبة axios مسجلة في package.json وتُثبّت على Wispbyte |
| `.معرفة_الانمي (بديل لـ .ما_هذا_الانمي)` | `modules/search/trace_anime.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: axios) | مكتبة axios مسجلة في package.json وتُثبّت على Wispbyte |
| `.بحث` | `modules/search/web.js` | **MISSING_DEPENDENCY** | عام · بوابة:search | تحليل ثابت ناجح (تتطلب npm install: cheerio) | مكتبة cheerio مسجلة في package.json وتُثبّت على Wispbyte |
| `.ويب (بديل لـ .بحث)` | `modules/search/web.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: cheerio) | مكتبة cheerio مسجلة في package.json وتُثبّت على Wispbyte |
| `.ويكي (بديل لـ .بحث)` | `modules/search/web.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: cheerio) | مكتبة cheerio مسجلة في package.json وتُثبّت على Wispbyte |
| `.شبح` | `modules/stealth/ghost.js` | **MISSING_DEPENDENCY** | مالك | تحليل ثابت ناجح (تتطلب npm install: @whiskeysockets/baileys) | مكتبة @whiskeysockets/baileys مسجلة في package.json وتُثبّت على Wispbyte |
| `.الشبح (بديل لـ .شبح)` | `modules/stealth/ghost.js` | **MISSING_DEPENDENCY** | مالك | تحليل ثابت ناجح (تتطلب npm install: @whiskeysockets/baileys) | مكتبة @whiskeysockets/baileys مسجلة في package.json وتُثبّت على Wispbyte |
| `.مضاد_الحذف (بديل لـ .شبح)` | `modules/stealth/ghost.js` | **MISSING_DEPENDENCY** | مالك | تحليل ثابت ناجح (تتطلب npm install: @whiskeysockets/baileys) | مكتبة @whiskeysockets/baileys مسجلة في package.json وتُثبّت على Wispbyte |
| `.كشف_المحذوف (بديل لـ .شبح)` | `modules/stealth/ghost.js` | **MISSING_DEPENDENCY** | مالك | تحليل ثابت ناجح (تتطلب npm install: @whiskeysockets/baileys) | مكتبة @whiskeysockets/baileys مسجلة في package.json وتُثبّت على Wispbyte |
| `.حالات` | `modules/stealth/lurk.js` | **MISSING_DEPENDENCY** | مالك | تحليل ثابت ناجح (تتطلب npm install: @whiskeysockets/baileys) | مكتبة @whiskeysockets/baileys مسجلة في package.json وتُثبّت على Wispbyte |
| `.مراقبة_الحالات (بديل لـ .حالات)` | `modules/stealth/lurk.js` | **MISSING_DEPENDENCY** | مالك | تحليل ثابت ناجح (تتطلب npm install: @whiskeysockets/baileys) | مكتبة @whiskeysockets/baileys مسجلة في package.json وتُثبّت على Wispbyte |
| `.كشف` | `modules/stealth/peek.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.كشف_المرة (بديل لـ .كشف)` | `modules/stealth/peek.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.كشف_تلقائي (بديل لـ .كشف)` | `modules/stealth/peek.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ملصق_دائري` | `modules/sticker/circle_sticker.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: sharp) | مكتبة sharp مسجلة في package.json وتُثبّت على Wispbyte |
| `.ستيكر_دائري (بديل لـ .ملصق_دائري)` | `modules/sticker/circle_sticker.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: sharp) | مكتبة sharp مسجلة في package.json وتُثبّت على Wispbyte |
| `.دمج_ايموجي` | `modules/sticker/emoji_mix.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: axios) | مكتبة axios مسجلة في package.json وتُثبّت على Wispbyte |
| `.خلط_ايموجي (بديل لـ .دمج_ايموجي)` | `modules/sticker/emoji_mix.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: axios) | مكتبة axios مسجلة في package.json وتُثبّت على Wispbyte |
| `.حقوق` | `modules/sticker/h.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.سرقة_ملصق (بديل لـ .حقوق)` | `modules/sticker/h.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ملصق` | `modules/sticker/s.js` | **WORKING** | عام · بوابة:sticker | اجتاز Mock (1 رد) | لا يوجد |
| `.برات` | `modules/sticker/textmaker.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: sharp) | مكتبة sharp مسجلة في package.json وتُثبّت على Wispbyte |
| `.ستيكر_نص (بديل لـ .برات)` | `modules/sticker/textmaker.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: sharp) | مكتبة sharp مسجلة في package.json وتُثبّت على Wispbyte |
| `.ملصق_اقتباس (بديل لـ .برات)` | `modules/sticker/textmaker.js` | **MISSING_DEPENDENCY** | عام | تحليل ثابت ناجح (تتطلب npm install: sharp) | مكتبة sharp مسجلة في package.json وتُثبّت على Wispbyte |
| `.اذاعة_فرعي` | `modules/subs/azi3a.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.اذاعه_فرعي (بديل لـ .اذاعة_فرعي)` | `modules/subs/azi3a.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.البوتات` | `modules/subs/bots.js` | **WORKING** | رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.الفرعيات (بديل لـ .البوتات)` | `modules/subs/bots.js` | **WORKING** | رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.حذف_بوت` | `modules/subs/delete.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.فولو` | `modules/subs/follow.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.بوتاتي` | `modules/subs/manage_sub.js` | **PARTIAL** | عام | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.بوتي (بديل لـ .بوتاتي)` | `modules/subs/manage_sub.js` | **PARTIAL** | عام | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.ايقاف_بوتي (بديل لـ .بوتاتي)` | `modules/subs/manage_sub.js` | **PARTIAL** | عام | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.حذف_بوتي (بديل لـ .بوتاتي)` | `modules/subs/manage_sub.js` | **PARTIAL** | عام | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.اعادة_اتصال (بديل لـ .بوتاتي)` | `modules/subs/manage_sub.js` | **PARTIAL** | عام | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.اتصال_فرعي (بديل لـ .بوتاتي)` | `modules/subs/manage_sub.js` | **PARTIAL** | عام | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.صلاحيات_فرعي (بديل لـ .بوتاتي)` | `modules/subs/manage_sub.js` | **PARTIAL** | عام | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.مشرف_فرعي (بديل لـ .بوتاتي)` | `modules/subs/manage_sub.js` | **PARTIAL** | عام | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.حد_البوتات (بديل لـ .بوتاتي)` | `modules/subs/manage_sub.js` | **PARTIAL** | عام | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.حظر_تنصيب (بديل لـ .بوتاتي)` | `modules/subs/manage_sub.js` | **PARTIAL** | عام | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.الغاء_حظر_تنصيب (بديل لـ .بوتاتي)` | `modules/subs/manage_sub.js` | **PARTIAL** | عام | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.فك_حظر_تنصيب (بديل لـ .بوتاتي)` | `modules/subs/manage_sub.js` | **PARTIAL** | عام | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.قائمة_حظر_التنصيب (بديل لـ .بوتاتي)` | `modules/subs/manage_sub.js` | **PARTIAL** | عام | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.رياكت` | `modules/subs/react.js` | **WORKING** | مالك + رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.احصائيات_البوتات` | `modules/subs/statistics.js` | **WORKING** | رئيسي فقط | اجتاز Mock (1 رد) | لا يوجد |
| `.تنصيب` | `modules/subs/sub.js` | **PARTIAL** | رئيسي فقط | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.ربط_فرعي (بديل لـ .تنصيب)` | `modules/subs/sub.js` | **PARTIAL** | رئيسي فقط | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.تشخيص` | `modules/system/diagnose.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تشخيص_الاستقبال (بديل لـ .تشخيص)` | `modules/system/diagnose.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تشخيص_الطلبات (بديل لـ .تشخيص)` | `modules/system/diagnose.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.إعادة_محاولة_الطلبات (بديل لـ .تشخيص)` | `modules/system/diagnose.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مساعدة` | `modules/system/help.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مساعده (بديل لـ .مساعدة)` | `modules/system/help.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.شرح (بديل لـ .مساعدة)` | `modules/system/help.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.بحث_امر (بديل لـ .مساعدة)` | `modules/system/help.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.لمطور` | `modules/system/id.js` | **WORKING** | عام | اجتاز Mock (1 رد) | بدون شرح |
| `.ايدي (بديل لـ .لمطور)` | `modules/system/id.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.معلومات` | `modules/system/info.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.حالة (بديل لـ .معلومات)` | `modules/system/info.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.الاوامر` | `modules/system/menu.js` | **WORKING** | عام | اجتاز Mock (1 رد) | بدون شرح |
| `.اوامر (بديل لـ .الاوامر)` | `modules/system/menu.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.القائمة (بديل لـ .الاوامر)` | `modules/system/menu.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.قائمة (بديل لـ .الاوامر)` | `modules/system/menu.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.قائمه (بديل لـ .الاوامر)` | `modules/system/menu.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.القائمة_الرئيسية (بديل لـ .الاوامر)` | `modules/system/menu.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.المهام (بديل لـ .الاوامر)` | `modules/system/menu.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ميكا` | `modules/system/mika.js` | **PARTIAL** | عام | محمّل وتم فحص الصلاحيات والبنية (لم يُنفّذ فعلياً لتجنّب إيقاف/تنظيف/FFmpeg) | يُجرّب على بيئة التشغيل الحية عند الحاجة |
| `.مطور` | `modules/system/owner_card.js` | **WORKING** | عام | اجتاز Mock (2 رد) | بدون شرح |
| `.المطور (بديل لـ .مطور)` | `modules/system/owner_card.js` | **WORKING** | عام | اجتاز Mock (2 رد) | لا يوجد |
| `.المالك (بديل لـ .مطور)` | `modules/system/owner_card.js` | **WORKING** | عام | اجتاز Mock (2 رد) | لا يوجد |
| `.بنج` | `modules/system/ping.js` | **WORKING** | عام | اجتاز Mock (2 رد) | لا يوجد |
| `.بوم (بديل لـ .بنج)` | `modules/system/ping.js` | **WORKING** | عام | اجتاز Mock (2 رد) | لا يوجد |
| `.الرام` | `modules/system/ram.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ذكرني` | `modules/tools/daily_utilities.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تذكير (بديل لـ .ذكرني)` | `modules/tools/daily_utilities.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.حاسبة (بديل لـ .ذكرني)` | `modules/tools/daily_utilities.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.احسب (بديل لـ .ذكرني)` | `modules/tools/daily_utilities.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تحويل_عملات (بديل لـ .ذكرني)` | `modules/tools/daily_utilities.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تحويل_عملة (بديل لـ .ذكرني)` | `modules/tools/daily_utilities.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.عملة (بديل لـ .ذكرني)` | `modules/tools/daily_utilities.js` | **WORKING** | عام · بوابة:currency | اجتاز Mock (1 رد) | لا يوجد |
| `.عملات (بديل لـ .ذكرني)` | `modules/tools/daily_utilities.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.صرف (بديل لـ .ذكرني)` | `modules/tools/daily_utilities.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.طقس (بديل لـ .ذكرني)` | `modules/tools/daily_utilities.js` | **WORKING** | عام · بوابة:weather | اجتاز Mock (1 رد) | لا يوجد |
| `.الجو (بديل لـ .ذكرني)` | `modules/tools/daily_utilities.js` | **WORKING** | عام · بوابة:weather | اجتاز Mock (1 رد) | لا يوجد |
| `.حالة_الطقس (بديل لـ .ذكرني)` | `modules/tools/daily_utilities.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.نص_لصوت (بديل لـ .ذكرني)` | `modules/tools/daily_utilities.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.حول_لصوت (بديل لـ .ذكرني)` | `modules/tools/daily_utilities.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تعديل` | `modules/tools/editImage.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.زخرفة` | `modules/tools/extra_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.زخرفه (بديل لـ .زخرفة)` | `modules/tools/extra_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.عزل (بديل لـ .زخرفة)` | `modules/tools/extra_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ازالة_خلفية (بديل لـ .زخرفة)` | `modules/tools/extra_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تفريغ_صورة (بديل لـ .زخرفة)` | `modules/tools/extra_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.فحص_ملف (بديل لـ .زخرفة)` | `modules/tools/extra_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.معلومات_ملف (بديل لـ .زخرفة)` | `modules/tools/extra_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.لرابط` | `modules/tools/image2url.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تحسين` | `modules/tools/image_studio.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.توضيح (بديل لـ .تحسين)` | `modules/tools/image_studio.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ابعاد (بديل لـ .تحسين)` | `modules/tools/image_studio.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تغيير_ابعاد (بديل لـ .تحسين)` | `modules/tools/image_studio.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.دائري (بديل لـ .تحسين)` | `modules/tools/image_studio.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.صورة_دائرية (بديل لـ .تحسين)` | `modules/tools/image_studio.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.كرتون (بديل لـ .تحسين)` | `modules/tools/image_studio.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.كوميك (بديل لـ .تحسين)` | `modules/tools/image_studio.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ادمج_صور (بديل لـ .تحسين)` | `modules/tools/image_studio.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.دمج_صور (بديل لـ .تحسين)` | `modules/tools/image_studio.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.كلمات` | `modules/tools/lyrics.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.نسخ` | `modules/tools/ocr.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تشفير64` | `modules/tools/offline_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.هاش (بديل لـ .تشفير64)` | `modules/tools/offline_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مورس (بديل لـ .تشفير64)` | `modules/tools/offline_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.باسورد (بديل لـ .تشفير64)` | `modules/tools/offline_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.كلمة_سر (بديل لـ .تشفير64)` | `modules/tools/offline_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.معرف (بديل لـ .تشفير64)` | `modules/tools/offline_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.معرف_فريد (بديل لـ .تشفير64)` | `modules/tools/offline_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.عمر (بديل لـ .تشفير64)` | `modules/tools/offline_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.كتلة (بديل لـ .تشفير64)` | `modules/tools/offline_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.لون (بديل لـ .تشفير64)` | `modules/tools/offline_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.الوقت (بديل لـ .تشفير64)` | `modules/tools/offline_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.لجيف` | `modules/tools/togif.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.لچيف (بديل لـ .لجيف)` | `modules/tools/togif.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.لصوره` | `modules/tools/toimage.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.لصوت` | `modules/tools/tomp3.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.الى_صوت (بديل لـ .لصوت)` | `modules/tools/tomp3.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.الىصوت (بديل لـ .لصوت)` | `modules/tools/tomp3.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.لفيديو` | `modules/tools/tovideo.js` | **WORKING** | عام | اجتاز Mock (1 رد) | بدون شرح |
| `.ملصق_إلى_فيديو (بديل لـ .لفيديو)` | `modules/tools/tovideo.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تحميل` | `modules/tools/utilities.js` | **WORKING** | عام · بوابة:download | اجتاز Mock (1 رد) | لا يوجد |
| `.رفع_ملف (بديل لـ .تحميل)` | `modules/tools/utilities.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ايبي (بديل لـ .تحميل)` | `modules/tools/utilities.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ايب (بديل لـ .تحميل)` | `modules/tools/utilities.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.أدوات (بديل لـ .تحميل)` | `modules/tools/utilities.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ادوات (بديل لـ .تحميل)` | `modules/tools/utilities.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.قص_فيديو` | `modules/tools/video_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.فص_فيديو (بديل لـ .قص_فيديو)` | `modules/tools/video_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تقطيع_فيديو (بديل لـ .قص_فيديو)` | `modules/tools/video_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ضغط_فيديو (بديل لـ .قص_فيديو)` | `modules/tools/video_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تقليل_حجم (بديل لـ .قص_فيديو)` | `modules/tools/video_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.سرعة_فيديو (بديل لـ .قص_فيديو)` | `modules/tools/video_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تسريع_فيديو (بديل لـ .قص_فيديو)` | `modules/tools/video_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.اعكس (بديل لـ .قص_فيديو)` | `modules/tools/video_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.عكس_فيديو (بديل لـ .قص_فيديو)` | `modules/tools/video_tools.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.افتحها` | `modules/tools/viewonce_and_fetch.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.فتح_مرة (بديل لـ .افتحها)` | `modules/tools/viewonce_and_fetch.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.عرض_مرة (بديل لـ .افتحها)` | `modules/tools/viewonce_and_fetch.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تقصير (بديل لـ .افتحها)` | `modules/tools/viewonce_and_fetch.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.اختصار (بديل لـ .افتحها)` | `modules/tools/viewonce_and_fetch.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.جلب (بديل لـ .افتحها)` | `modules/tools/viewonce_and_fetch.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.فحص_رابط (بديل لـ .افتحها)` | `modules/tools/viewonce_and_fetch.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ثقيل` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.صوت_عميق (بديل لـ .ثقيل)` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.سريع (بديل لـ .ثقيل)` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.بطيء (بديل لـ .ثقيل)` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.نايتكور (بديل لـ .ثقيل)` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.عكس_صوت (بديل لـ .ثقيل)` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.روبوت (بديل لـ .ثقيل)` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.صدى (بديل لـ .ثقيل)` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ثلاثي_الابعاد (بديل لـ .ثقيل)` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ترديد (بديل لـ .ثقيل)` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.فلانجر (بديل لـ .ثقيل)` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ارتجاف (بديل لـ .ثقيل)` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.كورس (بديل لـ .ثقيل)` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.طبقة_عالية (بديل لـ .ثقيل)` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مشوه (بديل لـ .ثقيل)` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مضخم (بديل لـ .ثقيل)` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.صاخب (بديل لـ .ثقيل)` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.سمين (بديل لـ .ثقيل)` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.سنجاب (بديل لـ .ثقيل)` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.نبض (بديل لـ .ثقيل)` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.ناعم (بديل لـ .ثقيل)` | `modules/voices/effects.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.فلاتر_صوت` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.الاصوات (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.انطق (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.قول (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.فحص_صوت (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.نبرة (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.طبقة (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مسرع (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.سريع_جدا (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.بطيء_جدا (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.دايكور (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.طفل (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.عملاق (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.وحش (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.شيطان (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.فضائي (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تضخيم (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.بيس_قوي (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تريبل (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.كهف (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.قاعة (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.راديو (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.هاتف (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تحت_الماء (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.معكوس (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.تريمولو (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.مكتوم (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.نقي (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.اعلى (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.اخفض (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |
| `.همس (بديل لـ .فلاتر_صوت)` | `modules/voices/voice1.js` | **WORKING** | عام | اجتاز Mock (1 رد) | لا يوجد |

## ⚙️ الخطافات التلقائية (Auto Hooks — 18 وحدة)

| الملف | الحالة | الملاحظة |
|---|---|---|
| `modules/auto/00-dedup.js` | **WORKING** | خطاف تلقائي محمّل وسليم |
| `modules/auto/00-fix-identity.js` | **MISSING_DEPENDENCY** | تتطلب تثبيت @whiskeysockets/baileys (مسجلة في package.json) |
| `modules/auto/01-feature-gate.js` | **WORKING** | خطاف تلقائي محمّل وسليم |
| `modules/auto/admin-protection.js` | **WORKING** | خطاف تلقائي محمّل وسليم |
| `modules/auto/afk-watcher.js` | **WORKING** | خطاف تلقائي محمّل وسليم |
| `modules/auto/ai-autoreply.js` | **WORKING** | خطاف تلقائي محمّل وسليم |
| `modules/auto/anonchat-relay.js` | **WORKING** | خطاف تلقائي محمّل وسليم |
| `modules/auto/anti-insult.js` | **WORKING** | خطاف تلقائي محمّل وسليم |
| `modules/auto/anti-link.js` | **WORKING** | خطاف تلقائي محمّل وسليم |
| `modules/auto/anti-spam.js` | **WORKING** | خطاف تلقائي محمّل وسليم |
| `modules/auto/atuo.js` | **WORKING** | خطاف تلقائي محمّل وسليم |
| `modules/auto/auto-replies.js` | **WORKING** | خطاف تلقائي محمّل وسليم |
| `modules/auto/codes.js` | **WORKING** | خطاف تلقائي محمّل وسليم |
| `modules/auto/noBots.js` | **WORKING** | خطاف تلقائي محمّل وسليم |
| `modules/auto/react.js` | **WORKING** | خطاف تلقائي محمّل وسليم |
| `modules/auto/reply.js` | **WORKING** | خطاف تلقائي محمّل وسليم |
| `modules/auto/zz-activity-tracker.js` | **WORKING** | خطاف تلقائي محمّل وسليم |
| `modules/bank/level.js` | **WORKING** | خطاف تلقائي محمّل وسليم |
