import { formatWelcomeMessage } from "./welcome.js";
import { IDENTITY } from "./theme.js";
import { formatMusashiMessage, MSG_TYPE } from "./messages.js";
import { renderWelcomeCard, renderAdminCard } from "./design/cards.js";
import { beginReceptionForAddedMembers, welcomeRegisteredMembersInGroup, removeGroupNicknamesWhenMembersLeave } from "./reception.js";
import { isFeatureEnabled } from "./features.js";
import { antiSpamGuard } from "./anti-spam.js";
import { recordSecurityEvent } from "./securityLog.js";
import { trackViolation } from "./analytics.js";
import { handleUnauthorizedPromotion } from "./trustedAdmins.js";
import { getGroupRole, getConfiguredGroups, isMemberRegisteredForPrimary } from "./groupRoles.js";
import { handleAntiBotGroupJoin, handleAntiBotJoinRequest } from "./antiBot.js";
import { getScopedGroup, getScopeKey, isUnscopedSubBot, resolveBotScope } from "./botScope.js";
import { isGroupActive } from "./groupMaster.js";

const group = async (ctx, event, eventType) => {
    try {
        if (!event?.participants) return null;
        if (isUnscopedSubBot(ctx)) return null;

        // ⚡ المفتاح الرئيسي من لوحة الويب: في الجروب المعطّل لا يرحّب البوت ولا يودّع
        // ولا يتدخل في الترقيات أو الحماية — يعود للعمل فورًا عند إعادة التفعيل.
        if (event?.chat && !isGroupActive(event.chat, ctx)) return null;

        const allParticipants = event.participants.map(p => typeof p === "string" ? p : p?.phoneNumber || p?.id).filter(Boolean);
        const author = event.author;
        const isSub = resolveBotScope(ctx).isSubBot;
        let txt;

        // رصد الدخول والخروج المتكرر عند تفعيل مضاد الاقتحام (antiraid)
        if ((eventType === "add" || eventType === "remove") && event?.chat && isFeatureEnabled("antiraid", { chatId: event.chat, isGroup: true, bot: ctx })) {
            const churnChatKey = isSub ? `${getScopeKey(ctx)}:${event.chat}` : event.chat;
            for (const memberJid of allParticipants) {
                const churn = antiSpamGuard.inspectMembershipChurn({ chatId: churnChatKey, sender: memberJid });
                if (churn.flagged) {
                    recordSecurityEvent({
                        chatId: event.chat,
                        sender: memberJid,
                        type: "antiraid",
                        reason: `دخول وخروج متكرر (${churn.count} مرات)`,
                        action: "alert",
                        count: churn.count,
                    });
                    trackViolation({ isDuplicate: false });
                    if (typeof ctx?.sock?.sendMessage === "function") {
                        try {
                            await ctx.sock.sendMessage(event.chat, {
                                text: `🚨 *تنبيه أمني (مضاد الاقتحام)*\nتم رصد دخول وخروج متكرر للعضو @${memberJid.split("@")[0]} (${churn.count} مرات خلال وقت قصير). تم تسجيل الحدث في سجل الحماية.`,
                                mentions: [memberJid],
                            });
                        } catch {}
                    }
                }
            }
        }

        if (eventType === "promote" && event?.chat) {
            const guardResult = await handleUnauthorizedPromotion(ctx, event);
            if (guardResult?.handled) return 9999;
        }

        if (eventType === "add" && event?.chat) {
            await handleAntiBotGroupJoin(ctx, event);
        }

        if (eventType === "remove") {
            const removedNicknames = await removeGroupNicknamesWhenMembersLeave(event, ctx);
            if (removedNicknames) {
                console.log(`Musashi reception: removed ${removedNicknames} nickname registration(s) after main-group departure.`);
            }
        }

        const welcomedInMain = eventType === "add"
            ? await welcomeRegisteredMembersInGroup(ctx, event)
            : new Set();
        const participants = allParticipants.filter(jid => !welcomedInMain.has(jid));
        if (eventType === "add" && allParticipants.length && participants.length === 0) return 9999;

        const users = participants.length 
            ? participants.map(p => '@' + p.split('@')[0]).join(' و ') 
            : 'عضو';
        const authorTag = author ? '@' + author.split('@')[0] : 'مشرف';

        const groupSettings = getScopedGroup(event.chat, ctx, { create: false }) || {};
        if (eventType === "add" && isFeatureEnabled("reception", { chatId: event.chat, isGroup: true, bot: ctx })) {
            await beginReceptionForAddedMembers(ctx, event);
        }
        const welcomeEnabled = isFeatureEnabled("welcome", { chatId: event.chat, isGroup: true, bot: ctx });
        const goodbyeEnabled = isFeatureEnabled("goodbye", { chatId: event.chat, isGroup: true, bot: ctx });
        if (eventType === "add" && !welcomeEnabled) return 9999;
        if (eventType === "remove" && !goodbyeEnabled) return 9999;

        const messages = {
            add: `⛩️ *أهلاً بك في قلعة الساموراي* ${users}${authorTag === users ? "" : `\n⚔️ بواسطة: ${authorTag}`}`,
            remove: `🕊️ غادر أحد أفراد عائلة MUSASHI...

كان لك مكان بيننا، وستبقى ذكراك حاضرة.

رحلت بصمت... نتمنى لك طريقاً جميلاً أينما ذهبت.

— MUSASHI | وداعاً 🥀
${users}${authorTag === users ? "" : `\n⚔️ بواسطة: ${authorTag}`}`,
            promote: `👑 *تمت ترقية المحارب إلى مشرف:* ${users}\n⚔️ بواسطة: ${authorTag}`,
            demote: `🛡️ *تم إعفاء المشرف:* ${users}\n⚔️ بواسطة: ${authorTag}`
        };

        txt = messages[eventType];
        if (!txt) return null;

        const customWelcome = groupSettings.welcomeMessage;
        const customGoodbye = groupSettings.goodbyeMessage;

        let groupName = event.subject || event.groupName || event.name;
        if ((eventType === "add" || eventType === "remove") && !groupName && typeof ctx.sock?.groupMetadata === "function") {
            try {
                groupName = (await ctx.sock.groupMetadata(event.chat))?.subject;
            } catch (error) {
                console.error("Could not read group name for event message:", error);
            }
        }

        if (eventType === "add") {
            const rulesEnabled = isFeatureEnabled("rules", { chatId: event.chat, isGroup: true, bot: ctx });
            txt = formatWelcomeMessage({
                template: customWelcome,
                names: users,
                groupName: groupName || "المجموعة",
                rules: rulesEnabled ? groupSettings.rules : "",
                defaultText: txt,
            });
        } else if (eventType === "remove" && customGoodbye) {
            txt = customGoodbye
                .replaceAll("{name}", users)
                .replaceAll("{group}", groupName || "المجموعة");
        }

        const mentionsList =
            eventType === "add" && customWelcome
                ? (customWelcome.includes("{name}") ? participants : [])
                : author ? [author, ...participants] : participants;

        // محاولة توليد بطاقة الساموراي البصرية للترحيب/الوداع/الترقية/الإعفاء
        let cardBuffer = null;
        try {
            const firstUser = participants[0];
            let avatarUrl = event.userUrl || null;
            if (!avatarUrl && firstUser && typeof ctx.sock?.profilePictureUrl === "function") {
                avatarUrl = await ctx.sock.profilePictureUrl(firstUser, "image").catch(() => null);
            }
            const displayName = firstUser ? `@${firstUser.split("@")[0]}` : "عضو";
            let memberCount = 0;
            if (typeof ctx.sock?.groupMetadata === "function") {
                const gm = await ctx.sock.groupMetadata(event.chat).catch(() => null);
                memberCount = Array.isArray(gm?.participants) ? gm.participants.length : 0;
                if (!groupName && gm?.subject) groupName = gm.subject;
            }
            if (eventType === "add" || eventType === "remove") {
                cardBuffer = await renderWelcomeCard({
                    name: displayName,
                    groupName: groupName || "قلعة الساموراي",
                    memberCount,
                    avatar: avatarUrl,
                    mode: eventType === "remove" ? "goodbye" : "welcome",
                });
            } else if (eventType === "promote" || eventType === "demote") {
                cardBuffer = await renderAdminCard({
                    name: displayName,
                    groupName: groupName || "المجموعة",
                    action: eventType,
                    by: authorTag,
                    avatar: avatarUrl,
                });
            }
        } catch {}

        if (cardBuffer && typeof ctx.sock?.sendMessage === "function") {
            await ctx.sock.sendMessage(event.chat, {
                image: cardBuffer,
                caption: txt,
                mentions: mentionsList,
            });
            return null;
        }

        const img = eventType === "remove"
            ? new URL("../assets/musashi-goodbye.jpg", import.meta.url).pathname
            : eventType === "add"
                ? (event.userUrl || IDENTITY.images[0])
                : IDENTITY.images[0];

        await ctx.sock.msgUrl(event.chat, txt, {
            img,
            title: ctx.config?.info?.nameBot || IDENTITY.botName,
            body: IDENTITY.signature,
            mentions: mentionsList,
            big: ["remove", "add"].includes(eventType)
        });

    } catch (e) {
        console.error(e);
    }
    return null;
};

// Automatically approve invite-link join requests in reception groups,
// and in the configured Primary Group allow only members who completed reception when enforced.
const handleReceptionJoinRequest = async (ctx, request) => {
    if (isUnscopedSubBot(ctx)) return false;
    const groupJid = request?.id || request?.groupJid || request?.jid;
    const action = String(request?.action || request?.type || "created").toLowerCase();
    const method = String(request?.method || request?.requestMethod || "invite_link").toLowerCase();
    if (!groupJid || !["created", "add", "request"].includes(action)) return false;

    const candidates = [...new Set([
        request?.participantPn, request?.participant, request?.jid,
        request?.participantJid, request?.userJid
    ].filter(value => typeof value === "string" && value.includes("@")))];
    if (!candidates.length || typeof ctx.sock?.groupRequestParticipantsUpdate !== "function") {
        console.error("[MUSASHI] Join request missing participant or approval API:", request);
        return false;
    }

    const isReceptionGroup = isFeatureEnabled("reception", { chatId: groupJid, isGroup: true, bot: ctx });
    const role = getGroupRole(groupJid, ctx);
    const cfg = getConfiguredGroups(ctx);
    const groupObj = getScopedGroup(groupJid, ctx, { create: false }) || {};
    const hasLinkedReception = Array.isArray(groupObj.linkedReceptionGroups)
        && groupObj.linkedReceptionGroups.length > 0;
    const isPrimaryEnforced = !isReceptionGroup
        && (role === "primary" || hasLinkedReception)
        && cfg.primaryRequireReception !== false;

    // فحص مضاد البوتات لطلبات الانضمام قبل أي موافقة تلقائية
    const antiBotReq = await handleAntiBotJoinRequest(ctx, { groupJid, candidates });
    if (antiBotReq?.blocked) return false;

    if (!isReceptionGroup && !isPrimaryEnforced) return false;
    if (isReceptionGroup && !["invite_link", "invite-link", "link", "invite"].includes(method)) return false;

    // المجموعة الرئيسية: لا يُقبل تلقائياً إلا من أكمل الاستقبال
    if (isPrimaryEnforced) {
        const registered = isMemberRegisteredForPrimary(groupJid, candidates, ctx);
        if (!registered) {
            recordSecurityEvent({
                chatId: groupJid,
                sender: candidates[0],
                type: "unregistered_primary_join",
                reason: "محاولة انضمام للمجموعة الرئيسية قبل إكمال الاستقبال",
                action: "reject",
            });
            for (const participant of candidates) {
                try {
                    await ctx.sock.groupRequestParticipantsUpdate(groupJid, [participant], "reject");
                    break;
                } catch {}
            }
            return false;
        }
    }

    for (const participant of candidates) {
        try {
            const result = await ctx.sock.groupRequestParticipantsUpdate(groupJid, [participant], "approve");
            const rows = Array.isArray(result) ? result : result ? [result] : [];
            const row = rows.find(item => !item?.jid || item.jid === participant) || rows[0];
            const status = row?.status;
            if (row && (status == null || status === 200 || status === "200" || status === "success" || status === "approved")) {
                console.log(`[MUSASHI] Join request approved for ${participant} in ${groupJid}`);
                return true;
            }
            if (status === "404" || status === 404) continue;
            console.error("[MUSASHI] Join approval returned non-success:", { groupJid, participant, result });
        } catch (error) {
            console.error(`[MUSASHI] Join approval attempt failed for ${participant}:`, error?.message || error);
        }
    }
    return false;
};

const access = async (msg, checkType, time) => {
    const conn = await msg.client();
    
    const quoted = {
        key: {
            participant: `${msg.sender.split('@')[0]}@s.whatsapp.net`,
            remoteJid: 'status@broadcast',
            fromMe: false,
        },
        message: {
            contactMessage: {
                displayName: `${msg.pushName || 'User'}`,
                vcard: `BEGIN:VCARD\nVERSION:3.0\nFN:${msg.pushName || 'User'}\nitem1.TEL;waid=${msg.sender.split('@')[0]}:${msg.sender.split('@')[0]}\nEND:VCARD`,
            },
        },
        participant: '0@s.whatsapp.net',
    };
    
    const messages = {
        cooldown: formatMusashiMessage(MSG_TYPE.WARNING, "مهلاً أيها المحارب!", [
            `يرجى الانتظار ${time || "بضع"} ثانية لمنع السبام وحماية البوت`,
        ]),
        owner: formatMusashiMessage(MSG_TYPE.ERROR, "هذا الأمر مخصص لمالك النسخة فقط", [
            "لا تملك صلاحية تنفيذ أوامر المالك في هذه النسخة",
        ]),
        group: formatMusashiMessage(MSG_TYPE.INFO, "هذا الأمر يعمل داخل المجموعات فقط", [
            "استخدم هذا الأمر داخل مجموعة واتساب",
        ]),
        admin: formatMusashiMessage(MSG_TYPE.ERROR, "هذا الأمر مخصص لمشرفي المجموعة فقط", [
            "يجب أن تكون مشرفاً (أدمن) لتنفيذ هذا الأمر",
        ]),
        private: formatMusashiMessage(MSG_TYPE.INFO, "هذا الأمر يعمل في المحادثة الخاصة فقط", [
            "أرسل هذا الأمر للبوت في الخاص",
        ]),
        botAdmin: formatMusashiMessage(MSG_TYPE.WARNING, "يجب أن يكون البوت مشرفاً أولاً", [
            "ارفع البوت لمشرف في المجموعة لتنفيذ هذا الأمر",
        ]),
        noSub: formatMusashiMessage(MSG_TYPE.ERROR, "هذا الأمر متاح في النسخة الرئيسية فقط", [
            "لا يمكن تنفيذ هذا الأمر من خلال البوت الفرعي",
        ]),
        disabled: formatMusashiMessage(MSG_TYPE.WARNING, "هذا الأمر متوقف مؤقتاً للصيانة", [
            "سيتم إعادة تفعيله قريباً",
        ]),
        error: formatMusashiMessage(MSG_TYPE.ERROR, "حدث خطأ أثناء تنفيذ الأمر", [
            "اكتب '.المطور' للتواصل مع مطور البوت",
        ]),
    };
    
    if (conn && messages[checkType]) {
        await conn.msgUrl(msg.chat, messages[checkType], {
            img: IDENTITY.images[1],
            title: `${IDENTITY.botName} | التنبيهات`,
            body: IDENTITY.signature,
            big: false
        }, quoted);
        return false;  
    }
    return null;  
};

export { access, group, handleReceptionJoinRequest };
