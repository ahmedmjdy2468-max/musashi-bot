import { recordSecurityEvent } from "../../core/securityLog.js";
import { isInstanceOwner, isDeveloper } from "../../core/config.js";
import { DEVELOPER } from "../../core/theme.js";

const normJid = (v) => String(v || "").replace(/:\d+(?=@)/u, "").trim();

const handler = async (m, { conn, bot }) => {
  if (bot?.isSubBot && !m.isOwner) {
    return m.reply("⛔ حذف الرسائل عبر البوت الفرعي يتطلب تصريح مالك البوت الفرعي.");
  }
  const callerIsOwner = Boolean(m?.isOwner || isInstanceOwner(m?.sender, { bot, conn }) || isDeveloper(m?.sender));
  if (m?.isAdmin === false && !callerIsOwner) {
    return m.reply("🛡️ حذف الرسائل متاح لمشرفي المجموعة والمالك فقط.");
  }
  if (!m.quoted) {
    return m.reply([
      "╭─┈─┈─⟞ 🗑️ حذف ⟝─┈─┈─╮",
      "┃ ردّ على الرسالة التي تريد مسحها ثم اكتب *.حذف*",
      "╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯",
    ].join("\n"));
  }
  const qSender = normJid(m.quoted.sender);
  const targetIsProtected = Boolean(
    qSender && (
      isInstanceOwner(qSender, { bot, conn }) ||
      isDeveloper(qSender) ||
      (DEVELOPER?.jid && normJid(DEVELOPER.jid) === qSender)
    )
  );
  if (targetIsProtected && !callerIsOwner) {
    return m.reply("⛔ لا يمكن حذف رسائل المالك أو المطور.");
  }
  try {
    if (typeof m.quoted.delete === "function") {
      await m.quoted.delete();
    } else if (m.quoted.key && typeof conn?.sendMessage === "function") {
      await conn.sendMessage(m.chat, { delete: m.quoted.key });
    } else {
      return m.reply("❌ تعذّر حذف هذه الرسالة.");
    }
    recordSecurityEvent({
      chatId: m.chat,
      sender: m.sender,
      type: "admin_delete",
      reason: `حذف رسالة ${m.quoted.sender || ""}`,
      action: "delete",
    });
  } catch (err) {
    console.error("[MUSASHI][modules/admin/delete.js]", err?.message || err);
    await m.reply("❌ تعذّر حذف الرسالة. تأكد أن البوت مشرف في المجموعة.");
  }
};

handler.command = ["حذف", "مسح"];
handler.usage = ["مسح", "حذف"];
handler.category = "admin";
handler.group = true;
handler.admin = true;
handler.botAdmin = true;
handler.desc = "حذف الرسالة التي ترد عليها";
export default handler;
