import {
    collectAliases,
    collectMessageSenderAliases,
    preferredUserJid,
    findRecordByAliases,
    withIdentityLock,
    normalizeJid,
    identitiesMatch,
} from "./identity.js";
import { isAnimeCharacterName, formatSuggestions } from "../lib/animeNames.js";
import { isFeatureEnabled } from "./features.js";
import { getReceptionPrimaryGroupJid, getLinkedReceptionMembers } from "./groupNicknames.js";
import { grantReceptionCharacter } from "./gacha.js";
import { sendGroupInviteWithRules, getGroupInviteLink, getGroupRules } from "./rules.js";
import { isTemplateCustomized, getTemplateText } from "./messageTemplates.js";
import { getScopedGroup, getScopeKey, resolveBotScope } from "./botScope.js";

const UNKNOWN_ANSWERS = new Set(["لا أعلم", "لا اعلم", "لا أعرف", "لا اعرف", "لا أعرفه", "لا اعرفه", "unknown"]);
const MUSASHI_RULES = `أهلاً وسهلاً بك في ╎『 𝑴𝑼𝑺𝑨𝑺𝑯𝑰 ┊⚔️┊ 𝑨𝑵𝑰𝑴𝑬 』
.✦━━━━━━ •❪🫀✨❫• ━━━━━━✦.
『المخالفات (الإنذارات) 🛑』
1 . إرسال GIF قبل عرض الأنمي.
2 . ممنوع إرسال ملصقات الكيبوب أو الملصقات المخلة بالآداب.
3 . إرسال 3 ملصقات متتالية بدون رسائل = سبام.
4 . السبام وتكرار الرسائل المزعجة بدون هدف.
5 . التحدث عن الهنتاي والإيتشي.
6 . العنصرية والتنمر بجميع أشكالهما.
7 . التحدث بغير اللغة العربية.
8 . التحدث عن حلقة جديدة لم يمر على عرضها 7 ساعات.
9 . تسجيل الصوتيات للبنات أو إرسال الصوتيات المزعجة والعالية.
10 . إرسال مقطع خارج نطاق الأنمي في غير الأيام المخصصة.
11 . تعمد حذف الرسائل بكثرة لإخفاء المخالفات.
12 . طلب الرتب وإزعاج المسؤولين.
.✦━━━━━━ •❪🫀✨❫• ━━━━━━✦.
『قانون عقوبات المؤقت ⏳』
1 . الاحتكاك غير اللائق بين الجنسين في الخاص أو العام.
2 . الاعتراض على قرارات المشرفين والتدخل فيها.
3 . إرسال ملصقات كثيرة دفعة واحدة تسبب إزعاجاً للشات.
4 . إنشاء مكالمة عمداً أو الدخول إليها بدون إذن.
.✦━━━━━━ •❪🫀✨❫• ━━━━━━✦.
『قانون عقوبات المؤبد ⚖️』
1 . الحرق بجميع صوره المتعمدة.
2 . النشر والترويج لجروبات أخرى أو إرسال روابطها.
3 . إرسال أي صورة أو مقطع أو ملصق هنتاي أو إباحي.
4 . الدخول بنية التخريب أو سرقة الأعضاء.
5 . تهديد الأعضاء، أو ابتزازهم ومضايقتهم في الخاص.
6 . السب والشتم الصريح بجميع أشكاله.
7 . إرسال صورة لوجهك أو وجه شخص آخر في الجروب.
8 . افتعال مشاكل وفتن متعمدة داخل النقابة.
9 . إرسال نصوص التهنيج والتخريب (نصوص الكراش / التغليم).
10 . دخول أكثر من نقابة في نفس الوقت.
11 . إرجاع شخص مطرود مؤبد (تدخل شخص مؤبد تأخذ مؤبد).
12 . التكلم في الأمور السياسية أو إثارة الفتن الدينية.
.✦━━━━━━ •❪🫀✨❫• ━━━━━━✦.
『قانون عقوبات المشرفين 🛡』
1 . أي مشرف يقوم بالسب أو الشتم = الحصول على (تحذير).
2 . حصول المشرف على 3 تحذيرات = تقليل رتبته.
3 . في حال عدم وجود رتبة أقل لتنزيله إليها = إعفاء كامل من الإشراف.
4 . عند إعفاء المشرف يُعامل معاملة العضو العادي وتطبق عليه جميع القوانين أعلاه.
.✦━━━━━━ •❪🫀✨❫• ━━━━━━✦.
『قانون عقوبات أصحاب الرتب (بدون إشراف) 🎖️』
1 . يُطبق عليهم نظام عقوبات المشرفين في حالات السب والشتم (تحذير ⬅️ 3 تحذيرات = تنزيل أو سحب الرتبة).
2 . تُطبق عليهم كافة قوانين المخالفات والعقوبات العامة الخاصة بالأعضاء العاديين.
3 . في حال سحب الرتبة بالكامل، يُعامل الشخص معاملة العضو العادي وتُطبق عليه جميع قوانين الأعضاء فقط.
.✦━━━━━━ •❪🫀✨❫• ━━━━━━✦.
⚠️ نظام الإنذارات والتنبيهات ╎夜
• يُحذف الإنذار تلقائياً بعد مرور 24 ساعة من أخذه.
• الحصول على 2 إنذار خلال 24 ساعة = طرد مؤقت.
• الحصول على 3 إنذارات = طرد مؤبد.
• يمنع الخروج والدخول المتكرر من الجروب.
• يحق للمشرف التدخل والتصرف في الحالات الطارئة لحماية أمان الجروب.
.✦━━━━━━ •❪🫀✨❫• ━━━━━━✦.
مع تحيات إدارة: ╰✨∫ 𝑴𝑼𝑺𝑨𝑺𝑯𝑰 ┊⚔️┊ 𝑨𝑵𝑰𝑴𝑬 ∫✨╮
👑 حقوق وهوية موساشي
~𓆩✵𓆪 𝑴𝑼𝑺𝑨𝑺𝑯𝑰 ⚔️ 𓆩✵𓆪~`;

function buildPrivateAcceptanceMessage({ nickname, inviteLink = "لم يُعَيَّن رابط دعوة لهذه المجموعة بعد.", rules = "لم يضع المشرفون قوانين لهذه المجموعة بعد.", welcomeText = "ادخل من الرابط، واقرأ قوانين المجموعة الأساسية قبل المشاركة." }) {
    return `🫀 *تم قبولك في الاستقبال*

لقبك: *${nickname}*
من طرف: *البوت*

رابط المجموعة الأساسية:
${inviteLink}

${welcomeText}

${rules}`;
}

function normalizeText(value = "") {
    return String(value).trim().replace(/[\u064B-\u065F\u0670]/g, "").toLowerCase();
}

function isUnknown(value) {
    return UNKNOWN_ANSWERS.has(normalizeText(value));
}

function validGroupInviteLink(value) {
    try {
        const url = new URL(String(value));
        return url.protocol === "https:" && ["chat.whatsapp.com", "www.whatsapp.com"].includes(url.hostname) && /\/(?:[A-Za-z0-9]{10,}|[A-Za-z0-9_-]+)$/u.test(url.pathname);
    } catch {
        return false;
    }
}

function getGroupSettings(chat, scope = null) {
    if (!global.db || !chat) return null;
    return getScopedGroup(chat, scope, { create: true });
}

function saveObject(settings, key, value) {
    settings[key] = { ...value };
    try {
        if (typeof global.db?.flushSync === "function") global.db.flushSync();
    } catch {}
}

function copyLinkedRegistrationToReception(settings, chat, aliases, record) {
    if (!settings || !record?.nickname) return;
    const jid = record.userJid || preferredUserJid(aliases);
    if (!jid) return;
    const participantJids = [...new Set([...(record.participantJids || []), ...aliases])];
    const registrations = { ...(settings.receptionRegistrations || {}) };
    registrations[jid] ||= { ...record, userJid: jid, participantJids, receptionGroupJid: chat, inheritedFromPrimary: true };
    const members = { ...(settings.receptionMembers || {}) };
    members[jid] ||= { ...record, userJid: jid, participantJids, receptionGroupJid: chat, welcomedAt: null, inheritedFromPrimary: true };
    saveObject(settings, "receptionRegistrations", registrations);
    saveObject(settings, "receptionMembers", members);
}

function findLinkedRegistration(chat, aliases, scope = null) {
    const primaryJid = getReceptionPrimaryGroupJid(chat, scope);
    if (!primaryJid) return null;
    const primarySettings = getGroupSettings(primaryJid, scope);
    return findRecordByAliases(primarySettings?.linkedReceptionMembers, aliases);
}

export async function beginReceptionForAddedMembers(ctx, event) {
    const scope = ctx?.bot || ctx || null;
    const settings = getGroupSettings(event?.chat, scope);
    if (!settings) return;
    if (!isFeatureEnabled("reception", { chatId: event?.chat, isGroup: true, bot: scope })) return;

    const participants = Array.isArray(event.participants) ? event.participants : [];
    const pending = { ...(settings.receptionPending || {}) };
    const registrations = settings.receptionRegistrations || {};
    const prompts = [];

    for (const participant of participants) {
        const aliases = collectAliases(participant);
        const userJid = preferredUserJid(aliases);
        if (!userJid) continue;

        // Skip if already registered under any alias in this reception group.
        if (findRecordByAliases(registrations, aliases, event.chat)) {
            continue;
        }

        const linkedRecord = findLinkedRegistration(event.chat, aliases, scope);
        if (linkedRecord) {
            copyLinkedRegistrationToReception(settings, event.chat, aliases, linkedRecord);
            continue;
        }

        // Skip if already pending under any alias.
        if (findRecordByAliases(pending, aliases, event.chat)) {
            continue;
        }

        const record = {
            step: "nickname",
            userJid,
            participantJids: aliases,
            inviterJid: event.author && event.author !== userJid ? event.author : null,
            receptionGroupJid: event.chat,
            startedAt: Date.now(),
        };
        for (const alias of aliases) pending[alias] = record;
        prompts.push({ userJid, record });
    }

    if (prompts.length === 0) return { started: 0, sent: 0 };

    // Save BEFORE sending: members can reply instantly after seeing the prompt.
    saveObject(settings, "receptionPending", pending);

    const prompt = `🌸 أهلاً بك في الاستقبال!

1) اختر لقب شخصية أنمي واكتبه هنا مباشرة.
مثال: ياماتو
||اكتب اللقب هنا مباشرة - من غير منشن ولا ريبلاي.||

بعدها سنسألك عن الشخص الذي أضافك.`;
    let sent = 0;
    const useCustomPrompt = isTemplateCustomized(scope, "reception_prompt");
    for (const { userJid, record } of prompts) {
        try {
            const promptText = useCustomPrompt
                ? getTemplateText(scope, "reception_prompt", { user: userJid.split("@")[0] })
                : `@${userJid.split("@")[0]}\n${prompt}`;
            await ctx.sock.sendMessage(event.chat, {
                text: promptText,
                mentions: [userJid],
            });
            sent += 1;
        } catch (error) {
            console.error("Reception prompt error:", error?.message || error);
            for (const alias of record.participantJids || [userJid]) delete pending[alias];
        }
    }
    if (sent !== prompts.length) saveObject(settings, "receptionPending", pending);
    return { started: prompts.length, sent };
}

/** Start the same reception flow for one member selected by an administrator. */
export async function beginReceptionForMember(ctx, { chat, participant, author } = {}) {
    const scope = ctx?.bot || ctx || null;
    const settings = getGroupSettings(chat, scope);
    const aliases = collectAliases(participant);
    if (!settings || !aliases.length) return { ok: false, reason: "invalid_target" };
    if (!isFeatureEnabled("reception", { chatId: chat, isGroup: true, bot: scope })) {
        return { ok: false, reason: "disabled" };
    }
    if (findRecordByAliases(settings.receptionRegistrations, aliases, chat)) {
        return { ok: false, reason: "registered" };
    }
    const linkedRecord = findLinkedRegistration(chat, aliases, scope);
    if (linkedRecord) {
        copyLinkedRegistrationToReception(settings, chat, aliases, linkedRecord);
        return { ok: false, reason: "registered_in_linked_primary", userJid: linkedRecord.userJid || preferredUserJid(aliases) };
    }
    if (findRecordByAliases(settings.receptionPending, aliases, chat)) {
        return { ok: false, reason: "pending" };
    }

    const result = await beginReceptionForAddedMembers(ctx, {
        chat,
        participants: [participant],
        author,
    });
    if (result?.sent) return { ok: true, userJid: preferredUserJid(aliases) };
    return { ok: false, reason: "send_failed" };
}

export async function removeGroupNicknamesWhenMembersLeave(event, scope = null) {
    const groupSettings = getGroupSettings(event?.chat, scope);
    if (!groupSettings) return 0;

    const participants = Array.isArray(event?.participants) ? event.participants : [];
    const aliases = new Set();
    for (const participant of participants) {
        for (const a of collectAliases(participant)) aliases.add(a);
    }
    if (!aliases.size) return 0;

    const members = { ...(groupSettings.receptionMembers || {}) };
    const removed = new Set();
    for (const jid of aliases) {
        if (members[jid]) {
            removed.add(jid);
            delete members[jid];
        }
    }
    // Also remove by identity match across keys
    for (const [jid, record] of Object.entries(members)) {
        if (findRecordByAliases({ [jid]: record }, [...aliases])) {
            removed.add(jid);
            delete members[jid];
        }
    }

    const registrations = { ...(groupSettings.receptionRegistrations || {}) };
    for (const jid of Object.keys(registrations)) {
        if (aliases.has(jid) || findRecordByAliases({ [jid]: registrations[jid] }, [...aliases], event.chat)) {
            delete registrations[jid];
            removed.add(jid);
        }
    }
    const nicknames = { ...(groupSettings.nicknames || {}) };
    for (const jid of Object.keys(nicknames)) {
        if (aliases.has(jid) || findRecordByAliases({ [jid]: nicknames[jid] }, [...aliases], event.chat)) {
            delete nicknames[jid];
            removed.add(jid);
        }
    }
    const pending = { ...(groupSettings.receptionPending || {}) };
    for (const [jid, record] of Object.entries(pending)) {
        if (aliases.has(jid) || aliases.has(record?.userJid) || (record?.participantJids || []).some((alias) => aliases.has(alias))) delete pending[jid];
    }
    saveObject(groupSettings, "receptionMembers", members);
    saveObject(groupSettings, "receptionRegistrations", registrations);
    saveObject(groupSettings, "nicknames", nicknames);
    saveObject(groupSettings, "receptionPending", pending);
    const linked = { ...(groupSettings.linkedReceptionMembers || {}) };
    let linkedChanged = false;
    for (const jid of Object.keys(linked)) if (aliases.has(jid) || findRecordByAliases({ [jid]: linked[jid] }, [...aliases])) { delete linked[jid]; linkedChanged = true; }
    if (linkedChanged) saveObject(groupSettings, "linkedReceptionMembers", linked);
    return removed.size;
}

export async function welcomeRegisteredMembersInGroup(ctx, event) {
    const scope = ctx?.bot || ctx || null;
    const isSub = resolveBotScope(scope).isSubBot;
    const groupSettings = getGroupSettings(event?.chat, scope);
    if (!groupSettings) return new Set();
    const legacyMainMembers = (!isSub && event.chat === global.db?.settings?.receptionMainGroupJid)
        ? (global.db?.settings?.receptionMembers || {}) : {};
    const linkedPrimaryJid = getReceptionPrimaryGroupJid(event.chat, scope) || event.chat;
    const members = { ...legacyMainMembers, ...getLinkedReceptionMembers(linkedPrimaryJid, scope), ...(groupSettings.receptionMembers || {}) };
    const participants = Array.isArray(event?.participants) ? event.participants : [];
    const pendingWelcome = [];
    const registeredJids = new Set();

    for (const participant of participants) {
        const aliases = collectAliases(participant);
        const jid = preferredUserJid(aliases);
        const localRegistration = (jid && groupSettings.receptionRegistrations?.[jid]) || findRecordByAliases(groupSettings.receptionRegistrations, aliases, event.chat);
        const record = (jid && members[jid]) || findRecordByAliases(members, aliases) || localRegistration;
        if (!record) continue;
        const key = jid || preferredUserJid(collectAliases(record)) || aliases[0];
        registeredJids.add(key);
        if (record.welcomedAt || record.welcomedAtMainGroup) continue;
        pendingWelcome.push({ jid: key, record });
    }

    if (!pendingWelcome.length) return registeredJids;

        let groupName = "";
    try {
        if (typeof ctx.sock?.groupMetadata === "function") {
            const meta = await ctx.sock.groupMetadata(event.chat);
            groupName = meta?.subject || "";
        }
    } catch {}
    const lines = pendingWelcome.map(({ jid, record }) =>
        getTemplateText(scope, "welcome_registered_group", {
            user: jid.split("@")[0],
            nickname: record.nickname || "",
            group: groupName,
        })
    );
const mentions = pendingWelcome.map(({ jid }) => jid);

    try {
        await ctx.sock.sendMessage(event.chat, {
            text: lines.join("\n\n"),
            mentions,
        });
        for (const { jid, record } of pendingWelcome) {
            members[jid] = { ...record, welcomedAt: Date.now() };
        }
        saveObject(groupSettings, "receptionMembers", members);
        return registeredJids;
    } catch (error) {
        console.error("Group join welcome error:", error?.message || error);
        return new Set();
    }
}

/**
 * Get all pending registrations for a reception group (for admin management).
 */
export function getPendingRegistrations(chat, scope = null) {
    const settings = getGroupSettings(chat, scope);
    if (!settings) return {};
    return settings.receptionPending || {};
}

/**
 * Get all completed registrations for a reception group.
 */
export function getCompletedRegistrations(chat, scope = null) {
    const settings = getGroupSettings(chat, scope);
    if (!settings) return {};
    return settings.receptionRegistrations || {};
}

/**
 * Cancel a pending registration for a specific user.
 */
export async function cancelPendingRegistration(chat, userJid, scope = null) {
    const settings = getGroupSettings(chat, scope);
    if (!settings) return false;
    const pending = { ...(settings.receptionPending || {}) };
    let removed = false;
    for (const [alias, record] of Object.entries(pending)) {
        if (record?.userJid === userJid || (record?.participantJids || []).includes(userJid)) {
            delete pending[alias];
            removed = true;
        }
    }
    if (removed) saveObject(settings, "receptionPending", pending);
    return removed;
}

/**
 * Edit a member's nickname (admin only).
 */
export async function editNickname(chat, targetJid, newNickname, scope = null) {
    const settings = getGroupSettings(chat, scope);
    if (!settings) return { ok: false, error: "⚠️ لا توجد بيانات لهذه المجموعة" };

    const registrations = { ...(settings.receptionRegistrations || {}) };
    const record = registrations[targetJid] || findRecordByAliases(registrations, targetJid, chat);
    const manualNicknames = { ...(settings.nicknames || {}) };
    const manualEntry = Object.prototype.hasOwnProperty.call(manualNicknames, targetJid) ? manualNicknames[targetJid] : null;
    if (!record && !manualEntry) return { ok: false, error: "العضو غير مسجل في هذا الجروب" };
    const registrationKey = Object.entries(registrations).find(([jid, value]) => jid === targetJid || value === record)?.[0] || targetJid;
    const primaryGroupJid = getReceptionPrimaryGroupJid(chat, scope);
    const primarySettings = primaryGroupJid ? (getGroupSettings(primaryGroupJid, scope) || {}) : {};
    const linkedMembers = { ...(primarySettings.linkedReceptionMembers || {}) };
    const linkedRecord = findRecordByAliases(linkedMembers, targetJid);
    const linkedEntry = Object.entries(linkedMembers).find(([, value]) => value === linkedRecord);

    const normalizedNew = normalizeText(newNickname).replace(/\s+/g, " ");
    if (normalizedNew.length < 2) return { ok: false, error: "اللقب قصير جداً" };

    // التحقق من أن اللقب الجديد هو شخصية أنمي/مانغا حقيقية (ينطبق على المشرفين أيضاً)
    const nicknameCheck = await isAnimeCharacterName(newNickname);
    if (nicknameCheck.rateLimited) {
        return { ok: false, error: "خدمة التحقق من شخصيات الأنمي مشغولة حالياً. يرجى المحاولة لاحقاً." };
    }
    if (nicknameCheck.apiError) {
        return { ok: false, error: "تعذر التحقق من الشخصية حالياً. يرجى المحاولة لاحقاً." };
    }
    if (!nicknameCheck.verified) {
        return { ok: false, error: `الاسم "*${newNickname}*" ليس شخصية أنمي موثقة.` };
    }

    // Check duplicate within this reception group (excluding current user)
    const duplicate = Object.entries(registrations).some(([jid, rec]) =>
        jid !== targetJid &&
        normalizeText(rec?.nickname || "").replace(/\s+/g, " ") === normalizedNew
    ) || Object.entries(settings.nicknames || {}).some(([jid, value]) =>
        jid !== targetJid && normalizeText(typeof value === "string" ? value : value?.nickname || "").replace(/\s+/g, " ") === normalizedNew
    ) || Object.entries(settings.receptionMembers || {}).some(([jid, value]) =>
        jid !== targetJid && normalizeText(value?.nickname || "").replace(/\s+/g, " ") === normalizedNew
    ) || Object.values(settings.receptionPending || {}).some((pending) =>
        pending?.userJid !== targetJid && normalizeText(pending?.nickname || "").replace(/\s+/g, " ") === normalizedNew
    ) || Object.entries(linkedMembers).some(([jid, value]) =>
        value !== (linkedRecord || null) && jid !== targetJid && normalizeText(value?.nickname || "").replace(/\s+/g, " ") === normalizedNew
    );
    if (duplicate) return { ok: false, error: "اللقب مستخدم بالفعل من عضو آخر في هذا الجروب" };

    const oldNickname = record?.nickname || (typeof manualEntry === "string" ? manualEntry : manualEntry?.nickname) || newNickname;
    if (record) {
        record.nickname = newNickname;
        record.nicknameData = nicknameCheck.data || null;
        registrations[registrationKey] = record;
    }

    const members = { ...(settings.receptionMembers || {}) };
    const memberRecord = members[targetJid] || findRecordByAliases(members, targetJid, chat);
    const memberKey = Object.entries(members).find(([jid, value]) => jid === targetJid || value === memberRecord || normalizeText(value?.nickname || "") === normalizeText(oldNickname))?.[0];
    if (memberKey) {
        members[memberKey] = { ...members[memberKey], nickname: newNickname };
        saveObject(settings, "receptionMembers", members);
    }

    const nicknames = { ...(settings.nicknames || {}) };
    if (Object.prototype.hasOwnProperty.call(nicknames, targetJid)) {
        const current = nicknames[targetJid];
        nicknames[targetJid] = typeof current === "string" ? newNickname : { ...current, nickname: newNickname };
        saveObject(settings, "nicknames", nicknames);
    }

    if (linkedEntry) {
        linkedMembers[linkedEntry[0]] = { ...linkedRecord, nickname: newNickname };
        saveObject(primarySettings, "linkedReceptionMembers", linkedMembers);
    }

    if (!record) {
        const current = manualEntry;
        manualNicknames[targetJid] = typeof current === "string" ? newNickname : { ...current, nickname: newNickname };
        saveObject(settings, "nicknames", manualNicknames);
        if (!memberKey) {
            const updatedMembers = { ...(settings.receptionMembers || {}) };
            updatedMembers[targetJid] = {
                userJid: targetJid,
                nickname: newNickname,
                registeredAt: Date.now(),
                welcomedAt: null,
            };
            saveObject(settings, "receptionMembers", updatedMembers);
        }
        try {
            grantReceptionCharacter(targetJid, {
                nickname: newNickname,
                animeTitle: nicknameCheck.data?.mediaTitle || nicknameCheck.data?.animeTitle || "",
                fullName: nicknameCheck.data?.nameFull || newNickname,
            });
        } catch {}
        return { ok: true, oldNickname, newNickname, targetJid };
    }

    saveObject(settings, "receptionRegistrations", registrations);
    try {
        grantReceptionCharacter(targetJid, {
            nickname: newNickname,
            animeTitle: nicknameCheck.data?.mediaTitle || nicknameCheck.data?.animeTitle || "",
            fullName: nicknameCheck.data?.nameFull || newNickname,
        });
    } catch {}
    return { ok: true, oldNickname, newNickname, targetJid };
}

/**
 * Handle incoming reception messages (nickname + inviter steps).
 */
export async function handleReceptionMessage(message) {
    if (!message?.isGroup || !message.chat || !message.sender || !message.body) return false;

    const body = String(message.body).trim();
    if (!body || /^[.!/]/.test(body)) return false;

    const scope = message?.bot || null;
    const settings = getGroupSettings(message.chat, scope);
    if (!settings) return false;
    if (!isFeatureEnabled("reception", { chatId: message.chat, isGroup: true, bot: scope })) return false;

    const senderAliases = collectMessageSenderAliases(message);
    if (!senderAliases.length) return false;

    // Serialize all steps for this identity so two rapid messages cannot interleave.
    const lockKey = `reception:${getScopeKey(scope)}:${message.chat}:${preferredUserJid(senderAliases) || senderAliases[0]}`;
    return withIdentityLock(lockKey, async () => {
        const pending = { ...(settings.receptionPending || {}) };
        const state = findRecordByAliases(pending, senderAliases, message.chat);
        if (!state || state.receptionGroupJid !== message.chat) return false;

        const senderJid = state.userJid || preferredUserJid(senderAliases) || message.sender;

        const linkedRecord = findLinkedRegistration(message.chat, senderAliases, scope);
        if (linkedRecord) {
            for (const alias of state.participantJids || [senderJid]) delete pending[alias];
            saveObject(settings, "receptionPending", pending);
            copyLinkedRegistrationToReception(settings, message.chat, senderAliases, linkedRecord);
            return `✅ أنت مسجل مسبقاً بلقب *${linkedRecord.nickname}* في المجموعة الأساسية المرتبطة؛ لن ننشئ تسجيلاً أو نقاطاً مكررة.`;
        }

        // Expire abandoned registrations after 24 hours.
        if (Date.now() - Number(state.startedAt || 0) > 24 * 60 * 60 * 1000) {
            for (const alias of state.participantJids || [senderJid]) delete pending[alias];
            saveObject(settings, "receptionPending", pending);
            return "انتهت مهلة التسجيل. اطلب من المشرف إعادة استقبالِك.";
        }

        if (state.step === "nickname") {
            if (body.length < 2 || body.length > 32) {
                return "اكتب لقباً من حرفين إلى 32 حرفاً، مثل: ياماتو.";
            }

            // Accept only a character verified as appearing in an anime.
            const nicknameCheck = await isAnimeCharacterName(body);

            // إذا تم تقييد معدل الطلبات من AniList، لا نرفض اللقب نهائياً — نطلب إعادة المحاولة لاحقاً
            if (nicknameCheck.rateLimited) {
                return "⚠️ خدمة التحقق من شخصيات الأنمي مشغولة حالياً. يرجى إعادة إرسال اللقب بعد بضع ثوانٍ.";
            }

            // إذا كان هناك خطأ في API وعدم وجود كاش موثق، لا نقبل اللقب
            if (nicknameCheck.apiError) {
                return "❌ تعذر التحقق من الشخصية حالياً. يرجى المحاولة مرة أخرى لاحقاً.";
            }

            if (!nicknameCheck.verified) {
                const suggestionText = nicknameCheck.suggestions && nicknameCheck.suggestions.length > 0
                    ? "\n\n" + formatSuggestions(nicknameCheck.suggestions)
                    : "";
                return `❌ الاسم "*${body}*" ليس شخصية أنمي موثقة.${suggestionText}\n\n🔍 جرّب اسماً مثل: ناروتو، لوفي، ياماتو، غوجو، أو أي شخصية أنمي أخرى.`;
            }

            // التحقق من التكرار داخل المجموعة نفسها (يحتفظ باسم المستخدم الحالي)
            const normalizedNickname = normalizeText(body).replace(/\s+/g, " ");
            const registered = Object.entries(settings.receptionRegistrations || {}).some(([jid, record]) =>
                jid !== senderJid &&
                normalizeText(record?.nickname || "").replace(/\s+/g, " ") === normalizedNickname
            ) || Object.entries(settings.nicknames || {}).some(([jid, value]) =>
                jid !== senderJid && normalizeText(typeof value === "string" ? value : value?.nickname || "").replace(/\s+/g, " ") === normalizedNickname
            ) || Object.entries(settings.receptionMembers || {}).some(([jid, value]) =>
                jid !== senderJid && normalizeText(value?.nickname || "").replace(/\s+/g, " ") === normalizedNickname
            ) || Object.entries(getLinkedReceptionMembers(getReceptionPrimaryGroupJid(message.chat, scope) || "", scope) || {}).some(([jid, value]) =>
                jid !== senderJid && !identitiesMatch(senderAliases, collectAliases(value)) && normalizeText(value?.nickname || "").replace(/\s+/g, " ") === normalizedNickname
            );
            const pendingUse = [...new Map(
                Object.values(pending)
                    .filter((record) => record?.userJid !== senderJid)
                    .map((record) => [record?.userJid || record?.participantJids?.[0], record])
            ).values()].some(
                (record) => normalizeText(record?.nickname || "").replace(/\s+/g, " ") === normalizedNickname
            );
            if (registered || pendingUse) {
                return `⚠️ اللقب *${body}* مستخدم بالفعل في هذه المجموعة أو في المجموعة الأساسية. اختر لقباً آخر.`;
            }

            // حفظ اللقب المتحقق منه مع بيانات AniList إن وجدت
            state.nickname = body;
            state.nicknameData = nicknameCheck.data || null;
            state.step = "inviter";
            // Merge any new sender aliases discovered on this message.
            const merged = [...new Set([...(state.participantJids || []), ...senderAliases].map(normalizeJid).filter(Boolean))];
            state.participantJids = merged;
            for (const alias of merged) pending[alias] = state;
            saveObject(settings, "receptionPending", pending);
            return `✅ تم التحقق من الشخصية بنجاح!\n⚔️ الشخصية: ${nicknameCheck.data?.nameFull || body}\n🟣 لقبك أصبح معتمداً في Musashi.\n\nمن الشخص الذي أضافك؟ اكتب اسمه، أو اكتب *لا أعلم* إذا كنت لا تعرف.`;
        }

        if (state.step === "inviter") {
            const registrations = { ...(settings.receptionRegistrations || {}) };
            if (registrations[senderJid] || findRecordByAliases(registrations, senderAliases)) {
                for (const alias of state.participantJids || [senderJid]) delete pending[alias];
                saveObject(settings, "receptionPending", pending);
                return "تم تسجيلك مسبقاً، ولن تُحتسب نقاط مكررة.";
            }

            const unknown = isUnknown(body);
            const inviterJid = unknown ? null : state.inviterJid;
            const points = { ...(settings.receptionPoints || {}) };
            let awarded = false;

            // Credit only the actual WhatsApp group-add author, not a typed name.
            // Award at most ONCE per invited member, even if the registration is
            // wiped by leaving and the member registers again later.
            const awardedInvites = { ...(settings.receptionAwardedInvites || {}) };
            if (inviterJid && inviterJid !== senderJid && awardedInvites[senderJid] !== inviterJid && !awardedInvites[senderJid]) {
                points[inviterJid] = Number(points[inviterJid] || 0) + 1;
                awarded = true;
                saveObject(settings, "receptionPoints", points);
            }
            if (inviterJid && inviterJid !== senderJid && !awardedInvites[senderJid]) {
                awardedInvites[senderJid] = inviterJid;
                saveObject(settings, "receptionAwardedInvites", awardedInvites);
            }

            registrations[senderJid] = {
                userJid: senderJid,
                participantJids: [...new Set([...(state.participantJids || []), ...senderAliases])],
                receptionGroupJid: message.chat,
                nickname: state.nickname,
                inviterJid: awarded ? inviterJid : null,
                inviterAnswer: unknown ? "لا أعلم" : body.slice(0, 80),
                pointsAwarded: awarded,
                completedAt: Date.now(),
            };
            for (const alias of state.participantJids || [senderJid]) delete pending[alias];
            saveObject(settings, "receptionRegistrations", registrations);
            saveObject(settings, "receptionPending", pending);

            const members = { ...(settings.receptionMembers || {}) };
            members[senderJid] = {
                userJid: senderJid,
                participantJids: [...new Set([...(state.participantJids || []), ...senderAliases])],
                receptionGroupJid: message.chat,
                nickname: state.nickname,
                registeredAt: Date.now(),
                welcomedAt: null,
            };
            saveObject(settings, "receptionMembers", members);

            // ربط نظام الاستقبال بنظام الشخصيات: منح العضو تلقائياً شخصية البداية المطابقة للقب الأنمي الذي اختاره
            let starterGranted = false;
            try {
                const granted = grantReceptionCharacter(senderJid, {
                    nickname: state.nickname,
                    animeTitle: state.nicknameData?.mediaTitle || state.nicknameData?.animeTitle || "لقب الاستقبال الرسمي",
                    fullName: state.nicknameData?.nameFull || state.nickname,
                });
                starterGranted = Boolean(granted?.ok);
            } catch {}

            const participantJids = [...new Set([...(state.participantJids || []), ...senderAliases])];
            const primaryGroupJid = getReceptionPrimaryGroupJid(message.chat, scope);
            const primaryGroupSettings = primaryGroupJid ? (getGroupSettings(primaryGroupJid, scope) || {}) : {};
            let primaryRecord = null;
            if (primaryGroupJid) {
                const linkedMembers = { ...(primaryGroupSettings.linkedReceptionMembers || {}) };
                const existing = findRecordByAliases(linkedMembers, participantJids);
                const existingKey = Object.entries(linkedMembers).find(([, value]) => value === existing)?.[0];
                const key = existingKey || senderJid;
                primaryRecord = linkedMembers[key] = {
                    ...(existing || {}),
                    userJid: existing?.userJid || senderJid,
                    participantJids: [...new Set([...(existing?.participantJids || []), ...participantJids])],
                    nickname: existing?.nickname || state.nickname,
                    sourceReceptionGroupJid: existing?.sourceReceptionGroupJid || message.chat,
                    sourceReceptionGroups: [...new Set([...(existing?.sourceReceptionGroups || []), message.chat])],
                    registeredAt: existing?.registeredAt || Date.now(),
                    welcomedAt: existing?.welcomedAt || null,
                };
                saveObject(primaryGroupSettings, "linkedReceptionMembers", linkedMembers);
            }

            let privateMessageSent = false;
            let blockedMissingRules = false;
            try {
                const sock = typeof message.client === "function" ? await message.client() : message.sock;
                if (sock?.sendMessage) {
                    const receptionGroupSettings = getGroupSettings(message.chat, scope) || {};
                    const primaryJid = getReceptionPrimaryGroupJid(message.chat, scope);
                    const targetPrimarySettings = primaryJid ? (getGroupSettings(primaryJid, scope) || {}) : receptionGroupSettings;
                    const hasLocalReceptionOverride = Boolean(
                        receptionGroupSettings.receptionInviteLink && receptionGroupSettings.receptionRules
                    );
                    const linkOwnerGroupJid = hasLocalReceptionOverride
                        ? message.chat
                        : (primaryJid || message.chat);
                    const targetSettings = hasLocalReceptionOverride
                        ? receptionGroupSettings
                        : (primaryJid ? targetPrimarySettings : receptionGroupSettings);

                    let inviteLink = hasLocalReceptionOverride
                        ? receptionGroupSettings.receptionInviteLink
                        : (
                            receptionGroupSettings.receptionInviteLink ||
                            getGroupInviteLink(linkOwnerGroupJid, scope) ||
                            ""
                        );
                    if (!inviteLink && primaryJid && typeof sock.groupInviteCode === "function") {
                        try {
                            const code = await sock.groupInviteCode(primaryJid);
                            if (code) inviteLink = `https://chat.whatsapp.com/${code}`;
                        } catch {}
                    }
                    if (!inviteLink && typeof sock.groupInviteCode === "function") {
                        try {
                            const code = await sock.groupInviteCode(message.chat);
                            if (code) inviteLink = `https://chat.whatsapp.com/${code}`;
                        } catch {}
                    }

                    const welcomeText =
                        receptionGroupSettings.receptionWelcomeText ||
                        targetSettings.receptionWelcomeText ||
                        "ادخل من الرابط، واقرأ قوانين المجموعة الأساسية قبل المشاركة.";
                    const fallbackRulesText = hasLocalReceptionOverride
                        ? receptionGroupSettings.receptionRules
                        : (targetSettings.receptionRules || "");

                    let rulesTextForVars = fallbackRulesText || "";
                    try {
                        const rulesData = getGroupRules(linkOwnerGroupJid, scope);
                        if (rulesData?.items?.length) {
                            rulesTextForVars = rulesData.items.map((r) => `${r.number}. ${r.text}`).join("\n");
                        }
                    } catch {}

                    if (isTemplateCustomized(message.bot || null, "private_acceptance")) {
                        await sock.sendMessage(senderJid, {
                            text: getTemplateText(message.bot || null, "private_acceptance", {
                                nickname: primaryRecord?.nickname || state.nickname,
                                link: inviteLink || "لم يُعَيَّن رابط دعوة لهذه المجموعة بعد؛ تواصل مع مشرفيها.",
                                rules: rulesTextForVars || "لم يضع المشرفون قوانين لهذه المجموعة بعد.",
                                welcome: welcomeText,
                            }),
                        });
                        privateMessageSent = true;
                    } else if (inviteLink) {
                        const inviteRes = await sendGroupInviteWithRules({
                            conn: sock,
                            bot: message.bot || null,
                            recipientChat: senderJid,
                            targetGroupJid: linkOwnerGroupJid,
                            inviteLink,
                            nickname: primaryRecord?.nickname || state.nickname,
                            welcomeText,
                            fallbackRulesText,
                            overrideRulesText: hasLocalReceptionOverride ? receptionGroupSettings.receptionRules : "",
                            dedupKey: `reception:${message.chat}:${senderJid}:${primaryRecord?.nickname || state.nickname}`,
                            requestedBy: senderJid,
                        });
                        if (inviteRes.ok) {
                            privateMessageSent = true;
                        } else if (inviteRes.blockedNoRules) {
                            blockedMissingRules = true;
                        }
                    } else {
                        await sock.sendMessage(senderJid, {
                            text: buildPrivateAcceptanceMessage({
                                nickname: primaryRecord?.nickname || state.nickname,
                                inviteLink: "لم يُعَيّن رابط دعوة لهذه المجموعة بعد؛ تواصل مع مشرفيها.",
                                rules: rulesTextForVars || "لم يضع المشرفون قوانين لهذه المجموعة بعد.",
                                welcomeText,
                            }),
                        });
                        privateMessageSent = true;
                    }
                }
            } catch (error) {
                console.error("Reception private acceptance message error:", error?.message || error);
            }

            const charLine = starterGranted
                ? `\n🎴 تم منحك شخصية البداية الخاصة بلقبك (*${state.nickname}*) وإضافتها تلقائياً في *.شخصياتي* وبطاقتك *.بروفايل*!`
                : "";
            const privateStatus = blockedMissingRules
                ? "\n⚠️ اكتمل تسجيلك بنجاح، لكن لم تُسجّل قوانين المجموعة بعد؛ تم تنبيه المالك لإضافتها قبل إرسال رابط الدعوة."
                : privateMessageSent
                ? "\n📩 أرسلنا لك رسالة القبول والقوانين ورابط الدعوة في الخاص."
                : "\n⚠️ اكتمل تسجيلك، لكن تعذر إرسال الخاص. افتح محادثة البوت وأرسل له مرحباً لاستلام رابط الجروب والقوانين.";
            return (unknown
                ? `🎉 اكتمل تسجيلك يا *${state.nickname}*!\nتم تسجيل إجابتك: *لا أعلم*، لذلك لم تُحتسب نقطة.`
                : `🎉 اكتمل تسجيلك يا *${state.nickname}*!\n${awarded ? "🏅 تم منح الشخص الذي أضافك نقطة واحدة." : "لم نتمكن من التحقق من الشخص الذي أضافك، لذلك لم تُحتسب نقطة."}`) + charLine + privateStatus;
        }

        return false;
    });
}

export { buildPrivateAcceptanceMessage, normalizeText, isUnknown, validGroupInviteLink };
export default {
    beginReceptionForAddedMembers,
    handleReceptionMessage,
    removeGroupNicknamesWhenMembersLeave,
    welcomeRegisteredMembersInGroup,
    getPendingRegistrations,
    getCompletedRegistrations,
    cancelPendingRegistration,
    editNickname,
    buildPrivateAcceptanceMessage,
};
