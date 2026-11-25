import { isInstanceOwner, isDeveloper, normalizeJid } from "../../core/config.js";
import { IDENTITY, normalizeArabic } from "../../core/theme.js";
import { getSubBlacklist, getMaxSubBots } from "./sub.js";

function normalizePhoneNumber(val) {
    return String(val || "").split("@")[0].replace(/\D/g, "");
}

const handler = async (m, { conn, bot, command, args }) => {
    const sub = global.subBots;
    const normCmd = normalizeArabic(command || "");
    const senderPhone = normalizeJid(m.sender)?.phone || normalizePhoneNumber(m.sender.split("@")[0]);
    const isMainOwner = Boolean(m.isOwner || isInstanceOwner(m.sender, { bot, conn }));
    const isDev = isDeveloper(m.sender);
    const isMainBot = bot?.isSubBot !== true;

    // =========================================================================
    // أوامر المطور الأصلي فقط: الحد الأقصى لعدد البوتات الفرعية والقائمة السوداء
    // =========================================================================
    if (normCmd === normalizeArabic("حد_البوتات") || normCmd === "max_subs") {
        if (!isMainBot) return m.reply("⛔ أمر حد البوتات متاح من البوت الأساسي فقط.");
        if (!isDev) {
            return m.reply("⛔ هذا الأمر مخصص للمطور الأصلي فقط.");
        }
        const limit = parseInt(args[0], 10);
        if (isNaN(limit) || limit < 1 || limit > 500) {
            return m.reply(
                `📊 *الحد الأقصى الحالي للبوتات الفرعية:* \`${getMaxSubBots()}\`\n` +
                `💡 لتعديله: *.حد_البوتات <عدد من 1 إلى 500>*`
            );
        }
        if (!global.db) global.db = {};
        global.db.maxSubBots = limit;
        return m.reply(`✅ *تم ضبط الحد الأقصى للبوتات الفرعية إلى:* \`${limit}\` بوت.`);
    }

    if (normCmd === normalizeArabic("حظر_تنصيب") || normCmd === "ban_sub") {
        if (!isMainBot) return m.reply("⛔ هذه الإدارة متاحة من البوت الأساسي فقط.");
        if (!isDev) {
            return m.reply("⛔ هذا الأمر مخصص للمطور الأصلي فقط.");
        }
        const rawTarget = m.mentionedJid?.[0] || m.quoted?.sender || args[0] || "";
        const targetPhone = normalizePhoneNumber(rawTarget.split("@")[0]);
        if (!targetPhone || targetPhone.length < 7) {
            return m.reply("⚠️ حدد الرقم أو رد على المستخدم لحظره من تنصيب البوتات الفرعية.\nمثال: `.حظر_تنصيب 201234567890`");
        }
        if (isDeveloper(`${targetPhone}@s.whatsapp.net`)) {
            return m.reply("⛔ لا يمكن حظر رقم المطور الأصلي.");
        }
        const blacklist = getSubBlacklist();
        if (!blacklist.includes(targetPhone)) {
            blacklist.push(targetPhone);
            if (global.db) global.db.subBlacklist = blacklist;
        }
        try {
            await sub?.removeByPhone?.(targetPhone);
        } catch {}
        return m.reply(`🚫 *تمت إضافة الرقم \`+${targetPhone}\` إلى القائمة السوداء لتنصيب البوتات الفرعية.*`);
    }

    if (
        normCmd === normalizeArabic("الغاء_حظر_تنصيب") ||
        normCmd === normalizeArabic("فك_حظر_تنصيب") ||
        normCmd === "unban_sub"
    ) {
        if (!isMainBot) return m.reply("⛔ هذه الإدارة متاحة من البوت الأساسي فقط.");
        if (!isDev) {
            return m.reply("⛔ هذا الأمر مخصص للمطور الأصلي فقط.");
        }
        const rawTarget = m.mentionedJid?.[0] || m.quoted?.sender || args[0] || "";
        const targetPhone = normalizePhoneNumber(rawTarget.split("@")[0]);
        if (!targetPhone) {
            return m.reply("⚠️ حدد الرقم لإزالته من القائمة السوداء.\nمثال: `.الغاء_حظر_تنصيب 201234567890`");
        }
        const blacklist = getSubBlacklist();
        const idx = blacklist.indexOf(targetPhone);
        if (idx === -1) {
            return m.reply(`ℹ️ الرقم \`+${targetPhone}\` غير موجود في القائمة السوداء.`);
        }
        blacklist.splice(idx, 1);
        if (global.db) global.db.subBlacklist = blacklist;
        return m.reply(`✅ *تمت إزالة الرقم \`+${targetPhone}\` من القائمة السوداء للتنصيب.*`);
    }

    if (normCmd === normalizeArabic("قائمة_حظر_التنصيب") || normCmd === "sub_blacklist") {
        if (!isMainBot) return m.reply("⛔ هذه الإدارة متاحة من البوت الأساسي فقط.");
        if (!isDev) {
            return m.reply("⛔ هذا الأمر مخصص للمطور الأصلي فقط.");
        }
        const blacklist = getSubBlacklist();
        const listText = blacklist.length
            ? blacklist.map((p, i) => `┃ ${i + 1}. \`+${p}\``).join("\n")
            : "┃ لا توجد أرقام محظورة حالياً.";
        return m.reply(
            [
                `╭─┈─┈─⟞ 🚫 إعدادات وحظر التنصيب ⟝─┈─┈─╮`,
                `┃ 📊 *الحد الأقصى للبوتات:* \`${getMaxSubBots()}\``,
                `┃ 🚫 *عدد الأرقام المحظورة:* \`${blacklist.length}\``,
                `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
                listText,
                `> *${IDENTITY.signature}*`,
            ].join("\n")
        );
    }

    // =========================================================================
    // أوامر المنصّب لإدارة بوته: .بوتاتي ، .ايقاف_بوتي ، .حذف_بوتي
    // =========================================================================
    if (!sub) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ نظام البوتات الفرعية غير متاح.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    const list = sub.list?.() || [];
    const myBot = list.find(
        (b) =>
            b.phone === senderPhone ||
            String(b.id) === senderPhone ||
            normalizeJid(global.db?.subConfigs?.[b.phone || b.id]?.ownerJid)?.phone === senderPhone
    );

    if (normCmd === normalizeArabic("بوتاتي") || normCmd === normalizeArabic("بوتي") || normCmd === "mybot") {
        if (!myBot) {
            return m.reply(
                `📭 *ليس لديك أي بوت فرعي منصّب حالياً على الرقم \`+${senderPhone}\`.*\n` +
                `💡 لتنصيب نسختك الخاصة مجاناً اكتب: *.تنصيب*`
            );
        }
        const subKey = myBot.phone || myBot.id;
        const subCfg = global.db?.subConfigs?.[subKey] || {};
        const statusLabel = myBot.connected ? "🟢 متصل ويعمل" : "🔴 متوقف حالياً";
        const modeLabel = subCfg.mode === "private" ? "خاص 🔒" : "عام 🔓";
        const admins = Array.isArray(subCfg.admins) ? subCfg.admins : [];

        const infoMsg = [
            `╭─┈─┈─⟞ 🤖 حالة بوتك الفرعي ⟝─┈─┈─╮`,
            `┃ 📱 *رقم البوت:* \`+${subKey}\``,
            `┃ 👑 *المالك:* ${subCfg.ownerName || m.pushName || subKey}`,
            `┃ 📍 *الحالة:* ${statusLabel}`,
            `┃ 🌐 *الوضع:* ${modeLabel}`,
            `┃ 📨 *الرسائل المعالجة:* ${myBot.messages || 0}`,
            `┃ 👥 *المشرفون:* ${admins.length}`,
            `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
            `💡 *أوامر التحكم ببوتك:*`,
            `• *.ايقاف_بوتي* — إيقاف البوت مؤقتاً مع حفظ الجلسة`,
            `• *.اعادة_اتصال* — إعادة تشغيل البوت المتوقف`,
            `• *.حذف_بوتي* — حذف البوت والربط نهائياً`,
            `> *${IDENTITY.signature}*`,
        ].join("\n");

        return m.reply(infoMsg);
    }

    if (normCmd === normalizeArabic("ايقاف_بوتي") || normCmd === "stop_mybot") {
        if (!myBot) {
            return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ ليس لديك بوت فرعي نشط لإيقافه.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
        }
        try {
            const rawBotInstance = sub.get?.(myBot.id) || sub.getByPhone?.(myBot.phone || senderPhone);
            if (rawBotInstance && typeof rawBotInstance.cleanup === "function") {
                await rawBotInstance.cleanup();
                rawBotInstance.connected = false;
            } else if (typeof sub.stop === "function") {
                await sub.stop(myBot.id);
            } else if (rawBotInstance?.sock?.end) {
                rawBotInstance.sock.end();
                rawBotInstance.connected = false;
            }
            return m.reply(
                `⏸️ *تم إيقاف بوتك الفرعي (\`+${myBot.phone || senderPhone}\`) مؤقتاً بنجاح.*\n` +
                `💡 يمكنك إعادة تشغيله في أي وقت عبر الأمر: *.اعادة_اتصال*`
            );
        } catch (err) {
        console.error("[MUSASHI][plugins/subs/manage_sub.js] exception", err?.stack || err);
            return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
        }
    }

    if (normCmd === normalizeArabic("حذف_بوتي") || normCmd === "delete_mybot") {
        if (!myBot) {
            return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ ليس لديك بوت فرعي مسجل لحذفه.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
        }
        try {
            const targetPhone = myBot.phone || senderPhone;
            let removed = false;
            if (typeof sub.removeByPhone === "function") {
                removed = await sub.removeByPhone(targetPhone);
            }
            if (!removed && typeof sub.remove === "function") {
                await sub.remove(myBot.id);
                removed = true;
            }
            if (global.db?.subConfigs?.[targetPhone]) {
                delete global.db.subConfigs[targetPhone];
            }
            return m.reply(`🗑️ *تم حذف بوتك الفرعي (\`+${targetPhone}\`) وإلغاء ربطه نهائياً.*`);
        } catch (err) {
        console.error("[MUSASHI][plugins/subs/manage_sub.js] exception", err?.stack || err);
            return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
        }
    }

    // =========================================================================
    // 1. ".اعادة_اتصال" — Reconnect disconnected sub-bots
    // =========================================================================
    if (
        normCmd === normalizeArabic("اعادة_اتصال") ||
        normCmd === normalizeArabic("اتصال_فرعي") ||
        normCmd === "reconnect_sub"
    ) {
        // A user may only reconnect the exact sub-bot whose persisted owner JID matches them.
        // Do not trust the session phone/id as ownership: it can differ from the installer.
        const senderIdentity = normalizeJid(m.sender);
        const requestedPhone = args[0] ? normalizePhoneNumber(args[0]) : null;
        const targetBot = requestedPhone
            ? list.find((b) =>
                normalizePhoneNumber(b.phone || b.id) === requestedPhone || String(b.id) === String(args[0])
            )
            : list.find((b) => {
                const key = String(b.phone || b.id);
                const cfg = global.db?.subConfigs?.[key] || global.db?.subConfigs?.[String(b.id)] || {};
                const owner = normalizeJid(cfg.ownerJid);
                return Boolean(senderIdentity && owner && (
                    senderIdentity.jid === owner.jid ||
                    (senderIdentity.lid && cfg.ownerLid && senderIdentity.lid === cfg.ownerLid)
                ));
            });
        if (!targetBot) {
            return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ لا توجد نسخة فرعية مرتبطة بك أو بالرقم المحدد.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
        }

        const subKey = String(targetBot.phone || targetBot.id);
        const subCfg = global.db?.subConfigs?.[subKey] || global.db?.subConfigs?.[String(targetBot.id)] || {};
        const ownerIdentity = normalizeJid(subCfg.ownerJid);
        const isSubOwner = Boolean(
            senderIdentity && ownerIdentity && (
                senderIdentity.jid === ownerIdentity.jid ||
                (senderIdentity.lid && subCfg.ownerLid && senderIdentity.lid === subCfg.ownerLid)
            )
        );

        if (!isSubOwner) {
            return m.reply("⛔ إعادة الاتصال مسموحة فقط لمالك هذه النسخة الفرعية المسجل عند التنصيب.");
        }

        try {
            if (typeof sub.reconnect === "function") {
                await sub.reconnect(targetBot.id);
            } else {
                await sub.load?.();
            }
            return m.reply(`✅ تم إرسال طلب إعادة الاتصال للنسخة الفرعية (${targetBot.phone || targetBot.id}).`);
        } catch (err) {
        console.error("[MUSASHI][plugins/subs/manage_sub.js] exception", err?.stack || err);
            return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
        }
    }

    // =========================================================================
    // 2. ".صلاحيات_فرعي" — Control sub-bot permissions & admins
    // =========================================================================
    if (normCmd === normalizeArabic("صلاحيات_فرعي") || normCmd === normalizeArabic("مشرف_فرعي")) {
        const subKey = bot?.isSubBot ? bot.id || senderPhone : args[0]?.replace(/\D/g, "") || senderPhone;
        const subCfg = global.db?.subConfigs?.[subKey];

        if (!subCfg) {
            return m.reply("ℹ️ لا توجد نسخة فرعية مسجلة لهذا الرقم. استخدم *.تنصيب* أولاً.");
        }

        const isSubOwner = normalizeJid(subCfg.ownerJid)?.phone === senderPhone;
        if (!isMainOwner && !isSubOwner) {
            return m.reply("👑 فقط مالك النسخة الفرعية يمكنه تعديل صلاحياتها.");
        }

        const targetUser = m.mentionedJid?.[0] || m.quoted?.sender;
        if (!targetUser) {
            const admins = subCfg.admins || [];
            return m.reply(
                `🛡️ *إدارة صلاحيات النسخة الفرعية (${subKey})*\n\n` +
                    `👑 المالك: @${subCfg.ownerPhone || subKey}\n` +
                    `🌐 الوضع: ${subCfg.mode === "private" ? "خاص 🔒" : "عام 🔓"}\n` +
                    `👥 المشرفون المصرح لهم (${admins.length}):\n` +
                    (admins.length ? admins.map((a, i) => `${i + 1}. @${a.split("@")[0]}`).join("\n") : "لا يوجد") +
                    `\n\n💡 لإضافة أو إزالة مشرف في نسختك الفرعية، رد على رسالته أو منشنه مع الأمر *.مشرف_فرعي*`,
                null,
                { mentions: [subCfg.ownerJid, ...admins].filter(Boolean) }
            );
        }

        const normTarget = normalizeJid(targetUser)?.jid;
        if (!normTarget) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ تعذر قراءة معرّف المستخدم.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));

        const admins = Array.isArray(subCfg.admins) ? [...subCfg.admins] : [];
        const idx = admins.indexOf(normTarget);
        if (idx === -1) {
            admins.push(normTarget);
            global.db.subConfigs[subKey] = { ...subCfg, admins };
            return conn.sendMessage(
                m.chat,
                {
                    text: `✅ تم منح @${normTarget.split("@")[0]} صلاحية مشرف في النسخة الفرعية!`,
                    mentions: [normTarget],
                },
                { quoted: m }
            );
        } else {
            admins.splice(idx, 1);
            global.db.subConfigs[subKey] = { ...subCfg, admins };
            return conn.sendMessage(
                m.chat,
                {
                    text: `🗑️ تم سحب صلاحية المشرف من @${normTarget.split("@")[0]} في النسخة الفرعية.`,
                    mentions: [normTarget],
                },
                { quoted: m }
            );
        }
    }
};

handler.usage = ["بوتاتي", "ايقاف_بوتي", "حذف_بوتي", "اعادة_اتصال", "صلاحيات_فرعي", "مشرف_فرعي", "حد_البوتات", "حظر_تنصيب", "الغاء_حظر_تنصيب", "قائمة_حظر_التنصيب"];
handler.category = "sub";
handler.command = ["بوتاتي", "بوتي", "ايقاف_بوتي", "حذف_بوتي", "اعادة_اتصال", "اتصال_فرعي", "صلاحيات_فرعي", "مشرف_فرعي", "حد_البوتات", "حظر_تنصيب", "الغاء_حظر_تنصيب", "فك_حظر_تنصيب", "قائمة_حظر_التنصيب"];


handler.desc = "عرض حالة بوتك الفرعي";
export default handler;
