import { dailyStreakBonus, nextDailyStreak } from "../../core/streak.js";
import { IDENTITY } from "../../core/theme.js";
import { withLock } from "../../core/locks.js";
import { ensureUserRecord, grantReward, formatRewardBadges } from "../../core/samurai.js";

const rewards = {
    daily: { xp: 100, cookies: 150, cooldown: 86400000, name: '☀️ يومي', icon: '🌅', border: '☀️' },
    weekly: { xp: 400, cookies: 650, cooldown: 604800000, name: '📆 اسبوعي', icon: '🗓️', border: '📅' },
    monthly: { xp: 1500, cookies: 2200, cooldown: 2592000000, name: '🌙 شهري', icon: '🌟', border: '🌙' }
};

const getTimeRemaining = (lastClaim, cooldown) => {
    const now = Date.now();
    const diff = lastClaim + cooldown - now;
    if (diff <= 0) return null;
    const hours = Math.floor(diff / 3600000);
    const minutes = Math.floor((diff % 3600000) / 60000);
    const seconds = Math.floor((diff % 60000) / 1000);
    return { hours, minutes, seconds };
};

const formatTime = (time) => {
    if (!time) return '';
    const parts = [];
    if (time.hours > 0) parts.push(`${time.hours} ساعة`);
    if (time.minutes > 0) parts.push(`${time.minutes} دقيقة`);
    if (time.seconds > 0) parts.push(`${time.seconds} ثانية`);
    return parts.join(' و ');
};

const handler = async (m, { conn, command }) => {
    const type = command === 'يومي' ? 'daily' : command === 'اسبوعي' ? 'weekly' : 'monthly';
    const reward = rewards[type];

    const { locked, result } = await withLock(`gift:${type}:${m.sender}`, () => {
        const user = ensureUserRecord(m.sender);
        if (!user) return { ok: false, error: "*❌ تعذّر تحديد حسابك*" };
        if (!user.time) user.time = {};

        const lastClaim = user.time[type];
        const now = Date.now();

        if (lastClaim && (now - lastClaim) < reward.cooldown) {
            const remaining = getTimeRemaining(lastClaim, reward.cooldown);
            const timeLeft = formatTime(remaining);
            return { ok: false, error: `*❌ انتظـر ${timeLeft} لاستلام الهدية ${reward.name}*` };
        }

        let streak = user.dailyStreak || 0;
        let bonus = { xp: 0, cookies: 0 };
        if (type === "daily") {
            streak = nextDailyStreak(lastClaim, streak, now);
            bonus = dailyStreakBonus(streak);
            user.dailyStreak = streak;
        }

        user.time[type] = now;
        const grant = grantReward(m.sender, {
            xp: reward.xp + bonus.xp,
            cookies: reward.cookies + bonus.cookies,
            source: `gift:${type}`,
            bypassCap: true,
            bypassCookieCap: true,
            eventId: `gift:${type}:${m.sender}:${now}`,
            now,
        });

        return { ok: true, streak, bonus, grant };
    });

    if (locked) {
        await m.reply("⏳ جاري تسليم هديتك، انتظر لحظة.");
        return;
    }
    if (!result.ok) {
        await m.reply(result.error);
        return;
    }

    const { streak, bonus, grant } = result;
    const badges = formatRewardBadges(grant);
    const profilePic = await conn.profilePictureUrl(m.sender, 'image').catch(() => 'https://s4.anilist.co/file/anilistcdn/character/large/b6194-HOyr8E7FCFHJ.png');
    
    const msg = `╭─┈─┈─┈─⟞${reward.border}⟝─┈─┈─┈─╮
┃ *🎁 هـديـة ${reward.name} 🎁*
╰─┈─┈─┈─⟞${reward.border}⟝─┈─┈─┈─╯

┃ @${m.sender.split('@')[0]}
┃ ✨ حصلت على:${badges}
┃ 🎉 +${grant.xpAdded} نقطة خبرة
┃ 🍪 +${grant.cookiesAdded} كوكيز
${type === "daily" ? `┃ 🔥 سلسلة يومية: ${streak} يوم${bonus.xp ? `\n┃ 🏆 مكافأة الأسبوع (مشمولة): +${bonus.xp} XP و +${bonus.cookies} كوكيز` : ""}` : ""}

╭─┈─┈─┈─⟞${reward.border}⟝─┈─┈─┈─╮
┃ *تـسـتـقـبـل هـديـتك الـقـادمـة بـعـد* 🚀
╰─┈─┈─┈─⟞✨⟝─┈─┈─┈─╯
> *${IDENTITY.signature}*`;

    global.db?.touch?.();
    await conn.sendMessage(m.chat, {
        image: { url: profilePic },
        caption: msg,
        mentions: [m.sender],
    }, { quoted: m }).catch(() => m.reply(msg));
};

handler.usage = ["يومي", "اسبوعي", "شهري"];
handler.category = "bank";
handler.command = ["يومي", "اسبوعي", "شهري"];


handler.desc = "استلام المكافأة اليومية";
export default handler;