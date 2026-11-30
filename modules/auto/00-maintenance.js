/**
 * 🛠️ MUSASHI BOT · modules/auto/00-maintenance.js
 * before hook: وضع الصيانة — عندما يكون مُشغَّلاً يُعترض كل الأوامر
 * (عدا قائمة الاستثناء في core/devpanel.js وكل رسائل المالك) ويردّ رسالة أنيقة موحّدة.
 * الحالة من core/devpanel.js (global.db.settings.maintenance) — تبقى بعد إعادة التشغيل.
 */
import { isMaintenanceOn, getMaintenance, isCommandExemptFromMaintenance } from "../../core/devpanel.js";
import { extractCommandCandidates, parseFlexibleCommand } from "../../core/normalizeArabic.js";
import { isInstanceOwner } from "../../core/config.js";

function maintenanceText() {
  const maint = getMaintenance();
  const since = maint.since
    ? new Date(maint.since).toLocaleString("ar", { hour12: false })
    : "";
  return [
    "╭────┈┈┈✦ ❄️ ┈┈┈────╮",
    "┃ 🛠️ *وضع الصيانة مُشغَّل*",
    "╰────┈┈┈✦ ❄️ ┈┈┈────╯",
    maint.reason ? `> 📋 السبب: ${maint.reason}` : "> 📋 جارٍ تحديث الأنظمة وتطويرها.",
    since ? `> ⏰ منذ: ${since}` : "",
    "",
    "> 🙏 جرّب بعد قليل — أوامر القوائم تعمل كالمعتاد.",
    "> *MUSASHI*",
  ].filter(Boolean).join("\n");
}

export default async function before(m, ctx = {}) {
  try {
    if (!isMaintenanceOn()) return false;
    const { bot, conn } = ctx || {};
    // المالك يمر دائماً
    if (m?.isOwner || isInstanceOwner(m?.sender, { bot, conn })) return false;

    // استخراج الأمر من الرسالة (مع/بادئة) وتفحّص الاستثناء
    const raw = String(m?.body || m?.text || "").trim();
    if (!raw) return false;
    let command = "";
    try {
      const parsed = parseFlexibleCommand(raw);
      command = parsed?.command || "";
      if (!command) {
        const cands = extractCommandCandidates(parsed, 2);
        command = cands?.[0]?.command || "";
      }
    } catch {
      command = "";
    }
    if (!command) return false;
    if (isCommandExemptFromMaintenance(command)) return false;

    await m.reply?.(maintenanceText());
    return true; // استهلاك الرسالة — لا تنفيذ للأمر
  } catch {
    return false; // أي خلل في الحارس لا يعطّل البوت أبداً
  }
}
