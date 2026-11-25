import { IDENTITY, DEVELOPER, OFFICIAL_CHANNEL, getThemeImage, createAdReplyContext } from "../../core/theme.js";
import { resolveInstanceOwner } from "../../core/config.js";

let handler = async (m, { conn, bot }) => {
    const instance = resolveInstanceOwner({ bot, conn });
    const img = getThemeImage(bot);

    const msg = [
        `╭─┈─┈─⟞ 🔱 ${IDENTITY.botName} ⟝─┈─┈─╮`,
        `┃ 🤖 *اسم البوت:* ${IDENTITY.officialBotName}`,
        `┃ 📱 *رقم البوت:* +${IDENTITY.botPhone}`,
        `┃ 👑 *مالك النسخة:* ${instance.ownerName} (+${instance.ownerPhone})`,
        `┃ 👨🏻‍💻 *المطور الأصلي:* ${DEVELOPER.name} (${DEVELOPER.displayName})`,
        `┃ 📞 *تواصل المطور:* ${DEVELOPER.formattedPhone}`,
        `┃ 📢 *القناة الرسمية (${OFFICIAL_CHANNEL.name}):*`,
        `┃ ${OFFICIAL_CHANNEL.inviteUrl}`,
        `╰─┈─┈─⟞ 🟣 ⟝─┈─┈─╯`,
        `> *MUSASHI BOT — Developed by ${DEVELOPER.name}*`,
        `> *${IDENTITY.signature}*`
    ].join("\n");

    await conn.sendMessage(m.chat, { 
        text: msg,
        contextInfo: createAdReplyContext(m.sender, { bot, img })
    }, { quoted: global.reply_status || m });
};

handler.usage = ["سكريبت", "سورس"];
handler.category = "info";
handler.command = ["سكريبت", "سورس"];

export default handler;
