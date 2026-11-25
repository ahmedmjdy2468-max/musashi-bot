import { IDENTITY, DEVELOPER, OFFICIAL_CHANNEL, getThemeImage } from "../../core/theme.js";
import { resolveInstanceOwner } from "../../core/config.js";

let handler = async (m, { conn, bot, command }) => {
  const instance = resolveInstanceOwner({ bot, conn });
  const ownerName = instance.ownerName || "Owner";
  const ownerPhone = instance.ownerPhone || "";

  let quoted = {
    key: { fromMe: false, participant: '0@s.whatsapp.net', remoteJid: 'status@broadcast' },
    message: { conversation: `${IDENTITY.botName} • Developed by ${DEVELOPER.name}` }
  };

  // Developer vCard (Always included)
  const devVcard = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${DEVELOPER.name} (${DEVELOPER.displayName})`,
    `ORG:${IDENTITY.officialBotName} — المطور الأصلي;`,
    `NOTE:Developed by ${DEVELOPER.name} | Channel: ${OFFICIAL_CHANNEL.inviteUrl}`,
    `TEL;type=CELL;waid=${DEVELOPER.phone}:${DEVELOPER.formattedPhone}`,
    "END:VCARD"
  ].join("\n");

  const contacts = [{ vcard: devVcard }];

  // Instance Owner vCard (Included if different from original developer)
  if (ownerPhone && ownerPhone !== DEVELOPER.phone) {
    const ownerVcard = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      `FN:${ownerName} (مالك النسخة)`,
      `ORG:${IDENTITY.officialBotName} — مالك النسخة;`,
      `TEL;type=CELL;waid=${ownerPhone}:+${ownerPhone}`,
      "END:VCARD"
    ].join("\n");

    if (command === "المالك") {
      contacts.unshift({ vcard: ownerVcard });
    } else {
      contacts.push({ vcard: ownerVcard });
    }
  }

  await conn.sendMessage(m.chat, {
    contacts: {
      displayName: `${DEVELOPER.name} (${DEVELOPER.displayName})`,
      contacts
    }
  }, { quoted: m });

  const infoCaption = [
    `╭─┈─┈─⟞ 🔱 هوية وحقوق البوت ⟝─┈─┈─╮`,
    `┃ 🤖 *البوت:* ${IDENTITY.officialBotName} (+${IDENTITY.botPhone})`,
    `┃ 👨🏻‍💻 *المطور الأصلي:* ${DEVELOPER.name} (${DEVELOPER.displayName})`,
    `┃ 📞 *رقم المطور:* ${DEVELOPER.formattedPhone}`,
    `┃ 👑 *مالك النسخة:* ${ownerName}${ownerPhone ? ` (+${ownerPhone})` : ""}`,
    `┃ 📢 *القناة الرسمية (${OFFICIAL_CHANNEL.name}):*`,
    `┃ ${OFFICIAL_CHANNEL.inviteUrl}`,
    `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
    `> *${IDENTITY.signature}*`
  ].join("\n");

  await conn.sendMessage(m.chat, { text: infoCaption }, { quoted: m });
};

handler.usage = ["المطور", "المالك"];
handler.category = "info";
handler.command = ["مطور", "المطور", "المالك"];
handler.desc = "عرض بطاقة المطور ومالك النسخة والقناة الرسمية";

export default handler;
