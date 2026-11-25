import { IDENTITY, createAdReplyContext } from "../../core/theme.js";

const handler = async (m, { conn, bot, command, text }) => {
    if (!global.db?.users?.[m.sender]) {
        global.db.users[m.sender] = {};
    }
    
    const user = global.db.users[m.sender];
    
    if (command === "تسجيل") {
        if (!text) {
            return m.reply(`*📝 طريقة التسجيل في سجل المحاربين:*\n\n.تسجيل الاسم|العمر\n\nمثال:\n.تسجيل أحمد|22`);
        }
        
        const [name, age] = text.split('|').map(s => s?.trim());
        
        if (!name || !age) {
            return m.reply(`*❌ خطأ:* يجب كتابة الاسم والعمر مفصولين بـ |\n\nمثال:\n.تسجيل أحمد|22`);
        }
        
        if (isNaN(age) || age < 5 || age > 80) {
            return m.reply(`*❌ خطأ:* العمر يجب أن يكون رقماً صحيحاً بين 5 و 80`);
        }
        
        user.name = name;
        user.age = parseInt(age, 10);
        
        const profilePic = await conn.profilePictureUrl?.(m.sender, 'image')?.catch(() => IDENTITY.images[0]) || IDENTITY.images[0];
        
        const msg = `╭─┈─┈─⟞ 📝 سجل المحاربين ⟝─┈─┈─╮
┃ *✅ تـم الـتـسـجـيـل بـنـجـاح*
╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯

┃ 👤 المحارب: @${m.sender.split('@')[0]}
┃ 🏷️ *الاسم:* ${name}
┃ 📅 *العمر:* ${age} سنة

╭─┈─┈─⟞ 🔱 ⟝─┈─┈─╮
┃ *أهلاً بك في عالم ${IDENTITY.shortName}* ⚔️
╰─┈─┈─⟞ 🟡 ⟝─┈─┈─╯
> *${IDENTITY.signature}*`;

        await conn.sendMessage(m.chat, {
            image: { url: profilePic },
            caption: msg,
            contextInfo: createAdReplyContext(m.sender, { bot, img: profilePic })
        }, { quoted: global.reply_status || m });
    }
    
    else if (command === "حذف_تسجيلي") {
        if (!user.name && !user.age) {
            return m.reply(`*❌ ليس لديك تسجيل لحذفه*\n\nاكتب .تسجيل الاسم|العمر للتسجيل`);
        }
        
        delete user.name;
        delete user.age;
        
        const profilePic = await conn.profilePictureUrl?.(m.sender, 'image')?.catch(() => IDENTITY.images[0]) || IDENTITY.images[0];
        
        const msg = `╭─┈─┈─⟞ 🗑️ حذف التسجيل ⟝─┈─┈─╮
┃ *✅ تـم حـذف بـيـانـات الـتـسـجـيـل*
╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯

┃ 👤 @${m.sender.split('@')[0]}
┃ 🏷️ تم حذف بياناتك بنجاح، يمكنك التسجيل مجدداً في أي وقت.
> *${IDENTITY.signature}*`;

        await conn.sendMessage(m.chat, {
            image: { url: profilePic },
            caption: msg,
            contextInfo: createAdReplyContext(m.sender, { bot, img: profilePic })
        }, { quoted: global.reply_status || m });
    }
};

handler.usage = ["تسجيل", "حذف_تسجيلي"];
handler.category = "bank";
handler.command = ["تسجيل", "حذف_تسجيلي"];

export default handler;
