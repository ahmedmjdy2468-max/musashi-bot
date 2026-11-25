import { uploadToQuax, uploadToCatbox } from "../../core/utils.js";
import { fetchWithRetry } from "../../lib/apiHelper.js";
import { IDENTITY, getThemeImage } from "../../core/theme.js";

const handler = async (m, { conn, bot }) => {
  const q = m.quoted ? m.quoted : m;
  const mime = (q.msg || q).mimetype || "";

  if (!mime) {
    return m.reply("🖼️ *رد على الصورة أو الفيديو أو الصوت لتحويله إلى رابط مباشر* 🔗");
  }

  try {
    await m.react?.("⏳");
    const media = await q.download();
    const link = await fetchWithRetry(
      async () => uploadToQuax(media),
      {
        fallbackFn: async () => uploadToCatbox(media),
        errorMessage: "❌ تعذر رفع الملف حالياً، يرجى المحاولة مرة أخرى.",
      }
    );

    const caption = `🔗 *تم رفع الملف بنجاح*\n\`\`\`${link}\`\`\`\n> *${IDENTITY.signature}*`;
    try {
      await conn.sendButton(
        m.chat,
        {
          imageUrl: /image/.test(mime) ? link : getThemeImage(bot),
          bodyText: caption,
          footerText: IDENTITY.botName,
          buttons: [{ name: "cta_copy", params: { display_text: "📋 نسخ الرابط", copy_code: link } }],
          mentions: [m.sender],
          interactiveConfig: {
            buttons_limits: 10,
            list_title: IDENTITY.shortName,
            button_title: "نسخ الرابط",
            canonical_url: link,
          },
        },
        m
      );
    } catch {
      await m.reply(caption);
    }
    await m.react?.("✅");
  } catch (err) {
        console.error("[MUSASHI][plugins/tools/image2url.js] exception", err?.stack || err);
    await m.react?.("❌");
    return m.reply(`╭─┈─┈─⟞ ❌ خطأ ⟝─┈─┈─╮
┃ تعذّر تنفيذ الأمر. حاول مرة أخرى.
╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`);
  }
};

handler.usage = ["لرابط"];
handler.category = "tools";
handler.command = ["لرابط"];

export default handler;
