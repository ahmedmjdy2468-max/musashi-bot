import { IDENTITY, createAdReplyContext, getThemeImage } from "../../core/theme.js";
import { card, progressBar, rankTitle } from "../../core/style.js";
import { renderProfileCard } from "../../core/design/cards.js";
import { assertFeatureOrReply } from "../../core/features.js";
import { getGroupNickname } from "../../core/groupNicknames.js";
import { getSamuraiProfile } from "../../core/samurai.js";
import { getWarningCount } from "../../core/warningSystem.js";
import { getUserGameSummary, GAME_NAMES } from "../../core/gamestats.js";
import { getLoanStatus } from "./loans.js";
import { JOBS } from "./jobs.js";
import { ensureAccount } from "../../lib/bank/bankCore.js";

function formatRegistrationDate(ts) {
    if (!ts) return "اليوم";
    try {
        return new Date(ts).toLocaleDateString("ar-EG", {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
        });
    } catch {
        return new Date(ts).toISOString().slice(0, 10);
    }
}

async function handler(m, { conn, bot }) {
    const gate = assertFeatureOrReply("profile", m);
    if (gate !== true) return m.reply(gate);

    const target = m.mentionedJid?.[0] || m.quoted?.sender || m.sender;
    const user = global.db?.users?.[target] || {};
    const sam = getSamuraiProfile(target);

    const xp = sam.xp;
    const level = sam.level;
    const nameLevel = sam.rankName || rankTitle(level);
    const nextLevelXp = sam.nextXp || 100;
    const cookies = sam.cookies;
    const isGroupChat = Boolean(m.isGroup || String(m.chat || "").endsWith("@g.us"));
    const groupWarnings = isGroupChat ? getWarningCount(m.chat, target) : 0;
    const warnings = Math.max(Number(user.warnings || 0), groupWarnings);
    const banned = user.banned || false;
    const premium = user.premium || false;
    const registeredName = user.name || sam.displayName || "غير مسجل";
    const age = user.age || "غير مسجل";
    const groupNickname = isGroupChat ? getGroupNickname(m.chat, target)?.nickname || "" : "";
    const displayNickname = groupNickname || (user.name ? user.name : "");
    const registeredDate = formatRegistrationDate(sam.registeredAt || user.registeredAt);

    const rawName = target === m.sender
        ? (m.pushName || user.name || "")
        : (user.name || user.samurai?.displayName || "");
    const pushName = rawName && !/^[+\d][\d\s\-()•]*$/.test(String(rawName).trim()) ? rawName : "محارب";
    const bankId = ensureAccount(global.db, target)?.bankId || "—";

    const xpProgress = nextLevelXp > 0 ? Math.min(100, Math.floor((xp / nextLevelXp) * 100)) : 100;
    const status = banned ? "🚫 محظور" : premium ? "👑 نخبة الساموراي" : "🟢 محارب نشط";

    const xpRemaining = Math.max(0, Number(nextLevelXp) - xp);
    const job = JOBS.find((j) => j.id === user.job) || null;
    const loan = getLoanStatus(target);
    const gameSummary = getUserGameSummary(m.chat, target);
    const gameWins = gameSummary.reduce((sum, g) => sum + g.wins, 0);
    const gamePlays = gameSummary.reduce((sum, g) => sum + g.plays, 0);
    const topGame = gameSummary[0] || null;

    let profilePic;
    try {
        profilePic = await conn.profilePictureUrl?.(target, "image");
    } catch {
        profilePic = null;
    }

    const msg = card({
        title: `بطاقة المحارب — ${pushName}`,
        icon: "🪪",
        accent: "🟡",
        lines: [
            `🪪 Bank ID: ${bankId}`,
            `🏷️ الاسم: *${pushName}*`,
            groupNickname ? `🎭 لقب المجموعة: *${groupNickname}*` : null,
            `📝 الاسم المسجل: *${registeredName}*`,
            `📅 العمر: ${age}`,
            `⛩️ الرتبة: *${nameLevel}*`,
            `📊 المستوى: *${level}*`,
            `⭐ XP: ${xp} / ${nextLevelXp}`,
            `⏳ المتبقي للترقية: *${xpRemaining}* XP`,
            `📈 ${progressBar(xpProgress)}`,
            `🏯 العشيرة: *${sam.clanName}*`,
            `🎴 الشخصية المفضلة: *${sam.favoriteCharacter}*`,
            `⚔️ انتصارات المبارزات: *${sam.wins}* (خسائر: ${sam.losses})`,
            `🏅 الإنجازات المفتوحة: *${sam.achievementsCount}*`,
            `🪙 المون: *${cookies}*`,
            job
                ? `💼 الوظيفة: *${job.icon} ${job.name}* — 🪙 ${job.salary}/يوم`
                : `💼 الوظيفة: غير معيَّنة (اكتب *${m.prefix || "."}وظائف*)`,
            loan.active
                ? `🏦 القرض: دين متبقٍ *${loan.debt}* مون (اكتب *${m.prefix || "."}سداد الكل*)`
                : `🏦 القرض: لا يوجد — سجلك نظيف`,
            gamePlays > 0
                ? `🎮 ألعاب هذه المحادثة: 🏆 *${gameWins}* فوز من ${gamePlays} جولة${topGame ? ` (الأفضل: ${GAME_NAMES[topGame.game] || topGame.game})` : ""}`
                : `🎮 ألعاب هذه المحادثة: لم تلعب هنا بعد`,
            `📆 تاريخ التسجيل: ${registeredDate}`,
            `⚠️ التحذيرات: ${warnings}`,
            `🛡️ الحالة: ${status}`,
        ].filter(Boolean),
    });

    const img = getThemeImage(bot);
    try {
        const png = await renderProfileCard({
            name: pushName,
            rank: nameLevel,
            level,
            xp,
            nextXp: nextLevelXp,
            cookies,
            warnings,
            nickname: displayNickname,
            status,
            avatar: profilePic || img,
            clanName: sam.clanName,
            favoriteCharacter: sam.favoriteCharacter,
            wins: sam.wins,
            achievementsCount: sam.achievementsCount,
            registeredDate,
        });
        if (png) {
            await conn.sendMessage(
                m.chat,
                {
                    image: png,
                    caption: msg,
                    mentions: [target],
                    contextInfo: createAdReplyContext(target, { bot, img }),
                },
                { quoted: m }
            );
            return;
        }
        if (profilePic) {
            await conn.sendMessage(
                m.chat,
                {
                    image: { url: profilePic },
                    caption: msg,
                    mentions: [target],
                    contextInfo: createAdReplyContext(target, { bot, img }),
                },
                { quoted: m }
            );
            return;
        }
    } catch {}
    await conn.sendMessage(
        m.chat,
        { text: msg, mentions: [target], contextInfo: createAdReplyContext(target, { bot, img }) },
        { quoted: m }
    );
}

handler.usage = ["بروفايل", "بطاقتي"];
handler.category = "bank";
handler.command = ["بروفايل", "بطاقتي"];
handler.desc = "عرض بطاقة المحارب الاحترافية الشاملة (العشيرة، الشخصية المفضلة، الانتصارات، الإنجازات، وتاريخ التسجيل)";

export default handler;
