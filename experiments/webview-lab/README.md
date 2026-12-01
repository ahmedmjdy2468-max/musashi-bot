# 🔬 MUSASHI Webview Lab — مختبر مستقل

اختبار WhatsApp In-App WebView (`open_webview` / `cta_webview`) **خارج البوت الأساسي تماماً**:
لا يستورد أي ملف من `core/` أو `modules/` أو `lib/`، ولديه جلسة معزولة خاصة به داخل
`tmp/session-lab/` (متجاهلة من git تلقائياً عبر نمط `tmp/`).

## التثبيت (مرة واحدة)

```bash
cd experiments/webview-lab
npm install
```

## 1) تحقق بروتوكولي بدون شبكة (آمن تماماً)

```bash
node lab.mjs verify
# أو برابط مختلف:
node lab.mjs verify --url https://example.com/
```

يبني النماذج الأربعة ويشفرها protobuf عبر نفس `@whiskeysockets/baileys` المحلي،
ويتحقق من بنية كل زر وعقد الـ relay، ويحفظ الناتج في `lab-dump.json`.

## 2) الإرسال الحقيقي (يتطلب هاتفك)

```bash
node lab.mjs send 9665XXXXXXXX@s.whatsapp.net            # ربط بمسح QR
node lab.mjs send 9665XXXXXXXX@s.whatsapp.net --pair 9665XXXXXXXX   # أو كود ربط
node lab.mjs send ... --url https://example.com/
```

- الجلسة **معزولة** داخل `tmp/session-lab` — لا تلمس جلسة البوت ولا قاعدة البيانات.
- يرسل 4 نماذج بترتيب ثابت:

| # | النموذج | المتوقع على Android |
|---|---|---|
| A | `quick_reply` (تحكم) | زر يصل ويرد بمعرّف `lab_control_ok` |
| B | `cta_url` (تحكم) | يفتح **Chrome** (سلوك خارجي قديم) |
| C | `cta_url` + `merchant_url` + `webview_presentation=full` | يفتح **داخل واتساب** بعد شاشة "تصفح موقع نشاط تجاري بأمان" |
| D | `open_webview` + `link.in_app_webview=true` | يفتح **داخل واتساب** |

## قائمة الفحص على الهاتف

1. لا تظهر «Unsupported message» في أي نموذج (Android / iOS / WhatsApp Web).
2. نموذج C يفتح داخل واتساب (وليس Chrome) على Android.
3. نموذج D يفتح داخل واتساب على Android.
4. على iOS: سجّل نتيجة C وD (iOS له سلوك مختلف تاريخياً — انظر التقرير).
5. على WhatsApp Web: سجّل نتيجة C وD.
6. إن وصل رد الزر A في الطرفية فقناة الردود تعمل أيضاً.

## ملاحظات أمان

- HTTPS فقط — المختبر يرفض أي رابط `http://`.
- لا روابط داخلية/أسرار في الروابط المرسلة.
- كل نماذج الاختبار مُعلَّمة `🔬 WEBVIEW LAB` بوضوح.
