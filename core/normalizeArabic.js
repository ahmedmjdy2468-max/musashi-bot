/**
 * MUSASHI BOT — تطبيع النصوص والأوامر العربية والبادئات المرنة واقتراح الأوامر المشابهة
 */

const DIRECTIONAL_AND_INVISIBLE_RE = /[\u200E\u200F\u202A-\u202E\u2066-\u2069\u200B-\u200D\uFEFF\u061C]/g;
const TASHKEEL_AND_TATWEEL_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const ALEF_VARIANTS_RE = /[أإآٱ]/g;

export function stripDirectionalMarks(str) {
    if (typeof str !== "string") return "";
    return str.replace(DIRECTIONAL_AND_INVISIBLE_RE, "");
}

export function normalizeArabic(input) {
    if (input === null || input === undefined) return "";
    return String(input)
        .replace(DIRECTIONAL_AND_INVISIBLE_RE, "")
        .replace(TASHKEEL_AND_TATWEEL_RE, "")
        .replace(ALEF_VARIANTS_RE, "ا")
        .replace(/ى/g, "ي")
        .replace(/ة/g, "ه")
        .toLowerCase()
        .trim();
}

export const DEFAULT_PREFIXES = [".", "/", "!", "#"];

/** علامات الترقيم التي قد تُلحق بالأمر بالخطأ */
const TRAILING_PUNCT_RE = /[.\u06D4؟?!،,;؛:…]+$/;

function stripTrailingPunct(word) {
    if (typeof word !== "string") return "";
    return word.replace(TRAILING_PUNCT_RE, "").trim();
}

/**
 * تحليل مرن للرسائل لاستخراج البادئة والأمر والمعاملات
 */
export function parseFlexibleCommand(rawText, configuredPrefixes = DEFAULT_PREFIXES) {
    if (typeof rawText !== "string") return null;

    const cleanedText = stripDirectionalMarks(rawText).trim();
    if (!cleanedText) return null;

    const customList = Array.isArray(configuredPrefixes)
        ? configuredPrefixes
        : configuredPrefixes
        ? [configuredPrefixes]
        : [];

    const prefixes = [...new Set([...customList, ...DEFAULT_PREFIXES])]
        .filter((p) => typeof p === "string" && p.length > 0)
        .sort((a, b) => b.length - a.length);

    for (const prefix of prefixes) {
        if (cleanedText.startsWith(prefix)) {
            const rest = cleanedText.slice(prefix.length).trim();
            if (!rest) return null;
            const [firstWord, ...args] = rest.split(/\s+/);
            const rawCommand = stripTrailingPunct(firstWord);
            const normalized = normalizeArabic(rawCommand);
            if (!normalized || /^[./!#]+$/.test(normalized)) return null;
            return { prefix, command: normalized, rawCommand, args };
        }
    }

    const [firstToken, ...args] = cleanedText.split(/\s+/);
    if (firstToken && TRAILING_PUNCT_RE.test(firstToken) && firstToken.length > 1) {
        const rawCommand = stripTrailingPunct(firstToken);
        const normalized = normalizeArabic(rawCommand);
        if (normalized && !/^[./!#]+$/.test(normalized)) {
            return { prefix: ".", command: normalized, rawCommand, args };
        }
    }

    return null;
}

export function levenshteinDistance(a, b) {
    const s = String(a || "");
    const t = String(b || "");
    if (s === t) return 0;
    if (!s.length) return t.length;
    if (!t.length) return s.length;

    const v0 = new Int32Array(t.length + 1);
    const v1 = new Int32Array(t.length + 1);
    for (let i = 0; i <= t.length; i++) v0[i] = i;
    for (let i = 0; i < s.length; i++) {
        v1[0] = i + 1;
        for (let j = 0; j < t.length; j++) {
            const cost = s[i] === t[j] ? 0 : 1;
            v1[j + 1] = Math.min(v1[j] + 1, v0[j + 1] + 1, v0[j] + cost);
        }
        for (let j = 0; j <= t.length; j++) v0[j] = v1[j];
    }
    return v1[t.length];
}

export function findClosestCommand(inputCommand, candidates = []) {
    const normInput = normalizeArabic(inputCommand);
    if (!normInput || normInput.length < 2 || !Array.isArray(candidates) || !candidates.length) {
        return null;
    }
    let bestCandidate = null;
    let bestDist = Infinity;
    for (const rawCand of candidates) {
        if (!rawCand || typeof rawCand !== "string") continue;
        const normCand = normalizeArabic(rawCand);
        if (!normCand) continue;
        if (normCand === normInput) return rawCand;
        const dist = levenshteinDistance(normInput, normCand);
        const effectiveDist =
            normCand.startsWith(normInput) || normInput.startsWith(normCand)
                ? Math.max(1, dist - 1)
                : dist;
        if (effectiveDist < bestDist) {
            bestDist = effectiveDist;
            bestCandidate = rawCand;
        }
    }
    const maxAllowedDist = normInput.length <= 3 ? 1 : normInput.length <= 6 ? 2 : 3;
    return bestDist <= maxAllowedDist ? bestCandidate : null;
}

export function normalizeCommandKey(input) {
    return normalizeArabic(String(input || "").replace(/[-\s]+/g, "_")).replace(/_+/g, "_").replace(/^_|_$/g, "");
}

/**
 * يستخرج جميع المرشحات المحتملة للأمر مرتبة من الأطول إلى الأقصر (حتى 4 كلمات)
 * لدعم الأوامر متعددة الكلمات بالمسافات مثل ".تفعيل الاستقبال" و ".تسجيل مشرف" و ".سحب شخصية".
 */
export function extractCommandCandidates(parsed, maxWords = 4) {
    if (!parsed || !parsed.command) return [];
    const tokens = [parsed.rawCommand || parsed.command, ...(Array.isArray(parsed.args) ? parsed.args : [])]
        .map((t) => String(t || "").trim())
        .filter(Boolean);
    if (!tokens.length) return [];

    const limit = Math.min(maxWords, tokens.length);
    const seen = new Set();
    const out = [];

    for (let len = limit; len >= 1; len--) {
        const joinedRaw = tokens.slice(0, len).join("_");
        const normalized = normalizeCommandKey(joinedRaw);
        if (!normalized || seen.has(normalized)) continue;
        seen.add(normalized);
        out.push({
            command: normalized,
            rawCommand: tokens.slice(0, len).join(" "),
            args: tokens.slice(len),
            wordCount: len,
        });
    }
    return out;
}

export default {
    normalizeArabic,
    normalizeCommandKey,
    stripDirectionalMarks,
    parseFlexibleCommand,
    extractCommandCandidates,
    levenshteinDistance,
    findClosestCommand,
    DEFAULT_PREFIXES,
};
