import { IDENTITY, getThemeImage, createAdReplyContext, formatStatusBadge } from "../../core/theme.js";
import { isInstanceOwner } from "../../core/config.js";
import { isFeatureEnabled } from "../../core/features.js";

const handler = async (m, { conn, bot, command, text }) => {
    if (!m.isGroup) return m.reply("⛩️ هذا الأمر يعمل داخل المجموعات فقط.");

    const isAdmin = Boolean(m.isAdmin || m.isOwner || isInstanceOwner(m.sender, { bot, conn }));

    // 1. ".الجروب" — Comprehensive group info & control panel
    if (command === "الجروب" || command === "جروب" || command === "groupinfo") {
        const meta = await conn.groupMetadata(m.chat);
        const participants = meta?.participants || [];
        const admins = participants.filter(p => p.admin);
        const gSettings = global.db?.groups?.[m.chat] || {};
        const createdDate = meta?.creation
            ? new Date(meta.creation * 1000).toLocaleDateString("ar-EG")
            : "غير معروف";

        const infoText = [
            `╭─┈─┈─⟞ ⛩️ معلومات المجموعة ⟝─┈─┈─╮`,
            `┃ 🏷️ *الاسم:* ${meta?.subject || "المجموعة"}`,
            `┃ 🆔 *المعرّف:* ${m.chat}`,
            `┃ 📅 *تاريخ الإنشاء:* ${createdDate}`,
            `┃ 👥 *إجمالي الأعضاء:* ${participants.length}`,
            `┃ 👑 *عدد المشرفين:* ${admins.length}`,
            `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
            ``,
            `╭─┈─┈─⟞ 🛡️ إعدادات الحماية ⟝─┈─┈─╮`,
            `┃ 👋 *الترحيب:* ${formatStatusBadge(gSettings.noWelcome === false)}`,
            `┃ 👑 *وضع المشرفين:* ${formatStatusBadge(gSettings.adminOnly)}`,
            `┃ 🔗 *مضاد الروابط:* ${formatStatusBadge(gSettings.antiLink)}`,
            `┃ 🚫 *مضاد الإزعاج:* ${formatStatusBadge(gSettings.antiSpam)}`,
            `┃ 🤬 *مضاد الشتائم:* ${formatStatusBadge(gSettings.antiBadwords)}`,
            `┃ 📇 *مضاد الكونتاكت:* ${formatStatusBadge(gSettings.antiContact)}`,
            `┃ 🤖 *مضاد البوتات:* ${formatStatusBadge(isFeatureEnabled("antibot", { chatId: m.chat, isGroup: true }))}`,
            `╰─┈─┈─⟞ 🟡 ⟝─┈─┈─╯`,
            meta?.desc ? `\n📝 *الوصف:*\n${meta.desc}` : "",
            `> *${IDENTITY.signature}*`
        ].filter(Boolean).join("\n");

        const ppUrl = await conn.profilePictureUrl?.(m.chat, "image")?.catch(() => null) || getThemeImage(bot);

        if (typeof conn.sendButtonNormal === "function" && isAdmin) {
            return await conn.sendButtonNormal(
                m.chat,
                {
                    media: { url: ppUrl },
                    mediaType: "image",
                    caption: infoText,
                    buttons: [
                        { name: "quick_reply", params: { display_text: "🔒 قفل المجموعة", id: ".قفل" } },
                        { name: "quick_reply", params: { display_text: "🔓 فتح المجموعة", id: ".فتح" } },
                        { name: "quick_reply", params: { display_text: "🔗 رابط المجموعة", id: ".لينك" } },
                        { name: "quick_reply", params: { display_text: "🎛️ لوحة الحماية", id: ".تفعيل" } }
                    ],
                    mentions: [m.sender]
                },
                global.reply_status || m
            );
        }

        return await conn.sendMessage(
            m.chat,
            {
                text: infoText,
                contextInfo: createAdReplyContext(m.sender, { bot, img: ppUrl })
            },
            { quoted: global.reply_status || m }
        );
    }

    // 2. ".احصائيات_الاعضاء" — Active member leaderboard in this group
    if (command === "احصائيات_الاعضاء" || command === "تفاعل_الجروب" || command === "نشاط") {
        const stats = global.db?.groups?.[m.chat]?.memberStats || {};
        const entries = Object.entries(stats)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 15);

        if (!entries.length) {
            return m.reply("📊 لا توجد إحصائيات رسائل مسجلة في هذه المجموعة حتى الآن.");
        }

        const mentions = entries.map(([jid]) => jid);
        const list = entries
            .map(([jid, count], idx) => {
                const medal = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `🔹 ${idx + 1}.`;
                return `┃ ${medal} @${jid.split("@")[0]} ⇦ *${count}* رسالة`;
            })
            .join("\n");

        const msg = [
            `╭─┈─┈─⟞ 📊 إحصائيات تفاعل الأعضاء ⟝─┈─┈─╮`,
            list,
            `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
            `> *${IDENTITY.signature}*`
        ].join("\n");

        return await conn.sendMessage(m.chat, { text: msg, mentions }, { quoted: m });
    }

    // All remaining commands require Admin privileges
    if (!isAdmin) {
        return m.reply("🛡️ هذا الأمر مخصص لمشرفي المجموعة فقط.");
    }

    // 3. ".تجديد_اللينك" — Revoke and generate new invite link
    if (command === "تجديد_اللينك" || command === "اعادة_اللينك" || command === "revoke") {
        try {
            const newCode = await conn.groupRevokeInvite(m.chat);
            const linkText = newCode ? `\nhttps://chat.whatsapp.com/${newCode}` : "";
            return m.reply(`✅ *تم تجديد رابط المجموعة وإلغاء الرابط القديم بنجاح!*${linkText}`);
        } catch (err) {
            return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ تعذر تجديد الرابط. تأكد من أن البوت مشرف (أدمن) في المجموعة.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
        }
    }

    // 4. ".تثبيت" / ".الغاء_تثبيت" — Pin / Unpin quoted message in group
    if (command === "تثبيت" || command === "pin") {
        if (!m.quoted) {
            return m.reply("📌 *رد على الرسالة التي تريد تثبيتها في المجموعة.*");
        }
        const g = global.db.groups[m.chat] ||= {};
        g.pinnedMessage = {
            id: m.quoted.id,
            sender: m.quoted.sender,
            text: m.quoted.text || "رسالة وسائط مثبّتة",
            pinnedBy: m.sender,
            pinnedAt: Date.now()
        };

        try {
            if (typeof conn.sendMessage === "function" && m.quoted.key) {
                await conn.sendMessage(m.chat, {
                    pin: m.quoted.key,
                    type: 1,
                    time: 604800
                }).catch(() => {});
            }
        } catch {}

        return m.reply(`📌 *تم تثبيت الرسالة في المجموعة بنجاح!*\n\n📝 المحتوى: ${g.pinnedMessage.text}`);
    }

    if (command === "الغاء_تثبيت" || command === "فك_تثبيت" || command === "unpin") {
        const g = global.db.groups[m.chat] ||= {};
        if (!g.pinnedMessage && !m.quoted) {
            return m.reply("ℹ️ لا توجد رسالة مثبّتة حالياً، أو رد على الرسالة المثبّتة لإلغائها.");
        }

        try {
            if (m.quoted?.key) {
                await conn.sendMessage(m.chat, {
                    pin: m.quoted.key,
                    type: 2
                }).catch(() => {});
            }
        } catch {}

        delete g.pinnedMessage;
        return m.reply("✅ *تم إلغاء تثبيت الرسالة بنجاح!*");
    }

    // 5. ".تطهير" / ".تنظيف_الجروب" — Clean inactive or zero-message members (or clear group warnings/mutes)
    if (command === "تنظيف_الجروب") {
        const g = global.db.groups[m.chat] ||= {};
        delete g.warnings;
        delete g.mute;
        return m.reply("🧹 *تم تنظيف سجلات الإنذارات والكتم في المجموعة بنجاح!*");
    }
};

handler.usage = ["الجروب", "تجديد_اللينك", "تثبيت", "الغاء_تثبيت", "احصائيات_الاعضاء", "تنظيف_الجروب"];
handler.category = "admin";
handler.command = ["الجروب", "جروب", "تجديد_اللينك", "اعادة_اللينك", "تثبيت", "الغاء_تثبيت", "فك_تثبيت", "احصائيات_الاعضاء", "تفاعل_الجروب", "نشاط", "تنظيف_الجروب"];
handler.group = true;


handler.desc = "عرض معلومات المجموعة وإعدادات الحماية";
export default handler;
