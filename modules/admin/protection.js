import { isFeatureEnabled } from "../../core/features.js";
import { getScopedGroup } from "../../core/botScope.js";

const handler = async (m, { bot } = {}) => {
    if (!m.isGroup) return m.reply("هذا الأمر متاح داخل المجموعات فقط.");

    const settings = getScopedGroup(m.chat, bot, { create: false }) || {};
    const state = enabled => enabled ? "✅ مفعّل" : "❌ متوقف";

    return m.reply(`🛡️ *حالة حماية المجموعة*

🔗 مضاد الروابط: ${state(isFeatureEnabled("antilink", { chatId: m.chat, isGroup: true, bot }))}
🤬 مضاد الشتائم: ${state(isFeatureEnabled("antibad", { chatId: m.chat, isGroup: true, bot }))}
🤖 مضاد البوتات: ${state(isFeatureEnabled("antibot", { chatId: m.chat, isGroup: true, bot }))}
🚫 مضاد الإزعاج: ${state(isFeatureEnabled("antispam", { chatId: m.chat, isGroup: true, bot }))}
👋 الترحيب: ${state(isFeatureEnabled("welcome", { chatId: m.chat, isGroup: true, bot }))}
📜 القوانين: ${settings.rules ? "✅ مضافة" : "❌ غير مضافة"}
✉️ الترحيب المخصص: ${settings.welcomeMessage ? "✅ مفعّل" : "❌ غير مفعّل"}

للتغيير:
• .تفعيل تشغيل_مضاد_الروابط
• .تفعيل تشغيل_مضاد_الشتائم
• .تفعيل تشغيل_مضاد_البوتات
• .كشف_البوتات
• .استثناء @عضو / .إلغاء_الاستثناء @عضو
• اكتب «تأكيد الطرد» خلال 60 ثانية بعد نتيجة الكشف
• .تفعيل حظر_بوت 967XXXXXXXX
• .تفعيل الغاء_حظر_بوت 967XXXXXXXX
• .تفعيل تشغيل_مضاد_الازعاج
• .تفعيل ايقاف_مضاد_الازعاج
• .تعيين_قوانين <النص>
• .تعيين_ترحيب <النص>

كشف البوتات يصنّف أول معرّف رسالة محفوظ لكل عضو وفق قواعد bot-patterns.json؛ النتيجة تقريبية وليست إثباتاً. لا يحدث طرد إلا بعد تأكيد مشرف خلال 60 ثانية، ويجب أن يكون البوت مشرفاً. مضاد البوتات يظل ميزة حماية واحدة مشتركة بين إعدادات المجموعة والأوامر القديمة.

أوامر سريعة:
• .تفعيل_الروابط / .تعطيل_الروابط
• .تفعيل_السب / .تعطيل_السب
• .تحذيرات @منشن
• .تصفير_تحذيرات @منشن
• .تصفير_تحذيرات_الكل`);
};

handler.command = ["حماية"];
handler.usage = ["حماية"];
handler.category = "admin";
handler.desc = "عرض حالة وسائل حماية المجموعة";

export default handler;
