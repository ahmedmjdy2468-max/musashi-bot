import { logAdminAction } from "../../core/auditLog.js";
import { findRecordByAliases } from "../../core/identity.js";
import { getLinkedReceptionMembers, getReceptionPrimaryGroupJid } from "../../core/groupNicknames.js";
import { grantReceptionCharacter } from "../../core/gacha.js";
import { getScopedGroup } from "../../core/botScope.js";

const handler = async (m, { conn, text, command, bot }) => {
    if (!m.isGroup) return m.reply("تسجيل الألقاب اليدوي يعمل داخل المجموعات فقط.");
    if (!(m.isAdmin || m.isOwner)) return m.reply("تسجيل الألقاب يدوياً متاح لمشرفي المجموعة فقط.");
    const rawMention = m.mentionedJid?.[0];
    const mentioned = rawMention && typeof m.lid2jid === "function" ? await m.lid2jid(rawMention) : rawMention;
    if (!mentioned) return m.reply('🎯 قم بمنشن الشخص: .لقب @user اللقب');
    
    const parts = String(text || "").trim().split(/\s+/).filter(Boolean);
    const parsedFirst = String(parts[0] || "").replace(/^[.!/]+/u, "");
    const expectedCommand = String(command || "لقب").replace(/^[.!/]+/u, "");
    if (parsedFirst === expectedCommand || parsedFirst === "لقب") parts.shift();
    const nickname = parts.filter((part) => !/^@\d+$/u.test(part)).join(" ").trim();
    
    if (!nickname) return m.reply('✏️ اكتب اللقب بعد المنشن: .لقب @user لقبك');
    if (nickname.length < 2 || nickname.length > 32) return m.reply('⚠️ يجب أن يكون اللقب من حرفين إلى 32 حرفاً.');

    const g = getScopedGroup(m.chat, bot, { create: true }) || {};
    const nicknames = { ...(g.nicknames || {}) };
    
    const normalize = (value) => String(value || "").trim().toLocaleLowerCase();
    const existingNick = Object.entries(nicknames).find(([jid, nick]) =>
        normalize(typeof nick === "string" ? nick : nick?.nickname) === normalize(nickname) && jid !== mentioned
    );
    const registeredNick = Object.entries(g.receptionRegistrations || {}).find(([jid, record]) =>
        normalize(record?.nickname) === normalize(nickname) && jid !== mentioned
    ) || Object.entries(g.receptionMembers || {}).find(([jid, record]) =>
        normalize(record?.nickname) === normalize(nickname) && jid !== mentioned
    );
    const pendingNick = Object.values(g.receptionPending || {}).find((record) =>
        record?.userJid !== mentioned && normalize(record?.nickname) === normalize(nickname)
    );
    const pairedPrimary = getReceptionPrimaryGroupJid(m.chat, bot);
    const linkedGroup = pairedPrimary ? (getScopedGroup(pairedPrimary, bot, { create: true }) || g) : g;
    const centralMembers = { ...getLinkedReceptionMembers(m.chat, bot), ...(linkedGroup.linkedReceptionMembers || {}) };
    const targetCentralRecord = findRecordByAliases(centralMembers, mentioned)
        || findRecordByAliases(g.receptionRegistrations || {}, mentioned, m.chat);
    const centralNick = Object.entries(centralMembers).find(([jid, record]) =>
        jid !== mentioned && record !== targetCentralRecord && normalize(record?.nickname) === normalize(nickname)
    );
    
    if (existingNick || registeredNick || pendingNick || centralNick) return m.reply(`⚠️ اللقب "${nickname}" محجوز لعضو آخر في هذه المجموعة`);
    
    nicknames[mentioned] = {
        nickname,
        verification: "admin_manual",
        verifiedBy: m.sender || null,
        verifiedAt: Date.now(),
    };
    g.nicknames = nicknames;
    if (targetCentralRecord) {
        const centralEntry = Object.entries(centralMembers).find(([, record]) => record === targetCentralRecord);
        if (centralEntry) {
            centralMembers[centralEntry[0]] = {
                ...targetCentralRecord,
                nickname,
                manuallyUpdatedBy: m.sender || null,
                manuallyUpdatedAt: Date.now(),
            };
            const linkedKey = centralEntry?.[0] || mentioned;
            linkedGroup.linkedReceptionMembers = { ...(linkedGroup.linkedReceptionMembers || {}), [linkedKey]: {
                ...targetCentralRecord,
                userJid: targetCentralRecord.userJid || mentioned,
                receptionGroupJid: targetCentralRecord.receptionGroupJid || m.chat,
                sourceReceptionGroupJid: targetCentralRecord.sourceReceptionGroupJid || m.chat,
                sourceReceptionGroups: [...new Set([...(targetCentralRecord.sourceReceptionGroups || []), m.chat])],
                nickname,
                manuallyUpdatedBy: m.sender || null,
                manuallyUpdatedAt: Date.now(),
            } };
        }
    }
    try {
        grantReceptionCharacter(mentioned, { nickname, animeTitle: "لقب المجموعة الرسمي" });
    } catch {}
    global.db.flushSync?.();
    logAdminAction(m.sender, "set_anime_nickname_manually", mentioned, { nickname, verification: "admin_manual" }, m.chat);

    await conn.sendMessage(m.chat, {
        text: `✅ تم تسجيل لقب "*${nickname}*" للمحارب @${mentioned.split('@')[0]} (اعتماد يدوي على مسؤولية المشرف)\n🎴 وتم ربط شخصية البداية الخاصة باللقب تلقائياً في *.شخصياتي* و *.بروفايل*.`,
        mentions: [mentioned]
    });
};

handler.command = ["لقب"];
handler.usage = ["لقب @عضو <لقب أنمي>"];
handler.category = "nicknames";
handler.admin = true;
handler.group = true;
handler.desc = "يسجل المشرف يدوياً لقب شخصية أنمي لعضو في هذه المجموعة، مع تسجيل من اعتمده.";
export default handler;
