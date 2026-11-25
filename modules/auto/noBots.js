import { isInstanceOwner, isDeveloper } from "../../core/config.js";
import { extractMessageText } from "./anti-link.js";
import { isFeatureEnabled } from "../../core/features.js";
import { isBotSelfParticipant } from "../../core/botDiscovery.js";
import { getScopedGroup, isUnscopedSubBot, resolveBotScope } from "../../core/botScope.js";
import { handleAntiBotMessageObservation, handleAntiBotVerificationMessage } from "../../core/antiBot.js";

// A practical starter dictionary. Group admins can extend it with customBadwords.
const BAD_WORDS = [
    // Arabic insults and profanity (common spelling variants are normalized below).
    "غبي", "غبية", "اغبياء", "حمار", "حمارة", "كلب", "كلبة", "كلاب",
    "حيوان", "حيوانة", "قذر", "قذرة", "وسخ", "وسخة", "حقير", "حقيرة",
    "تافه", "تافهة", "منحط", "منحطة", "سافل", "سافلة", "لعنة", "ملعون",
    "يلعن", "اللعنة", "شرموط", "شرموطة", "شراميط", "قحبة", "قحاب",
    "كس", "كسمك", "كسختك", "طيز", "زب", "زبي", "منيوك", "منيوكة",
    "متناك", "متناكة", "خول", "خ*ل", "عرص", "معرص", "نيك", "ينك",
    // Explicit profanity requested by the group owner, including common variants.
    "قحبه", "قحبة", "قحبات", "قحبتك", "قحاب",
    "منيوك", "منيوكة", "منيوكين", "منيوكك",
    "انيك", "أنيك", "انيكك", "أنيكك", "نيكك",
    "انيك امك", "أنيك أمك", "نيك امك", "نيك أمك", "كسمك", "كس امك", "كس أمك",
    "كس اختك", "كس أختك", "كسختك", "كسك",
    "طيزك", "طيزكم", "طيزها", "طيزه", "زبك", "زبه", "زبي",
    "كل خرا", "يا خرا", "خرا", "خ**ا", "خرا عليك", "ابن الكلب", "ابن الحرام",
    // English
    "fuck", "fucking", "shit", "bitch", "bastard", "asshole", "motherfucker",
];

function normalizeArabic(value) {
    return String(value || "")
        .toLocaleLowerCase()
        .normalize("NFKC")
        .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
        .replace(/[أإآٱ]/g, "ا")
        .replace(/ى/g, "ي")
        .replace(/ؤ/g, "و")
        .replace(/ئ/g, "ي")
        // Remove punctuation/emoji inserted between letters: ك.ل.ب -> كل ب -> كل ب
        .replace(/([\p{L}\p{N}])[\p{P}\p{S}]+(?=[\p{L}\p{N}])/gu, "$1")
        // Collapse character flooding: غببببي -> غبي
        .replace(/([\p{L}])\1{1,}/gu, "$1")
        .replace(/\s+/g, " ")
        .trim();
}

function containsBadWord(text, words) {
    const normalized = normalizeArabic(text);
    if (!normalized) return false;
    return words.some(word => {
        const candidate = normalizeArabic(word);
        if (!candidate) return false;
        const escaped = candidate.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        // Whole word/phrase matching avoids deleting innocent words containing a short substring.
        return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, "iu").test(normalized);
    });
}


export default async function before(m, { conn, bot } = {}) {
    // Unscoped sub-bots stay fail-closed; scoped sub-bots (with subId) run in their own isolated workspace.
    if (isUnscopedSubBot(bot)) return false;
    if (!m?.isGroup) return false;
    if (m.fromMe || m.key?.fromMe || isBotSelfParticipant({ id: m.sender }, conn)) return false;

    const g = getScopedGroup(m.chat, bot, { create: false });
    if (!g) return false;

    const isSub = resolveBotScope(bot).isSubBot;
    const privileged = Boolean(
        m.isOwner || m.isAdmin || isInstanceOwner(m.sender, { bot, conn }) || (!isSub && isDeveloper(m.sender))
    );
    if (privileged) return false;

    // التحقق البشري النشط لمضاد البوتات: يمنع تجاوز التحقق قبل إتمامه
    if (isFeatureEnabled("antibot", { chatId: m.chat, isGroup: true, bot })) {
        try {
            const verRes = await handleAntiBotVerificationMessage(m, { conn, bot });
            if (verRes?.handled) return true;
        } catch (error) {
            console.error("[anti-bot] verification error:", error?.message || error);
        }
    }

    // مضاد البوتات: رصد المؤشرات التقنية في وضع المراجعة (يسجّل ويبلّغ المالك ومجموعات الإدارة المعزولة بدون طرد تلقائي أو حذف رسائل الأعضاء الحقيقيين)
    if (isFeatureEnabled("antibot", { chatId: m.chat, isGroup: true, bot })) {
        try {
            await handleAntiBotMessageObservation(m, { conn, bot });
        } catch (error) {
            console.error("[anti-bot] observation error:", error?.message || error);
        }
    }

    if (isFeatureEnabled("anticontact", { chatId: m.chat, isGroup: true, bot })) {
        const msgObj = m.message || {};
        const hasContact = Boolean(msgObj.contactMessage || msgObj.contactsArrayMessage || m.mtype === "contactMessage");
        if (hasContact) {
            try {
                if (m.key) await conn.sendMessage(m.chat, { delete: m.key });
                await conn.sendMessage(m.chat, {
                    text: `📇 *مضاد جهات الاتصال:* @${String(m.sender || "").split("@")[0]} يمنع إرسال جهات الاتصال في هذه المجموعة.`,
                    mentions: m.sender ? [m.sender] : [],
                });
            } catch (error) {
                console.error("Anti-contact action failed:", error?.message || error);
            }
            return true;
        }
    }

    if (isFeatureEnabled("antibad", { chatId: m.chat, isGroup: true, bot })) {
        const text = extractMessageText(m);
        const customBad = Array.isArray(g.customBadwords) ? g.customBadwords : [];
        if (text.trim() && containsBadWord(text, [...BAD_WORDS, ...customBad])) {
            try {
                if (m.key) await conn.sendMessage(m.chat, { delete: m.key });
                await conn.sendMessage(m.chat, {
                    text: `🚫 *مضاد الشتائم:* @${String(m.sender || "").split("@")[0]} يرجى الالتزام بالأدب واحترام قوانين المجموعة.`,
                    mentions: m.sender ? [m.sender] : [],
                });
            } catch (error) {
                console.error("Anti-badwords action failed:", error?.message || error);
            }
            return true;
        }
    }

    return false;
}

export { normalizeArabic, containsBadWord };
