/**
 * 🔱 MUSASHI BOT · core/messageTemplates.js
 * رسائل النظام القابلة للتخصيص من صاحب البوت (الأساسي أو الفرعي).
 * - التخزين: scopedSettings.messageTemplates (معزول بين البوت الأساسي والفرعي).
 * - المتغيرات المدعومة داخل النص: {user} {nickname} {group} {link} {rules} {welcome}
 */
import { getScopedSettings } from "./botScope.js";

export const MESSAGE_TEMPLATE_KEYS = Object.freeze([
    "welcome_registered_group",
    "private_acceptance",
    "group_invite",
    "reception_prompt",
]);

export const MESSAGE_TEMPLATE_META = Object.freeze({
    welcome_registered_group: {
        label: "ترحيب العضو المسجّل في الجروب",
        hint: "المتغيرات: {user} رقم العضو · {nickname} اللقب",
        sample: (v) =>
            `🌸 أهلاً وسهلاً @${v.user} في هذه المجموعة!\n🎭 اللقب: *${v.nickname}*\nنتمنى لك وقتاً ممتعاً معنا ⚔️💜`,
    },
    private_acceptance: {
        label: "رسالة القبول الخاصة (الرابط + القوانين)",
        hint: "المتغيرات: {nickname} اللقب · {link} الرابط · {rules} القوانين · {welcome} نص الترحيب",
        sample: (v) =>
            `🫧 *تم قبولك في الاستقبال*\n\nلقبك: *${v.nickname}*\n\nرابط المجموعة الأساسية:\n${v.link}\n\n${v.welcome}\n\n${v.rules}`,
    },
    group_invite: {
        label: "رسالة رابط الدعوة داخل الجروبات (بدون قوانين)",
        hint: "المتغيرات: {group} اسم الجروب · {link} الرابط",
        sample: (v) =>
            `╭───⌯ ${v.group} ⌯───\n┃ 🔗 رابط الانضمام:\n┃ ${v.link}\n╰──────────────`,
    },
    reception_prompt: {
        label: "رسالة اختيار اللقب لعضو الاستقبال",
        hint: "المتغيرات: {user} رقم العضو",
        sample: (v) =>
            `@${v.user}\n🌸 أهلاً بك في الاستقبال!\n\n1) اختر لقب شخصية أنمي واكتبه هنا مباشرة.\nمثال: ياماتو\n||اكتب اللقب هنا مباشرة - بدون منشن ولا ريبلاي.||\n\nبعدها سنسألك عن الشخص الذي أضافك.`,
    },
});

function templatesStore(bot) {
    const settings = getScopedSettings(bot) || {};
    if (!settings.messageTemplates || typeof settings.messageTemplates !== "object") settings.messageTemplates = {};
    return settings.messageTemplates;
}

export function isTemplateCustomized(bot, key) {
    if (!MESSAGE_TEMPLATE_KEYS.includes(key)) return false;
    return Boolean(templatesStore(bot)[key]);
}

export function getTemplateText(bot, key, vars = {}) {
    const custom = templatesStore(bot)[key];
    const meta = MESSAGE_TEMPLATE_META[key];
    const text = typeof custom === "string" && custom.trim() ? custom : (meta ? meta.sample(vars) : "");
    return renderTemplateVars(text, vars);
}

export function renderTemplateVars(text, vars = {}) {
    return String(text || "").replace(/\{(user|nickname|group|link|rules|welcome)\}/gu, (_, name) => {
        const value = vars[name];
        return value === undefined || value === null ? "" : String(value);
    });
}

export function setTemplate(bot, key, text) {
    if (!MESSAGE_TEMPLATE_KEYS.includes(key)) return { ok: false, error: "⚠️ مفتاح الرسالة غير معروف. اكتب .الرسائل لعرض المفاتيح." };
    const value = String(text || "").trim();
    if (value.length < 3) return { ok: false, error: "⚠️ النص قصير جداً (3 أحرف على الأقل)." };
    if (value.length > 3000) return { ok: false, error: "⚠️ النص طويل جداً (الحد الأقصى 3000 حرف)." };
    templatesStore(bot)[key] = value;
    try { global.db?.flushSync?.(); } catch {}
    return { ok: true, key };
}

export function clearTemplate(bot, key) {
    if (!MESSAGE_TEMPLATE_KEYS.includes(key)) return { ok: false, error: "⚠️ مفتاح الرسالة غير معروف. اكتب .الرسائل لعرض المفاتيح." };
    delete templatesStore(bot)[key];
    try { global.db?.flushSync?.(); } catch {}
    return { ok: true, key };
}
