/**
 * 🔱 MUSASHI BOT · core/arabicAliases.js
 * مرادفات إضافية للأوامر العربية، مع أسماء إنجليزية قصيرة لأوامر دليل الألعاب.
 */
import { normalizeArabic } from "./normalizeArabic.js";

export const ARABIC_ALIASES = {
  "اضف_عضو": "ضيف",
  // «ترقية» أمر أسلحة حقيقي (modules/weapons/portal.js) — لا مرادف لها هنا حتى لا يُحجب
  "تخفيض": "خفض",
  "كتم_عضو": "كتم",
  "فك_كتم_عضو": "فك_كتم",
  "منشن_الكل": "منشن",
  "رابط": "لينك",
  "معلومات_المجموعة": "الجروب",
  "صورة_الى_نص": "نسخ",
  "ازالة_الخلفية": "ازالة_خلفية",
  "تحسين_الجودة": "تحسين",
  "ستيكر_الى_صورة": "لصوره",
  "ستيكر_الى_فيديو": "لفيديو",
  "تحويل_لصوت": "انطق",
  "مؤثر_صدى": "صدى",
  "مؤثر_روبوت": "روبوت",
  "games": "الالعاب",
  "game": "لعب",
  "randomgame": "لعب",
  "findgame": "بحث_لعبة",
  // 🪙 العملة الجديدة «المون»: الأوامر القديمة تبقى مرادفات تعمل للأبد
  "تحويل_كوكيز": "تحويل_مون",
  "كوكيز": "رصيدي",
  "مون": "رصيدي",
  "موني": "رصيدي",
  "رصيد_مون": "رصيدي",
};

export function registerArabicAliases(client, { logger = console } = {}) {
  if (!client || typeof client.getAllCommands !== "function" || typeof client.registerCommand !== "function") {
    return { added: 0 };
  }
  const all = client.getAllCommands();
  const byName = new Map();
  const byNormalized = new Map();
  for (const cmd of all) {
    const list = Array.isArray(cmd?.command) ? cmd.command : [];
    for (const n of list) {
      byName.set(String(n).trim(), cmd);
      byNormalized.set(normalizeArabic(n), cmd);
    }
    const aliases = Array.isArray(cmd?.aliases) ? cmd.aliases : [];
    for (const n of aliases) byNormalized.set(normalizeArabic(n), cmd);
  }

  // السجل الحقيقي (core/meowsab.js) يبني فهرس الأسماء وقت register() فقط،
  // فدفع المرادف إلى handler.command وحده لا يجعله قابلاً للبحث. نُدخله في
  // فهرس السجل نفسه بنفس معرّف المعالج الأساسي حتى يعمل .اضف_عضو فعلياً
  // دون تسجيل نسخة مكررة من المعالج في القوائم.
  const registry = client.commandSystem?.registry;
  const nameIndex = registry?.nameIndex instanceof Map ? registry.nameIndex : null;
  const canonicalNames = registry?.canonicalNames instanceof Map ? registry.canonicalNames : null;

  let added = 0;
  for (const [alias, target] of Object.entries(ARABIC_ALIASES)) {
    if (byName.has(alias) || byNormalized.has(normalizeArabic(alias))) continue;
    const base = byName.get(target) || byNormalized.get(normalizeArabic(target));
    if (!base) continue;
    if (Array.isArray(base.command)) {
      if (nameIndex) {
        const baseId =
          nameIndex.get(normalizeArabic(target)) || nameIndex.get(String(target).toLowerCase());
        if (!baseId) continue;
        nameIndex.set(alias.toLowerCase(), baseId);
        nameIndex.set(normalizeArabic(alias), baseId);
        canonicalNames?.set(`${baseId}::${normalizeArabic(alias)}`, alias.toLowerCase());
      }
      base.command.push(alias);
      byName.set(alias, base);
      byNormalized.set(normalizeArabic(alias), base);
      added += 1;
    }
  }
  if (added > 0) logger?.log?.(`[MUSASHI] تم تسجيل ${added} مرادف عربي إضافي.`);
  return { added };
}

export default { ARABIC_ALIASES, registerArabicAliases };
