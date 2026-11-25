/**
 * 🔱 MUSASHI BOT · modules/group/get_pp.js
 * جلب صورة البروفايل عالية الدقة لأي عضو (بالمنشن أو الرد أو الرقم) — منقول من ChisatoBOT.
 */
import { IDENTITY } from "../../core/theme.js";

const handler = async (m, { text = "", conn }) => {
  const sock = conn?.sock || conn;
  let target = m.mentionedJid?.[0] || m.quoted?.sender || null;
  if (!target && text) {
    const digits = String(text).replace(/\D/g, "");
    if (digits.length >= 7) target = `${digits}@s.whatsapp.net`;
  }
  if (!target) target = m.sender;

  try {
    const url = await sock.profilePictureUrl(target, "image");
    if (!url) return m.reply("❌ لا توجد صورة بروفايل متاحة لهذا الحساب أو أنها مخفية بالخصوصية.");
    const num = String(target).split("@")[0];
    await conn.sendMessage(
      m.chat,
      {
        image: { url },
        caption: `🖼️ *صورة بروفايل:* @${num}\n> *${IDENTITY.signature}*`,
        mentions: [target],
      },
      { quoted: m }
    );
  } catch {
    return m.reply("❌ تعذّر جلب الصورة (غالباً بسبب إعدادات خصوصية العضو).");
  }
};

handler.command = ["صورته", "صورة_عضو", "افتار"];
handler.category = "group";
handler.usage = ["صورته [@عضو أو بالرد]"];
handler.desc = "جلب صورة البروفايل عالية الدقة لأي عضو في المجموعة أو لنفسك";

export default handler;
