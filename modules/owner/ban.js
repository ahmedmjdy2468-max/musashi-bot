import { isInstanceOwner, resolveInstanceOwner } from "../../core/config.js";
import { recordSecurityEvent } from "../../core/securityLog.js";

function phoneOf(jid) {
    return String(jid || "").split("@")[0].split(":")[0].replace(/\D/g, "");
}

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
    if (!global.db.subConfigs) global.db.subConfigs = {};
    const digits = phoneOf(jid);
    const instance = resolveInstanceOwner({ bot, conn });
    const isUnban = command === "فك_حظر" || command === "الغاء_الحظر";

    if (instance.isSubBot) {
        const cfg = (global.db.subConfigs[instance.instanceId] ||= {});
        if (!Array.isArray(cfg.blockedJids)) cfg.blockedJids = [];
        const already = cfg.blockedJids.some((b) => phoneOf(b) === digits);
        if (isUnban) {
            if (!already) return m.reply("❌ هذا المستخدم ليس محظوراً في نسختك.");
            global.db.subConfigs[instance.instanceId].blockedJids = cfg.blockedJids.filter((b) => phoneOf(b) !== digits);
            global.db?.touch?.();
            recordSecurityEvent({ chatId: m.chat, sender: m.sender, type: "instance_unban", reason: `sub:${instance.instanceId}:${digits}`, action: "unban" });
            return conn.sendMessage(
                m.chat,
                {
                    text: `✅ تم فك حظر @${digits} في نسختك فقط.\n> لا يؤثر ذلك على البوت الأساسي أو النسخ الأخرى.`,
                    mentions: [jid],
                },
                { quoted: m }
            );
        }
        if (already) return m.reply(`⚠️ @${digits} محظور مسبقًا في نسختك.`);
        cfg.blockedJids.push(`${digits}@s.whatsapp.net`);
        global.db?.touch?.();
        recordSecurityEvent({ chatId: m.chat, sender: m.sender, type: "instance_ban", reason: `sub:${instance.instanceId}:${digits}`, action: "ban" });
        return conn.sendMessage(
            m.chat,
            {
                text: `🚫 تم حظر @${digits} من استخدام نسختك من البوت.\n> الحظر خاص بنسختك ولا يؤثر على البوت الأساسي أو النسخ الأخرى.`,
                mentions: [jid],
            },
            { quoted: m }
        );
    }

    const user = global.db.users[jid] ||= {};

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
