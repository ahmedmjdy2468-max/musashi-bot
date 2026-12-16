# لوحة تحكم البوت الموحّدة

مدخل واحد (`/panel`) يجمع لوحات التحكم الثلاث القائمة بهوية v2 (ساموراي داكن/ذهبي/قرمزي)،
دون نقل أي قسم من خادمه أو تغيير صلاحياته: اللوحة خريطة ومدخل، والتنفيذ يبقى حيث هو.

## اللوحات الثلاث الحالية (كما وُجدت)

| # | اللوحة | المدخل | الخادم | الصلاحيات |
|---|--------|--------|--------|-----------|
| 1 | تنصيب وربط `web/` (PR#25) | `/` ثم هاشات: `#install #dashboard #dashboard/groups #commands #group #complaints #developer #channel #assistant #customize #devConsole`، و`/music-admin` | Express منفصل (`SITE_PORT`) يصله `gamesWeb` ببروكسي `proxyToSite` للمسارات غير المعروفة | زائر: تنصيب/أوامر/شات/شكاوى/قناة/تخصيص · مالك (جلسة `owner` عبر `/api/auth/*`): لوحة/مجموعات/مساعد/محادثة مطور · مطوّر (جلسة `dev`): `devConsole` وموسيقى و`/api/dev/*` |
| 2 | ألعاب/عشائر/غاتشا/أسلحة/بنك (PR#27 فوق `gamesWeb`) | `/hub /games/<game> /chess2/ /roulette /mines /clanwars /games/gacha /weapons /arena /bank /bankdev /dev` | `lib/gamesWeb.js` (`GAMES_PORT`، الواجهة العامة) + `lib/clanWarsWeb.js` | مسجّل برابط موقّع HMAC (`?t=` من `bankWeb.signWebToken`، يُرسل من واتساب): كل الأقسام بحسابه · زائر بلا توكن: الصفحة تفتح بحالة فارغة صريحة · `/bankdev` و`/dev` للمطوّر |
| 3 | مانجا `manga-site/` (PR#24) | `/manga` (بروكسي إلى `/app` داخليًا) وهاشاتها `#/whats-new #/developers #/admin/catalog` | عملية منفصلة (`MANGA_SITE_PORT` افتراضي 8787) عبر `proxyToMangaSite`؛ `MANGA_SITE=off` يرجع للقارئ القديم | زائر: كتالوج/قراءة · مسجّل بحساب مانجا (بريد/كلمة مرور، جلسة خاصة بها): مكتبة/مزامنة/تعليقات · مشرف مانجا: إدارة الكتالوج |

ملاحظات دقيقة:
- حسابات الثلاثة **منفصلة** (جلسة مالك ≠ توكن ألعاب ≠ حساب مانجا)؛ اللوحة لا توحّد الهويات، بل تعرض الدور المكتشف بصدق.
- `/health` (ألعاب: `{ok,bot,games}`) و`/api/health` (تنصيب: `{ok,version,uptimeSec,aiConfigured}`) عامّان — عليهما قسم «حالة وصحة». المانجا بلا نقطة صحة عامة بعد.
- الجذر `/` اليوم: بحث Madara أو بروكسي التنصيب. اللوحة لا تختطفه.

## ما بُني

- `lib/panel/panelCore.js` — منطق نقي: الأقسام التسعة وروابطها العميقة وصلاحية كل رابط، بحث عربي مُطبَّع، بناء روابط بتوكن (allowlist مسارات ألعاب فقط)، خريطة مداخل قديمة.
- `lib/webgames/panel.html` — صفحة واحدة RTL بهوية v2: بحث أقسام، بطاقات، تنقّل داخلي بالهاش (`#install … #health`)، كشف دور حي (`/api/me` + `/api/dev/me` + وجود توكن)، حالة حية (`/health` + `/api/health`)، التقاط التوكن ومسحه من شريط العنوان وحفظه لجلسة التبويب فقط.
- `lib/unifiedPanelWeb.js` — معالج بنمط `clanWarsWeb`: `GET /panel`، `GET /panel/panel-core.js`، تحويلات 302 للمداخل البديلة، CSP/nosniff/no-referrer، 405 لغير GET/HEAD.
- `preview/server.mjs` — معاينة محلية فقط (APIs اختبار موسومة `preview:true` وتظهر في الواجهة كـ«بيانات اختبار»)؛ لا يُشحن.
- `test/unified-panel.test.mjs` — 9 اختبارات: أقسام/صلاحيات/بحث/توكن/تحويلات/خادم.

الأقسام: تنصيب وربط · مجموعات · ألعاب وشطرنج · عشائر وغاتشا وأسلحة · بنك وصدارة · مانجا · مساعد ذكي · إعدادات وتخصيص · حالة وصحة.
كل قسم يفتح روابطه العميقة الأصلية؛ المقفل لدورك يظهر مقفلًا مع شرح كيف يُفتح (لا إخفاء ولا وعود).

## خريطة الروابط: قديم ← جديد

| القديم | الجديد | السلوك |
|--------|--------|--------|
| `/control` · `/control-panel` · `/panel.html` | `/panel` | 302 (يحفظ `?t/c/u/n` فقط) |
| `/dashboard` | `/panel#groups` | 302 |
| `/games` (بلا اسم) | `/panel#games` | 302 |
| `/` | `/panel` | **يبقى كما هو** (تنصيب/Madara) — نقل الجذر قرار منسّق لاحق |
| `/hub` · `/chess2/` · `/games/<game>` | `/panel#games` | تبقى صفحات وظيفية؛ اللوحة تربط إليها |
| `/clanwars` · `/games/gacha` · `/weapons` · `/arena` | `/panel#clans` | تبقى؛ اللوحة تربط إليها بالتوكن |
| `/bank` · `/bankdev` | `/panel#bank` | تبقى |
| `/manga` (+هاشاتها) | `/panel#manga` | تبقى |
| `/dev` · `/music-admin` | `/panel#settings` | تبقى |
| `/#install` `/#dashboard` `/#assistant` `/#customize` `/#devConsole` | `/panel#install` إلخ | تبقى داخل SPA التنصيب؛ اللوحة تربط إليها |

## خطوات ربط الخادم (عند الدمج فوق PR#27)

1. انسخ `lib/unifiedPanelWeb.js` و`lib/panel/` و`lib/webgames/panel.html` إلى مواضعها في البوت.
2. في `lib/gamesWeb.js` داخل `handleGamesWebRequest` **قبل** `return proxyToSite(req, res)`:
   ```js
   import { handleUnifiedPanelWebRequest } from "./unifiedPanelWeb.js";
   // …
   if (await handleUnifiedPanelWebRequest(req, res, url, parts)) return;
   ```
   (نفس نمط تركيب `clanWarsWeb`؛ لا تعديل في `index.js`.)
3. اختياري — أمر واتساب `.لوحة` يرسل رابطًا موقّعًا كـ`clanWarsLink`:
   ```js
   const base = publicWebBase(); if (!base) return null;
   const t = signWebToken({ u: sender, c: chatId, ttlMs: GAMES_TOKEN_TTL_MS });
   return `${base}/panel?c=${chatId}&u=${sender}&n=${pushName}&t=${t}`;
   ```
   اللوحة تلتقط التوكن وتمسحه من العنوان وتُرفقه لأقسام الألعاب فقط.
4. اختياري — رابط «لوحة تحكم البوت» في تنقّل SPA التنصيب (`web/src/MusashiInstall.tsx`) إلى `/panel`، وفي `hub.html` إلى `/panel`.
5. تحقق: `node --test test/unified-panel.test.mjs` ثم افتح `/panel` زائرًا وبـرابط موقّع وبجلسة مالك.

## حدود الدمج

- **لا توحيد هويات**: ثلاث جلسات منفصلة تبقى؛ الدور المعروض = الأعلى المكتشف (مطوّر > مالك > مسجّل بتوكن > زائر)، والمطوّر لا يفتح روابط «مالك» الخاصة ببوت بعينه عمدًا.
- **الجذر `/` لم يُنقل**؛ `/panel` هو المدخل الموحّد حتى يقرر المنسّق غير ذلك.
- قسم المانجا بلا فحص صحة حي (لا endpoint عام) — يُعرض ذلك صراحة بدل رقم مزيّف؛ إضافة `GET /api/health` للمانجا تحسّنه لاحقًا.
- تبويبات `/clanwars` الداخلية (عشائر/غاتشا/أسلحة) لا تقبل هاشًا بعد؛ اللوحة تربط لصفحتها وروابطها القديمة المنفصلة. دعم `#gacha/#weapons` فيها تحسين صغير منفصل.
- لم يُشغَّل كود البوت الحقيقي؛ المعالج والمنطق مختبران مستقلًا، والتركيب سطران بنمط قائم.
