import { consumeShieldIfAvailable } from "../../core/shop.js";
import { ensureUserRecord, syncUserRank } from "../../core/samurai.js";
import { withLock } from "../../core/locks.js";
import { insuranceCoverTheftLoss } from "../../core/bankAdvanced.js";

const cooldown = new Map();
// كولداون دائم على سجل المستخدم: إعادة تشغيل البوت لا تصفّره (كان يفتح
// زراعة XP/تعويض تأمين بلا حد مع كل إعادة تشغيل). الخريطة احتياط للجلسة.
const lastTheftAt = (jid) => Math.max(cooldown.get(jid) || 0, Number(global.db?.users?.[jid]?.lastTheftAt || 0) || 0);
const markTheft = (jid, now) => {
    cooldown.set(jid, now);
    const u = ensureUserRecord(jid);
    if (u) u.lastTheftAt = now;
};

const runSteal = async (m, conn, target, now) => {
    const userTarget = global.db?.users[target];
    if (!userTarget) return null;

    // التحقق من درع الحماية من السرقة المشترى من المتجر
    const shield = consumeShieldIfAvailable(target);
    if (shield.shielded) {
        markTheft(m.sender, now);
        const thief = ensureUserRecord(m.sender);
        const fine = 80;
        thief.xp = Math.max(0, (Number(thief.xp) || 0) - fine);
        syncUserRank(thief);
        global.db?.touch?.();
        return conn.sendMessage(
            m.chat,
            {
                text: `🛡️ *تم صدّ محاولة السرقة!*\n@${target.split("@")[0]} محمي بـ *درع الحماية من المتجر* (المتبقي: ${shield.remaining} شحنات)!\n💸 خسر السارق @${m.sender.split("@")[0]} *${fine}* نقطة خبرة كغرامة!`,
                mentions: [target, m.sender],
            },
            { quoted: m }
        );
    }
    
    const userSender = ensureUserRecord(m.sender);
    const stealAmount = Math.floor(Math.random() * 201) + 100;
    const success = Math.random() < 0.7;
    
    markTheft(m.sender, now);
    
    if (!success) {
        const penalty = Math.floor(stealAmount / 2);
        userSender.xp = Math.max(0, (userSender.xp || 0) - penalty);
        syncUserRank(userSender);
        global.db?.touch?.();
        const pic = await conn.profilePictureUrl(m.sender, 'image').catch(() => 'https://s4.anilist.co/file/anilistcdn/character/large/b6194-HOyr8E7FCFHJ.png');
        await conn.sendMessage(m.chat, {
            image: { url: pic },
            caption: `╭─┈─┈─⟞🚨⟝─┈─┈─╮
┃ ❌ فـشـلـت الـسـرقـة
╰─┈─┈─⟞💔⟝─┈─┈─╯

┃ @${m.sender.split('@')[0]}
┃ 😭 تم اكتشافك!
┃ 💸 خسرت ${penalty} نقطة

╭─┈─┈─⟞🔱⟝─┈─┈─╮
┃ *حـاول بـعـد سـاعـة* ⏳
╰─┈─┈─⟞⚔️⟝─┈─┈─╯`,
            contextInfo: { mentionedJid: [m.sender] }
        }, { quoted: m });
        return;
    }
    
    if (!(Number(userTarget.xp) > 0)) return m.reply(`*❌ هذا العضو ليس لديه نقاط*`);
    if (userTarget.xp < stealAmount) {
        const available = Math.max(0, Math.floor(Number(userTarget.xp) || 0));
        userSender.xp = (userSender.xp || 0) + available;
        userTarget.xp = 0;
        syncUserRank(userSender);
        syncUserRank(userTarget);
        global.db?.touch?.();
        const pic = await conn.profilePictureUrl(m.sender, 'image').catch(() => 'https://s4.anilist.co/file/anilistcdn/character/large/b6194-HOyr8E7FCFHJ.png');
        await conn.sendMessage(m.chat, {
            image: { url: pic },
            caption: `╭─┈─┈─⟞💰⟝─┈─┈─╮
┃ ✅ نـجـحـت الـسـرقـة
╰─┈─┈─⟞✨⟝─┈─┈─╯

┃ @${m.sender.split('@')[0]}
┃ سرقت من @${target.split('@')[0]}
┃ 💰 +${available} نقطة
┃ ⚠️ سلبته كل اللي عنده!

╭─┈─┈─⟞🔱⟝─┈─┈─╮
┃ *اسـتـمـر ولا تـتـوقـف* 🔥
╰─┈─┈─⟞⚔️⟝─┈─┈─╯`,
            contextInfo: { mentionedJid: [m.sender, target] }
        }, { quoted: m });
        return;
    }
    
    userTarget.xp -= stealAmount;
    userSender.xp = (userSender.xp || 0) + stealAmount;
    syncUserRank(userSender);
    syncUserRank(userTarget);
    global.db?.touch?.();

    // 🛡️ تأمين MUSASHI: تعويض الضحية تلقائياً إذا كان مؤمَّناً (80% من الخسارة)
    let insuranceNote = "";
    try {
        const cover = insuranceCoverTheftLoss(target, stealAmount);
        if (cover?.covered) {
            insuranceNote = `\n\n🛡️ @${target.split('@')[0]} مؤمَّن في بنك MUSASHI — عُوِّض تلقائياً *${cover.amount}* نقطة!`;
            conn.sendMessage(target, { text: `🛡️ *تأمين MUSASHI يعمل*\n\n🔑 تعرّضت لسرقة خسرت فيها *${stealAmount}* نقطة، لكن تأمينك عوّضك *${cover.amount}* نقطة فوراً.\n> التحصيل مسجَّل في كشف حسابك: *.كشف_حساب*` }).catch(() => {});
        }
    } catch {}
    
    const pic = await conn.profilePictureUrl(m.sender, 'image').catch(() => 'https://s4.anilist.co/file/anilistcdn/character/large/b6194-HOyr8E7FCFHJ.png');
    await conn.sendMessage(m.chat, {
        image: { url: pic },
        caption: `╭─┈─┈─⟞💰⟝─┈─┈─╮
┃ ✅ نـجـحـت الـسـرقـة
╰─┈─┈─⟞✨⟝─┈─┈─╯

┃ @${m.sender.split('@')[0]}
┃ سرقت من @${target.split('@')[0]}
┃ 💰 +${stealAmount} نقطة${insuranceNote}

╭─┈─┈─⟞🔱⟝─┈─┈─╮
┃ *اسـتـمـر ولا تـتـوقـف* 🔥
╰─┈─┈─⟞⚔️⟝─┈─┈─╯`,
        contextInfo: { mentionedJid: [m.sender, target] }
    }, { quoted: m });
    return null;
};

const handler = async (m, { conn }) => {
    const quotedJid = m.quoted?.sender
        ? (typeof m.lid2jid === "function" ? await m.lid2jid(m.quoted.sender) : m.quoted.sender)
        : null;
    const target = quotedJid || m.mentionedJid?.[0];
    
    if (!target) return m.reply(`*🕊️ رد على رسالة العضو أو منشن العضو*\nمثال: .سرقة @user`);
    if (target === m.sender) return m.reply(`*❌ لا يمكنك سرقة نفسك*`);
    
    const userTarget = global.db?.users[target];
    if (!userTarget?.xp) return m.reply(`*❌ هذا العضو ليس لديه نقاط*`);
    if (userTarget.xp < 50) return m.reply(`*🤲 حرام ده فقير! عنده بس ${userTarget.xp} نقطة*\n> خليه يجمع شوية الأول`);
    
    const now = Date.now();
    const lastSteal = lastTheftAt(m.sender);
    if (now - lastSteal < 3600000) {
        const remaining = Math.ceil((3600000 - (now - lastSteal)) / 60000);
        return m.reply(`*⏳ انتظر ${remaining} دقيقة قبل السرقة مرة أخرى*`);
    }

    const { locked, result } = await withLock(`theft:${m.sender}`, () => runSteal(m, conn, target, now));
    return locked ? m.reply(`*⏳ جاري تنفيذ محاولة سرقة سابقة، انتظر لحظة*`) : result;
};


handler.usage = ["سرقة"];
handler.category = "bank";
handler.command = ["سرقة"];


handler.desc = "محاولة سرقة نقاط من عضو آخر";
export default handler;