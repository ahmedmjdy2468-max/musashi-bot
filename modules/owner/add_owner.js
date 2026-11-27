import { isDeveloper } from "../../core/config.js";

import { withPrimaryGuard } from "../../core/primaryGuard.js";
const handler = async (m, { conn, bot, text }) => {
  if (!isDeveloper(m.sender)) {
    return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ هذا الأمر مخصص للمطور الأصلي فقط.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  }

  let targetLid = m.mentionedJid?.[0] || m.quoted?.sender;
  let targetJid = targetLid && typeof m.lid2jid === "function" ? await m.lid2jid(targetLid) : targetLid;

  if (!targetJid && text) {
    const digits = text.replace(/\D/g, "");
    if (digits.length >= 8) {
      targetJid = `${digits}@s.whatsapp.net`;
      targetLid = targetJid;
    }
  }

  if (!targetJid) {
    return m.reply("⚠️ *يرجى منشن الشخص أو الرد على رسالته لإضافته ضمن مشرفي البوت* ⚠️");
  }

  let userPhone = targetJid;
  let userLid = targetLid;

  if (m.isGroup) {
    try {
      const meta = await conn.groupMetadata(m.chat);
      const user = meta.participants.find(
        p => p.id === targetLid || p.phoneNumber === targetJid
      );
      if (user) {
        userPhone = user.phoneNumber || targetJid;
        userLid = user.id || targetLid;
      }
    } catch {}
  }

  const newEntry = {
    name: "Co-Owner",
    jid: userPhone,
    lid: userLid
  };

  if (bot?.config?.owners) {
    bot.config.owners.push(newEntry);
  }

  if (global.db) {
    if (!global.db.settings) global.db.settings = {};
    const extra = Array.isArray(global.db.settings.owners) ? [...global.db.settings.owners] : [];
    if (!extra.some(o => o.jid === userPhone)) {
      extra.push(newEntry);
      global.db.settings.owners = extra;
    }
  }

  await conn.sendMessage(m.chat, {
    text: `👑 *تم منح @${userPhone.split("@")[0]} صلاحيات مشرف البوت في هذه النسخة بنجاح!*`,
    mentions: [userPhone]
  }, { quoted: m });
};

handler.usage = ["اضافه_مطور"];
handler.category = "owner";
handler.command = ["ضيف_مطور", "اضافه_مطور", "اضافه-مطور"];
handler.owner = true;
handler.noSub = true;

export default withPrimaryGuard(handler, "add_owner");