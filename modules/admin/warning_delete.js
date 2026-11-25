const handler = async (m, { conn }) => {
  let targetLid = m.mentionedJid?.[0] || m.quoted?.sender;
  let targetJid = typeof m.lid2jid === "function" ? await m.lid2jid(targetLid) : targetLid;

  if (!targetJid || !targetLid) return m.reply("⚠️ *يرجى منشن الشخص أو الرد على رسالته* ⚠️");

  const meta = await conn.groupMetadata(m.chat);
  const user = meta.participants.find(
    p => p.id === targetLid || p.phoneNumber === targetJid || p.id === targetJid
  );

  if (!user) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ المستخدم غير موجود في المجموعة`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));

  global.db.groups[m.chat] ??= {};
  global.db.groups[m.chat].warnings ??= {};

  const id = user.phoneNumber || user.id;
  const jid = targetLid;
  const currentWarn = global.db.groups[m.chat].warnings[id] || 0;

  if (currentWarn === 0) {
    return await conn.sendMessage(m.chat, {
      text: `ℹ️ @${id.split("@")[0]} ليس لديه أي إنذارات لحذفها.`,
      mentions: [jid]
    }, { quoted: m });
  }

  const newWarn = currentWarn - 1;
  
  if (newWarn === 0) {
    delete global.db.groups[m.chat].warnings[id];
  } else {
    global.db.groups[m.chat].warnings[id] = newWarn;
  }

  await conn.sendMessage(m.chat, {
    text: `✅ *تم مسح إنذار واحد بنجاح*\n\n👤 العضو: @${id.split("@")[0]}\n📊 الإنذارات المتبقية: ${newWarn}`,
    mentions: [jid]
  }, { quoted: m });
};

handler.command = ["مسح_انذار", "حذف_انذار", "حذف_الانذار", "الغاء_انذار"];
handler.usage = ["مسح_انذار @مستخدم", "حذف_انذار @مستخدم"];
handler.category = "admin";
handler.admin = true;
handler.botAdmin = true;


handler.desc = "حذف تحذير عن عضو";
export default handler;
