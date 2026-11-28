import os from "os";
import { IDENTITY, getThemeImage, createAdReplyContext, formatStatusBadge } from "../../core/theme.js";
import { resolveInstanceOwner, isInstanceOwner } from "../../core/config.js";
import { normalizeCommandKey } from "../../core/normalizeArabic.js";
import settingsHandler from "../admin/settings.js";

import { withPrimaryGuard } from "../../core/primaryGuard.js";
function formatUptime(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

const MODE_SUBCOMMANDS = new Set([
    "عام", "public", "خاص", "private",
    "تشغيل_الترحيب", "ايقاف_الترحيب",
    "تشغيل_الحماية", "ايقاف_الحماية",
    "تشغيل_روابط", "ايقاف_روابط",
    "تشغيل_سبام", "ايقاف_سبام",
    "تشغيل_شتايم", "ايقاف_شتايم",
    "تفعيل_مضاد_البوتات", "تشغيل_مضاد_البوتات", "ايقاف_مضاد_البوتات", "تعطيل_مضاد_البوتات",
    "تشغيل_فرعي", "تشغيل_التنصيب", "ايقاف_فرعي", "ايقاف_التنصيب",
    "اسم_المالك", "احصائيات", "stats",
]);

const handler = async (m, { conn, bot, args = [], command, text }) => {
    const instance = resolveInstanceOwner({ bot, conn });
    const hasOwnerAccess = Boolean(m.isOwner || isInstanceOwner(m.sender, { bot, conn }));
    const isMainBot = bot?.isSubBot !== true;

    const subCmd = args[0]?.trim()?.toLowerCase();
    const restText = args.slice(1).join(" ").trim();

    if (!global.db.settings) global.db.settings = {};
    if (!global.db.subConfigs) global.db.subConfigs = {};
    const settings = global.db.settings;
    const chatGroup = m.isGroup ? (global.db.groups[m.chat] ||= {}) : {};

    // Handle direct owner name change command ".اسم_المالك <الاسم>"
    if (command === "اسم_المالك") {
        if (!hasOwnerAccess) {
            return m.reply("👑 هذا الإعداد خاص بمالك النسخة فقط.");
        }
        const newName = text?.trim();
        if (!newName) {
            return m.reply(`✏️ اكتب الاسم الجديد بعد الأمر:\nمثال: *.اسم_المالك ${instance.ownerName}*`);
        }
        if (instance.isSubBot) {
            global.db.subConfigs[instance.instanceId] = {
                ...(global.db.subConfigs[instance.instanceId] || {}),
                ownerName: newName
            };
        } else {
            settings.ownerName = newName;
            settings.customOwnerName = true;
            if (bot?.config?.owners?.[0]) {
                bot.config.owners[0].name = newName;
            }
        }
        return m.reply(`✅ تم تحديث اسم مالك النسخة إلى: *${newName}*`);
    }

    // دمج .تفعيل مع .الوضع — نفس اللوحة بنمط الوضع، مع الحفاظ على .تفعيل <ميزة> لتشغيل/إطفاء الميزات
    const mergedToggle = command === "تفعيل" || command === "التفعيل";
    if (mergedToggle && args.length) {
        const firstKey = normalizeCommandKey(args[0]);
        if (!MODE_SUBCOMMANDS.has(firstKey)) {
            return settingsHandler(m, { conn, bot, command: "تفعيل", text: args.join(" "), args });
        }
    }

    // Sub-commands for ".الوضع <خيار>"
    if (subCmd) {
        if (!hasOwnerAccess) {
            return m.reply("👑 لوحة إعدادات الوضع خاصة بمالك النسخة فقط.");
        }

        let responseMsg = null;

        switch (subCmd) {
            case "عام":
            case "public":
                if (instance.isSubBot) {
                    global.db.subConfigs[instance.instanceId].mode = "public";
                } else {
                    global.db.ownerOnly = false;
                    settings.mode = "public";
                }
                responseMsg = "🔓 *تم تفعيل الوضع العام بنجاح*\n> يمكن لجميع المستخدمين التفاعل مع البوت الآن.";
                break;

            case "خاص":
            case "private":
                if (instance.isSubBot) {
                    global.db.subConfigs[instance.instanceId].mode = "private";
                } else {
                    global.db.ownerOnly = true;
                    settings.mode = "private";
                }
                responseMsg = "🔒 *تم تفعيل الوضع الخاص بنجاح*\n> البوت يستجيب لمالك النسخة والمصرح لهم فقط.";
                break;

            case "تشغيل_الترحيب":
                if (m.isGroup) chatGroup.noWelcome = false;
                settings.noWelcome = false;
                responseMsg = "🎉 *تم تفعيل نظام الترحيب والمغادرة*";
                break;

            case "ايقاف_الترحيب":
                if (m.isGroup) chatGroup.noWelcome = true;
                else settings.noWelcome = true;
                responseMsg = "🔇 *تم إيقاف نظام الترحيب والمغادرة*";
                break;

            case "تشغيل_الحماية":
                if (m.isGroup) {
                    chatGroup.antiLink = true;
                    chatGroup.antiSpam = true;
                    chatGroup.antiBadwords = true;
                    chatGroup.antiBots = true;
                    chatGroup.antiBot = true;
                }
                settings.protectionEnabled = true;
                responseMsg = "🛡️ *تم تفعيل منظومة الحماية الشاملة (مضاد الروابط + مضاد الإزعاج + مضاد الشتائم)*";
                break;

            case "ايقاف_الحماية":
                if (m.isGroup) {
                    chatGroup.antiLink = false;
                    chatGroup.antiSpam = false;
                    chatGroup.antiBadwords = false;
                    chatGroup.antiBots = false;
                    chatGroup.antiBot = false;
                }
                settings.protectionEnabled = false;
                responseMsg = "🔓 *تم إيقاف منظومة الحماية الشاملة*";
                break;

            case "تشغيل_روابط":
                if (!m.isGroup) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ هذا الخيار يعمل داخل المجموعات فقط.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
                chatGroup.antiLink = true;
                responseMsg = "🔗 *تم تفعيل مضاد الروابط في المجموعة*";
                break;

            case "ايقاف_روابط":
                if (!m.isGroup) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ هذا الخيار يعمل داخل المجموعات فقط.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
                chatGroup.antiLink = false;
                responseMsg = "✅ *تم إيقاف مضاد الروابط في المجموعة*";
                break;

            case "تشغيل_سبام":
                if (!m.isGroup) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ هذا الخيار يعمل داخل المجموعات فقط.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
                chatGroup.antiSpam = true;
                responseMsg = "🚫 *تم تفعيل مضاد الإزعاج والسبام في المجموعة*";
                break;

            case "ايقاف_سبام":
                if (!m.isGroup) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ هذا الخيار يعمل داخل المجموعات فقط.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
                chatGroup.antiSpam = false;
                responseMsg = "✅ *تم إيقاف مضاد الإزعاج والسبام في المجموعة*";
                break;

            case "تشغيل_شتائم":
                if (!m.isGroup) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ هذا الخيار يعمل داخل المجموعات فقط.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
                chatGroup.antiBadwords = true;
                responseMsg = "🤬 *تم تفعيل مضاد الشتائم والألفاظ النابية*";
                break;

            case "ايقاف_شتائم":
                if (!m.isGroup) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ هذا الخيار يعمل داخل المجموعات فقط.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
                chatGroup.antiBadwords = false;
                responseMsg = "✅ *تم إيقاف مضاد الشتائم*";
                break;

            case "تفعيل_مضاد_البوتات":
            case "تشغيل_مضاد_البوتات":
                if (!m.isGroup) return m.reply([
      `╭─┈┈┈┈⪧ ❌ خطأ ⪨┈┈┈┈─╮`,
      `┃ هذا الخيار يعمل داخل المجموعات فقط.`,
      `╰─┈┈┈┈⪧ ⚔️ ⪨┈┈┈┈─╯`,
    ].join("\n"));
                chatGroup.antiBots = true;
                chatGroup.antiBot = true;
                responseMsg = "🤖 *تم تفعيل مضاد البوتات في المجموعة*";
                break;

            case "ايقاف_مضاد_البوتات":
            case "تعطيل_مضاد_البوتات":
                if (!m.isGroup) return m.reply([
      `╭─┈┈┈┈⪧ ❌ خطأ ⪨┈┈┈┈─╮`,
      `┃ هذا الخيار يعمل داخل المجموعات فقط.`,
      `╰─┈┈┈┈⪧ ⚔️ ⪨┈┈┈┈─╯`,
    ].join("\n"));
                chatGroup.antiBots = false;
                chatGroup.antiBot = false;
                responseMsg = "✅ *تم إيقاف مضاد البوتات في المجموعة*";
                break;

            case "تشغيل_فرعي":
            case "تشغيل_التنصيب":
                if (!isMainBot) return m.reply("⛔ تشغيل تنصيب البوتات الفرعية متاح من البوت الأساسي فقط.");
                if (!hasOwnerAccess) return m.reply("👑 هذا الإعداد خاص بمالك البوت الأساسي فقط.");
                global.db.noSub = false;
                responseMsg = "🟢 *تم فتح باب تنصيب البوتات الفرعية*";
                break;

            case "ايقاف_فرعي":
            case "ايقاف_التنصيب":
                if (!isMainBot) return m.reply("⛔ إيقاف تنصيب البوتات الفرعية متاح من البوت الأساسي فقط.");
                if (!hasOwnerAccess) return m.reply("👑 هذا الإعداد خاص بمالك البوت الأساسي فقط.");
                global.db.noSub = true;
                responseMsg = "🔴 *تم إغلاق تنصيب البوتات الفرعية*";
                break;

            case "اسم_المالك":
                if (!restText) return m.reply("✏️ اكتب الاسم الجديد: *.الوضع اسم_المالك <الاسم>*");
                if (instance.isSubBot) {
                    global.db.subConfigs[instance.instanceId].ownerName = restText;
                } else {
                    settings.ownerName = restText;
                    settings.customOwnerName = true;
                    if (bot?.config?.owners?.[0]) bot.config.owners[0].name = restText;
                }
                responseMsg = `👑 *تم تغيير اسم مالك النسخة إلى:* ${restText}`;
                break;

            case "احصائيات":
            case "stats": {
                const usedRam = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
                const totalRam = (os.totalmem() / 1024 / 1024 / 1024).toFixed(1);
                const usersCount = Object.keys(global.db?.users || {}).length;
                const groupsCount = Object.keys(global.db?.groups || {}).length;
                const subCount = global.subBots?.list?.()?.length || 0;
                const allCmds = (await bot?.getAllCommands?.()) || [];

                responseMsg = [
                    `╭─┈─┈─⟞ 📊 إحصائيات البوت ⟝─┈─┈─╮`,
                    `┃ 🔱 *البوت:* ${IDENTITY.botName}`,
                    `┃ 👑 *مالك النسخة:* ${instance.ownerName}`,
                    `┃ 👨🏻‍💻 *المطور الأصلي:* ${IDENTITY.developerName}`,
                    `┃ ⏱️ *مدة التشغيل:* ${formatUptime(process.uptime())}`,
                    `┃ 🧠 *استهلاك الرام:* ${usedRam}MB / ${totalRam}GB`,
                    `┃ 👥 *المستخدمين المسجلين:* ${usersCount}`,
                    `┃ 🛡️ *المجموعات المسجلة:* ${groupsCount}`,
                    `┃ 🟢 *البوتات الفرعية:* ${subCount}`,
                    `┃ 🎯 *ملفات الأوامر:* ${allCmds.length}`,
                    `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
                    `> *${IDENTITY.signature}*`
                ].join("\n");
                break;
            }

            default:
                return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ خيار غير معروف. اكتب *.الوضع* لعرض لوحة الإعدادات.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
        }

        if (responseMsg) {
            return m.reply(responseMsg);
        }
    }

    // Display Status Dashboard
    const isPrivate = Boolean(
        instance.isSubBot
            ? global.db?.subConfigs?.[instance.instanceId]?.mode === "private"
            : global.db?.ownerOnly || settings.mode === "private"
    );

    const welcomeEnabled = m.isGroup ? chatGroup.noWelcome === false : !settings.noWelcome;
    const antiLinkEnabled = m.isGroup ? Boolean(chatGroup.antiLink) : Boolean(settings.protectionEnabled);
    const antiSpamEnabled = m.isGroup ? Boolean(chatGroup.antiSpam) : Boolean(settings.protectionEnabled);
    const antiBadwordsEnabled = m.isGroup ? Boolean(chatGroup.antiBadwords) : Boolean(settings.protectionEnabled);
    const antiBotsEnabled = m.isGroup ? Boolean(chatGroup.antiBots || chatGroup.antiBot) : Boolean(settings.protectionEnabled);
    const protectionActive = antiLinkEnabled || antiSpamEnabled || antiBadwordsEnabled || Boolean(settings.protectionEnabled);
    const subBotsAllowed = !global.db?.noSub;

    const statusPanel = [
        `╭─┈─┈─⟞ ⚙️ لوحة إعدادات البوت ⟝─┈─┈─╮`,
        `┃ 🔱 *البوت:* ${IDENTITY.botName}`,
        `┃ 👑 *مالك النسخة:* ${instance.ownerName}`,
        `┃ 👨🏻‍💻 *المطور الأصلي:* ${IDENTITY.developerName}`,
        `┃ 🏷️ *نوع النسخة:* ${instance.isSubBot ? "فرعية 🟢" : "رئيسية 👑"}`,
        `● *وضع البوت الحالي: ${isPrivate ? "خاص 🔒" : "عام 🔓"}* — ${isPrivate ? "يرد للمالك والمصرّح لهم فقط" : "يرد للجميع"} · اضغط الزر للتبديل`,
        `┃ 🌐 *وضع البوت:* ${isPrivate ? "خاص 🔒 (للمالك فقط)" : "عام 🔓 (للجميع)"}`,
        `┃ ⚡ *حالة التشغيل:* نشط ومستقر (${formatUptime(process.uptime())})`,
        `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
        ``,
        `╭─┈─┈─⟞ 🛡️ أنظمة الحماية والتحكم ⟝─┈─┈─╮`,
        `┃ 🛡️ *حالة الحماية:* ${formatStatusBadge(protectionActive)}`,
        `┃ 🎉 *نظام الترحيب:* ${formatStatusBadge(welcomeEnabled)}`,
        `┃ 🚫 *مضاد الإزعاج والسبام:* ${formatStatusBadge(antiSpamEnabled)}`,
        `┃ 🔗 *مضاد الروابط:* ${formatStatusBadge(antiLinkEnabled)}`,
        `┃ 🤬 *مضاد الشتائم:* ${formatStatusBadge(antiBadwordsEnabled)}`,
        `┃ 🤖 *مضاد البوتات:* ${formatStatusBadge(antiBotsEnabled)}`,
        `┃ 🟢 *تنصيب الفرعي:* ${formatStatusBadge(subBotsAllowed, "مسموح 🟢", "مغلق 🔴")}`,
        `╰─┈─┈─⟞ 🟡 ⟝─┈─┈─╯`,
        `> *لتغيير اسم المالك اكتب: .اسم_المالك <الاسم>*`,
        `> *${IDENTITY.signature}*`
    ].join("\n");

    const sections = [
        {
            title: "👑 1. وضع البوت العام والخاص",
            rows: [
                { title: "🔓 تشغيل الوضع العام", description: "البوت يرد على جميع المستخدمين", id: ".الوضع عام" },
                { title: "🔒 تشغيل الوضع الخاص", description: "البوت يستجيب لمالك النسخة فقط", id: ".الوضع خاص" }
            ]
        },
        {
            title: "🎉 2. الترحيب والمغادرة",
            rows: [
                { title: "🎉 تشغيل الترحيب", description: "تفعيل ترحيب الأعضاء الجدد", id: ".الوضع تشغيل_الترحيب" },
                { title: "🔇 إيقاف الترحيب", description: "تعطيل ترحيب الأعضاء الجدد", id: ".الوضع ايقاف_الترحيب" }
            ]
        },
        {
            title: "🛡️ 3. منظومة الحماية الشاملة",
            rows: [
                { title: "🛡️ تفعيل الحماية الشاملة", description: "تفعيل مضاد الروابط والسبام والشتائم معاً", id: ".الوضع تشغيل_الحماية" },
                { title: "🔓 إيقاف الحماية الشاملة", description: "إيقاف أنظمة الحماية التلقائية", id: ".الوضع ايقاف_الحماية" },
                { title: "🔗 تفعيل مضاد الروابط", description: "حذف روابط المجموعات والقنوات", id: ".الوضع تشغيل_روابط" },
                { title: "✅ إيقاف مضاد الروابط", description: "السماح بالروابط", id: ".الوضع ايقاف_روابط" },
                { title: "🚫 تفعيل مضاد السبام والإزعاج", description: "منع التكرار والرسائل السريعة", id: ".الوضع تشغيل_سبام" },
                { title: "✅ إيقاف مضاد السبام", description: "إيقاف حماية التكرار", id: ".الوضع ايقاف_سبام" },
                { title: "🤬 تفعيل مضاد الشتائم", description: "حذف الألفاظ النابية تلقائياً", id: ".الوضع تشغيل_شتائم" },
                { title: "✅ إيقاف مضاد الشتائم", description: "إيقاف فلتر الكلمات", id: ".الوضع ايقاف_شتائم" },
{ title: "🤖 تفعيل مضاد البوتات", description: "كشف وطرد بوتات أخرى من المجموعة", id: ".الوضع تفعيل_مضاد_البوتات" },
{ title: "📴 إيقاف مضاد البوتات", description: "السماح بوجود بوتات أخرى", id: ".الوضع ايقاف_مضاد_البوتات" },
{ title: "🛡️ لوحة الحماية الكاملة", description: "فتح لوحة TOJI للأدوات الأمنية", id: ".الحماية" }
            ]
        },
        {
            title: "📊 4. البوتات الفرعية والإحصائيات",
            rows: [
                { title: "🟢 السماح بتنصيب الفرعي", description: "فتح أمر .تنصيب للأعضاء", id: ".الوضع تشغيل_فرعي" },
                { title: "🔴 إغلاق تنصيب الفرعي", description: "منع تنصيب بوتات فرعية جديدة", id: ".الوضع ايقاف_فرعي" },
                { title: "📊 عرض إحصائيات البوت", description: "عرض استهلاك النظام والمجموعات", id: ".الوضع احصائيات" }
            ]
        },
        {
            title: "⚙️ 5. تشغيل وإطفاء كل الميزات",
            rows: [
                { title: "⚙️ لوحة تشغيل وإطفاء الميزات", description: "كل ميزات هذه المحادثة بالأرقام", id: ".تحكم" },
                { title: "🤖 تشغيل مضاد البوتات", description: "كشف وطرد البوتات الأخرى", id: ".الوضع تفعيل_مضاد_البوتات" },
                { title: "🤖 إطفاء مضاد البوتات", description: "السماح بوجود بوتات أخرى", id: ".الوضع ايقاف_مضاد_البوتات" },
                { title: "📊 إحصائيات البوت", description: "الرام والمستخدمين والمدة", id: ".الوضع احصائيات" }
            ]
        }
    ];

    const img = getThemeImage(bot);
    // Always send plain text first — interactive panels often only appear on the bot phone.
    await conn.sendMessage(
        m.chat,
        {
            text: statusPanel,
            mentions: [m.sender].filter(Boolean),
            contextInfo: createAdReplyContext(m.sender, { bot, img })
        },
        { quoted: m }
    );
    if (typeof conn.sendButtonNormal === "function" && !m.isGroup) {
        try {
            await conn.sendButtonNormal(
                m.chat,
                {
                    media: { url: img },
                    mediaType: "image",
                    caption: "🎛️ قائمة التحكم — أو استخدم أوامر .الوضع",
                    buttons: [
                        { name: "quick_reply", params: { display_text: isPrivate ? "✅ الوضع الخاص مفعّل" : "🔒 تفعيل الوضع الخاص", id: ".الوضع خاص" } },
                        { name: "quick_reply", params: { display_text: isPrivate ? "🔓 تفعيل الوضع العام" : "✅ الوضع العام مفعّل", id: ".الوضع عام" } },
                        { name: "quick_reply", params: { display_text: "🔄 تحديث", id: ".الوضع" } },
                        {
                            name: "single_select",
                            params: {
                                title: "🎛️ قائمة التحكم",
                                sections
                            }
                        }
                    ],
                    mentions: [m.sender]
                },
                m
            );
        } catch (err) {
            console.error("[MUSASHI] mode buttons failed:", err?.message || err);
        }
    }
};

handler.usage = ["الوضع", "تفعيل", "تفعيل <الميزة>", "اسم_المالك"];
handler.category = "settings";
handler.command = ["الوضع", "تفعيل", "التفعيل", "اعدادات", "لوحة", "اسم_المالك"];

export default withPrimaryGuard(handler, "mode");