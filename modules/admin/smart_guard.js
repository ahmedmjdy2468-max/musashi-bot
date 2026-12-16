/**
 * 🔱 MUSASHI BOT · modules/admin/smart_guard.js
 * الحماية الذكية: .حماية_ذكية [تشغيل/إيقاف] · .سماح_رابط <نطاق> ·
 * .منع_رابط <نطاق> · .كشف_سبام <نص> (فحص تجريبي لأي نص).
 * التصنيف في lib/polish/guard.js؛ الحذف التلقائي يُفعَّل بخطّاف
 * اختياري في معالج الرسائل (INSTALL.md) ويمرّ عبر أنظمة العقوبات الحالية.
 */
import { IDENTITY } from "../../core/theme.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { classifyMessage, getGuardSettings, setGuardEnabled, updateAllowlist } from "../../lib/polish/guard.js";
import { card, errorAr, successAr } from "../../lib/ui/index.js";

const handler = async (m, { args = [], command, prefix = "." }) => {
  const cmd = normalizeArabic(command || "");
  const isGroup = Boolean(m.isGroup || String(m.chat || "").endsWith("@g.us"));
  const isAdmin = Boolean(m.isAdmin || m.isOwner);

  if (cmd === normalizeArabic("كشف_سبام")) {
    const text = (args || []).join(" ").trim() || m.quoted?.text || "";
    if (!text) return m.reply(errorAr("invalid_input", { hint: `الصيغة: *${prefix}كشف_سبام <النص المراد فحصه>*` }));
    const allowlist = isGroup ? getGuardSettings(m.chat).allowlist : [];
    const res = classifyMessage(text, { allowlist, mentionCount: m.mentionedJid?.length || 0 });
    const verdict = res.decision === "delete" ? "🛑 يُحذف" : res.decision === "warn" ? "⚠️ تحذير" : "✅ سليم";
    return m.reply(card({
      title: "فحص الحماية الذكية", icon: "🛡️", footer: IDENTITY.signature,
      lines: [
        `النتيجة: *${verdict}* (درجة خطورة ${res.score}/100)`,
        res.reasons.length ? `الأسباب: ${res.reasons.join(" · ")}` : "لا مؤشرات سبام أو روابط خطرة.",
        res.links.length ? `روابط مرصودة: ${res.links.map((l) => l.host).join("، ")}` : null,
      ],
    }));
  }

  if (!isGroup) return m.reply(errorAr("group_only"));
  if (!isAdmin) return m.reply(errorAr("admin_only"));

  if (cmd === normalizeArabic("سماح_رابط") || cmd === normalizeArabic("منع_رابط")) {
    const action = cmd === normalizeArabic("سماح_رابط") ? "add" : "remove";
    const res = updateAllowlist(m.chat, args[0], action);
    if (!res.ok) return m.reply(errorAr(res.code, { hint: `مثال: *${prefix}سماح_رابط youtube.com*` }));
    return m.reply(successAr(
      action === "add" ? `أُضيف ${res.domain} إلى الروابط المسموحة` : `أُزيل ${res.domain} من الروابط المسموحة`,
      res.allowlist.length ? `المسموح حالياً: ${res.allowlist.join("، ")}` : "قائمة السماح فارغة الآن."));
  }

  // .حماية_ذكية [تشغيل/إيقاف]
  const arg = normalizeArabic(args[0] || "");
  if (["تشغيل", "تفعيل", "on"].includes(arg) || ["ايقاف", "إيقاف", "تعطيل", "off"].includes(arg)) {
    const enabled = ["تشغيل", "تفعيل", "on"].includes(arg);
    setGuardEnabled(m.chat, enabled);
    return m.reply(successAr(enabled ? "فُعّلت الحماية الذكية في هذه المجموعة" : "أُوقفت الحماية الذكية في هذه المجموعة",
      enabled ? "ستُفحص الروابط المموّهة ودعوات واتساب والإغراق. أضف نطاقات موثوقة بـ .سماح_رابط" : ""));
  }
  const settings = getGuardSettings(m.chat);
  return m.reply(card({
    title: "الحماية الذكية", icon: "🛡️", footer: IDENTITY.signature,
    lines: [
      `الحالة: *${settings.enabled ? "🟢 مفعّلة" : "🔴 موقوفة"}*`,
      `روابط مسموحة: ${settings.allowlist.length ? settings.allowlist.join("، ") : "لا شيء"}`,
      { gap: true },
      `*${prefix}حماية_ذكية تشغيل* / *إيقاف*`,
      `*${prefix}سماح_رابط <نطاق>* · *${prefix}منع_رابط <نطاق>*`,
      `*${prefix}كشف_سبام <نص>* — فحص تجريبي دون عقوبة`,
    ],
  }));
};

handler.command = ["حماية_ذكية", "سماح_رابط", "منع_رابط", "كشف_سبام"];
handler.usage = ["حماية_ذكية تشغيل", "سماح_رابط youtube.com", "كشف_سبام <نص>"];
handler.category = "admin";
handler.group = true;
handler.desc = "حماية ذكية من الروابط المموّهة والسبام مع قائمة سماح وفحص تجريبي";

export default handler;
