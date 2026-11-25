import { recordSecurityEvent } from "../../core/securityLog.js";
import { isInstanceOwner, isDeveloper } from "../../core/config.js";
import { isFeatureEnabled } from "../../core/features.js";
import { isTrustedAdmin } from "../../core/trustedAdmins.js";
import { DEVELOPER } from "../../core/theme.js";

let control = async (m, { command, text, conn, bot }) => {
    try {
        if (bot?.isSubBot && !m.isOwner) {
            return m.reply("⛔ الإجراءات الإدارية الحساسة عبر البوت الفرعي تتطلب تصريح مالك البوت الفرعي.");
        }

        const isCallerPrivilegedOwner = Boolean(
            m?.isOwner || isInstanceOwner(m?.sender, { bot, conn }) || isDeveloper(m?.sender)
        );
        if (m?.isAdmin === false && !isCallerPrivilegedOwner) {
            return m.reply("🛡️ هذا الأمر مخصص لمشرفي المجموعة والمالك فقط.");
        }

        const normalizeJid = (userId) => String(userId || "").replace(/:\d+(?=@)/u, "");
        const isProtectedTarget = (userId) => {
            const target = normalizeJid(userId);
            if (!target) return false;
            const ownerIds = (bot?.config?.owners || []).flatMap((owner) => [owner?.jid, owner?.lid]).filter(Boolean).map(normalizeJid);
            const botIds = [conn?.user?.id, conn?.user?.lid].filter(Boolean).map(normalizeJid);
            return (
                ownerIds.includes(target) ||
                botIds.includes(target) ||
                isInstanceOwner(target, { bot, conn }) ||
                isDeveloper(target) ||
                (DEVELOPER?.jid && normalizeJid(DEVELOPER.jid) === target)
            );
        };

        const getUser = () => {
            if (m.quoted?.sender) return m.quoted.sender;
            if (m.mentionedJid && m.mentionedJid.length > 0) return m.mentionedJid[0];
            const digits = String(text || "").replace(/\D/g, "");
            if (digits.length >= 7) return `${digits}@s.whatsapp.net`;
            return null;
        };

        if (command === "ضيف") {
            const user = getUser();
            if (!user) return m.reply([
                `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
                `┃ أرسل الرقم أو ردّ على العضو المراد إضافته.`,
                `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
            ].join("\n"));
            await conn.groupParticipantsUpdate(m.chat, [user], "add");
            recordSecurityEvent({ chatId: m.chat, sender: m.sender, type: "admin_add", reason: `إضافة ${user}`, action: "add" });
            return m.reply("*✅ تمت الإضافة*");
        }

        if (command === "طرد") {
            const user = getUser();
            if (!user) return m.reply([
                `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
                `┃ منشن أو رد على العضو`,
                `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
            ].join("\n"));

            if (isProtectedTarget(user)) {
                return m.reply("⛔ لا يمكن طرد مالك البوت أو المطور أو البوت نفسه.");
            }

            await conn.groupParticipantsUpdate(m.chat, [user], "remove");
            recordSecurityEvent({ chatId: m.chat, sender: m.sender, type: "admin_kick", reason: `طرد ${user}`, action: "kick" });
            return m.reply("✅ تم الطرد");
        }

        if (command === "رفع") {
            const user = getUser();
            if (!user) return m.reply([
                `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
                `┃ منشن أو رد على العضو`,
                `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
            ].join("\n"));
            if (
                isFeatureEnabled("admin_guard", { chatId: m.chat, isGroup: true }) &&
                !isCallerPrivilegedOwner &&
                !isTrustedAdmin(m.chat, user, { bot, conn })
            ) {
                return m.reply("🛡️ لا يمكن ترقية شخص غير مسجّل في قائمة *المشرفين المعتمدين* أثناء تفعيل حماية الإشراف.\nسجّله أولاً عبر المالك بالأمر: *.تسجيل مشرف @عضو*");
            }
            await conn.groupParticipantsUpdate(m.chat, [user], "promote");
            recordSecurityEvent({ chatId: m.chat, sender: m.sender, type: "admin_promote", reason: `ترقية ${user}`, action: "promote" });
            return m.reply("✅ تم الرفع");
        }

        if (command === "خفض") {
            const user = getUser();
            if (!user) return m.reply([
                `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
                `┃ منشن أو رد على العضو`,
                `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
            ].join("\n"));

            if (isProtectedTarget(user)) {
                return m.reply("⛔ لا يمكن تخفيض رتبة مالك البوت أو المطور أو البوت نفسه.");
            }

            await conn.groupParticipantsUpdate(m.chat, [user], "demote");
            recordSecurityEvent({ chatId: m.chat, sender: m.sender, type: "admin_demote", reason: `تخفيض ${user}`, action: "demote" });
            return m.reply("✅ تم الخفض");
        }
    } catch (error) {
        console.error("[MUSASHI][plugins/admins/control.js] exception", error?.stack || error);
        await m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    }
};

control.usage = ["ضيف", "طرد", "رفع", "خفض"];
control.command = ["ضيف", "طرد", "رفع", "خفض"];
control.group = true;
control.admin = true;
control.botAdmin = true;
control.category = "admin";
control.desc = "إضافة أو طرد أو ترقية أو تخفيض عضو في المجموعة مع سجل إداري";
export default control;
