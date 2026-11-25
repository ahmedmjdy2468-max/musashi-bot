import { IDENTITY, getThemeImage, createAdReplyContext } from "../../core/theme.js";

export default async function before(m, { conn, bot }) {
    if (!global.db?.users?.[m.sender]) return false;
    
    const user = global.db.users[m.sender];
    let xp = user.xp || 0;
    let level = user.level || 0;
    let nameLevel = user.nameLevel || '⛩️ متدرب دوجو';
    
    const levels = [
        { min: 0, max: 99, name: '⛩️ متدرب دوجو' },
        { min: 100, max: 249, name: '🗡️ حامل الخشب' },
        { min: 250, max: 499, name: '⚔️ مبارز مبتدئ' },
        { min: 500, max: 799, name: '🛡️ حارس البوابة' },
        { min: 800, max: 1199, name: '🥷 نينجا الظل' },
        { min: 1200, max: 1699, name: '⚔️ رونين متجول' },
        { min: 1700, max: 2299, name: '🔥 مقاتل الساموراي' },
        { min: 2300, max: 2999, name: '⚡ سياف البرق' },
        { min: 3000, max: 3799, name: '🐉 تلميذ موساشي' },
        { min: 3800, max: 4699, name: '🔱 فارس الكاتانا' },
        { min: 4700, max: 5699, name: '🌸 سيد النصلين' },
        { min: 5700, max: 6799, name: '👹 قاتل الأوني' },
        { min: 6800, max: 7999, name: '🏯 قائد الحصن' },
        { min: 8000, max: 9299, name: '👑 جنرال الحرب' },
        { min: 9300, max: 10699, name: '🐉 تنين كيوتو' },
        { min: 10700, max: 12199, name: '🟣 حكيم الساموراي' },
        { min: 12200, max: 13799, name: '🟡 سيد الهاكي' },
        { min: 13800, max: 15499, name: '⚔️ قديس السيف' },
        { min: 15500, max: 17499, name: '🔱 شوغون الإمبراطورية' },
        { min: 17500, max: 19999, name: '🌌 أسطورة الشرق' },
        { min: 20000, max: Infinity, name: '🔱 الساموراي الأوحد (موساشي)' }
    ];
    
    let newLevel = level;
    let newNameLevel = nameLevel;
    let levelUp = false;
    let oldLevel = level;
    
    for (const lvl of levels) {
        if (xp >= lvl.min && xp <= lvl.max) {
            const currentLevelNum = levels.findIndex(l => l.min === lvl.min);
            if (currentLevelNum !== level) {
                newLevel = currentLevelNum;
                newNameLevel = lvl.name;
                levelUp = true;
                oldLevel = level;
            }
            break;
        }
    }
    
    if (levelUp) {
        user.level = newLevel;
        user.nameLevel = newNameLevel;
        
        const msg = `╭─┈─┈─⟞ ⚔️ ترقية رتبة الساموراي ⟝─┈─┈─╮
┃ 👤 المحارب: @${m.sender.split('@')[0]}
┃ 📈 المستوى السابق: *${oldLevel}*
┃ 🏆 المستوى الجديد: *${newLevel}*
┃ 🏷️ *رتبتك الجديدة:*
┃ ✦ ${newNameLevel} ✦
╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯
> *واصل القتال وشحذ نصلك!*
> *${IDENTITY.signature}*`;
        
        await conn.sendMessage(m.chat, {
            text: msg,
            contextInfo: createAdReplyContext(m.sender, { bot, img: getThemeImage(bot) })
        }, { quoted: global.reply_status || m });
    }
    
    return false;
}
