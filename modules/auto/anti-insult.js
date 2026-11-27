/**
 * MUSASHI Smart Anti-Insult System (v6 — تصنيف ثلاثي المستويات)
 * يكشف الألفاظ المسيئة بالعربية والإنجليزية مع دعم التحايل بالكتابة، بتصنيف متوازن:
 *   • خفيف  — كلمات المزاح والمشاحنات الخفيفة: مسموح دون حذف ولا عقوبة.
 *   • متوسط — إساءة واضحة: تنبيه لطيف أول مرة، وتحذير رسمي عند التكرار خلال نافذة زمنية.
 *   • شديد — الشتائم البذيئة/الجنسية/العنصرية/إساءة الأعراض والعائلات: حذف الرسالة والعقوبة حسب إعدادات المجموعة.
 * ذكاء الاكتشاف: توحيد الكتابة والتشكيل وتكرار الحروف، حدود كلمات بدل تطابق أعمى، مراعاة اللهجات،
 * واستثناء السياق التعليمي (شرح/معني/تعريف/قاموس).
 * التحذيرات موحّدة مع مضاد الروابط عبر core/warningSystem.js.
 */

import { isInstanceOwner, isDeveloper } from "../../core/config.js";
import { applyViolation } from "../../core/warningSystem.js";
import { recordSecurityEvent } from "../../core/securityLog.js";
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
    // توحيد الألف والياء والتاء + حروف فارسية/لهجات شائعة
    s = s.replace(/[\u0623\u0625\u0622\u0671]/g, "ا");
    s = s.replace(/\u0649/g, "ي").replace(/\u0629/g, "ه");
    s = s.replace(/\u06A9/g, "ك").replace(/\u067E/g, "ب").replace(/\u0686/g, "ج").replace(/\u06AF/g, "ك").replace(/\u06CC/g, "ي").replace(/\u06D2/g, "ي");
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
    // إزالة تكرار الحروف الطويل للتحايل (كسسسسمك -> كسسمك تقريبًا)
    s = s.replace(/(.)\1{2,}/g, "$1$1");
    return s;
};

// المستوى 1 — خفيف: مزاح ومشاحنات، مسموح دون أي عقوبة
const LIGHT_TEASE_WORDS = [
    // عربية (مزاح خفيف / مشاحنات)
    "حقير", "احمق", "حمار", "سخيف", "غبي", "جحش", "اهبل", "عرس", "ابله", "سط",
    // إنجليزية بنفس الخفة
    "idiot", "moron", "stupid", "dumb", "crap", "damn", "loser", "noob",
];

// المستوى 2 — متوسط: إساءة واضحة → تنبيه أول مرة وتحذير رسمي عند التكرار
const MEDIUM_INSULT_WORDS = [
    "كلب", "خنزير", "قذر", "وسخ", "تافه", "زفت", "خرا", "يلعن", "انعل", "لعنه",
    "تخس", "اهراج", "بخيل", "جبان", "فاشل",
    "piss", "sucks",
];

// المستوى 3 — شديد: بذيء/جنسي/عنصري/إساءة الأعراض والعائلات → حذف + عقوبة
const SEVERE_INSULT_WORDS = [
    // English
    "fuck", "shit", "bitch", "bastard", "asshole", "cunt", "dick", "pussy", "cock",
    "slut", "whore", "wanker", "tosser", "prick", "twat", "scum", "retard", "faggot", "motherfucker",
    // Arabic — فاحش وجنسي
    "كسامك", "كسمك", "كسمتك", "كسك", "كس", "كسها", "كس اختك", "كس امك", "شرموطة", "شرموط",
    "قحبة", "قحبه", "عاهرة", "منيوك", "منيوكة", "زب", "زبي", "طيز", "طيزك",
    "خول", "ابن المتناكة", "ابن الشرموطة", "ابن القحبة", "ابن الوسخة", "يا دياث",
    "انيك", "نيك", "متناك", "متناكة", "ساحج", "خنثى", "مخنث",
    // Arabic — سب العائلات والأعراض (عبارات)
    "يلعن امك", "يلعن اختك", "يلعن ابوك", "يلعن دينك", "عير في", "نيك امك",
];

const BADWORD_LEVELS = Object.freeze(["خفيف", "متوسط", "شديد"]);

// سياق تعليمي/معرفي: أسئلة المعني والشرح والقواميس — لا عقوبة
const EDUCATIONAL_CONTEXT_RE = /(ما|وش|ايش|ايه|شنو|شو)\s*معني|معني\s+كلم|شرح\s+كلم|تعريف\s+كلم|ترجمه\s+كلم|بالقاموس|في\s+القاموس|يعني\s+ايه|ماذا\s+يعني/u;

const PREFIX_STRIP = ["وال", "بال", "كال", "فال", "ال", "يا", "و", "ف", "ب", "ل", "ك"];
const SUFFIX_STRIP = ["ات", "ون", "ين", "هم", "هن", "كم", "كن", "ها", "ه", "ك", "ي"];

function stripAffixCandidates(token) {
    const candidates = new Set([token]);
    const collapsed = token.replace(/(.)\1+/g, "$1");
    if (collapsed !== token) candidates.add(collapsed);
    let frontier = [token, collapsed];
    for (let round = 0; round < 2; round++) {
        const next = [];
        for (const t of frontier) {
            for (const p of PREFIX_STRIP) {
                if (t.startsWith(p) && t.length - p.length >= 2) {
                    const r = t.slice(p.length);
                    if (!candidates.has(r)) { candidates.add(r); next.push(r); }
                }
            }
            for (const sfx of SUFFIX_STRIP) {
                if (t.endsWith(sfx) && t.length - sfx.length >= 2) {
                    const r = t.slice(0, t.length - sfx.length);
                    if (!candidates.has(r)) { candidates.add(r); next.push(r); }
                }
            }
        }
        frontier = next;
    }
    return [...candidates];
}

function textMatchesWord(tokens, joinedNoSpaces, word) {
    const wordNorm = normalizeArabicText(word);
    if (!wordNorm || wordNorm.length < 2) return false;
    const wordCompact = wordNorm.replace(/\s+/g, "");
    if (wordNorm.includes(" ")) {
        // عبارة متعددة الكلمات: نوافذ متتالية + النص كاملًا بدون مسافات
        const n = wordCompact.length;
        if (joinedNoSpaces.includes(wordCompact) && n >= 5) return true;
        for (let i = 0; i + 1 < tokens.length; i++) {
            for (let w = 2; w <= 3 && i + w <= tokens.length; w++) {
                if (tokens.slice(i, i + w).join("").includes(wordCompact)) return true;
            }
        }
        return false;
    }
    if (wordCompact.length >= 4) {
        // كلمة كاملة: تطابق جذر الكلمة مع مراعاة السوابق واللواحق، أو داخل رمز ملتصق
        for (const t of tokens) {
            if (stripAffixCandidates(t).some((c) => c === wordCompact || c.includes(wordCompact))) return true;
        }
        return false;
    }
    // كلمة قصيرة (حساسة للإيجابيات الكاذبة): تطابق تام مع كلمة مستقلة فقط،
    // مع تجريد سابقة التعريف «ال» أو النداء «يا» فقط — بلا تجريد لواحق حتى لا تقع كلمات مثل «الخولة»
    return tokens.some((t) => {
        let c = t;
        for (const p of ["ال", "يا"]) {
            if (c.startsWith(p) && c.length - p.length >= 2) { c = c.slice(p.length); break; }
        }
        return c === wordCompact;
    });
}

function collectMatches(tokens, joinedNoSpaces, words) {
    const found = [];
    for (const w of words) {
        if (textMatchesWord(tokens, joinedNoSpaces, w)) found.push(w);
    }
    return found;
}

function findEducationalContext(normalized) {
    return EDUCATIONAL_CONTEXT_RE.test(normalized);
}

/**
 * يصنّف نصًا إلى: none | light | medium | severe مع الكلمات المرصودة.
 * customEntries: مصفوفة أسماء (تُعامل شديدة للتوافق القديم) أو { word, level: "خفيف"|"متوسط"|"شديد" }.
 */
export function classifyInsult(text, customEntries = []) {
    if (typeof text !== "string" || !text.trim()) return { level: "none", words: [], context: "empty" };
    const normalized = normalizeArabicText(text);
    if (!normalized) return { level: "none", words: [], context: "empty" };

    const customWords = Array.isArray(customEntries) ? customEntries : [];
    const customLight = [], customMedium = [], customSevere = [];
    for (const entry of customWords) {
        if (typeof entry === "string") { customSevere.push(entry); continue; }
        const word = String(entry?.word || "").trim();
        if (!word) continue;
        if (entry?.level === "خفيف") customLight.push(word);
        else if (entry?.level === "متوسط") customMedium.push(word);
        else customSevere.push(word);
    }

    const tokens = normalized.split(" ").filter(Boolean);
    const joinedNoSpaces = tokens.join("");
    const context = findEducationalContext(normalized) ? "educational" : "normal";

    const severe = collectMatches(tokens, joinedNoSpaces, [...SEVERE_INSULT_WORDS, ...customSevere]);
    if (severe.length) return { level: context === "educational" ? "none" : "severe", words: severe, context };

    const medium = collectMatches(tokens, joinedNoSpaces, [...MEDIUM_INSULT_WORDS, ...customMedium]);
    if (medium.length) return { level: context === "educational" ? "none" : "medium", words: medium, context };

    const light = collectMatches(tokens, joinedNoSpaces, [...LIGHT_TEASE_WORDS, ...customLight]);
    if (light.length) return { level: "light", words: light, context };

    return { level: "none", words: [], context };
}

/** متوافق مع الواجهة القديمة: هل يستحق النص عقوبة؟ (شديد أو متوسط مؤكد) */
export function containsInsult(text, customWords = []) {
    const { level } = classifyInsult(text, customWords);
    return level === "severe" || level === "medium";
}

export function listDefaultInsultLevels() {
    return {
        "خفيف": [...LIGHT_TEASE_WORDS],
        "متوسط": [...MEDIUM_INSULT_WORDS],
        "شديد": [...SEVERE_INSULT_WORDS],
    };
}

export const BADWORD_LEVEL_KEYS = BADWORD_LEVELS;

// نافذة تكرار الإساءة المتوسطة: تحذير رسمي عند التكرار خلالها
const MEDIUM_STRIKE_WINDOW_MS = 15 * 60 * 1000;
const MEDIUM_STRIKES_TO_WARN = 2;

export function resetMediumStrikes(chatId, jid = null) {
    const g = global.db?.groups?.[chatId];
    if (!g?.badWordStrikes) return 0;
    if (jid) {
        delete g.badWordStrikes[jid];
        return 1;
    }
    const count = Object.keys(g.badWordStrikes).length;
    delete g.badWordStrikes;
    return count;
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
    const verdict = classifyInsult(text, customWords);
    if (verdict.level === "none" || verdict.level === "light") return false;

    if (verdict.level === "medium") {
        // إساءة متوسطة: تنبيه لطيف أول مرة، وتحذير رسمي عند التكرار الواضح خلال النافذة الزمنية
        const now = Date.now();
        const store = getScopedGroup(m.chat, bot, { create: true });
        if (!store.badWordStrikes || typeof store.badWordStrikes !== "object") store.badWordStrikes = {};
        const strike = store.badWordStrikes[m.sender] || { count: 0, lastAt: 0 };
        if (now - strike.lastAt > MEDIUM_STRIKE_WINDOW_MS) strike.count = 0;
        strike.count += 1;
        strike.lastAt = now;
        store.badWordStrikes[m.sender] = strike;
        global.db?.touch?.();

        if (strike.count < MEDIUM_STRIKES_TO_WARN) {
            recordSecurityEvent({
                chatId: m.chat,
                sender: m.sender,
                type: "antibad",
                reason: "إساءة خفيفة-متوسطة (تنبيه)",
                action: "medium_notice",
                count: strike.count,
            });
            try {
                await m.reply(
                    `🙂 ياليت نحافظ على جو المشاحنات الخفيفة.\n` +
                    `⚠️ لاحظت إساءة واضحة — التكرار خلال فترة قصيرة سيصبح تحذيرًا رسميًا في المجموعة.`
                );
            } catch {}
            return false;
        }
        delete store.badWordStrikes[m.sender];
        global.db?.touch?.();
        await applyViolation(conn, m, { reasonLabel: "إساءة متوسطة متكررة داخل المجموعة", violationType: "antibad", bot });
        return true;
    }

    // شديد: حذف + عقوبة حسب إعدادات المجموعة
    m.__musashiSpamBlocked = true;
    await applyViolation(conn, m, { reasonLabel: "السب والشتم داخل المجموعة", violationType: "antibad", bot });
    return true;
}
