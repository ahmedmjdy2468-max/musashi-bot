/**
 * 🔱 MUSASHI BOT · core/anti-spam.js
 * نظام الحماية المتقدم ضد التكرار والإغراق (ترقية في المكان دون تكرار محركات):
 * - كشف التكرار المطابق مع تطبيع المسافات والتشكيل والرموز
 * - كشف الرسائل المتقاربة جداً دون التأثير على الكلمات الطبيعية القصيرة
 * - كشف الإغراق السريع (Burst Flood)
 * - كشف تكرار الملصقات والصور والوسائط عبر بصمتها
 * - كشف إغراق المنشن والرسائل التخريبية الطويلة/المشوّهة (Zalgo)
 * - كشف الدخول والخروج المتكرر (Membership Churn / Raid Loop)
 */

const DEFAULTS = {
    windowMs: 8_000,
    maxMessages: 6,
    duplicateWindowMs: 18_000,
    maxDuplicates: 3,
    nearDuplicateThreshold: 0.84,
    nearDuplicateMinLength: 12,
    mediaWindowMs: 20_000,
    maxMediaRepeats: 3,
    churnWindowMs: 10 * 60 * 1000,
    maxChurnEvents: 4,
    cooldownMs: 10_000,
    noticeIntervalMs: 30_000,
    maxSenders: 2_000,
};

const NATURAL_SHORT_SAFE = new Set([
    "هلا", "اهلا", "مرحبا", "السلام عليكم", "وعليكم السلام", "تمام", "طيب", "اوكي", "ok",
    "نعم", "لا", "شكرا", "يسلمو", "الله يعافيك", "امين", "آمين", "هههههههه", "ههه", "كفو",
]);

/**
 * تطبيع النص لكشف التكرار المتحايل (تجاهل التشكيل، التطويل، الرموز، المسافات الزائدة، توحيد الألف/الياء/التاء).
 */
export function normalizeSpamText(text) {
    if (typeof text !== "string") return "";
    return text
        .replace(/[\u064B-\u065F\u0670\u0640]/g, "") // تشكيل وتطويل
        .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u061C]/g, "") // محارف خفية
        .replace(/[أإآٱ]/g, "ا")
        .replace(/ى/g, "ي")
        .replace(/ة/g, "ه")
        .replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, " ") // تجاهل الرموز والنقاط والإيموجي
        .replace(/\s+/g, " ")
        .trim()
        .toLocaleLowerCase();
}

function charBigrams(str) {
    const compact = str.replace(/\s+/g, "");
    const set = new Set();
    for (let i = 0; i < compact.length - 1; i++) {
        set.add(compact.slice(i, i + 2));
    }
    return set;
}

/**
 * حساب نسبة التشابه بين نصين مطبّعين (Jaccard على الثنائيات + الكلمات).
 */
export function computeTextSimilarity(rawA, rawB) {
    const a = normalizeSpamText(rawA);
    const b = normalizeSpamText(rawB);
    if (!a || !b) return 0;
    if (a === b) return 1;

    const bgA = charBigrams(a);
    const bgB = charBigrams(b);
    if (!bgA.size || !bgB.size) return 0;

    let inter = 0;
    for (const g of bgA) {
        if (bgB.has(g)) inter += 1;
    }
    const union = bgA.size + bgB.size - inter;
    return union > 0 ? inter / union : 0;
}

function normalizeSha256(value) {
    if (!value) return "";
    let buf = null;
    if (Buffer.isBuffer(value)) {
        buf = value;
    } else if (value instanceof Uint8Array) {
        buf = Buffer.from(value);
    } else if (value instanceof ArrayBuffer) {
        buf = Buffer.from(value);
    } else if (typeof value === "object" && value.type === "Buffer" && Array.isArray(value.data)) {
        buf = Buffer.from(value.data);
    } else if (typeof value === "string") {
        const trimmed = value.trim();
        return trimmed.length >= 6 ? trimmed : "";
    }
    if (!buf || buf.length === 0) return "";
    // تجاهل البصمة الفارغة المكوّنة من أصفار فقط
    if (buf.every((b) => b === 0)) return "";
    return buf.toString("base64");
}

function unwrapMediaNode(root, key) {
    return (
        root?.[key] ||
        root?.ephemeralMessage?.message?.[key] ||
        root?.viewOnceMessage?.message?.[key] ||
        root?.viewOnceMessageV2?.message?.[key] ||
        root?.viewOnceMessageV2Extension?.message?.[key] ||
        null
    );
}

/**
 * استخراج بصمة وسائط موثّقة عبر SHA-256 للملصقات والصور والفيديوهات والصوتيات لرصد تكرارها.
 * لا يُعتبر تطابق الحجم (fileLength) ونوع MIME وحدهما دليلاً مؤكداً على التكرار؛
 * عند غياب SHA-256 تُعاد verified: false و fingerprint: null لتجنّب أي عقوبة خاطئة.
 */
export function extractMediaFingerprint(m) {
    const root = m?.message || {};
    const mediaKeys = [
        ["stickerMessage", "sticker"],
        ["imageMessage", "image"],
        ["videoMessage", "video"],
        ["audioMessage", "audio"],
        ["documentMessage", "document"],
    ];
    for (const [key, kind] of mediaKeys) {
        const node = unwrapMediaNode(root, key);
        if (!node || typeof node !== "object") continue;

        const sha = normalizeSha256(node.fileSha256) || normalizeSha256(node.fileEncSha256);
        const len = Number(node.fileLength || 0);
        const mime = String(node.mimetype || "");

        if (sha) {
            return {
                kind,
                verified: true,
                sha256: sha,
                fileLength: len,
                mimetype: mime,
                fingerprint: `${kind}:sha256:${sha}`,
            };
        }

        // تعذّر التحقق التشفيري من البصمة — نعيد verified: false و fingerprint: null لمنع العقوبة على الحجم فقط
        return {
            kind,
            verified: false,
            sha256: null,
            fileLength: len,
            mimetype: mime,
            fingerprint: null,
        };
    }
    return null;
}

/**
 * فحص إغراق المنشن.
 */
export function inspectMentions({ mentionCount = 0, maxMentions = 8 } = {}) {
    const count = Math.max(0, Number(mentionCount) || 0);
    return {
        blocked: count >= maxMentions,
        count,
        limit: maxMentions,
        reason: count >= maxMentions ? "mention_flood" : null,
    };
}

/**
 * فحص النصوص التخريبية أو الطويلة جداً أو المليئة بعلامات Zalgo / المحارف الخفية.
 */
export function inspectDisruptiveText({
    text = "",
    maxLength = 2500,
    maxCombiningMarks = 45,
    maxZeroWidth = 30,
} = {}) {
    if (typeof text !== "string" || !text) return { blocked: false, reason: null };
    if (text.length > maxLength) {
        return { blocked: true, reason: "oversized_text", length: text.length };
    }
    const combiningCount = (text.match(/[\u0300-\u036F\u0483-\u0489\u0610-\u061A\u064B-\u065F]{3,}/g) || [])
        .reduce((acc, s) => acc + s.length, 0);
    if (combiningCount >= maxCombiningMarks) {
        return { blocked: true, reason: "zalgo_disruptive", combiningCount };
    }
    const zwCount = (text.match(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g) || []).length;
    if (zwCount >= maxZeroWidth) {
        return { blocked: true, reason: "invisible_disruptive", zwCount };
    }
    return { blocked: false, reason: null };
}

export function createAntiSpamGuard(options = {}) {
    const config = { ...DEFAULTS, ...options };
    const senders = new Map();
    const mediaTrackers = new Map();
    const churnTrackers = new Map();

    const cleanup = (now) => {
        for (const [key, record] of senders) {
            if (now - record.lastSeen > config.duplicateWindowMs * 3) {
                senders.delete(key);
            }
        }
        while (senders.size > config.maxSenders) {
            senders.delete(senders.keys().next().value);
        }
        for (const [key, rec] of mediaTrackers) {
            if (now - rec.lastSeen > config.mediaWindowMs * 3) mediaTrackers.delete(key);
        }
        while (mediaTrackers.size > config.maxSenders) {
            mediaTrackers.delete(mediaTrackers.keys().next().value);
        }
        for (const [key, list] of churnTrackers) {
            const fresh = list.filter((t) => now - t <= config.churnWindowMs);
            if (!fresh.length) churnTrackers.delete(key);
            else churnTrackers.set(key, fresh);
        }
    };

    return {
        inspect({ chatId, sender, text, now = Date.now() }) {
            if (
                typeof chatId !== "string" ||
                typeof sender !== "string" ||
                typeof text !== "string"
            ) {
                return { blocked: false, notify: false, reason: null };
            }

            const normalized = normalizeSpamText(text);
            if (!normalized) return { blocked: false, notify: false, reason: null };

            const key = `${chatId}:${sender}`;
            let record = senders.get(key);

            if (!record) {
                record = {
                    messages: [],
                    lastText: "",
                    duplicateCount: 0,
                    nearDuplicateCount: 0,
                    lastSeen: now,
                    blockedUntil: 0,
                    lastNoticeAt: null,
                };
                senders.set(key, record);
            }

            record.messages = record.messages.filter(
                (timestamp) => now - timestamp <= config.windowMs,
            );

            const withinDupWindow = now - record.lastSeen <= config.duplicateWindowMs;
            const exactDup = withinDupWindow && normalized === record.lastText;

            let nearDup = false;
            if (
                !exactDup &&
                withinDupWindow &&
                record.lastText.length >= config.nearDuplicateMinLength &&
                normalized.length >= config.nearDuplicateMinLength &&
                !NATURAL_SHORT_SAFE.has(normalized)
            ) {
                const sim = computeTextSimilarity(normalized, record.lastText);
                if (sim >= config.nearDuplicateThreshold) {
                    nearDup = true;
                }
            }

            if (exactDup) {
                record.duplicateCount += 1;
            } else if (nearDup) {
                record.duplicateCount += 1;
                record.nearDuplicateCount += 1;
                record.lastText = normalized;
            } else {
                record.lastText = normalized;
                record.duplicateCount = 1;
                record.nearDuplicateCount = 0;
            }

            record.messages.push(now);
            record.lastSeen = now;

            const floodDetected = record.messages.length >= config.maxMessages;
            // لا نمنع تحية طبيعية قصيرة إلا عند التكرار الفعلي المتتابع بحد أعلى (+1)
            const effectiveDupLimit = NATURAL_SHORT_SAFE.has(normalized)
                ? config.maxDuplicates + 1
                : config.maxDuplicates;
            const repetitionDetected = record.duplicateCount >= effectiveDupLimit;
            const wasBlocked = record.blockedUntil > now;
            const blocked = floodDetected || repetitionDetected || wasBlocked;

            if (blocked) {
                record.blockedUntil = now + config.cooldownMs;
            }

            const notify = blocked && (
                record.lastNoticeAt === null ||
                now - record.lastNoticeAt >= config.noticeIntervalMs
            );
            if (notify) record.lastNoticeAt = now;

            cleanup(now);
            const reason = !blocked
                ? null
                : floodDetected
                    ? "flood"
                    : repetitionDetected
                        ? (nearDup ? "near_duplicate" : "repeated")
                        : "cooldown";

            return {
                blocked,
                notify,
                reason,
                isDuplicate: reason === "repeated" || reason === "near_duplicate",
            };
        },

        inspectMedia({ chatId, sender, mediaFingerprint, verified = true, now = Date.now() }) {
            if (!chatId || !sender || !verified || !mediaFingerprint || String(mediaFingerprint).includes("nosha")) {
                return { blocked: false, notify: false, count: 0, reason: null, unverified: !verified || !mediaFingerprint };
            }
            const key = `${chatId}:${sender}`;
            let rec = mediaTrackers.get(key);
            if (!rec) {
                rec = { lastFp: "", count: 0, lastSeen: now, lastNoticeAt: null };
                mediaTrackers.set(key, rec);
            }
            if (rec.lastFp === mediaFingerprint && now - rec.lastSeen <= config.mediaWindowMs) {
                rec.count += 1;
            } else {
                rec.lastFp = mediaFingerprint;
                rec.count = 1;
            }
            rec.lastSeen = now;

            const blocked = rec.count >= config.maxMediaRepeats;
            const notify = blocked && (rec.lastNoticeAt === null || now - rec.lastNoticeAt >= config.noticeIntervalMs);
            if (notify) rec.lastNoticeAt = now;
            cleanup(now);
            return { blocked, notify, count: rec.count, reason: blocked ? "media_repeat" : null };
        },

        inspectMembershipChurn({ chatId, sender, now = Date.now() }) {
            if (!chatId || !sender) return { flagged: false, count: 0 };
            const key = `${chatId}:${sender}`;
            const list = (churnTrackers.get(key) || []).filter((t) => now - t <= config.churnWindowMs);
            list.push(now);
            churnTrackers.set(key, list);
            cleanup(now);
            return {
                flagged: list.length >= config.maxChurnEvents,
                count: list.length,
                reason: list.length >= config.maxChurnEvents ? "membership_churn" : null,
            };
        },

        clear() {
            senders.clear();
            mediaTrackers.clear();
            churnTrackers.clear();
        },
    };
}

export const antiSpamGuard = createAntiSpamGuard();


// ── Authorized promoters (used by admin-protection) ──────────────────────────
// Stored per-group under global.db.groups[chatId].authorizedPromoters

function ensurePromotersList(chatId) {
    if (!global.db) global.db = {};
    if (!global.db.groups) global.db.groups = {};
    if (!global.db.groups[chatId]) global.db.groups[chatId] = {};
    if (!Array.isArray(global.db.groups[chatId].authorizedPromoters)) {
        global.db.groups[chatId].authorizedPromoters = [];
    }
    return global.db.groups[chatId].authorizedPromoters;
}

export function addAuthorizedPromoter(chatId, jid) {
    if (!chatId || !jid) return false;
    const list = ensurePromotersList(chatId);
    const normalized = String(jid);
    if (!list.includes(normalized)) {
        list.push(normalized);
        global.db?.touch?.();
        return true;
    }
    return false;
}

export function removeAuthorizedPromoter(chatId, jid) {
    if (!chatId || !jid) return false;
    const list = ensurePromotersList(chatId);
    const normalized = String(jid);
    const idx = list.indexOf(normalized);
    if (idx !== -1) {
        list.splice(idx, 1);
        global.db?.touch?.();
        return true;
    }
    return false;
}

export function getAllAuthorizedPromoters(chatId) {
    if (!chatId || !global.db?.groups?.[chatId]) return [];
    const list = global.db.groups[chatId].authorizedPromoters;
    return Array.isArray(list) ? [...list] : [];
}
