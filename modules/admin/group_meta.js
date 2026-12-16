const handler = async (m, { conn, text, command }) => {
    if (!m.isGroup) return m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ الأمر ده للجروبات بس`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));

    const actions = {
        'جروب_اسم': async () => {
            if (!text) return m.reply('✏️ ~ اكتب الاسم الجديد');
            await conn.groupUpdateSubject(m.chat, text);
            m.reply('✅ ~ تم تغيير اسم الجروب');
        },

        'جروب_وصف': async () => {
            if (!text) return m.reply('📝 ~ اكتب الوصف الجديد');
            await conn.groupUpdateDescription(m.chat, text);
            m.reply('✅ ~ تم تغيير وصف الجروب');
        },

        'جروب_صوره': async () => {
            const q = m.quoted || m;
            const mime = q.mimetype || '';

            if (!/image/.test(mime)) {
                return m.reply('🖼️ ~ رد على صورة');
            }

            const media = await q.download();
            await conn.updateProfilePicture(m.chat, media);
            m.reply('✅ ~ تم تغيير صورة الجروب');
        }
    };

    const action = actions[command] || actions[`جروب_${command}`];
    if (!action) return m.reply('❌ أمر غير معروف — جرّب *.جروب_اسم* أو *.جروب_وصف* أو *.جروب_صوره*');

    try {
        await action();
    } catch (e) {
        console.error(e);
        m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
    }
};

handler.command = ["جروب_اسم", "جروب_وصف", "جروب_صوره", "وصف", "اسم"];
handler.usage = ["وصف <النص>", "اسم <النص>", "جروب_صوره"];
handler.category = "admin";
handler.group = true;
handler.admin = true;
handler.botAdmin = true;


handler.desc = "تغيير اسم المجموعة";
export default handler;