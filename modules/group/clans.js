/**
 * 🔱 MUSASHI BOT · modules/group/clans.js
 * قسم النقابات — طلبات الألقاب ودورة موافقتها (استماره / طلب_لقب / طلبات_لقب / قبول_لقب / رفض_لقب / تغيير_لقب / مين_لقب)
 */
import { isAnimeCharacterName, formatSuggestions } from "../../lib/animeNames.js";
import { findRecordByAliases } from "../../core/identity.js";
import { getLinkedReceptionMembers, getReceptionPrimaryGroupJid } from "../../core/groupNicknames.js";
import { getScopedGroup, resolveBotScope } from "../../core/botScope.js";
import { grantReceptionCharacter } from "../../core/gacha.js";
import { logAdminAction } from "../../core/auditLog.js";
import { MENU_BORDER, creditLine, circled, commandLine } from "../../core/menuStyle.js";

const MAX_LEN = 32;
const MIN_LEN = 2;

const norm = (value = "") =>
    String(value || "").trim().replace(/[\u064B-\u065F\u0670]/g, "").replace(/\s+/g, " ").toLowerCase();

function requestsStore(group) {
    if (!group.nicknameRequests || typeof group.nicknameRequests !== "object") group.nicknameRequests = {};
    return group.nicknameRequests;
}

function centralMembersFor(chat, bot) {
    const primaryJid = getReceptionPrimaryGroupJid(chat, bot);
    return primaryJid ? (getLinkedReceptionMembers(primaryJid, bot) || {}) : {};
}

function findNicknameOwner(chat, group, bot, nickname, excludeJid = null) {
    const wanted = norm(nickname);
    if (!wanted) return null;
    const holders = {
        ...centralMembersFor(chat, bot),
        ...(group.nicknames || {}),
        ...(group.receptionRegistrations || {}),
        ...(group.receptionMembers || {}),
    };
    for (const [jid, value] of Object.entries(holders)) {
        if (excludeJid && jid === excludeJid) continue;
        const nick = typeof value === "string" ? value : value?.nickname;
        if (nick && norm(nick) === wanted) return jid;
    }
    return null;
}

function existingNicknameOf(group, userJid) {
    const local = group.nicknames?.[userJid];
    if (local) return typeof local === "string" ? local : local.nickname;
    return group.receptionRegistrations?.[userJid]?.nickname
        || group.receptionMembers?.[userJid]?.nickname
        || null;
}

function clanHeader(icon, title) {
    return `${MENU_BORDER}\n*┃⌯${icon}︙ 〘 ${title} 〙*\n${MENU_BORDER}`;
}

function clanFooter() {
    return `${MENU_BORDER}\n> *${creditLine()}*`;
}

async function verifyCharacterName(name) {
    const check = await isAnimeCharacterName(name);
    if (check.rateLimited) return { ok: false, error: "⚠️ خدمة التحقق من شخصيات الأنمي مشغولة حاليًا. أعد المحاولة بعد قليل." };
    if (check.apiError) return { ok: false, error: "❌ تعذر التحقق من الشخصية حاليًا. حاول مرة أخرى بعد قليل." };
    if (!check.verified) {
        const suggestions = check.suggestions?.length ? `\n\n${formatSuggestions(check.suggestions)}` : "";
        return { ok: false, error: `❌ الاسم "*${name}*" ليس شخصية أنمي موثوقة.${suggestions}` };
    }
    return { ok: true, data: check.data || null };
}

async function resolveMentionTarget(m) {
    const raw = m.mentionedJid?.[0];
    if (!raw) return null;
    if (typeof m.lid2jid !== "function") return raw;
    return (await m.lid2jid(raw)) || raw;
}

const handler = async (m, { conn, bot, args = [], text = "", command }) => {
    if (!m.isGroup) return m.reply("🏛️ أوامر النقابات تعمل داخل المجموعات فقط.");
    const isSub = resolveBotScope(bot).isSubBot;
    const group = getScopedGroup(m.chat, bot, { create: true }) || {};
    const requests = requestsStore(group);
    const isAdmin = Boolean(m.isAdmin || m.isOwner);

    if (command === "النقابات" || command === "نقابات") {
        const rows = [
            commandLine(1, "انضمام"),
            commandLine(2, "الالقاب"),
            commandLine(3, "تغيير_لقب"),
            commandLine(4, "حذف_لقب"),
            commandLine(5, "رفض_لقب"),
            commandLine(6, "طلب_لقب"),
            commandLine(7, "طلبات_لقب"),
            commandLine(8, "قبول_لقب"),
            commandLine(9, "لقب"),
            commandLine(10, "مين_لقب"),
        ];
        return conn.sendMessage(m.chat, {
            text: `${clanHeader("🏷️", "قـسـم الـنـقـابـات")}\n${rows.join("\n")}\n\n${clanFooter()}`,
        });
    }

    if (command === "انضمام" || command === "استماره" || command === "استمارة" || command === "طلب_لقب" || command === "تسجيل_لقب") {
        const nickname = String(text || "").trim().replace(/^@[0-9]+\s*/u, "");
        if (!nickname) {
            const mine = requests[m.sender];
            if (mine && mine.status === "pending") {
                return conn.sendMessage(m.chat, {
                    text: `${clanHeader("🏷️", "حـالـة طـلـبـك")}\n> ⏳ طلبك بلقب *${mine.nickname}* قيد المراجعة.\n> سيصلك إشعار فور قبوله أو رفضه.\n\n${clanFooter()}`,
                });
            }
            if (mine && mine.status === "rejected") {
                return conn.sendMessage(m.chat, {
                    text: `${clanHeader("🏷️", "حـالـة طـلـبـك")}\n> ❌ تم رفض طلبك بلقب *${mine.nickname}*${mine.reason ? `\n> السبب: ${mine.reason}` : ""}\n> أرسل استمارة جديدة بلقب مختلف.\n\n${clanFooter()}`,
                });
            }
            return conn.sendMessage(m.chat, {
                text: `${clanHeader("📝", "اسـتـمـارة الـنـقـابـة")}\n> ✍️ اكتب اللقب بعد الأمر:\n> *.${command} <اسم شخصية أنمي>*\n> مثال: *.${command} ياماتو*\n\n${clanFooter()}`,
            });
        }
        if (nickname.length < MIN_LEN || nickname.length > MAX_LEN) {
            return conn.sendMessage(m.chat, {
                text: `${clanHeader("📝", "اسـتـمـارة الـنـقـابـة")}\n> ⚠️ يجب أن يكون اللقب من ${MIN_LEN} حروف إلى ${MAX_LEN} حرفًا.\n\n${clanFooter()}`,
            });
        }
        const current = existingNicknameOf(group, m.sender);
        if (current) {
            return conn.sendMessage(m.chat, {
                text: `${clanHeader("📝", "اسـتـمـارة الـنـقـابـة")}\n> 🎭 لقبك الحالي: *${current}*\n> للتغيير استخدم *.تغيير_لقب <اللقب الجديد>*\n\n${clanFooter()}`,
            });
        }
        const check = await verifyCharacterName(nickname);
        if (!check.ok) {
            return conn.sendMessage(m.chat, { text: `${clanHeader("📝", "اسـتـمـارة الـنـقـابـة")}\n${check.error}\n\n${clanFooter()}` });
        }
        const ownerJid = findNicknameOwner(m.chat, group, bot, nickname, m.sender);
        if (ownerJid) {
            return conn.sendMessage(m.chat, {
                text: `${clanHeader("📝", "اسـتـمـارة الـنـقـابـة")}\n> ⚠️ اللقب *${nickname}* محجوز لعضو آخر في النقابة.\n> اختر لقبًا آخر.\n\n${clanFooter()}`,
            });
        }
        requests[m.sender] = {
            nickname,
            nicknameData: check.data,
            status: "pending",
            at: Date.now(),
        };
        global.db.flushSync?.();
        return conn.sendMessage(m.chat, {
            text: `${clanHeader("📝", "اسـتـمـارة الـنـقـابـة")}\n> ✅ تم إرسال استمارتك بنجاح!\n> 🎭 اللقب المطلوب: *${nickname}*\n> ⏳ حالتها: قيد المراجعة من المشرفين\n> 📬 راجع حالتك في أي وقت بأمر *.طلب_لقب*\n\n${clanFooter()}`,
        });
    }

    if (command === "طلبات_لقب" || command === "طلبات_النقابه") {
        if (!isAdmin) return m.reply("🛡️ عرض طلبات النقابات متاح للمشرفين فقط.");
        const pending = Object.entries(requests).filter(([, req]) => req?.status === "pending");
        if (!pending.length) {
            return conn.sendMessage(m.chat, {
                text: `${clanHeader("📋", "طـلـبـات الـنـقـابـات")}\n> 🍃 لا توجد طلبات لقب معلّقة حاليًا.\n\n${clanFooter()}`,
            });
        }
        const lines = pending.map(([jid, req], i) =>
            `> *${circled(i + 1)} ➥* @${jid.split("@")[0]} — اللقب: *${req.nickname}*`
        );
        return conn.sendMessage(m.chat, {
            text: `${clanHeader("📋", "طـلـبـات الـنـقـابـات")} (${pending.length})\n${lines.join("\n")}\n\n> ✅ القبول: *.قبول_لقب @عضو*\n> ❌ الرفض: *.رفض_لقب @عضو <سبب>*\n\n${clanFooter()}`,
            mentions: pending.map(([jid]) => jid),
        });
    }

    if (command === "قبول_لقب") {
        if (!isAdmin) return m.reply("🛡️ قبول الألقاب متاح للمشرفين فقط.");
        const target = await resolveMentionTarget(m);
        if (!target) {
            return conn.sendMessage(m.chat, {
                text: `${clanHeader("✅", "قـبـول لـقـب")}\n> 🎯 رد على العضو أو منشنه: *.قبول_لقب @عضو*\n\n${clanFooter()}`,
            });
        }
        const request = requests[target];
        if (!request || request.status !== "pending") {
            return conn.sendMessage(m.chat, {
                text: `${clanHeader("✅", "قـبـول لـقـب")}\n> ❌ لا يوجد طلب لقب معلّق لهذا العضو.\n\n${clanFooter()}`,
            });
        }
        const ownerJid = findNicknameOwner(m.chat, group, bot, request.nickname, target);
        if (ownerJid) {
            return conn.sendMessage(m.chat, {
                text: `${clanHeader("✅", "قـبـول لـقـب")}\n> ⚠️ اللقب *${request.nickname}* صار محجوزًا لعضو آخر. اطلب منه لقبًا جديدًا.\n\n${clanFooter()}`,
            });
        }
        const nickname = request.nickname;
        const nicknames = { ...(group.nicknames || {}) };
        nicknames[target] = {
            nickname,
            verification: "clan_request",
            verifiedBy: m.sender || null,
            verifiedAt: Date.now(),
        };
        group.nicknames = nicknames;
        const members = { ...(group.receptionMembers || {}) };
        if (members[target]) members[target] = { ...members[target], nickname };
        else members[target] = { userJid: target, nickname, registeredAt: Date.now(), welcomedAt: null };
        group.receptionMembers = members;
        const registrations = { ...(group.receptionRegistrations || {}) };
        if (registrations[target]) registrations[target] = { ...registrations[target], nickname };
        group.receptionRegistrations = registrations;
        const central = centralMembersFor(m.chat, bot);
        const centralRecord = findRecordByAliases(central, target);
        if (centralRecord) {
            const centralKey = Object.entries(central).find(([, value]) => value === centralRecord)?.[0] || target;
            const primaryJid = getReceptionPrimaryGroupJid(m.chat, bot);
            const primaryGroup = getScopedGroup(primaryJid, bot, { create: true });
            if (primaryGroup) {
                primaryGroup.linkedReceptionMembers = {
                    ...(primaryGroup.linkedReceptionMembers || {}),
                    [centralKey]: {
                        ...centralRecord,
                        userJid: centralRecord.userJid || target,
                        nickname,
                        approvedBy: m.sender || null,
                    },
                };
            }
        }
        requests[target] = { ...request, status: "accepted", handledBy: m.sender, handledAt: Date.now() };
        try {
            grantReceptionCharacter(target, {
                nickname,
                animeTitle: request.nicknameData?.mediaTitle || request.nicknameData?.animeTitle || "لقب النقابات الرسمي",
                fullName: request.nicknameData?.nameFull || nickname,
            });
        } catch {}
        global.db.flushSync?.();
        logAdminAction(m.sender, "accept_clan_nickname", target, { nickname }, m.chat);
        return conn.sendMessage(m.chat, {
            text: `${clanHeader("✅", "قـبـول لـقـب")}\n> 🎉 تم قبول العضو @${target.split("@")[0]} في النقابة!\n> 🎭 اللقب الرسمي: *${nickname}*\n> 🎴 ومنحت شخصية البداية تلقائيًا في *.شخصياتي* و *.بروفايل*\n\n${clanFooter()}`,
            mentions: [target],
        });
    }

    if (command === "رفض_لقب") {
        if (!isAdmin) return m.reply("🛡️ رفض الألقاب متاح للمشرفين فقط.");
        const target = await resolveMentionTarget(m);
        if (!target) {
            return conn.sendMessage(m.chat, {
                text: `${clanHeader("❌", "رفـض لـقـب")}\n> 🎯 رد على العضو أو منشنه: *.رفض_لقب @عضو <سبب>*\n\n${clanFooter()}`,
            });
        }
        const request = requests[target];
        if (!request || request.status !== "pending") {
            return conn.sendMessage(m.chat, {
                text: `${clanHeader("❌", "رفـض لـقـب")}\n> ❌ لا يوجد طلب لقب معلّق لهذا العضو.\n\n${clanFooter()}`,
            });
        }
        const parts = String(text || "").trim().split(/\s+/).filter((p) => p && !/^@\d+$/u.test(p));
        const reason = parts.join(" ").trim().slice(0, 120);
        requests[target] = { ...request, status: "rejected", reason: reason || null, handledBy: m.sender, handledAt: Date.now() };
        global.db.flushSync?.();
        logAdminAction(m.sender, "reject_clan_nickname", target, { nickname: request.nickname, reason }, m.chat);
        return conn.sendMessage(m.chat, {
            text: `${clanHeader("❌", "رفـض لـقـب")}\n> تم رفض طلب @${target.split("@")[0]} للقب *${request.nickname}*${reason ? `\n> السبب: ${reason}` : ""}\n> يمكنه إرسال استمارة جديدة بلقب مختلف.\n\n${clanFooter()}`,
            mentions: [target],
        });
    }

    if (command === "تغيير_لقب" || command === "تغيير_اللقب") {
        const nickname = String(text || "").trim().replace(/^@[0-9]+\s*/u, "");
        if (!nickname) {
            return conn.sendMessage(m.chat, {
                text: `${clanHeader("🔄", "تـغـيـيـر لـقـب")}\n> ✍️ اكتب اللقب الجديد بعد الأمر:\n> *.تغيير_لقب <اسم شخصية أنمي>*\n\n${clanFooter()}`,
            });
        }
        if (nickname.length < MIN_LEN || nickname.length > MAX_LEN) {
            return conn.sendMessage(m.chat, {
                text: `${clanHeader("🔄", "تـغـيـيـر لـقـب")}\n> ⚠️ يجب أن يكون اللقب من ${MIN_LEN} حروف إلى ${MAX_LEN} حرفًا.\n\n${clanFooter()}`,
            });
        }
        const current = existingNicknameOf(group, m.sender);
        if (!current) {
            return conn.sendMessage(m.chat, {
                text: `${clanHeader("🔄", "تـغـيـيـر لـقـب")}\n> ❌ ليس لديك لقب مسجل هنا.\n> أرسل استمارة جديدة بالأمر *.انضمام <اللقب>*\n\n${clanFooter()}`,
            });
        }
        const check = await verifyCharacterName(nickname);
        if (!check.ok) {
            return conn.sendMessage(m.chat, { text: `${clanHeader("🔄", "تـغـيـيـر لـقـب")}\n${check.error}\n\n${clanFooter()}` });
        }
        const ownerJid = findNicknameOwner(m.chat, group, bot, nickname, m.sender);
        if (ownerJid) {
            return conn.sendMessage(m.chat, {
                text: `${clanHeader("🔄", "تـغـيـيـر لـقـب")}\n> ⚠️ اللقب *${nickname}* محجوز لعضو آخر في النقابة.\n\n${clanFooter()}`,
            });
        }
        const nicknames = { ...(group.nicknames || {}) };
        if (Object.prototype.hasOwnProperty.call(nicknames, m.sender)) {
            const entry = nicknames[m.sender];
            nicknames[m.sender] = typeof entry === "string" ? nickname : { ...entry, nickname };
            group.nicknames = nicknames;
        }
        const registrations = { ...(group.receptionRegistrations || {}) };
        if (registrations[m.sender]) {
            registrations[m.sender] = { ...registrations[m.sender], nickname, nicknameData: check.data };
            group.receptionRegistrations = registrations;
        }
        const members = { ...(group.receptionMembers || {}) };
        if (members[m.sender]) {
            members[m.sender] = { ...members[m.sender], nickname };
            group.receptionMembers = members;
        }
        const central = centralMembersFor(m.chat, bot);
        const centralRecord = findRecordByAliases(central, m.sender);
        if (centralRecord) {
            const centralKey = Object.entries(central).find(([, value]) => value === centralRecord)?.[0] || m.sender;
            const primaryJid = getReceptionPrimaryGroupJid(m.chat, bot);
            const primaryGroup = getScopedGroup(primaryJid, bot, { create: true });
            if (primaryGroup) {
                primaryGroup.linkedReceptionMembers = {
                    ...(primaryGroup.linkedReceptionMembers || {}),
                    [centralKey]: { ...centralRecord, userJid: centralRecord.userJid || m.sender, nickname },
                };
            }
        }
        const request = requests[m.sender];
        if (request?.nickname) requests[m.sender] = { ...request, nickname };
        global.db.flushSync?.();
        logAdminAction(m.sender, "change_own_nickname", m.sender, { oldNickname: current, newNickname: nickname }, m.chat);
        return conn.sendMessage(m.chat, {
            text: `${clanHeader("🔄", "تـغـيـيـر لـقـب")}\n> ✅ تم تغيير لقبك يا @${m.sender.split("@")[0]}\n> 📴 القديم: *${current}*\n> 🆕 الجديد: *${nickname}*\n\n${clanFooter()}`,
            mentions: [m.sender],
        });
    }

    if (command === "مين_لقب" || command === "من_لقب") {
        const nickname = String(text || "").trim().replace(/^@[0-9]+\s*/u, "");
        if (!nickname) {
            return conn.sendMessage(m.chat, {
                text: `${clanHeader("🔎", "مـن صـاحـب الـلـقـب")}\n> ✍️ اكتب اللقب بعد الأمر:\n> *.مين_لقب <اللقب>*\n\n${clanFooter()}`,
            });
        }
        const ownerJid = findNicknameOwner(m.chat, group, bot, nickname);
        if (!ownerJid) {
            return conn.sendMessage(m.chat, {
                text: `${clanHeader("🔎", "مـن صـاحـب الـلـقـب")}\n> 🍃 لا أحد يحمل لقب *${nickname}* في هذه النقابة.\n\n${clanFooter()}`,
            });
        }
        return conn.sendMessage(m.chat, {
            text: `${clanHeader("🔎", "مـن صـاحـب الـلـقـب")}\n> 🎭 اللقب *${nickname}* لـ @${ownerJid.split("@")[0]}\n\n${clanFooter()}`,
            mentions: [ownerJid],
        });
    }

    return m.reply("💡 استخدم *.النقابات* لعرض أوامر قسم النقابات.");
};

handler.command = ["النقابات", "نقابات", "انضمام", "استماره", "استمارة", "طلب_لقب", "تسجيل_لقب", "طلبات_لقب", "طلبات_النقابه", "قبول_لقب", "رفض_لقب", "تغيير_لقب", "تغيير_اللقب", "مين_لقب", "من_لقب"];
handler.usage = ["النقابات", "انضمام <لقب أنمي>", "طلب_لقب [حالة طلبي]", "طلبات_لقب", "قبول_لقب @عضو", "رفض_لقب @عضو [سبب]", "تغيير_لقب <لقب جديد>", "مين_لقب <لقب>"];
handler.category = "nicknames";
handler.group = true;
handler.desc = "قسم النقابات: استمارات طلب الألقاب ودورة قبولها أو رفضها مع تغيير اللقب والبحث عن صاحب اللقب.";
export default handler;
