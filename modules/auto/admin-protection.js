/**
 * 🔱 MUSASHI BOT · modules/auto/admin-protection.js
 * خطاف حماية المشرفين المعتمدين:
 * 1) يمنع الأشخاص غير المصرح لهم (بمن فيهم مشرفو واتساب غير المسجلين) من تنفيذ أوامر الإدارة عند تفعيل الحماية أو التقييد.
 * 2) يكتشف المشرفين غير المسجلين تلقائياً ويبلغ المالك ويسحب إشرافهم إن سمحت صلاحيات واتساب والبوت.
 * 3) يعالج أحداث الترقية المباشرة إن وردت داخل الرسالة إلى جانب ربطها في core/control.js.
 */
import { extractCommandCandidates, parseFlexibleCommand } from "../../core/normalizeArabic.js";
import { isFeatureEnabled } from "../../core/features.js";
import { isUnscopedSubBot } from "../../core/botScope.js";
import {
  isAuthorizedForAdminCommand,
  detectUnregisteredAdminOnActivity,
  handleUnauthorizedPromotion,
} from "../../core/trustedAdmins.js";
import { IDENTITY } from "../../core/theme.js";

const ADMIN_PROTECTED_COMMANDS = new Set([
  "ضيف", "طرد", "رفع", "خفض", "قفل", "فتح", "حذف", "مسح", "كتم", "فك_كتم",
  "انذار", "حذف_انذار", "تصفير_تحذيرات", "منشن", "مخفي", "تثبيت", "الغاء_تثبيت", "لينك", "الرابط",
  "تفعيل", "التفعيل", "تعطيل", "تشغيل", "تحكم", "لوحه_التحكم", "قائمه_التحكم",
  "تفعيل_الروابط", "تعطيل_الروابط", "تفعيل_السب", "تعطيل_السب", "تفعيل_الشتائم", "تعطيل_الشتائم",
  "تشغيل_الاستقبال", "ايقاف_الاستقبال", "تفعيل_الاستقبال", "تعطيل_الاستقبال", "الاستقبال", "استقبله",
  "عقوبه_الحمايه", "سجل_الحمايه", "كشف_البوتات", "استثناء", "الغاء_الاستثناء",
  "حاله_مضاد_البوتات", "مراجعه_البوتات", "سجل_مضاد_البوتات", "تجاهل_مراجعه", "اعتماد_طرد_بوت",
  "تعيين_مجموعه_الاستقبال", "تعيين_المجموعه_الرئيسيه", "تعيين_مجموعه_الشخصيات", "تعيين_مجموعه_الاداره",
  "اضافه_مجموعه_اداره", "حذف_مجموعه_اداره", "تنبيهات_الاداره",
  "اضافه_قانون", "اضف_قانون", "تعديل_قانون", "حذف_قانون", "ترتيب_قانون", "نقل_قانون", "ارسال_القوانين",
  "رابط_القوانين", "مسح_رابط_القوانين", "تعيين_عنوان_الدعوه", "تعيين_مقدمه_الدعوه", "تعيين_تحذير_الدعوه",
  "اعاده_قالب_الدعوه", "تعيين_رابط_المجموعه",
  "اضف_رد", "حذف_رد", "حفظ_ملاحظه", "حذف_ملاحظه", "اضف_كلمه_ممنوعه", "حذف_كلمه_ممنوعه",
  "جدوله_رساله", "حذف_جدوله", "جروب_اسم", "جروب_وصف", "جروب_صوره", "الريكوستات", "اقبل_الطلبات",
  "تعيين_ترحيب", "تعيين_قوانين", "حذف_ترحيب", "حذف_قوانين", "لقب", "حذف_لقب", "تعديل_اللقب",
]);

export default async function before(m, { conn, bot } = {}) {
  if (isUnscopedSubBot(bot) || !m?.isGroup || !m?.chat) return false;

  const guardOn = isFeatureEnabled("admin_guard", { chatId: m.chat, isGroup: true, bot });
  const strictOn = isFeatureEnabled("strict_trusted_admins", { chatId: m.chat, isGroup: true, bot });
  if (!guardOn && !strictOn) return false;

  // دعم أحداث groupParticipantMessage إن وردت ضمن الرسالة
  if (m?.message?.groupParticipantMessage?.action === "promote") {
    const gp = m.message.groupParticipantMessage;
    const res = await handleUnauthorizedPromotion({ sock: conn, bot }, {
      chat: m.chat,
      participants: gp.participants || [],
      author: gp.actorJid || m.sender,
      subject: m.subject,
    });
    if (res.handled) return true;
  }

  // كشف سلبي لأي مشرف واتساب غير مسجّل في قائمة المشرفين المعتمدين
  if (guardOn && m.isAdmin) {
    await detectUnregisteredAdminOnActivity(m, { conn, bot });
  }

  // التحقق عند محاولة تنفيذ أمر إداري
  const raw = String(m.body || m.text || "").trim();
  const parsed = parseFlexibleCommand(raw);
  if (!parsed) return false;

  const candidates = extractCommandCandidates(parsed);
  const isAdminCmd = candidates.some((c) => ADMIN_PROTECTED_COMMANDS.has(c.command));
  if (!isAdminCmd) return false;

  const auth = isAuthorizedForAdminCommand(m, { bot, conn });
  if (auth.allowed) return false;

  if (auth.reason === "unregistered_admin") {
    await m.reply?.([
      `╭─━─┈─┈─⟞ 🛡️ صلاحية مرفوضة ⟝─┈─┈─━─╮`,
      `┃ 🔱 ${IDENTITY.botName}`,
      `╰─━─┈─┈─⟞ 🟣 ⟝─┈─┈─━─╯`,
      `┃ ⛔ أنت غير مسجّل ضمن قائمة *المشرفين المعتمدين* في هذه المجموعة.`,
      `┃ لا يمكنك استخدام أوامر الإدارة حتى يسجّلك المالك بالأمر:`,
      `┃ *.تسجيل مشرف*`,
      `╰─━─┈─┈─⟞ ⚔️ ⟝─┈─┈─━─╯`,
    ].join("\n"));
    return true;
  }

  if (auth.reason === "not_whatsapp_admin") {
    await m.reply?.("🛡️ هذا الأمر مخصص للمشرفين المعتمدين والمالك فقط.");
    return true;
  }

  return false;
}
