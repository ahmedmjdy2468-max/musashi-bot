/**
 * 🔱 MUSASHI BOT · modules/auto/01-feature-gate.js
 * يحجب الأوامر المحكومة بميزة متوقفة في هذه المجموعة أو المقصورة على مجموعة الشخصيات،
 * مع استثناء أوامر التحكم والتفعيل والإيقاف نفسها حتى لا يُحجب أمر التشغيل أبداً!
 */
import {
  featureKeyFromCommand,
  isFeatureToggleCommand,
} from "../../core/features.js";
import {
  extractCommandCandidates,
  normalizeCommandKey,
  parseFlexibleCommand,
} from "../../core/normalizeArabic.js";
import { checkGroupScopeForFeature } from "../../core/groupRoles.js";

const ALWAYS = new Set([
  "اوامر", "الاوامر", "القائمه", "قائمه", "القائمه_الرئيسيه", "menu", "المهام",
  "مساعده", "help", "شرح", "بحث_امر",
  "تفعيل", "التفعيل", "تعطيل", "تشغيل", "ايقاف", "تحكم", "الميزات", "ميزات", "features",
  "لوحه_الميزات", "لوحه_التحكم", "قائمه_التحكم", "تحكم_المجموعه",
  "تفعيل_ميزه", "تشغيل_ميزه", "ايقاف_ميزه", "تعطيل_ميزه",
  "تشخيص", "بنج", "بوم", "ping", "الوضع", "اعدادات", "لوحه",
  "اعدادات_المجموعات", "المجموعات_المرتبطه",
  "تعيين_مجموعه_الاستقبال", "تعيين_المجموعه_الرئيسيه", "تعيين_مجموعه_الشخصيات", "تعيين_مجموعه_الاداره",
  "اضافه_مجموعه_اداره", "حذف_مجموعه_اداره", "مجموعات_الاداره", "تنبيهات_الاداره",
  "قفل_الشخصيات_بمجموعتها", "فصل_دور_المجموعه",
  "تسجيل_مشرف", "حذف_مشرف", "قائمه_المشرفين", "حاله_مشرف", "فحص_المشرفين",
  "سجل_المشرفين", "سجل_المشرفين_المعتمدين",
  "حاله_الاستقبال", "قائمه_الالقاب", "الاستقبال", "استقبله_تبديل",
  "حاله_مضاد_البوتات", "مضاد_البوتات", "مراجعه_البوتات", "سجل_مضاد_البوتات",
  "قائمه_استثناء_البوتات", "تجاهل_مراجعه", "اعتماد_طرد_بوت",
  "اضف_قانون", "اضافه_قانون", "تعديل_قانون", "حذف_قانون", "ترتيب_قانون", "نقل_قانون",
  "رابط_القوانين", "مسح_رابط_القوانين", "تعيين_قوانين", "حذف_قوانين",
  "تعيين_عنوان_الدعوه", "تعديل_عنوان_الدعوه", "تعيين_مقدمه_الدعوه", "تعديل_مقدمه_الدعوه",
  "تعيين_تحذير_الدعوه", "تعديل_تحذير_الدعوه", "اعاده_قالب_الدعوه",
  "تعيين_رابط_المجموعه", "رابط_الدعوه", "دعوه_المجموعه",
  "رابط_الاستقبال", "رابط_الرئيسيه", "رابط_الاداره", "رابط_الشخصيات",
]);

export function featureForCommand(command) {
  if (!command) return null;
  if (isFeatureToggleCommand(command)) return null;
  return featureKeyFromCommand(command) || null;
}

export default async function before(m, ctx = {}) {
  if (!m?.isGroup || !m?.chat) return false;
  const raw = String(m.body || m.text || "").trim();
  const parsed = parseFlexibleCommand(raw);
  if (!parsed) return false;

  const candidates = extractCommandCandidates(parsed);
  if (!candidates.length) return false;

  // إذا كان أي مرشح (مثل "تفعيل_الاستقبال" أو "تفعيل" أو "ايقاف") أمر تحكم/تبديل، لا نحجبه أبداً
  const firstKey = normalizeCommandKey(parsed.rawCommand || parsed.command);
  if (ALWAYS.has(firstKey) || isFeatureToggleCommand(firstKey)) return false;
  if (candidates.some((c) => ALWAYS.has(c.command) || isFeatureToggleCommand(c.command))) return false;

  let featureKey = null;
  for (const cand of candidates) {
    const found = featureForCommand(cand.command);
    if (found) {
      featureKey = found;
      break;
    }
  }
  if (!featureKey) return false;

  const check = checkGroupScopeForFeature(featureKey, m, ctx?.bot || null);
  if (check.allowed) return false;

  await m.reply?.(check.message);
  return true;
}
