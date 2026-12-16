# دمج conn-perf في musashi-bot (فوق PR #27) — حدود وربط مطلوب

الملفات تُنسخ كما هي: `core/connPerf.js`، `lib/stickerFast.js`،
`test/connPerf.test.js`، `docs/CONN_PERF.md`. لا تبعيات جديدة، ولا هجرة
بيانات، ولا مساس بالجلسات. الربط التالي هو الحد الأدنى؛ meowsab مضغوط،
لذا الأفضل الربط من الخارج (index/sub) وترك تعديل داخله لخطوة لاحقة
بمصدره غير المضغوط إن توفر.

## 1) الرئيسي — `index.js` (حول `bindWhatsAppEvents` و`client.start`)
```js
import { ReconnectSupervisor, TimerRegistry } from "./core/connPerf.js";
const timers = new TimerRegistry();
const supervisor = new ReconnectSupervisor({
  connect: async () => { await client.start(true); bindWhatsAppEvents(); },
  onFatal: (cls) => logError("CONN", `fatal ${cls.reason} — يلزم إعادة ربط يدوياً`),
});
// داخل bindWhatsAppEvents: استبدل معالج connection.update الحالي بـ:
sock.ev.on("connection.update", ({ connection, lastDisconnect }) => {
  if (connection === "open") { supervisor.notifyOpen(); bindWhatsAppEvents(); }
  if (connection === "close") supervisor.notifyClose(lastDisconnect?.error);
});
// حضور بمفتاح واحد يستبدل نفسه (بدل setInterval داخل meowsab إن أمكن تعطيله):
timers.every("presence", 25_000, () => client.sock?.user &&
  client.sock.sendPresenceUpdate("available").catch(() => {}));
global.musashiMetrics.getConnectionHealth = () => supervisor.health();
```
شرط نجاح: `bindWhatsAppEvents` يجب أن تكون idempotent (هي كذلك جزئياً
بأعلام `__musashi*` على `sock.ev` — sock جديد = أعلام جديدة = ربط جديد،
وهذا المطلوب) وأن تُستدعى عند كل `open`. وسweepers: أضف مفتاح sock
للمفتاح الحالي أو أوقف ثم ابدأ عند كل open حتى لا تعمل على sock ميت
(`core/antiBot.js:924`، `core/trustedAdmins.js:752`).

داخل meowsab لاحقاً (يحتاج مصدراً): تهيئة `recMgr` فعلياً أو حذفها،
إلغاء interval الحضور عند cleanup، كاش `fetchLatestBaileysVersion`
مع fallback، `msgRetryCounterCache` و`cachedGroupMetadata` بكاش محدود،
و`shouldIgnoreJid` + `emitOwnEvents:false` للرئيسي كالفرعي.

## 2) الفرعية — `sub.js` + `modules/subs/sub.js` + `web/server/adapters/real.js`
```js
import { SubBotGovernor } from "./core/connPerf.js";
export const governor = new SubBotGovernor({
  maxTotal: Number(process.env.MAX_SUB_BOTS || 20),
  rssLimitBytes: Number(process.env.SUB_RSS_LIMIT_MB || 0) * 1024 * 1024,
});
// قبل أي SubBots.add(phone) في الأمر والويب معاً (نقطة واحدة تمنع التجاوز والسباق):
const verdict = governor.admit({ phone, ownerId, blacklist: getSubBlacklist() });
if (!verdict.ok) return reply(`⛔ ${verdict.code}`);
const uid = await global.subBots.add(phone);
governor.register(uid, { phone, ownerId });
// أحداث: ready→setState(uid,"open") · close→setState(uid,"disconnected")
//        badSession→setState(uid,"fatal") + إشعار (بلا حذف جلسة)
// حصاد دوري كل 5د: for (const r of governor.reapCandidates()) stop/quarantine فقط
```
داخل meowsab لاحقاً: استخدام مجموعة `Ga` فعلياً مع `classifyDisconnect`
وjitter وحد محاولات، واستبدال `nuke()` (حذف جلسة) بعزل، وسقف عدد داخل
`add()` نفسه، وعدم حذف إعداد بوت عند خطأ `load()` عابر.

## 3) الملصقات — `core/utils.js` و`lib/stickerApi.js`
```js
import { StickerPipeline, waStickerConverter, fetchWithLimit } from "./lib/stickerFast.js";
const stickers = new StickerPipeline({ convert: waStickerConverter() });
export const createSticker = (buffer, o = {}) =>
  stickers.make(buffer, { pack: o.pack, author: o.author });
// stickerApi.loadMedia: استبدل fetch+arrayBuffer بـ fetchWithLimit(url)
```
ملصقات الصوت (`lib/soundSticker.js`) تمر عبر نفس سقف التزامن:
لفّ `videoToSoundStickerParts` بطابور `mediaQueue` القائم أو ببوابة
`StickerPipeline`، وحوّل ffmpeg إلى `execFile` بلا shell.

## 4) RAM
- استبدل كاشات Map المفتوحة تدريجياً بـ`BoundedLru` (ابدأ بكاش LevelDB
  داخل meowsab وكاشات `lib/aiMemory.js`/`core/theme.js` thumbnails).
- UltraDB: `JSON.stringify(data)` بلا مسافات + كتابة غير متزامنة؛
  لاحقاً تقسيم/‏SQLite إن كبرت DB.
- احذف أحد استدعاءي `startWeb` المكررين (`index.js`/`sub.js`).
- قِس قبل/بعد بأمر رام + `memorySnapshot()` و`supervisor.health()`.

## ما يبقى (أولويات صادقة بعد هذا الدمج)
1. مصدر meowsab غير المضغوط أو استبداله بطبقة مفتوحة — أكبر عائق صيانة.
2. UltraDB متزامن كامل عند كل حفظ (تجميد + ذاكرة) — يحتاج هجرة حذرة.
3. كود اقتران فرعي ثابت افتراضي — إلزام `.env` عشوائي.
4. `getMessage` فارغ يكسر إعادة الإرسال؛ كاش رسائل محدود مطلوب.
5. توحيد rate-limit وطابور وسائط فعلياً (مثبتة وغير مستخدمة عالمياً).
6. اختبار حي على الاستضافة: انقطاع شبكة، 440، إعادة ربط، 20 فرعياً،
   وقياس RSS قبل/بعد — لم يُجرَ هنا (لا تشغيل لكود المستودع).
