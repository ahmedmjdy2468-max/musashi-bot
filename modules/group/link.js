/**
 * 🔱 MUSASHI BOT · modules/group/link.js
 * جلب وإرسال رابط دعوة المجموعة الحالية (أو الاستقبال / الرئيسية / الشخصيات)
 * مع إرفاق قوانين تلك المجموعة تلقائياً عند تفعيل ميزة "إرفاق القوانين مع الرابط".
 */
import {
  resolveRulesTargetGroup,
  extractOptionalRolePrefix,
  sendGroupInviteWithRules,
} from "../../core/rules.js";

let handler = async (m, { conn, bot, text = "", args = [] }) => {
  try {
    const rawArg = String(text || args?.join(" ") || "").trim();
    const targetInfo = rawArg
      ? extractOptionalRolePrefix(rawArg, m.chat, { scope: bot })
      : resolveRulesTargetGroup(m.chat, "", { scope: bot });
    if (!targetInfo.ok) return m.reply(targetInfo.error);

    const targetChatId = targetInfo.chatId;
    let groupName = targetInfo.roleName || "";
    if (!groupName && typeof conn?.groupMetadata === "function") {
      try {
        const meta = await conn.groupMetadata(targetChatId);
        groupName = meta?.subject || "";
      } catch {}
    }

    const res = await sendGroupInviteWithRules({
      conn,
      bot,
      recipientChat: m.chat,
      targetGroupJid: targetChatId,
      groupName,
      quoted: m,
      dedupKey: `link:${m.key?.id || targetChatId}`,
      requestedBy: m.sender,
    });

    if (!res.ok) {
      if (res.noLink) {
        const mentionedUser = conn?.user?.id ? conn.user.id.split(":")[0] + "@s.whatsapp.net" : "";
        return conn.sendMessage(m.chat, {
          text: [
            `╭─┈─┈─⟞ ⚠️ صلاحيات ⟝─┈─┈─╮`,
            `┃ يجب تعيين البوت كمشرف أو حفظ رابط المجموعة`,
            `┃ عبر *.تعيين رابط المجموعة <الرابط>*`,
            `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
          ].join("\n"),
          mentions: mentionedUser ? [mentionedUser] : [],
        });
      }
      return m.reply(res.noticeText || res.error);
    }
  } catch {
    const mentionedUser = conn?.user?.id ? conn.user.id.split(":")[0] + "@s.whatsapp.net" : "";
    await conn.sendMessage(m.chat, {
      text: [
        `╭─┈─┈─⟞ ⚠️ صلاحيات ⟝─┈─┈─╮`,
        `┃ يجب تعيين البوت كمشرف`,
        `┃ حتى أستطيع جلب رابط المجموعة.`,
        `╰─┈─┈─⟞ ⚔️ ⟝─┈─┈─╯`,
      ].join("\n"),
      mentions: mentionedUser ? [mentionedUser] : [],
    });
  }
};

handler.usage = ["لينك"];
handler.category = "admin";
handler.command = ["لينك", "الرابط"];
handler.group = true;
handler.admin = true;
handler.botAdmin = true;
handler.desc = "جلب وإرسال رابط دعوة المجموعة مرفقاً بقوانينها تلقائياً";

export default handler;
