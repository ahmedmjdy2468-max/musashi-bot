import { SPARK_DIVIDER, plainCreditLine } from "../../core/menuStyle.js";
import { isDeveloper, isPrimaryBotOwner } from "../../core/config.js";
import { recordSecurityEvent } from "../../core/securityLog.js";
import { normalizeCommandKey } from "../../core/normalizeArabic.js";

const handler = async (m, { command, bot }) => {
  const allowed = isDeveloper(m.sender) || isPrimaryBotOwner(m.sender, { bot });
  if (!allowed) {
    recordSecurityEvent({ chatId: m.chat, sender: m.sender, type: "system_command_denied", reason: "system_toggle", action: "block" });
    return m.reply("⛔ التحكم في تنفيذ أوامر النظام متاح للمالك الأساسي فقط.");
  }

  global.db.settings ||= {};
  const cmd = normalizeCommandKey(command || "");

  if (cmd === "تشغيل_تنفيذ") {
    global.db.settings.systemCommandsEnabled = true;
    global.db.touch?.();
    global.db.flushSync?.();
    recordSecurityEvent({ chatId: m.chat, sender: m.sender, type: "system_command_toggle", reason: "enabled", action: "enable" });
    return m.reply(
      `${SPARK_DIVIDER}\n` +
        ` | ⚠️ : تم تفعيل تنفيذ الكود وأوامر النظام (shell/eval)\n` +
        ` | 🔒 : متاح للمالك الأساسي والمطور فقط\n` +
        ` | 🛑 : للإيقاف مرة أخرى: .ايقاف_تنفيذ\n` +
        `${SPARK_DIVIDER}\n` +
        `> *${plainCreditLine()}*`
    );
  }

  if (cmd === "ايقاف_تنفيذ") {
    global.db.settings.systemCommandsEnabled = false;
    global.db.touch?.();
    global.db.flushSync?.();
    recordSecurityEvent({ chatId: m.chat, sender: m.sender, type: "system_command_toggle", reason: "disabled", action: "disable" });
    return m.reply(
      `${SPARK_DIVIDER}\n` +
        ` | 🛑 : تم إيقاف تنفيذ الكود وأوامر النظام\n` +
        `${SPARK_DIVIDER}\n` +
        `> *${plainCreditLine()}*`
    );
  }

  const enabled = global.db.settings.systemCommandsEnabled === true;
  return m.reply(
    `${SPARK_DIVIDER}\n` +
      ` | 🔐 : حالة تنفيذ أوامر النظام: ${enabled ? "🟢 مفعّل" : "🔴 معطّل (الافتراضي)"}\n` +
      ` | 💡 : التفعيل: .تشغيل_تنفيذ · الإيقاف: .ايقاف_تنفيذ\n` +
      `${SPARK_DIVIDER}\n` +
      `> *${plainCreditLine()}*`
  );
};

handler.command = ["تشغيل_تنفيذ", "ايقاف_تنفيذ", "حالة_التنفيذ"];
handler.category = "owner";
handler.noSub = true;
handler.owner = true;
handler.usage = ["تشغيل_تنفيذ", "ايقاف_تنفيذ", "حالة_التنفيذ"];
handler.desc = "تفعيل/إيقاف تنفيذ الكود وأوامر النظام — معطّل افتراضياً وللمالك الأساسي فقط";

export default handler;
