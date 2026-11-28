import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PATTERNS_FILE = path.join(ROOT, "bot-patterns.json");

export function canonicalJid(value) {
    return String(value || "").trim().replace(/:\d+(?=@)/u, "").toLowerCase();
}

export function jidDigits(value) {
    return String(value || "").split("@")[0].split(":")[0].replace(/\D/g, "");
}

export function participantJids(participant) {
    return [...new Set([
        participant?.id,
        participant?.jid,
        participant?.phoneNumber,
        participant?.lid,
        participant?.participantAlt,
    ].map(value => {
        const jid = canonicalJid(value);
        if (jid.includes("@")) return jid;
        const digits = jid.replace(/\D/g, "");
        return digits.length >= 7 && digits.length <= 15 ? digits + "@s.whatsapp.net" : "";
    }).filter(Boolean))];
}

const patternRegexCache = new Map();

function compileRuleRegex(source) {
    if (patternRegexCache.has(source)) return patternRegexCache.get(source);
    let compiled = null;
    try {
        compiled = new RegExp(source, "u");
    } catch {
        compiled = null;
    }
    patternRegexCache.set(source, compiled);
    return compiled;
}

function isValidRule(rule) {
    if (!rule || typeof rule.id !== "string" || !rule.id.trim()) return false;
    if (typeof rule.reason !== "string" || !rule.reason.trim()) return false;
    return Boolean(
        (typeof rule.prefix === "string" && rule.prefix.length > 0) ||
        (typeof rule.contains === "string" && rule.contains.length > 0) ||
        (Number.isInteger(rule.length) && rule.length > 0) ||
        (Number.isInteger(rule.minLength) && rule.minLength > 0) ||
        (typeof rule.regex === "string" && rule.regex.length > 0 && compileRuleRegex(rule.regex))
    );
}

export function loadBotPatterns() {
    try {
        const parsed = JSON.parse(fs.readFileSync(PATTERNS_FILE, "utf8"));
        if (!Array.isArray(parsed?.rules)) throw new Error("الحقل rules غير موجود");
        const rules = parsed.rules.filter(isValidRule);
        const nameRules = (Array.isArray(parsed?.nameRules) ? parsed.nameRules : []).filter(rule =>
            rule && typeof rule.id === "string" && rule.id.trim() &&
            typeof rule.reason === "string" && rule.reason.trim() &&
            ((typeof rule.contains === "string" && rule.contains.trim()) ||
                (typeof rule.word === "string" && rule.word.trim()))
        );
        return { rules, nameRules, error: rules.length ? null : "لا توجد قواعد صالحة في bot-patterns.json" };
    } catch (error) {
        console.error("[bot-discovery] تعذرت قراءة bot-patterns.json:", error?.message || error);
        return { rules: [], nameRules: [], error: "تعذرت قراءة قواعد الكشف من bot-patterns.json" };
    }
}

export function matchBotPatternRules(messageId, rules) {
    const id = String(messageId || "");
    const upperId = id.toUpperCase();
    return (Array.isArray(rules) ? rules : []).filter(rule => {
        if (typeof rule.prefix === "string" && !upperId.startsWith(rule.prefix.toUpperCase())) return false;
        if (typeof rule.contains === "string" && !id.includes(rule.contains)) return false;
        if (Number.isInteger(rule.length) && id.length !== rule.length) return false;
        if (Number.isInteger(rule.minLength) && id.length < rule.minLength) return false;
        if (Number.isInteger(rule.maxLength) && id.length > rule.maxLength) return false;
        if (typeof rule.regex === "string") {
            const compiled = compileRuleRegex(rule.regex);
            if (!compiled || !compiled.test(id)) return false;
        }
        return true;
    });
}

export function matchBotPatterns(messageId, rules) {
    return matchBotPatternRules(messageId, rules).map(rule => rule.reason);
}

export function matchBotNameRules(pushName, nameRules) {
    const name = String(pushName || "").trim().toLowerCase();
    if (!name) return [];
    const reasons = [];
    for (const rule of (Array.isArray(nameRules) ? nameRules : [])) {
        let matched = false;
        if (typeof rule.word === "string" && rule.word.trim()) {
            const words = [rule.word, ...(Array.isArray(rule.also) ? rule.also : [])].filter(Boolean);
            for (const word of words) {
                const pattern = word.replace(/[-_]/g, "[-_ ]?");
                try {
                    if (new RegExp("(^|[^\\p{L}\\p{N}])" + pattern + "s?([^\\p{L}\\p{N}]|$)", "iu").test(name)) {
                        matched = true;
                        break;
                    }
                } catch {}
            }
        } else if (typeof rule.contains === "string" && rule.contains.trim() && name.includes(rule.contains.toLowerCase())) {
            matched = true;
        }
        if (matched) reasons.push(rule.reason);
    }
    return reasons;
}

// يسجّل أول معرّف رسالة فقط لكل عضو ومجموعة، ويحفظ معرفات PN/LID البديلة دون نص الرسالة.
export function recordGroupMessages(messages, db = global.db) {
    if (!Array.isArray(messages) || !db || typeof db !== "object") return 0;
    let changed = false;
    let added = 0;

    try {
        db.groups ||= {};
        for (const message of messages) {
            const key = message?.key;
            const groupJid = String(key?.remoteJid || "");
            if (!key || key.fromMe || !key.id || !/@g\.us$/iu.test(groupJid)) continue;

            const senderJid = canonicalJid(key.participant || key.participantAlt);
            if (!senderJid.includes("@")) continue;
            const aliases = [...new Set([key.participant, key.participantAlt].map(canonicalJid).filter(value => value.includes("@")))];
            const group = db.groups[groupJid] ||= {};
            const discovery = group.botDiscovery ||= { members: {}, whitelist: [] };
            if (!discovery.members || typeof discovery.members !== "object" || Array.isArray(discovery.members)) {
                console.error("[bot-discovery] سجل أعضاء تالف؛ أُعيد تهيئته بأمان.");
                discovery.members = {};
                changed = true;
            }
            if (!Array.isArray(discovery.whitelist)) {
                console.error("[bot-discovery] قائمة استثناء تالفة؛ أُعيد تهيئتها بأمان.");
                discovery.whitelist = [];
                changed = true;
            }

            const records = Object.values(discovery.members);
            const aliasSet = new Set(aliases);
            let record = records.find(item =>
                [item?.jid, ...(Array.isArray(item?.aliases) ? item.aliases : [])]
                    .map(canonicalJid).some(value => aliasSet.has(value))
            );
            if (record) {
                record.aliases ||= [];
                for (const alias of aliases) {
                    if (!record.aliases.map(canonicalJid).includes(alias)) {
                        record.aliases.push(alias);
                        changed = true;
                    }
                }
                const pushName = String(message.pushName || "").trim();
                if (pushName && record.pushName !== pushName) {
                    record.pushName = pushName.slice(0, 64);
                    changed = true;
                }
                continue;
            }

            const stamp = Number(message.messageTimestamp);
            const firstSeenAt = Number.isFinite(stamp) && stamp > 0
                ? new Date(stamp * 1000).toISOString()
                : new Date().toISOString();
            discovery.members[senderJid] = {
                jid: senderJid,
                aliases,
                firstMessageId: String(key.id),
                pushName: String(message.pushName || "").trim().slice(0, 64) || undefined,
                firstSeenAt,
            };
            changed = true;
            added++;
        }

        if (changed && typeof db.flushSync === "function") db.flushSync();
    } catch (error) {
        console.error("[bot-discovery] تعذر حفظ سجل الرسائل:", error?.message || error);
    }
    return added;
}

// يربط مسجل الرسائل بحدث Baileys مرة واحدة لكل socket، من دون لمس الرسائل الواردة.
export function attachBotDiscoveryRecorder(sock, getDatabase = () => global.db) {
    const ev = sock?.ev;
    if (!ev || typeof ev.on !== "function" || ev.__musashiBotDiscoveryRecorder) return false;
    const listener = ({ messages } = {}) => {
        try {
            recordGroupMessages(messages, typeof getDatabase === "function" ? getDatabase() : getDatabase);
        } catch (error) {
            console.error("[bot-discovery] تعذر معالجة حدث messages.upsert:", error?.message || error);
        }
    };
    ev.on("messages.upsert", listener);
    ev.__musashiBotDiscoveryRecorder = listener;
    return true;
}

export function findMemberRecord(discovery, participant) {
    const wanted = new Set(participantJids(participant));
    if (!wanted.size) return null;
    const members = discovery?.members;
    if (!members || typeof members !== "object" || Array.isArray(members)) return null;
    return Object.values(members).find(record =>
        [record?.jid, ...(Array.isArray(record?.aliases) ? record.aliases : [])]
            .map(canonicalJid).some(value => wanted.has(value))
    ) || null;
}

export function isWhitelisted(discovery, participantOrJid) {
    const whitelist = Array.isArray(discovery?.whitelist) ? discovery.whitelist : [];
    const identifiers = typeof participantOrJid === "string"
        ? [canonicalJid(participantOrJid)]
        : participantJids(participantOrJid);
    const knownJids = new Set(identifiers);
    const knownDigits = new Set(identifiers.map(jidDigits).filter(Boolean));
    return whitelist.some(value => {
        const jid = canonicalJid(value);
        return knownJids.has(jid) || Boolean(jidDigits(jid) && knownDigits.has(jidDigits(jid)));
    });
}

export function isAdminParticipant(participant) {
    return participant?.isAdmin === true ||
        participant?.admin === "admin" ||
        participant?.admin === "superadmin";
}

export function participantMatches(participant, identifiers) {
    const wantedJids = new Set((identifiers || []).map(canonicalJid).filter(Boolean));
    const wantedDigits = new Set((identifiers || []).map(jidDigits).filter(Boolean));
    return participantJids(participant).some(jid =>
        wantedJids.has(jid) || Boolean(jidDigits(jid) && wantedDigits.has(jidDigits(jid)))
    );
}

export function isBotSelfParticipant(participant, conn) {
    const user = conn?.user || {};
    const identifiers = [user.id, user.lid, user.phoneNumber].filter(Boolean);
    return participantMatches(participant, identifiers);
}

export function isBotDiscoveryWhitelisted(group, jid) {
    return isWhitelisted(group?.botDiscovery, jid);
}
