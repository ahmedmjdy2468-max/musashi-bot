import { isInstanceOwner, isDeveloper } from "../../core/config.js";
import { DEVELOPER } from "../../core/theme.js";

const normalizeJid = (id) => String(id || "").replace(/:\d+(?=@)/u, "").trim();
const isProtectedTarget = (userId, bot, conn) => {
    const clean = normalizeJid(userId);
    if (!clean) return false;
    const botIds = [conn?.user?.id, conn?.user?.lid].filter(Boolean).map(normalizeJid);
    return (
        isInstanceOwner(clean, { bot, conn }) ||
        isDeveloper(clean) ||
        (DEVELOPER?.jid && normalizeJid(DEVELOPER.jid) === clean) ||
        botIds.includes(clean)
    );
};

const handler = async (m, { conn, command, bot }) => {
    if (bot?.isSubBot && !m.isOwner) {
        return m.reply("⛔ الكتم عبر البوت الفرعي يتطلب تصريح مالك البوت الفرعي.");
    }
    const isCallerOwner = Boolean(m?.isOwner || isInstanceOwner(m?.sender, { bot, conn }) || isDeveloper(m?.sender));
    if (m?.isAdmin === false && !isCallerOwner) {
        return m.reply("🛡️ أمر الكتم متاح لمشرفي المجموعة والمالك فقط.");
    }

    let target = m.mentionedJid?.[0];
    
    if (target && typeof m.lid2jid === 'function') {
        target = await m.lid2jid(target);
    }
    
    if (!target && m.quoted) {
        if (typeof m.lid2jid === 'function') {
            target = await m.lid2jid(m.quoted.sender);
        } else {
            target = m.quoted.sender;
        }
    }
    
    if (!target) return m.reply([
      "╭─┈─┈─⟞ 🔇 كتم ⟝─┈─┈─╮",
      "┃ استخدم: *.كتم @user* أو رد على رسالته",
      "┃ ولفك الكتم: *.فك_كتم @user*",
      "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
    ].join("\n"));
    if (typeof target !== 'string') return m.reply([
      "╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮",
      "┃ تعذّر تحديد المستخدم.",
      "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
    ].join("\n"));
    if (isProtectedTarget(target, bot, conn)) return m.reply([
      "╭─┈─┈─⟞ ❌ مرفوض ⟝─┈─┈─╮",
      "┃ ⛔ لا يمكن كتم المالك أو المطور أو البوت نفسه.",
      "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
    ].join("\n"));
    
    const group = global.db.groups[m.chat] ||= {};
    const muteList = group.mute ||= [];
    
    const isMuted = muteList.includes(target);
    
    if (command === "كتم") {
        if (isMuted) {
            await conn.sendMessage(m.chat, { text: `*❌ @${target.split('@')[0]} مكتوم بالفعل*`, mentions: [target] });
            return;
        }
        group.mute = [...muteList, target];
        await conn.sendMessage(m.chat, { text: `*✅ تم كتم @${target.split('@')[0]}*\n🔒 سيتم حذف رسائله تلقائياً`, mentions: [target] });
    } else if (command === "فك_كتم") {
        if (!isMuted) {
            await conn.sendMessage(m.chat, { text: `*❌ @${target.split('@')[0]} ليس مكتوماً*`, mentions: [target] });
            return;
        }
        group.mute = muteList.filter(item => item !== target);
        await conn.sendMessage(m.chat, { text: `*✅ تم فك كتم @${target.split('@')[0]}*\n🔓 يمكنه التحدث الآن`, mentions: [target] });
    }
};

handler.before = async (m, { conn, bot }) => {
    if (!m.isGroup) return;
    if (m.isOwner || m.isAdmin || isProtectedTarget(m.sender, bot, conn)) return;
    
    const muteList = global.db?.groups?.[m.chat]?.mute;
    if (!Array.isArray(muteList) || muteList.length === 0) return;
    
    if (muteList.includes(m.sender)) {
        await conn.sendMessage(m.chat, { delete: m.key });
        return true;
    }
};

handler.usage = ["كتم", "فك_كتم"];
handler.category = "admin";
handler.command = ["كتم", "فك_كتم"];
handler.group = true;
handler.admin = true;
handler.botAdmin = true;


handler.desc = "كتم عضو وحذف رسائله تلقائياً";
export default handler;
