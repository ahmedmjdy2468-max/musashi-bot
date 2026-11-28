/**
 * 🔐 MUSASHI BOT · core/primaryGuard.js
 * حاجز الصلاحيات في طبقة تنفيذ الوظائف (وليس فقط إخفاء الأوامر):
 * أوامر النظام الحساسة (shell/eval/restart/backup/...) متاحة للبوت الأساسي فقط.
 * البوتات الفرعية — بصاحبها أو أي مستخدم — لا يمكنها استدعاء هذه الوظائف
 * حتى لو استُدعيت الداخلية مباشرة، وكل محاولة رفض تُسجَّل في السجل الأمني.
 */
import { recordSecurityEvent } from "./securityLog.js";

export const PRIMARY_ONLY_MESSAGE =
  "⛔ هذا الأمر من أوامر النظام الحساسة ولا يمكن تنفيذه من البوت الفرعي — متاح للبوت الأساسي (المالك الأساسي) فقط.";

/**
 * يغلّف معالج أمر حساس بحاجز يمنع البوتات الفرعية من التنفيذ إطلاقاً.
 * يعيد دالة جديدة تحمل نفس الخصائص الميتاسية (command/aliases/noSub/owner/...).
 */
export function withPrimaryGuard(handler, feature = "") {
  const guarded = async (m, ctx = {}) => {
    const bot = ctx?.bot;
    const isSubBot =
      bot?.isSubBot === true ||
      ctx?.isSubBot === true ||
      bot?.constructor?.name === "SubBot";

    if (isSubBot) {
      recordSecurityEvent({
        chatId: m?.chat || "",
        sender: m?.sender || "",
        type: "sub_bot_privilege_escalation",
        reason: feature || "primary_only_command",
        action: "block",
      });
      if (typeof m?.reply === "function") {
        return m.reply(PRIMARY_ONLY_MESSAGE);
      }
      return { blocked: true };
    }

    return handler(m, ctx);
  };

  for (const key of Object.keys(handler)) {
    guarded[key] = handler[key];
  }
  return guarded;
}

/**
 * فحص مباشر قابل للاستخدام داخل أي وظيفة حساسة:
 * يعيد true إذا كان السياق الحالي بوتاً فرعياً (يجب الرفض)، مع تسجيل أمني.
 */
export function isSubBotContext(m, ctx = {}, feature = "") {
  const bot = ctx?.bot;
  const isSubBot =
    bot?.isSubBot === true ||
    ctx?.isSubBot === true ||
    bot?.constructor?.name === "SubBot";

  if (!isSubBot) return false;

  recordSecurityEvent({
    chatId: m?.chat || "",
    sender: m?.sender || "",
    type: "sub_bot_privilege_escalation",
    reason: feature || "primary_only_context",
    action: "block",
  });
  return true;
}
