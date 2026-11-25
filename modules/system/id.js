let user = async (m, { conn }) => {
    try {
        if (!m.isGroup) {
            return m.reply(JSON.stringify({
                name: m.pushName || m.name || "User",
                jid: m.sender
            }, null, 2));
        }

        const groupMetadata = await conn.groupMetadata(m.chat);
        const target = m.mentionedJid?.[0] || m.quoted?.sender || m.sender;
        let participant = groupMetadata.participants.find(
            p => p.id === target ||
                 p.id.split('@')[0] === target.split('@')[0] ||
                 p.phoneNumber === target
        );

        if (!participant) {
            return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ العضو غير موجود في المجموعة`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
        }

        const info = {
            name: m.pushName || m.name || "User",
            jid: participant.phoneNumber || participant.id,
            lid: participant.id
        };
        
        m.reply(JSON.stringify(info, null, 2));
    } catch (err) {
        console.error("[MUSASHI][plugins/id.js] exception", err?.stack || err);
        m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    }
};

user.usage = ["ايدي"];
user.category = "info";
user.command = ["لمطور", "ايدي"];
export default user;
