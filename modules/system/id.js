/**
 * هوية العضو تُعرض بالإشارة فقط. الرقم والمعرّف لا يُطبعان في نص الرد.
 */
const handler = async (m, { conn }) => {
  try {
    const target = m.isGroup
      ? (m.mentionedJid?.[0] || m.quoted?.sender || m.sender)
      : m.sender;

    if (m.isGroup) {
      const groupMetadata = await conn.groupMetadata(m.chat);
      const participant = groupMetadata.participants.find(
        (p) =>
          p.id === target ||
          p.id.split("@")[0] === String(target).split("@")[0] ||
          p.phoneNumber === target,
      );
      if (!participant) {
        return m.reply([
          `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
          `┃ العضو غير موجود في المجموعة`,
          `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
        ].join("\n"));
      }
    }

    const mentionId = String(target || m.sender);
    await conn.sendMessage(
      m.chat,
      {
        text: [
          `╭─┈─┈─⟞ 🪪 هوية العضو ⟝─┈─┈─╮`,
          `┃ تم التعرّف على العضو.`,
          `┃ الرقم والمعرّف لا يُطبعان في نص الرد.`,
          `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
        ].join("\n"),
        mentions: [mentionId],
      },
      { quoted: m },
    );
  } catch (err) {
    console.error("[MUSASHI][modules/system/id.js] exception", err?.stack || err);
    m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  }
};

handler.usage = ["ايدي"];
handler.category = "info";
handler.command = ["ايدي"];
handler.desc = "يعرّف العضو بالإشارة بلا طباعة الرقم أو المعرّف في نص الرد";
export default handler;
