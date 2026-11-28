/**
 * MUSASHI Smart Anti-Insult System (v6 — تصنيف ثلاثي المستويات)
 * يكشف الألفاظ المسيئة بالعربية والإنجليزية مع دعم التحايل بالكتابة، بتصنيف متوازن:
 *   • خفيف  — كلمات المزاح والمشاحنات الخفيفة: مسموح دون حذف ولا عقوبة.
 *   • متوسط — إساءة واضحة: سلّم تدريجي (تحذير بسيط ← تحذير أخير ← كتم مؤقت ← عقوبة المجموعة) مع تصفير تلقائي للسجل.
 *   • شديد — الشتائم البذيئة/الجنسية/العنصرية/إساءة الأعراض والعائلات: حذف الرسالة والعقوبة حسب إعدادات المجموعة.
 * ذكاء الاكتشاف: توحيد الكتابة والتشكيل وتكرار الحروف، حدود كلمات بدل تطابق أعمى، مراعاة اللهجات،
 * واستثناء السياق التعليمي (شرح/معني/تعريف/قاموس).
 * التحذيرات موحّدة مع مضاد الروابط عبر core/warningSystem.js.
 */

import { isInstanceOwner, isDeveloper } from "../../core/config.js";
import { applyViolation, addWarning } from "../../core/warningSystem.js";
import { formatUnifiedReply } from "../../core/theme.js";
import { getAntibadConfig, pushBadWordLog } from "../../core/groupTools.js";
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
        .replace(/[1\u0661]/g, "ا")
        .replace(/[2\u0662]/g, "ا")
        .replace(/[3\u0663]/g, "ع")
        .replace(/[4\u0664]/g, "ف")
        .replace(/[5\u0665]/g, "خ")
        .replace(/[6\u0666]/g, "ط")
        .replace(/[7\u0667]/g, "ح")
        .replace(/[8\u0668]/g, "ق")
        .replace(/[9\u0669]/g, "ص")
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

/* ═══════════════ سلّم العقوبات التدريجي (متوسط) + إعدادات وسجل المجموعة ═══════════════ */

const QUOTED_RE = /[«][^»]*[»]|[\u201C][^\u201D]*[\u201D]|["][^"\n]*["]|[﴾][^﴿]*[﴿]/gu;

/** يزيل المقاطع المقتبسة لتمييز النقاش/الاقتباس عن الإساءة المباشرة */
function quoteStrippedText(text) {
    return String(text || "").replace(QUOTED_RE, " ");
}

export function getAntibadOffenses(chatId) {
    const o = global.db?.groups?.[chatId]?.badWordOffenses;
    return o && typeof o === "object" ? { ...o } : {};
}

/** تصفير شامل لحالة المجموعة (عدّادات المخالفات + الكتم المؤقت) — للاختبارات والتصفير اليدوي الكامل */
export function resetAntibadState(chatId, jid = null) {
    const g = global.db?.groups?.[chatId];
    if (!g) return 0;
    let n = 0;
    if (jid) {
        if (g.badWordOffenses?.[jid]) { delete g.badWordOffenses[jid]; n = 1; }
        if (g.antibadTempMutes?.[jid]) delete g.antibadTempMutes[jid];
    } else {
        n = Object.keys(g.badWordOffenses || {}).length;
        delete g.badWordOffenses;
        delete g.antibadTempMutes;
    }
    delete g.badWordStrikes; // بقايا النسخة القديمة
    global.db?.touch?.();
    return n;
}

function ensureOffensesStore(g) {
    if (!g.badWordOffenses || typeof g.badWordOffenses !== "object") g.badWordOffenses = {};
    return g.badWordOffenses;
}

/** يعالج الكتم المؤقت: ينتهي فيُلغى تلقائيًا، وما زال ساريًا يعيد until */
function sweepTempMute(g, jid, now) {
    const map = g.antibadTempMutes;
    if (!map || typeof map !== "object" || !map[jid]) return null;
    if (now >= Number(map[jid])) {
        delete map[jid];
        if (Array.isArray(g.mute)) g.mute = g.mute.filter((x) => x !== jid);
        global.db?.touch?.();
        return null;
    }
    return Number(map[jid]);
}

function musashiNotice(text, mentions = []) {
    return { text: formatUnifiedReply(text, "منع الشتائم", "🛡️"), mentions };
}

async function sendNotice(conn, m, text, mentions = []) {
    try {
        if (typeof conn?.sendMessage === "function") {
            await conn.sendMessage(m.chat, { text, mentions }, { quoted: m });
        } else {
            await m.reply(text);
        }
    } catch {}
}

function tag(jid) {
    return `@${String(jid).split("@")[0]}`;
}

export default async function before(m, { conn, bot } = {}) {
    if (isUnscopedSubBot(bot)) return false;
    if (!m?.isGroup) return false;
    if (m?.isBaileys || m?.fromMe) return false;

    const enabled = isFeatureEnabled("antibad", { chatId: m.chat, isGroup: true, bot });
    if (!enabled) return false;

    const now = Date.now();
    const g = getScopedGroup(m.chat, bot, { create: false }) || {};
    const cfg = getAntibadConfig(m.chat);

    // الكتم المؤقت: رسائل المكتَم تُحذف، وعند انتهاء المدة يُرفع الكتم تلقائيًا
    const mutedUntil = sweepTempMute(g, m.sender, now);
    if (mutedUntil) {
        try { await conn?.sendMessage?.(m.chat, { delete: m.key }); } catch {}
        return true;
    }

    // الاستثناءات: مالك البوت/المطوّر معفون دائمًا، والمشرفون معفون ما لم يفعّل المالك عقوبة_المشرفين
    const isSub = resolveBotScope(bot).isSubBot;
    const isGlobalOwner = Boolean(
        m.isOwner || isInstanceOwner(m.sender, { bot, conn }) || (!isSub && isDeveloper(m.sender))
    );
    if (isGlobalOwner) return false;
    if (m.isAdmin && !cfg.punishAdmins) return false;

    const rawText = extractMessageText(m);
    const customWords = g.customInsultWords || g.badWords || [];
    const verdict = classifyInsult(rawText, customWords);
    if (verdict.level === "none" || verdict.level === "light") return false;

    // الاقتباسات والنقاش: إذا اختفت الإساءة المتوسطة بإزالة المقاطع المقتبسة → لا عقوبة
    if (verdict.level === "medium") {
        const stripped = classifyInsult(quoteStrippedText(rawText), customWords);
        if (stripped.level === "none" || stripped.level === "light") {
            pushBadWordLog(m.chat, { jid: m.sender, level: "متوسط", words: verdict.words.join("، "), action: "quote_exempt" });
            return false;
        }
    }

    const store = getScopedGroup(m.chat, bot, { create: true });
    const wordLabel = verdict.words.length ? `«${verdict.words[0]}»` : "لغة مسيئة";

    // ═══ شديد: حذف فوري + عقوبة مباشرة حسب إعدادات المجموعة ═══
    if (verdict.level === "severe") {
        m.__musashiSpamBlocked = true;
        pushBadWordLog(m.chat, { jid: m.sender, level: "شديد", words: verdict.words.join("، "), action: "group_punish" });
        const res = await applyViolation(conn, m, { reasonLabel: "السب والشتيم داخل المجموعة", violationType: "antibad", punishAdmins: cfg.punishAdmins, bot });
        pushBadWordLog(m.chat, { jid: m.sender, level: "شديد", words: "", action: `punished:${res?.action || "warn"}` });
        return true;
    }

    // ═══ متوسط: سلّم تدريجي مع تصفير تلقائي بعد resetHours ═══
    const offenses = ensureOffensesStore(store);
    const entry = offenses[m.sender] && typeof offenses[m.sender] === "object" ? { ...offenses[m.sender] } : { count: 0, lastAt: 0 };
    if (now - Number(entry.lastAt) > cfg.resetHours * 3600 * 1000) entry.count = 0;
    entry.count += 1;
    entry.lastAt = now;
    store.badWordOffenses[m.sender] = entry;
    global.db?.touch?.();

    if (entry.count === 1) {
        // المخالفة الأولى: تحذير بسيط بلا حذف
        pushBadWordLog(m.chat, { jid: m.sender, level: "متوسط", words: verdict.words.join("، "), action: "simple_warning" });
        recordSecurityEvent({ chatId: m.chat, sender: m.sender, type: "antibad", reason: "إساءة متوسطة (تحذير بسيط)", action: "simple_warning", count: 1 });
        const { text, mentions } = musashiNotice(
            `🟣 *تحذير بسيط* ${tag(m.sender)}\n` +
            `🟡 السبب: إساءة واضحة ${wordLabel}\n` +
            `🟡 العقوبة: لا شيء الآن — التكرار يعني تحذيرًا أخيرًا`,
            [m.sender]
        );
        await sendNotice(conn, m, text, mentions);
        return false;
    }

    if (entry.count === 2) {
        // المخالفة الثانية: تحذير أخير + حذف + تحذير رسمي في السجل الموحد
        pushBadWordLog(m.chat, { jid: m.sender, level: "متوسط", words: verdict.words.join("، "), action: "final_warning" });
        recordSecurityEvent({ chatId: m.chat, sender: m.sender, type: "antibad", reason: "إساءة متوسطة متكررة (تحذير أخير)", action: "final_warning", count: 2 });
        try { await conn?.sendMessage?.(m.chat, { delete: m.key }); } catch {}
        addWarning(m.chat, m.sender, "تحذير أخير: إساءة متوسطة متكررة", bot);
        const { text, mentions } = musashiNotice(
            `🟣 *تحذير أخير* ${tag(m.sender)}\n` +
            `🟡 السبب: تكرار الإساءة ${wordLabel}\n` +
            `🟡 العقوبة القادمة: كتم مؤقت (${cfg.muteMinutes} دقيقة)`,
            [m.sender]
        );
        await sendNotice(conn, m, text, mentions);
        return true;
    }

    if (entry.count === 3) {
        // المخالفة الثالثة: كتم مؤقت
        if (!store.antibadTempMutes || typeof store.antibadTempMutes !== "object") store.antibadTempMutes = {};
        store.antibadTempMutes[m.sender] = now + cfg.muteMinutes * 60 * 1000;
        const muteList = Array.isArray(store.mute) ? store.mute : [];
        if (!muteList.includes(m.sender)) store.mute = [...muteList, m.sender];
        global.db?.touch?.();
        pushBadWordLog(m.chat, { jid: m.sender, level: "متوسط", words: verdict.words.join("، "), action: `temp_mute:${cfg.muteMinutes}m` });
        recordSecurityEvent({ chatId: m.chat, sender: m.sender, type: "antibad", reason: "إساءة متوسطة متكررة (كتم مؤقت)", action: "temp_mute", count: 3 });
        try { await conn?.sendMessage?.(m.chat, { delete: m.key }); } catch {}
        const { text, mentions } = musashiNotice(
            `🟣 *كتم مؤقت* ${tag(m.sender)}\n` +
            `🟡 السبب: إصرار على الإساءة ${wordLabel}\n` +
            `🟡 المدة: ${cfg.muteMinutes} دقيقة — ثم يُرفع تلقائيًا`,
            [m.sender]
        );
        await sendNotice(conn, m, text, mentions);
        return true;
    }

    // المخالفات الأربع فأكثر: عقوبة مباشرة حسب إعدادات المجموعة عبر النظام الموحد
    pushBadWordLog(m.chat, { jid: m.sender, level: "متوسط", words: verdict.words.join("، "), action: "group_punish" });
    try { await conn?.sendMessage?.(m.chat, { delete: m.key }); } catch {}
    const res = await applyViolation(conn, m, { reasonLabel: "إساءة متوسطة متكررة داخل المجموعة", violationType: "antibad", punishAdmins: cfg.punishAdmins, bot });
    pushBadWordLog(m.chat, { jid: m.sender, level: "متوسط", words: "", action: `punished:${res?.action || "warn"}` });
    return true;
}
