import { currentDailyStreak, DAILY_STREAK_MILESTONE } from "../../core/streak.js";

const formatDuration = (milliseconds) => {
    const totalMinutes = Math.ceil(milliseconds / 60000);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return hours > 0 ? `${hours} ساعة و ${minutes} دقيقة` : `${minutes} دقيقة`;
};

const handler = async (m) => {
    const user = global.db?.users[m.sender] || {};
    const streak = currentDailyStreak(user.time?.daily, user.dailyStreak);
    const nextMilestone = Math.floor(streak / DAILY_STREAK_MILESTONE) * DAILY_STREAK_MILESTONE + DAILY_STREAK_MILESTONE;
    const remaining = user.time?.daily
        ? Math.max(0, user.time.daily + 24 * 60 * 60 * 1000 - Date.now())
        : 0;

    const claimMessage = remaining > 0
        ? `تقدر تستلم الهدية اليومية بعد ${formatDuration(remaining)}.`
        : "تقدر تبدأ أو تكمل سلسلتك الآن بكتابة .يومي.";

    await m.reply(`🔥 *سلسلتك اليومية: ${streak} يوم*\n\n🎁 المكافأة الكبيرة كل ${DAILY_STREAK_MILESTONE} أيام متتالية: +250 XP و +15 كوكيز.\n🏁 هدفك القادم: ${nextMilestone} يوم.\n\n${claimMessage}`);
};

handler.usage = ["سلسلة"];
handler.category = "bank";
handler.command = ["سلسلة"];


handler.desc = "عرض سلسلة تسجيل الدخول";
export default handler;
