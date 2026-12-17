/**
 * 🔱 MUSASHI BOT · modules/documents/ppt.js
 * مولّد عروض PowerPoint عبر المساعد موساشي.
 *
 * الاستخدام:
 *   .ppt الطاقة الذرية
 *   .عرض الذكاء الاصطناعي;تاريخه,تطبيقاته,مستقبله;أزرق داكن;8
 */
import { generatePPT } from "../../lib/ppt/index.js";
import { IDENTITY } from "../../core/theme.js";

const handler = async (m, { text = "", conn }) => {
  const rawInput = String(text || "").trim();
  if (!rawInput) {
    return m.reply(
      [
        `╭─┈─┈─⟞ 📊 مولّد عروض بوربوينت ⟝─┈─┈─╮`,
        `┃ *الاستخدام:*`,
        `┃ \`.عرض <الموضوع>;<العناوين الفرعية>;<الألوان>;<عدد الشرائح>\``,
        `┃`,
        `┃ *أمثلة:*`,
        `┃ • \`.عرض الطاقة المتجددة\``,
        `┃ • \`.عرض الأمن السيبراني;التشفير,الحماية;أزرق داكن;8\``,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
        `> *${IDENTITY.signature}*`,
      ].join("\n")
    );
  }

  await m.reply("📊 جاري تصميم العرض التقديمي عبر المساعد موساشي...");
  try {
    const { buffer, title, slideCount } = await generatePPT(rawInput);
    const safeFilename =
      String(title || "presentation")
        .replace(/[^\w\u0600-\u06FF\s-]/g, "")
        .trim()
        .slice(0, 40) || "presentation";

    await conn.sendMessage(
      m.chat,
      {
        document: buffer,
        fileName: `${safeFilename}.pptx`,
        mimetype: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        caption: `📊 *${title}*\n📑 عدد الشرائح: ${slideCount}\n> *${IDENTITY.signature}*`,
      },
      { quoted: m }
    );
  } catch (err) {
    const msg = String(err?.message || "");
    return m.reply(/[\u0600-\u06FF]/.test(msg) ? `❌ ${msg}` :
      "❌ تعذّر إنشاء العرض التقديمي: خدمة المساعد موساشي غير متاحة من الخادم الآن — افحص مفتاح المساعد واتصال الخادم بالإنترنت ثم حاول مجدداً.");
  }
};

handler.command = ["عرض", "بوربوينت", "عرض_تقديمي"];
handler.category = "documents";
handler.usage = ["عرض <الموضوع>"];
handler.desc = "إنشاء عرض تقديمي بوربوينت احترافي بالذكاء الاصطناعي";

export default handler;
