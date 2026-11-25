import { isInstanceOwner, isDeveloper } from "../../core/config.js";
import { applyViolation } from "../../core/warningSystem.js";
import { isFeatureEnabled } from "../../core/features.js";
import { isUnscopedSubBot, resolveBotScope } from "../../core/botScope.js";

const URL_PATTERN =
    /(?:https?:\/\/|www\.)[^\s<>()]+|(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|net|org|io|me|co|info|biz|xyz|app|dev|site|online|ru|ly|gg|tv|edu|gov|sa|ae|eg|uk|us|ca|de|fr|it|es|br|in|jp|cn|pk|id|tr|ir)(?:\/[^\s<>()]*)?/iu;

const INVITE_PATTERN =
    /(?:chat\.whatsapp\.com|whatsapp\.com\/channel|t\.me\/|telegram\.me\/|wa\.me\/|discord\.gg\/|discord\.com\/invite\/|bit\.ly\/|tinyurl\.com\/|cutt\.ly\/|rb\.gy\/|rebrand\.ly\/|is\.gd\/|t\.co\/|goo\.gl\/|shorturl\.at\/|xn--[a-z0-9-]+\.)/iu;

/** يلتقط روابط مكتوبة بتحايل (مسافات/نقاط زائدة بين أجزاء النطاق) */
const OBFUSCATED_PATTERN =
    /(?:h\s*t\s*t\s*p\s*s?\s*:\s*\/\s*\/)|(w\s*w\s*w\s*\.\s*[a-z0-9])/iu;

export function extractMessageText(m) {
    if (typeof m?.text === "string") return m.text;
    const root = m?.message || {};
    const queue = [root];
    const seen = new Set();
    while (queue.length) {
        const current = queue.shift();
        if (!current || typeof current !== "object" || seen.has(current)) continue;
        seen.add(current);
        for (const key of ["conversation", "text", "caption", "title", "description", "selectedDisplayText", "rowId"]) {
            if (typeof current[key] === "string" && current[key].trim()) return current[key];
        }
        for (const [key, value] of Object.entries(current)) {
            if (key === "contextInfo" || key === "quotedMessage") continue;
            if (value && typeof value === "object") queue.push(value);
        }
    }
    return "";
}

export function containsLink(text) {
    if (typeof text !== "string" || !text.trim()) return false;
    // إزالة مسافات زائدة شائعة في التحايل ثم الفحص
    const compact = text.replace(/\s+/g, " ");
    if (URL_PATTERN.test(compact) || INVITE_PATTERN.test(compact)) return true;
    if (OBFUSCATED_PATTERN.test(text)) return true;
    // نطاق بدون بروتوكول شائع
    if (/(?:^|[\s])(?:chat\.whatsapp\.com|t\.me)\/\S+/i.test(compact)) return true;
    return false;
}

export default async function before(m, { conn, bot } = {}) {
    if (isUnscopedSubBot(bot)) return false;
    if (!m?.isGroup) return false;
    if (m?.isBaileys || m?.fromMe) return false;

    if (!isFeatureEnabled("antilink", { chatId: m.chat, isGroup: true, bot })) return false;

    const isSub = resolveBotScope(bot).isSubBot;
    const privileged = Boolean(
        m.isOwner || m.isAdmin || isInstanceOwner(m.sender, { bot, conn }) || (!isSub && isDeveloper(m.sender))
    );
    if (privileged) return false;

    const text = extractMessageText(m);
    if (!containsLink(text)) return false;

    m.__musashiSpamBlocked = true;
    await applyViolation(conn, m, { reasonLabel: "إرسال (الروابط)", violationType: "antilink", bot });
    return true;
}
