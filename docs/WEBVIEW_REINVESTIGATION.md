# 🔬 تقرير إعادة التحقيق — WhatsApp In-App WebView في MUSASHI

> طلب المالك: إعادة فحص إمكانية WebView داخل واتساب، دون الاكتفاء بالنتيجة السابقة
> ("Baileys الرسمي لا يدعم open_webview"). هذا التقرير يُحدث النتيجة السابقة.
>
> **قاعدة التنفيذ:** لم يُحدَّث Baileys، ولم يُستبدل، ولم يُمَس نظام الجلسات أو أي ملف إنتاج.

## 1. الخلاصة

النتيجة السابقة كانت **دقيقة جزئياً**: `sock.sendMessage()` الرسمي لا يملك فرعاً لـ
`interactiveMessage` (يرمي `Invalid media type`)، ولهذا وُسم WebView بأنه "غير مدعوم".
لكن الفحص الأعمق أظهر أن **القناة موجودة فعلاً في النسخة الرسمية المستخدمة** عبر
`generateWAMessageFromContent` + `sock.relayMessage(jid, msg.message, { messageId, additionalNodes })` —
وهي نفس الآلية التي يستخدمها `lib/interactive.js` الحالي لإرسال الأزرار أصلاً.
الفرق بين زر ويب عادي وزر WebView هو **محتوى الزر** فقط، لا المكتبة.

**لا حاجة لتغيير المكتبة أو استبدالها.**

## 2. المصادر التي فُحصت

| المصدر | ما وجدناه |
|---|---|
| `meowhubdbg/baileys-buttons` (v1.3.3) | **الأهم.** يعمل كطبقة فوق `@whiskeysockets/baileys` الرسمية **7.0.0-rc14** (نفس عائلة نسختنا). زر `ctaWebview(displayText, url)` = وصفة "Test D": `merchant_url` + `webview_presentation:'full'` + `webview_interaction:true` — **مجربة حياً على Android بتاريخ 2026-10-07** وتفتح داخل واتساب بعد شاشة "تصفح موقع نشاط تجاري بأمان". |
| `baileys_helpers` (npm) | "Baileys Helper" المطلوب فحصه: يضيف عقد binary الناقصة (`biz`, `interactive`, `native_flow`, `bot`) عبر `relayMessage` + `additionalNodes` فوق WhiskeySockets — يؤكد أن النقص في العقد لا في المكتبة. |
| `@fadzzzslebew/baileys` (fork) | يوثّق زر `open_webview` مباشرة: `{ name:'open_webview', buttonParamsJson: JSON.stringify({ title, link:{ in_app_webview:true, url } }) }`. |
| `@hassanfuad/baileys-ios-webview` (fork, 7.3.7) | يضيف إصلاحات iOS لأزرار `cta_url`/`open_webview` (معالجة `landing_page_url` و`webview_interaction`) — دليل أن iOS يحتاج معالجة إضافية وليس مستحيلاً. |
| `Itsukichann/Baileys` (@itsukichan/baileys 7.3.2) | Fork شائع مبني على WhiskeySockets؛ لا يضيف WebView بحد ذاته — المستندات المتداولة باسمه ترجع لنفس تقنيات native flow أعلاه. |
| `JAPofc/baileys` | يقدّم `sendMiniApp` بوضع "webview": بطاقة تفاعلية + CTA تفتح in-app webview عند الدعم وإلا المتصفح — نفس النهج المتوافق معنا. |
| `naut21/Baileys` | يوثّق `createNativeFlowNode()` و`additionalNodes` وبناء الأزرار فوق relayMessage. |
| `KazeDevID/zettai-bot` | يستخدم `open_webview` كزر native flow جاهز في قوائمه. |

## 3. الفرق بين `cta_url` و`open_webview`

| | `cta_url` عادي | `cta_url` + webview hints ("Test D") | `open_webview` |
|---|---|---|---|
| الاسم في native flow | `cta_url` | `cta_url` | `open_webview` |
| المعاملات | `{ display_text, url }` | `{ display_text, url, merchant_url, webview_presentation:'full', webview_interaction:true, payment_link_preview:false }` | `{ title, link:{ in_app_webview:true, url } }` |
| السلوك المتوقع | متصفح خارجي | **داخل واتساب** (بعد شاشة أمان) | داخل واتساب |
| حالة التحقق | مجرب في الإنتاج | مجرب حياً على Android 2026-10-07 (مصدر مستقل) | موثّق في عدة forks — **يحتاج اختباراً حياً** |

## 4. آلية `relayMessage` + `additionalNodes`

الرسالة التفاعلية يجب أن تُبنى وتُرسل هكذا (كما يفعل العميل الرسمي):

1. المحتوى: `viewOnceMessage → message → messageContextInfo + interactiveMessage` (الغلاف
   `viewOnceMessage` إلزامي؛ interactiveMessage بمستوى أعلى يظهر بأزرار معطلة/رمادية).
2. `generateWAMessageFromContent(jid, content, { userJid })` — تشفير protobuf.
3. `sock.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalNodes })` حيث:
   - `biz → interactive(type=native_flow, v=1) → native_flow(v=9, name=mixed)`
   - `bot(biz_bot=1)` في المحادثات الخاصة (شارة AI، اختياري).

بدون هذه العقد **يسقط العميل الرسالة بصمت** — وهذا هو سبب فشل محاولات "الإرسال المباشر" عند بعض الناس.
ملاحظة: `lib/interactive.js` في MUSASHI يرسل هذه العقد أصلاً منذ P2 — أي أن الطبقة جاهزة.

## 5. الاختبار المستقل (خارج نظام الإنتاج)

أنشأنا `experiments/webview-lab/` — مشروع مستقل بمجلد واعتمادات خاصة (`npm install` داخله)،
جلسة معزولة في `experiments/webview-lab/tmp/session-lab/`، ولا يستورد أي ملف من البوت:

```bash
cd experiments/webview-lab
npm install
node lab.mjs verify        # تحقق بروتوكولي offline — تم بنجاح ✅
node lab.mjs send 9665XXXXXXXX@s.whatsapp.net   # إرسال حقيقي بجلسة معزولة
```

### نتيجة `node lab.mjs verify` (نفُذت فعلياً في هذه الجلسة)

- الإصدار المحلي المثبت: `@whiskeysockets/baileys` **7.0.0-rc14** (يلبي `^7.0.0-rc.9` بدون أي ترقية للبوت).
- النماذج الأربعة بُنيت وشُفّرت protobuf بنجاح: `quick_reply` (تحكم)، `cta_url` (تحكم)،
  `cta_webview` (Test D)، `open_webview` (`link.in_app_webview=true`) — البنية البروتوكولية سليمة 4/4.
- البنية الكاملة محفوظة في `experiments/webview-lab/lab-dump.json`.

### ما لم يُختبر بعد (بصراحة — لا ندّعي النجاح قبل عين المالك)

اختبار **الهاتف الحقيقي** يتطلب جلسة واتساب حية وشاشة هاتف، ولا يمكن تنفيذه من هذه البيئة.
الخطوات موثقة في `experiments/webview-lab/README.md` وينفذها المالك بأمان (جلسة معزولة):

- [ ] إرسال النماذج الأربعة إلى هاتف أندرويد: C وD يفتحان **داخل واتساب** (وليس Chrome)؟
- [ ] لا تظهر «Unsupported message» على Android / iOS / WhatsApp Web.
- [ ] سلوك iOS (له سلوك مختلف تاريخياً — انظر §2).
- [ ] سلوك WhatsApp Web.
- [ ] وصول رد زر التحكم A إلى الطرفية.

## 6. خطة الدمج الآمن مع MUSASHI (بعد نجاح الاختبار الحي فقط)

1. **ملف واحد يتغير:** `lib/interactive.js` فقط — إضافة زرَّي
   `ctaWebviewButton(displayText, url)` و`openWebviewButton(title, url)` بجانب
   `ctaUrlButton` الحالي، بنفس نمط البناة الموجود. صفر تغيير في meowsab أو الجلسات.
2. استخدام محدود ومناسب: «عرض في الموقع» في محرك المهكرة، ومعاينة المتجر/البنك —
   حيث أوصت خطة UX بـ WebView. مع كل زر ويب يُرسل دائماً fallback نصي (الرابط نفسه في نص الرسالة).
3. HTTPS فقط، لا روابط داخلية، لا بيانات حساب في الروابط — وفقاً لتقرير الأمان.
4. ميزة تُفعَّل بمتغير بيئة (`ENABLE_IN_APP_WEBVIEW=true`) — افتراضياً معطلة حتى يوثّق المالك النجاح.
5. الفشل الآمن: أي خطأ في الإرسال يسقط تلقائياً لزر `cta_url` عادي ثم للنص (نفس نمط fallback الحالي).

### المخاطر والتوافق

| خطر | التقييم |
|---|---|
| تغيير بروتوكول واتساب مستقبلاً يُبطل Webview hints | منخفض — الطبقة fallback تضمن وصول الرابط نصاً دائماً |
| سلوك iOS مختلف | متوسط — جرب Test D على iOS؛ إن فشل نرسل `open_webview`/`cta_url` العادي لأجهزة iOS |
| رسالة "Unsupported" على عملاء قديمين | منخفض — النموذج يستخدم نفس أنواع الرسائل المرسلة أصلاً للبنوك/الغاتشا |
| حظر/تقييد من واتساب بسبب محاكاة رسائل business | منخفض-متوسط — نفس القناة المستخدمة في الميزات الحالية؛ ننصح استخدامها باعتدال |
| خلط جلسة الاختبار بجلسة الإنتاج | معدوم — جلسة المختبر معزولة في `tmp/` |

## 7. تعديل التقارير السابقة

التقارير السابقة قالت: "WebView غير مدعوم في Baileys الرسمي". الصياغة الدقيقة بعد إعادة
التحقيق: **الإرسال عبر `sendMessage()` غير مدعوم، لكن المسار مدعوم عبر
`relayMessage` + additionalNodes بنفس المكتبة الرسمية، بنية بروتوكولية مثبتة 4/4،
ويتبقى فقط التحقق الحي على هاتف المالك.** حدّثنا `docs/UI_UX_REPORT.md` و
`docs/SECURITY_REPORT.md` بالإحالة لهذا التقرير.
