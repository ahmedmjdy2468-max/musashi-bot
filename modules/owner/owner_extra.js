/**
 * 🔱 MUSASHI BOT · modules/owner/owner_extra.js
 * أوامر مالك إضافية (منقولة من ChisatoBOT):
 *   .المجموعات / .قائمة_المجموعات   ← عرض جميع المجموعات التي يتواجد فيها البوت
 *   .بلوك [@عضو/رقم]               ← حظر رقم من واتساب مباشرة
 *   .فك_البلوك [@عضو/رقم]          ← رفع حظر رقم من واتساب مباشرة
 */
import { isInstanceOwner } from "../../core/config.js";
import { IDENTITY } from "../../core/theme.js";

import { withPrimaryGuard } from "../../core/primaryGuard.js";
const handler = async (m, { command, text = "", conn, bot }) => {
  const owner = Boolean(m?.isOwner || isInstanceOwner(m?.sender, { bot, conn }));
  if (!owner) return m.reply("⛔ هذا الأمر خاص بمالك البوت فقط.");

  const sock = conn?.sock || conn;

  if (command === "المجموعات" || command === "قائمة_المجموعات") {
    try {
      const groupsObj = await sock.groupFetchAllParticipating();
      const groups = Object.values(groupsObj || {});
      if (!groups.length) return m.reply("📭 البوت غير منضم لأي مجموعة حالياً.");

      const lines = groups.slice(0, 40).map((g, i) => {
        const count = Array.isArray(g.participants) ? g.participants.length : 0;
        return `┃ *${i + 1}.* ${g.subject || "بدون اسم"} (${count} عضو)`;
      });
      const extra = groups.length > 40 ? `\n┃ _...و ${groups.length - 40} مجموعة أخرى_` : "";

      return m.reply(
        [
          `╭─┈─┈─⟞ 📋 مجموعات البوت (${groups.length}) ⟝─┈─┈─╮`,
          ...lines,
          extra || null,
          `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
          `> *${IDENTITY.signature}*`,
        ]
          .filter(Boolean)
          .join("\n")
      );
    } catch (err) {
      return m.reply(`❌ تعذّر جلب قائمة المجموعات: ${err?.message || "خطأ"}`);
    }
  }

  // .بلوك / .فك_البلوك
  let target = m.mentionedJid?.[0] || m.quoted?.sender || null;
  if (!target && text) {
    const digits = String(text).replace(/\D/g, "");
    if (digits.length >= 7) target = `${digits}@s.whatsapp.net`;
  }
  if (!target && !m.isGroup) target = m.chat;

  if (!target || target.endsWith("@g.us")) {
    return m.reply(`💡 الاستخدام: \`.${command} @عضو\` أو \`.${command} 968xxxxxxxx\``);
  }

  const action = command === "فك_حظر_واتساب" || command === "فك_البلوك" ? "unblock" : "block";
  try {
    await sock.updateBlockStatus(target, action);
    const num = String(target).split("@")[0];
    const msg =
      action === "block"
        ? `🚫 تم حظر الرقم *@${num}* من واتساب بنجاح.`
        : `✅ تم فك الحظر عن الرقم *@${num}* بنجاح.`;
    return conn.sendMessage(m.chat, { text: msg, mentions: [target] }, { quoted: m });
  } catch (err) {
    return m.reply(`❌ تعذّر تنفيذ العملية: ${err?.message || "خطأ"}`);
  }
};

handler.command = ["المجموعات", "قائمة_المجموعات", "حظر_واتساب", "فك_حظر_واتساب", "فك_البلوك"];
handler.category = "owner";
handler.usage = ["المجموعات", "حظر_واتساب <@عضو/رقم>", "فك_حظر_واتساب <@عضو/رقم>"];
handler.desc = "عرض جميع مجموعات البوت وحظر أو فك حظر الأرقام من واتساب";
handler.owner = true;
handler.noSub = true;

export default withPrimaryGuard(handler, "owner_extra");