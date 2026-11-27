# 🚀 دليل نشر MUSASHI على Spaceify — نسخة المستودع الخاص

هذا الدليل يجعل النشر **جاهزاً بالكامل**: مستودع خاص + توكن سحب + ملف `.env` كامل + أمر تشغيل + ربط واتساب + اختبار كل الأنظمة.

---

## الخطوة 1 — اجعل المستودع خاصاً (من حسابك، أمر واحد)

أداة الدمج الآلية لا تملك صلاحية تغيير الخصوصية، نفّذها بنفسك (30 ثانية):

1. افتح https://github.com/ahmedmjdy2468-max/musashi-bot/settings
2. انزل إلى آخر الصفحة **Danger Zone**
3. **Change repository visibility** → **Make private** → اكتب اسم المستودع للتأكيد → اضغط الزر

> ✅ بعد هذه الخطوة لن يرى أحد الملفات إلا أنت — وهذا يغلق أيضاً خطر مفاتيح `.env` القديمة في تاريخ Git (تبقى التدوير مُستحسناً عند تفعيل مفاتيح حقيقية).

---

## الخطوة 2 — أنشئ توكن سحب للمستودع الخاص

الاستضافة تحتاج توكن لسحب مستودع خاص:

1. افتح https://github.com/settings/personal-access-tokens/new (Fine-grained token)
2. **Token name:** `spaceify-deploy`
3. **Expiration:** 90 يوماً (أو حسب رغبتك)
4. **Repository access:** Only select repositories → اختر `musashi-bot`
5. **Permissions → Repository permissions → Contents:** `Read-only`
6. **Generate token** وانسخ الرمز (يظهر مرة واحدة — لا تنشره لأي مكان آخر غير خانة الاستضافة)

---

## الخطوة 3 — تعبئة خانات Spaceify

| الخانة | القيمة |
|---|---|
| **DOCKER IMAGE** | `Node.js 22` |
| **GIT REPO ADDRESS** | `https://github.com/ahmedmjdy2468-max/musashi-bot` |
| **INSTALL BRANCH** | `vibe/v6-audit-f8ad31` (كل الجديد V6 → V6.4) أو `main` بعد الدمج |
| **USER UPLOADED FILES** | إيقاف |
| **AUTO UPDATE** | تفعيل (اختياري) |
| **JS FILE** | `index.js` |
| **GIT USERNAME** | `ahmedmjdy2468-max` |
| **GIT ACCESS TOKEN** | التوكن من الخطوة 2 |
| **ADDITIONAL NODE PACKAGES** | فارغ |
| **UNINSTALL NODE PACKAGES** | فارغ |

**STARTUP COMMAND:**

```bash
npm install --omit=dev --no-audit --no-fund && npm start
```

---

## الخطوة 4 — ملف `.env` الجاهز

ارفع ملف `.env` في مجلد المشروع على الاستضافة (بجانب `index.js`) — انسخ القالب التالي واملأ **فقط** ما بين `«»`:

```env
# ── أساسي (مطلوب) ──────────────────────────────
BOT_PHONE_NUMBER=«رقم البوت بالدولي بدون +، مثال: 96891234567»
OWNER_PHONE_NUMBER=«رقمك بالدولي بدون +»
OWNER_NAME=«اسمك»

# ── الذكاء الاصطناعي (اختياري — بدونها يعمل pollinations المجاني ببطء) ──
AI_PROVIDER=groq
GROQ_API_KEY=«مفتاح مجاني من console.groq.com/keys»
GEMINI_API_KEY=«مفتاح مجاني من aistudio.google.com/apikey — بديل»

# ── بنك MUSASHI والألعاب (اختياري) ──────────────
GAMES_URL=«رابط https عام إن توفر، وإلا احذف السطر»
GAMES_PORT=3000
GAMES_HOST=0.0.0.0
WEB_SECRET=«نص عشوائي طويل 32+ حرفاً — ضروري إذا فعّلت الألعاب»
ENABLE_NATIVE_BUTTONS=true

# ── باقي الخدمات اختيارية تماماً — اتركها فارغة إن لم تكن لديك ──
# القائمة الكاملة في .env.example داخل المشروع
```

> ⚠️ لا ترفع `.env` إلى GitHub إطلاقاً — هو مستثنى في `.gitignore` والبوت يقرؤه من مجلد التشغيل فقط.

---

## الخطوة 5 — أول تشغيل وربط واتساب

1. اضغط Start — التثبيت الأول دقائق (مكتبات أصلية: sharp، canvas، ffmpeg)
2. ستظهر شاشة **MUSASHI Cyber-Samurai** ورمز **QR** في الـ Console
3. واتساب → الأجهزة المرتبطة → ربط جهاز → امسح QR
4. انتهى ✅ — المالك يُسجَّل تلقائياً من `OWNER_PHONE_NUMBER`

## الخطوة 6 — اختبر كل الأنظمة بالترتيب

```
.منيو                 القائمة الرئيسية
.القدر               نظام SHUKUMEI (و .الرحمة اسم بديل قديم)
.غاتشا               الغاتشا وعدادات الندرة
.منع_شتائم           لوحة منع الشتائم ثلاثية المستويات
.بنك                 البنك والألعاب (يتطلب GAMES_URL)
.تفعيل               البادئة الوحيدة هي النقطة
?منيو  !help  #منيو   يجب ألا تستجيب (اختبار V6.4)
```

---

## استكشاف الأخطاء

| المشكلة | الحل |
|---|---|
| فشل Git clone (خطأ 404) | توكن غير صحيح أو انتهت صلاحيته أو نسيته تفعيل `Contents: Read-only` |
| QR لا يظهر | تأكد أن STARTUP COMMAND ينتهي بـ `npm start` وليس فقط install |
| QR يُطلب في كل إعادة تشغيل | مجلد `sub/` لا يُحفظ — فعّل التخزين الدائم للاستضافة أو أعد الربط فقط عند إعادة النشر |
| مكتبة فشلت أثناء التثبيت | جرّب إزالتها من UNINSTALL أو شغّل `npm install` يدوياً من الـ Console |
| الأزرار التفاعلية لا تعمل | `GAMES_URL` يجب أن يكون https عام بدون منفذ |
