import { getScopedGroup } from "../../core/botScope.js";

const handler = async (m, { text, bot }) => {
    const g = getScopedGroup(m.chat, bot, { create: false });
    if (!g) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ لا توجد ألقاب مسجلة في هذه المجموعة`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    
    const rawMention = m.mentionedJid?.[0];
    const mentioned = rawMention && typeof m.lid2jid === "function" ? await m.lid2jid(rawMention) : rawMention;
    const nicknameOf = (value) => typeof value === "string" ? value : value?.nickname;
    const isPrimaryGroup = true;
    const centralMembers = g.linkedReceptionMembers || {};
    const registries = [g.nicknames || {}, g.receptionRegistrations || {}, g.receptionMembers || {}, centralMembers];
    if (registries.every((registry) => Object.keys(registry).length === 0)) return m.reply("📭 لا توجد ألقاب مسجلة في هذه المجموعة.");
    let jid = mentioned;
    let nick = mentioned ? registries.map((registry) => nicknameOf(registry[mentioned])).find(Boolean) : null;
    
    if (!jid && text) {
        for (const registry of registries) {
            const entry = Object.entries(registry).find(([, value]) => nicknameOf(value) === text.trim());
            if (entry) { [jid, nick] = entry; break; }
        }
    }
    
    if (!jid || (mentioned && !nick)) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ لم يتم العثور على هذا اللقب`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
    
    for (const key of ["nicknames", "receptionRegistrations", "receptionMembers"]) {
        const updated = { ...(g[key] || {}) };
        delete updated[jid];
        g[key] = Object.keys(updated).length ? updated : undefined;
    }
    if (isPrimaryGroup && Object.prototype.hasOwnProperty.call(centralMembers, jid)) {
        const updatedCentral = { ...centralMembers };
        delete updatedCentral[jid];
        g.linkedReceptionMembers = Object.keys(updatedCentral).length ? updatedCentral : undefined;
    }
    global.db.flushSync?.();

    m.reply(mentioned ? `🗑️ تم حذف لقب @${jid.split('@')[0]}` : `🗑️ تم حذف اللقب "${nick}"`, null, mentioned ? { mentions: [jid] } : undefined);
};

handler.command = ["حذف_لقب"];
handler.usage = ["حذف_لقب @عضو", "حذف_لقب <لقب>"];
handler.category = "nicknames";
handler.admin = true;
handler.group = true;
handler.desc = "يحذف لقب العضو أو اللقب المحدد من سجلات هذه المجموعة؛ للمشرفين.";
export default handler;
