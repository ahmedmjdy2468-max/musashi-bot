/**
 * MUSASHI Unified Warning System (Enhanced v6)
 * تحذيرات تراكمية مشتركة بين الروابط والشتائم والسبام والمنشن والتخريب.
 * تُحفظ في global.db.groups[chatId].warnings ولا تضيع بعد إعادة التشغيل.
 * يدعم تحديد عقوبة مستقلة لكل نوع مخالفة (warn_only | mute | kick) + سجل أمني موحد.
 */
import { recordSecurityEvent } from "./securityLog.js";
import { trackViolation } from "./analytics.js";
import { isFeatureEnabled } from "./features.js";
import { isInstanceOwner, isDeveloper } from "./config.js";
import { getScopedGroup, getScopeKey, isUnscopedSubBot } from "./botScope.js";

function isBotSelfJid(jid, conn) {
    const clean = (v) => String(v || "").replace(/:\d+(?=@)/u, "").trim();
    const t = clean(jid);
    if (!t) return false;
    return [conn?.user?.id, conn?.user?.lid].filter(Boolean).map(clean).includes(t);
}

const LIMIT = 3;
export const PUNISHMENT_MODES = Object.freeze(["warn_only", "mute", "kick"]);
export const VIOLATION_TYPES = Object.freeze({
    antilink: "منع الروابط",
    antibad: "منع السب والشتم",
    antispam: "مضاد التكرار والإغراق",
    antimention: "مضاد إغراق المنشن",
    antilong: "مضاد الرسائل التخريبية",
    antimedia_spam: "مضاد تكرار الوسائط",
    antiraid: "مضاد الدخول والخروج المتكرر",
    general: "مخالفة عامة",
});

function ensureGroup(chatId, scope = null) {
    const g = getScopedGroup(chatId, scope, { create: true }) || {};
    if (!g.warnings || typeof g.warnings !== "object") {
        g.warnings = {};
    }
    if (!g.punishments || typeof g.punishments !== "object") {
        g.punishments = {};
    }
    if (!Array.isArray(g.warningHistory)) {
        g.warningHistory = [];
    }
    return g;
}

function normalizeKey(jid) {
    return String(jid || "").trim();
}

export function getViolationPunishment(chatId, violationType = "general", scope = null) {
    const mode = getScopedGroup(chatId, scope, { create: false })?.punishments?.[violationType];
    return PUNISHMENT_MODES.includes(mode) ? mode : "kick";
}

export function setViolationPunishment(chatId, violationType, mode, scope = null) {
    if (!chatId || !violationType || !PUNISHMENT_MODES.includes(mode)) {
        return { ok: false, error: "نوع العقوبة غير صالح (المتاح: تحذير / كتم / طرد)." };
    }
    const g = ensureGroup(chatId, scope);
    g.punishments[violationType] = mode;
    global.db?.touch?.();
    return { ok: true, violationType, mode };
}

export function getAllPunishments(chatId, scope = null) {
    const g = getScopedGroup(chatId, scope, { create: false });
    return { ...(g?.punishments || {}) };
}

/** يزيد تحذير العضو ويرجع العدد الجديد (بعد الزيادة) */
export function addWarning(chatId, jid, reason = "", scope = null) {
    if (!chatId || !jid) return 0;
    const g = ensureGroup(chatId, scope);
    const key = normalizeKey(jid);
    const next = (Number(g.warnings[key]) || 0) + 1;
    g.warnings[key] = next;
    if (reason) {
        g.warningHistory.push({ jid: key, reason: String(reason), count: next, at: Date.now() });
        if (g.warningHistory.length > 80) {
            g.warningHistory.splice(0, g.warningHistory.length - 80);
        }
    }
    global.db?.touch?.();
    return next;
}

/** يرجع عدد التحذيرات الحالي دون زيادة */
export function getWarningCount(chatId, jid, scope = null) {
    if (!chatId || !jid) return 0;
    const g = getScopedGroup(chatId, scope, { create: false });
    if (!g?.warnings) return 0;
    return Number(g.warnings[normalizeKey(jid)]) || 0;
}

export function getWarningHistory(chatId, jid = null, limit = 15, scope = null) {
    const list = getScopedGroup(chatId, scope, { create: false })?.warningHistory;
    if (!Array.isArray(list)) return [];
    const filtered = jid ? list.filter((e) => e.jid === normalizeKey(jid)) : list;
    return filtered.slice(-Math.max(1, limit)).reverse();
}

/** هل وصل أو تجاوز الحد (3)؟ */
export function isAtLimit(count) {
    return Number(count) >= LIMIT;
}

export function getLimit() {
    return LIMIT;
}

/** تصفير تحذيرات عضو */
export function resetWarning(chatId, jid, scope = null) {
    if (!chatId || !jid) return false;
    const g = ensureGroup(chatId, scope);
    const key = normalizeKey(jid);
    if (!(key in g.warnings)) return false;
    delete g.warnings[key];
    global.db?.touch?.();
    return true;
}

/** تصفير كل تحذيرات المجموعة */
export function resetAllWarnings(chatId, scope = null) {
    if (!chatId) return 0;
    const g = ensureGroup(chatId, scope);
    const count = Object.keys(g.warnings).length;
    g.warnings = {};
    global.db?.touch?.();
    return count;
}

/** كل التحذيرات في المجموعة: { jid: count } */
export function getAllWarnings(chatId, scope = null) {
    const g = getScopedGroup(chatId, scope, { create: false });
    if (!g?.warnings) return {};
    return { ...g.warnings };
}

/**
 * بعد مخالفة: يزيد التحذير، يسجل الحدث أمنياً، يحذف الرسالة إن أمكن، يرسل التنبيه، ويطبق العقوبة المحددة عند 3/3.
 */
export async function applyViolation(conn, m, { reasonLabel, violationType = "general", isDuplicate = false, bot = null, punishAdmins = false }) {
    const chatId = m?.chat;
    const sender = m?.sender;
    if (!chatId || !sender || isUnscopedSubBot(bot)) return { count: 0, kicked: false, muted: false };

    // استثناء المشرفين والمالك والمطور والبوت نفسه تلقائياً (حماية شاملة ضد أي إجراء خاطئ)
    if (
        m.isOwner ||
        (!punishAdmins && m.isAdmin) ||
        isInstanceOwner(sender, { bot, conn }) ||
        isDeveloper(sender) ||
        isBotSelfJid(sender, conn)
    ) {
        return { count: getWarningCount(chatId, sender, bot), kicked: false, muted: false, exempt: true };
    }

    // تجنب معالجة نفس الرسالة مرتين داخل نفس النطاق
    const msgId = m.key?.id;
    if (msgId) {
        global.__musashiWarnProcessed ??= new Set();
        const stamp = `${getScopeKey(bot)}:${chatId}:${msgId}`;
        if (global.__musashiWarnProcessed.has(stamp)) {
            return { count: getWarningCount(chatId, sender, bot), kicked: false, muted: false, duplicate: true };
        }
        global.__musashiWarnProcessed.add(stamp);
        if (global.__musashiWarnProcessed.size > 5000) {
            global.__musashiWarnProcessed.clear();
        }
    }

    // إذا كان نظام التحذيرات والعقوبات موقوفاً في هذه المجموعة: نحذف الرسالة المخالفة فقط بدون زيادة تحذيرات أو طرد
    if (String(chatId).endsWith("@g.us") && !isFeatureEnabled("warnings_system", { chatId, isGroup: true, bot })) {
        try {
            if (m.key && typeof conn?.sendMessage === "function") {
                await conn.sendMessage(chatId, { delete: m.key });
            }
        } catch {}
        recordSecurityEvent({ chatId, sender, type: violationType, reason: reasonLabel || violationType, action: "delete_only", count: 0 });
        return { count: getWarningCount(chatId, sender, bot), kicked: false, muted: false, warningsDisabled: true };
    }

    const count = addWarning(chatId, sender, reasonLabel || violationType, bot);
    const mention = sender ? [sender] : [];
    const userTag = `@${String(sender).split("@")[0]}`;
    const punishment = getViolationPunishment(chatId, violationType, bot);

    trackViolation({ isDuplicate: Boolean(isDuplicate) });

    // حذف الرسالة المخالفة
    try {
        if (m.key && typeof conn?.sendMessage === "function") {
            await conn.sendMessage(chatId, { delete: m.key });
        }
    } catch (err) {
        console.error("WarningSystem delete failed:", err?.message || err);
        try {
            await conn.sendMessage(chatId, {
                text: "⚠️ لم أستطع حذف الرسالة. تأكد أن البوت مشرف ولديه صلاحية حذف الرسائل.",
            });
        } catch (_) {}
    }

    if (isAtLimit(count)) {
        resetWarning(chatId, sender, bot);

        if (punishment === "warn_only") {
            recordSecurityEvent({ chatId, sender, type: violationType, reason: reasonLabel, action: "warn_only_limit", count });
            try {
                await conn.sendMessage(chatId, {
                    text:
                        `⚠️ ${userTag} وصلت إلى الحد الأقصى للتحذيرات (${LIMIT}/${LIMIT}) بسبب ${reasonLabel}.\n` +
                        `📌 عقوبة هذه المخالفة مضبوطة على *تحذير فقط* — يرجى الالتزام بقوانين المجموعة.`,
                    mentions: mention,
                });
            } catch (_) {}
            return { count, kicked: false, muted: false, action: "warn_only" };
        }

        if (punishment === "mute") {
            const g = ensureGroup(chatId, bot);
            const muteList = Array.isArray(g.mute) ? g.mute : [];
            if (!muteList.includes(sender)) g.mute = [...muteList, sender];
            global.db?.touch?.();
            recordSecurityEvent({ chatId, sender, type: violationType, reason: reasonLabel, action: "mute", count });
            try {
                await conn.sendMessage(chatId, {
                    text:
                        `🔇 ${userTag} استنفدت جميع التحذيرات (${LIMIT}/${LIMIT}) بسبب ${reasonLabel}.\n` +
                        `تم *كتمك تلقائياً* في المجموعة؛ لفك الكتم يستخدم المشرف *.فك_كتم*.`,
                    mentions: mention,
                });
            } catch (_) {}
            return { count, kicked: false, muted: true, action: "mute" };
        }

        // العقوبة الافتراضية: الطرد (kick)
        recordSecurityEvent({ chatId, sender, type: violationType, reason: reasonLabel, action: "kick", count });
        try {
            await conn.sendMessage(chatId, {
                text:
                    `🚫 ${userTag} استنفدت جميع التحذيرات.\n` +
                    `(تحذير ${LIMIT}/${LIMIT})\n\n` +
                    `سيتم طردك من المجموعة الآن.`,
                mentions: mention,
            });
        } catch (err) {
            console.error("WarningSystem kick notice failed:", err?.message || err);
        }
        try {
            await conn.groupParticipantsUpdate(chatId, [sender], "remove");
            return { count, kicked: true, muted: false, action: "kick" };
        } catch (kickErr) {
            console.error("WarningSystem kick failed:", kickErr?.message || kickErr);
            try {
                await conn.sendMessage(chatId, {
                    text:
                        `⚠️ ${userTag} وصل إلى ${LIMIT}/${LIMIT} تحذيرات، لكن لا أملك صلاحية الطرد.\n` +
                        `يرجى منح البوت صلاحية إزالة الأعضاء.`,
                    mentions: mention,
                });
            } catch (_) {}
            return { count, kicked: false, muted: false, kickFailed: true, action: "kick_failed" };
        }
    }

    // تحذير عادي 1 أو 2
    recordSecurityEvent({ chatId, sender, type: violationType, reason: reasonLabel, action: "warn", count });
    try {
        await conn.sendMessage(chatId, {
            text:
                `⚠️ ${userTag} ممنوع ${reasonLabel}.\n\n` +
                `(تحذير ${count}/${LIMIT})`,
            mentions: mention,
        });
    } catch (err) {
        console.error("WarningSystem warn message failed:", err?.message || err);
    }

    return { count, kicked: false, muted: false, action: "warn" };
}

const warningSystem = {
    PUNISHMENT_MODES,
    VIOLATION_TYPES,
    getViolationPunishment,
    setViolationPunishment,
    getAllPunishments,
    addWarning,
    getWarningCount,
    getWarningHistory,
    isAtLimit,
    getLimit,
    resetWarning,
    resetAllWarnings,
    getAllWarnings,
    applyViolation,
};

export default warningSystem;
