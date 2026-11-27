# 🤗 دليل تشغيل MUSASHI على Hugging Face Spaces (+ توضيح Supabase)

## ⚖️ تقييم صادق قبل أن تبدأ

| المعيار | Hugging Face Spaces (مجاني) | Spaceify |
|---|---|---|
| السعر | مجاني | حسب خطتك |
| تخزين دائم | ❌ **مؤقت** — يُمسح عند كل إعادة تشغيل | ✅ |
| نوم الـ Space | ينام بعد 48 ساعة من عدم الاستخدام | لا ينام |
| إعادة الربط | مطلوبة بعد كل إعادة تشغيل (رمز جديد) | مرة واحدة |
| خادم ويب مطلوب | نعم (منفذ 7860) — خادم ألعاب MUSASHI يحققه | لا |

**التوصية:** Spaceify للتشغيل الدائم، و HF Spaces للتجربة المجانية السريعة.

**Supabase؟** ❌ غير مطلوب ولا يُستخدم — MUSASHI يعمل بقاعدة بياناته الخاصة المدمجة
(UltraDB على القرص) ولا يدعم PostgreSQL. الفيديو موجَّه لروبوتات أخرى لا لبوت MUSASHI.

## 📁 الملفات الجاهزة

- `deploy/huggingface/Dockerfile` — صورة Node 22 + git.
- `deploy/huggingface/start.sh` — استنساخ المستودع الخاص بالتوكن → تثبيت → تشغيل.
- `deploy/huggingface/README.md` — ملف الـ Space جاهز بالبيانات الوصفية (انسخه في الـ Space).

## 🚀 الخطوات

### 1) أنشئ توكن (إن لم يكن جاهزاً)
https://github.com/settings/personal-access-tokens/new
- Repository access: **Only select repositories** → `musashi-bot`
- Permissions → **Contents** = `Read-only`

### 2) أنشئ الـ Space
1. افتح https://huggingface.co/new-space
2. Space name: `musashi-bot` — SDK: **Docker** (Blank template)
3. Visibility: **Private** (مهم — حتى لا يُرى اللوج)
4. اضغط **Create Space**

### 3) ارفع ملفات الـ Space الثلاثة
انسخ محتوى الملفات من مجلد `deploy/huggingface/` في المستودع:
- `README.md` ← بيانات وصفية جاهزة (`app_port: 7860`)
- `Dockerfile`
- `start.sh`

(من صفحة الـ Space: **Files** → **+ Add file** → **Create a new file**، أو ارفعها)

### 4) أضف الأسرار
Settings → **Variables and secrets** → New **secret** لكل واحد:

```
GH_REPO_TOKEN        = التوكن من الخطوة 1
BOT_PHONE_NUMBER     = رقم البوت بالدولي بدون +
OWNER_PHONE_NUMBER   = رقمك بالدولي بدون +
OWNER_NAME           = اسمك
GAMES_PORT           = 7860
GAMES_HOST           = 0.0.0.0
GAMES_URL            = https://<اسم-حسابك>-musashi-bot.hf.space
WEB_SECRET           = نص عشوائي طويل 32+ حرفاً
GH_REPO_BRANCH       = vibe/v6-audit-f8ad31
```

### 5) الربط بكود الربط (بدون QR)
1. افتح تبويب **Logs** في الـ Space وانتظر الإقلاع
2. سيظهر: `🔐 كود الربط (Pairing Code): XXXX-XXXX`
3. واتساب (رقم البوت) → الأجهزة المرتبطة → ربط جهاز → **ربط برقم الهاتف** → أدخل الرمز
4. جرّب `.منيو`

### 6) منع نوم الـ Space (اختياري)
Settings → **Sleep** — الخطط المجانية تنام بعد 48 ساعة من عدم الاستخدام.
افتح رابط الـ Space دورياً أو استخدم زر "Restart" — بعد كل إعادة تشغيل
ستحتاج لربط جديد برمز جديد (التخزين مؤقت في الخطة المجانية).

## ⚠️ ملاحظات أمنية
- **لا تضع التوكن أو المفاتيح في الملفات** — فقط في Secrets (مشفَّرة وغير مرئية).
- الـ Space يجب أن يبقى **Private** — اللوج يعرض رقم البوت وكود الربط.
- كل مفتاح API تضيفه (Gemini/Groq...) يوضع كـ Secret بنفس الاسم الموجود في `.env.example`.
