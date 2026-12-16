/**
 * 🔱 MUSASHI BOT · core/arabicAliases.js
 * مرادفات إضافية للأوامر العربية، مع أسماء إنجليزية قصيرة لأوامر دليل الألعاب.
 */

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
  for (const cmd of all) {
    const list = Array.isArray(cmd?.command) ? cmd.command : [];
    for (const n of list) byName.set(String(n).trim(), cmd);
  }

  let added = 0;
  for (const [alias, target] of Object.entries(ARABIC_ALIASES)) {
    if (byName.has(alias)) continue;
    const base = byName.get(target);
    if (!base) continue;
    if (Array.isArray(base.command)) {
      base.command.push(alias);
      byName.set(alias, base);
      added += 1;
    }
  }
  if (added > 0) logger?.log?.(`[MUSASHI] تم تسجيل ${added} مرادف عربي إضافي.`);
  return { added };
}

export default { ARABIC_ALIASES, registerArabicAliases };
