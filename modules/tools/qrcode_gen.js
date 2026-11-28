/**
 * 🔱 MUSASHI BOT · modules/tools/qrcode_gen.js
 * توليد رمز استجابة سريعة (QR) من أي نص أو رابط:
 *   .باركود <نص أو رابط>
 *   .باركود (بالرد على رسالة نصية)
 */
import QRCode from "qrcode";
import { IDENTITY, createAdReplyContext, getThemeImage } from "../../core/theme.js";
import { card } from "../../core/style.js";

const MAX_TEXT_LENGTH = 1500;

const handler = async (m, { conn, bot, args = [], text = "" }) => {
  const payload = String(text || m.quoted?.text || "").trim();

  if (!payload) {
    return m.reply(
      "📱 *الاستخدام:*\n" +
        "• `.باركود مرحبا بكم في بوت موساشي`\n" +
        "• `.باركود https://github.com`\n" +
        "• أو رُدّ على أي رسالة نصية بـ `.باركود`"
    );
  }

  if (payload.length > MAX_TEXT_LENGTH) {
    return m.reply(`❌ النص طويل جداً (${payload.length} حرفاً) — الحد الأقصى ${MAX_TEXT_LENGTH} حرفاً.`);
  }

  let png;
  try {
    png = await QRCode.toBuffer(payload, {
      type: "png",
      width: 720,
      margin: 2,
      errorCorrectionLevel: "M",
    });
  } catch {
    return m.reply("❌ تعذّر توليد الباركود — جرّب نصاً آخر.");
  }

  const preview = payload.length > 120 ? `${payload.slice(0, 117)}…` : payload;
  const caption = card({
    title: "رمز استجابة سريعة",
    icon: "📱",
    accent: "🟩",
    lines: ["`" + preview + "`", "", `📏 ${payload.length} حرفاً · استخدم كاميرا الهاتف لمسحه`],
  });

  try {
    const img = getThemeImage(bot);
    await conn.sendMessage(
      m.chat,
      { image: png, caption, contextInfo: createAdReplyContext(m.sender, { bot, img }) },
      { quoted: m }
    );
  } catch {
    await conn.sendMessage(m.chat, { image: png, caption }, { quoted: m });
  }
};

handler.command = ["باركود", "رمز_سريع", "رمز", "كيو_ار"];
handler.category = "tools";
handler.usage = ["باركود"];
handler.desc = "توليد رمز QR من أي نص أو رابط مع إمكانية الرد على رسالة نصية";

export default handler;
