'use strict';
/*
 * المرحلة ب — المستويات والرتب والستريك: حساب خادمي صرف.
 * السيرفر مرجع كل رقم: ساعات القراءة تأتي فقط من نبضات جلسات
 * قراءة خادمية (انظر app.js)، ولا يقبل السيرفر أي مجموع مرسَل
 * من الواجهة. هذه الوحدة دوال نقية قابلة للاختبار بلا قاعدة.
 *
 * سلّم الرتب (بعتبات ساعات قراءة خادمية متراكمة):
 *   NOOB: 0h · F: 2h · E: 10h · D: 25h · C: 50h · B: 100h
 *   A: 200h · S: 350h · SS: 600h · SSS: 1000h
 * المستوى: المستوى n يتطلب (n-1)^2 ساعة (Lv1=0h، Lv2=1h،
 * Lv3=4h، Lv4=9h، Lv5=16h...) فيتباطأ التقدم كلما ارتفع.
 * الشارة المعروضة: "<rank> · Lv<level>" مثل "F · Lv3".
 *
 * الستريك: أيام قراءة فعلية متتالية (يوم فيه زمن مُحتسب خادميًا
 * > 0) تنتهي اليوم أو أمس. حدود اليوم بتوقيت UTC افتراضيًا،
 * ويمكن إزاحتها بمتغير READING_TZ_OFFSET_MIN (دقائق شرق UTC؛
 * مثال السعودية/الخليج: 180). كل الطوابع من ساعة السيرفر.
 */
const RANK_LADDER = [
  { rank: 'NOOB', hours: 0 },
  { rank: 'F', hours: 2 },
  { rank: 'E', hours: 10 },
  { rank: 'D', hours: 25 },
  { rank: 'C', hours: 50 },
  { rank: 'B', hours: 100 },
  { rank: 'A', hours: 200 },
  { rank: 'S', hours: 350 },
  { rank: 'SS', hours: 600 },
  { rank: 'SSS', hours: 1000 },
];

/* مفتاح يوم YYYY-MM-DD لطابع ms مع إزاحة توقيت ثابتة بالدقائق */
function dayKeyAt(ts, offsetMin) {
  const shifted = new Date(ts + (Number(offsetMin) || 0) * 60000);
  return shifted.toISOString().slice(0, 10);
}
/* بداية اليوم (ms) الذي يحتوي ts، بنفس الإزاحة */
function dayStartAt(ts, offsetMin) {
  const off = (Number(offsetMin) || 0) * 60000;
  const shifted = new Date(ts + off);
  shifted.setUTCHours(0, 0, 0, 0);
  return shifted.getTime() - off;
}

/*
 * ستريك من مجموعة مفاتيح أيام قراءة فعلية: أيام متتالية تنتهي
 * اليوم أو أمس (بتوقيت الإزاحة). يوم بلا قراءة يكسر السلسلة.
 */
function streakFromDays(daySet, atTs, offsetMin) {
  const DAY = 86400000;
  let cursor = dayStartAt(atTs, offsetMin) + 12 * 3600000; /* منتصف اليوم */
  if (!daySet.has(dayKeyAt(cursor, offsetMin))) cursor -= DAY;
  let streak = 0;
  while (daySet.has(dayKeyAt(cursor, offsetMin))) {
    streak++;
    cursor -= DAY;
  }
  return streak;
}

/* مستوى/رتبة/تقدم من ثواني قراءة خادمية متراكمة */
function levelInfo(readSeconds) {
  const seconds = Math.max(0, Math.floor(Number(readSeconds) || 0));
  const hours = seconds / 3600;
  const level = Math.floor(Math.sqrt(hours)) + 1;
  const levelStartSec = Math.pow(level - 1, 2) * 3600;
  const nextLevelAtSec = Math.pow(level, 2) * 3600;
  const levelPct = nextLevelAtSec > levelStartSec
    ? Math.min(100, Math.max(0, Math.round(
        (seconds - levelStartSec) / (nextLevelAtSec - levelStartSec) * 100)))
    : 0;
  let idx = 0;
  for (let i = 0; i < RANK_LADDER.length; i++) {
    if (hours >= RANK_LADDER[i].hours) idx = i;
  }
  const current = RANK_LADDER[idx];
  const next = RANK_LADDER[idx + 1] || null;
  const rankStartSec = current.hours * 3600;
  const nextRankAtSec = next ? next.hours * 3600 : null;
  const rankPct = next
    ? Math.min(100, Math.max(0, Math.round(
        (seconds - rankStartSec) / (nextRankAtSec - rankStartSec) * 100)))
    : 100;
  return {
    level,
    rank: current.rank,
    badge: current.rank + ' · Lv' + level,
    readSeconds: seconds,
    readHours: Math.round(hours * 100) / 100,
    levelStartSeconds: levelStartSec,
    nextLevelAtSeconds: nextLevelAtSec,
    secondsToNextLevel: Math.max(0, nextLevelAtSec - seconds),
    levelProgressPct: levelPct,
    nextRank: next ? next.rank : null,
    nextRankAtSeconds: nextRankAtSec,
    secondsToNextRank: next ? Math.max(0, nextRankAtSec - seconds) : null,
    rankProgressPct: rankPct,
  };
}

module.exports = { RANK_LADDER, dayKeyAt, dayStartAt, streakFromDays, levelInfo };
