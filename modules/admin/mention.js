const handler = async (m, { conn }) => {
  try {
    const metadata = await conn.groupMetadata(m.chat);
    const participants = metadata?.participants || [];
    const groupAdmins = participants.filter((p) => p.admin).map((p) => p.id);
    const groupMembers = participants.filter((p) => !p.admin).map((p) => p.id);

    const shuffledAdmins = [...groupAdmins].sort(() => Math.random() - 0.5);
    const shuffledMembers = [...groupMembers].sort(() => Math.random() - 0.5);

    let messageText = "";
    messageText += `🗃️│ الـاســم: ${metadata?.subject || "المجموعة"}\n`;
    messageText += `📯│ تـاريـخ: ${new Date().toLocaleDateString("ar-EG")}\n\n`;

    messageText += `↓👑 *الـمـشـرفـيـن (${shuffledAdmins.length})* 👑↓\n`;
    messageText += "```───────────────────\n";
    shuffledAdmins.forEach((admin, index) => {
      messageText += `│ ${index + 1}. @${admin.split("@")[0]}\n`;
    });
    messageText += "───────────────────```\n\n";

    messageText += `↓👥 *الاعـضـاء (${shuffledMembers.length})* 👥↓\n`;
    messageText += "```───────────────────\n";
    shuffledMembers.forEach((member, index) => {
      messageText += `│ ${index + 1}. @${member.split("@")[0]}\n`;
    });
    messageText += "───────────────────```\n\n";

    messageText += `> *إجمالي المشاركين — ${participants.length}*`;

    return await conn.sendMessage(
      m.chat,
      { text: messageText, mentions: participants.map((p) => p.id) },
      { quoted: m }
    );
  } catch (err) {
    console.error("[MUSASHI][modules/admin/mention.js]", err?.message || err);
    return m.reply("❌ تعذّر جلب أعضاء المجموعة.");
  }
};

handler.usage = ["منشن"];
handler.category = "admin";
handler.command = ["منشن", "منشنز"];
handler.group = true;
handler.admin = true;
handler.desc = "منشن جميع أعضاء المجموعة";
export default handler;