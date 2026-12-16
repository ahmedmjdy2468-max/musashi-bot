# 🏦 البنك + الصدارة + التوازن — دليل الدمج فوق PR#27

## الصورة الذهبية العلوية (محفوظة حرفياً ✔)

- **الملف:** `lib/webgames/musashi-assets/sunset-samurai.webp`
- **الرابط كما هو:** `/assets/musashi/sunset-samurai.webp`
- **أين:** `lib/webgames/bank.html` سطر 666:
  `<img class="hero-art" src="/assets/musashi/sunset-samurai.webp" ...>`
  مع `.hero-art{object-fit:cover;object-position:center 44%}`.
- صفحتنا `lib/webgames/bank-top.html` تستخدم **نفس وسم img ونفس CSS حرفياً**.
  لم تُستبدل الصورة ولم تُعدَّل ولم تُنسخ — عند الدمج أبقِ سطر hero-art كما هو
  إن نقلتَ المحتوى إلى bank.html القائمة.

## الملفات ومساراتها عند الدمج (نفس المسارات داخل الريبو)

| ملفنا | يذهب إلى | ملاحظة |
|---|---|---|
| `lib/economy/balance.js` | نفسه | ثوابت التوازن الموحدة |
| `lib/bank/bankCore.js` | نفسه | محرك البنك النقي على global.db |
| `lib/bank/leaderboard.js` | نفسه | صدارة أغنياء/أقوى + نص واتساب + SVG |
| `lib/bank/messages.js` | نفسه | بطاقة/كشف/مساعدة واتساب |
| `modules/bank/bank_ops.js` | نفسه | أوامر: حسابي/إيداع/سحب/تحويل_مون/وديعة/خزنة/قرض/سداد/كشف |
| `modules/bank/top.js` | نفسه | توب/الأغنياء/الأقوى/الصدارة |
| `lib/webgames/bank-top.html` | نفسه | صفحة بنك+صدارة v2 (أو ادمج محتواها في bank.html مع إبقاء hero) |
| `scripts/simulate.mjs` | نفسه | محاكاة التوازن |
| `test/bank.test.mjs` + `test/top-balance.test.mjs` | نفسه | 18 اختباراً |
| `docs/BALANCE.md` | نفسه | توثيق الأرقام |

## ربط مطلوب من المنسّق

1. **تعارض أوامر:** `bank_ops.js` يأخذ قرض/سداد من `modules/bank/loans.js`
   ووديعة من `savings.js` — احذف تسجيل هذين الأمرين من الملفين القديمين
   (أو احذف الملفين إن لم يبقَ لهما دور). `top.js` يأخذ الأغنياء من
   `richlist.js` (احذفه) و«توب» من `modules/group/top.js` الفكاهي —
   إن أراد المالك إبقاء الفكاهي، احذف `"توب"` من قائمة top.js فقط.
   «تحويل» قد يتعارض مع أمر تحويل قائم — أبقِ `تحويل_مون` واحذف المرادف عند الحاجة.
2. **قفل:** الأوامر تستخدم `withLock` من `core/locks.js` (نمط البوت).
   أي استدعاء برمجي آخر لـ bankCore يجب أن يكون داخل قفل أيضاً.
3. **ويب:** أضف في gamesWeb/bankWeb ثلاثة مسارات خلف نفس توكن HMAC الحالي:
   - `GET /api/bank/view` → `accountView(global.db, jid)` بعد `accrueSavingsInterest`
   - `POST /api/bank/op` `{action, amount, days?, idemKey}` → دوال bankCore المقابلة
     (deposit/withdraw/savings_in/vault_lock/loan/repay) داخل withLock
   - `GET /api/top?kind=rich|power` → `buildTop(global.db,{kind,limit:20,me:jid})`
   واخدم `bank-top.html` على `/bank` (أو `/bank-top`) بنفس آلية bank.html.
   الصفحة بلا توكن تعرض حالة فارغة صادقة؛ `?demo=1` للمعاينة المحلية فقط
   (بيانات اختبار موسومة بشريط أحمر — لا تفعّلها في الإنتاج).
4. **توافق بيانات (هجرة آمنة):** الحقول القائمة كما هي (`users[].mon/cookies`،
   `bank.accounts[].balance/savings/log/number/loanId`، `bank.loans[]`).
   الحقول الجديدة (`vault/credit/daily/idem/savingsSince`) تُنشأ عند أول لمسة.
   قروض قديمة بلا `dueAt` تُعامل بلا رسوم تأخير حتى تُسدَّد. لا فقد لأي رصيد.
5. **فائدة الوديعة القديمة:** استبدل `SAVINGS_INTEREST_RATE=0.03` في bankWeb.js
   بـ `savingsDailyInterest()` من balance.js (شرائح، سقف 90/يوم) — أهم إصلاح تضخم.
   حدّث نصوص «ربح 3% يومياً» في portal.js/bank.html.
6. **تفكيك الأسلحة:** اعتمد `WEAPONS.salvageValue` في arsenal.js `salvageWeapon`
   بدل صيغة sellValue القديمة (كانت تتجاوز تكلفة السحب أحياناً).
7. **بطاقة صورة الصدارة (اختياري):** `.توب صورة` يستخدم `lib/svgImage.js`
   إن وُجد `svgToPng` — غير موجود حالياً فيسقط للنص تلقائياً بلا كسر.

## اختبار ومعاينة

```bash
node --test "test/*.test.mjs"   # 18/18
node scripts/simulate.mjs       # أرقام التوازن كاملة
node preview/server.mjs         # معاينة محلية ?demo=1 (بيانات اختبار موسومة)
```
