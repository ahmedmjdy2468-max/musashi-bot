/**
 * 🔱 MUSASHI BOT · modules/admin/message-templates.js
 * نظام الرسائل القابلة للتخصيص لصاحب البوت (الأساسي أو الفرعي):
 * - .الرسائل — عرض كل الرسائل النظامية وحالتها.
 * - .تعيين_رسالة <المفتاح> <النص> — تعيين نص مخصص.
 * - .مسح_رسالة <المفتاح> — إرجاع النص الافتراضي.
 * - .عرض_رسالة <المفتاح> — معاينة النص الحالي بعينة المتغيرات.
 * المتغيرات المدعومة: {user} {nickname} {group} {link} {rules} {welcome}
 */
import {
  MESSAGE_TEMPLATE_KEYS,
  MESSAGE_TEMPLATE_META,
  setTemplate,
  clearTemplate,
  isTemplateCustomized,
  getTemplateText,
} from "../../core/messageTemplates.js";

const handler = async (m, { conn, bot, command, args = [], text = "" }) => {
  if (!m.isOwner) return m.reply("⚠️ تخصيص رسائل النظام متاح لصاحب البوت فقط.");

  const sendMessage = (payload) => {
    if (typeof conn?.sendMessage === "function") {
      return conn.sendMessage(m.chat, payload, { quoted: m });
    }
    return m.reply(payload.text);
  };

  if (command === "الرسائل") {
    const lines = [
      "╭────❖ 【 💌 رسائل النظام 】 ❖───╮",
      "┃ ⌯ 🛠️ الأوامر:",
      "┃ • .تعيين_رسالة <المفتاح> <النص>",
      "┃ • .عرض_رسالة <المفتاح>",
      "┃ • .مسح_رسالة <المفتاح>",
      "┃",
      "┃ ⌯ 🔄 المتغيرات:",
      "┃ {user} رقم العضو · {nickname} اللقب",
      "┃ {group} اسم الجروب · {link} الرابط",
      "┃ {rules} القوانين · {welcome} الترحيب",
      "┃",
    ];
    for (const key of MESSAGE_TEMPLATE_KEYS) {
      const meta = MESSAGE_TEMPLATE_META[key] || {};
      const state = isTemplateCustomized(bot, key) ? "🟢 مخصّصة" : "⚪ افتراضية";
      lines.push(`┃ ⌯ 🔑 *${key}* — ${state}`);
      lines.push(`┃ ✎ ${meta.label || ""}`);
      lines.push(`┃ ⚙ ${meta.hint || ""}`);
    }
    lines.push("╰───❖ 【 𝐁𝐘┇AHMED MAGDI 】 ❖───╯");
    return sendMessage({ text: lines.join("\n") });
  }

  const raw = String(text || "").trim();
  const body = raw.startsWith(command) ? raw.slice(command.length).trim() : raw;
  const [keyArg, ...rest] = body.split(/\s+/);
  const key = String(keyArg || "").trim();

  if (!MESSAGE_TEMPLATE_KEYS.includes(key)) {
    return m.reply(
      `⚠️ مفتاح الرسالة غير معروف.\n🔑 المفاتيح المتاحة:\n${MESSAGE_TEMPLATE_KEYS.map((k) => `• ${k} — ${MESSAGE_TEMPLATE_META[k]?.label || ""}`).join("\n")}`
    );
  }

  if (command === "تعيين_رسالة") {
    const value = rest.join(" ").trim();
    if (!value) {
      return m.reply(`⚠️ اكتب النص الجديد:\n.تعيين_رسالة ${key} <النص>\n⚙ ${MESSAGE_TEMPLATE_META[key]?.hint || ""}`);
    }
    const res = setTemplate(bot, key, value);
    if (!res.ok) return m.reply(res.error);
    return sendMessage({
      text: `✅ تم تعيين الرسالة *${key}* بنجاح.\n🔎 معاينة:\n─────────────\n${getTemplateText(bot, key)}`,
    });
  }

  if (command === "مسح_رسالة") {
    const res = clearTemplate(bot, key);
    if (!res.ok) return m.reply(res.error);
    return m.reply(`🗑️ تم إرجاع الرسالة *${key}* إلى النص الافتراضي.`);
  }

  if (command === "عرض_رسالة") {
    const preview = getTemplateText(bot, key);
    const state = isTemplateCustomized(bot, key) ? "🟢 مخصّصة" : "⚪ افتراضية";
    return sendMessage({
      text: `💌 الرسالة *${key}* — ${state}\n⚙ ${MESSAGE_TEMPLATE_META[key]?.hint || ""}\n─────────────\n${preview}`,
    });
  }

  return m.reply("⚠️ أمر غير معروف. استخدم .الرسائل لعرض الطريقة.");
};

handler.command = ["الرسائل", "تعيين_رسالة", "مسح_رسالة", "عرض_رسالة"];
handler.usage = ["الرسائل", "تعيين_رسالة <المفتاح> <النص>", "مسح_رسالة <المفتاح>", "عرض_رسالة <المفتاح>"];
handler.category = "admin";
handler.desc = "تخصيص رسائل النظام (الترحيب، القبول الخاص، روابط الجروبات، رسالة الاستقبال) لصاحب البوت";

export default handler;
