/**
 * أوامر إدارة الحماية حسب مواصفات المستخدم
 * - .الحماية (موجود أيضاً في protection.js)
 * - .تفعيل_الروابط / .تعطيل_الروابط
 * - .تفعيل_السب / .تعطيل_السب
 * - .تحذيرات @منشن
 * - .تصفير_تحذيرات @منشن
 * - .تصفير_تحذيرات_الكل (مالك فقط)
 */

import { isInstanceOwner } from "../../core/config.js";
import { isFeatureEnabled, setFeatureEnabled } from "../../core/features.js";
import { getScopedGroup, getScopeKey, isUnscopedSubBot } from "../../core/botScope.js";
import { isAntiBotExempt } from "../../core/antiBot.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { getThemeImage } from "../../core/theme.js";
import {
    canonicalJid,
    findMemberRecord,
    isAdminParticipant,
    isBotSelfParticipant,
    isWhitelisted,
    jidDigits,
    loadBotPatterns,
    matchBotPatterns,
    matchBotNameRules,
    participantJids,
    participantMatches,
} from "../../core/botDiscovery.js";
import {
    getWarningCount,
    resetWarning,
    resetAllWarnings,
    getAllWarnings,
    getLimit,
} from "../../core/warningSystem.js";

const CONFIRM_WINDOW_MS = 60_000;
const pendingBotKicks = () => (global.__musashiBotKickConfirmations ||= new Map());

function ensureDiscoveryGroup(group) {
    if (group.botDiscovery === undefined) group.botDiscovery = { members: {}, whitelist: [] };
    if (!group.botDiscovery || typeof group.botDiscovery !== "object" || Array.isArray(group.botDiscovery)) {
        return { state: null, error: true };
    }
    const state = group.botDiscovery;
    if (state.members !== undefined && (!state.members || typeof state.members !== "object" || Array.isArray(state.members))) {
        return { state: null, error: true };
    }
    if (state.whitelist !== undefined && !Array.isArray(state.whitelist)) return { state: null, error: true };
    state.members ||= {};
    state.whitelist ||= [];
    return { state, error: false };
}

function targetJidFromMessage(m, args = []) {
    const raw = m.mentionedJid?.[0] || m.quoted?.sender || args[0];
    if (!raw) return null;
    if (String(raw).includes("@")) return canonicalJid(raw);
    const digits = String(raw)
        .replace(/[٠-٩]/g, digit => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
        .replace(/[۰-۹]/g, digit => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
        .replace(/\D/g, "");
    return digits.length >= 7 && digits.length <= 15 ? digits + "@s.whatsapp.net" : null;
}

function isBotGroupAdmin(metadata, conn, m) {
    const participants = Array.isArray(metadata?.participants) ? metadata.participants : [];
    const self = participants.find(participant => isBotSelfParticipant(participant, conn));
    return self ? isAdminParticipant(self) : m?.isBotAdmin === true;
}

function findLiveParticipant(participants, jid) {
    return participants.find(participant => participantMatches(participant, [jid])) || null;
}

function sameStoredJid(left, right) {
    const a = canonicalJid(left);
    const b = canonicalJid(right);
    return a === b || Boolean(jidDigits(a) && jidDigits(a) === jidDigits(b));
}

function confirmationText(m) {
    return String(m?.body || m?.text || "")
        .trim()
        .replace(/^[.!/]/u, "")
        .replace(/_/g, " ")
        .replace(/\s+/g, " ");
}

function isKickConfirmation(m) {
    return normalizeArabic(confirmationText(m)) === normalizeArabic("تأكيد الطرد");
}

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

const handler = async (m, { command, conn, bot, args }) => {
    if (!m.isGroup) return m.reply("هذا الأمر يعمل داخل المجموعات فقط.");
    if (isUnscopedSubBot(bot)) return m.reply("⛔ تعذّر تحديد هوية البوت الفرعي المعزول لإدارة الحماية.");

    const chatId = m.chat;
    const isOwner = Boolean(m.isOwner || isInstanceOwner(m.sender, { bot, conn }));
    const isAdmin = Boolean(m.isAdmin || isOwner);
    const cmd = String(command || "").toLowerCase();

    const g = getScopedGroup(chatId, bot, { create: true }) || {};
    const pendingKey = `${getScopeKey(bot)}:${chatId}`;

    // قائمة الاستثناء لكل مجموعة؛ تحفظ JID فقط ولا تغيّر بقية إعدادات الحماية.
    if (["استثناء", "إلغاء_الاستثناء", "الغاء_الاستثناء"].includes(cmd)) {
        if (!m.isAdmin) return m.reply("هذا الأمر للمشرفين في المجموعة فقط.");
        const target = targetJidFromMessage(m, args);
        if (!target) return m.reply("منشن العضو أو رد على رسالته، أو اكتب رقمه بصيغة دولية.");
        const stateResult = ensureDiscoveryGroup(g);
        if (stateResult.error) return m.reply("تعذّر تعديل قائمة الاستثناء لأن سجل كشف البوتات تالف.");
        const whitelist = stateResult.state.whitelist;
        const adding = cmd === "استثناء";
        const exists = whitelist.some(value => sameStoredJid(value, target));
        if (adding && !exists) whitelist.push(target);
        if (!adding && exists) {
            stateResult.state.whitelist = whitelist.filter(value => !sameStoredJid(value, target));
        }
        try { global.db.flushSync?.(); }
        catch (error) {
            console.error("[bot-discovery] whitelist save failed:", error?.message || error);
            return m.reply("تعذّر حفظ قائمة الاستثناء. لم يُنفّذ أي طرد.");
        }
        return m.reply(adding
            ? (exists ? "العضو مستثنى بالفعل من كشف البوتات." : "✅ أُضيف العضو إلى قائمة الاستثناء لهذه المجموعة.")
            : (exists ? "✅ أُزيل العضو من قائمة الاستثناء لهذه المجموعة." : "العضو غير موجود في قائمة الاستثناء."));
    }
    if (cmd === "تأكيد_الطرد") return m.reply("لا يوجد طلب طرد ينتظر التأكيد في هذه المجموعة.");

    // ── تفعيل / تعطيل الروابط ────────────────────────────────
    if (["تفعيل_الروابط", "تفعيل-الروابط", "تشغيل_الروابط"].includes(cmd)) {
        if (!isAdmin) return m.reply("هذا الأمر للمشرفين فقط.");
        setFeatureEnabled("antilink", true, { chatId, isGroup: true, bot });
        return m.reply("✅ تم تفعيل *منع الروابط*.\nأي رابط من عضو عادي سيُحذف مع تحذير تراكمي.");
    }
    if (["تعطيل_الروابط", "تعطيل-الروابط", "ايقاف_الروابط", "إيقاف_الروابط"].includes(cmd)) {
        if (!isAdmin) return m.reply("هذا الأمر للمشرفين فقط.");
        setFeatureEnabled("antilink", false, { chatId, isGroup: true, bot });
        return m.reply("✅ تم تعطيل *منع الروابط*.");
    }

    // ── تفعيل / تعطيل السب ───────────────────────────────────
    if (["تفعيل_السب", "تفعيل-السب", "تشغيل_السب", "تفعيل_الشتائم"].includes(cmd)) {
        if (!isAdmin) return m.reply("هذا الأمر للمشرفين فقط.");
        setFeatureEnabled("antibad", true, { chatId, isGroup: true, bot });
        return m.reply("✅ تم تفعيل *منع السب والشتم*.\nالمخالفات تُحسب ضمن نفس تحذيرات الروابط.");
    }
    if (["تعطيل_السب", "تعطيل-السب", "ايقاف_السب", "إيقاف_السب", "تعطيل_الشتائم"].includes(cmd)) {
        if (!isAdmin) return m.reply("هذا الأمر للمشرفين فقط.");
        setFeatureEnabled("antibad", false, { chatId, isGroup: true, bot });
        return m.reply("✅ تم تعطيل *منع السب والشتم*.");
    }

    // ── حالة الحماية ─────────────────────────────────────────
    if (["الحماية", "حماية_سريعة", "حاله_الحماية"].includes(cmd)) {
        if (!isAdmin) return m.reply("هذا الأمر للمشرفين في المجموعة فقط.");
        const on = (v) => (v ? "✅" : "❌");
        const mode = global.db?.ownerOnly || global.db?.settings?.mode === "private" ? "خاص 🔒" : "عام 👥";
        const welcomeOn = isFeatureEnabled("welcome", { chatId, isGroup: true, bot });
        const adminModeOn = isFeatureEnabled("admin_only", { chatId, isGroup: true, bot });
        const statusText = [
            "🛡️ *لوحة الحماية والتحكم*",
            "",
            `🎯 الجروب : ${on(g?.antiLink || g?.antiSpam || g?.antiBadwords || isFeatureEnabled("antilink", { chatId, isGroup: true, bot }))}`,
            `👥 حالة الرد للجميع : ${mode}`,
            `👑 وضع المشرفين : ${adminModeOn ? "👑 مفعّل" : "👥 متوقف"}`,
            `👋 الترحيب : ${on(welcomeOn)}`,
            `🤬 مضاد الشتم: ${on(isFeatureEnabled("antibad", { chatId, isGroup: true, bot }))}`,
            `🔗 مضاد الروابط: ${on(isFeatureEnabled("antilink", { chatId, isGroup: true, bot }))}`,
            `📇 مضاد جهات الاتصال: ${on(isFeatureEnabled("anticontact", { chatId, isGroup: true, bot }))}`,
            `🤖 مضاد البوتات: ${on(isFeatureEnabled("antibot", { chatId, isGroup: true, bot }))}`,
            `🧪 التحقق البشري: ${on(isFeatureEnabled("antibot_verify", { chatId, isGroup: true, bot }))}`,
            `📢 مضاد السبام: ${on(isFeatureEnabled("antispam", { chatId, isGroup: true, bot }))}`,
            `📊 حد التحذيرات: ${getLimit()}`,
            "",
            "لتغيير أي مفتاح: افتح *قائمة التحكم* بالأسفل، أو اكتب .تفعيل <اسم الحماية>",
        ].join("\n");

        const keys = [
            ["welcome", "الترحيب"],
            ["antibad", "مضاد الشتائم"],
            ["antilink", "مضاد الروابط"],
            ["anticontact", "مضاد جهات الاتصال"],
            ["antibot", "مضاد البوتات"],
            ["antibot_verify", "تحقق البوتات"],
            ["antispam", "مضاد السبام"],
            ["admin_only", "وضع الأدمن"],
        ];
        const rows = keys.map(([key, label]) => {
            const enabled = isFeatureEnabled(key, { chatId, isGroup: true, bot });
            return {
                title: `${enabled ? "🟢" : "🔴"} ${label}`.slice(0, 24),
                description: enabled ? "مفعّل — اضغط للإيقاف" : "متوقف — اضغط للتفعيل",
                id: `.${enabled ? "إيقاف" : "تفعيل"} ${label}`,
            };
        });

        try {
            if (typeof conn.sendButtonNormal === "function") {
                await conn.sendButtonNormal(m.chat, {
                    media: { url: getThemeImage(bot) },
                    mediaType: "image",
                    caption: statusText,
                    buttons: [
                        { name: "single_select", params: { title: "🎛️ قائمة التحكم", sections: [{ title: "مفاتيح الحماية — اضغط للتبديل", rows }] } },
                        { name: "quick_reply", params: { display_text: "🔄 تحديث", id: ".الحماية" } },
                    ],
                    mentions: [m.sender].filter(Boolean),
                }, m);
                return;
            }
        } catch (error) {
            console.error("[MUSASHI] protection panel buttons failed:", error?.message || error);
        }
        return m.reply(statusText);
    }

    // ── كشف البوتات اعتماداً على أول معرّف رسالة ───────────
    if (["كشف_البوتات", "كشف_بوتات", "اكتشاف_البوتات"].includes(cmd)) {
        if (!m.isAdmin) return m.reply("هذا الأمر للمشرفين في المجموعة فقط.");
        if (!isFeatureEnabled("antibot", { chatId, isGroup: true, bot })) {
            return m.reply("مضاد البوتات متوقف في هذه المجموعة؛ شغّله بالأمر .تفعيل تشغيل_مضاد_البوتات.");
        }
        if (typeof conn?.groupMetadata !== "function") return m.reply("تعذّر قراءة أعضاء المجموعة حالياً.");

        let metadata;
        try {
            metadata = await conn.groupMetadata(chatId);
        } catch (error) {
            console.error("[bot-discovery] group metadata failed:", error?.message || error);
            return m.reply("تعذّر جلب أعضاء المجموعة. تأكد من اتصال البوت وحاول لاحقاً.");
        }
        const participants = Array.isArray(metadata?.participants) ? metadata.participants : [];
        if (!isBotGroupAdmin(metadata, conn, m)) {
            return m.reply("يجب أن يكون البوت مشرفاً في المجموعة حتى يفحص الأعضاء أو ينفذ الطرد.");
        }

        const stateResult = ensureDiscoveryGroup(g);
        if (stateResult.error) return m.reply("سجل كشف البوتات تالف في قاعدة البيانات؛ أوقف الفحص دون طرد أي عضو.");
        const discovery = stateResult.state;
        const patternResult = loadBotPatterns();
        if (patternResult.error) return m.reply(patternResult.error + ". أصلح الملف ثم أعد الفحص.");

        const suspects = [];
        let unchecked = 0;
        const blockedDigits = new Set((Array.isArray(g.blockedBotJids) ? g.blockedBotJids : []).map(jidDigits));
        for (const participant of participants) {
            if (isBotSelfParticipant(participant, conn)) continue;
            const record = findMemberRecord(discovery, participant);
            if (!record) unchecked++;
            if (isAdminParticipant(participant) || isWhitelisted(discovery, participant)) continue;
            const reasons = record ? matchBotPatterns(record.firstMessageId, patternResult.rules) : [];
            if (record?.pushName && Array.isArray(patternResult.nameRules)) {
                reasons.push(...matchBotNameRules(record.pushName, patternResult.nameRules).map(r => r + ` ("${record.pushName}")`));
            }
            const manuallyBlocked = participantJids(participant).some(jid => blockedDigits.has(jidDigits(jid)));
            if (manuallyBlocked) reasons.push("أُضيف يدوياً إلى قائمة حظر البوتات");
            if (!reasons.length) continue;
            const jid = participantJids(participant)[0] || canonicalJid(participant?.id || participant?.jid);
            if (!jid) continue;
            suspects.push({
                jid,
                number: jidDigits(participant?.phoneNumber || jid) || jid.split("@")[0],
                reasons,
                firstSeenAt: record?.firstSeenAt || "غير متاح",
            });
        }

        const pending = pendingBotKicks();
        pending.delete(pendingKey);
        if (suspects.length) {
            const request = {
                requestedBy: m.sender,
                expiresAt: Date.now() + CONFIRM_WINDOW_MS,
                targets: suspects.map(item => ({ jid: item.jid, reasons: item.reasons })),
            };
            pending.set(pendingKey, request);
            const timer = setTimeout(() => {
                if (pending.get(pendingKey) === request) pending.delete(pendingKey);
            }, CONFIRM_WINDOW_MS);
            timer.unref?.();
        }

        const lines = suspects.length
            ? suspects.map((item, index) => (index + 1) + ". @" + item.number + " — " + item.reasons.join("، ")).join("\n")
            : "لا توجد معرّفات مطابقة لقواعد الاشتباه الحالية.";
        const text = "🤖 *نتيجة فحص معرّفات الرسائل*\n\n" + lines +
            "\n\n👥 أعضاء لم يرسلوا منذ بدء التسجيل: *" + unchecked + "*" +
            "\n⚠️ النتيجة تقريبية وتعتمد على أنماط معرّف الرسالة فقط، وليست إثباتاً قاطعاً أن الحساب آلي." +
            (suspects.length ? "\n\nللطرد، اكتب *تأكيد الطرد* خلال 60 ثانية. لن يُطرد أحد قبل التأكيد." : "");
        return conn.sendMessage(chatId, {
            text,
            mentions: suspects.map(item => item.jid),
        }, { quoted: m });
    }

    // ── عرض تحذيرات عضو ─────────────────────────────────────
    if (["تحذيرات", "تحذيرات_عضو"].includes(cmd)) {
        if (!isAdmin) return m.reply("هذا الأمر للمشرفين فقط.");
        const target =
            m.mentionedJid?.[0] ||
            m.quoted?.sender ||
            (args[0] && args[0].includes("@") ? args[0] : null);
        if (!target) return m.reply("منشن العضو أو رد على رسالته.\nمثال: .تحذيرات @عضو");

        const count = getWarningCount(chatId, target, bot);
        return conn.sendMessage(
            chatId,
            {
                text:
                    count > 0
                        ? `📊 @${String(target).split("@")[0]} لديه *${count}/${getLimit()}* تحذير(ات).`
                        : `📊 @${String(target).split("@")[0]} ليس لديه أي تحذيرات.`,
                mentions: [target],
            },
            { quoted: m }
        );
    }

    // ── تصفير تحذيرات عضو ───────────────────────────────────
    if (["تصفير_تحذيرات", "تصفير-تحذيرات", "مسح_تحذيرات"].includes(cmd)) {
        if (!isAdmin) return m.reply("هذا الأمر للمشرفين فقط.");
        const target =
            m.mentionedJid?.[0] ||
            m.quoted?.sender ||
            (args[0] && args[0].includes("@") ? args[0] : null);
        if (!target) return m.reply("منشن العضو أو رد على رسالته.\nمثال: .تصفير_تحذيرات @عضو");

        const before = getWarningCount(chatId, target, bot);
        resetWarning(chatId, target, bot);
        return conn.sendMessage(
            chatId,
            {
                text: `✅ تم تصفير تحذيرات @${String(target).split("@")[0]} (كانت ${before}).`,
                mentions: [target],
            },
            { quoted: m }
        );
    }

    // ── تصفير الكل (مالك فقط) ────────────────────────────────
    if (["تصفير_تحذيرات_الكل", "تصفير-تحذيرات-الكل", "مسح_تحذيرات_الكل"].includes(cmd)) {
        if (!isOwner) return m.reply("👑 هذا الأمر لمالك البوت فقط.");
        const cleared = resetAllWarnings(chatId, bot);
        return m.reply(`✅ تم تصفير تحذيرات *${cleared}* عضواً في هذه المجموعة.`);
    }

    // ── قائمة كل التحذيرات (اختياري للمشرف) ──────────────────
    if (["قائمة_التحذيرات", "التحذيرات"].includes(cmd)) {
        if (!isAdmin) return m.reply("هذا الأمر للمشرفين فقط.");
        const all = getAllWarnings(chatId, bot);
        const entries = Object.entries(all).filter(([, c]) => Number(c) > 0);
        if (!entries.length) return m.reply("لا توجد تحذيرات مسجّلة في هذه المجموعة.");
        const lines = entries
            .sort((a, b) => b[1] - a[1])
            .slice(0, 30)
            .map(([jid, c], i) => `${i + 1}. @${String(jid).split("@")[0]} — ${c}/${getLimit()}`);
        return conn.sendMessage(
            chatId,
            {
                text: `📋 *سجل التحذيرات*\n\n${lines.join("\n")}`,
                mentions: entries.map(([jid]) => jid),
            },
            { quoted: m }
        );
    }
};

// رسالة التأكيد تُلتقط قبل تحليل الأوامر كي تعمل عبارة «تأكيد الطرد» كما هي.
handler.before = async (m, { conn, bot } = {}) => {
    if (isUnscopedSubBot(bot)) return false;
    if (!m?.isGroup || !isKickConfirmation(m)) return false;
    const pending = global.__musashiBotKickConfirmations;
    const pendingKey = `${getScopeKey(bot)}:${m.chat}`;
    const request = pending instanceof Map ? (pending.get(pendingKey) || (!bot?.isSubBot ? pending.get(m.chat) : null)) : null;
    if (!request) return false;
    if (Date.now() > request.expiresAt) {
        pending.delete(pendingKey);
        pending.delete(m.chat);
        await m.reply("انتهت مهلة التأكيد؛ أعد تشغيل .كشف_البوتات إذا أردت فحصاً جديداً.");
        return true;
    }
    if (!m.isAdmin) {
        await m.reply("تأكيد الطرد متاح لمشرفي المجموعة فقط.");
        return true;
    }
    if (!isFeatureEnabled("antibot", { chatId: m.chat, isGroup: true, bot })) {
        pending.delete(pendingKey);
        pending.delete(m.chat);
        await m.reply("أُوقف مضاد البوتات قبل التأكيد؛ لم يُنفّذ أي طرد.");
        return true;
    }

    let metadata;
    try {
        metadata = await conn.groupMetadata(m.chat);
    } catch (error) {
        console.error("[bot-discovery] confirmation metadata failed:", error?.message || error);
        await m.reply("تعذّر التحقق من إدارة المجموعة. لم يُنفّذ أي طرد.");
        return true;
    }
    if (!isBotGroupAdmin(metadata, conn, m)) {
        await m.reply("البوت ليس مشرفاً حالياً؛ لم يُنفّذ أي طرد.");
        return true;
    }

    const group = getScopedGroup(m.chat, bot, { create: false }) || {};
    const stateResult = ensureDiscoveryGroup(group);
    const patternResult = loadBotPatterns();
    if (stateResult.error || patternResult.error) {
        pending.delete(pendingKey);
        pending.delete(m.chat);
        await m.reply("تعذّر التحقق من سجل الأعضاء أو قواعد الكشف؛ لم يُنفّذ أي طرد.");
        return true;
    }

    // احذف الطلب قبل التنفيذ لمنع تأكيدين متزامنين من تكرار الطرد.
    pending.delete(pendingKey);
    pending.delete(m.chat);
    const participants = Array.isArray(metadata?.participants) ? metadata.participants : [];
    const results = [];
    const mentions = [];
    let attempted = 0;

    for (const target of request.targets) {
        const participant = findLiveParticipant(participants, target.jid);
        const number = jidDigits(target.jid) || String(target.jid).split("@")[0];
        mentions.push(target.jid);
        if (!participant) {
            results.push("⏭️ @" + number + " — لم يعد عضواً في المجموعة.");
            continue;
        }
        if (isBotSelfParticipant(participant, conn)) {
            results.push("⏭️ @" + number + " — استثناء حساب البوت نفسه.");
            continue;
        }
        if (isAdminParticipant(participant)) {
            results.push("⏭️ @" + number + " — رُقي إلى مشرف، لذلك لم يُطرد.");
            continue;
        }
        if (isWhitelisted(stateResult.state, participant) || isAntiBotExempt(m.chat, participant, { bot, conn })) {
            results.push("⏭️ @" + number + " — حساب مستثنى أو إداري محمي.");
            continue;
        }
        const record = findMemberRecord(stateResult.state, participant);
        const blockedDigits = new Set((Array.isArray(group.blockedBotJids) ? group.blockedBotJids : []).map(jidDigits));
        const manuallyBlocked = participantJids(participant).some(jid => blockedDigits.has(jidDigits(jid)));
        if ((!record || !matchBotPatterns(record.firstMessageId, patternResult.rules).length) && !manuallyBlocked) {
            results.push("⏭️ @" + number + " — لم يعد معرّف رسالته يطابق القواعد.");
            continue;
        }

        if (attempted > 0) await delay(2_000 + Math.floor(Math.random() * 3_001));
        attempted++;
        try {
            const response = await conn.groupParticipantsUpdate(m.chat, [target.jid], "remove");
            const status = Number(Array.isArray(response) ? response[0]?.status : response?.status);
            if (Number.isFinite(status) && status > 0 && (status < 200 || status >= 300)) {
                results.push("❌ @" + number + " — فشل الطرد (استجابة واتساب غير ناجحة).");
            } else {
                results.push("✅ @" + number + " — تم الطرد.");
            }
        } catch (error) {
            console.error("[bot-discovery] participant removal failed:", error?.message || error);
            results.push("❌ @" + number + " — فشل الطرد؛ تحقق من صلاحيات البوت.");
        }
    }

    return conn.sendMessage(m.chat, {
        text: "📋 *نتيجة تأكيد الطرد*\n\n" + results.join("\n"),
        mentions,
    }, { quoted: m });
};

handler.command = ["الحماية", "كشف_البوتات", "كشف_بوتات", "اكتشاف_البوتات", "استثناء", "إلغاء_الاستثناء", "الغاء_الاستثناء", "تأكيد_الطرد", "حماية_سريعة", "حاله_الحماية", "تفعيل_الروابط", "تفعيل-الروابط", "تشغيل_الروابط", "تعطيل_الروابط", "تعطيل-الروابط", "ايقاف_الروابط", "إيقاف_الروابط", "تفعيل_السب", "تفعيل-السب", "تشغيل_السب", "تفعيل_الشتائم", "تعطيل_السب", "تعطيل-السب", "ايقاف_السب", "إيقاف_السب", "تعطيل_الشتائم", "تحذيرات", "تحذيرات_عضو", "تصفير_تحذيرات", "تصفير-تحذيرات", "مسح_تحذيرات", "تصفير_تحذيرات_الكل", "تصفير-تحذيرات-الكل", "مسح_تحذيرات_الكل", "قائمة_التحذيرات", "التحذيرات"];
handler.category = "admin";
handler.usage = ["كشف_البوتات", "كشف_بوتات", "استثناء @عضو", "إلغاء_الاستثناء @عضو", "تأكيد_الطرد", "تفعيل_الروابط", "تعطيل_الروابط", "تفعيل_السب", "تعطيل_السب", "تحذيرات @منشن", "تصفير_تحذيرات @منشن", "تصفير_تحذيرات_الكل"];


handler.desc = "عرض حالة وسائل الحماية في المجموعة";
export default handler;
