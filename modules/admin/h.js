import { getThemeImage, IDENTITY } from "../../core/theme.js";

const h = async (m, { text, bot, conn }) => {
    try {
        const images = Array.isArray(bot?.config?.info?.images) && bot.config.info.images.length
            ? bot.config.info.images
            : [getThemeImage(bot)];
        const thumbUrl = images[Math.floor(Math.random() * images.length)] || getThemeImage(bot);

        const groupMetadata = await conn.groupMetadata(m.chat);
        const participants = (groupMetadata?.participants || []).map((v) => v.id).filter(Boolean);
        const customText = String(text || "").trim() || "ﷺ";

        if (!m.quoted) {
            return await conn.sendMessage(
                m.chat,
                {
                    text: customText,
                    mentions: participants,
                },
                { quoted: m }
            );
        }

        if (typeof m.quoted.fakeObj === "function") {
            return await conn.sendMessage(
                m.chat,
                {
                    forward: m.quoted.fakeObj(),
                    mentions: participants,
                },
                { quoted: m }
            );
        }

        const quotedText = m.quoted.text || m.quoted.caption || customText;
        return await conn.sendMessage(
            m.chat,
            {
                text: `${quotedText}\n> *${IDENTITY.signature}*`,
                mentions: participants,
            },
            { quoted: m }
        );
    } catch (err) {
        console.error("[MUSASHI][plugins/admins/h.js] exception", err?.stack || err);
        await m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر إرسال المنشن المخفي. تأكد من تشغيل الأمر داخل مجموعة.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    }
};

h.usage = ["مخفي"];
h.category = "admin";
h.command = ["مخفي"];
h.group = true;
h.admin = true;
h.usePrefix = false;
h.desc = "إرسال منشن جماعي مخفي لكل الأعضاء";
export default h;
