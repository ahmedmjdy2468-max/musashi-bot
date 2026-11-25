import { recordSecurityEvent } from "../../core/securityLog.js";

const handler = async (m, { conn, command, bot }) => {
  if (bot?.isSubBot && !m.isOwner) {
    return m.reply("⛔ قفل أو فتح المجموعة عبر البوت الفرعي يتطلب تصريح المالك.");
  }
  try {
    if (command === "قفل") {
      await conn.groupSettingUpdate(m.chat, "announcement");
      recordSecurityEvent({ chatId: m.chat, sender: m.sender, type: "admin_lock", reason: "قفل المحادثة", action: "lock" });
      return await m.reply("🔒 *تم قفل الشات* 🔒");
    }
    if (command === "فتح") {
      await conn.groupSettingUpdate(m.chat, "not_announcement");
      recordSecurityEvent({ chatId: m.chat, sender: m.sender, type: "admin_unlock", reason: "فتح المحادثة", action: "unlock" });
      return await m.reply("🔓 *تم فتح الشات* 🔓");
    }
  } catch (err) {
    console.error("[MUSASHI][modules/admin/ctrl_group.js]", err?.message || err);
    return await m.reply("❌ تعذّر تغيير إعدادات المجموعة. تأكد أن البوت مشرف.");
  }
};

handler.usage = ["قفل", "فتح"];
handler.category = "admin";
handler.command = ["قفل", "فتح"];
handler.group = true;
handler.admin = true;
handler.botAdmin = true;
handler.desc = "قفل أو فتح المجموعة للكتابة";
export default handler;
