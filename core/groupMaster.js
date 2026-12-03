/**
 * 🔌 MUSASHI BOT · core/groupMaster.js
 * المفتاح الرئيسي لتشغيل/إيقاف البوت في مجموعة محددة — يُدار من لوحة تحكم الويب.
 *
 * - التخزين: عبر نظام الميزات الموحّد (core/features.js) في global.db.groups[jid].features.group_active
 *   ← الحالة تُحفظ عبر إعادة تشغيل البوت وتدعم البوتات الفرعية (scope) دون أي نظام موازٍ.
 * - الفرض: بوابة مركزية تُغلِّف commandSystem.processMessage — في الجروب المعطَّل تُبتلع الرسائل
 *   بصمت (البوت لا يرد، لا ينفّذ ألعابًا أو تفاعلات، ولا يتدخل) بينما يعمل طبيعيًا في بقية الجروبات.
 * - لا يخرج البوت من الجروب ولا يحذف أي شيء — إعادة التفعيل تعيد كل شيء فورًا.
 */
import { isFeatureEnabled, setFeatureEnabled } from "./features.js";

/** خريطة النشاط في الذاكرة: jid -> طابع زمني لآخر رسالة جروب نشطة (يُصفَّر عند إعادة التشغيل). */
const activityMap = new Map();

/** هل البوت نشط (مسموح له الرد) في هذا الجروب؟ يُعامل غير-الجروبات كنشطة دائمًا. */
export function isGroupActive(chatId, bot = null) {
  if (!chatId || !String(chatId).endsWith("@g.us")) return true;
  try {
    return isFeatureEnabled("group_active", { chatId: String(chatId), isGroup: true, bot: bot || null });
  } catch {
    return true; // أي خطأ قراءة يجب ألا يُعطّل البوت في بقية الجروبات
  }
}

/** تبديل حالة جروب (للاستخدام من محوّل الويب). يعيد {ok, active, ...}. */
export function setGroupActive(chatId, active, bot = null) {
  const jid = String(chatId || "");
  if (!jid.endsWith("@g.us")) return { ok: false, error: "معرّف المجموعة غير صالح" };
  try {
    const result = setFeatureEnabled("group_active", Boolean(active), { chatId: jid, isGroup: true, bot: bot || null });
    if (result?.ok) result.active = Boolean(active);
    return result;
  } catch (err) {
    return { ok: false, error: err?.message || "فشل التبديل" };
  }
}

/**
 * تسجيل نشاط جروب (تُستدعى من البوابة) — بيانات حقيقية لعمود "آخر نشاط" في اللوحة.
 * خريطة في الذاكرة فقط: دقيقة كفاية للعرض، وبلا أي كتابة على القرص لكل رسالة.
 */
export function noteGroupActivity(chatId) {
  if (chatId && String(chatId).endsWith("@g.us")) activityMap.set(String(chatId), Date.now());
}

export function groupActivityMap() {
  return activityMap;
}

/**
 * تثبيت البوابة المركزية على نظام الأوامر.
 * تغليف processMessage(msg, bot, prefix): في الجروب المعطَّل تُعاد true
 * (تُبتلع الرسالة بصمت فلا تصل إلى معالجات الأوامر ولا معالجات النظام).
 * آمن للاستدعاء المتكرر (محمي براية __musashiGroupMaster) ولا يرمي أخطاء أبدًا.
 */
export function installGroupMasterGate(commandSystem, bot = null) {
  try {
    if (!commandSystem || typeof commandSystem.processMessage !== "function") return false;
    if (commandSystem.__musashiGroupMaster) return true;
    const original = commandSystem.processMessage.bind(commandSystem);
    const guarded = async (m, t, ...rest) => {
      try {
        const target = t || bot || null;
        if (m?.isGroup && m?.chat && !isGroupActive(m.chat, target)) {
          return true; // ابتلاع صامت: البوت متوقف في هذا الجروب
        }
        if (m?.isGroup && m?.chat) noteGroupActivity(m.chat);
      } catch {}
      return original(m, t, ...rest);
    };
    commandSystem.processMessage = guarded;
    commandSystem.__musashiGroupMaster = true;
    return true;
  } catch {
    return false;
  }
}

export default { isGroupActive, setGroupActive, noteGroupActivity, groupActivityMap, installGroupMasterGate };
