# 🛠️ سجل الإصلاحات الهندسية — MUSASHI BOT

> سجل تفصيلي بكل تعديل وإصلاح نُفّذ على الكود الفعلي في المشروع خلال مراجعة الاستقرار والتدقيق الشامل لجميع الأوامر.

---

## 1) إصلاحات أوامر الإدارة والصلاحيات والحماية

- **`modules/admin/h.js` (`.مخفي`):**
  - إصلاح خطأ تشغيل قاتل `TypeError: images.random is not a function` باستبدالها باختيار عشوائي قياسي.
  - ضمان تمرير `mentions: participants` سواء مع رسالة مقتبسة أو بدونها، مع fallback آمن عند غياب `m.quoted.fakeObj`.
- **`modules/admin/res.js` و `modules/admin/res2.js` (`.الريكوستات` / `.اقبل_الطلبات`):**
  - إضافة `"اقبل_الطلبات"` المفقود إلى `handler.command` (كان يظهر في `.اوامر` دون استجابة).
  - إضافة `group: true` للوحدتين، و`noSub: true` لـ `res2.js`، ودعم `r.jid || r.phone_number`، و`try/catch`، وتسجيل الحدث عبر `recordSecurityEvent`.
- **`modules/admin/control.js`, `ctrl_group.js`, `delete.js`, `mention.js`, `warning.js`:**
  - إضافة `group: true` للأوامر الإدارية لمنع استدعائها في الخاص.
  - حماية البوت والمالك من أوامر `.خفض` و`.انذار` (والطرد التلقائي عند بلوغ حد الإنذارات).
  - إصلاح `.ضيف` ليعمل مع الرسالة المقتبسة حتى عند عدم كتابة نص إضافي.
  - حظر تنفيذ إجراءات المجموعة الخطرة من البوتات الفرعية غير المصرح لها (`bot?.isSubBot && !m.isOwner`).
  - تسجيل الأحداث الحساسة عبر `recordSecurityEvent`.
- **`modules/admin/statistics.js`:**
  - تصحيح عرض وقت التشغيل من `${hours}s ${minutes}d` إلى صيغة عربية واضحة.
  - الاعتماد على `isFeatureEnabled("reception")` وإظهار نشاط رسائل المجموعة وأكثر الأعضاء تفاعلاً.

---

## 2) إصلاحات أوامر المالك ومنع تجاوز صلاحيات البوت الفرعي

- **`modules/owner/errors.js`:**
  - إصلاح انهيار `bot.errors is not a function` وربطه بدالة `getRecentErrors()` المنقّاة من الأسرار في `core/analytics.js` مع `noSub: true`.
- **`modules/owner/clean.js`:**
  - تحويل التصدير إلى دالة handler قياسية وإضافة `noSub: true` لمنع البوتات الفرعية من حذف ملفات جلسة البوت الرئيسي.
- **`modules/owner/leave.js`, `join.js`, `I'm_admin.js`, `ban.js`, `botpp.js`, `restart.js`, `stop.js`, `anti_call.js`, `owner_extra.js`:**
  - إضافة `noSub: true` لجميع أوامر المالك الحساسة.
  - إضافة `group: true` ومعالجة الأخطاء في `leave.js` و`I'm_admin.js`.
  - إصلاح التحقق من رابط الدعوة ومنع الرد المكرر وإضافة fallback لدالة `groupAcceptInvite` في `join.js`.
  - إصلاح تمرير المنشنات في `owner_extra.js`.
- **`modules/owner/Viewcode.js` و `modules/owner/control_plugins.js`:**
  - تصحيح المسار الافتراضي من `./plugins` إلى `./modules` وإضافة fallback نصي في `Viewcode.js`.

---

## 3) إصلاحات الذكاء الاصطناعي والأنظمة التلقائية ومنع التكرار

- **`lib/aiMemory.js` و `modules/ai/assistant.js` و `modules/ai/chat.js`:**
  - تصدير واستيراد `MAX_MEMORY_PER_USER` لإصلاح `ReferenceError` القاتل في `.ذاكرة` / `.الذاكرة`.
  - إصلاح الخطأ الإملائي `"س.starts"`.
  - إضافة نظام `checkAiRateLimit` (حد 15 طلباً/ساعة للمستخدم و60 طلباً/ساعة للمجموعة + منع تكرار معالجة نفس `msgId`) وربطه بكل من `assistant.js` و`chat.js`.
  - إضافة أمر `.ذكاء_تلقائي` مع خطاف `modules/auto/ai-autoreply.js` للرد الذكي عند المنشن أو الرد على البوت (معطّل افتراضياً لكل مجموعة).
- **`core/messageDedup.js` و `modules/auto/00-dedup.js`:**
  - إضافة حارس لمنع معالجة نفس الرسالة مرتين (`msg.key.id`) بذاكرة محدودة LRU (2000 معرّف بمهلة 5 دقائق) لضمان عدم تسرب الذاكرة.
- **`core/analytics.js` و `index.js`:**
  - إضافة `recordCommandError` و`getRecentErrors` مع تنقية تلقائية لأي مفاتيح API أو توكنات (`Bearer`, `KEY/TOKEN/SECRET/PASSWORD`, `AIza`, `sk-`, `gsk_`)، وربط التسجيل في `index.js`.

---

## 4) إصلاحات الأدوات والوسائط والملف الشخصي والتسليم

- **`modules/tools/utilities.js`:**
  - إصلاح تعارض اسم الاستخدام `رفع` (كان يصطدم بأمر الترقية `.رفع`) وتصحيحه إلى `رفع_ملف`، وتحديث نص `.أدوات`.
- **`modules/tools/daily_utilities.js` و `index.js`:**
  - إزالة الكتابة المباشرة في ملف `database.json` في الجذر ونقل التذكيرات إلى `UltraDB` (`global.db.reminders` + `touch()`).
  - ربط `restorePendingReminders(sock)` عند بدء التشغيل في `index.js` لاستعادة التذكيرات المعلقة بعد إعادة التشغيل.
- **`modules/tools/tomp3.js` و `modules/tools/togif.js`:**
  - استبدال `exec` النصي بـ `execFile` الآمن مع `ffmpegPath` ومهلة 60 ثانية وحد حجم (40MB للصوت / 25MB لـ GIF) وتنظيف مضمون للملفات المؤقتة داخل `finally`.
- **`modules/tools/viewonce_and_fetch.js`:**
  - إرجاع رسالة توجيهية واضحة عند استدعاء الأمر بدون رد على رسالة بدلاً من رمي استثناء في `catch`.
- **`modules/system/owner_card.js`:**
  - إزالة `forwardedNewsletterMessageInfo` (`serverMessageId: 0`) والاقتباس الوهمي `status@broadcast` لإصلاح توقف الرسالة على صح واحد `✓`.
- **`modules/group/channel.js` و `modules/system/id.js`:**
  - تعديل التصنيف من `"other"` إلى `"group"` و`"info"` وإضافة fallback نصي في `channel.js`.
- **`modules/bank/profile.js` و `modules/group/nickname.js`:**
  - استعادة عرض `🎭 لقب المجموعة: *...*` في `.بروفايل` (بما فيها المجموعات المرتبطة بالاستقبال عند انتهاء `chat` بـ `@g.us`) وضمان عرض ملاحظة الاعتماد اليدوي وربط شخصية الاستقبال.
- **`core/commandDocs.js`:**
  - إضافة توثيق عربي كامل لجميع فلاتر الصوت الـ 24 الديناميكية في `modules/voices/voice1.js` وجميع الأوامر الـ 23 الجديدة لتغطية 100% من أوامر القائمة (`.اوامر`).

---

## 5) إصلاحات الغارات والمكافآت وبصمة الوسائط (المراجعة التأسيسية السابقة)

- **`core/UltraDB.js` و `core/bossRaid.js`:** نقل حالة الغارات النشطة وفترة التبريد إلى `UltraDB` واستعادتها بعد إعادة التشغيل، وتطبيق توزيع Hamilton Largest-Remainder (`distributeBossBudget`) بحيث لا يتجاوز مجموع الجوائز + MVP ميزانية الزعيم أبداً (مُختبر لـ 2 و10 و20 مشاركاً).
- **`core/samurai.js` (وجميع الألعاب والمهام والمبارزات والهدايا):** توحيد منح XP والكوكيز عبر `grantReward` مع تفعيل جرعة `×2 XP` وعلاوة `VIP +15%` دون مضاعفة مزدوجة.
- **`core/anti-spam.js` و `modules/auto/anti-spam.js`:** اعتماد بصمة `SHA-256` للوسائط ومنع العقوبة التلقائية المبنية على تطابق الحجم وMIME وحدهما.

---

## 6) إصلاح منظومة الاختبارات بالكامل (`npm test`)

- **`test/feature-control.test.js`:** تحديث المسارات من البنية المحذوفة (v4: `modules/menu.js`, `modules/guild/*`, `core/catalog.js`, `system/legacy/*`) إلى البنية الفعلية الحالية (`modules/system/menu.js`, `modules/samurai/samurai.js`, `core/features.js`, `modules/auto/01-feature-gate.js`) دون إنشاء ملفات وهمية أو تعطيل اختبارات.
- **`test/reception.test.js`:** تحديث استيراد الملف الشخصي إلى `modules/bank/profile.js` والتحقق الفعلي من ظهور لقب المجموعة والربط مع الاستقبال.
- **`test/sticker.test.js`:** تحديث استيراد صانع الملصقات إلى `modules/sticker/sticker.js` والتحقق من `handler.command` والتعامل السليم بدون وسائط.
- **`test/command-audit.test.js` (جديد):** إضافة 4 اختبارات تدقيق شاملة (`A1`–`A4`) تتحقق من تحميل جميع الوحدات الـ 178، وخلوّها من أوامر `usage` ميتة، وتغطية `commandDocs` بنسبة 100%، وفحص الصلاحيات وحماية البوت الفرعي، واختبار كل الإصلاحات والميزات الجديدة واستمرار البيانات بعد إعادة التشغيل ولوحة الويب الاختيارية.
- **`scripts/run-tests.js`:** تفعيل تشغيل جميع ملفات الاختبار الـ 7 (`aljin-features`, `design-system`, `feature-control`, `reception`, `sticker`, `v6-systems`, `command-audit`) ضمن `npm test`.
