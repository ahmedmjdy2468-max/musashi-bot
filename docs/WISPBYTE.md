# 🚀 دليل تشغيل MUSASHI BOT v5.0 على Wispbyte

تم تجهيز المشروع وتدقيقه بالكامل ليعمل بسلاسة وثبات على استضافة **Wispbyte** ببيئة **Node.js 22+**.

## ✅ شروط التوافق المحقّقة
- **Baileys الرسمي (`@whiskeysockets/baileys@^7.0.0-rc.9`)**: محفوظ بدون استبداله بـ forks غير مستقرة، مع طبقة تفاعلية آمنة (`lib/interactive.js`) تدعم الأزرار والقوائم والـ Carousel والألبومات مع fallback تلقائي.
- **تصميم البطاقات بدون تبعيات نظام (`@napi-rs/canvas` + `sharp`)**: يعمل مباشرة على حاويات Linux في Wispbyte بدون الحاجة لتثبيت `libcairo` أو `libpango` أو Chromium.
- **خطوط عربية مدمجة (`fonts/`)**: خطوط `Almarai` و `Tajawal` (رخصة SIL OFL 1.1 من Google Fonts) مرفقة داخل المشروع لضمان ظهور العربية بشكل سليم 100% على Linux.
- **FFmpeg مدمج**: يعتمد على `ffmpeg-static` و `ffprobe-static` مع fallback تلقائي لأمر النظام `ffmpeg`.
- **استهلاك ذاكرة منخفض**: لا توجد مكتبات متصفح ثقيلة (Puppeteer/Chromium) ولا قواعد بيانات ثقيلة.

## 📋 خطوات الرفع والتشغيل على Wispbyte
1. ارفع ملف `musashi-bot-wispbyte.zip` في مدير الملفات بـ Wispbyte وفك الضغط.
2. تأكد من إعداد ملف `.env` بالقيم التالية:
   ```env
   BOT_PHONE_NUMBER=968xxxxxxxx
   OWNER_PHONE_NUMBER=968xxxxxxxx
   OWNER_NAME=Musashi
   GEMINI_API_KEY=
   GROQ_API_KEY=
   ```
3. في إعدادات Startup بـ Wispbyte:
   - **Node Version:** `22` (متوافق تماماً مع `22.23.4`)
   - **Install Command:** `npm install --omit=dev`
   - **Start Command:** `npm start`
4. ستظهر لك شاشة تشغيل **MUSASHI Cyber-Samurai** الملونة في الـ Console مع جدول حالة الاتصال وقاعدة البيانات والوحدات والذاكرة.
