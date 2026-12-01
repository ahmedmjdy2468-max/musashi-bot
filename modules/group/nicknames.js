import { IDENTITY } from "../../core/theme.js";
import { getLinkedReceptionMembers, getReceptionPrimaryGroupJid } from "../../core/groupNicknames.js";
import { getScopedGroup, resolveBotScope } from "../../core/botScope.js";

const handler = async (m, { conn, bot }) => {
    const isSub = resolveBotScope(bot).isSubBot;
    const group = getScopedGroup(m.chat, bot, { create: false }) || {};
    const data = { ...(group.nicknames || {}) };
    const reception = group.receptionRegistrations || {};
    for (const [jid, record] of Object.entries(reception)) {
        if (record?.nickname) data[jid] = record.nickname;
    }
    for (const [jid, record] of Object.entries(group.receptionMembers || {})) {
        if (record?.nickname && !data[jid]) data[jid] = record.nickname;
    }
    for (const [jid, record] of Object.entries(getLinkedReceptionMembers(getReceptionPrimaryGroupJid(m.chat, bot) || m.chat, bot))) if (record?.nickname) data[jid] = record;
    if (!isSub && global.db?.settings?.receptionMainGroupJid === m.chat) for (const [jid, record] of Object.entries(global.db.settings.receptionMembers || {})) if (record?.nickname) data[jid] = record;
    if (Object.keys(data).length === 0) return m.reply('📭 لا توجد ألقاب مسجلة في هذه المجموعة');
    
    let list = `╭─┈─┈─⟞ 🎭 الألقاب المسجلة ⟝─┈─┈─╮\n`;
    let index = 1;
    for (let [jid, value] of Object.entries(data)) {
        const nick = typeof value === "string" ? value : value?.nickname;
        if (!nick) continue;
        list += `┃ ${index}. ⚔️ @${jid.split('@')[0]} ⇦ *⟦ ${nick} ⟧*\n`;
        index++;
    }
    list += `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯\n> *${IDENTITY.signature}*`;
    
    await conn.sendMessage(m.chat, { text: list, mentions: Object.keys(data) });
};

handler.command = ["الألقاب", "الالقاب"];
handler.usage = ["الألقاب"];
handler.category = "nicknames";
handler.group = true;
export default handler;
