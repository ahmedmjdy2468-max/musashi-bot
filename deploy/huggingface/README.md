---
title: MUSASHI BOT
emoji: 🗡️
colorFrom: purple
colorTo: gold
sdk: docker
app_port: 7860
pinned: false
---

# 🗡️ MUSASHI BOT — على Hugging Face Space

Space Docker يشغّل بوت واتساب MUSASHI من مستودع GitHub الخاص بالمالك عند الإقلاع،
وكود الربط (Pairing Code) يظهر في **Logs** بدل رمز QR.

## الأسرار المطلوبة (Settings → Variables and secrets → New secret)

| الاسم | القيمة | إلزامي |
|---|---|---|
| `GH_REPO_TOKEN` | توكن fine-grained بصلاحية `Contents: Read-only` لمستودع musashi-bot | ✅ (المستودع خاص) |
| `BOT_PHONE_NUMBER` | رقم بوت واتساب بالدولي بدون + | ✅ |
| `OWNER_PHONE_NUMBER` | رقمك بالدولي بدون + | ✅ |
| `OWNER_NAME` | اسمك | ✅ |
| `GAMES_PORT` | `7860` | ✅ (شرط HF — خادم الألعاب يحقق اشتراط المنفذ) |
| `GAMES_HOST` | `0.0.0.0` | ✅ |
| `GAMES_URL` | `https://<مالك>-<اسم-space>.hf.space` | اختياري (لأزرار البنك والألعاب) |
| `WEB_SECRET` | نص عشوائي 32+ حرفاً | اختياري (مع GAMES_URL) |
| `GH_REPO_BRANCH` | الفرع — الافتراضي `vibe/v6-audit-f8ad31` | اختياري |

## الربط

بعد إقلاع الـ Space افتح **Logs** وستجد:
`🔐 كود الربط (Pairing Code): XXXX-XXXX`
ثم في واتساب: الأجهزة المرتبطة → ربط جهاز → **ربط برقم الهاتف** → أدخل الرمز.

## ملفات هذا الـ Space

- `Dockerfile` — صورة Node 22 + git فقط.
- `start.sh` — استنساخ المستودع الخاص بالتوكن → تثبيت المكتبات → تشغيل البوت.
