/**
 * 🔱 MUSASHI BOT · modules/auto/anti-spam.js
 * الحماية الشاملة المطوّرة في المكان (دون محرك مكرر):
 * - مضاد التكرار والإغراق والتشابه القريب (antispam)
 * - مضاد إغراق المنشن (antimention)
 * - مضاد النصوص التخريبية والطويلة جداً (antilong)
 * - مضاد تكرار الملصقات والوسائط (antimedia_spam)
 * مرتبطة كلها بنظام التحذيرات الموحّد والسجل الأمني مع استثناء المشرفين والمالك والـ Sub-bots.
 */
import {
    antiSpamGuard,
    extractMediaFingerprint,
    inspectMentions,
    inspectDisruptiveText,
} from "../../core/anti-spam.js";
import { extractMessageText } from "./anti-link.js";
import { isFeatureEnabled } from "../../core/features.js";
import { isInstanceOwner, isDeveloper } from "../../core/config.js";
import { applyViolation } from "../../core/warningSystem.js";
import { getScopeKey, isUnscopedSubBot, resolveBotScope } from "../../core/botScope.js";

export default async function before(m, { conn, bot } = {}) {
    if (isUnscopedSubBot(bot)) return false;
    if (!m?.isGroup || m?.isBaileys || m?.fromMe) return false;

    const isSub = resolveBotScope(bot).isSubBot;
    const privileged = Boolean(
        m.isOwner || m.isAdmin || isInstanceOwner(m.sender, { bot, conn }) || (!isSub && isDeveloper(m.sender))
    );
    if (privileged) return false;

    const chatId = m.chat;
    const scopedChatId = isSub ? `${getScopeKey(bot)}:${chatId}` : chatId;
    const text = extractMessageText(m);

    // 1) مضاد إغراق المنشن
    if (isFeatureEnabled("antimention", { chatId, isGroup: true, bot })) {
        const jidMentions = Array.isArray(m.mentionedJid) ? m.mentionedJid.length : 0;
        const inlineMentions = (text.match(/@\d{7,16}/g) || []).length;
        const mentionCount = Math.max(jidMentions, inlineMentions);
        const mentionRes = inspectMentions({ mentionCount });
        if (mentionRes.blocked) {
            m.__musashiSpamBlocked = true;
            await applyViolation(conn, m, {
                reasonLabel: `إغراق المنشن (${mentionRes.count} منشن)`,
                violationType: "antimention",
                bot,
            });
            return true;
        }
    }

    // 2) مضاد الرسائل الطويلة جداً أو التخريبية (Zalgo / محارف خفية)
    if (text && isFeatureEnabled("antilong", { chatId, isGroup: true, bot })) {
        const longRes = inspectDisruptiveText({ text });
        if (longRes.blocked) {
            m.__musashiSpamBlocked = true;
            await applyViolation(conn, m, {
                reasonLabel: "إرسال رسائل طويلة جداً أو تخريبية",
                violationType: "antilong",
                bot,
            });
            return true;
        }
    }

    // 3) مضاد تكرار الملصقات والصور والوسائط (ببصمة SHA-256 موثّقة فقط لتجنب الإنذارات الخاطئة)
    if (isFeatureEnabled("antimedia_spam", { chatId, isGroup: true, bot })) {
        const media = extractMediaFingerprint(m);
        if (media?.verified && media?.fingerprint) {
            const mediaRes = antiSpamGuard.inspectMedia({
                chatId: scopedChatId,
                sender: m.sender,
                mediaFingerprint: media.fingerprint,
                verified: media.verified,
            });
            if (mediaRes.blocked) {
                m.__musashiSpamBlocked = true;
                await applyViolation(conn, m, {
                    reasonLabel: "تكرار الملصقات أو الوسائط بشكل مزعج",
                    violationType: "antimedia_spam",
                    isDuplicate: true,
                    bot,
                });
                return true;
            }
        }
    }

    // 4) مضاد التكرار المطبّع والتشابه القريب والإغراق السريع
    if (text && isFeatureEnabled("antispam", { chatId, isGroup: true, bot })) {
        const result = antiSpamGuard.inspect({
            chatId: scopedChatId,
            sender: m.sender,
            text,
        });
        if (result.blocked) {
            m.__musashiSpamBlocked = true;
            const reasonLabel =
                result.reason === "flood"
                    ? "الإغراق السريع بالرسائل"
                    : result.reason === "near_duplicate"
                        ? "إرسال رسائل متكررة أو متشابهة بشكل مزعج"
                        : "تكرار الرسائل بشكل مزعج";
            await applyViolation(conn, m, {
                reasonLabel,
                violationType: "antispam",
                isDuplicate: Boolean(result.isDuplicate),
                bot,
            });
            return true;
        }
    }

    return false;
}
