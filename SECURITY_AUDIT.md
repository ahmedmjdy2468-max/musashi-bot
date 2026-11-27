# MUSASHI BOT — التدقيق الأمني (SECURITY AUDIT)

> الفرع: `vibe/v6-audit-f8ad31` · حقوق: **AHMED MAGDI**

## 1. الثغرات المكتشفة والحالة

| # | الثغرة | الخطورة | الحالة |
|---|---|---|---|
| S-01 | صاحب البوت الفرعي يستطيع تنفيذ أوامر النظام (`shell`/`eval`) | **حرجة** | ✅ أُصلحت |
| S-02 | لا تسجيل للعمليات الحساسة عند تنفيذ/رفض أوامر النظام | متوسطة | ✅ أُصلحت |
| S-03 | نقاط الداعي تُحتسب مرة أخرى عند إعادة التسجيل (تجاوز نظام الاستقبال) | متوسطة | ✅ أُصلحت |
| S-04 | روابط توكن البنك/الغاتشا تُرسل في المجموعة (تسريب محتمل) | متوسطة | ✅ أُصلحت (خاص + إشعار جماعي) |
| S-05 | لا يوجد CI يمنع دمج كود مكسور | منخفضة | ⏳ مقترح check.yml |

## 2. تفاصيل S-01 (الأخطر)

**الجذر:** `modules/sub/sub.js` في `buildSubContext` يضع `config.owners = [{ jid: ownerJid }]` — فيصبح صاحب البوت الفرعي يمرر فحص `m.isOwner` في الـ dispatcher، وبوابة `owner` تسمح له بتنفيذ `shell` و`eval` — أي **تنفيذ أوامر على سيرفر الاستضافة من بوت فرعي**.

**الإصلاح:**
1. `core/config.js`: إضافة `isPrimaryBotOwner()` — ترجع `false` لأي نسخة بوت فرعي.
2. `modules/owner/shell.js` و`modules/owner/eval.js`: فحص `isDeveloper(m.sender) || isPrimaryBotOwner(m.sender, { bot })` في بداية التنفيذ، ورد "⛔ أوامر النظام متاحة للمالك الأساسي فقط."، مع `handler.noSub = true` كطبقة ثانية، وتسجيل حدث `system_command_denied` أو `system_command_exec` في `core/securityLog.js`.

## 3. سجل الأحداث الأمنية

- `core/securityLog.js` يحفظ حتى 300 حدث في `db.securityLogs` مع النوع والمرسل والمحادثة والسبب.
- الأنواع الجديدة: `system_command_denied` (رفض) و`system_command_exec` (تنفيذ مع أول 200 حرف من الأمر/الكود).
- الاختبار S4 في `test/v6-hardening.test.js` يثبت السقف 300.

## 4. طبقات الصلاحيات بعد الإصلاح

| الطبقة | الدالة | من يمرّر |
|---|---|---|
| مطوّر صارم | `isDeveloper(sender)` | هوية DEVELOPER فقط — لا يعتمد على m.isOwner |
| مالك النسخة | `isInstanceOwner(jid, {bot})` | مالك البوت الأساسي + أصحاب البوتات الفرعية |
| **مالك أساسي** | `isPrimaryBotOwner(jid, {bot})` | مالك البوت الأساسي **فقط** — جديدة |
| بوابات الأوامر | `handler.owner / noSub / group / admin / private / botAdmin` | dispatcher meowsab |

## 5. حماية مفاتيح API / Tokens

- لا مفاتيح داخل الكود؛ التوكنات تُقرأ من البيئة (`loadEnv`). `.env.example` يوثق `WEB_SECRET` و`GAMES_URL`/`GAMES_PORT`/`GAMES_HOST`.
- روابط البنك/الألعاب تحمل توكن HMAC-SHA256 موقّع (رقم + محادثة + انتهاء 30 دقيقة للبنك / 6 ساعات للألعاب) ويُتحقق منه بـ `timingSafeEqual` في كل طلب.
- **تنبيه:** المستخدم شارك مفتاح Fish Audio في المحادثة — يُنصح بتدويره ووضعه في متغير بيئة فقط (`FISH_AUDIO_KEY`) وليس في الكود.

## 6. Rate Limiting ومنع الإساءة

| الطبقة | الأداة | التغطية |
|---|---|---|
| مكافحة السبام | `core/anti-spam.js` (auto) | الرسائل العامة |
| حدود البنك | withLock + حدود مبالغ + 20 طلب/60 ثانية | كل عمليات الرصيد |
| جوائز الكوكيز | `grantReward` بسقف يومي + dedup بالحدث | الألعاب والبطولات |
| cooldown لكل أمر | `handler.cooldown` | مدعوم في dispatcher |

## 7. ما ينصح به لاحقاً (أولوية)

1. تعميم `noSub` على كل أوامر `owner` كمصفوفة تحقق تلقائية في الفحص (`npm run check`) — أن يرفض الفحص أي أمر owner بدون noSub.
2. تسجيل `system_command_*` أيضاً في auditLog الموجود.
3. تدوير أي مفتاح ظهر في محادثات نصية.

## 8. الاختبارات

`test/v6-hardening.test.js` (7 اختبارات، كلها ناجحة):
- S1: رفض shell على صاحب بوت فرعي + تسجيل حدث رفض.
- S2: رفض eval على صاحب بوت فرعي.
- S3: نجاح shell للمالك الأساسي + تسجيل حدث تنفيذ.
- S4: سقف سجل الأحداث 300.
- R1/R2/R3: ألقاب فريدة + نقاط الداعي مرة واحدة + حذف اللقب عند المغادرة.

## 9. سجل الإصلاحات المُنفَّذة — مراجعة الكود الحرجة (P0/P1)

جدول لكل مشكلة: الملف، السطر، السبب، الإصلاح، والاختبار الذي يثبت نجاحه.

| # | الملف | السطر | السبب | الإصلاح | الاختبار |
|---|---|---|---|---|---|
| P0-1 | modules/owner/shell.js | 16 | تنفيذ أوامر النظام مفعّل افتراضياً لأي مالك (بما فيهم صاحب بوت فرعي) | بوابة `systemCommandsEnabled !== true` — معطّل افتراضياً؛ تفعيل عبر `modules/owner/systemToggle.js` للمالك الأساسي فقط (noSub) + سجل `system_command_*` | v6-hardening S1/S3/S5/S6 |
| P0-1 | modules/owner/eval.js | 13 | نفس المشكلة في تنفيذ الكود البرمجي | نفس البوابة الافتراضية + سجل تدقيق `system_command_disabled/exec` | v6-hardening S2 |
| P0-1 | core/commandDocs.js | — | فاصلة ناقصة (خطأ صياغة) في مدخلات الأوامر الجديدة | إصلاح الفاصلة + 3 مدخلات (تشغيل_تنفيذ/ايقاف_تنفيذ/حالة_التنفيذ) | npm run check (صياغة) |
| P0-2 | modules/owner/ban.js | 33–50 | `.بلوك` كان يكتب الحظر في `db.users[jid].banned` **العام** — ترقية صلاحيات لصاحب البوت الفرعي | حظر لكل نسخة في `subConfigs[id].blockedJids` (تطبيع أرقام) + أحداث `instance_ban/unban`؛ مسار النسخة الرئيسية دون تغيير | sub-owner (14 اختباراً) |
| P0-2 | modules/subs/sub_owner.js | 114 | `.المحظورين` كان يعرض القائمة العامة؛ اطفاء/اصحي كانا كتابة عبر النسخ (no-op) | قائمة محظورين لكل نسخة + اطفاء/اصحي عبر `getScopedGroup(m.chat, bot, {create:true})` | sub-owner |
| P0-2 | modules/auto/atuo.js | 32–34 | تجاهل `subCfg.subBotOff` و`blockedJids` في معالجة الرسائل للنسخ الفرعية | `isInstanceBlocked` بمطابقة أرقام + قراءة الإيقاف من النسخة أولاً ثم المجموعة؛ تجاوز للمالك/الأصدقاء | sub-owner |
| P1-1 | modules/admin/story.js | 47 | `statusJidList: [m.sender]` — الحالة كانت تصل للناشر فقط (دلالة Baileys في messages-send.js:527) | `buildStatusRecipients` (الناشر + مستخدمو db دون المحظورين، سقف 500) + وضع خاص `لي/خاص` + عرض العدد الفعلي للمستلمين | story-v6 T1–T6 |
| P1-2 | core/reception.js | 626–634 | حالات حواف: تسجيل مكرر/متزامن، مغادرة أثناء التسجيل، ترحيب مزدوج | النقاط مرة واحدة عبر `receptionAwardedInvites` (موجود) + 4 اختبارات حواف تثبت السلوك | reception-edge-v6 E1–E4 |
| P1-3 | core/antiBot.js | 193, 227, 587, 660, 840, 898 | لا يوجد سجل للطرد ولا وسيلة للتراجع عن طرد خاطئ | `logAntiBotKick` عند كل مواقع الطرد الأربعة (سقف 50) + `undoAntiBotKick` (إزالة + استثناء + إعادة إضافة) + حدث `antibot_kick_undone` | antibot-undo-v6 U1–U3 |
| P1-3 | modules/admin/antibot.js | 216, 242 | لا توجد أوامر إدارية لعرض/التراجع عن الطرد | `.سجل_الطرد` و`.تراجع_طرد @عضو` + عدّاد في لوحة الحالة + مدخلات commandDocs | antibot-undo-v6 |
| P1-4 | modules/downloads/apk.js | 11, 65, 77, 114, 124, 135 | الروابط تُقدَّم كأنها APK مباشر، بلا تحقق من المصدر، بلا بيانات إصدار، ولا يوجد منع تنفيذ | `isTrustedApkUrl` (https + APKCombo فقط + رفض مسارات ملفات مباشرة) + `parseApkDetails`/`fetchApkDetails` (لا بيانات وهمية) + تسمية "صفحة التحميل" + سطر "لا ينزّل ولا ينفّذ" | apk-v6 K1–K6 |
| P1-5 | lib/soundSticker.js | 19, 182 | ترقيع protobuf غير مُختبَر ضد Baileys 7.0.0-rc14؛ لا يوجد fallback عند فشل الإرسال المتقدم | تحقق فعلي: `audioStickerMessage`/`audioMessage` غائبان من proto → الترقيع بالحقول 134/26 صحيح وغير مكرر + `sendSoundStickerWithFallback` (ملصق + ptt منفصلين) | sound-sticker (12 اختباراً) |
| P1-5 | modules/sticker/voicenote.js | 77, 145 | فشل الإرسال المتقدم كان يظهر خطأ فقط دون بديل | استخدام المسار مع fallback + رسالة تنبيه واضحة عند الإرسال المنفصل | sound-sticker |

ملاحظة التوافق (P1-5): تم التحقق من النسخة المثبّتة 7.0.0-rc14 مباشرة — `proto.Message` لا يعرّف `audioStickerMessage` و`proto.Message.StickerMessage` لا يعرّف `audioMessage`، لذا الكتابة اليدوية للحقلين 134 و26 صحيحة ولا تُحدث ازدواجاً، و`core/meowsab.js` يشارك نفس نسخة proto.
