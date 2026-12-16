/**
 * 🔱 MUSASHI BOT · core/gacha.js
 * نظام شخصيات الأنمي والتطوير والمنافسة (AAA Gacha RPG — مستلهم من Genshin Impact · Honkai: Star Rail · Solo Leveling: Arise · Epic Seven):
 * - 5 بوابات سحب: برونزي (500) · فضي (1500) · البنر المميز الأسبوعي 50/50 (3000) · ذهبي (3500) · أسطوري (8000)
 * - نظام القدر — SHUKUMEI (宿命) الكامل:
 *     • قدر ملحمي (4★+): مضمونة كل 10 سحبات (epicPity)
 *     • القدر الناعم (Soft Pity): تبدأ من السحبة 20 وترفع فرصة 5★ تدريجياً (+6%/سحبة)
 *     • القدر الأقصى (Hard Pity): مضمونة 100% أسطورية/سرية عند السحبة 30 مع نقل العداد (Carry-Over)
 *     • قاعدة 50/50 + الضمان المؤكد (Guaranteed) + إشعاع القدر (Capturing Radiance) عند خسارة 50/50 مرتين متتاليتين
 * - السحب العشري (10x Multi-Pull) بخصم 10% وضمان ندرة عالية + سجل السحبات (Wish History) + غبار النجوم (StarDust)
 * - نظام الأبراج الستة (Constellations C1–C6) بمكافآت قتالية حقيقية + الأدوار القتالية (DPS / Assassin / Tank / Support / Breaker)
 * - نظام القطع الأثرية والزنزانة (Artifacts: 4 خانات + 5 أطقم شهيرة + مكافآت 2 قطع و 4 قطع + تطوير حتى +12 + تفكيك)
 * - نظام الفريق القتالي (3 شخصيات + التناغم العنصري Elemental Resonance + دعم الفريق)
 * - حفظ ذرّي كامل في UltraDB وتوافق 100% مع جميع البيانات والأوامر السابقة.
 */
import crypto from "node:crypto";
import { withLock } from "./locks.js";
import { ensureUserRecord, syncUserRank, unlockAchievement } from "./samurai.js";
import { normalizeArabic } from "./normalizeArabic.js";
import { displayJid } from "./privacy.js";

export const PULL_COST = 500;
export const PULL_COOLDOWN_MS = 15_000;
export const TRAIN_COOLDOWN_MS = 10 * 60 * 1000;
export const GATHER_COOLDOWN_MS = 24 * 60 * 60 * 1000;
export const DUNGEON_COOLDOWN_MS = 2 * 60 * 60 * 1000;
export const MAX_CHAR_LEVEL = 20;
export const MAX_AWAKENING = 6; // C1 .. C6 (Constellations / Eidolons)
export const MAX_COLLECTION_SIZE = 120;
export const MAX_ARTIFACTS_SIZE = 60;
export const MAX_ARTIFACT_LEVEL = 12;
export const TRADE_TTL_MS = 5 * 60 * 1000;

// ─── ثوابت نظام القدر — SHUKUMEI (宿命) (Pity System — Genshin / HSR Adapted) ───
export const EPIC_PITY_HARD = 10;     // مضمونة ملحمية+ كل 10 سحبات
export const LEGEND_PITY_SOFT = 20;   // بداية القدر الناعم (Soft Pity)
export const LEGEND_PITY_HARD = 30;   // القدر الأقصى (Hard Pity 100% أسطورية+)
export const MULTI_PULL_COUNT = 10;
export const MULTI_PULL_DISCOUNT = 0.9; // خصم 10% (سعر 9 سحبات لعشر سحبات)

export const UPGRADE_MATERIALS = Object.freeze({
  essence: { key: "essence", icon: "🔮", name: "جوهر التطوير", desc: "يُستخدم لتخفيض تكلفة تطوير الشخصيات وتطوير القطع الأثرية." },
  spiritStone: { key: "spiritStone", icon: "💎", name: "حجر الروح", desc: "مادة نادرة لتعزيز تطور الشخصيات والأسلحة المتقدمة." },
  dragonCore: { key: "dragonCore", icon: "🐉", name: "نواة التنين", desc: "مادة أسطورية للوصول إلى مراحل الصحوة القصوى." },
});

export const EVOLUTION_STAGES = Object.freeze([
  { stage: 1, minLevel: 1,  name: "متدرب",             mult: 1.00 },
  { stage: 2, minLevel: 5,  name: "محارب متيقظ",        mult: 1.08 },
  { stage: 3, minLevel: 10, name: "ساموراي متطور",      mult: 1.18 },
  { stage: 4, minLevel: 15, name: "سيد النصل",          mult: 1.30 },
  { stage: 5, minLevel: 20, name: "الصحوة الأسطورية ✨", mult: 1.45 },
]);

export const COMBAT_ROLES = Object.freeze({
  مهاجم:       { key: "مهاجم",      icon: "⚔️", label: "مهاجم (DPS)",        desc: "ضرر هجومي مرتفع ومهارات حاسمة." },
  قاتل:        { key: "قاتل",       icon: "🗡️", label: "قاتل (Assassin)",    desc: "سرعة فائقة ومعدل ضربات حرجة مرتفع." },
  مدافع:       { key: "مدافع",      icon: "🛡️", label: "مدافع (Tank)",       desc: "صحة ودفاع صلبان وتحمل طويل للمعارك." },
  داعم:        { key: "داعم",       icon: "✨", label: "داعم (Support)",     desc: "يعزز الفريق ويجدد الطاقة ويوازن القتال." },
  كاسر_دروع:   { key: "كاسر_دروع",  icon: "💥", label: "كاسر دروع (Breaker)", desc: "يخترق دفاع الخصم ويكسر الدروع." },
});

// ─── نظام الأبراج الستة (Constellations C1–C6 مثل Genshin Impact / HSR Eidolons) ───
export const CONSTELLATION_BONUSES = Object.freeze([
  { level: 1, code: "C1", title: "شرارة اليقظة",     desc: "+8% هجوم · +4% معدل ضربة حرجة",          atkPct: 0.08, critRate: 0.04 },
  { level: 2, code: "C2", title: "درع الإرادة",      desc: "+10% صحة · +8% دفاع",                     hpPct: 0.10, defPct: 0.08 },
  { level: 3, code: "C3", title: "إتقان التقنية",    desc: "+15% ضرر المهارة الخاصة والانفجار",        skillDmg: 0.15 },
  { level: 4, code: "C4", title: "إيقاع الصاعقة",    desc: "+15% ضرر الحرجة · +6% سرعة",              critDmg: 0.15, spdPct: 0.06 },
  { level: 5, code: "C5", title: "كسر الحواجز",      desc: "+10% اختراق درع · +10% شحن طاقة أسرع",    armorPen: 0.10, energyBonus: 10 },
  { level: 6, code: "C6", title: "الصحوة المطلقة ✨", desc: "+20% جميع الإحصائيات · هالة الحسم الأسطوري", allPct: 0.20, critRate: 0.06, critDmg: 0.20 },
]);

export function getEvolutionStage(level = 1) {
  const lv = Math.max(1, Number(level || 1));
  let current = EVOLUTION_STAGES[0];
  for (const s of EVOLUTION_STAGES) {
    if (lv >= s.minLevel) current = s;
  }
  return current;
}

export const GACHA_TIERS = Object.freeze({
  برونزي: {
    key: "برونزي",
    label: "🥉 بوابة المبتدئين (برونزي)",
    cost: 500,
    minLevel: 0,
    pityEligible: false,
    featuredRateUp: false,
    weights: { عادية: 88, نادرة: 12 },
    desc: "شخصيات بداية عادية وقليل من النادرة — لا تُخرج أسطورية أو سرية.",
  },
  فضي: {
    key: "فضي",
    label: "🥈 بوابة المحاربين (فضي)",
    cost: 1500,
    minLevel: 2,
    pityEligible: false,
    featuredRateUp: false,
    weights: { عادية: 48, نادرة: 40, ملحمية: 11, أسطورية: 1 },
    desc: "توازن بين النادرة والملحمية مع فرصة ضئيلة جداً للأسطورية.",
  },
  مميز: {
    key: "مميز",
    label: "🌟 البنر المميز الأسبوعي (50/50 + ضمان)",
    cost: 3000,
    minLevel: 2,
    pityEligible: true,
    featuredRateUp: true,
    weights: { عادية: 20, نادرة: 44, ملحمية: 25, أسطورية: 9.5, سرية: 1.5 },
    desc: "نظام البنر الشهير: شخصية 5★ مميزة أسبوعياً بقاعدة 50/50 + ضمان مؤكد + إشعاع القدر + القدر (SHUKUMEI) عند 30!",
  },
  ذهبي: {
    key: "ذهبي",
    label: "🥇 بوابة النخبة (ذهبي)",
    cost: 3500,
    minLevel: 4,
    pityEligible: true,
    featuredRateUp: false,
    weights: { عادية: 15, نادرة: 45, ملحمية: 30, أسطورية: 9, سرية: 1 },
    desc: "بوابة المحترفين — فرص حقيقية للملحمية والأسطورية مع نظام القدر — SHUKUMEI (宿命) الناعم والأقصى.",
  },
  اسطوري: {
    key: "اسطوري",
    label: "👑 بوابة الشوغون (أسطوري)",
    cost: 8000,
    minLevel: 7,
    pityEligible: true,
    featuredRateUp: false,
    weights: { نادرة: 15, ملحمية: 52, أسطورية: 28, سرية: 5 },
    desc: "لأساطير الساموراي فقط (Lv.7+) — أعلى فرص للشخصيات الأسطورية والسرية.",
  },
});

const TIER_ALIASES = Object.freeze({
  برونزي: "برونزي",
  برونز: "برونزي",
  عادي: "برونزي",
  مبتدئ: "برونزي",
  شخصيه: "برونزي",
  "1": "برونزي",
  "500": "برونزي",
  فضي: "فضي",
  فضه: "فضي",
  متوسط: "فضي",
  "2": "فضي",
  "1500": "فضي",
  مميز: "مميز",
  بنر: "مميز",
  البنر: "مميز",
  حدث: "مميز",
  محدود: "مميز",
  اسبوعي: "مميز",
  "3000": "مميز",
  ذهبي: "ذهبي",
  ذهب: "ذهبي",
  نخبه: "ذهبي",
  "3": "ذهبي",
  "3500": "ذهبي",
  اسطوري: "اسطوري",
  اسطوره: "اسطوري",
  شوغون: "اسطوري",
  ملكي: "اسطوري",
  "4": "اسطوري",
  "8000": "اسطوري",
});

export function resolveGachaTier(input = "") {
  const cleaned = String(input || "").replace(/^شخصي[ةه]\s*/u, "").trim();
  const norm = normalizeArabic(cleaned);
  if (!norm) return GACHA_TIERS["برونزي"];
  const key = TIER_ALIASES[norm];
  return key ? GACHA_TIERS[key] : null;
}

export const RARITIES = Object.freeze({
  عادية:   { key: "عادية",   rank: 1, starTier: "3★",  weight: 52.0, stars: "★",     badge: "⚪ عادية",   color: "#94A3B8", sellBase: 120,  statMult: 1.0,  baseSpd: 18, dust: 5 },
  نادرة:   { key: "نادرة",   rank: 2, starTier: "4★",  weight: 28.0, stars: "★★",    badge: "🔵 نادرة",   color: "#38BDF8", sellBase: 320,  statMult: 1.18, baseSpd: 24, dust: 12 },
  ملحمية:  { key: "ملحمية",  rank: 3, starTier: "4★+", weight: 13.0, stars: "★★★",   badge: "🟣 ملحمية",  color: "#A855F7", sellBase: 850,  statMult: 1.38, baseSpd: 32, dust: 30 },
  أسطورية: { key: "أسطورية", rank: 4, starTier: "5★",  weight: 5.5,  stars: "★★★★",  badge: "🟡 أسطورية", color: "#F5C542", sellBase: 2200, statMult: 1.62, baseSpd: 42, dust: 80 },
  سرية:    { key: "سرية",    rank: 5, starTier: "5★+", weight: 1.5,  stars: "★★★★★", badge: "🔴 سرية",    color: "#F43F5E", sellBase: 5000, statMult: 1.90, baseSpd: 52, dust: 150 },
  // 🌟 ندرة سادسة محجوزة (RPG Overhaul — اعتمد المستخدم): لا تُسحب من البانرات إطلاقاً
  // (weight 0 + لا توجد شخصيات بها في CHARACTER_POOL) — تُمنح فقط من أكواد الجوائز
  // والفعاليات الحصرية عبر منح شخصية محددة برمجياً.
  متجاوزة:  { key: "متجاوزة",  rank: 6, starTier: "6★",  weight: 0,    stars: "★★★★★★", badge: "🌟 متجاوزة", color: "#7C3AED", sellBase: 12000, statMult: 2.30, baseSpd: 62, dust: 400 },
});

const ELEMENT_SPD_BONUS = Object.freeze({
  برق: 8,
  ريح: 6,
  نور: 5,
  ظل: 4,
  نار: 2,
  ماء: 3,
});

// ─── الترسانة الموسّعة: 36 شخصية أنمي أيقونية بأدوار قتالية وخصائص حرجة وأسلحة توقيع ───
export const CHARACTER_POOL = Object.freeze([
  // ─── عادية (3★ Common) ───
  { id: "tanjiro",  name: "تانجيرو كامادو",    anime: "قاتل الشياطين", rarity: "عادية",   element: "ماء",  role: "مهاجم",     hp: 110, atk: 24, def: 16, spd: 20, critRate: 0.12, critDmg: 1.50, signatureWeaponId: "steel_katana",            skill: "رقصة إله النار",        bio: "صياد شياطين طيب القلب يجمع بين تنفس الماء والشمس." },
  { id: "zenitsu",  name: "زينيتسو أغاتسوما",  anime: "قاتل الشياطين", rarity: "عادية",   element: "برق",  role: "قاتل",      hp: 100, atk: 27, def: 13, spd: 28, critRate: 0.18, critDmg: 1.60, signatureWeaponId: "steel_katana",             skill: "وميض الرعد الأول",      bio: "سريع كالبرق حين يغمض عينيه ويطلق تقنية الرعد." },
  { id: "inosuke",  name: "إينوسكي هاشيبيرا",  anime: "قاتل الشياطين", rarity: "عادية",   element: "ريح",  role: "كاسر_دروع", hp: 115, atk: 26, def: 15, spd: 23, critRate: 0.14, critDmg: 1.55, signatureWeaponId: "steel_katana",            skill: "ناب الوحش المزدوج",     bio: "محارب بري شرس يقاتل بنصلين مسنّنين بروح لا تعرف الاستسلام." },
  { id: "deku",     name: "إيزوكو ميدوريا",    anime: "أكاديمية بطلي", rarity: "عادية",   element: "ريح",  role: "مهاجم",     hp: 112, atk: 25, def: 16, spd: 24, critRate: 0.13, critDmg: 1.52, signatureWeaponId: null,             skill: "لكمة ديترويت الساحقة",  bio: "وريث القوة العظيمة الذي لا يتردد في إنقاذ الآخرين." },
  { id: "yuji",     name: "يوجي إيتادوري",     anime: "جوجوتسو كايسن", rarity: "عادية",   element: "نار",  role: "كاسر_دروع", hp: 118, atk: 26, def: 15, spd: 22, critRate: 0.16, critDmg: 1.60, signatureWeaponId: null,        skill: "الوميض الأسود",         bio: "مقاتل بقوة جسدية خارقة وروح صلبة أمام اللعنات." },
  { id: "megumi",   name: "ميغومي فوشيغورو",   anime: "جوجوتسو كايسن", rarity: "عادية",   element: "ظل",   role: "داعم",      hp: 105, atk: 25, def: 17, spd: 21, critRate: 0.12, critDmg: 1.50, signatureWeaponId: null,            skill: "ظلال العشرة المقدسة",   bio: "مستدعي الظلال الهادئ وصاحب التخطيط التكتيكي الدقيق." },
  { id: "asta",     name: "أستا",               anime: "البرسيم الأسود", rarity: "عادية",   element: "ظل",   role: "كاسر_دروع", hp: 120, atk: 27, def: 15, spd: 22, critRate: 0.14, critDmg: 1.55, signatureWeaponId: "dragonslayer_greatsword", skill: "قاطع السحر الأسود",     bio: "فارس بلا سحر يحمل سيفاً يلغي كل القوى الخارقة." },
  { id: "denji",    name: "دينجي",              anime: "رجل المنشار",   rarity: "عادية",   element: "نار",  role: "مهاجم",     hp: 116, atk: 28, def: 13, spd: 21, critRate: 0.15, critDmg: 1.58, signatureWeaponId: null,        skill: "زئير المنشار القرمزي",  bio: "مقاتل جامح لا يخشى المعارك القريبة والجنونية." },
  { id: "nezuko",   name: "نيزوكو كامادو",      anime: "قاتل الشياطين", rarity: "عادية",   element: "نار",  role: "داعم",      hp: 122, atk: 23, def: 18, spd: 23, critRate: 0.11, critDmg: 1.50, signatureWeaponId: null,             skill: "انفجار دم اللهب الوردي", bio: "تحمي رفاقها بنيران شيطانية نقية تشفي وتطهر اللعنات." },
  { id: "nobara",   name: "نوبارا كوغيساكي",    anime: "جوجوتسو كايسن", rarity: "عادية",   element: "نور",  role: "كاسر_دروع", hp: 108, atk: 26, def: 15, spd: 23, critRate: 0.15, critDmg: 1.55, signatureWeaponId: null,             skill: "تقنية الرنين المسماري",  bio: "ساحرة جريئة تخترق دفاعات الخصم برنين المسامير الملعونة." },

  // ─── نادرة (4★ Rare) ───
  { id: "zoro",     name: "رورونوا زورو",      anime: "ون بيس",         rarity: "نادرة",   element: "ريح",  role: "مهاجم",     hp: 135, atk: 34, def: 21, spd: 28, critRate: 0.18, critDmg: 1.68, signatureWeaponId: "enma_katana",             skill: "أسلوب السيوف الثلاثة",  bio: "سياف طاقم قبعة القش الساعي للقب أعظم سياف في العالم." },
  { id: "killua",   name: "كيلوا زولديك",       anime: "القناص",         rarity: "نادرة",   element: "برق",  role: "قاتل",      hp: 122, atk: 36, def: 18, spd: 36, critRate: 0.22, critDmg: 1.70, signatureWeaponId: "kunai_blade",             skill: "سرعة الإله الصاعقة",    bio: "وريث عائلة الزولديك المتحكم بالكهرباء وسرعة البرق." },
  { id: "mikasa",   name: "ميكاسا أكرمان",      anime: "هجوم العمالقة",  rarity: "نادرة",   element: "ريح",  role: "قاتل",      hp: 128, atk: 35, def: 20, spd: 33, critRate: 0.20, critDmg: 1.65, signatureWeaponId: "steel_katana",            skill: "رقصة النصلين الفولاذية", bio: "مقاتلة استثنائية بمهارة قتالية تفوق مائة جندي." },
  { id: "kakashi",  name: "كاكاشي هاتاكي",     anime: "ناروتو",         rarity: "نادرة",   element: "برق",  role: "داعم",      hp: 130, atk: 33, def: 22, spd: 32, critRate: 0.17, critDmg: 1.62, signatureWeaponId: "kunai_blade",             skill: "رايكيري قاطع البرق",    bio: "النينجا الناسخ الذي أتقن أكثر من ألف تقنية." },
  { id: "rengoku",  name: "كيوجورو رينغوكو",   anime: "قاتل الشياطين",  rarity: "نادرة",   element: "نار",  role: "مهاجم",     hp: 138, atk: 35, def: 20, spd: 29, critRate: 0.17, critDmg: 1.65, signatureWeaponId: "steel_katana",          skill: "التنفس التاسع: رينغوكو", bio: "هاشيرا اللهب صاحب القلب المتقد والإرادة التي لا تنكسر." },
  { id: "sanji",    name: "فينسموك سانجي",     anime: "ون بيس",         rarity: "نادرة",   element: "نار",  role: "قاتل",      hp: 132, atk: 34, def: 21, spd: 34, critRate: 0.19, critDmg: 1.65, signatureWeaponId: null,        skill: "ساق الإيفريت الملتهبة", bio: "طاهي البحر ومقاتل الركلات النارية الخارقة." },
  { id: "giyu",     name: "غيو توميوكا",        anime: "قاتل الشياطين",  rarity: "نادرة",   element: "ماء",  role: "مدافع",     hp: 144, atk: 31, def: 26, spd: 30, critRate: 0.14, critDmg: 1.58, signatureWeaponId: "steel_katana",            skill: "التنفس الحادي عشر: السكون", bio: "هاشيرا الماء الهادئ الذي يصد أعنف الهجمات بهدوء تام." },
  { id: "law",      name: "ترافالغار لاو",      anime: "ون بيس",         rarity: "نادرة",   element: "نور",  role: "داعم",      hp: 134, atk: 34, def: 22, spd: 31, critRate: 0.18, critDmg: 1.64, signatureWeaponId: null,             skill: "غرفة الجراحة: كروم",     bio: "جراح الموت المتحكم بالمجال المكاني واختراق الدفاعات." },
  { id: "todoroki", name: "شوتو تودوروكي",      anime: "أكاديمية بطلي",  rarity: "نادرة",   element: "ماء",  role: "كاسر_دروع", hp: 136, atk: 35, def: 21, spd: 28, critRate: 0.16, critDmg: 1.62, signatureWeaponId: null,          skill: "موجة الجليد واللهب",     bio: "يجمع بين الجليد القارس واللهب المتقد لتجميد وحرق الخصوم." },

  // ─── ملحمية (4★+ Epic) ───
  { id: "levi",     name: "ليفاي أكرمان",      anime: "هجوم العمالقة",  rarity: "ملحمية",  element: "ريح",  role: "قاتل",      hp: 152, atk: 44, def: 25, spd: 44, critRate: 0.26, critDmg: 1.78, signatureWeaponId: "steel_katana",            skill: "دوامة النصل القاتلة",    bio: "أقوى جندي في البشرية بدقة وسرعة لا تُجارى." },
  { id: "itachi",   name: "إيتاتشي أوتشيها",   anime: "ناروتو",         rarity: "ملحمية",  element: "نار",  role: "كاسر_دروع", hp: 148, atk: 46, def: 26, spd: 40, critRate: 0.22, critDmg: 1.75, signatureWeaponId: null,          skill: "أماتيراسوسوسانو",        bio: "عبقري الأوتشيها وصاحب الشارينغان المانغيكيو الخالدة." },
  { id: "sasuke",   name: "ساسكي أوتشيها",     anime: "ناروتو",         rarity: "ملحمية",  element: "برق",  role: "قاتل",      hp: 154, atk: 45, def: 25, spd: 42, critRate: 0.24, critDmg: 1.76, signatureWeaponId: "shadow_blade",            skill: "سهم إندرا الصاعق",       bio: "المبارز الحامل للرينيغان وقوة البرق الأسود." },
  { id: "ichigo",   name: "إيتشيغو كوروساكي",  anime: "بليتش",          rarity: "ملحمية",  element: "ظل",   role: "مهاجم",     hp: 162, atk: 45, def: 24, spd: 43, critRate: 0.23, critDmg: 1.75, signatureWeaponId: "zangetsu_bankai",         skill: "غيتسوغا تينشو النهائية", bio: "شينيغامي يجمع قوى العوالم في نصل أسود خارق." },
  { id: "guts",     name: "غاتس السياف الأسود", anime: "بيرسيرك",       rarity: "ملحمية",  element: "ظل",   role: "كاسر_دروع", hp: 170, atk: 47, def: 26, spd: 35, critRate: 0.21, critDmg: 1.82, signatureWeaponId: "dragonslayer_greatsword", skill: "ضربة قاتل التنانين",     bio: "محارب لا يُقهر يحمل أضخم سيف فولاذي ويواجه المستحيل." },
  { id: "yuta",     name: "يوتا أوكوتسو",       anime: "جوجوتسو كايسن",  rarity: "ملحمية",  element: "نور",  role: "داعم",      hp: 160, atk: 44, def: 27, spd: 39, critRate: 0.20, critDmg: 1.72, signatureWeaponId: "steel_katana",            skill: "نداء ريكا: الحب النقي",  bio: "ساحر من الدرجة الخاصة يمتلك طاقة ملعونة لا تنضب." },
  { id: "escanor",  name: "إسكانور — أسد الكبرياء", anime: "الخطايا السبع", rarity: "ملحمية", element: "نار",  role: "مدافع",     hp: 178, atk: 48, def: 29, spd: 32, critRate: 0.20, critDmg: 1.80, signatureWeaponId: null,          skill: "الشمس القاسية — الظهيرة", bio: "عند الظهيرة يصبح تجسيداً للشمس التي لا يقف أمامها أحد." },
  { id: "toji",     name: "توجي فوشيغورو",      anime: "جوجوتسو كايسن",  rarity: "ملحمية",  element: "ظل",   role: "قاتل",      hp: 156, atk: 47, def: 24, spd: 46, critRate: 0.27, critDmg: 1.82, signatureWeaponId: null,             skill: "الرمح المقلوب للسماء",   bio: "قاتل السحرة ذو القيد السماوي والسرعة المرعبة." },

  // ─── أسطورية (5★ Legendary) ───
  { id: "gojo",      name: "ساتورو غوجو",             anime: "جوجوتسو كايسن", rarity: "أسطورية", element: "نور", role: "مهاجم",     hp: 185, atk: 56, def: 34, spd: 52, critRate: 0.28, critDmg: 1.90, signatureWeaponId: "infinity_orb",            skill: "الفراغ البنفسجي اللانهائي", bio: "الأقوى في عصره بعيون الستة وتقنية اللانهاية." },
  { id: "sukuna",    name: "ريومن سوكونا",            anime: "جوجوتسو كايسن", rarity: "أسطورية", element: "نار", role: "كاسر_دروع", hp: 190, atk: 58, def: 32, spd: 50, critRate: 0.27, critDmg: 1.95, signatureWeaponId: null,          skill: "ضريح الحقد المقطّع",       bio: "ملك اللعنات صاحب النصول الخفية والنار الساحقة." },
  { id: "luffy_g5",  name: "مونكي دي لوفي (جير 5)",    anime: "ون بيس",        rarity: "أسطورية", element: "نور", role: "مهاجم",     hp: 196, atk: 55, def: 34, spd: 51, critRate: 0.25, critDmg: 1.88, signatureWeaponId: null,            skill: "قبضة باجرانغ الشمسية",     bio: "محارب التحرر بقدرة إله الشمس نيكا الخيالية." },
  { id: "naruto_bm", name: "ناروتو (وضع باريون)",      anime: "ناروتو",        rarity: "أسطورية", element: "نار", role: "قاتل",      hp: 192, atk: 57, def: 33, spd: 54, critRate: 0.28, critDmg: 1.90, signatureWeaponId: null,          skill: "راسينغان باريون الكونية",  bio: "الهوكاجي السابع في ذروة طاقة الكيوبي المطلقة." },
  { id: "madara",    name: "مادارا أوتشيها (الستة مسارات)", anime: "ناروتو",   rarity: "أسطورية", element: "ظل",  role: "كاسر_دروع", hp: 198, atk: 59, def: 35, spd: 49, critRate: 0.26, critDmg: 1.92, signatureWeaponId: null,            skill: "سقوط النيزك المزدوج",      bio: "شبح الأوتشيها الذي وحّد الرينيغان وقوة الشينوبي المطلقة." },
  { id: "aizen",     name: "سوسكي آيزن (هوغيوكو)",     anime: "بليتش",         rarity: "أسطورية", element: "نور", role: "داعم",      hp: 194, atk: 56, def: 36, spd: 51, critRate: 0.26, critDmg: 1.88, signatureWeaponId: null,         skill: "كيوكا سويغيتسو: الوهم التام", bio: "العقل المدبّر الخالد صاحب التنويم المطلق وقوة الهوغيوكو." },
  { id: "shanks",    name: "شانكس ذو الشعر الأحمر",    anime: "ون بيس",        rarity: "أسطورية", element: "برق", role: "قاتل",      hp: 188, atk: 58, def: 33, spd: 55, critRate: 0.30, critDmg: 1.94, signatureWeaponId: null,             skill: "الانطلاق الإلهي: كاموساري", bio: "أحد الأباطرة الأربعة وصاحب أعتى هاكي ملكي في البحار." },

  // ─── سرية (5★+ Mythic / Secret) ───
  { id: "musashi_prime", name: "مياموتو موساشي الأوحد",    anime: "فاجابوند / موساشي", rarity: "سرية", element: "نور", role: "مهاجم",     hp: 230, atk: 68, def: 42, spd: 62, critRate: 0.34, critDmg: 2.05, signatureWeaponId: "heaven_earth_twin", skill: "أسلوب السماء والأرض المزدوج", bio: "الساموراي الأسطوري الذي لم يُهزم في أي مبارزة طوال حياته." },
  { id: "sung_jinwoo",   name: "سونغ جين-وو (ملك الظلال)", anime: "سولو ليفيلينج",     rarity: "سرية", element: "ظل",  role: "قاتل",      hp: 225, atk: 70, def: 40, spd: 64, critRate: 0.35, critDmg: 2.10, signatureWeaponId: "kasaka_fang",       skill: "انهض — جيش الظلال الأبدي",     bio: "الحاكم المطلق للظلال القادر على قيادة فيالق لا تنتهي." },
]);

// ─── تراتب القوة القصصية (منفصل تماماً عن الندرة! أساس نظام موازنة القتال) ───
// المستوى 1 = مقاتل مبتدئ · 2 = مقاتل ماهر · 3 = نخبة · 4 = قمة عالمه · 5 = قمة عالمية/كوسميكية.
// ملاحظة: النُدرة (عادية/نادرة/ملحمية...) تحدد تكرار السحب فقط، أما القوة القتالية فتحددها القوة القصصية + الدور.
export const STORY_POWER_TIERS = Object.freeze({
  // عادية
  tanjiro: 2, zenitsu: 2, inosuke: 2, deku: 2, yuji: 2, megumi: 2, asta: 3, denji: 2, nezuko: 2, nobara: 2,
  // نادرة
  zoro: 3, killua: 2, mikasa: 2, kakashi: 3, rengoku: 3, sanji: 3, giyu: 3, law: 4, todoroki: 3,
  // ملحمية
  levi: 2, itachi: 4, sasuke: 4, ichigo: 4, guts: 3, yuta: 4, escanor: 4, toji: 4,
  // أسطورية
  gojo: 5, sukuna: 5, luffy_g5: 5, naruto_bm: 5, madara: 5, aizen: 5, shanks: 5,
  // سرية
  musashi_prime: 5, sung_jinwoo: 5,
});

export const POWER_TIER_LABELS = Object.freeze({
  1: "🥉 مبتدئ",
  2: "⚔️ ماهر",
  3: "🗡️ نخبة",
  4: "👑 قمة عالمه",
  5: "🌟 قمة كونية",
});

// خطوط الأساس لكل مستوى قوة قصصية (يتحرك إليها الوضع الأساسي بنسبة MIX)
export const POWER_TIER_BASELINES = Object.freeze({
  1: Object.freeze({ hp: 105, atk: 24, def: 15, spd: 22 }),
  2: Object.freeze({ hp: 118, atk: 29, def: 17, spd: 25 }),
  3: Object.freeze({ hp: 132, atk: 34, def: 20, spd: 29 }),
  4: Object.freeze({ hp: 146, atk: 40, def: 23, spd: 33 }),
  5: Object.freeze({ hp: 160, atk: 46, def: 27, spd: 37 }),
});

// نسبة مزج خط الأساس القصصي مع هوية الشخصية (45% هوية الدور + 55% خط الأساس القصصي)
export const POWER_BALANCE_MIX = 0.55;

export function getStoryPowerTier(charOrId) {
  const id = typeof charOrId === "string" ? charOrId : charOrId?.id;
  const tier = STORY_POWER_TIERS[id];
  return Math.min(5, Math.max(1, Number(tier) || 2));
}

/**
 * ⚖️ الإحصائيات الأساسية المتوازنة لشخصية: تدمج "هوية الشخصية" (دورها وإحصائياتها الأصلية)
 * مع "خط أساس قوتها القصصية" — فتصبح الندرة لا تحدد القوة وحدها،
 * ويبقى للدور (قاتل/مدافع/داعم) أثره في التوزيع.
 */
export function balancedBaseStats(char) {
  const tier = getStoryPowerTier(char);
  const base = POWER_TIER_BASELINES[tier];
  const m = POWER_BALANCE_MIX;
  const clamp = (v, min) => Math.max(min, Math.round(Number(v) || min));
  return {
    hp: clamp((char?.hp || 105) * (1 - m) + base.hp * m, 60),
    atk: clamp((char?.atk || 22) * (1 - m) + base.atk * m, 10),
    def: clamp((char?.def || 14) * (1 - m) + base.def * m, 6),
    spd: clamp((char?.spd || 20) * (1 - m) + base.spd * m, 8),
  };
}

// ─── قائمة "يحتاج مراجعة" — بيانات لا يمكن التحقق منها قطعياً من المصادر (شفافية كاملة) ───
export const GACHA_REVIEW_NEEDED = Object.freeze([
  { id: "nezuko", field: "element", current: "نار", note: "فنّ دم الشيطان لهب وردي — صِفتها بالنار مقبولة لكن تحتاج تأكيداً." },
  { id: "law", field: "signatureWeapon", current: null, note: "سيفه الحقيقي Kikoku غير متوفر في فهرس الأسلحة — أُزيل السلاح الخاطئ حتى تضاف نسخته." },
  { id: "escanor", field: "signatureWeapon", current: null, note: "فأسه Rhitta غير متوفرة في الفهرس — أُزيل السلاح الخاطئ (موراماسا)." },
  { id: "madara", field: "signatureWeapon", current: null, note: "مرشانته Gunbai غير متوفرة في الفهرس — أُزيل النصل الظليل الخاطئ." },
  { id: "shanks", field: "signatureWeapon", current: null, note: "سيفه Gryphon غير متوفر في الفهرس — أُزيل إنما (سيف زورو/أودن) الخاطئ." },
  { id: "aizen", field: "signatureWeapon", current: null, note: "سيفه Kyoka Suigetsu غير متوفر في الفهرس — أُزيل زانقتسو (سيف إيتشيغو) الخاطئ." },
  { id: "sukuna", field: "signatureWeapon", current: null, note: "قصّاته/نصوله الخفية ليست سلاحاً في الفهرس — أُزيل موراماسا الخاطئ." },
  { id: "toji", field: "signatureWeapon", current: null, note: "أدواته الملعونة (سلسلة/رمح السماء) غير متوفرة — أُزيل ناب كاسكا (سلاح سونغ جين-وو) الخاطئ." },
]);

// ─── البنرات الأسبوعية الدورية (Featured Rate-Up Rotation — Genshin / HSR Style) ───
export const FEATURED_BANNER_ROTATION = Object.freeze([
  {
    id: "banner_infinity",
    title: "🌌 نداء اللانهاية البنفسجية",
    featuredCharId: "gojo",
    featuredEpicIds: ["yuta", "toji", "itachi"],
    desc: "فرصة معزّزة 50/50 + ضمان مؤكد للحصول على ساتورو غوجو!",
  },
  {
    id: "banner_shadows",
    title: "🌑 عرش ملك الظلال (انهض!)",
    featuredCharId: "sung_jinwoo",
    featuredEpicIds: ["ichigo", "guts", "toji"],
    desc: "البنر الملكي لسونغ جين-وو مع تعزيز شخصيات الظل!",
  },
  {
    id: "banner_shogun",
    title: "⚔️ السماء والأرض — مياموتو موساشي",
    featuredCharId: "musashi_prime",
    featuredEpicIds: ["levi", "guts", "escanor"],
    desc: "استدعاء أسطورة الساموراي مياموتو موساشي الأوحد!",
  },
  {
    id: "banner_curses",
    title: "🔥 ضريح الملك الملعون",
    featuredCharId: "sukuna",
    featuredEpicIds: ["itachi", "escanor", "sasuke"],
    desc: "لهب اللعنات المطلق — ريومن سوكونا بقاعدة 50/50!",
  },
  {
    id: "banner_sun",
    title: "☀️ طبول التحرر والهاكي الملكي",
    featuredCharId: "luffy_g5",
    featuredEpicIds: ["levi", "ichigo", "yuta"],
    desc: "استدعاء جير 5 ومقاتلي الحرية!",
  },
  {
    id: "banner_legends",
    title: "⚡ صراع الأساطير: مادارا وشانكس",
    featuredCharId: "madara",
    featuredEpicIds: ["sasuke", "itachi", "toji"],
    desc: "القوة القصوى للرينيغان مع ضمان مؤكد!",
  },
]);

export function getCurrentFeaturedBanner(now = Date.now()) {
  const weekIndex = Math.floor(Number(now || Date.now()) / (7 * 24 * 60 * 60 * 1000));
  const banner = FEATURED_BANNER_ROTATION[Math.abs(weekIndex) % FEATURED_BANNER_ROTATION.length];
  const featuredChar = poolById.get(banner.featuredCharId) || CHARACTER_POOL.find((c) => c.rarity === "أسطورية");
  const featuredEpics = banner.featuredEpicIds.map((id) => poolById.get(id)).filter(Boolean);
  return { ...banner, featuredChar, featuredEpics };
}

// ─── نظام القطع الأثرية (Artifacts / Relics — 4 خانات + 5 أطقم شهيرة + 2pc/4pc Set Bonus) ───
export const ARTIFACT_SLOTS = Object.freeze({
  crown:  { key: "crown",  icon: "👑", name: "تاج",   mainStatPool: ["critRate", "critDmg", "atkPct"] },
  armor:  { key: "armor",  icon: "🛡️", name: "درع",   mainStatPool: ["hpPct", "defPct"] },
  ring:   { key: "ring",   icon: "💍", name: "خاتم",  mainStatPool: ["atkPct", "skillDmg", "armorPen"] },
  amulet: { key: "amulet", icon: "🔮", name: "تميمة", mainStatPool: ["spd", "hpPct", "critRate"] },
});

export const ARTIFACT_SETS = Object.freeze({
  shogun_flame: {
    key: "shogun_flame",
    icon: "🔥",
    name: "طقم لهب الشوغون",
    twoPieceDesc: "+15% هجوم (ATK)",
    fourPieceDesc: "+25% ضرر المهارات والانفجار",
    twoPiece: { atkPct: 0.15 },
    fourPiece: { skillDmg: 0.25 },
  },
  thunderflash: {
    key: "thunderflash",
    icon: "⚡",
    name: "طقم وميض البرق",
    twoPieceDesc: "+12% معدل ضربة حرجة",
    fourPieceDesc: "+30% ضرر الضربة الحرجة",
    twoPiece: { critRate: 0.12 },
    fourPiece: { critDmg: 0.30 },
  },
  iron_citadel: {
    key: "iron_citadel",
    icon: "🛡️",
    name: "طقم حصن الساموراي",
    twoPieceDesc: "+18% صحة (HP)",
    fourPieceDesc: "+20% دفاع (DEF) و -10% ضرر متلقى",
    twoPiece: { hpPct: 0.18 },
    fourPiece: { defPct: 0.20, dmgReduction: 0.10 },
  },
  shadow_monarch: {
    key: "shadow_monarch",
    icon: "🌑",
    name: "طقم ملك الظلال",
    twoPieceDesc: "+10% سرعة و +8% هجوم",
    fourPieceDesc: "+12% سرقة حياة و +12% اختراق درع",
    twoPiece: { spdPct: 0.10, atkPct: 0.08 },
    fourPiece: { lifesteal: 0.12, armorPen: 0.12 },
  },
  spirit_spring: {
    key: "spirit_spring",
    icon: "💧",
    name: "طقم نبع الروح",
    twoPieceDesc: "+15% صحة (HP)",
    fourPieceDesc: "تجديد +6% صحة كل جولة في المبارزة",
    twoPiece: { hpPct: 0.15 },
    fourPiece: { regenPct: 0.06 },
  },
});

const ARTIFACT_RARITIES = Object.freeze({
  نادرة:   { key: "نادرة",   badge: "🔵 3★", mult: 1.0, dust: 8,  essence: 1 },
  ملحمية:  { key: "ملحمية",  badge: "🟣 4★", mult: 1.35, dust: 16, essence: 2 },
  أسطورية: { key: "أسطورية", badge: "🟡 5★", mult: 1.75, dust: 32, essence: 4 },
});

const STAT_META = Object.freeze({
  atkPct:   { label: "هجوم %",         base: 0.06, perLv: 0.015, pct: true },
  hpPct:    { label: "صحة %",          base: 0.08, perLv: 0.018, pct: true },
  defPct:   { label: "دفاع %",         base: 0.07, perLv: 0.016, pct: true },
  critRate: { label: "معدل حرجة",      base: 0.04, perLv: 0.008, pct: true },
  critDmg:  { label: "ضرر حرجة",       base: 0.09, perLv: 0.020, pct: true },
  spd:      { label: "سرعة",           base: 4,    perLv: 1.2,   pct: false },
  skillDmg: { label: "ضرر المهارة",    base: 0.06, perLv: 0.014, pct: true },
  armorPen: { label: "اختراق درع",     base: 0.05, perLv: 0.010, pct: true },
});

// ─── التناغم العنصري للفريق (Elemental Resonance — مثل Genshin Impact) ───
export const ELEMENTAL_RESONANCES = Object.freeze({
  نار:  { key: "نار",  icon: "🔥🔥", name: "لهب الشغف (نار مزدوج)",        desc: "+15% هجوم (ATK)",                       bonus: { atkPct: 0.15 } },
  ماء:  { key: "ماء",  icon: "💧💧", name: "مياه السكينة (ماء مزدوج)",      desc: "+18% صحة (HP) و +4% تجديد جولة",        bonus: { hpPct: 0.18, regenPct: 0.04 } },
  برق:  { key: "برق",  icon: "⚡⚡", name: "الجهد العالي (برق مزدوج)",      desc: "+12% معدل حرجة و +10% سرعة",            bonus: { critRate: 0.12, spdPct: 0.10 } },
  ريح:  { key: "ريح",  icon: "🌪️🌪️", name: "الرياح الجامحة (ريح مزدوج)",    desc: "+18% سرعة و +8% ضرر مهارة",             bonus: { spdPct: 0.18, skillDmg: 0.08 } },
  نور:  { key: "نور",  icon: "☀️☀️", name: "عهد النور (نور مزدوج)",         desc: "+12% هجوم/دفاع و +10% اختراق درع",      bonus: { atkPct: 0.12, defPct: 0.12, armorPen: 0.10 } },
  ظل:   { key: "ظل",   icon: "🌑🌑", name: "ميثاق الظلال (ظل مزدوج)",       desc: "+22% ضرر حرجة و +8% سرقة حياة",         bonus: { critDmg: 0.22, lifesteal: 0.08 } },
  متنوع: { key: "متنوع", icon: "🌈",  name: "تناغم العناصر الثلاثة",         desc: "+10% دفاع و +8% هجوم و +5% معدل حرجة",  bonus: { defPct: 0.10, atkPct: 0.08, critRate: 0.05 } },
});

// ─── متجر غبار النجوم (StarDust / Starglitter Exchange — مثل Genshin / HSR) ───
export const STARDUST_SHOP = Object.freeze([
  { index: 1, id: "dust_essence",   name: "🔮 حزمة جوهر التطوير (×5)",   cost: 40,  desc: "5 جوهر تطوير للشخصيات والآثار." },
  { index: 2, id: "dust_spirit",    name: "💎 حزمة حجر الروح (×3)",       cost: 85,  desc: "3 أحجار روح للتطويرات المتقدمة." },
  { index: 3, id: "dust_dragon",    name: "🐉 نواة التنين النادرة (×1)",  cost: 160, desc: "نواة تنين للصحوة والارتقاء الأسطوري." },
  { index: 4, id: "dust_artifact",  name: "👑 صندوق أثر أسطوري 5★ مضمون", cost: 120, desc: "يمنحك قطعة أثرية 5★ أسطورية عشوائية فوراً!" },
  { index: 5, id: "dust_featured",  name: "🌟 سحب مجاني في البنر المميز",  cost: 220, desc: "يمنحك سحبة مجانية في البنر المميز 50/50!" },
]);

const poolById = new Map(CHARACTER_POOL.map((c) => [c.id, c]));
const pendingTrades = new Map();

function ensureMaterials(user) {
  if (!user.materials || typeof user.materials !== "object") {
    user.materials = { essence: 0, spiritStone: 0, dragonCore: 0 };
  }
  user.materials.essence = Math.max(0, Number(user.materials.essence || 0));
  user.materials.spiritStone = Math.max(0, Number(user.materials.spiritStone || 0));
  user.materials.dragonCore = Math.max(0, Number(user.materials.dragonCore || 0));
  return user.materials;
}

function ensureGachaBucket(jid) {
  const user = ensureUserRecord(jid);
  if (!user) return null;
  if (!user.gacha || typeof user.gacha !== "object") {
    user.gacha = {
      characters: [],
      favoriteUid: null,
      teamUids: [],
      artifacts: [],
      equippedArtifacts: { crown: null, armor: null, ring: null, amulet: null },
      lastPullAt: 0,
      totalPulls: 0,
      pityCounter: 0,
      epicPity: 0,
      guaranteedFeatured: false,
      lossStreak5050: 0,
      starDust: 0,
      pullHistory: [],
      lastTrainAt: 0,
      lastGatherAt: 0,
      lastDungeonAt: 0,
    };
    global.db?.touch?.();
  }
  const g = user.gacha;
  if (!Array.isArray(g.characters)) g.characters = [];
  if (!Array.isArray(g.teamUids)) g.teamUids = [];
  if (!Array.isArray(g.artifacts)) g.artifacts = [];
  if (!g.equippedArtifacts || typeof g.equippedArtifacts !== "object") {
    g.equippedArtifacts = { crown: null, armor: null, ring: null, amulet: null };
  }
  if (!Array.isArray(g.pullHistory)) g.pullHistory = [];
  if (g.epicPity === undefined) g.epicPity = 0;
  if (g.guaranteedFeatured === undefined) g.guaranteedFeatured = false;
  if (g.lossStreak5050 === undefined) g.lossStreak5050 = 0;
  if (g.starDust === undefined) g.starDust = 0;
  if (g.lastDungeonAt === undefined) g.lastDungeonAt = 0;
  // 🎫 تذاكر الغاتشا (RPG Overhaul): تُمنح من أكواد الجوائز والفعاليات فقط — لا تُبَاع.
  if (g.pullTickets === undefined) g.pullTickets = 0;
  ensureMaterials(user);
  return { user, gacha: g, materials: user.materials };
}

export function getUserMaterials(jid) {
  const bucket = ensureGachaBucket(jid);
  if (!bucket) return { essence: 0, spiritStone: 0, dragonCore: 0 };
  return { ...bucket.materials };
}

export function grantMaterials(jid, { essence = 0, spiritStone = 0, dragonCore = 0 } = {}) {
  const bucket = ensureGachaBucket(jid);
  if (!bucket) return null;
  bucket.materials.essence += Math.max(0, Math.floor(Number(essence) || 0));
  bucket.materials.spiritStone += Math.max(0, Math.floor(Number(spiritStone) || 0));
  bucket.materials.dragonCore += Math.max(0, Math.floor(Number(dragonCore) || 0));
  global.db?.touch?.();
  return { ...bucket.materials };
}

export function grantStarDust(jid, amount = 0) {
  const bucket = ensureGachaBucket(jid);
  if (!bucket) return 0;
  bucket.gacha.starDust = Math.max(0, Number(bucket.gacha.starDust || 0)) + Math.max(0, Math.floor(Number(amount) || 0));
  global.db?.touch?.();
  return bucket.gacha.starDust;
}

export function charXpNeeded(level = 1) {
  return Math.max(100, Math.floor(Number(level || 1) * 120));
}

export function computeConstellationBonuses(awakening = 0) {
  const c = Math.max(0, Math.min(MAX_AWAKENING, Number(awakening || 0)));
  const agg = {
    level: c,
    code: `C${c}`,
    atkPct: 0,
    hpPct: 0,
    defPct: 0,
    spdPct: 0,
    critRate: 0,
    critDmg: 0,
    skillDmg: 0,
    armorPen: 0,
    energyBonus: 0,
    unlocked: [],
  };
  for (const node of CONSTELLATION_BONUSES) {
    if (c < node.level) break;
    agg.unlocked.push(node);
    if (node.allPct) {
      agg.atkPct += node.allPct;
      agg.hpPct += node.allPct;
      agg.defPct += node.allPct;
      agg.spdPct += node.allPct;
    }
    if (node.atkPct) agg.atkPct += node.atkPct;
    if (node.hpPct) agg.hpPct += node.hpPct;
    if (node.defPct) agg.defPct += node.defPct;
    if (node.spdPct) agg.spdPct += node.spdPct;
    if (node.critRate) agg.critRate += node.critRate;
    if (node.critDmg) agg.critDmg += node.critDmg;
    if (node.skillDmg) agg.skillDmg += node.skillDmg;
    if (node.armorPen) agg.armorPen += node.armorPen;
    if (node.energyBonus) agg.energyBonus += node.energyBonus;
  }
  return agg;
}

export function computeCharacterStats(instance) {
  const isCustomStarter = Boolean(instance?.isReceptionStarter) || !poolById.has(instance?.id);
  const tpl = isCustomStarter
    ? {
        id: instance?.id || "starter",
        name: instance?.name || "محارب أنمي",
        anime: instance?.anime || "عالم الأنمي",
        rarity: instance?.rarity || "عادية",
        element: instance?.element || "ريح",
        role: instance?.role || "مهاجم",
        hp: 108,
        atk: 24,
        def: 15,
        spd: 21,
        critRate: 0.12,
        critDmg: 1.5,
        signatureWeaponId: "steel_katana",
        skill: instance?.skill || "ضربة المحارب الخاصة",
        bio: instance?.bio || "شخصية البداية المرتبطة بلقبك الرسمي في الاستقبال.",
      }
    : poolById.get(instance.id);

  const level = Math.max(1, Math.min(MAX_CHAR_LEVEL, Number(instance?.level || 1)));
  const awakening = Math.max(0, Math.min(MAX_AWAKENING, Number(instance?.awakening || 0)));
  const charXp = Math.max(0, Number(instance?.charXp || 0));
  const nextCharXp = charXpNeeded(level);
  const evolution = getEvolutionStage(level);
  const rarityMeta = RARITIES[tpl.rarity] || RARITIES["عادية"];
  const roleMeta = COMBAT_ROLES[tpl.role] || COMBAT_ROLES["مهاجم"];
  const constellation = computeConstellationBonuses(awakening);

  const baseSpd = Number(tpl.spd || rarityMeta.baseSpd || 20) + (ELEMENT_SPD_BONUS[tpl.element] || 0);
  const levelScale = 1 + (level - 1) * 0.12;
  const awakeningMult = 1 + awakening * 0.06;
  const totalScale = levelScale * evolution.mult * awakeningMult;

  const hp = Math.round(tpl.hp * totalScale * (1 + constellation.hpPct));
  const atk = Math.round(tpl.atk * totalScale * (1 + constellation.atkPct));
  const def = Math.round(tpl.def * totalScale * (1 + constellation.defPct));
  const spd = Math.round(
    baseSpd * (1 + (level - 1) * 0.08) * evolution.mult * (1 + awakening * 0.04) * (1 + constellation.spdPct)
  );
  const critRate = Math.min(0.85, Number(((tpl.critRate || 0.12) + constellation.critRate).toFixed(3)));
  const critDmg = Number(((tpl.critDmg || 1.5) + constellation.critDmg).toFixed(2));
  const power = Math.round(hp * 0.6 + atk * 3.2 + def * 2.2 + spd * 1.4 + critRate * 180 + (critDmg - 1.5) * 120);

  return {
    ...tpl,
    uid: instance?.uid || tpl.id,
    isReceptionStarter: Boolean(instance?.isReceptionStarter),
    level,
    awakening,
    constellationLevel: constellation.code,
    constellation,
    charXp,
    nextCharXp,
    evolution,
    roleMeta,
    hp,
    atk,
    def,
    spd,
    critRate,
    critDmg,
    skillDmgBonus: constellation.skillDmg,
    armorPen: constellation.armorPen,
    energyBonus: constellation.energyBonus,
    power,
    rarityMeta,
    upgradeCost: level >= MAX_CHAR_LEVEL ? 0 : level * 220,
    sellValue: instance?.isReceptionStarter
      ? 0
      : Math.round(rarityMeta.sellBase + (level - 1) * 90 + awakening * 150),
  };
}

function applyCharacterXpGain(instance, amount) {
  let xp = Math.max(0, Number(instance.charXp || 0)) + Math.max(0, Math.floor(Number(amount) || 0));
  let lv = Math.max(1, Math.min(MAX_CHAR_LEVEL, Number(instance.level || 1)));
  let levelsGained = 0;
  while (lv < MAX_CHAR_LEVEL && xp >= charXpNeeded(lv)) {
    xp -= charXpNeeded(lv);
    lv += 1;
    levelsGained += 1;
  }
  if (lv >= MAX_CHAR_LEVEL) xp = 0;
  instance.level = lv;
  instance.charXp = xp;
  return { levelsGained, newLevel: lv };
}

/**
 * محرك الاحتمالات والقدر — SHUKUMEI (宿命) (Soft Pity + Hard Pity + 10-Pull Epic Pity).
 */
function rollRarityForTier(tier, { legendPity = 0, epicPity = 0, forceMinEpic = false } = {}) {
  // 1) Hard Pity 5★/أسطورية+ عند 30 سحبة (البوابات المؤهلة فقط)
  if (tier.pityEligible && legendPity >= LEGEND_PITY_HARD - 1) {
    const secretShare = tier.weights["سرية"] ? Math.min(25, tier.weights["سرية"] * 4) : 0;
    return Math.random() * 100 < secretShare ? "سرية" : "أسطورية";
  }

  // 2) Soft Pity 5★/أسطورية+ من السحبة 20 حتى 29 (+6% إضافية لكل سحبة!)
  if (tier.pityEligible && legendPity >= LEGEND_PITY_SOFT - 1) {
    const stepsIntoSoft = legendPity - (LEGEND_PITY_SOFT - 2); // 1..10
    const baseHigh = (tier.weights["أسطورية"] || 0) + (tier.weights["سرية"] || 0);
    const boostedChance = Math.min(95, baseHigh + stepsIntoSoft * 6);
    if (Math.random() * 100 < boostedChance) {
      const secretRatio = tier.weights["سرية"] ? (tier.weights["سرية"] / Math.max(1, baseHigh)) : 0;
      return Math.random() < secretRatio ? "سرية" : "أسطورية";
    }
  }

  // 3) قدر 4★+/ملحمي كل 10 سحبات أو في السحب العشري
  if (forceMinEpic || (tier.pityEligible && epicPity >= EPIC_PITY_HARD - 1)) {
    const epicOrHigher = Object.entries(tier.weights).filter(([k]) => ["ملحمية", "أسطورية", "سرية"].includes(k));
    if (epicOrHigher.length) {
      const total = epicOrHigher.reduce((s, [, w]) => s + w, 0);
      let roll = Math.random() * total;
      for (const [k, w] of epicOrHigher) {
        roll -= w;
        if (roll <= 0) return k;
      }
      return epicOrHigher[0][0];
    }
    if (tier.weights["نادرة"]) return "نادرة";
  }

  // 4) السحب القياسي الموزون
  const entries = Object.entries(tier.weights);
  const totalWeight = entries.reduce((s, [, w]) => s + w, 0);
  let roll = Math.random() * totalWeight;
  for (const [key, w] of entries) {
    roll -= w;
    if (roll <= 0) return key;
  }
  return entries[0]?.[0] || "عادية";
}

function pickCharacterForRoll({ tier, rarity, gacha, now, forceCharId = null, force5050Outcome = null }) {
  if (forceCharId && poolById.has(forceCharId)) {
    return { picked: poolById.get(forceCharId), bannerResult: null };
  }

  // قاعدة البنر المميز (50/50 + Guaranteed + Capturing Radiance + 4★ Rate-Up!)
  if (tier.featuredRateUp) {
    const banner = getCurrentFeaturedBanner(now);
    const featured = banner.featuredChar;

    if (rarity === "أسطورية" || rarity === "سرية") {
      if (gacha.guaranteedFeatured && featured) {
        gacha.guaranteedFeatured = false;
        gacha.lossStreak5050 = 0;
        return { picked: featured, bannerResult: "guaranteed_featured" };
      }

      const wonDirect = force5050Outcome !== null ? Boolean(force5050Outcome) : Math.random() < 0.5;
      if (wonDirect && featured) {
        gacha.guaranteedFeatured = false;
        gacha.lossStreak5050 = 0;
        return { picked: featured, bannerResult: "won_5050" };
      }

      // Capturing Radiance (إشعاع القدر — مثل Genshin 5.0): ينقذ اللاعب بعد خسارتين متتاليتين لـ 50/50!
      const radianceTriggered =
        force5050Outcome === null && Number(gacha.lossStreak5050 || 0) >= 2 && Math.random() < 0.5;
      if (radianceTriggered && featured) {
        gacha.guaranteedFeatured = false;
        gacha.lossStreak5050 = 0;
        return { picked: featured, bannerResult: "capturing_radiance" };
      }

      // خسارة الـ 50/50 -> شخصية أسطورية قياسية + تفعيل الضمان 100% للمرة القادمة!
      gacha.guaranteedFeatured = true;
      gacha.lossStreak5050 = Number(gacha.lossStreak5050 || 0) + 1;
      const standardPool = CHARACTER_POOL.filter(
        (c) => (c.rarity === "أسطورية" || c.rarity === "سرية") && c.id !== featured?.id
      );
      const standardPicked = standardPool[Math.floor(Math.random() * standardPool.length)] || featured || CHARACTER_POOL[0];
      return { picked: standardPicked, bannerResult: "lost_5050_guaranteed_next" };
    }

    if (rarity === "ملحمية" && banner.featuredEpics.length && Math.random() < 0.5) {
      const epicPicked = banner.featuredEpics[Math.floor(Math.random() * banner.featuredEpics.length)];
      return { picked: epicPicked, bannerResult: "rateup_epic" };
    }
  }

  const candidates = CHARACTER_POOL.filter((c) => c.rarity === rarity);
  const picked = candidates[Math.floor(Math.random() * candidates.length)] || CHARACTER_POOL[0];
  return { picked, bannerResult: null };
}

function executeSingleRollInBucket({ jid, user, gacha, materials, tier, costPerPull, now, forceCharId = null, forceMinEpic = false, force5050Outcome = null }) {
  const pityBefore = Number(gacha.pityCounter || 0);
  const epicPityBefore = Number(gacha.epicPity || 0);
  const rarity = forceCharId && poolById.has(forceCharId)
    ? poolById.get(forceCharId).rarity
    : rollRarityForTier(tier, { legendPity: pityBefore, epicPity: epicPityBefore, forceMinEpic });

  const { picked, bannerResult } = pickCharacterForRoll({
    tier,
    rarity,
    gacha,
    now,
    forceCharId,
    force5050Outcome,
  });

  const isHighRarity = picked.rarity === "أسطورية" || picked.rarity === "سرية";
  const isEpicOrHigher = picked.rarity === "ملحمية" || isHighRarity;
  const hitSoftPity = tier.pityEligible && isHighRarity && pityBefore >= LEGEND_PITY_SOFT - 1 && pityBefore < LEGEND_PITY_HARD - 1;
  const hitHardPity = tier.pityEligible && isHighRarity && pityBefore >= LEGEND_PITY_HARD - 1;

  gacha.totalPulls = (Number(gacha.totalPulls) || 0) + 1;
  if (tier.pityEligible) {
    gacha.pityCounter = isHighRarity ? 0 : pityBefore + 1;
    gacha.epicPity = isEpicOrHigher ? 0 : epicPityBefore + 1;
  }

  const rarityInfo = RARITIES[picked.rarity] || RARITIES["عادية"];
  const dustGain = rarityInfo.dust || 5;
  gacha.starDust = Number(gacha.starDust || 0) + dustGain;

  const existingIdx = gacha.characters.findIndex((c) => !c.isReceptionStarter && c.id === picked.id);

  // تسجيل في سجل السحبات (Wish History)
  gacha.pullHistory.push({
    charId: picked.id,
    name: picked.name,
    rarity: picked.rarity,
    tier: tier.key,
    pityAtPull: pityBefore + 1,
    bannerResult,
    isDuplicate: existingIdx >= 0,
    at: now,
  });
  if (gacha.pullHistory.length > 30) {
    gacha.pullHistory.splice(0, gacha.pullHistory.length - 30);
  }

  // ── النسخ المكررة تتحول إلى برج (Constellation C1..C6) + خبرة + مواد + غبار نجوم + استرداد كوكيز ──
  if (existingIdx >= 0) {
    const existing = gacha.characters[existingIdx];
    const currentAwakening = Number(existing.awakening || 0);
    const maxAwakened = currentAwakening >= MAX_AWAKENING;
    let constellationUnlocked = null;
    if (!maxAwakened) {
      existing.awakening = currentAwakening + 1;
      constellationUnlocked = CONSTELLATION_BONUSES.find((n) => n.level === existing.awakening) || null;
    }

    const xpByRarity = { عادية: 70, نادرة: 110, ملحمية: 160, أسطورية: 240, سرية: 350 };
    const xpGained = xpByRarity[picked.rarity] || 70;
    const xpRes = applyCharacterXpGain(existing, xpGained);

    const matGain = {
      essence: picked.rarity === "عادية" ? 2 : picked.rarity === "نادرة" ? 3 : 4,
      spiritStone: ["ملحمية", "أسطورية", "سرية"].includes(picked.rarity) ? 2 : 0,
      dragonCore: ["أسطورية", "سرية"].includes(picked.rarity) ? 1 : 0,
    };
    materials.essence += matGain.essence;
    materials.spiritStone += matGain.spiritStone;
    materials.dragonCore += matGain.dragonCore;

    const bonusDust = maxAwakened ? dustGain * 2 : dustGain;
    gacha.starDust += bonusDust;

    const refundRate = maxAwakened ? 0.45 : 0.25;
    const refundCookies = Math.round(costPerPull * refundRate);
    user.cookies = (Number(user.cookies) || 0) + refundCookies;

    return {
      character: existing,
      stats: computeCharacterStats(existing),
      isNew: false,
      isDuplicate: true,
      bannerResult,
      hitSoftPity,
      hitHardPity,
      starDustGained: dustGain + bonusDust,
      duplicateReward: {
        awakening: existing.awakening || 0,
        constellationCode: `C${existing.awakening || 0}`,
        constellationUnlocked,
        maxAwakened,
        xpGained,
        levelsGained: xpRes.levelsGained,
        materials: matGain,
        refundCookies,
        starDustBonus: bonusDust,
      },
      index: existingIdx + 1,
    };
  }

  const uid = `ch_${crypto.randomBytes(4).toString("hex")}`;
  const instance = {
    uid,
    id: picked.id,
    name: picked.name,
    anime: picked.anime,
    rarity: picked.rarity,
    element: picked.element,
    level: 1,
    awakening: 0,
    charXp: 0,
    obtainedAt: now,
  };

  gacha.characters.push(instance);
  if (!gacha.favoriteUid) gacha.favoriteUid = uid;
  if (!gacha.teamUids.length) gacha.teamUids = [uid];

  if (gacha.characters.length >= 5) unlockAchievement(jid, "gacha_collector");
  if (isHighRarity) unlockAchievement(jid, "gacha_legend");

  return {
    character: instance,
    stats: computeCharacterStats(instance),
    isNew: true,
    isDuplicate: false,
    bannerResult,
    hitSoftPity,
    hitHardPity,
    starDustGained: dustGain,
    index: gacha.characters.length,
  };
}

function findOwnedCharacter(gacha, selector) {
  const raw = String(selector || "").trim();
  if (!raw) return null;
  const num = Number(raw.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
  if (Number.isInteger(num) && num >= 1 && num <= gacha.characters.length) {
    return { index: num - 1, char: gacha.characters[num - 1] };
  }
  const lower = normalizeArabic(raw);
  const idx = gacha.characters.findIndex(
    (c) => c.uid === raw || c.id === lower || normalizeArabic(String(c.name || "")).includes(lower)
  );
  return idx >= 0 ? { index: idx, char: gacha.characters[idx] } : null;
}

export function isCharacterInPendingTrade(jid, uid, now = Date.now()) {
  cleanupExpiredTrades(now);
  for (const trade of pendingTrades.values()) {
    if ((trade.fromJid === jid && trade.fromCharUid === uid) || (trade.toJid === jid && trade.toCharUid === uid)) {
      return true;
    }
  }
  return false;
}

export function grantReceptionCharacter(jid, { nickname = "", animeTitle = "", fullName = "", now = Date.now() } = {}) {
  const cleanNick = String(nickname || fullName || "").trim();
  if (!jid || !cleanNick) return { ok: false, skipped: true };

  const bucket = ensureGachaBucket(jid);
  if (!bucket) return { ok: false };
  const { user, gacha } = bucket;

  const existingStarter = gacha.characters.find((c) => c.isReceptionStarter);
  if (existingStarter) {
    existingStarter.name = cleanNick;
    if (animeTitle) existingStarter.anime = String(animeTitle).slice(0, 40);
    global.db?.touch?.();
    return { ok: true, updated: true, character: existingStarter, stats: computeCharacterStats(existingStarter) };
  }

  const elements = ["نار", "ماء", "برق", "ريح", "ظل", "نور"];
  const hash = [...cleanNick].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const element = elements[hash % elements.length];

  const uid = `rec_${crypto.randomBytes(4).toString("hex")}`;
  const instance = {
    uid,
    id: `starter_${uid}`,
    name: cleanNick,
    anime: String(animeTitle || "لقب الاستقبال الرسمي").slice(0, 40),
    rarity: "عادية",
    element,
    skill: `تقنية ${cleanNick} الحاسمة`,
    bio: `شخصية البداية المرتبطة بلقبك الرسمي في الاستقبال (${cleanNick}).`,
    level: 1,
    awakening: 0,
    charXp: 0,
    isReceptionStarter: true,
    obtainedAt: now,
  };

  gacha.characters.unshift(instance);
  if (!gacha.favoriteUid) gacha.favoriteUid = uid;
  if (!gacha.teamUids.length) gacha.teamUids = [uid];
  user.samurai.registered = true;
  if (!user.name) user.name = cleanNick;
  unlockAchievement(jid, "first_oath");
  global.db?.touch?.();

  return { ok: true, granted: true, character: instance, stats: computeCharacterStats(instance) };
}

export async function pullCharacter(
  jid,
  { tier: tierInput = "برونزي", now = Date.now(), free = false, forceCharId = null, force5050Outcome = null, useTicket = false } = {}
) {
  const tier = typeof tierInput === "string" ? resolveGachaTier(tierInput) : tierInput;
  if (!tier) {
    return {
      ok: false,
      error: "❌ بوابة السحب غير معروفة.\nالبوابات المتاحة: *برونزي (500)* · *فضي (1500)* · *مميز (3000)* · *ذهبي (3500)* · *اسطوري (8000)*.\nلعرض التفاصيل اكتب: *.بوابات_السحب*",
    };
  }

  const { locked, result } = await withLock(`gacha:pull:${jid}`, () => {
    const bucket = ensureGachaBucket(jid);
    if (!bucket) return { ok: false, error: "تعذّر تحديد حسابك." };
    const { user, gacha, materials } = bucket;

    if (gacha.characters.length >= MAX_COLLECTION_SIZE) {
      return { ok: false, error: `وصلت مجموعتك للحد الأقصى (${MAX_COLLECTION_SIZE}). بع بعض الشخصيات عبر *.بيع_شخصية* أولاً.` };
    }

    const rank = syncUserRank(user);
    if (!free && rank.level < tier.minLevel) {
      return {
        ok: false,
        levelLocked: true,
        error: `🔒 *${tier.label}* تتطلب مستوى الساموراي *Lv.${tier.minLevel}* فأعلى (مستواك الحالي: Lv.${rank.level}).\nجرّب بوابة أقل مثل *.سحب برونزي* أو ارفع مستواك بالمهام والمبارزات!`,
      };
    }

    const lastPull = Number(gacha.lastPullAt || 0);
    const waitMs = lastPull + PULL_COOLDOWN_MS - now;
    if (!free && waitMs > 0) {
      return {
        ok: false,
        cooldown: true,
        remainingMs: waitMs,
        error: `⏳ انتظر *${Math.ceil(waitMs / 1000)}* ثوانٍ قبل السحب التالي لمنع الاستغلال.`,
      };
    }

    // 🎫 تذاكر الغاتشا (RPG Overhaul): التذكرة تتجاوز *الكلفة فقط* — لا الكولداون.
    const ticketAvailable = !free && useTicket && (gacha.pullTickets || 0) > 0;
    if (!free && useTicket && !ticketAvailable) {
      return {
        ok: false,
        error: `🎫 لا تملك تذاكر سحب!\nتُمنح التذاكر من أكواد الجوائز والفعاليات فقط.`,
      };
    }

    const cost = free || ticketAvailable ? 0 : tier.cost;
    const balance = Number(user.cookies || 0);
    if (balance < cost) {
      return {
        ok: false,
        error: `🍪 رصيدك غير كافٍ لبوابة *${tier.label}*!\nالتكلفة: *${cost}* كوكيز · رصيدك الحالي: *${balance}* كوكيز.\n💡 اجمع الكوكيز من *.يومي* · *.مهامي* · *.مبارزة* · *.سؤال* · *.حرب_العشائر*.`,
      };
    }

    user.cookies = balance - cost;
    if (ticketAvailable) gacha.pullTickets = (gacha.pullTickets || 0) - 1;
    if (!free) gacha.lastPullAt = now;

    const roll = executeSingleRollInBucket({
      jid,
      user,
      gacha,
      materials,
      tier,
      costPerPull: cost,
      now,
      forceCharId,
      force5050Outcome,
    });

    global.db?.touch?.();
    try { global.db?.flushSync?.(); } catch {}

    return {
      ok: true,
      tier,
      cost,
      usedTicket: ticketAvailable,
      remainingTickets: gacha.pullTickets || 0,
      ...roll,
      pityCounter: gacha.pityCounter,
      epicPity: gacha.epicPity,
      guaranteedFeatured: Boolean(gacha.guaranteedFeatured),
      totalStarDust: gacha.starDust,
      remainingCookies: user.cookies || 0,
    };
  });

  if (locked) return { ok: false, error: "⏳ جاري تنفيذ سحبك السابق، انتظر لحظة." };
  return result;
}

/** 🎫 عرض رصيد تذاكر السحب للمستخدم. */
export function getGachaTickets(jid) {
  const bucket = ensureGachaBucket(jid);
  if (!bucket) return 0;
  return bucket.gacha.pullTickets || 0;
}

/** 🎫 منح تذاكر سحب (لأكواد الجوائز والفعاليات فقط — داخل قفل المستدعي). */
export function grantGachaTickets(jid, amount, { maxTickets = 500 } = {}) {
  const amt = Math.floor(Number(amount) || 0);
  if (amt <= 0) return { ok: false, error: "المبلغ يجب أن يكون موجباً." };
  const bucket = ensureGachaBucket(jid);
  if (!bucket) return { ok: false, error: "تعذّر تحديد حسابك." };
  const gacha = bucket.gacha;
  const before = gacha.pullTickets || 0;
  gacha.pullTickets = Math.min(maxTickets, before + amt);
  global.db?.touch?.();
  return { ok: true, granted: gacha.pullTickets - before, total: gacha.pullTickets };
}

/**
 * السحب العشري (10x Multi-Pull — خصم 10% + ضمان ندرة عالية مثل Genshin / Honkai: Star Rail).
 */
export async function pullMultiCharacters(
  jid,
  { tier: tierInput = "مميز", count = MULTI_PULL_COUNT, now = Date.now(), free = false } = {}
) {
  const tier = typeof tierInput === "string" ? resolveGachaTier(tierInput) : tierInput;
  if (!tier) {
    return {
      ok: false,
      error: "❌ بوابة السحب غير معروفة.\nمثال: *.سحب_عشري مميز* أو *.سحب_عشري ذهبي* أو *.سحب_عشري برونزي*.",
    };
  }
  const pullsCount = Math.max(2, Math.min(10, Number(count || MULTI_PULL_COUNT)));

  const { locked, result } = await withLock(`gacha:pull:${jid}`, () => {
    const bucket = ensureGachaBucket(jid);
    if (!bucket) return { ok: false, error: "تعذّر تحديد حسابك." };
    const { user, gacha, materials } = bucket;

    if (gacha.characters.length + pullsCount > MAX_COLLECTION_SIZE) {
      return { ok: false, error: `مساحة مجموعتك غير كافية لـ ${pullsCount} سحبات (الحد الأقصى ${MAX_COLLECTION_SIZE}).` };
    }

    const rank = syncUserRank(user);
    if (!free && rank.level < tier.minLevel) {
      return {
        ok: false,
        levelLocked: true,
        error: `🔒 *${tier.label}* تتطلب مستوى الساموراي *Lv.${tier.minLevel}* فأعلى (مستواك الحالي: Lv.${rank.level}).`,
      };
    }

    const lastPull = Number(gacha.lastPullAt || 0);
    const waitMs = lastPull + PULL_COOLDOWN_MS - now;
    if (!free && waitMs > 0) {
      return {
        ok: false,
        cooldown: true,
        remainingMs: waitMs,
        error: `⏳ انتظر *${Math.ceil(waitMs / 1000)}* ثوانٍ قبل السحب العشري التالي.`,
      };
    }

    const totalCost = free ? 0 : Math.round(tier.cost * pullsCount * MULTI_PULL_DISCOUNT);
    const costPerPull = Math.round(totalCost / pullsCount);
    const balance = Number(user.cookies || 0);
    if (balance < totalCost) {
      return {
        ok: false,
        error: `🍪 رصيدك غير كافٍ للسحب العشري (*${tier.label}*)!\nالتكلفة بخصم 10%: *${totalCost}* كوكيز · رصيدك: *${balance}* كوكيز.`,
      };
    }

    user.cookies = balance - totalCost;
    if (!free) gacha.lastPullAt = now;

    const results = [];
    let gotEpicOrHigher = false;
    let totalRefund = 0;
    let totalDustGained = 0;

    for (let i = 0; i < pullsCount; i++) {
      const isLastAndNoEpic = i === pullsCount - 1 && !gotEpicOrHigher;
      const roll = executeSingleRollInBucket({
        jid,
        user,
        gacha,
        materials,
        tier,
        costPerPull,
        now: now + i,
        forceMinEpic: isLastAndNoEpic,
      });
      if (["ملحمية", "أسطورية", "سرية"].includes(roll.stats.rarity)) gotEpicOrHigher = true;
      totalRefund += Number(roll.duplicateReward?.refundCookies || 0);
      totalDustGained += Number(roll.starDustGained || 0);
      results.push(roll);
    }

    global.db?.touch?.();
    try { global.db?.flushSync?.(); } catch {}

    const bestRoll = [...results].sort(
      (a, b) => (b.stats.rarityMeta.rank - a.stats.rarityMeta.rank) || (b.stats.power - a.stats.power)
    )[0];

    return {
      ok: true,
      tier,
      pullsCount,
      totalCost,
      totalRefund,
      totalDustGained,
      results,
      bestRoll,
      pityCounter: gacha.pityCounter,
      epicPity: gacha.epicPity,
      guaranteedFeatured: Boolean(gacha.guaranteedFeatured),
      totalStarDust: gacha.starDust,
      remainingCookies: user.cookies || 0,
    };
  });

  if (locked) return { ok: false, error: "⏳ جاري تنفيذ سحبك السابق، انتظر لحظة." };
  return result;
}

export function getPityStatus(jid, now = Date.now()) {
  const bucket = ensureGachaBucket(jid);
  if (!bucket) return null;
  const { gacha } = bucket;
  const banner = getCurrentFeaturedBanner(now);
  const pity = Number(gacha.pityCounter || 0);
  return {
    totalPulls: Number(gacha.totalPulls || 0),
    legendPity: pity,
    legendHardPity: LEGEND_PITY_HARD,
    legendSoftPity: LEGEND_PITY_SOFT,
    inSoftPity: pity >= LEGEND_PITY_SOFT - 1,
    pullsUntilHardPity: Math.max(0, LEGEND_PITY_HARD - pity),
    epicPity: Number(gacha.epicPity || 0),
    epicHardPity: EPIC_PITY_HARD,
    guaranteedFeatured: Boolean(gacha.guaranteedFeatured),
    lossStreak5050: Number(gacha.lossStreak5050 || 0),
    radianceReady: Number(gacha.lossStreak5050 || 0) >= 2,
    starDust: Number(gacha.starDust || 0),
    banner,
  };
}

export function getPullHistory(jid, limit = 15) {
  const bucket = ensureGachaBucket(jid);
  if (!bucket) return [];
  return [...bucket.gacha.pullHistory].slice(-Math.max(1, limit)).reverse();
}

// ─── نظام الفريق القتالي (3 شخصيات + التناغم العنصري Elemental Resonance) ───
export function setPlayerTeam(jid, selectors = []) {
  const bucket = ensureGachaBucket(jid);
  if (!bucket) return { ok: false, error: "تعذّر العثور على حسابك." };
  const { gacha } = bucket;
  if (!gacha.characters.length) {
    return { ok: false, error: "🎴 لا تملك أي شخصيات بعد! اسحب أولاً عبر *.سحب شخصية*." };
  }

  const chosenUids = [];
  for (const sel of (selectors || []).slice(0, 3)) {
    const found = findOwnedCharacter(gacha, sel);
    if (!found) {
      return { ok: false, error: `❌ لم يتم العثور على الشخصية «${sel}» في مجموعتك (*.شخصياتي*).` };
    }
    if (chosenUids.includes(found.char.uid)) {
      return { ok: false, error: "⚠️ لا يمكنك وضع نفس الشخصية مرتين في نفس الفريق!" };
    }
    chosenUids.push(found.char.uid);
  }

  if (!chosenUids.length) {
    return { ok: false, error: "📌 اكتب أرقام 1 إلى 3 شخصيات من *.شخصياتي*. مثال: *.تشكيل_فريق 1 2 3*" };
  }

  gacha.teamUids = chosenUids;
  gacha.favoriteUid = chosenUids[0]; // القائد يصبح الشخصية النشطة في القتال
  global.db?.touch?.();
  try { global.db?.flushSync?.(); } catch {}
  return { ok: true, team: getPlayerTeam(jid) };
}

export function getPlayerTeam(jid) {
  const bucket = ensureGachaBucket(jid);
  if (!bucket) return { members: [], leader: null, resonance: null, supportBonuses: { hp: 0, atk: 0, def: 0 } };
  const { gacha } = bucket;
  const col = getCollection(jid);

  let teamMembers = (gacha.teamUids || [])
    .map((uid) => col.characters.find((c) => c.uid === uid))
    .filter(Boolean);

  if (!teamMembers.length && col.characters.length) {
    const fav = col.characters.find((c) => c.isFavorite) || [...col.characters].sort((a, b) => b.power - a.power)[0];
    if (fav) teamMembers = [fav];
  }

  // حساب التناغم العنصري (Elemental Resonance)
  const elemCounts = {};
  for (const m of teamMembers) {
    elemCounts[m.element] = (elemCounts[m.element] || 0) + 1;
  }
  let resonance = null;
  for (const [el, cnt] of Object.entries(elemCounts)) {
    if (cnt >= 2 && ELEMENTAL_RESONANCES[el]) {
      resonance = ELEMENTAL_RESONANCES[el];
      break;
    }
  }
  if (!resonance && teamMembers.length === 3 && Object.keys(elemCounts).length === 3) {
    resonance = ELEMENTAL_RESONANCES["متنوع"];
  }

  // دعم الشخصيتين المساندتين (+15% من إحصائياتهما الأساسية للقائد)
  const supports = teamMembers.slice(1);
  const supportBonuses = {
    hp: Math.round(supports.reduce((s, c) => s + c.hp * 0.15, 0)),
    atk: Math.round(supports.reduce((s, c) => s + c.atk * 0.15, 0)),
    def: Math.round(supports.reduce((s, c) => s + c.def * 0.15, 0)),
    spd: Math.round(supports.reduce((s, c) => s + c.spd * 0.08, 0)),
  };

  return {
    members: teamMembers,
    leader: teamMembers[0] || null,
    supports,
    resonance,
    supportBonuses,
    totalTeamPower: teamMembers.reduce((s, c) => s + c.power, 0),
  };
}

// ─── نظام القطع الأثرية والزنزانة (Artifacts / Domains — Genshin & Solo Leveling) ───
function generateArtifact({ forcedRarity = null, now = Date.now() } = {}) {
  const slotKeys = Object.keys(ARTIFACT_SLOTS);
  const setKeys = Object.keys(ARTIFACT_SETS);
  const slotKey = slotKeys[Math.floor(Math.random() * slotKeys.length)];
  const setKey = setKeys[Math.floor(Math.random() * setKeys.length)];

  let rarity = forcedRarity;
  if (!rarity) {
    const r = Math.random() * 100;
    rarity = r < 18 ? "أسطورية" : r < 58 ? "ملحمية" : "نادرة";
  }

  const slotMeta = ARTIFACT_SLOTS[slotKey];
  const mainStat = slotMeta.mainStatPool[Math.floor(Math.random() * slotMeta.mainStatPool.length)];
  const allSubPool = Object.keys(STAT_META).filter((k) => k !== mainStat);
  const subCount = rarity === "أسطورية" ? 2 : 1;
  const subStats = [];
  for (let i = 0; i < subCount && allSubPool.length; i++) {
    const idx = Math.floor(Math.random() * allSubPool.length);
    const [subKey] = allSubPool.splice(idx, 1);
    const meta = STAT_META[subKey];
    const mult = ARTIFACT_RARITIES[rarity]?.mult || 1;
    const val = meta.pct
      ? Number((meta.base * 0.45 * mult).toFixed(3))
      : Math.max(1, Math.round(meta.base * 0.5 * mult));
    subStats.push({ type: subKey, value: val });
  }

  return {
    uid: `art_${crypto.randomBytes(3).toString("hex")}`,
    slot: slotKey,
    setKey,
    rarity,
    level: 0,
    mainStat,
    subStats,
    obtainedAt: now,
  };
}

export function computeArtifactStats(art) {
  const slotMeta = ARTIFACT_SLOTS[art.slot] || ARTIFACT_SLOTS.crown;
  const setMeta = ARTIFACT_SETS[art.setKey] || ARTIFACT_SETS.shogun_flame;
  const rarMeta = ARTIFACT_RARITIES[art.rarity] || ARTIFACT_RARITIES["نادرة"];
  const mainMeta = STAT_META[art.mainStat] || STAT_META.atkPct;
  const level = Math.max(0, Math.min(MAX_ARTIFACT_LEVEL, Number(art.level || 0)));

  const rawMain = (mainMeta.base + level * mainMeta.perLv) * rarMeta.mult;
  const mainValue = mainMeta.pct ? Number(rawMain.toFixed(3)) : Math.round(rawMain);
  const mainLabel = mainMeta.pct
    ? `${mainMeta.label} +${Math.round(mainValue * 100)}%`
    : `${mainMeta.label} +${mainValue}`;

  const formattedSubs = (art.subStats || []).map((sub) => {
    const sm = STAT_META[sub.type] || STAT_META.atkPct;
    return {
      ...sub,
      label: sm.pct ? `${sm.label} +${Math.round(sub.value * 100)}%` : `${sm.label} +${sub.value}`,
    };
  });

  const upgradeCost = level >= MAX_ARTIFACT_LEVEL ? 0 : (level + 1) * 180;
  return {
    ...art,
    level,
    slotMeta,
    setMeta,
    rarMeta,
    mainValue,
    mainLabel,
    formattedSubs,
    upgradeCost,
    isMax: level >= MAX_ARTIFACT_LEVEL,
  };
}

export async function exploreArtifactDungeon(jid, { now = Date.now(), forcedRarity = null } = {}) {
  const { locked, result } = await withLock(`gacha:dungeon:${jid}`, () => {
    const bucket = ensureGachaBucket(jid);
    if (!bucket) return { ok: false, error: "تعذّر العثور على حسابك." };
    const { gacha, materials } = bucket;

    const waitMs = Number(gacha.lastDungeonAt || 0) + DUNGEON_COOLDOWN_MS - now;
    if (waitMs > 0) {
      const mins = Math.ceil(waitMs / 60000);
      return {
        ok: false,
        cooldown: true,
        remainingMs: waitMs,
        error: `⏳ بوابة الزنزانة تُعيد شحن طاقتها! عد بعد *${mins} دقيقة* للاستكشاف مجدداً.`,
      };
    }

    if (gacha.artifacts.length >= MAX_ARTIFACTS_SIZE) {
      return { ok: false, error: `🎒 مخزون الآثار ممتلئ (${MAX_ARTIFACTS_SIZE}). فكّك بعض الآثار غير المستخدمة عبر *.فك_اثر <رقم>*.` };
    }

    const dropCount = Math.random() < 0.35 && gacha.artifacts.length + 2 <= MAX_ARTIFACTS_SIZE ? 2 : 1;
    const dropped = [];
    for (let i = 0; i < dropCount; i++) {
      const art = generateArtifact({ forcedRarity, now: now + i });
      gacha.artifacts.push(art);
      dropped.push(computeArtifactStats(art));
    }

    const essenceDrop = 2 + Math.floor(Math.random() * 2);
    materials.essence += essenceDrop;
    gacha.lastDungeonAt = now;
    global.db?.touch?.();
    try { global.db?.flushSync?.(); } catch {}

    return { ok: true, dropped, essenceDrop, totalArtifacts: gacha.artifacts.length };
  });

  if (locked) return { ok: false, error: "⏳ جاري استكشاف الزنزانة، انتظر لحظة." };
  return result;
}

export function getUserArtifacts(jid) {
  const bucket = ensureGachaBucket(jid);
  if (!bucket) return { artifacts: [], equipped: {}, summary: getEquippedArtifactsSummary(jid) };
  const { gacha } = bucket;
  const eqSet = new Set(Object.values(gacha.equippedArtifacts || {}).filter(Boolean));
  const artifacts = gacha.artifacts.map((a, idx) => ({
    index: idx + 1,
    equipped: eqSet.has(a.uid),
    ...computeArtifactStats(a),
  }));
  return {
    artifacts,
    equipped: { ...(gacha.equippedArtifacts || {}) },
    summary: getEquippedArtifactsSummary(jid),
  };
}

export function getEquippedArtifactsSummary(jid) {
  const bucket = ensureGachaBucket(jid);
  const totals = {
    atkPct: 0, hpPct: 0, defPct: 0, spd: 0, spdPct: 0,
    critRate: 0, critDmg: 0, skillDmg: 0, armorPen: 0,
    lifesteal: 0, dmgReduction: 0, regenPct: 0,
  };
  if (!bucket) return { bonuses: totals, activeSets: [], equippedCount: 0 };

  const { gacha } = bucket;
  const setCounts = {};
  let equippedCount = 0;

  for (const uid of Object.values(gacha.equippedArtifacts || {})) {
    if (!uid) continue;
    const raw = gacha.artifacts.find((a) => a.uid === uid);
    if (!raw) continue;
    equippedCount += 1;
    const st = computeArtifactStats(raw);
    totals[st.mainStat] = (totals[st.mainStat] || 0) + st.mainValue;
    for (const sub of st.subStats || []) {
      totals[sub.type] = (totals[sub.type] || 0) + sub.value;
    }
    setCounts[st.setKey] = (setCounts[st.setKey] || 0) + 1;
  }

  const activeSets = [];
  for (const [setKey, count] of Object.entries(setCounts)) {
    const meta = ARTIFACT_SETS[setKey];
    if (!meta) continue;
    if (count >= 2) {
      for (const [k, v] of Object.entries(meta.twoPiece)) totals[k] = (totals[k] || 0) + v;
      activeSets.push({ setKey, name: meta.name, icon: meta.icon, pieces: 2, desc: meta.twoPieceDesc });
    }
    if (count >= 4) {
      for (const [k, v] of Object.entries(meta.fourPiece)) totals[k] = (totals[k] || 0) + v;
      activeSets.push({ setKey, name: meta.name, icon: meta.icon, pieces: 4, desc: meta.fourPieceDesc });
    }
  }

  return { bonuses: totals, activeSets, equippedCount };
}

export function equipArtifact(jid, selector) {
  const bucket = ensureGachaBucket(jid);
  if (!bucket) return { ok: false, error: "تعذّر العثور على حسابك." };
  const { gacha } = bucket;
  const num = Number(String(selector || "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).trim());
  const art = Number.isInteger(num) && num >= 1 && num <= gacha.artifacts.length
    ? gacha.artifacts[num - 1]
    : gacha.artifacts.find((a) => a.uid === selector);
  if (!art) return { ok: false, error: "❌ لم يتم العثور على هذه القطعة الأثرية. اعرض آثارك عبر *.اثاري*." };

  gacha.equippedArtifacts[art.slot] = art.uid;
  global.db?.touch?.();
  try { global.db?.flushSync?.(); } catch {}
  return { ok: true, artifact: computeArtifactStats(art), summary: getEquippedArtifactsSummary(jid) };
}

export async function upgradeArtifact(jid, selector) {
  const { locked, result } = await withLock(`gacha:artup:${jid}`, () => {
    const bucket = ensureGachaBucket(jid);
    if (!bucket) return { ok: false, error: "تعذّر العثور على حسابك." };
    const { user, gacha, materials } = bucket;
    const num = Number(String(selector || "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).trim());
    const art = Number.isInteger(num) && num >= 1 && num <= gacha.artifacts.length
      ? gacha.artifacts[num - 1]
      : gacha.artifacts.find((a) => a.uid === selector);
    if (!art) return { ok: false, error: "❌ لم يتم العثور على القطعة الأثرية (*.اثاري*)." };

    const st = computeArtifactStats(art);
    if (st.isMax) return { ok: false, error: `✨ وصلت القطعة الأثرية للحد الأقصى (+${MAX_ARTIFACT_LEVEL})!` };

    let cost = st.upgradeCost;
    let usedEssence = false;
    if (materials.essence >= 1) {
      materials.essence -= 1;
      cost = Math.round(cost * 0.7);
      usedEssence = true;
    }

    const balance = Number(user.cookies || 0);
    if (balance < cost) {
      if (usedEssence) materials.essence += 1;
      return { ok: false, error: `🍪 تحتاج *${cost}* كوكيز لتطوير الأثر إلى +${st.level + 1} (رصيدك: ${balance}).` };
    }

    user.cookies = balance - cost;
    art.level = st.level + 1;

    // كل 4 مستويات (+4 / +8 / +12) تعزيز خاصية فرعية عشوائية مثل Genshin Impact!
    let substatUpgraded = null;
    if (art.level % 4 === 0 && Array.isArray(art.subStats) && art.subStats.length) {
      const targetSub = art.subStats[Math.floor(Math.random() * art.subStats.length)];
      const sm = STAT_META[targetSub.type] || STAT_META.atkPct;
      const inc = sm.pct ? Number((sm.perLv * 1.1).toFixed(3)) : Math.max(1, Math.round(sm.perLv * 1.2));
      targetSub.value = sm.pct ? Number((targetSub.value + inc).toFixed(3)) : Math.round(targetSub.value + inc);
      substatUpgraded = sm.label;
    }

    global.db?.touch?.();
    try { global.db?.flushSync?.(); } catch {}
    return {
      ok: true,
      cost,
      usedEssence,
      substatUpgraded,
      artifact: computeArtifactStats(art),
      remainingCookies: user.cookies,
    };
  });
  if (locked) return { ok: false, error: "⏳ جاري تطوير الأثر، انتظر لحظة." };
  return result;
}

export function salvageArtifact(jid, selector) {
  const bucket = ensureGachaBucket(jid);
  if (!bucket) return { ok: false, error: "تعذّر العثور على حسابك." };
  const { gacha, materials } = bucket;
  const num = Number(String(selector || "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).trim());
  const idx = Number.isInteger(num) && num >= 1 && num <= gacha.artifacts.length
    ? num - 1
    : gacha.artifacts.findIndex((a) => a.uid === selector);
  if (idx === -1) return { ok: false, error: "❌ لم يتم العثور على هذه القطعة الأثرية (*.اثاري*)." };

  const art = gacha.artifacts[idx];
  if (Object.values(gacha.equippedArtifacts || {}).includes(art.uid)) {
    return { ok: false, error: "🔒 هذه القطعة مجهّزة حالياً! بدّلها بقطعة أخرى أولاً قبل تفكيكها." };
  }

  const st = computeArtifactStats(art);
  gacha.artifacts.splice(idx, 1);
  const essenceGain = st.rarMeta.essence + Math.floor(st.level / 3);
  const dustGain = st.rarMeta.dust;
  materials.essence += essenceGain;
  gacha.starDust = Number(gacha.starDust || 0) + dustGain;
  global.db?.touch?.();
  try { global.db?.flushSync?.(); } catch {}
  return { ok: true, salvaged: st, essenceGain, dustGain };
}

export async function exchangeStarDust(jid, selector, { now = Date.now() } = {}) {
  const raw = String(selector || "").trim();
  const num = Number(raw.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
  const norm = normalizeArabic(raw);
  const item =
    (Number.isInteger(num) ? STARDUST_SHOP.find((i) => i.index === num) : null) ||
    STARDUST_SHOP.find((i) => i.id === raw || normalizeArabic(i.name).includes(norm));
  if (!item) {
    return { ok: false, error: "❌ العنصر غير موجود في متجر غبار النجوم. اعرض المتجر بالأمر *.متجر_النجوم*." };
  }

  const bucket = ensureGachaBucket(jid);
  if (!bucket) return { ok: false, error: "تعذّر العثور على حسابك." };
  const { gacha, materials } = bucket;
  const dust = Number(gacha.starDust || 0);
  if (dust < item.cost) {
    return { ok: false, error: `✨ رصيدك من غبار النجوم غير كافٍ!\nالتكلفة: *${item.cost}* ✨ · رصيدك: *${dust}* ✨.` };
  }

  if (item.id === "dust_featured") {
    // 🔒 إغلاق ثغرة الاستغلال (خطأ 7 من التدقيق): السحب المجاني عبر الغبار يخضع
    // لنفس كولداون السحب العادي (15 ثانية) — لا يمكن تجاوز الكولداون بالغبار.
    const lastPull = Number(gacha.lastPullAt || 0);
    const waitMs = lastPull + PULL_COOLDOWN_MS - now;
    if (waitMs > 0) {
      return {
        ok: false,
        cooldown: true,
        remainingMs: waitMs,
        error: `⏳ السحب المجاني من الغبار يخضع لنفس كولداون السحب: انتظر *${Math.ceil(waitMs / 1000)}* ثانية قبل السحب التالي.`,
      };
    }
    const pull = await pullCharacter(jid, { tier: "مميز", free: true, now });
    if (!pull.ok) return pull;
    gacha.lastPullAt = now;
    gacha.starDust = Math.max(0, Number(gacha.starDust || 0) - item.cost);
    global.db?.touch?.();
    return { ok: true, item, pullResult: pull, remainingDust: gacha.starDust };
  }

  gacha.starDust = dust - item.cost;
  let rewardText = "";
  if (item.id === "dust_essence") {
    materials.essence += 5;
    rewardText = "🔮 أُضيف *+5 جوهر تطوير*!";
  } else if (item.id === "dust_spirit") {
    materials.spiritStone += 3;
    rewardText = "💎 أُضيف *+3 حجر روح*!";
  } else if (item.id === "dust_dragon") {
    materials.dragonCore += 1;
    rewardText = "🐉 أُضيف *+1 نواة تنين*!";
  } else if (item.id === "dust_artifact") {
    const art = generateArtifact({ forcedRarity: "أسطورية", now });
    gacha.artifacts.push(art);
    const st = computeArtifactStats(art);
    rewardText = `👑 حصلت على أثر 5★ أسطوري: *${st.setMeta.icon} ${st.setMeta.name}* (${st.slotMeta.icon} ${st.slotMeta.name} — ${st.mainLabel})!`;
  }

  global.db?.touch?.();
  try { global.db?.flushSync?.(); } catch {}
  return { ok: true, item, rewardText, remainingDust: gacha.starDust };
}

export function getCollection(jid) {
  const bucket = ensureGachaBucket(jid);
  if (!bucket) {
    return { characters: [], favoriteUid: null, totalPulls: 0, starDust: 0, pullTickets: 0, materials: { essence: 0, spiritStone: 0, dragonCore: 0 } };
  }
  const { gacha, materials } = bucket;
  return {
    favoriteUid: gacha.favoriteUid,
    totalPulls: Number(gacha.totalPulls || 0),
    starDust: Number(gacha.starDust || 0),
    pullTickets: Number(gacha.pullTickets || 0),
    pityCounter: Number(gacha.pityCounter || 0),
    epicPity: Number(gacha.epicPity || 0),
    guaranteedFeatured: Boolean(gacha.guaranteedFeatured),
    materials: { ...materials },
    characters: gacha.characters.map((c, idx) => ({
      index: idx + 1,
      isFavorite: c.uid === gacha.favoriteUid,
      ...computeCharacterStats(c),
    })),
  };
}

export function getCharacterDetails(jid, selector) {
  const bucket = ensureGachaBucket(jid);
  if (!bucket) return { ok: false, error: "تعذّر العثور على حسابك." };
  const found = findOwnedCharacter(bucket.gacha, selector);
  if (!found) {
    return { ok: false, error: "❌ لم يتم العثور على هذه الشخصية في مجموعتك. اعرض شخصياتك بالأمر *.شخصياتي*." };
  }
  return {
    ok: true,
    index: found.index + 1,
    isFavorite: found.char.uid === bucket.gacha.favoriteUid,
    stats: computeCharacterStats(found.char),
  };
}

export function getFavoriteOrBestCharacter(jid) {
  const col = getCollection(jid);
  if (!col.characters.length) return null;
  const fav = col.characters.find((c) => c.isFavorite);
  if (fav) return fav;
  return [...col.characters].sort((a, b) => b.power - a.power)[0];
}

export function setFavoriteCharacter(jid, selector) {
  const bucket = ensureGachaBucket(jid);
  if (!bucket) return { ok: false, error: "تعذّر العثور على حسابك." };
  const found = findOwnedCharacter(bucket.gacha, selector);
  if (!found) return { ok: false, error: "لم يتم العثور على هذه الشخصية في مجموعتك. اعرض أرقام شخصياتك عبر *.شخصياتي*." };
  bucket.gacha.favoriteUid = found.char.uid;
  if (bucket.gacha.teamUids.length) {
    bucket.gacha.teamUids = [found.char.uid, ...bucket.gacha.teamUids.filter((u) => u !== found.char.uid)].slice(0, 3);
  }
  global.db?.touch?.();
  try { global.db?.flushSync?.(); } catch {}
  return { ok: true, stats: computeCharacterStats(found.char) };
}

export async function gatherDailyMaterials(jid, { now = Date.now() } = {}) {
  const { locked, result } = await withLock(`gacha:gather:${jid}`, () => {
    const bucket = ensureGachaBucket(jid);
    if (!bucket) return { ok: false, error: "تعذّر العثور على حسابك." };
    const { gacha, materials } = bucket;
    const waitMs = Number(gacha.lastGatherAt || 0) + GATHER_COOLDOWN_MS - now;
    if (waitMs > 0) {
      const hours = Math.floor(waitMs / 3600000);
      const mins = Math.ceil((waitMs % 3600000) / 60000);
      return {
        ok: false,
        cooldown: true,
        error: `⏳ لقد جمعت مواد التطوير اليوم بالفعل! عد بعد *${hours} ساعة و${mins} دقيقة*.`,
      };
    }

    const gained = {
      essence: 3 + Math.floor(Math.random() * 3),
      spiritStone: Math.random() < 0.55 ? 1 : 0,
      dragonCore: Math.random() < 0.12 ? 1 : 0,
    };
    materials.essence += gained.essence;
    materials.spiritStone += gained.spiritStone;
    materials.dragonCore += gained.dragonCore;
    gacha.lastGatherAt = now;
    global.db?.touch?.();
    try { global.db?.flushSync?.(); } catch {}
    return { ok: true, gained, materials: { ...materials } };
  });
  if (locked) return { ok: false, error: "⏳ جاري جمع المواد، انتظر لحظة." };
  return result;
}

export async function trainCharacter(jid, selector, { now = Date.now() } = {}) {
  const { locked, result } = await withLock(`gacha:train:${jid}`, () => {
    const bucket = ensureGachaBucket(jid);
    if (!bucket) return { ok: false, error: "تعذّر العثور على حسابك." };
    const { gacha, materials } = bucket;
    const found = findOwnedCharacter(gacha, selector || "1");
    if (!found) return { ok: false, error: "لم يتم العثور على الشخصية. استخدم رقمها من *.شخصياتي*." };

    const waitMs = Number(gacha.lastTrainAt || 0) + TRAIN_COOLDOWN_MS - now;
    if (waitMs > 0) {
      return {
        ok: false,
        cooldown: true,
        error: `⏳ شخصيتك ترتاح من التدريب! يمكنك التدريب مجدداً بعد *${Math.ceil(waitMs / 60000)} دقيقة*.`,
      };
    }

    const beforeStage = getEvolutionStage(found.char.level || 1).stage;
    const xpGain = 75 + Math.floor(Math.random() * 45);
    const xpRes = applyCharacterXpGain(found.char, xpGain);
    const essenceDrop = Math.random() < 0.65 ? 1 : 0;
    if (essenceDrop) materials.essence += essenceDrop;

    gacha.lastTrainAt = now;
    global.db?.touch?.();
    try { global.db?.flushSync?.(); } catch {}
    const stats = computeCharacterStats(found.char);
    return {
      ok: true,
      xpGain,
      levelsGained: xpRes.levelsGained,
      evolved: stats.evolution.stage > beforeStage,
      essenceDrop,
      stats,
    };
  });
  if (locked) return { ok: false, error: "⏳ جاري تدريب شخصيتك، انتظر لحظة." };
  return result;
}

export async function upgradeCharacter(jid, selector) {
  const { locked, result } = await withLock(`gacha:upgrade:${jid}`, () => {
    const bucket = ensureGachaBucket(jid);
    if (!bucket) return { ok: false, error: "تعذّر العثور على حسابك." };
    const { user, gacha, materials } = bucket;
    const found = findOwnedCharacter(gacha, selector);
    if (!found) return { ok: false, error: "لم يتم العثور على الشخصية. استخدم رقمها من *.شخصياتي*." };

    const curLevel = Number(found.char.level || 1);
    if (curLevel >= MAX_CHAR_LEVEL) {
      return { ok: false, error: `✨ *${found.char.name}* وصلت بالفعل إلى أقصى مستوى (Lv.${MAX_CHAR_LEVEL})!` };
    }

    const baseCost = curLevel * 220;
    const usedMaterials = {};
    let cost = baseCost;

    if (materials.essence >= 1) {
      materials.essence -= 1;
      usedMaterials.essence = 1;
      cost = Math.round(baseCost * 0.75);
    }

    const balance = Number(user.cookies || 0);
    if (balance < cost) {
      if (usedMaterials.essence) materials.essence += usedMaterials.essence;
      return { ok: false, error: `🍪 تحتاج *${cost}* كوكيز لتطوير *${found.char.name}* إلى Lv.${curLevel + 1} (رصيدك: ${balance}).` };
    }

    const beforeStage = getEvolutionStage(curLevel).stage;
    user.cookies = balance - cost;
    found.char.level = curLevel + 1;
    global.db?.touch?.();
    try { global.db?.flushSync?.(); } catch {}
    const stats = computeCharacterStats(found.char);
    return {
      ok: true,
      cost,
      usedMaterials,
      evolved: stats.evolution.stage > beforeStage,
      remainingCookies: user.cookies || 0,
      stats,
    };
  });
  if (locked) return { ok: false, error: "⏳ جاري تطوير شخصيتك، انتظر ثانية." };
  return result;
}

export async function sellCharacter(jid, selector, { now = Date.now() } = {}) {
  const { locked, result } = await withLock(`gacha:sell:${jid}`, () => {
    const bucket = ensureGachaBucket(jid);
    if (!bucket) return { ok: false, error: "تعذّر العثور على حسابك." };
    const { user, gacha } = bucket;
    const found = findOwnedCharacter(gacha, selector);
    if (!found) return { ok: false, error: "لم يتم العثور على الشخصية. استخدم رقمها من *.شخصياتي*." };

    if (found.char.isReceptionStarter) {
      return { ok: false, error: "🔒 لا يمكن بيع شخصية لقب الاستقبال الخاصة بك — فهي مرتبطة بهويتك في المجموعة!" };
    }
    if (isCharacterInPendingTrade(jid, found.char.uid, now)) {
      return { ok: false, error: "🔒 هذه الشخصية محجوزة في عرض تبادل معلّق. ارفض التبادل أولاً." };
    }

    const stats = computeCharacterStats(found.char);
    gacha.characters.splice(found.index, 1);
    gacha.teamUids = (gacha.teamUids || []).filter((u) => u !== found.char.uid);
    if (gacha.favoriteUid === found.char.uid) {
      gacha.favoriteUid = gacha.characters[0]?.uid || null;
    }
    user.cookies = (Number(user.cookies) || 0) + stats.sellValue;
    global.db?.touch?.();
    try { global.db?.flushSync?.(); } catch {}
    return { ok: true, sold: stats, gainedCookies: stats.sellValue, balance: user.cookies };
  });
  if (locked) return { ok: false, error: "⏳ جاري تنفيذ عملية البيع، انتظر لحظة." };
  return result;
}

export function getTopPlayers(limit = 10) {
  const users = global.db?.users || {};
  const list = [];
  for (const [jid, u] of Object.entries(users)) {
    if (!u || typeof u !== "object") continue;
    const chars = Array.isArray(u.gacha?.characters) ? u.gacha.characters.map(computeCharacterStats) : [];
    const bestChar = chars.length ? [...chars].sort((a, b) => b.power - a.power)[0] : null;
    const totalCharPower = chars.reduce((s, c) => s + c.power, 0);
    const wins = Number(u.samurai?.wins || 0);
    const level = Number(u.level || 0);
    const score = (bestChar?.power || 0) + Math.round(totalCharPower * 0.25) + wins * 40 + level * 25;
    if (score <= 0 && !chars.length) continue;
    list.push({
      jid,
      name: displayJid(jid, u.name || u.samurai?.displayName),
      score,
      charsCount: chars.length,
      bestCharName: bestChar?.name || "—",
      bestCharPower: bestChar?.power || 0,
      wins,
      level,
    });
  }
  return list.sort((a, b) => b.score - a.score).slice(0, Math.max(1, limit));
}

export function getTopCharacters(limit = 10) {
  const users = global.db?.users || {};
  const list = [];
  for (const [jid, u] of Object.entries(users)) {
    if (!Array.isArray(u?.gacha?.characters)) continue;
    for (const c of u.gacha.characters) {
      const stats = computeCharacterStats(c);
      list.push({
        ownerJid: jid,
        ownerName: displayJid(jid, u.name || u.samurai?.displayName),
        ...stats,
      });
    }
  }
  return list.sort((a, b) => b.power - a.power).slice(0, Math.max(1, limit));
}

export function getPlayerDashboard(jid) {
  const bucket = ensureGachaBucket(jid);
  if (!bucket) return null;
  const { user, gacha, materials } = bucket;
  const col = getCollection(jid);
  const rank = syncUserRank(user);
  const favorite = getFavoriteOrBestCharacter(jid);
  const team = getPlayerTeam(jid);
  const artifactSummary = getEquippedArtifactsSummary(jid);
  const totalPower = col.characters.reduce((s, c) => s + c.power, 0);
  const bagItemsCount = Object.values(user.inventory || {}).reduce((s, q) => s + Math.max(0, Number(q || 0)), 0);
  const achievementsCount = Array.isArray(user.samurai?.achievements) ? user.samurai.achievements.length : 0;

  const allRanked = getTopPlayers(1000);
  const rankIdx = allRanked.findIndex((p) => p.jid === jid);

  return {
    jid,
    name: displayJid(jid, user.name || user.samurai?.displayName),
    level: rank.level,
    rankName: rank.name,
    xp: Number(user.xp || 0),
    cookies: Number(user.cookies || 0),
    charactersCount: col.characters.length,
    totalPulls: col.totalPulls,
    pityCounter: Number(gacha.pityCounter || 0),
    guaranteedFeatured: Boolean(gacha.guaranteedFeatured),
    starDust: Number(gacha.starDust || 0),
    totalPower,
    favorite,
    team,
    artifactSummary,
    topCharacters: [...col.characters].sort((a, b) => b.power - a.power).slice(0, 3),
    materials: { ...materials },
    bagItemsCount,
    achievementsCount,
    wins: Number(user.samurai?.wins || 0),
    losses: Number(user.samurai?.losses || 0),
    leaderboardRank: rankIdx >= 0 ? rankIdx + 1 : null,
    leaderboardTotal: allRanked.length,
  };
}

export function cleanupExpiredTrades(now = Date.now()) {
  for (const [id, trade] of pendingTrades) {
    if (trade.expiresAt <= now) pendingTrades.delete(id);
  }
}

export function proposeTrade({ fromJid, toJid, chatId, offerSelector, requestSelector, now = Date.now() }) {
  cleanupExpiredTrades(now);
  if (!fromJid || !toJid) return { ok: false, error: "يجب منشن الطرف الآخر لطلب التبادل." };
  if (fromJid === toJid) return { ok: false, error: "لا يمكنك التبادل مع نفسك." };

  const fromBucket = ensureGachaBucket(fromJid);
  const toBucket = ensureGachaBucket(toJid);
  const offered = findOwnedCharacter(fromBucket.gacha, offerSelector);
  if (!offered) return { ok: false, error: "لم يتم العثور على الشخصية التي تعرضها في مجموعتك." };

  const requested = findOwnedCharacter(toBucket.gacha, requestSelector);
  if (!requested) return { ok: false, error: "لم يتم العثور على الشخصية المطلوبة لدى الطرف الآخر." };

  if (offered.char.isReceptionStarter || requested.char.isReceptionStarter) {
    return { ok: false, error: "🔒 لا يمكن تبادل شخصية لقب الاستقبال الشخصية." };
  }

  if (isCharacterInPendingTrade(fromJid, offered.char.uid, now) || isCharacterInPendingTrade(toJid, requested.char.uid, now)) {
    return { ok: false, error: "🔒 إحدى الشخصيتين مرتبطة بالفعل بطلب تبادل معلّق." };
  }

  const tradeId = `tr_${crypto.randomBytes(3).toString("hex")}`;
  const trade = {
    id: tradeId,
    chatId: String(chatId || ""),
    fromJid,
    toJid,
    fromCharUid: offered.char.uid,
    fromCharName: offered.char.name,
    fromCharRarity: offered.char.rarity,
    fromCharLevel: offered.char.level || 1,
    toCharUid: requested.char.uid,
    toCharName: requested.char.name,
    toCharRarity: requested.char.rarity,
    toCharLevel: requested.char.level || 1,
    createdAt: now,
    expiresAt: now + TRADE_TTL_MS,
  };
  pendingTrades.set(tradeId, trade);
  return { ok: true, trade };
}

export function findPendingTradeForUser(jid, tradeId = null) {
  cleanupExpiredTrades();
  if (tradeId && pendingTrades.has(tradeId)) return pendingTrades.get(tradeId);
  for (const trade of pendingTrades.values()) {
    if (trade.toJid === jid || trade.fromJid === jid) return trade;
  }
  return null;
}

export async function acceptTrade(acceptorJid, tradeId = null, { now = Date.now() } = {}) {
  cleanupExpiredTrades(now);
  const trade = tradeId
    ? pendingTrades.get(tradeId)
    : [...pendingTrades.values()].find((t) => t.toJid === acceptorJid);

  if (!trade) {
    return { ok: false, error: "📭 لا يوجد طلب تبادل معلّق موجه إليك حالياً." };
  }
  if (trade.toJid !== acceptorJid) {
    return { ok: false, error: "⛔ فقط الطرف الآخر المستقبِل لطلب التبادل يمكنه قبوله." };
  }

  const sortedKey = [trade.fromJid, trade.toJid].sort().join("::");
  const { locked, result } = await withLock(`gacha:trade:${sortedKey}`, () => {
    if (!pendingTrades.has(trade.id)) {
      return { ok: false, error: "انتهت صلاحية طلب التبادل أو تم تنفيذه بالفعل." };
    }
    const fromBucket = ensureGachaBucket(trade.fromJid);
    const toBucket = ensureGachaBucket(trade.toJid);
    const fromIdx = fromBucket.gacha.characters.findIndex((c) => c.uid === trade.fromCharUid);
    const toIdx = toBucket.gacha.characters.findIndex((c) => c.uid === trade.toCharUid);

    if (fromIdx === -1 || toIdx === -1) {
      pendingTrades.delete(trade.id);
      return { ok: false, error: "❌ تعذّر إتمام التبادل لأن إحدى الشخصيتين لم تعد مملوكة لصاحبها." };
    }

    const [fromChar] = fromBucket.gacha.characters.splice(fromIdx, 1);
    const [toChar] = toBucket.gacha.characters.splice(toIdx, 1);
    fromBucket.gacha.characters.push(toChar);
    toBucket.gacha.characters.push(fromChar);

    fromBucket.gacha.teamUids = (fromBucket.gacha.teamUids || []).filter((u) => u !== fromChar.uid);
    toBucket.gacha.teamUids = (toBucket.gacha.teamUids || []).filter((u) => u !== toChar.uid);

    if (fromBucket.gacha.favoriteUid === fromChar.uid) {
      fromBucket.gacha.favoriteUid = toChar.uid;
    }
    if (toBucket.gacha.favoriteUid === toChar.uid) {
      toBucket.gacha.favoriteUid = fromChar.uid;
    }

    pendingTrades.delete(trade.id);
    global.db?.touch?.();
    try { global.db?.flushSync?.(); } catch {}
    return { ok: true, trade, fromChar, toChar };
  });

  if (locked) return { ok: false, error: "⏳ جاري تنفيذ التبادل، انتظر ثانية." };
  return result;
}

export function rejectTrade(actorJid, tradeId = null, { now = Date.now() } = {}) {
  cleanupExpiredTrades(now);
  const trade = tradeId
    ? pendingTrades.get(tradeId)
    : [...pendingTrades.values()].find((t) => t.toJid === actorJid || t.fromJid === actorJid);
  if (!trade) return { ok: false, error: "📭 لا يوجد طلب تبادل نشط لإلغائه." };
  if (trade.toJid !== actorJid && trade.fromJid !== actorJid) {
    return { ok: false, error: "⛔ لست طرفاً في هذا التبادل." };
  }
  pendingTrades.delete(trade.id);
  return { ok: true, trade };
}

export function clearPendingTrades() {
  pendingTrades.clear();
}
