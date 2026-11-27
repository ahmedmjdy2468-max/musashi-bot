# 🌐 MUSASHI WEB — موقع التنصيب ولوحة التحكم

واجهة الموقع الرسمية لبوت MUSASHI، مربوطة مباشرة بجسر البوت (`core/webBridge.js`).
نفس الكود الموجود في مستودع `musashi-site` لكن هنا مربوط بالـ API الحقيقي.

## البنية

```
البوت (Baileys) ← core/webBridge.js  على 127.0.0.1:3020
                      ↑
        web/server.js  (خادم بلا اعتماديات — يضيف X-Bridge-Token)
                      ↑
        واجهة React + Vite (web/dist)
```

## التشغيل

```bash
cd web
npm install
npm run build
BRIDGE_TOKEN=<نفس توكن البوت> node server.js
```

في الموقع ملف `.env` للبوت يحتوي `BRIDGE_TOKEN` نفسه، فيكفي:

```bash
node --env-file=.env web/server.js
```

## المتغيرات

| المتغير | الافتراضي | الشرح |
|---|---|---|
| `SITE_PORT` | `3000` | منفذ خادم الموقع |
| `SITE_HOST` | `127.0.0.1` | للوصول العام: `0.0.0.0` + بروكسي HTTPS عكسي (Nginx/Caddy) إلزامي |
| `BRIDGE_PORT` | `3020` | منفذ جسر البوت |
| `BRIDGE_TOKEN` | — | إلزامي (≥24 حرفًا) — بدونه يرجع الخادم 503 |

## ما يعمل حاليًا

- تسجيل بوت فرعي (رقم واتساب) → ظهور كود الإقران لحظيًا عبر SSE.
- أحداث `pair` / `ready` / `close` / `badSession` مباشرة على الصفحة.
- إحصائيات حية (الأوامر المحمّلة، البوتات النشطة) كل 30 ثانية.
- صفحة ثابتة تعمل كمعاينة في مستودع `musashi-site` (GitHub Pages) — الإقران الحقيقي يتطلب التشغيل على خادم البوت نفسه.

## الوثائق

تفاصيل endpoints وأحداث SSE: `docs/WEB_BRIDGE.md`
