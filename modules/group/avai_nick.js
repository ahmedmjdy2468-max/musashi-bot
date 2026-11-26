import { isAnimeCharacterName } from "../../lib/animeNames.js";
import { getLinkedReceptionMembers, getReceptionPrimaryGroupJid } from "../../core/groupNicknames.js";
import { getScopedGroup, resolveBotScope } from "../../core/botScope.js";

const handler = async (m, { text, bot }) => {
    const nickname = String(text || "").trim();
    if (!nickname) return m.reply('✏️ اكتب اللقب: .متوفر لقب');
    const check = await isAnimeCharacterName(nickname);
    if (!check.verified) {
        return m.reply(check.rateLimited || check.apiError
            ? '⚠️ تعذر التحقق من لقب الأنمي حالياً. حاول مرة أخرى لاحقاً.'
            : '❌ لا يُقبل إلا اسم شخصية أنمي موثقة.');
    }
    const isSub = resolveBotScope(bot).isSubBot;
    const group = getScopedGroup(m.chat, bot, { create: false }) || {};
    const normalize = (value) => String(value || "").trim().toLocaleLowerCase();
    const exists = [
        ...Object.values(group.nicknames || {}).map((value) => typeof value === "string" ? value : value?.nickname),
        ...Object.values(group.receptionRegistrations || {}).map((record) => record?.nickname),
        ...Object.values(group.receptionMembers || {}).map((record) => record?.nickname),
        ...Object.values(group.receptionPending || {}).map((record) => record?.nickname),
        ...Object.values(getLinkedReceptionMembers(getReceptionPrimaryGroupJid(m.chat, bot) || m.chat, bot)).map((record) => record?.nickname),
        ...(!isSub && global.db?.settings?.receptionMainGroupJid === m.chat ? Object.values(global.db?.settings?.receptionMembers || {}).map((record) => record?.nickname) : []),
    ].some((value) => normalize(value) === normalize(nickname));
    return m.reply(exists ? `🍂 اللقب "${nickname}" محجوز بالفعل في هذه المجموعة` : `✅ اللقب "${nickname}" متاح في هذه المجموعة`);
};

handler.command = ["متوفر"];
handler.group = true;
handler.usage = ["متوفر <لقب أنمي>"];
handler.category = "nicknames";
handler.admin = true;
handler.desc = "يتحقق من أن الاسم شخصية أنمي موثقة، ثم يفحص توفره في المجموعة.";
export default handler;
