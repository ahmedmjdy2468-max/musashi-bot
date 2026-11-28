import { getPendingRegistrations, getCompletedRegistrations, cancelPendingRegistration, editNickname, beginReceptionForMember } from "../../core/reception.js";
import { logAdminAction } from "../../core/auditLog.js";
import { isFeatureEnabled, getFeatureMeta, formatFeatureDisabledMessage } from "../../core/features.js";
import { setFeature } from "./settings.js";
import { validGroupInviteLink } from "../../core/reception.js";
import { randomBytes } from "node:crypto";
import { getReceptionPrimaryGroupJid, getLinkedReceptionMembers, getGroupNickname } from "../../core/groupNicknames.js";
import {
  extractOptionalRolePrefix,
  checkRulesAdminPermission,
  setGroupInviteLink,
  sendGroupInviteWithRules,
  resolveEffectiveRulesLink,
} from "../../core/rules.js";
import { getScopedGroup, getScopedSettings, isUnscopedSubBot, resolveBotScope } from "../../core/botScope.js";

const handler = async (m, { command, conn, bot, text, args }) => {
    if (isUnscopedSubBot(bot)) return conn.sendMessage(m.chat, { text: "⛔ تعذّر تحديد هوية البوت الفرعي المعزول لإدارة الاستقبال." });
    const isSub = resolveBotScope(bot).isSubBot;
    const perm = checkRulesAdminPermission(m, { bot, conn });
    const isAdmin = Boolean(perm.allowed);
    if (!m.isGroup) {
        if (command === "تعيين_رابط_المجموعة" && m.isOwner) {
            const roleInfo = extractOptionalRolePrefix(text, m.chat, { scope: bot });
            if (roleInfo.explicitRole && roleInfo.ok) {
                const res = setGroupInviteLink(roleInfo.chatId, roleInfo.rest, { scope: bot });
                if (!res.ok) return m.reply(res.error);
                return m.reply(`✅ تم ربط رابط الدعوة بـ *${roleInfo.roleName}*:\n🔗 ${res.link}`);
            }
        }
        return m.reply("هذه الأوامر تعمل داخل جروبات الاستقبال فقط.");
    }
    const settings = getScopedGroup(m.chat, bot, { create: true }) || {};
    const scopedSettings = getScopedSettings(bot);
    const receptionEnabled = () => isFeatureEnabled("reception", { chatId: m.chat, isGroup: true, bot });

    if (command === "تعيين_الجروب_الأساسي") {
        if (!isAdmin) return m.reply("إصدار رمز ربط المجموعة الأساسية متاح لمشرفيها فقط.");
        const tokens = { ...(scopedSettings.receptionLinkTokens || {}) };
        for (const [code, entry] of Object.entries(tokens)) if (Date.now() - Number(entry.createdAt || 0) > 24 * 60 * 60 * 1000) delete tokens[code];
        const code = randomBytes(16).toString("hex").toUpperCase();
        tokens[code] = { primaryGroupJid: m.chat, createdAt: Date.now(), createdBy: m.sender };
        scopedSettings.receptionLinkTokens = tokens;
        logAdminAction(m.sender, "create_reception_group_link", m.chat, {}, m.chat);
        global.db.flushSync?.();
        return m.reply(`🔗 رمز ربط المجموعة الأساسية: *${code}*\nأرسله لمشرف مجموعة الاستقبال ليكتب داخلها: .ربط_المجموعة_الأساسية ${code}\nالرمز صالح 24 ساعة ويمكن استخدامه لربط أكثر من مجموعة استقبال بهذه المجموعة.`);
    }

    if (command === "ربط_المجموعة_الأساسية") {
        if (!isAdmin) return m.reply("ربط مجموعة الاستقبال متاح لمشرفيها فقط.");
        const code = String(text || args?.join(" ") || "").trim().toUpperCase();
        const token = scopedSettings?.receptionLinkTokens?.[code];
        if (!token || Date.now() - Number(token.createdAt || 0) > 24 * 60 * 60 * 1000) return m.reply("❌ رمز الربط غير صالح أو انتهت صلاحيته. اطلب رمزاً جديداً من مشرف المجموعة الأساسية.");
        if (token.primaryGroupJid === m.chat) return m.reply("❌ لا يمكن ربط المجموعة بنفسها كمجموعة استقبال.");
        settings.receptionPrimaryGroupJid = token.primaryGroupJid;
        const primary = getScopedGroup(token.primaryGroupJid, bot, { create: true }) || {};
        primary.linkedReceptionGroups = [...new Set([...(primary.linkedReceptionGroups || []), m.chat])];
        global.db.flushSync?.();
        logAdminAction(m.sender, "link_reception_to_primary_group", token.primaryGroupJid, { receptionGroupJid: m.chat }, m.chat);
        return m.reply(`✅ تم ربط هذا الاستقبال بالمجموعة الأساسية: ${token.primaryGroupJid}\nستُنقل التسجيلات الجديدة وألقابها إلى سجل هذه المجموعة فقط.`);
    }

    if (command === "فك_ربط_المجموعة_الأساسية") {
        if (!isAdmin) return m.reply("فك الربط متاح لمشرفي مجموعة الاستقبال فقط.");
        const primaryJid = settings.receptionPrimaryGroupJid;
        if (!primaryJid) return m.reply("هذه المجموعة غير مرتبطة بمجموعة أساسية.");
        delete settings.receptionPrimaryGroupJid;
        const primary = getScopedGroup(primaryJid, bot, { create: false });
        if (primary) primary.linkedReceptionGroups = (primary.linkedReceptionGroups || []).filter((jid) => jid !== m.chat);
        global.db.flushSync?.();
        return m.reply("✅ فُك ربط مجموعة الاستقبال. تبقى التسجيلات السابقة في سجل المجموعة الأساسية.");
    }

    if (command === "المجموعة_الأساسية") {
        const primaryJid = getReceptionPrimaryGroupJid(m.chat, bot);
        if (!primaryJid) return m.reply("لا توجد مجموعة أساسية مرتبطة بهذا الاستقبال بعد.");
        const count = Object.keys(getLinkedReceptionMembers(primaryJid, bot)).length;
        return m.reply(`🔗 المجموعة الأساسية المرتبطة بهذا الاستقبال: ${primaryJid}\n🎭 الأعضاء المسجلون عبر الاستقبالات المرتبطة: ${count}`);
    }

    if (command === "تعيين_رابط_المجموعة") {
        if (!isAdmin) return m.reply("تغيير رابط هذه المجموعة متاح لمشرفيها المصرح لهم فقط.");
        const roleInfo = extractOptionalRolePrefix(text, m.chat, { scope: bot });
        if (roleInfo.explicitRole) {
            if (roleInfo.chatId !== m.chat && !m.isOwner) {
                return m.reply("👑 تعديل رابط مجموعة أخرى عن بُعد متاح لمالك البوت فقط.");
            }
            if (!roleInfo.ok) return m.reply(roleInfo.error);
            const res = setGroupInviteLink(roleInfo.chatId, roleInfo.rest, { scope: bot });
            if (!res.ok) return m.reply(res.error);
            return m.reply(`✅ تم حفظ رابط الدعوة لـ *${roleInfo.roleName}* بنجاح.\n🔗 ${res.link}`);
        }
        const link = String(text || "").trim();
        if (!validGroupInviteLink(link)) return m.reply("أرسل رابط دعوة واتساب صالحاً بعد الأمر: .تعيين_رابط_المجموعة https://chat.whatsapp.com/...");
        settings.receptionInviteLink = link;
        settings.rulesInviteLink = link;
        settings.rulesIncludeLink = true;
        global.db.flushSync?.();
        return m.reply("✅ تم حفظ رابط الدعوة الذي سيُرسل للمسجلين ومرفقاً بقوانين هذه المجموعة. الإعداد خاص بهذه المجموعة ولا يؤثر في غيرها.");
    }

    if (command === "رابط_المجموعة") {
        const link = await resolveEffectiveRulesLink(m.chat, conn, { scope: bot });
        if (!link) {
            return m.reply("⚠️ لا يوجد رابط متاح؛ عيّن رابطاً مخصصاً لهذه المجموعة عبر *.تعيين رابط المجموعة <الرابط>*.");
        }
        const res = await sendGroupInviteWithRules({
            conn,
            bot,
            recipientChat: m.chat,
            targetGroupJid: m.chat,
            inviteLink: link,
            quoted: m,
            dedupKey: `rec_link:${m.key?.id || m.chat}`,
            requestedBy: m.sender,
        });
        if (!res.ok) return m.reply(res.noticeText || res.error);
        return;
    }

    if (command === "مسح_رابط_المجموعة") {
        if (!isAdmin) return m.reply("مسح رابط المجموعة متاح لمشرفيها فقط.");
        delete settings.receptionInviteLink;
        delete settings.rulesInviteLink;
        global.db.flushSync?.();
        return m.reply("✅ أزيل الرابط المخصص؛ سيستخدم البوت رابط الدعوة المباشر لهذه المجموعة عند توفره.");
    }

    if (command === "مسح_رابط_المجموعة_الأساسية") {
        if (!isAdmin) return m.reply("مسح رابط المجموعة الأساسية متاح لمشرفيها فقط.");
        if (settings.receptionPrimaryGroupJid) return m.reply("نفّذ هذا الأمر داخل المجموعة الأساسية نفسها؛ أما رابط الاستقبال المحلي فامسحه بالأمر .مسح_رابط_المجموعة.");
        delete settings.primaryInviteLink;
        global.db.flushSync?.();
        return m.reply("✅ أزيل رابط هذه المجموعة الأساسية وحدها؛ سيستخدم البوت رابطها المباشر عند توفره.");
    }

    if (command === "تعيين_الرابط_الأساسي" || command === "تعيين_رابط_المجموعة_الأساسية") {
        if (!isAdmin) return m.reply("تغيير رابط المجموعة الأساسية متاح لمشرفي هذه المجموعة فقط.");
        if (settings.receptionPrimaryGroupJid) return m.reply("هذا جروب استقبال. لتغيير رابط القبول الخاص به استخدم .تعيين_رابط_المجموعة. ولتغيير رابط مجموعته الأساسية، نفّذ .تعيين_رابط_المجموعة_الأساسية داخل المجموعة الأساسية نفسها.");
        const link = String(text || "").trim();
        if (!validGroupInviteLink(link)) return m.reply("أرسل رابط دعوة واتساب صالحاً: .تعيين_رابط_المجموعة_الأساسية https://chat.whatsapp.com/...");
        settings.primaryInviteLink = link;
        settings.rulesInviteLink = link;
        settings.rulesIncludeLink = true;
        global.db.flushSync?.();
        return m.reply("✅ تم حفظ رابط هذه المجموعة الأساسية فقط. لن يتغير رابط أي مجموعة أساسية أخرى.");
    }

    if (command === "الرابط_الأساسي" || command === "رابط_المجموعة_الأساسية") {
        const primaryJid = settings.receptionPrimaryGroupJid || m.chat;
        const link = await resolveEffectiveRulesLink(primaryJid, conn, { scope: bot });
        if (!link) return m.reply("⚠️ لم يُعيّن رابط المجموعة الأساسية المرتبطة بعد.");
        const res = await sendGroupInviteWithRules({
            conn,
            bot,
            recipientChat: m.chat,
            targetGroupJid: primaryJid,
            inviteLink: link,
            quoted: m,
            dedupKey: `pri_link:${m.key?.id || primaryJid}`,
            requestedBy: m.sender,
        });
        if (!res.ok) return m.reply(res.noticeText || res.error);
        return;
    }

    if (command === "تعيين_نص_الاستقبال") {
        if (!isAdmin) return m.reply("تعديل رسالة الاستقبال متاح لمشرفي المجموعة فقط.");
        const welcomeText = String(text || "").trim();
        if (!welcomeText) return m.reply("اكتب رسالة المجموعة بعد الأمر: .تعيين_نص_الاستقبال أهلاً بك في مجموعتنا");
        if (welcomeText.length > 800) return m.reply("رسالة الاستقبال لا يمكن أن تتجاوز 800 حرف.");
        settings.receptionWelcomeText = welcomeText;
        global.db.flushSync?.();
        return m.reply("✅ تم حفظ رسالة الاستقبال لهذه المجموعة فقط.");
    }

    if (command === "تعيين_قوانين_الاستقبال") {
        if (!isAdmin) return m.reply("تعديل قوانين القبول متاح لمشرفي هذه المجموعة فقط.");
        const rules = String(text || "").trim();
        if (!rules) return m.reply("اكتب القوانين بعد الأمر: .تعيين_قوانين_الاستقبال الاحترام واجب، ويمنع نشر الروابط.");
        if (rules.length > 3000) return m.reply("لا يمكن أن تتجاوز القوانين 3000 حرف.");
        settings.receptionRules = rules;
        global.db.flushSync?.();
        return m.reply("✅ حُفظت قوانين القبول الخاصة بهذا الاستقبال، وستظهر في رسالة العضو بعد تسجيله.");
    }

    if (command === "مسح_قوانين_الاستقبال") {
        if (!isAdmin) return m.reply("مسح قوانين القبول متاح لمشرفي هذه المجموعة فقط.");
        delete settings.receptionRules;
        global.db.flushSync?.();
        return m.reply("✅ أزيلت القوانين المخصصة؛ سيستخدم البوت قوانين المجموعة الأساسية إن وُجدت.");
    }

    if (command === "إعدادات_الاستقبال") {
        const primaryJid = settings.receptionPrimaryGroupJid || m.chat;
        const primaryGrp = primaryJid ? (getScopedGroup(primaryJid, bot, { create: false }) || {}) : {};
        const primaryLink = primaryJid ? (primaryGrp.primaryInviteLink || primaryGrp.receptionInviteLink || (!isSub && primaryJid === global.db?.settings?.receptionMainGroupJid ? global.db.settings?.receptionMainGroupInvite : "") || "غير معيّن") : "غير مرتبط";
        return m.reply(`⚙️ *إعدادات هذا الاستقبال*\nالمجموعة الأساسية: ${primaryJid || "غير مرتبطة"}\nرابط القبول الخاص بهذا الاستقبال: ${settings.receptionInviteLink || "يستخدم رابط المجموعة الأساسية"}\nرابط المجموعة الأساسية: ${primaryLink}\nقوانين القبول: ${settings.receptionRules ? "مخصصة لهذا الاستقبال" : "تُستخدم قوانين المجموعة الأساسية"}\nرسالة القبول: ${settings.receptionWelcomeText ? "مخصصة لهذا الاستقبال" : "تُستخدم رسالة المجموعة الأساسية"}\n\nللتعديل: .تعيين_رابط_المجموعة، .تعيين_قوانين_الاستقبال، .تعيين_نص_الاستقبال`);
    }

    if (["الاستقبال", "استقبلة"].includes(command)) {
        const receptionMeta = getFeatureMeta("reception");
        return setFeature(m, { conn, bot }, receptionMeta, !receptionEnabled());
    }

    if (command === "استقبله") {
        if (!isAdmin) return m.reply("⚠️ استقبال عضو يدوياً متاح لمشرفي الجروب والمالك فقط.");
        if (!receptionEnabled()) return m.reply(formatFeatureDisabledMessage("reception", ".تفعيل الاستقبال"));
        const rawTarget = m.quoted?.sender || m.quoted?.key?.participant || m.quoted?.key?.participantAlt;
        if (!rawTarget) return m.reply("🎯 ردّ على رسالة العضو ثم اكتب .استقبله.");
        const target = typeof m.lid2jid === "function" ? (await m.lid2jid(rawTarget)) || rawTarget : rawTarget;
        const result = await beginReceptionForMember({ sock: conn, bot }, {
            chat: m.chat,
            participant: target,
            author: null,
        });
        if (result.ok) {
            logAdminAction(m.sender, "start_reception", result.userJid, {}, m.chat);
            return conn.sendMessage(m.chat, { text: `✅ بدأ استقبال @${result.userJid.split("@")[0]}. أُرسلت إليه رسالة اختيار اللقب.`, mentions: [result.userJid] }, { quoted: m });
        }
        const messages = {
            disabled: formatFeatureDisabledMessage("reception", ".تفعيل الاستقبال"),
            registered: "✅ هذا العضو مسجّل في الاستقبال بالفعل.",
            pending: "⏳ لهذا العضو طلب استقبال قيد المتابعة بالفعل.",
            registered_in_linked_primary: "✅ هذا العضو مسجّل بالفعل في المجموعة الأساسية المرتبطة بنفس اللقب؛ تم نسخ تسجيله إلى هذا الجروب تلقائيًا.",
            send_failed: "❌ تعذّر إرسال رسالة الاستقبال للعضو. تحقق من سجل البوت وحاول مرة أخرى.",
        };
        return conn.sendMessage(m.chat, { text: messages[result.reason] || "❌ تعذّر بدء استقبال العضو." });
    }

    if (command === "حالة_الاستقبال") {
        const pending = Object.values(settings.receptionPending || {});
        const uniquePending = new Set(pending.map(record => record?.userJid).filter(Boolean));
        const registered = Object.keys(settings.receptionRegistrations || {}).length;
        return m.reply([
            `╭─━─┈─┈─⟞ 📋 حالة نظام الاستقبال ⟝─┈─┈─━─╮`,
            `┃ الحالة: ${receptionEnabled() ? "🟢 مفعّلة" : "🔴 متوقفة"}`,
            `┃ ⏳ طلبات قيد التسجيل: *${uniquePending.size}*`,
            `┃ ✅ المسجلون في هذا الجروب: *${registered}*`,
            `┃ 💡 للتشغيل: *.تفعيل الاستقبال* · للإيقاف: *.إيقاف الاستقبال*`,
            `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
        ].join("\n"));
    }

    if (command === "قائمة_الطلبات_المعلقة" || command === "طلبات_معلقة") {
        if (!isAdmin && !m.isOwner) return m.reply("عرض الطلبات المعلقة متاح للمشرفين والمالك فقط.");
        const pending = getPendingRegistrations(m.chat, bot);
        const entries = Object.entries(pending).filter(([, record]) => record?.step);
        if (!entries.length) return m.reply("📭 لا توجد طلبات تسجيل معلقة في هذا الجروب.");
        const lines = entries.map(([alias, record], i) => {
            const started = record.startedAt ? new Date(record.startedAt).toLocaleTimeString("ar-EG") : "غير محدد";
            return `${i + 1}. @${alias.split("@")[0]} — الخطوة: ${record.step === "nickname" ? "اختيار اللقب" : "تحديد الداعي"} • بدأ: ${started}`;
        });
        const mentions = entries.map(([alias]) => alias);
        return m.reply(`⏳ *الطلبات المعلقة في الاستقبال* (${entries.length})\n\n${lines.join("\n")}`, { mentions });
    }

    if (["طلبات_المجموعة", "جميع_التسجيلات"].includes(command)) {
        if (!isAdmin && !m.isOwner) return m.reply("عرض التسجيلات متاح للمشرفين والمالك فقط.");
        const completed = getCompletedRegistrations(m.chat, bot);
        const entries = Object.entries(completed).filter(([, record]) => record?.nickname);
        if (!entries.length) return m.reply("📭 لا توجد تسجيلات مكتملة في هذا الجروب.");
        const lines = entries.map(([jid, record], i) => {
            const inviter = record.inviterJid ? `• داعي: @${record.inviterJid.split("@")[0]}` : "";
            const points = record.pointsAwarded ? "• ✅ نقطة محتسبة" : "• ⚠️ بدون نقطة";
            return `${i + 1}. @${jid.split("@")[0]} — لقب: *${record.nickname}* ${inviter} ${points}`;
        });
        const mentions = entries.map(([jid]) => jid);
        return m.reply(`✅ *التسجيلات المكتملة* (${entries.length})\n\n${lines.join("\n")}`, { mentions });
    }

    if (["تشغيل_الاستقبال", "ايقاف_الاستقبال"].includes(command)) {
        const receptionMeta = getFeatureMeta("reception");
        const enabled = command === "تشغيل_الاستقبال";
        return setFeature(m, { conn, bot }, receptionMeta, enabled);
    }

    if (command === "الغاء_تسجيلي") {
        const pending = { ...(settings.receptionPending || {}) };
        const records = [...new Map(Object.values(pending).filter(record => record?.userJid === m.sender).map(record => [record.userJid, record])).values()];
        if (!records.length) return m.reply("لا يوجد لديك تسجيل معلّق لإلغائه.");
        for (const record of records) for (const alias of record.participantJids || [record.userJid]) delete pending[alias];
        settings.receptionPending = pending;
        return m.reply("✅ تم إلغاء طلب تسجيلك وتحرير اللقب المحجوز. اطلب من المشرف إعادة استقبالِك للبدء من جديد.");
    }

    if (command === "إلغاء_تسجيل" || command === "حذف_تسجيل") {
        if (!isAdmin && !m.isOwner) return m.reply("إلغاء تسجيل الأعضاء متاح للمشرفين والمالك فقط.");
        const rawTarget = m.mentionedJid?.[0];
        if (!rawTarget) return m.reply("✏️ قم بمنشن العضو لإلغاء تسجيله: .إلغاء_تسجيل @user");
        const target = typeof m.lid2jid === "function" ? (await m.lid2jid(rawTarget)) || rawTarget : rawTarget;
        const cancelled = await cancelPendingRegistration(m.chat, target, bot);
        if (!cancelled) {
            const registrations = settings.receptionRegistrations || {};
            if (registrations[target]) {
                delete registrations[target];
                settings.receptionRegistrations = registrations;
                const members = { ...(settings.receptionMembers || {}) };
                delete members[target];
                settings.receptionMembers = members;
                const nicknames = { ...(settings.nicknames || {}) };
                delete nicknames[target];
                settings.nicknames = nicknames;
                const linkedMembers = { ...(settings.linkedReceptionMembers || {}) };
                delete linkedMembers[target];
                settings.linkedReceptionMembers = linkedMembers;
                global.db.flushSync?.();
                logAdminAction(m.sender, "delete_registration", target, {}, m.chat);
                return conn.sendMessage(m.chat, { text: `✅ تم حذف تسجيل @${target.split("@")[0]} من هذا الجروب.`, mentions: [target] }, { quoted: m });
            }
            if (settings.linkedReceptionMembers?.[target]) {
                const centralMembers = { ...settings.linkedReceptionMembers };
                delete centralMembers[target];
                settings.linkedReceptionMembers = centralMembers;
                global.db.flushSync?.();
                logAdminAction(m.sender, "delete_primary_reception_member", target, {}, m.chat);
                return conn.sendMessage(m.chat, { text: `✅ تم حذف تسجيل @${target.split("@")[0]} ولقبه من قائمة المجموعة الأساسية.`, mentions: [target] }, { quoted: m });
            }
            return conn.sendMessage(m.chat, { text: "لا يوجد تسجيل معلّق أو مكتمل لهذا العضو." });
        }
        logAdminAction(m.sender, "cancel_registration", target, {}, m.chat);
        return conn.sendMessage(m.chat, { text: `✅ تم إلغاء تسجيل @${target.split("@")[0]} وتحرير لقبه.`, mentions: [target] }, { quoted: m });
    }

    if (command === "لقبي") {
        const record = settings.receptionRegistrations?.[m.sender]
            || settings.receptionMembers?.[m.sender]
            || getLinkedReceptionMembers(m.chat, bot)?.[m.sender]
            || getGroupNickname(m.chat, m.sender, bot)?.source
            || (!isSub && global.db?.settings?.receptionMainGroupJid === m.chat ? global.db?.settings?.receptionMembers?.[m.sender] : null);
        if (!record) return conn.sendMessage(m.chat, { text: "ليس لديك لقب مسجل في هذا الجروب." });
        return m.reply(`🎭 لقبك المسجل هنا: *${record.nickname}*`);
    }

    if (command === "تعديل_اللقب" || command === "تعديل_لقب") {
        if (!isAdmin && !m.isOwner) return m.reply("تعديل الألقاب متاح للمشرفين والمالك فقط.");
        const target = m.mentionedJid?.[0];
        if (!target) return m.reply("✏️ قم بمنشن العضو واكتب اللقب الجديد: .تعديل_اللقب @user اللقب_الجديد");
        const parts = (text || "").trim().split(/\s+/);
        parts.shift();
        const newNickname = parts.join(' ').trim();
        if (!newNickname) return m.reply("✏️ اكتب اللقب الجديد بعد المنشن: .تعديل_اللقب @user لقبك_الجديد");
        if (newNickname.length < 2 || newNickname.length > 32) return m.reply("⚠️ اللقب يجب أن يكون من حرفين إلى 32 حرفاً.");
        const result = await editNickname(m.chat, target, newNickname, bot);
        if (!result.ok) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ ${result.error}`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
        logAdminAction(m.sender, "edit_nickname", target, { oldNickname: result.oldNickname, newNickname: result.newNickname }, m.chat);
        return conn.sendMessage(m.chat, { text: `✅ تم تعديل لقب @${target.split("@")[0]} من "*${result.oldNickname}*" إلى "*${result.newNickname}*".`, mentions: [target] }, { quoted: m });
    }

    if (command === "زر_الألقاب") {
        if (!isAdmin && !m.isOwner) return conn.sendMessage(m.chat, { text: "زر عرض الألقاب متاح للمشرفين فقط." });
        const body = [
            "❖━═━━━═╊⊰❄️⊱╉═━━━═━❖",
            "┃⌯🎭︙ 〘 سـجـل عـائـلـة مـوسـاشـي 〙",
            "❖━═━━━═╊⊰❄️⊱╉═━━━═━❖",
            "> اضغط الزر أدناه لعرض كل عضو ولقبه المسجل.",
            "",
            "❖━═━━━═╊⊰❄️⊱╉═━━━═━❖",
            "> *𝐁𝐘┇AHMED MAGDI*",
        ].join("\n");
        try {
            const { sendInteractiveCard, quickReplyButton } = await import("../../lib/interactive.js");
            await sendInteractiveCard(conn, m.chat, {
                title: "🎭 سجل عائلة موساشي",
                body,
                footer: "𝐁𝐘┇AHMED MAGDI",
                buttons: [quickReplyButton("🎭 عرض كل الأعضاء وألقابهم", ".قائمة_الألقاب")],
            }, m);
            return;
        } catch (error) {
            return m.reply("تعذر إرسال الزر التفاعلي. استخدم الأمر .قائمة_الألقاب لعرض القائمة مباشرة.");
        }
    }

    if (command === "قائمة_الألقاب") {
        if (!isAdmin && !m.isOwner) return m.reply("عرض قائمة الألقاب متاح للمشرفين فقط.");
        const members = { ...(settings.nicknames || {}) };
        for (const [jid, record] of Object.entries(settings.receptionRegistrations || {})) {
            if (record?.nickname) members[jid] = { ...(typeof members[jid] === "object" ? members[jid] : {}), nickname: record.nickname };
        }
        for (const [jid, record] of Object.entries(settings.receptionMembers || {})) {
            if (record?.nickname && !members[jid]) members[jid] = record;
        }
        for (const [jid, record] of Object.entries(getLinkedReceptionMembers(m.chat, bot))) if (record?.nickname) members[jid] = record;
        if (!isSub && global.db?.settings?.receptionMainGroupJid === m.chat) for (const [jid, record] of Object.entries(global.db.settings.receptionMembers || {})) if (record?.nickname) members[jid] = record;
        const entries = Object.entries(members)
            .map(([jid, record]) => [jid, typeof record === "string" ? { nickname: record } : record])
            .filter(([, record]) => record?.nickname)
            .sort((a, b) => String(a[1].nickname).localeCompare(String(b[1].nickname), "ar"));
        if (!entries.length) return m.reply("🎭 لا توجد ألقاب مسجلة حتى الآن.");
        const chunks = [];
        for (let i = 0; i < entries.length; i += 40) chunks.push(entries.slice(i, i + 40));
        for (let index = 0; index < chunks.length; index++) {
            const chunk = chunks[index];
            const mentions = chunk.map(([jid]) => jid);
            const lines = chunk.map(([jid, record], offset) =>
                `${index * 40 + offset + 1}. @${jid.split("@")[0]} — *${record.nickname}*`
            );
            await conn.sendMessage(m.chat, {
                text: `🎭 *أعضاء موساشي وألقابهم* (${entries.length} عضو)\n\n${lines.join("\n")}`,
                mentions,
            });
        }
        return;
    }

    if (["نقاط_الدعوات", "ترتيب_الدعوات"].includes(command)) {
        const points = settings.receptionPoints || {};
        const entries = Object.entries(points).filter(([, score]) => Number(score) > 0)
            .sort((a, b) => Number(b[1]) - Number(a[1])).slice(0, 10);
        if (!entries.length) return m.reply("🏆 لا توجد نقاط دعوات مسجلة في هذا الجروب حتى الآن.");
        const mentions = entries.map(([jid]) => jid);
        const lines = entries.map(([jid, score], index) => `${index + 1}. @${jid.split("@")[0]} — *${score}* نقطة`);
        return conn.sendMessage(m.chat, { text: `🏆 *ترتيب نقاط الدعوات*\n\n${lines.join("\n")}`, mentions });
    }

    if (command === "نقاط") {
        const target = m.mentionedJid?.[0] || m.sender;
        const score = Number(settings.receptionPoints?.[target] || 0);
        return conn.sendMessage(m.chat, { text: `🏅 نقاط الدعوات لـ @${target.split("@")[0]}: *${score}*`, mentions: [target] }, { quoted: m });
    }
};

handler.command = ["الاستقبال", "استقبلة", "استقبله", "حالة_الاستقبال", "تشغيل_الاستقبال", "ايقاف_الاستقبال", "الغاء_تسجيلي", "إلغاء_تسجيل", "حذف_تسجيل", "لقبي", "تعديل_اللقب", "تعديل_لقب", "تعيين_الجروب_الأساسي", "ربط_المجموعة_الأساسية", "فك_ربط_المجموعة_الأساسية", "المجموعة_الأساسية", "تعيين_رابط_المجموعة", "رابط_المجموعة", "مسح_رابط_المجموعة", "مسح_رابط_المجموعة_الأساسية", "تعيين_الرابط_الأساسي", "تعيين_رابط_المجموعة_الأساسية", "الرابط_الأساسي", "رابط_المجموعة_الأساسية", "تعيين_نص_الاستقبال", "تعيين_قوانين_الاستقبال", "مسح_قوانين_الاستقبال", "إعدادات_الاستقبال", "زر_الألقاب", "قائمة_الألقاب", "قائمة_الطلبات_المعلقة", "طلبات_معلقة", "طلبات_المجموعة", "جميع_التسجيلات", "نقاط_الدعوات", "ترتيب_الدعوات", "نقاط"];
handler.usage = ["الاستقبال / استقبلة", "استقبله (بالرد على رسالة العضو)", "حالة_الاستقبال", "تشغيل_الاستقبال", "ايقاف_الاستقبال", "الغاء_تسجيلي", "إلغاء_تسجيل @عضو", "لقبي", "تعديل_اللقب @عضو اللقب", "تعيين_الجروب_الأساسي", "ربط_المجموعة_الأساسية <رمز>", "فك_ربط_المجموعة_الأساسية", "المجموعة_الأساسية", "تعيين_رابط_المجموعة <رابط القبول>", "تعيين_رابط_المجموعة_الأساسية <رابط>", "رابط_المجموعة / رابط_المجموعة_الأساسية", "مسح_رابط_المجموعة", "مسح_رابط_المجموعة_الأساسية", "تعيين_الرابط_الأساسي <رابط>", "الرابط_الأساسي", "تعيين_نص_الاستقبال <النص>", "تعيين_قوانين_الاستقبال <النص>", "مسح_قوانين_الاستقبال", "إعدادات_الاستقبال", "زر_الألقاب", "قائمة_الألقاب", "قائمة_الطلبات_المعلقة", "نقاط_الدعوات / ترتيب_الدعوات", "نقاط @عضو"];
handler.category = "admin";

handler.desc = "إدارة نظام استقبال الأعضاء الجدد";
export default handler;
