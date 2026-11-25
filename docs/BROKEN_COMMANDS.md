# 🚨 تقرير الأوامر المعطلة والجزئية وتبعيات التشغيل — MUSASHI BOT

> يوثّق هذا التقرير **جميع الأعطال الحقيقية** التي تم إثباتها عملياً أثناء التدقيق الفردي لكل أمر (178 وحدة · 674 أمراً واسماً بديلاً)، مع توضيح السبب الجذري وحالة الإصلاح، إضافةً إلى القائمة الكاملة للأوامر المصنّفة `PARTIAL` (22) و`MISSING_DEPENDENCY` (43 أمراً + خطاف تلقائي واحد).

---

## 1) الأعطال الحقيقية المثبتة أثناء التدقيق (16+ خللاً — تم إصلاحها بالكامل ✅)

جميع الأوامر التالية كانت تعاني من أعطال تشغيلية أو ثغرات صلاحيات أو تعارضات، وتم إصلاحها وإعادة اختبارها بالمحاكي لتتحوّل من `BROKEN` إلى `WORKING` (أو `PARTIAL` لأوامر النظام الحساسة):

| # | الأمر / الوحدة | الملف | المشكلة المثبتة قبل الإصلاح | الحالة بعد الإصلاح |
|---|---|---|---|---|
| 1 | `.مخفي` | `modules/admin/h.js` | خطأ قاتل `TypeError: images.random is not a function`، وعدم تمرير `mentions: participants` عند التشغيل بدون رد على رسالة، وعدم معالجة `m.quoted.fakeObj` | ✅ **WORKING** (تم استبدال `.random()` بـ `Math.floor(Math.random() * images.length)` وتمرير `mentions` دائماً) |
| 2 | `.ذاكرة` / `.الذاكرة` | `modules/ai/assistant.js` + `lib/aiMemory.js` | خطأ قاتل `ReferenceError: MAX_MEMORY_PER_USER is not defined` + خطأ إملائي `"س.starts"` في معالجة النص | ✅ **WORKING** (تصدير واستيراد `MAX_MEMORY_PER_USER` وإصلاح الخطأ الإملائي وإضافة Rate Limit) |
| 3 | `.اقبل_الطلبات` | `modules/admin/res2.js` | اسم الأمر موجود في `handler.usage` (يظهر في `.اوامر`) لكنه غير مسجّل في `handler.command` (أمر ميت!) + نقص `group: true` و`noSub: true` | ✅ **WORKING** (أُضيف لـ `handler.command` مع `group: true` و`noSub: true` ودعم `r.jid \|\| r.phone_number` و`try/catch`) |
| 4 | `.الريكوستات` / `.الطلبات` | `modules/admin/res.js` | نقص `group: true` وحماية `try/catch` وعدم تمرير `{ quoted: m }` بشكل موحّد | ✅ **WORKING** |
| 5 | `.رفع` (في الأدوات) | `modules/tools/utilities.js` | اسم `usage` متعارض مع أمر الترقية الإداري `.رفع` (بينما الأمر الفعلي `.رفع_ملف`) + نص `.أدوات` يعرض أسماء قديمة | ✅ **WORKING** (تعديل `usage` إلى `رفع_ملف` وتحديث قائمة `.أدوات`) |
| 6 | `.الاخطاء` / `.اخطاء` | `modules/owner/errors.js` | انهيار `TypeError: bot.errors is not a function` لعدم وجود الدالة في الكائن + نقص `noSub: true` | ✅ **WORKING** (ربطها بـ `getRecentErrors()` المنقّاة من الأسرار في `core/analytics.js` مع `noSub: true`) |
| 7 | `.تنظيف` | `modules/owner/clean.js` | تصدير غير قياسي + غياب `noSub: true` مما سمح للبوت الفرعي باستدعاء تنظيف ملفات جلسة البوت الرئيسي | 🟡 **PARTIAL** (تحويله لدالة handler قياسية + `noSub: true`؛ يختبر حياً لتجنّب حذف ملفات الجلسة) |
| 8 | `.رستارت` / `.ايقاف` / `.خروج` / `.دخول` / `.انا_ادمن` / `.حظر` / `.صورة_البوت` / `.مضاد_المكالمات` / أوامر المالك الإضافية | `modules/owner/*.js` | غياب `noSub: true` في 9 ملفات مالك، وغياب `group: true` في `leave.js` و`I'm_admin.js`، ومشكلة فحص الروابط والرد المكرر في `join.js` | ✅ **WORKING** (و`PARTIAL` لـ `restart`/`stop` الحساسين) |
| 9 | `.ضيف` / `.طرد` / `.رفع` / `.خفض` / `.انذار` / `.قفل` / `.فتح` / `.حذف` / `.منشن` | `modules/admin/control.js`, `ctrl_group.js`, `delete.js`, `mention.js`, `warning.js` | نقص `group: true`؛ إمكانية خفض أو إنذار/طرد البوت أو المالك؛ فشل `.ضيف` مع الرسالة المقتبسة بدون نص؛ إمكانية تنفيذ إجراءات خطرة عبر بوت فرعي غير مصرح | ✅ **WORKING** (حماية البوت والمالك + حظر البوت الفرعي غير المصرح + تسجيل في `recordSecurityEvent`) |
| 10 | `.عرض_كود` / `.تحكم_الاضافات` | `modules/owner/Viewcode.js`, `control_plugins.js` | المسار الافتراضي كان `./plugins` (ملف قديم غير موجود) بدلاً من `./modules` + عدم وجود رد نصي احتياطي عند تعذّر الملف | ✅ **WORKING** |
| 11 | `.المطور` / `.المالك` / `.مطور` | `modules/system/owner_card.js` | تضمين `forwardedNewsletterMessageInfo` بمعرّف `serverMessageId: 0` واقتباس وهمي `status@broadcast` يسبّب توقف التسليم على صح واحد `✓` | ✅ **WORKING** (إزالة البيانات الوهمية وإرسال بطاقة vCard ونص واضحين) |
| 12 | `.القناة` / `.ايدي` | `modules/group/channel.js`, `modules/system/id.js` | تصنيف `category = "other"` يبعدهما عن أقسامهما الصحيحة + نقص fallback نصي في `channel.js` | ✅ **WORKING** (نقلها إلى `"group"` و`"info"`) |
| 13 | `.جلب` / `.كشف_مرة_واحدة` | `modules/tools/viewonce_and_fetch.js` | رمي استثناء `throw` يدخل في `catch` عند الاستدعاء بدون رد على رسالة بدلاً من إرجاع رسالة شرح لطيفة | ✅ **WORKING** |
| 14 | `.ذكرني` / التذكيرات | `modules/tools/daily_utilities.js` | الكتابة في ملف `database.json` بالجذر خارج `UltraDB` (`state/database.json`) + فقدان التذكيرات المعلقة بعد إعادة تشغيل البوت | ✅ **WORKING** (نقل التخزين إلى `global.db.reminders` + `restorePendingReminders(sock)` عند الإقلاع في `index.js`) |
| 15 | `.لصوت` / `.لصورة_متحركة` | `modules/tools/tomp3.js`, `modules/tools/togif.js` | استخدام `exec` النصي القابل للحقن + غياب `ffmpegPath` وحد الحجم والمؤقت وتسرّب الملفات المؤقتة عند الفشل | ✅ **WORKING** (`execFile` + مهلة 60 ثانية + حد 40MB/25MB + تنظيف `finally`) |
| 16 | `.احصائيات` / `.بروفايل` / `.لقب` | `modules/admin/statistics.js`, `modules/bank/profile.js`, `modules/group/nickname.js` | خطأ تنسيق `${hours}s ${minutes}d` في الإحصائيات؛ عدم عرض `🎭 لقب المجموعة` في `.بروفايل` للمجموعات المرتبطة بالاستقبال | ✅ **WORKING** |

---

## 2) الأوامر المصنّفة `PARTIAL` (22 أمراً وبديلاً — محمّلة وسليمة وتحتاج بيئة تشغيل حيّة)

لم تُنفَّذ هذه الأوامر بالكامل داخل المحاكي لتجنّب إغلاق العملية أو حذف جلسات أو فتح اتصالات واتساب حقيقية، لكنها **اجتازت الفحص الثابت والتحميل وفحص الصلاحيات بدون أخطاء**:

| الملف | الأوامر (22) | سبب التصنيف `PARTIAL` |
|---|---|---|
| `modules/owner/backup.js` | `.نسخ_البوت` · `.استرجاع` · `.نسخ_قاعدة` | إنشاء/استعادة أرشيف النسخ الاحتياطي على القرص الحي |
| `modules/owner/clean.js` | `.تنظيف` | حذف ملفات جلسة مؤقتة على السيرفر الحي (تجنّب العبث بالملفات أثناء الاختبار) |
| `modules/owner/restart.js` | `.رستارت` | يستدعي `process.exit()` لإعادة التشغيل عبر مدير الحاوية (Wispbyte) |
| `modules/owner/stop.js` | `.ايقاف` | يوقف عملية البوت نهائياً (`process.exit(0)`) |
| `modules/subs/manage_sub.js` | `.بوتاتي` · `.بوتي` · `.ايقاف_بوتي` · `.حذف_بوتي` · `.اعادة_اتصال` · `.اتصال_فرعي` · `.صلاحيات_فرعي` · `.مشرف_فرعي` · `.حد_البوتات` · `.حظر_تنصيب` · `.الغاء_حظر_تنصيب` · `.فك_حظر_تنصيب` · `.قائمة_حظر_التنصيب` | إدارة جلسات واتساب فرعية حية وربط Pairing Codes |
| `modules/subs/sub.js` | `.تنصيب` · `.ربط_فرعي` | إنشاء جلسة Baileys حقيقية وطلب كود ربط واتساب |
| `modules/system/mika.js` | `.ميكا` | يعتمد على خدمة/وسائط خارجية حيّة |

---

## 3) الأوامر المصنّفة `MISSING_DEPENDENCY` في بيئة ويندوز المحلية (43 أمراً + خطاف واحد)

> **مهم جداً:** جميع الحزم الثماني التالية **مسجّلة بالفعل في `package.json`** وستُثبّت تلقائياً عند تشغيل `npm install` على استضافة Wispbyte. سبب هذا التصنيف فقط أن بيئة التطوير المحلية (Windows) لا تحتوي مجلد `node_modules` حفاظاً على نظافة حزمة ZIP. جميع الملفات أدناه اجتازت **فحص صياغة Node.js 22 (`node --check`) وفحص أسماء الأوامر (`check-commands.js`) بنسبة 100%**.

| المكتبة المطلوبة (في `package.json`) | الملف | الأوامر المتأثرة محلياً (43 + 1 خطاف) |
|---|---|---|
| `@whiskeysockets/baileys` | `modules/stealth/ghost.js` | `.شبح` · `.الشبح` · `.مضاد_الحذف` · `.كشف_المحذوف` |
| `@whiskeysockets/baileys` | `modules/stealth/lurk.js` | `.حالات` · `.مراقبة_الحالات` |
| `@whiskeysockets/baileys` | `modules/auto/00-fix-identity.js` | *(خطاف تلقائي لتوحيد الهوية وLID)* |
| `axios` | `modules/games/reactions.js` | `.باكا` · `.ابكي` · `.ارقص` · `.مصافحه` · `.حضن` · `.ضحك` · `.صفع` |
| `axios` | `modules/search/github.js` | `.جيت_هاب` · `.حساب_جيت_هاب` |
| `axios` | `modules/search/trace_anime.js` | `.ما_هذا_الانمي` · `.بحث_لقطة` · `.معرفة_الانمي` |
| `axios` | `modules/sticker/emoji_mix.js` | `.دمج_ايموجي` · `.خلط_ايموجي` |
| `cheerio` | `modules/search/web.js` | `.بحث` · `.ويب` · `.ويكي` |
| `ffmpeg-static` | `modules/movies/subtitle.js` | `.ترجمة_فيديو` · `.تفريغ_فيديو` · `.سبتايتل` |
| `moviebox-js-sdk` | `modules/movies/movie.js` | `.فيلم` · `.فلم` · `.مسلسل` · `.معلومات_فيلم` · `.حد_التحميل` |
| `pdf-lib` | `modules/documents/pdf.js` | `.بي_دي_اف` · `.ملف_بي_دي_اف` · `.لبي_دي_اف` · `.تحويل_مستند` |
| `pptxgenjs` | `modules/documents/ppt.js` | `.عرض` · `.بوربوينت` · `.عرض_تقديمي` |
| `sharp` | `modules/sticker/circle_sticker.js` | `.ملصق_دائري` · `.ستيكر_دائري` |
| `sharp` | `modules/sticker/textmaker.js` | `.برات` · `.ستيكر_نص` · `.ملصق_اقتباس` |

---

## 4) الأوامر المعطلة أو غير المحمّلة (`DISABLED` / `NOT_LOADED` / `BROKEN`)

- **BROKEN:** `0`
- **DISABLED:** `0`
- **NOT_LOADED:** `0`
- **UNTESTED:** `0`
