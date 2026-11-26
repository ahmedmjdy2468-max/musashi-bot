import { isInstanceOwner } from "../../core/config.js";

const ff = async (m, { conn, bot, text, command }) => {
    const allowed = Boolean(m?.isOwner || isInstanceOwner(m?.sender, { bot, conn }));
    if (!allowed) return m.reply("👑 هذا الأمر خاص بصاحب البوت فقط.");

    let target = m.mentionedJid?.[0] || m.quoted?.sender;

    if (!target && text?.includes("@")) {
        const digits = String(text).replace(/\D/g, "");
        if (digits.length >= 7) target = `${digits}@s.whatsapp.net`;
    }

    if (!target) {
        return m.reply(`🛡️ منشن العضو أو ردّ على رسالته.\nمثال: *.${command} @${m.sender.split("@")[0]}*`);
    }

    const jid = typeof m.lid2jid === "function" ? await m.lid2jid(target) : target;
    if (!global.db) global.db = {};
    if (!global.db.users) global.db.users = {};
    global.db.users[jid] ||= {};
    const user = global.db.users[jid];

    const isUnban = command === "فك_حظر" || command === "الغاء_الحظر";

    if (isUnban) {
        if (user.banned) {
            user.banned = false;
            global.db?.touch?.();
            await conn.sendMessage(
                m.chat,
                {
                    text: `✅ تم فك حظر @${String(target).split("@")[0]} بنجاح.\n> يمكنه الآن استخدام أوامر البوت مجدداً.`,
                    mentions: [target],
                },
                { quoted: m }
            );
        } else {
            await m.reply("❌ هذا المستخدم ليس محظوراً.");
        }
        return;
    }

    user.banned = true;
    global.db?.touch?.();
    await conn.sendMessage(
        m.chat,
        {
            text: `🚫 تم حظر @${String(target).split("@")[0]} من استخدام البوت.`,
            mentions: [target],
        },
        { quoted: m }
    );
};

ff.usage = ["حظر", "بلوك <@عضو/رقم>", "فك_حظر"];
ff.category = "owner";
ff.command = ["حظر", "بلوك", "فك_حظر", "الغاء_الحظر"];
ff.desc = "حظر مستخدم من استخدام أوامر البوت أو فك الحظر عنه";

export default ff;
