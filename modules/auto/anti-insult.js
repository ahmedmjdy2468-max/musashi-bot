/**
 * MUSASHI Anti-Insult System
 * يكشف الألفاظ المسيئة بالعربية والإنجليزية مع دعم التحايل بالكتابة.
 * التحذيرات موحدة مع مضاد الروابط عبر system/warningSystem.js
 */

import { isInstanceOwner, isDeveloper } from "../../core/config.js";
import { applyViolation } from "../../core/warningSystem.js";
import { extractMessageText } from "./anti-link.js";
import { isFeatureEnabled } from "../../core/features.js";
import { getScopedGroup, isUnscopedSubBot, resolveBotScope } from "../../core/botScope.js";

const normalizeArabicText = (text) => {
    if (!text) return "";
    let s = String(text).toLowerCase();
    // إزالة التشكيل والتطويل
    s = s.replace(/[\u064B-\u065F\u0670\u0640]/g, "");
    // محارف غير مرئية
    s = s.replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\u200B-\u200D\uFEFF\u061C]/g, "");
    // توحيد الألف والياء والتاء
    s = s.replace(/[أإآٱ]/g, "ا");
    s = s.replace(/ى/g, "ي").replace(/ة/g, "ه");
    // استبدالات شائعة للتحايل
    s = s
        .replace(/0/g, "o")
        .replace(/1/g, "ا")
        .replace(/3/g, "ع")
        .replace(/5/g, "خ")
        .replace(/7/g, "ح")
        .replace(/8/g, "ق")
        .replace(/@/g, "a")
        .replace(/\$/g, "s");
    // إزالة الرموز مع الإبقاء على الحروف والأرقام والمسافات
    s = s.replace(/[^\u0600-\u06FFa-z0-9\s]/g, " ");
    s = s.replace(/\s+/g, " ").trim();
    // إزالة تكرار الحروف الطويل للتحايل (كسسسسمك -> كسمك تقريباً)
    s = s.replace(/(.)\1{2,}/g, "$1$1");
    return s;
};

const DEFAULT_INSULT_WORDS = [
    // English
    "fuck", "shit", "bitch", "bastard", "asshole", "idiot", "moron", "stupid", "dumb",
    "crap", "damn", "piss", "cunt", "dick", "pussy", "cock", "slut", "whore",
    "wanker", "tosser", "prick", "twat", "scum", "retard", "faggot", "motherfucker",
    // Arabic common
    "كسامك", "كسمك", "كسك", "كسها", "كس اختك", "كس امك", "شرموطة", "شرموط",
    "قحبة", "قحبه", "عاهرة", "منيوك", "منيوكة", "زب", "زبي", "طيز", "طيزك",
    "خول", "يا خول", "يا كلب", "يا حمار", "يا غبي", "يا اهبل", "يا عرص",
    "ابن المتناكة", "ابن الشرموطة", "ابن القحبة", "ابن الوسخة", "يا ديوث",
    "يلعن", "انعل", "انيك", "نيك", "متناك", "متناكة", "خراء", "خرا",
];

export function containsInsult(text, customWords = []) {
    if (typeof text !== "string" || !text.trim()) return false;
    const normalized = normalizeArabicText(text);
    if (!normalized) return false;

    const allWords = [...DEFAULT_INSULT_WORDS, ...(Array.isArray(customWords) ? customWords : [])];
    for (const word of allWords) {
        const wordNorm = normalizeArabicText(word);
        if (!wordNorm || wordNorm.length < 2) continue;
        if (normalized.includes(wordNorm)) return true;
        // بدون مسافات
        if (normalized.replace(/\s+/g, "").includes(wordNorm.replace(/\s+/g, ""))) return true;
    }
    return false;
}

export default async function before(m, { conn, bot } = {}) {
    if (isUnscopedSubBot(bot)) return false;
    if (!m?.isGroup) return false;
    if (m?.isBaileys || m?.fromMe) return false;

    const g = getScopedGroup(m.chat, bot, { create: false }) || {};
    const enabled = isFeatureEnabled("antibad", { chatId: m.chat, isGroup: true, bot });
    if (!enabled) return false;

    const isSub = resolveBotScope(bot).isSubBot;
    const privileged = Boolean(
        m.isOwner || m.isAdmin || isInstanceOwner(m.sender, { bot, conn }) || (!isSub && isDeveloper(m.sender))
    );
    if (privileged) return false;

    const text = extractMessageText(m);
    const customWords = g.customInsultWords || g.badWords || [];
    if (!containsInsult(text, customWords)) return false;

    m.__musashiSpamBlocked = true;
    await applyViolation(conn, m, { reasonLabel: "السب والشتم داخل المجموعة", violationType: "antibad", bot });
    return true;
}
