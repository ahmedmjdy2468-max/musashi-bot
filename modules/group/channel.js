import { IDENTITY } from "../../core/theme.js";

const handler = async (m, { conn, text }) => {
  if (!text) return m.reply('⚠️ أرسل رابط القناة أو كود الدعوة بعد الأمر');

  try {
    const invite = text.includes('https')
      ? text.split('/').pop().split('?')[0]
      : text.trim();

    const res = await conn.newsletterMetadata('invite', invite);
    const meta = res.thread_metadata;

    const name = meta.name?.text || 'غير معروف';
    const desc = meta.description?.text || 'لا يوجد وصف';
    const subs = meta.subscribers_count || '0';
    const created = meta.creation_time
      ? new Date(parseInt(meta.creation_time) * 1000).toLocaleString('ar-EG')
      : 'غير معروف';
    const status = res.state?.type || 'غير معروف';
    const verify = meta.verification || 'غير معروف';
    const jid = res.id;

    let msg = `📢 *معلومات القناة*\n\n`;
    msg += `👤 الاسم: ${name}\n`;
    msg += `👥 المشتركين: ${subs}\n`;
    msg += `📅 تاريخ الإنشاء: ${created}\n`;
    msg += `📡 الحالة: ${status}\n`;
    msg += `✔️ التوثيق: ${verify}\n\n`;
    msg += `📝 الوصف:\n${desc}`;

    const img = meta.preview?.direct_path
      ? 'https://mmg.whatsapp.net' + meta.preview.direct_path
      : null;

    if (typeof conn?.sendButton === "function") {
      try {
        await conn.sendButton(m.chat, {
          imageUrl: img,
          bodyText: msg,
          footerText: IDENTITY.botName,
          buttons: [
            {
              name: "cta_copy",
              params: {
                display_text: "📋 نسخ معرّف القناة (JID)",
                copy_code: jid
              }
            }
          ],
          mentions: [m.sender],
          interactiveConfig: {
            buttons_limits: 1,
            list_title: name,
            button_title: "Options",
            canonical_url: "https://whatsapp.com"
          }
        }, m);
        return;
      } catch {}
    }

    await conn.sendMessage(
      m.chat,
      img ? { image: { url: img }, caption: `${msg}\n🆔 المعرّف: \`${jid}\`` } : { text: `${msg}\n🆔 المعرّف: \`${jid}\`` },
      { quoted: m }
    );

  } catch (e) {
    m.reply([
      `╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮`,
      `┃ حدث خطأ، تأكد من صحة رابط القناة أو الكود.`,
      `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
    ].join("\n"));
  }
};

handler.usage = ["قناة"];
handler.category = "group";
handler.command = ["قناة"];
export default handler;
