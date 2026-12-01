/**
 * 🔱 MUSASHI BOT · modules/admin/modes.js
 * .اوضاع — لوحة أوضاع المجموعة: الحماية والترحيب وإعدادات الواتساب في مكان واحد.
 */
import { isFeatureEnabled } from "../../core/features.js";
import { getScopedGroup } from "../../core/botScope.js";
import { MENU_BORDER, creditLine, plainCreditLine } from "../../core/menuStyle.js";

const FEATURE_ROWS = [
    ["🤖", "مضاد البوتات", "antibot"],
    ["🕵️", "تحقق البوتات", "antibot_verify"],
    ["⚔️", "الطرد الفوري للبوتات", "antibot_strict"],
    ["🔗", "مضاد الروابط", "antilink"],
    ["🤬", "مضاد الشتائم", "antibad"],
    ["👑", "وضع الأدمن", "admin_only"],
    ["👻", "الوضع المخفي", "silent_mode"],
    ["🎉", "الترحيب", "welcome"],
    ["👋", "المغادرة", "goodbye"],
];

const handler = async (m, { conn, bot }) => {
    if (!m.isGroup) return m.reply("❌ هذا الأمر للمجموعات فقط.");

    const lines = [];
    for (const [icon, label, key] of FEATURE_ROWS) {
        const on = isFeatureEnabled(key, { chatId: m.chat, isGroup: true, bot });
        lines.push(`┃ ⌯ ${icon}︙ ${label}: ${on ? "✅ مفعّل" : "❌ متوقف"}`);
    }

    const group = getScopedGroup(m.chat, bot, { create: false });
    const welcomeCustom = group?.welcomeMessage;
    lines.push(`┃ ⌯ ✍️︙ رسالة ترحيب مخصصة: ${welcomeCustom ? "✅ مضبوطة" : "❌ افتراضية"}`);

    let announce = null;
    let locked = null;
    try {
        const meta = await conn.groupMetadata(m.chat);
        announce = meta?.announce;
        locked = meta?.locked;
    } catch {}

    if (announce !== null && announce !== undefined) {
        lines.push(`┃ ⌯ 🔒︙ الواتساب: ${announce ? "🔒 المشرفون فقط" : "🔓 الكل يكتب"}`);
    }
    if (locked !== null && locked !== undefined) {
        lines.push(`┃ ⌯ ✏️︙ تعديل معلومات المجموعة: ${locked ? "🔒 مشرفون فقط" : "🔓 الكل"}`);
    }

    const text = [
        MENU_BORDER,
        `*┃⌯⚙️︙ 〘 أوضاع المجموعة 〙*`,
        MENU_BORDER,
        ...lines,
        MENU_BORDER,
        `> *${creditLine()}*`,
        plainCreditLine(),
    ].join("\n");

    return conn.sendMessage(m.chat, { text }, { quoted: m });
};

handler.command = ["اوضاع", "الاوضاع"];
handler.usage = ["اوضاع"];
handler.category = "admin";
handler.group = true;
handler.admin = true;
handler.desc = "لوحة أوضاع المجموعة: الحماية والترحيب وإعدادات الواتساب";
export default handler;
