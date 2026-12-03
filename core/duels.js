/**
 * 🔱 MUSASHI BOT · core/duels.js
 * نظام الأسلحة المتطور والمبارزات التنافسية (مستلهم من Genshin Impact · Honkai: Star Rail · Solo Leveling: Arise):
 * - متجر الأسلحة القياسي (1..7) + 6 أسلحة توقيع أسطورية وسرية حصرية لبنر الأسلحة (8..13)
 * - بنر سحب الأسلحة (75/25 + Soft Pity عند 14 + Hard Pity عند 20 + المسار المصيري Epitomized Path 0/2 Fate Points)
 * - نظام الصقل / التكرير (Weapon Refinement R1 → R5) بدمج النسخ المكررة لمضاعفة القدرات السلبية والخصائص الفرعية حتى ×2.0
 * - نظام توافق سلاح التوقيع (Signature Weapon Synergy: +20% ATK + +12% CRIT DMG + +10% Skill DMG)
 * - قتال تكتيكي متكامل: ضربات حرجة (CRIT) + تفاعلات عنصرية (تبخّر/انفجار زائد/صعق/دوامة/كسوف) + شريط طاقة وانفجار قاضٍ (.انفجار)
 * - دمج كامل لإحصائيات الأبراج (C1–C6) + القطع الأثرية (Artifacts 2pc/4pc) + الفريق والتناغم العنصري (Team Resonance).
 */
import crypto from "node:crypto";
import { withLock } from "./locks.js";
import { ensureUserRecord, syncUserRank, awardSamuraiXP, unlockAchievement } from "./samurai.js";
import {
  getFavoriteOrBestCharacter,
  getPlayerTeam,
  getEquippedArtifactsSummary,
  grantMaterials,
  grantStarDust,
  balancedBaseStats,
  getStoryPowerTier,
  POWER_TIER_LABELS,
} from "./gacha.js";
import { normalizeArabic } from "./normalizeArabic.js";
import { recordTransaction } from "./transactions.js";

export const CHALLENGE_TIMEOUT_MS = 90_000;
export const TURN_TIMEOUT_MS = 90_000;
export const MAX_WEAPON_LEVEL = 10;
export const MAX_WEAPON_REFINEMENT = 5; // R1 .. R5 (Genshin Refinement / HSR Superimposition)
export const MAX_WEAPONS_INVENTORY = 25;
export const MAX_DUEL_HISTORY = 100;

export const WEAPON_PULL_COST = 1200;
export const WEAPON_PULL_COOLDOWN_MS = 10_000;
export const WEAPON_EPIC_PITY = 10;
export const WEAPON_SOFT_PITY = 14;
export const WEAPON_HARD_PITY = 20;
export const MAX_FATE_POINTS = 2; // المسار المصيري (Epitomized Path)

const PAIR_FARM_WINDOW_MS = 60 * 60 * 1000;
const PAIR_FARM_LIMIT = 3;

export const WEAPON_RARITIES = Object.freeze({
  عادية:   { key: "عادية",   rank: 1, stars: "★★",    badge: "⚪ 2★ عادي",   dust: 4 },
  نادرة:   { key: "نادرة",   rank: 2, stars: "★★★",   badge: "🔵 3★ نادر",   dust: 10 },
  ملحمية:  { key: "ملحمية",  rank: 3, stars: "★★★★",  badge: "🟣 4★ ملحمي",  dust: 28 },
  أسطورية: { key: "أسطورية", rank: 4, stars: "★★★★★", badge: "🟡 5★ أسطوري", dust: 75 },
  سرية:    { key: "سرية",    rank: 5, stars: "★★★★★+", badge: "🔴 5★+ سري",  dust: 140 },
});

export const WEAPON_CATALOG = Object.freeze([
  // ═══ أسلحة المتجر القياسية (1..7 — محفوظة بالكامل لتوافق 100%) ═══
  {
    index: 1,
    id: "wooden_sword",
    name: "🗡️ سيف التدريب الخشبي",
    icon: "🗡️",
    rarity: "عادية",
    price: 0,
    minLevel: 0,
    baseAtk: 4,
    baseDef: 2,
    upgradeBase: 200,
    sellable: false,
    gachaOnly: false,
    subStat: { type: "critRate", value: 0.02, label: "معدل حرجة +2%" },
    passiveName: "انضباط الدوجو",
    passiveDesc: "يرفع الدفاع قليلاً عند اتخاذ وضعية الدفاع.",
    passiveEffect: { defBonusPct: 0.03 },
    signatureCharIds: [],
    desc: "سلاح البداية المجاني لكل متدرب دوجو.",
  },
  {
    index: 2,
    id: "kunai_blade",
    name: "🔪 خنجر الكوناي الفولاذي",
    icon: "🔪",
    rarity: "نادرة",
    price: 600,
    minLevel: 0,
    baseAtk: 9,
    baseDef: 4,
    upgradeBase: 260,
    sellable: true,
    gachaOnly: false,
    subStat: { type: "critRate", value: 0.06, label: "معدل حرجة +6%" },
    passiveName: "طعنة خاطفة",
    passiveDesc: "يزيد معدل الضربة الحرجة وسرعة المبادرة.",
    passiveEffect: { critRate: 0.04, spdBonus: 4 },
    signatureCharIds: ["killua", "kakashi"],
    desc: "خنجر سريع وخفيف لمحاربي البداية.",
  },
  {
    index: 3,
    id: "steel_katana",
    name: "⚔️ كاتانا الساموراي النقية",
    icon: "⚔️",
    rarity: "نادرة",
    price: 1800,
    minLevel: 2,
    baseAtk: 16,
    baseDef: 8,
    upgradeBase: 380,
    sellable: true,
    gachaOnly: false,
    subStat: { type: "critDmg", value: 0.14, label: "ضرر حرجة +14%" },
    passiveName: "حد الفولاذ الصافي",
    passiveDesc: "يرفع ضرر الهجوم العادي والمهارات بنسبة 8%.",
    passiveEffect: { atkBonusPct: 0.06, skillDmg: 0.08 },
    signatureCharIds: ["tanjiro", "mikasa", "levi", "giyu", "inosuke", "zenitsu", "rengoku", "yuta"],
    desc: "نصل فولاذي متوازن يرفع الهجوم والدفاع بوضوح.",
  },
  {
    index: 4,
    id: "crimson_naginata",
    name: "🔱 رمح الناغيناتا القرمزي",
    icon: "🔱",
    rarity: "ملحمية",
    price: 4000,
    minLevel: 4,
    baseAtk: 26,
    baseDef: 14,
    upgradeBase: 550,
    sellable: true,
    gachaOnly: false,
    subStat: { type: "armorPen", value: 0.10, label: "اختراق درع +10%" },
    passiveName: "اختراق الصفوف",
    passiveDesc: "يخترق دفاع الخصم ويمنح +8% صحة إضافية.",
    passiveEffect: { armorPen: 0.08, hpBonusPct: 0.08 },
    signatureCharIds: [],
    desc: "سلاح حراس الحصون بمدى قتالي فائق ودفاع صلب.",
  },
  {
    index: 5,
    id: "shadow_blade",
    name: "🌑 نصل الظل الملعون",
    icon: "🌑",
    rarity: "ملحمية",
    price: 8500,
    minLevel: 7,
    baseAtk: 39,
    baseDef: 21,
    upgradeBase: 800,
    sellable: true,
    gachaOnly: false,
    subStat: { type: "lifesteal", value: 0.08, label: "سرقة حياة +8%" },
    passiveName: "نهب الظلام",
    passiveDesc: "يمتص جزءاً من الضرر كصحة ويرفع ضرر الحرجة.",
    passiveEffect: { lifesteal: 0.06, critDmg: 0.12 },
    signatureCharIds: ["sasuke"],
    desc: "نصل مظلم نادر يليق بسيافي النخبة فقط.",
  },
  {
    index: 6,
    id: "muramasa_flame",
    name: "🔥 سيف موراماسا الأسطوري",
    icon: "🔥",
    rarity: "أسطورية",
    price: 15000,
    minLevel: 10,
    baseAtk: 56,
    baseDef: 30,
    upgradeBase: 1200,
    sellable: true,
    gachaOnly: false,
    subStat: { type: "skillDmg", value: 0.18, label: "ضرر المهارة +18%" },
    passiveName: "لهب اللعنة الأبدي",
    passiveDesc: "يعزز ضرر المهارات والانفجار ويمنح حرقاً إضافياً.",
    passiveEffect: { atkBonusPct: 0.10, skillDmg: 0.14 },
    signatureCharIds: [],
    desc: "سيف أسطوري متقد بنيران المعارك لقادة العشائر.",
  },
  {
    index: 7,
    id: "musashi_twin",
    name: "⚡ نصل موساشي الأوحد المزدوج",
    icon: "⚡",
    rarity: "أسطورية",
    price: 28000,
    minLevel: 14,
    baseAtk: 78,
    baseDef: 42,
    upgradeBase: 1800,
    sellable: true,
    gachaOnly: false,
    subStat: { type: "critDmg", value: 0.28, label: "ضرر حرجة +28%" },
    passiveName: "إتقان النصلين (نيتين إيتشي)",
    passiveDesc: "يرفع الهجوم ومعدل الحرجة ويشحن طاقة الانفجار أسرع.",
    passiveEffect: { atkBonusPct: 0.14, critRate: 0.10, energyBonus: 10 },
    signatureCharIds: ["musashi_prime"],
    desc: "قمة ترسانة المتجر — السيف الأسطوري لأعظم ساموراي.",
  },

  // ═══ 6 أسلحة توقيع حصرية لبنر سحب الأسلحة (8..13 — 5★ و 5★+ Signature Weapons) ═══
  {
    index: 8,
    id: "enma_katana",
    name: "🟣 كاتانا إنما الملعونة",
    icon: "🟣",
    rarity: "أسطورية",
    price: 16500,
    minLevel: 0,
    baseAtk: 60,
    baseDef: 28,
    upgradeBase: 1300,
    sellable: true,
    gachaOnly: true,
    subStat: { type: "armorPen", value: 0.18, label: "اختراق درع +18%" },
    passiveName: "هاكي الملك القاطع",
    passiveDesc: "يمتص الهاكي ليخترق الدروع ويضاعف ضرر الضربات الحرجة.",
    passiveEffect: { armorPen: 0.14, critDmg: 0.20 },
    signatureCharIds: ["zoro"],
    desc: "سلاح توقيع أسطوري من بنر الأسلحة — قاطع الجبال والدروع.",
  },
  {
    index: 9,
    id: "infinity_orb",
    name: "💎 جوهرة اللانهاية البنفسجية",
    icon: "💎",
    rarity: "أسطورية",
    price: 17000,
    minLevel: 0,
    baseAtk: 58,
    baseDef: 36,
    upgradeBase: 1350,
    sellable: true,
    gachaOnly: true,
    subStat: { type: "skillDmg", value: 0.24, label: "ضرر المهارة +24%" },
    passiveName: "تمدد المجال اللانهائي",
    passiveDesc: "يقلص الضرر المتلقى ويشحن طاقة الانفجار بسرعة خارقة.",
    passiveEffect: { skillDmg: 0.18, dmgReduction: 0.10, energyBonus: 12 },
    signatureCharIds: ["gojo"],
    desc: "سلاح توقيع غوجو الأسطوري — يجمع القوة الخارقة والحاجز اللانهائي.",
  },
  {
    index: 10,
    id: "zangetsu_bankai",
    name: "⚫ نصل زانغيتسو البانكاي",
    icon: "⚫",
    rarity: "أسطورية",
    price: 16800,
    minLevel: 0,
    baseAtk: 62,
    baseDef: 30,
    upgradeBase: 1300,
    sellable: true,
    gachaOnly: true,
    subStat: { type: "critRate", value: 0.16, label: "معدل حرجة +16%" },
    passiveName: "تينسا زانغيتسو",
    passiveDesc: "يرفع السرعة ومعدل الحرجة ويطلق موجات غيتسوغا حاسمة.",
    passiveEffect: { critRate: 0.10, spdBonus: 12, atkBonusPct: 0.10 },
    signatureCharIds: ["ichigo"],
    desc: "سلاح توقيع الشينيغامي الأسود بسرعة خاطفة وحسم قاتل.",
  },
  {
    index: 11,
    id: "dragonslayer_greatsword",
    name: "🗡️ سيف قاتل التنانين العظيم",
    icon: "🗡️",
    rarity: "أسطورية",
    price: 17500,
    minLevel: 0,
    baseAtk: 66,
    baseDef: 34,
    upgradeBase: 1400,
    sellable: true,
    gachaOnly: true,
    subStat: { type: "hpPct", value: 0.20, label: "صحة +20%" },
    passiveName: "درع الهائج الأسود",
    passiveDesc: "يرفع الهجوم والصحة القصوى ويسحق دفاع الخصوم.",
    passiveEffect: { atkBonusPct: 0.15, hpBonusPct: 0.12, armorPen: 0.12 },
    signatureCharIds: ["guts", "asta"],
    desc: "كتلة فولاذ ضخمة لا يرفعها إلا محاربو القوة المطلقة.",
  },
  {
    index: 12,
    id: "kasaka_fang",
    name: "🩸 خناجر كاساكا — ملك الظلال",
    icon: "🩸",
    rarity: "سرية",
    price: 26000,
    minLevel: 0,
    baseAtk: 76,
    baseDef: 38,
    upgradeBase: 1700,
    sellable: true,
    gachaOnly: true,
    subStat: { type: "lifesteal", value: 0.14, label: "سرقة حياة +14%" },
    passiveName: "نزيف الظل المزدوج",
    passiveDesc: "سرقة حياة عالية + ضرر حرجة فائق + سرعة صياد من رتبة S!",
    passiveEffect: { lifesteal: 0.10, critRate: 0.12, critDmg: 0.24, spdBonus: 14 },
    signatureCharIds: ["sung_jinwoo"],
    desc: "سلاح التوقيع السري لملك الظلال — مستلهم من Solo Leveling!",
  },
  {
    index: 13,
    id: "heaven_earth_twin",
    name: "🔱 نصل السماء والأرض الأبدي",
    icon: "🔱",
    rarity: "سرية",
    price: 30000,
    minLevel: 0,
    baseAtk: 82,
    baseDef: 45,
    upgradeBase: 1900,
    sellable: true,
    gachaOnly: true,
    subStat: { type: "critDmg", value: 0.34, label: "ضرر حرجة +34%" },
    passiveName: "الفراغ المطلق (غو رين نو شو)",
    passiveDesc: "قمة أسلحة موساشي: هجوم وحرجة واختراق درع وشحن انفجار أسرع.",
    passiveEffect: { atkBonusPct: 0.18, critRate: 0.12, critDmg: 0.22, armorPen: 0.15, energyBonus: 15 },
    signatureCharIds: ["musashi_prime"],
    desc: "التحفة السرية المطلقة — سلاح التوقيع الأسمى لمياموتو موساشي الأوحد!",
  },
]);

const weaponById = new Map(WEAPON_CATALOG.map((w) => [w.id, w]));

// ─── بنرات الأسلحة الأسبوعية (2 سلاح توقيع مميزان + مسار مصيري 0/2 مثل Genshin Epitome Invocation) ───
export const WEAPON_BANNER_ROTATION = Object.freeze([
  {
    id: "wb_infinity_shadows",
    title: "⚔️ استدعاء السلاح: اللانهاية والظلال",
    featuredWeaponIds: ["infinity_orb", "kasaka_fang"],
    featuredEpicIds: ["shadow_blade", "crimson_naginata"],
  },
  {
    id: "wb_heaven_enma",
    title: "🔱 استدعاء السلاح: السماء والأرض وإنما",
    featuredWeaponIds: ["heaven_earth_twin", "enma_katana"],
    featuredEpicIds: ["shadow_blade", "crimson_naginata"],
  },
  {
    id: "wb_bankai_dragon",
    title: "🔥 استدعاء السلاح: البانكاي وقاتل التنانين",
    featuredWeaponIds: ["zangetsu_bankai", "dragonslayer_greatsword"],
    featuredEpicIds: ["shadow_blade", "crimson_naginata"],
  },
]);

export function getCurrentWeaponBanner(now = Date.now()) {
  const weekIdx = Math.floor(Number(now || Date.now()) / (7 * 24 * 60 * 60 * 1000));
  const banner = WEAPON_BANNER_ROTATION[Math.abs(weekIdx) % WEAPON_BANNER_ROTATION.length];
  const enrich = (id) => {
    const w = weaponById.get(id);
    if (!w) return null;
    return { ...w, rarityMeta: WEAPON_RARITIES[w.rarity] || WEAPON_RARITIES["نادرة"] };
  };
  return {
    ...banner,
    featuredWeapons: banner.featuredWeaponIds.map(enrich).filter(Boolean),
    featuredEpics: banner.featuredEpicIds.map(enrich).filter(Boolean),
  };
}

// ─── التفاعلات العنصرية (Elemental Reactions — Genshin Impact Style!) ───
export const ELEMENT_ADVANTAGE = Object.freeze({
  نار: "ريح",
  ريح: "برق",
  برق: "ماء",
  ماء: "نار",
  نور: "ظل",
  ظل: "نور",
});

export function resolveElementalReaction(atkEl, defEl) {
  const pair = new Set([atkEl, defEl]);
  if (pair.has("نار") && pair.has("ماء")) {
    return { key: "vaporize", name: "💨 تبخّر (Vaporize)", mult: 1.30, bonusPen: 0.05 };
  }
  if (pair.has("نار") && pair.has("برق")) {
    return { key: "overload", name: "💥 انفجار زائد (Overload)", mult: 1.24, bonusPen: 0.15 };
  }
  if (pair.has("برق") && pair.has("ماء")) {
    return { key: "electro_charged", name: "⚡ صعق كهربائي (Electro-Charged)", mult: 1.22, bonusPen: 0.10 };
  }
  if (pair.has("نور") && pair.has("ظل")) {
    return { key: "eclipse", name: "🌗 كسوف كوني (Eclipse)", mult: 1.32, bonusPen: 0.10 };
  }
  if (pair.has("ريح") && (pair.has("نار") || pair.has("ماء") || pair.has("برق"))) {
    return { key: "swirl", name: "🌪️ دوامة عنصرية (Swirl)", mult: 1.18, bonusPen: 0.05 };
  }
  return null;
}

const duelsById = new Map();
const activeDuelByPlayer = new Map();
const pairHistoryTracker = new Map();

function ensureDuelHistory() {
  if (!global.db) global.db = {};
  if (!Array.isArray(global.db.duelHistory)) global.db.duelHistory = [];
  return global.db.duelHistory;
}

function ensureWeaponGachaState(user) {
  if (!user.weaponGacha || typeof user.weaponGacha !== "object") {
    user.weaponGacha = {
      pityCounter: 0,
      epicPity: 0,
      totalPulls: 0,
      lastPullAt: 0,
      chartedWeaponId: null,
      chartedBannerId: null,
      fatePoints: 0,
      guaranteedFeatured: false,
    };
  }
  return user.weaponGacha;
}

export function computeWeaponStats(entry) {
  const tpl = weaponById.get(entry?.id) || WEAPON_CATALOG[0];
  const level = Math.max(1, Math.min(MAX_WEAPON_LEVEL, Number(entry?.level || 1)));
  const refinement = Math.max(1, Math.min(MAX_WEAPON_REFINEMENT, Number(entry?.refinement || 1)));
  const refineMult = 1 + (refinement - 1) * 0.25; // R1=1.0, R2=1.25, R3=1.5, R4=1.75, R5=2.0
  const rarityMeta = WEAPON_RARITIES[tpl.rarity] || WEAPON_RARITIES["عادية"];

  const atkBonus = Math.round((tpl.baseAtk + (level - 1) * 3) * (1 + (refinement - 1) * 0.08));
  const defBonus = Math.round((tpl.baseDef + (level - 1) * 2) * (1 + (refinement - 1) * 0.08));
  const isMax = level >= MAX_WEAPON_LEVEL;
  const upgradeCost = isMax ? 0 : tpl.upgradeBase * level;
  const upgradeInvestment = Math.round(((level - 1) * level) / 2 * tpl.upgradeBase);
  const sellValue = tpl.sellable
    ? Math.round(tpl.price * 0.55 + upgradeInvestment * 0.4 + (refinement - 1) * tpl.price * 0.25)
    : 0;

  const scaledSubStat = tpl.subStat
    ? {
        ...tpl.subStat,
        value: Number((tpl.subStat.value * refineMult).toFixed(3)),
      }
    : null;

  const scaledPassive = {};
  for (const [k, v] of Object.entries(tpl.passiveEffect || {})) {
    scaledPassive[k] = Number((v * refineMult).toFixed(3));
  }

  return {
    uid: entry?.uid || "starter_wood",
    id: tpl.id,
    name: tpl.name,
    icon: tpl.icon,
    rarity: tpl.rarity,
    rarityMeta,
    price: tpl.price,
    minLevel: tpl.minLevel,
    sellable: tpl.sellable,
    gachaOnly: Boolean(tpl.gachaOnly),
    level,
    refinement,
    refinementLabel: `R${refinement}`,
    refineMult,
    atkBonus,
    defBonus,
    subStat: scaledSubStat,
    passiveName: tpl.passiveName,
    passiveDesc: tpl.passiveDesc,
    passiveEffect: scaledPassive,
    signatureCharIds: tpl.signatureCharIds || [],
    upgradeCost,
    sellValue,
    isMax,
    isMaxRefined: refinement >= MAX_WEAPON_REFINEMENT,
  };
}

export function checkSignatureSynergy(char, weapon) {
  if (!char?.id || !weapon?.id) return { matched: false };
  const matches =
    char.signatureWeaponId === weapon.id ||
    (Array.isArray(weapon.signatureCharIds) && weapon.signatureCharIds.includes(char.id));
  if (!matches) return { matched: false };
  return {
    matched: true,
    label: `✨ توافق سلاح التوقيع (${weapon.name})`,
    atkPct: 0.20,
    critDmg: 0.12,
    skillDmg: 0.10,
  };
}

export function ensureWeaponsInventory(jid) {
  const user = ensureUserRecord(jid);
  if (!user) return null;

  if (!Array.isArray(user.weapons) || user.weapons.length === 0) {
    const legacyLevel = Math.max(1, Math.min(MAX_WEAPON_LEVEL, Number(user.weapon?.level || 1)));
    const starterUid = `wpn_${crypto.randomBytes(3).toString("hex")}`;
    user.weapons = [{ uid: starterUid, id: "wooden_sword", level: legacyLevel, refinement: 1, boughtAt: Date.now() }];
    user.equippedWeaponUid = starterUid;
    global.db?.touch?.();
  }

  for (const w of user.weapons) {
    if (!w.refinement) w.refinement = 1;
  }

  if (!user.equippedWeaponUid || !user.weapons.some((w) => w.uid === user.equippedWeaponUid)) {
    user.equippedWeaponUid = user.weapons[0].uid;
    global.db?.touch?.();
  }

  ensureWeaponGachaState(user);
  return { user, weapons: user.weapons, weaponGacha: user.weaponGacha };
}

export function getWeaponsInventory(jid) {
  const bag = ensureWeaponsInventory(jid);
  if (!bag) return { equippedUid: null, weapons: [] };
  const { user, weapons } = bag;
  return {
    equippedUid: user.equippedWeaponUid,
    weapons: weapons.map((w, idx) => ({
      slot: idx + 1,
      equipped: w.uid === user.equippedWeaponUid,
      ...computeWeaponStats(w),
    })),
  };
}

export function getWeaponInfo(jid) {
  const inv = getWeaponsInventory(jid);
  const eq = inv.weapons.find((w) => w.equipped) || inv.weapons[0];
  return eq || computeWeaponStats({ uid: "starter_wood", id: "wooden_sword", level: 1, refinement: 1 });
}

function parseNumSelector(raw) {
  const ascii = String(raw || "")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .trim();
  const n = Number(ascii);
  return Number.isInteger(n) ? n : null;
}

// ─── المسار المصيري وبنر سحب الأسلحة (75/25 + Epitomized Path 0/2 — مثل Genshin / HSR) ───
export function getWeaponBannerStatus(jid, now = Date.now()) {
  const bag = ensureWeaponsInventory(jid);
  const banner = getCurrentWeaponBanner(now);
  if (!bag) return { banner, pityCounter: 0, hardPity: WEAPON_HARD_PITY, fatePoints: 0, chartedWeapon: null };
  const wg = bag.weaponGacha;
  if (wg.chartedBannerId && wg.chartedBannerId !== banner.id) {
    wg.chartedBannerId = banner.id;
    wg.chartedWeaponId = null;
    wg.fatePoints = 0;
  }
  const chartedWeapon = wg.chartedWeaponId ? weaponById.get(wg.chartedWeaponId) || null : null;
  return {
    banner,
    pityCounter: Number(wg.pityCounter || 0),
    epicPity: Number(wg.epicPity || 0),
    softPity: WEAPON_SOFT_PITY,
    hardPity: WEAPON_HARD_PITY,
    inSoftPity: Number(wg.pityCounter || 0) >= WEAPON_SOFT_PITY - 1,
    totalPulls: Number(wg.totalPulls || 0),
    fatePoints: Number(wg.fatePoints || 0),
    maxFatePoints: MAX_FATE_POINTS,
    chartedWeapon,
    guaranteedFeatured: Boolean(wg.guaranteedFeatured),
  };
}

export function setEpitomizedPath(jid, selector, now = Date.now()) {
  const bag = ensureWeaponsInventory(jid);
  if (!bag) return { ok: false, error: "تعذّر العثور على حسابك." };
  const banner = getCurrentWeaponBanner(now);
  const wg = bag.weaponGacha;

  const num = parseNumSelector(selector);
  const norm = normalizeArabic(String(selector || "").trim());
  const chosen =
    (num === 1 || num === 2 ? banner.featuredWeapons[num - 1] : null) ||
    banner.featuredWeapons.find((w) => w.id === selector || normalizeArabic(w.name).includes(norm));

  if (!chosen) {
    const opts = banner.featuredWeapons.map((w, i) => `${i + 1}. ${w.name}`).join("\n");
    return {
      ok: false,
      error: `🎯 اختر أحد سلاحي البنر الحاليين للمسار المصيري:\n${opts}\nمثال: *.مسار_السلاح 1*`,
    };
  }

  const changed = wg.chartedWeaponId !== chosen.id || wg.chartedBannerId !== banner.id;
  wg.chartedBannerId = banner.id;
  wg.chartedWeaponId = chosen.id;
  if (changed) wg.fatePoints = 0;
  global.db?.touch?.();
  try { global.db?.flushSync?.(); } catch {}

  return { ok: true, banner, chartedWeapon: chosen, fatePoints: wg.fatePoints };
}

function executeSingleWeaponRoll({ jid, user, weapons, wg, banner, costPerPull, now, forceWeaponId = null, forceMinEpic = false }) {
  const pityBefore = Number(wg.pityCounter || 0);
  const epicBefore = Number(wg.epicPity || 0);

  let picked = forceWeaponId ? weaponById.get(forceWeaponId) : null;
  let pathResult = null;

  if (!picked) {
    let rarity = "نادرة";
    if (pityBefore >= WEAPON_HARD_PITY - 1) {
      rarity = "أسطورية";
    } else if (pityBefore >= WEAPON_SOFT_PITY - 1) {
      const steps = pityBefore - (WEAPON_SOFT_PITY - 2);
      const chance = Math.min(92, 10 + steps * 11);
      if (Math.random() * 100 < chance) rarity = "أسطورية";
    }
    if (rarity !== "أسطورية") {
      if (forceMinEpic || epicBefore >= WEAPON_EPIC_PITY - 1) {
        rarity = Math.random() < 0.14 ? "أسطورية" : "ملحمية";
      } else {
        const r = Math.random() * 100;
        rarity = r < 7 ? "أسطورية" : r < 30 ? "ملحمية" : "نادرة";
      }
    }

    if (rarity === "أسطورية") {
      const charted = wg.chartedBannerId === banner.id && wg.chartedWeaponId ? weaponById.get(wg.chartedWeaponId) : null;
      // 1) المسار المصيري 2/2 Fate Points -> مضمون 100% السلاح المحدد!
      if (charted && Number(wg.fatePoints || 0) >= MAX_FATE_POINTS) {
        picked = charted;
        wg.fatePoints = 0;
        wg.guaranteedFeatured = false;
        pathResult = "epitomized_guaranteed";
      } else {
        // 2) قاعدة 75/25 (مثل Genshin & HSR Weapon Banners!)
        const isFeatured = wg.guaranteedFeatured || Math.random() < 0.75;
        if (isFeatured && banner.featuredWeapons.length) {
          picked = banner.featuredWeapons[Math.floor(Math.random() * banner.featuredWeapons.length)];
          wg.guaranteedFeatured = false;
          pathResult = "featured_75";
        } else {
          const standard5 = WEAPON_CATALOG.filter(
            (w) => (w.rarity === "أسطورية" || w.rarity === "سرية") && !banner.featuredWeaponIds.includes(w.id)
          );
          picked = standard5[Math.floor(Math.random() * standard5.length)] || banner.featuredWeapons[0];
          wg.guaranteedFeatured = true;
          pathResult = "offbanner_25";
        }

        if (charted) {
          if (picked.id === charted.id) {
            wg.fatePoints = 0;
            pathResult = "charted_won";
          } else {
            wg.fatePoints = Math.min(MAX_FATE_POINTS, Number(wg.fatePoints || 0) + 1);
          }
        }
      }
    } else if (rarity === "ملحمية") {
      const epics = WEAPON_CATALOG.filter((w) => w.rarity === "ملحمية");
      picked = epics[Math.floor(Math.random() * epics.length)] || WEAPON_CATALOG[3];
    } else {
      const rares = WEAPON_CATALOG.filter((w) => w.rarity === "نادرة");
      picked = rares[Math.floor(Math.random() * rares.length)] || WEAPON_CATALOG[1];
    }
  }

  const isFiveStar = picked.rarity === "أسطورية" || picked.rarity === "سرية";
  const isFourPlus = picked.rarity === "ملحمية" || isFiveStar;
  wg.totalPulls = Number(wg.totalPulls || 0) + 1;
  wg.pityCounter = isFiveStar ? 0 : pityBefore + 1;
  wg.epicPity = isFourPlus ? 0 : epicBefore + 1;

  const rMeta = WEAPON_RARITIES[picked.rarity] || WEAPON_RARITIES["نادرة"];
  grantStarDust(jid, rMeta.dust);

  // هل يملك اللاعب السلاح بالفعل؟ -> صقل تلقائي R1 → R5 (أو استرداد سخي عند R5!)
  const existingIdx = weapons.findIndex((w) => w.id === picked.id);
  if (existingIdx >= 0) {
    const existing = weapons[existingIdx];
    const curRef = Number(existing.refinement || 1);
    const maxRefined = curRef >= MAX_WEAPON_REFINEMENT;
    if (!maxRefined) {
      existing.refinement = curRef + 1;
    }
    const refund = Math.round(costPerPull * (maxRefined ? 0.45 : 0.2));
    user.cookies = (Number(user.cookies) || 0) + refund;
    grantMaterials(jid, { essence: isFiveStar ? 3 : 1, spiritStone: isFiveStar ? 1 : 0 });

    return {
      weapon: computeWeaponStats(existing),
      slot: existingIdx + 1,
      isNew: false,
      autoRefined: !maxRefined,
      maxRefined,
      refundCookies: refund,
      pathResult,
      dustGained: rMeta.dust,
    };
  }

  const uid = `wpn_${crypto.randomBytes(3).toString("hex")}`;
  const entry = { uid, id: picked.id, level: 1, refinement: 1, boughtAt: now };
  weapons.push(entry);

  const curEq = getWeaponInfo(jid);
  const newStats = computeWeaponStats(entry);
  let autoEquipped = false;
  if (newStats.atkBonus > curEq.atkBonus) {
    user.equippedWeaponUid = uid;
    autoEquipped = true;
  }

  return {
    weapon: newStats,
    slot: weapons.length,
    isNew: true,
    autoRefined: false,
    autoEquipped,
    refundCookies: 0,
    pathResult,
    dustGained: rMeta.dust,
  };
}

export async function pullWeapon(jid, { now = Date.now(), free = false, forceWeaponId = null } = {}) {
  const { locked, result } = await withLock(`weapon:pull:${jid}`, () => {
    const bag = ensureWeaponsInventory(jid);
    if (!bag) return { ok: false, error: "تعذّر العثور على حسابك." };
    const { user, weapons, weaponGacha: wg } = bag;

    if (weapons.length >= MAX_WEAPONS_INVENTORY) {
      return { ok: false, error: `🎒 ترسانة أسلحتك ممتلئة (${MAX_WEAPONS_INVENTORY}). بع أو اصقل أسلحتك أولاً.` };
    }

    const waitMs = Number(wg.lastPullAt || 0) + WEAPON_PULL_COOLDOWN_MS - now;
    if (!free && waitMs > 0) {
      return { ok: false, cooldown: true, error: `⏳ انتظر *${Math.ceil(waitMs / 1000)}* ثوانٍ قبل سحب السلاح التالي.` };
    }

    const cost = free ? 0 : WEAPON_PULL_COST;
    const balance = Number(user.cookies || 0);
    if (balance < cost) {
      return { ok: false, error: `🍪 رصيدك غير كافٍ لسحب سلاح!\nالتكلفة: *${cost}* كوكيز · رصيدك: *${balance}* كوكيز.` };
    }

    const banner = getCurrentWeaponBanner(now);
    if (wg.chartedBannerId && wg.chartedBannerId !== banner.id) {
      wg.chartedBannerId = banner.id;
      wg.chartedWeaponId = null;
      wg.fatePoints = 0;
    }

    user.cookies = balance - cost;
    if (!free) wg.lastPullAt = now;

    const roll = executeSingleWeaponRoll({
      jid,
      user,
      weapons,
      wg,
      banner,
      costPerPull: cost,
      now,
      forceWeaponId,
    });

    global.db?.touch?.();
    try { global.db?.flushSync?.(); } catch {}

    return {
      ok: true,
      banner,
      cost,
      ...roll,
      pityCounter: wg.pityCounter,
      fatePoints: wg.fatePoints,
      remainingCookies: user.cookies || 0,
    };
  });

  if (locked) return { ok: false, error: "⏳ جاري تنفيذ سحب السلاح، انتظر لحظة." };
  return result;
}

export async function pullMultiWeapons(jid, { count = 10, now = Date.now(), free = false } = {}) {
  const pullsCount = Math.max(2, Math.min(10, Number(count || 10)));
  const { locked, result } = await withLock(`weapon:pull:${jid}`, () => {
    const bag = ensureWeaponsInventory(jid);
    if (!bag) return { ok: false, error: "تعذّر العثور على حسابك." };
    const { user, weapons, weaponGacha: wg } = bag;

    const waitMs = Number(wg.lastPullAt || 0) + WEAPON_PULL_COOLDOWN_MS - now;
    if (!free && waitMs > 0) {
      return { ok: false, cooldown: true, error: `⏳ انتظر *${Math.ceil(waitMs / 1000)}* ثوانٍ قبل السحب التالي.` };
    }

    const totalCost = free ? 0 : Math.round(WEAPON_PULL_COST * pullsCount * 0.9);
    const costPerPull = Math.round(totalCost / pullsCount);
    const balance = Number(user.cookies || 0);
    if (balance < totalCost) {
      return {
        ok: false,
        error: `🍪 رصيدك غير كافٍ للسحب العشري للأسلحة!\nالتكلفة بخصم 10%: *${totalCost}* كوكيز · رصيدك: *${balance}* كوكيز.`,
      };
    }

    const banner = getCurrentWeaponBanner(now);
    if (wg.chartedBannerId && wg.chartedBannerId !== banner.id) {
      wg.chartedBannerId = banner.id;
      wg.chartedWeaponId = null;
      wg.fatePoints = 0;
    }

    user.cookies = balance - totalCost;
    if (!free) wg.lastPullAt = now;

    const results = [];
    let gotEpicPlus = false;
    for (let i = 0; i < pullsCount; i++) {
      const roll = executeSingleWeaponRoll({
        jid,
        user,
        weapons,
        wg,
        banner,
        costPerPull,
        now: now + i,
        forceMinEpic: i === pullsCount - 1 && !gotEpicPlus,
      });
      if (["ملحمية", "أسطورية", "سرية"].includes(roll.weapon.rarity)) gotEpicPlus = true;
      results.push(roll);
    }

    global.db?.touch?.();
    try { global.db?.flushSync?.(); } catch {}

    const best = [...results].sort(
      (a, b) => (b.weapon.rarityMeta.rank - a.weapon.rarityMeta.rank) || (b.weapon.atkBonus - a.weapon.atkBonus)
    )[0];

    return {
      ok: true,
      banner,
      pullsCount,
      totalCost,
      results,
      best,
      pityCounter: wg.pityCounter,
      fatePoints: wg.fatePoints,
      remainingCookies: user.cookies || 0,
    };
  });

  if (locked) return { ok: false, error: "⏳ جاري تنفيذ السحب العشري للأسلحة، انتظر لحظة." };
  return result;
}

/**
 * صقل / تكرير السلاح يدوياً (Weapon Refinement R1 → R5) بدمج نسخة مطابقة من .اسلحتي.
 */
export async function refineWeapon(jid, baseSelector, fodderSelector = null) {
  if (activeDuelByPlayer.has(jid)) {
    return { ok: false, error: "⚔️ لا يمكنك صقل الأسلحة أثناء وجود مبارزة نشطة!" };
  }
  const { locked, result } = await withLock(`weapon:refine:${jid}`, () => {
    const bag = ensureWeaponsInventory(jid);
    if (!bag) return { ok: false, error: "تعذّر العثور على حسابك." };
    const { user, weapons } = bag;

    const findIdx = (sel) => {
      if (!sel) return -1;
      const num = parseNumSelector(sel);
      if (num !== null && num >= 1 && num <= weapons.length) return num - 1;
      const norm = normalizeArabic(String(sel));
      return weapons.findIndex((w) => w.uid === sel || w.id === sel || normalizeArabic(computeWeaponStats(w).name).includes(norm));
    };

    const baseIdx = baseSelector ? findIdx(baseSelector) : weapons.findIndex((w) => w.uid === user.equippedWeaponUid);
    if (baseIdx === -1) return { ok: false, error: "❌ لم يتم العثور على السلاح الأساسي (*.اسلحتي*)." };

    const baseEntry = weapons[baseIdx];
    const baseStats = computeWeaponStats(baseEntry);
    if (baseStats.isMaxRefined) {
      return { ok: false, error: `✨ *${baseStats.name}* وصل بالفعل لأقصى رتبة صقل (*R${MAX_WEAPON_REFINEMENT}*)!` };
    }

    let fodderIdx = -1;
    if (fodderSelector) {
      fodderIdx = findIdx(fodderSelector);
    } else {
      fodderIdx = weapons.findIndex((w, i) => i !== baseIdx && w.id === baseEntry.id);
    }

    if (fodderIdx === -1 || fodderIdx === baseIdx) {
      return {
        ok: false,
        error: `⚠️ تحتاج إلى نسخة ثانية مطابقة من *${baseStats.name}* في مخزونك لصقله إلى *R${baseStats.refinement + 1}*!`,
      };
    }

    const fodderEntry = weapons[fodderIdx];
    if (fodderEntry.id !== baseEntry.id) {
      return { ok: false, error: "❌ يجب أن يكون السلاحان من نفس النوع تماماً لإتمام الصقل (Refinement)!" };
    }

    const addedRanks = Math.max(1, Number(fodderEntry.refinement || 1));
    baseEntry.refinement = Math.min(MAX_WEAPON_REFINEMENT, Number(baseEntry.refinement || 1) + addedRanks);
    weapons.splice(fodderIdx, 1);
    if (user.equippedWeaponUid === fodderEntry.uid) {
      user.equippedWeaponUid = baseEntry.uid;
    }

    global.db?.touch?.();
    try { global.db?.flushSync?.(); } catch {}
    return { ok: true, weapon: computeWeaponStats(baseEntry), previousRank: baseStats.refinement };
  });

  if (locked) return { ok: false, error: "⏳ جاري صقل السلاح، انتظر لحظة." };
  return result;
}

export async function buyWeapon(jid, selector) {
  const raw = String(selector || "").trim();
  if (!raw) return { ok: false, error: "اكتب رقم السلاح من *.متجر_الاسلحة*. مثال: *.شراء_سلاح 2*" };

  const num = parseNumSelector(raw);
  const norm = normalizeArabic(raw);
  const shopPool = WEAPON_CATALOG.filter((w) => !w.gachaOnly);
  const tpl =
    (num !== null ? shopPool.find((w) => w.index === num) : null) ||
    shopPool.find((w) => w.id === raw || normalizeArabic(w.name).includes(norm));

  if (!tpl) return { ok: false, error: "❌ السلاح غير موجود في المتجر. اعرض الأسلحة عبر *.متجر_الاسلحة* (أو *.بنر_الاسلحة* للأسلحة الحصرية)." };
  if (tpl.price <= 0) return { ok: false, error: "🗡️ سيف التدريب الخشبي مجاني وموجود لديك بالفعل!" };

  const { locked, result } = await withLock(`weapon:buy:${jid}`, () => {
    const bag = ensureWeaponsInventory(jid);
    if (!bag) return { ok: false, error: "تعذّر العثور على حسابك." };
    const { user, weapons } = bag;

    if (weapons.length >= MAX_WEAPONS_INVENTORY) {
      return { ok: false, error: `مخزون الأسلحة ممتلئ (${MAX_WEAPONS_INVENTORY}). بع سلاحاً عبر *.بيع_سلاح* أو اصقله عبر *.صقل_سلاح* أولاً.` };
    }

    const rank = syncUserRank(user);
    if (rank.level < tpl.minLevel) {
      return {
        ok: false,
        levelLocked: true,
        error: `🔒 *${tpl.name}* يتطلب مستوى الساموراي *Lv.${tpl.minLevel}* فأعلى (مستواك الحالي: Lv.${rank.level}).`,
      };
    }

    const balance = Number(user.cookies || 0);
    if (balance < tpl.price) {
      return {
        ok: false,
        error: `🍪 رصيدك غير كافٍ لشراء *${tpl.name}*!\nالسعر: *${tpl.price}* كوكيز · رصيدك الحالي: *${balance}* كوكيز.`,
      };
    }

    const uid = `wpn_${crypto.randomBytes(3).toString("hex")}`;
    const entry = { uid, id: tpl.id, level: 1, refinement: 1, boughtAt: Date.now() };
    user.cookies = balance - tpl.price;
    weapons.push(entry);

    const currentEq = getWeaponInfo(jid);
    const boughtStats = computeWeaponStats(entry);
    let autoEquipped = false;
    if (boughtStats.atkBonus > currentEq.atkBonus) {
      user.equippedWeaponUid = uid;
      autoEquipped = true;
    }

    global.db?.touch?.();
    return {
      ok: true,
      weapon: boughtStats,
      slot: weapons.length,
      autoEquipped,
      remainingCookies: user.cookies || 0,
    };
  });

  if (locked) return { ok: false, error: "⏳ جاري إتمام عملية الشراء، انتظر لحظة." };
  return result;
}

export async function sellWeapon(jid, selector, { confirm = false } = {}) {
  if (activeDuelByPlayer.has(jid)) {
    return { ok: false, error: "⚔️ لا يمكنك بيع أسلحتك أثناء وجود مبارزة نشطة!" };
  }
  const raw = String(selector || "").trim();
  if (!raw) return { ok: false, error: "اكتب رقم السلاح من *.اسلحتي*. مثال: *.بيع_سلاح 2*" };

  const { locked, result } = await withLock(`weapon:sell:${jid}`, () => {
    const bag = ensureWeaponsInventory(jid);
    if (!bag) return { ok: false, error: "تعذّر العثور على حسابك." };
    const { user, weapons } = bag;

    const num = parseNumSelector(raw);
    const norm = normalizeArabic(raw);
    let idx = -1;
    if (num !== null && num >= 1 && num <= weapons.length) {
      idx = num - 1;
    } else {
      idx = weapons.findIndex((w) => {
        const st = computeWeaponStats(w);
        return w.uid === raw || w.id === raw || normalizeArabic(st.name).includes(norm);
      });
    }
    if (idx === -1) return { ok: false, error: "❌ لم يتم العثور على هذا السلاح في مخزونك (*.اسلحتي*)." };

    const stats = computeWeaponStats(weapons[idx]);
    if (!stats.sellable || stats.sellValue <= 0) {
      return { ok: false, error: "🔒 لا يمكن بيع سيف التدريب الخشبي الأساسي." };
    }

    // 🛡️ حماية جديدة (RPG Overhaul): منع بيع السلاح المُجهَّز دون تأكيد صريح.
    // السلوك القديم كان يعيد التجهيز تلقائياً — الآن نطلب كلمة "تأكيد" أولاً.
    const isEquipped = user.equippedWeaponUid === weapons[idx].uid;
    if (isEquipped && !confirm) {
      return {
        ok: false,
        needsConfirm: true,
        weapon: stats,
        sellValue: stats.sellValue,
        error: `⚠️ *${stats.name}* (Lv.${stats.level}) هو سلاحك *المُجهَّز* حالياً!\nللبيع أعد الأمر مضافاً إليه كلمة *تأكيد*:\n*.بيع_سلاح ${num !== null ? num : raw} تأكيد*\n💰 قيمة البيع: *${stats.sellValue}* كوكيز`,
      };
    }

    const [removed] = weapons.splice(idx, 1);
    if (user.equippedWeaponUid === removed.uid) {
      const best = [...weapons].sort((a, b) => computeWeaponStats(b).atkBonus - computeWeaponStats(a).atkBonus)[0];
      user.equippedWeaponUid = best?.uid || null;
    }

    // 📒 الطبقة المالية الموحدة: تسجيل إلزامي في دفتر المعاملات.
    user.cookies = (Number(user.cookies) || 0) + stats.sellValue;
    recordTransaction(jid, {
      type: "weapon_sell",
      direction: "in",
      amount: stats.sellValue,
      note: `بيع ${stats.name} (Lv.${stats.level})`,
    });
    global.db?.touch?.();
    return { ok: true, sold: stats, gainedCookies: stats.sellValue, balance: user.cookies };
  });

  if (locked) return { ok: false, error: "⏳ جاري تنفيذ عملية البيع، انتظر لحظة." };
  return result;
}

export function equipWeapon(jid, selector) {
  if (activeDuelByPlayer.has(jid)) {
    return { ok: false, error: "⚔️ لا يمكنك تبديل السلاح أثناء مبارزة نشطة!" };
  }
  const bag = ensureWeaponsInventory(jid);
  if (!bag) return { ok: false, error: "تعذّر العثور على حسابك." };
  const { user, weapons } = bag;

  const num = parseNumSelector(selector);
  const norm = normalizeArabic(String(selector || "").trim());
  let idx = -1;
  if (num !== null && num >= 1 && num <= weapons.length) {
    idx = num - 1;
  } else if (norm) {
    idx = weapons.findIndex((w) => normalizeArabic(computeWeaponStats(w).name).includes(norm));
  }
  if (idx === -1) return { ok: false, error: "❌ لم يتم العثور على السلاح. اعرض أرقام أسلحتك عبر *.اسلحتي*." };

  user.equippedWeaponUid = weapons[idx].uid;
  global.db?.touch?.();
  return { ok: true, weapon: computeWeaponStats(weapons[idx]) };
}

export async function upgradeWeapon(jid) {
  const { locked, result } = await withLock(`weapon:up:${jid}`, () => {
    const bag = ensureWeaponsInventory(jid);
    if (!bag) return { ok: false, error: "تعذّر العثور على حسابك." };
    const { user, weapons } = bag;

    const entry = weapons.find((w) => w.uid === user.equippedWeaponUid) || weapons[0];
    const info = computeWeaponStats(entry);
    if (info.isMax) {
      return { ok: false, error: `✨ سلاحك *${info.name}* وصل إلى أقصى مستوى (Lv.${MAX_WEAPON_LEVEL})!` };
    }
    const balance = Number(user.cookies || 0);
    if (balance < info.upgradeCost) {
      return {
        ok: false,
        error: `🍪 تحتاج *${info.upgradeCost}* كوكيز لتطوير *${info.name}* إلى Lv.${info.level + 1} (رصيدك: ${balance}).`,
      };
    }
    user.cookies = balance - info.upgradeCost;
    entry.level = info.level + 1;
    global.db?.touch?.();
    const updated = computeWeaponStats(entry);
    return { ok: true, weapon: updated, cost: info.upgradeCost, remainingCookies: user.cookies || 0 };
  });
  if (locked) return { ok: false, error: "⏳ جاري تطوير سلاحك، انتظر لحظة." };
  return result;
}

/**
 * يبني المقاتل الكامل بدمج: الشخصية (الأبراج C1–C6) + السلاح (الصقل R1–R5 + التوقيع + القدرة السلبية) + الآثار (2pc/4pc) + الفريق (التناغم العنصري والدعم).
 */
export function buildCombatProfile(jid, displayName = "") {
  const user = ensureUserRecord(jid, displayName);
  const team = getPlayerTeam(jid);
  const char = team.leader || getFavoriteOrBestCharacter(jid);
  const weapon = getWeaponInfo(jid);
  const art = getEquippedArtifactsSummary(jid);
  const signature = checkSignatureSynergy(char, weapon);
  const samuraiLevel = Number(user?.level || 0);

  const wp = weapon.passiveEffect || {};
  const ws = weapon.subStat || null;
  const ab = art.bonuses || {};
  const rb = team.resonance?.bonus || {};

  const hpPct = (wp.hpBonusPct || 0) + (ws?.type === "hpPct" ? ws.value : 0) + (ab.hpPct || 0) + (rb.hpPct || 0);
  const atkPct =
    (wp.atkBonusPct || 0) +
    (ws?.type === "atkPct" ? ws.value : 0) +
    (ab.atkPct || 0) +
    (rb.atkPct || 0) +
    (signature.matched ? signature.atkPct : 0);
  const defPct = (wp.defBonusPct || 0) + (ab.defPct || 0) + (rb.defPct || 0);
  const spdPct = (ab.spdPct || 0) + (rb.spdPct || 0);

  // ⚖️ موازنة القوة: الإحصائيات القاعدية تُدمج مع خط الأساس القصصي للشخصية
  // (الندرة لا تحدد القوة وحدها — راجع balancedBaseStats في core/gacha.js)
  const bal = balancedBaseStats(char || {});
  const baseHp = bal.hp + samuraiLevel * 5 + (team.supportBonuses?.hp || 0);
  const baseAtk = bal.atk + weapon.atkBonus + Math.floor(samuraiLevel * 1.2) + (team.supportBonuses?.atk || 0);
  const baseDef = bal.def + weapon.defBonus + Math.floor(samuraiLevel * 0.8) + (team.supportBonuses?.def || 0);
  const baseSpd = bal.spd + (wp.spdBonus || 0) + (ws?.type === "spd" ? ws.value : 0) + (ab.spd || 0) + (team.supportBonuses?.spd || 0);
  const storyTier = getStoryPowerTier(char);

  const maxHp = Math.round(baseHp * (1 + hpPct));
  const atk = Math.round(baseAtk * (1 + atkPct));
  const def = Math.round(baseDef * (1 + defPct));
  const spd = Math.round(baseSpd * (1 + spdPct));

  const critRate = Math.min(
    0.9,
    Number(
      (
        (char?.critRate || 0.12) +
        (wp.critRate || 0) +
        (ws?.type === "critRate" ? ws.value : 0) +
        (ab.critRate || 0) +
        (rb.critRate || 0)
      ).toFixed(3)
    )
  );
  const critDmg = Number(
    (
      (char?.critDmg || 1.5) +
      (wp.critDmg || 0) +
      (ws?.type === "critDmg" ? ws.value : 0) +
      (ab.critDmg || 0) +
      (rb.critDmg || 0) +
      (signature.matched ? signature.critDmg : 0)
    ).toFixed(2)
  );
  const skillDmgBonus =
    (char?.skillDmgBonus || 0) +
    (wp.skillDmg || 0) +
    (ws?.type === "skillDmg" ? ws.value : 0) +
    (ab.skillDmg || 0) +
    (rb.skillDmg || 0) +
    (signature.matched ? signature.skillDmg : 0);
  const armorPen = Math.min(
    0.65,
    (char?.armorPen || 0) +
      (wp.armorPen || 0) +
      (ws?.type === "armorPen" ? ws.value : 0) +
      (ab.armorPen || 0) +
      (rb.armorPen || 0)
  );
  const lifesteal = Math.min(
    0.35,
    (wp.lifesteal || 0) + (ws?.type === "lifesteal" ? ws.value : 0) + (ab.lifesteal || 0) + (rb.lifesteal || 0)
  );
  const dmgReduction = Math.min(0.35, (wp.dmgReduction || 0) + (ab.dmgReduction || 0));
  const regenPct = Math.min(0.15, (ab.regenPct || 0) + (rb.regenPct || 0));
  const energyBonus = (char?.energyBonus || 0) + (wp.energyBonus || 0);

  return {
    jid,
    name: displayName || user?.name || user?.samurai?.displayName || jid.split("@")[0],
    charName: char ? `${char.name} (Lv.${char.level}${char.awakening ? ` C${char.awakening}` : ""})` : "متدرب الساموراي",
    charId: char?.id || null,
    charRarity: char ? char.rarity : "عادية",
    powerTier: storyTier,
    powerTierLabel: POWER_TIER_LABELS[storyTier] || "⚔️ ماهر",
    element: char ? char.element : "ريح",
    role: char ? char.role : "مهاجم",
    skillName: char ? char.skill : "ضربة الكاتانا الحاسمة",
    weaponName: `${weapon.name} (Lv.${weapon.level} ${weapon.refinementLabel})`,
    signatureMatched: signature.matched,
    resonanceName: team.resonance ? `${team.resonance.icon} ${team.resonance.name}` : null,
    activeSetsCount: art.activeSets.length,
    maxHp,
    hp: maxHp,
    atk,
    def,
    spd,
    critRate,
    critDmg,
    skillDmgBonus,
    armorPen,
    lifesteal,
    dmgReduction,
    regenPct,
    energyBonus,
    energy: 0,
    elementAura: null,
    defending: false,
    skillCooldown: 0,
  };
}

export function cleanupExpiredDuels(now = Date.now()) {
  const expired = [];
  for (const [id, duel] of duelsById) {
    if (duel.status === "pending" && duel.expiresAt <= now) {
      duelsById.delete(id);
      activeDuelByPlayer.delete(duel.p1.jid);
      activeDuelByPlayer.delete(duel.p2.jid);
      expired.push(duel);
    } else if (duel.status === "active" && duel.lastActionAt + TURN_TIMEOUT_MS <= now) {
      duelsById.delete(id);
      activeDuelByPlayer.delete(duel.p1.jid);
      activeDuelByPlayer.delete(duel.p2.jid);
      expired.push(duel);
    }
  }
  return expired;
}

export function getActiveDuelForPlayer(jid, now = Date.now()) {
  cleanupExpiredDuels(now);
  const id = activeDuelByPlayer.get(jid);
  if (!id) return null;
  return duelsById.get(id) || null;
}

export function createDuelChallenge({ chatId, challengerJid, challengerName = "", targetJid, targetName = "", now = Date.now() }) {
  cleanupExpiredDuels(now);
  if (!chatId || !challengerJid || !targetJid) {
    return { ok: false, error: "يجب منشن عضو داخل المجموعة لتحدّيه في مبارزة." };
  }
  if (challengerJid === targetJid) {
    return { ok: false, error: "لا يمكنك مبارزة نفسك!" };
  }
  if (activeDuelByPlayer.has(challengerJid)) {
    return { ok: false, error: "⚔️ لديك مبارزة أو تحدٍ نشط بالفعل. أنهِه أو ارفضه أولاً." };
  }
  if (activeDuelByPlayer.has(targetJid)) {
    return { ok: false, error: "⚔️ هذا العضو مشغول حالياً بمبارزة أو تحدٍ آخر." };
  }

  const id = `duel_${crypto.randomBytes(3).toString("hex")}`;
  const p1 = buildCombatProfile(challengerJid, challengerName);
  const p2 = buildCombatProfile(targetJid, targetName);

  const duel = {
    id,
    chatId,
    status: "pending",
    p1,
    p2,
    turnJid: challengerJid,
    round: 1,
    createdAt: now,
    expiresAt: now + CHALLENGE_TIMEOUT_MS,
    lastActionAt: now,
    log: [],
  };

  duelsById.set(id, duel);
  activeDuelByPlayer.set(challengerJid, id);
  activeDuelByPlayer.set(targetJid, id);
  return { ok: true, duel };
}

export async function acceptDuel(targetJid, { now = Date.now() } = {}) {
  cleanupExpiredDuels(now);
  const duel = getActiveDuelForPlayer(targetJid, now);
  if (!duel || duel.status !== "pending") {
    return { ok: false, error: "📭 لا يوجد تحدي مبارزة معلّق موجه إليك حالياً." };
  }
  if (duel.p2.jid !== targetJid) {
    return { ok: false, error: "⛔ فقط الطرف المتحدَّى يمكنه قبول المبارزة." };
  }

  const { locked, result } = await withLock(`duel:state:${duel.id}`, () => {
    if (duel.status !== "pending") return { ok: false, error: "بدأت المبارزة بالفعل أو انتهت مهلتها." };
    duel.status = "active";
    duel.lastActionAt = now;
    // ⚔️ السرعة تحدد من يبدأ (كانت حقل ميت — خطأ 2 من التدقيق)
    duel.turnJid = decideFirstTurnJid(duel.p1, duel.p2);
    return { ok: true, duel };
  });
  if (locked) return { ok: false, error: "⏳ انتظر لحظة." };
  return result;
}

// ⚖️ نظام موازنة فرق القوى القصصية (نظام "الملكي المظلوم"):
// عندما يكون فرق الطبقات القصصية >= 2 يحصل الطرف الأضعف على تعويضات ليجعل المعارك عادلة
// والندرة أو الطبقة القصصية وحدها لا تحسم النتيجة.
export function duelBalanceFactors(tierA, tierB) {
  const ta = Number(tierA) || 2;
  const tb = Number(tierB) || 2;
  const gap = Math.abs(ta - tb);
  const none = { dmgMult: 1, takenMult: 1, critBonus: 0 };
  if (gap < 1) return { a: none, b: none };
  // فرق طبقة واحدة: تعويض خفيف يمنع النتائج الحتمية دون قلب المعركة
  if (gap === 1) {
    const mild = { dmgMult: 1.25, takenMult: 0.9, critBonus: 0.03 };
    return ta < tb ? { a: mild, b: none } : { a: none, b: mild };
  }
  const capped = Math.min(gap, 3);
  const weak = {
    dmgMult: 1 + 0.25 * capped,
    takenMult: 1 - 0.1 * capped,
    critBonus: 0.05 * (gap - 1),
  };
  if (ta < tb) return { a: weak, b: none };
  return { a: none, b: weak };
}

// ⚔️ من يملك سرعة أعلى يبدأ المعركة (التعادل لمصلحة المتحدّي p1)
export function decideFirstTurnJid(p1, p2) {
  return Number(p2?.spd || 0) > Number(p1?.spd || 0) ? p2.jid : p1.jid;
}

export function rejectDuel(actorJid, { now = Date.now() } = {}) {
  cleanupExpiredDuels(now);
  const duel = getActiveDuelForPlayer(actorJid, now);
  if (!duel) return { ok: false, error: "📭 لا توجد لديك مبارزة نشطة أو تحدٍ معلّق." };
  if (duel.p1.jid !== actorJid && duel.p2.jid !== actorJid) {
    return { ok: false, error: "⛔ لست طرفاً في هذه المبارزة." };
  }
  const wasActive = duel.status === "active";
  duelsById.delete(duel.id);
  activeDuelByPlayer.delete(duel.p1.jid);
  activeDuelByPlayer.delete(duel.p2.jid);
  return { ok: true, duel, wasActive };
}

function isPairFarming(jidA, jidB, now = Date.now()) {
  const pairKey = [jidA, jidB].sort().join("::");
  const list = (pairHistoryTracker.get(pairKey) || []).filter((t) => now - t < PAIR_FARM_WINDOW_MS);
  pairHistoryTracker.set(pairKey, list);
  if (list.length >= PAIR_FARM_LIMIT) return true;
  list.push(now);
  return false;
}

export async function performDuelAction(actorJid, action, { now = Date.now() } = {}) {
  cleanupExpiredDuels(now);
  const duel = getActiveDuelForPlayer(actorJid, now);
  if (!duel || duel.status !== "active") {
    return { ok: false, error: "📭 لست في مبارزة نشطة حالياً. ابدأ تحدياً عبر *.مبارزة @عضو*." };
  }

  const { locked, result } = await withLock(`duel:act:${duel.id}`, () => {
    if (duel.status !== "active") {
      return { ok: false, error: "انتهت هذه المبارزة بالفعل." };
    }
    if (duel.turnJid !== actorJid) {
      return { ok: false, error: "⏳ ليس دورك الآن! انتظر خصمك لتنفيذ حركته." };
    }

    const attacker = duel.p1.jid === actorJid ? duel.p1 : duel.p2;
    const defender = duel.p1.jid === actorJid ? duel.p2 : duel.p1;
    // ⚖️ عوامل موازنة فرق القوى القصصية (نظام "الملكي المظلوم")
    const balF = duelBalanceFactors(duel.p1.powerTier, duel.p2.powerTier);
    const attBal = duel.p1.jid === actorJid ? balF.a : balF.b;
    const defBal = duel.p1.jid === actorJid ? balF.b : balF.a;
    const act = String(action || "attack").toLowerCase();

    if (act === "skill" && attacker.skillCooldown > 0) {
      return { ok: false, error: `⏳ مهارتك *${attacker.skillName}* في فترة تبريد (${attacker.skillCooldown} دور متبقٍ). استخدم *.هجوم* أو *.دفاع*${attacker.energy >= 100 ? " أو *.انفجار*" : ""}.` };
    }
    if (act === "burst" && Number(attacker.energy || 0) < 100) {
      return { ok: false, error: `⚡ طاقة الانفجار القاضي لم تكتمل بعد (*${attacker.energy || 0}% / 100%*). استخدم *.هجوم* أو *.مهارة* لشحنها!` };
    }

    // تجديد تلقائي من طقم الآثار/التناغم العنصري بداية الدور
    let passiveRegen = 0;
    if (attacker.regenPct > 0 && attacker.hp < attacker.maxHp) {
      passiveRegen = Math.max(4, Math.round(attacker.maxHp * attacker.regenPct));
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + passiveRegen);
    }

    attacker.defending = false;
    let damage = 0;
    let healed = passiveRegen;
    let isCrit = false;
    let reaction = null;
    let summary = "";

    const hasAdvantage = ELEMENT_ADVANTAGE[attacker.element] === defender.element;
    const elemMult = hasAdvantage ? 1.15 : 1.0;

    if (act === "defend") {
      attacker.defending = true;
      const guardHeal = Math.max(8, Math.round(attacker.maxHp * 0.1));
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + guardHeal);
      healed += guardHeal;
      attacker.energy = Math.min(100, Number(attacker.energy || 0) + 30 + (attacker.energyBonus || 0));
      if (attacker.skillCooldown > 0) attacker.skillCooldown -= 1;
      summary = `🛡️ *${attacker.name}* اتخذ وضعية الدفاع المحكم واستعاد *+${guardHeal} HP*! (⚡ الطاقة: ${attacker.energy}%)`;
    } else if (act === "burst") {
      isCrit = Math.random() < Math.min(0.95, attacker.critRate + (attBal.critBonus || 0) + 0.15);
      const critMult = isCrit ? attacker.critDmg : 1.0;
      reaction = defender.elementAura ? resolveElementalReaction(attacker.element, defender.elementAura) : null;
      const reactMult = reaction ? reaction.mult : 1.0;
      const effPen = Math.min(0.75, attacker.armorPen + (reaction?.bonusPen || 0) + 0.15);
      const effDef = defender.def * (1 - effPen);
      // 🛡️ عامل الدفاع الهجين: دفاع قوي يقلل الضرر لكنه لا يصبح منيعاً أبداً
      const defFactor = effDef / (effDef + attacker.atk * 0.9);
      const variance = 0.9 + Math.random() * 0.2;
      const skillScale = 2.05 * (1 + attacker.skillDmgBonus);
      const rawBase = attacker.atk * skillScale * elemMult * reactMult * critMult * variance;
      const raw = Math.round(rawBase * (1 - 0.45 * defFactor) * (attBal.dmgMult || 1) * (defBal.takenMult || 1));
      const reduced = Math.round(raw * (1 - (defender.dmgReduction || 0)));
      const mitigated = defender.defending ? Math.round(reduced * 0.65) : reduced;
      damage = Math.max(24, mitigated);
      defender.hp = Math.max(0, defender.hp - damage);
      defender.defending = false;
      defender.elementAura = null;
      attacker.energy = 0;

      let drain = 0;
      if (attacker.lifesteal > 0) {
        drain = Math.max(4, Math.round(damage * attacker.lifesteal));
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + drain);
        healed += drain;
      }

      summary =
        `☄️ *انفجار قاضٍ (ULTIMATE BURST)!*\n*${attacker.name}* أطلق ذروة *${attacker.skillName}*` +
        `${reaction ? ` ⚡ ${reaction.name}` : ""}${isCrit ? " 💥 ضربة حرجة!" : ""} وألحق *${damage}* ضرر!` +
        `${drain ? ` 🩸 (+${drain} HP)` : ""}`;
    } else if (act === "skill") {
      isCrit = Math.random() < Math.min(0.95, attacker.critRate + (attBal.critBonus || 0));
      const critMult = isCrit ? attacker.critDmg : 1.0;
      reaction = defender.elementAura ? resolveElementalReaction(attacker.element, defender.elementAura) : null;
      const reactMult = reaction ? reaction.mult : 1.0;
      const effPen = Math.min(0.7, attacker.armorPen + (reaction?.bonusPen || 0));
      const effDef = defender.def * (1 - effPen);
      const defFactor = effDef / (effDef + attacker.atk * 0.9);
      const variance = 0.9 + Math.random() * 0.2;
      const skillScale = 1.45 * (1 + attacker.skillDmgBonus);
      const rawBase = attacker.atk * skillScale * elemMult * reactMult * critMult * variance;
      const raw = Math.round(rawBase * (1 - 0.5 * defFactor) * (attBal.dmgMult || 1) * (defBal.takenMult || 1));
      const reduced = Math.round(raw * (1 - (defender.dmgReduction || 0)));
      const mitigated = defender.defending ? Math.round(reduced * 0.55) : reduced;
      damage = Math.max(12, mitigated);
      defender.hp = Math.max(0, defender.hp - damage);
      defender.defending = false;
      defender.elementAura = reaction ? null : attacker.element;
      attacker.skillCooldown = 2;
      attacker.energy = Math.min(100, Number(attacker.energy || 0) + 35 + (attacker.energyBonus || 0));

      let drain = 0;
      if (attacker.lifesteal > 0) {
        drain = Math.max(3, Math.round(damage * attacker.lifesteal));
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + drain);
        healed += drain;
      }

      summary =
        `⚡ *${attacker.name}* أطلق مهارة *${attacker.skillName}*` +
        `${reaction ? ` 🔥 تفاعل ${reaction.name}!` : hasAdvantage ? " (تفوق عنصري!)" : ""}` +
        `${isCrit ? " 💥 حرجة!" : ""} وألحق *${damage}* ضرر!${drain ? ` 🩸(+${drain} HP)` : ""}`;
    } else {
      isCrit = Math.random() < Math.min(0.95, attacker.critRate + (attBal.critBonus || 0));
      const critMult = isCrit ? attacker.critDmg : 1.0;
      // ⚡ ضربة مرتقبة: تفوق سرعتي ×1.4 يعطي فرصة 20% لضربة إضافية +35%
      const ambush = Number(attacker.spd || 0) >= Number(defender.spd || 0) * 1.4 && Math.random() < 0.2;
      const roundFactor = 0.97 + ((duel.round % 3) * 0.03);
      const effDef = defender.def * (1 - attacker.armorPen);
      const defFactor = effDef / (effDef + attacker.atk * 0.9);
      const variance = 0.9 + Math.random() * 0.2;
      const rawBase =
        attacker.atk * 1.05 * elemMult * roundFactor * critMult * variance * (ambush ? 1.35 : 1.0);
      const raw = Math.round(rawBase * (1 - 0.55 * defFactor) * (attBal.dmgMult || 1) * (defBal.takenMult || 1));
      const reduced = Math.round(raw * (1 - (defender.dmgReduction || 0)));
      const mitigated = defender.defending ? Math.round(reduced * 0.5) : reduced;
      damage = Math.max(8, mitigated);
      defender.hp = Math.max(0, defender.hp - damage);
      defender.defending = false;
      if (!defender.elementAura) defender.elementAura = attacker.element;
      if (attacker.skillCooldown > 0) attacker.skillCooldown -= 1;
      attacker.energy = Math.min(100, Number(attacker.energy || 0) + 25 + (attacker.energyBonus || 0));

      let drain = 0;
      if (attacker.lifesteal > 0) {
        drain = Math.max(2, Math.round(damage * attacker.lifesteal));
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + drain);
        healed += drain;
      }

      summary =
        `⚔️ *${attacker.name}* هاجم بـ ${attacker.weaponName}${ambush ? " ⚡ ضربة مرتقبة!" : ""}${isCrit ? " 💥 ضربة حرجة!" : ""} وألحق *${damage}* ضرر!` +
        `${drain ? ` 🩸(+${drain} HP)` : ""}`;
    }

    duel.lastActionAt = now;
    duel.log.push({ round: duel.round, actor: attacker.jid, action: act, damage, healed, isCrit, reaction: reaction?.key || null, summary });

    if (defender.hp <= 0) {
      duel.status = "finished";
      duelsById.delete(duel.id);
      activeDuelByPlayer.delete(duel.p1.jid);
      activeDuelByPlayer.delete(duel.p2.jid);

      const winner = attacker;
      const loser = defender;
      const farmed = isPairFarming(winner.jid, loser.jid, now);

      const winnerUser = ensureUserRecord(winner.jid);
      const loserUser = ensureUserRecord(loser.jid);
      winnerUser.samurai.wins = (Number(winnerUser.samurai.wins) || 0) + 1;
      winnerUser.samurai.duelStreak = (Number(winnerUser.samurai.duelStreak) || 0) + 1;
      winnerUser.samurai.bestStreak = Math.max(
        Number(winnerUser.samurai.bestStreak || 0),
        winnerUser.samurai.duelStreak
      );
      loserUser.samurai.losses = (Number(loserUser.samurai.losses) || 0) + 1;
      loserUser.samurai.duelStreak = 0;

      unlockAchievement(winner.jid, "first_duel_win");
      if (winnerUser.samurai.wins >= 5) unlockAchievement(winner.jid, "duel_champion");

      let rewardXp = 0;
      let rewardCookies = 0;
      let loserXp = 0;
      if (!farmed) {
        const grantWin = awardSamuraiXP(winner.jid, {
          xp: 85,
          cookies: 140,
          source: "duel:win",
          eventId: `duel:${duel.id}:win`,
          now,
        });
        const grantLose = awardSamuraiXP(loser.jid, {
          xp: 20,
          cookies: 25,
          source: "duel:lose",
          eventId: `duel:${duel.id}:lose`,
          now,
        });
        rewardXp = grantWin.xpAdded;
        rewardCookies = grantWin.cookiesAdded;
        loserXp = grantLose.xpAdded;
        try { grantMaterials(winner.jid, { essence: 1 }); } catch {}
      }

      const history = ensureDuelHistory();
      history.push({
        id: duel.id,
        chatId: duel.chatId,
        winnerJid: winner.jid,
        winnerName: winner.name,
        winnerChar: winner.charName,
        loserJid: loser.jid,
        loserName: loser.name,
        loserChar: loser.charName,
        rounds: duel.round,
        practice: farmed,
        at: now,
      });
      if (history.length > MAX_DUEL_HISTORY) {
        history.splice(0, history.length - MAX_DUEL_HISTORY);
      }
      global.db?.touch?.();

      return {
        ok: true,
        finished: true,
        duel,
        summary,
        damage,
        healed,
        isCrit,
        reaction,
        winner,
        loser,
        practice: farmed,
        rewardXp,
        rewardCookies,
        loserXp,
      };
    }

    duel.turnJid = defender.jid;
    duel.round += 1;
    return {
      ok: true,
      finished: false,
      duel,
      summary,
      damage,
      healed,
      isCrit,
      reaction,
      nextTurn: defender,
    };
  });

  if (locked) return { ok: false, error: "⏳ جاري تنفيذ حركة المبارزة، انتظر لحظة." };
  return result;
}

// 🎬 محاكاة قتال كاملة بين بروفيلين قتاليين — تُستخدم للرهانات والدوري
// (تستبدل الاعتماد على Math.random الصرف: power * (0.75 + random*0.5))
function simLightFighter(p) {
  return {
    jid: p.jid,
    name: p.name,
    charName: p.charName,
    element: p.element,
    skillName: p.skillName,
    maxHp: Number(p.maxHp || 1),
    hp: Number(p.maxHp || 1),
    atk: Number(p.atk || 10),
    def: Number(p.def || 5),
    spd: Number(p.spd || 10),
    critRate: Number(p.critRate || 0.12),
    critDmg: Number(p.critDmg || 1.5),
    skillDmgBonus: Number(p.skillDmgBonus || 0),
    armorPen: Number(p.armorPen || 0),
    lifesteal: Number(p.lifesteal || 0),
    dmgReduction: Number(p.dmgReduction || 0),
    regenPct: Number(p.regenPct || 0),
    energyBonus: Number(p.energyBonus || 0),
    energy: 20 + Number(p.energyBonus || 0),
    elementAura: null,
    defending: false,
    skillCooldown: 0,
  };
}

export function simulateDuelCombat(profileA, profileB, { maxRounds = 40, rng = Math.random } = {}) {
  const a = simLightFighter(profileA);
  const b = simLightFighter(profileB);
  const balF = duelBalanceFactors(profileA?.powerTier, profileB?.powerTier);
  a.balance = balF.a;
  b.balance = balF.b;
  const log = [];

  // ⚔️ البداية للأسرع (تعادل → المتحدّي A)
  let turn = decideFirstTurnJid(a, b) === b.jid ? b : a;
  let other = turn === a ? b : a;

  const strike = (attacker, defender, act) => {
    const hasAdvantage = ELEMENT_ADVANTAGE[attacker.element] === defender.element;
    const elemMult = hasAdvantage ? 1.15 : 1.0;
    const attBal = attacker.balance || { dmgMult: 1, takenMult: 1, critBonus: 0 };
    const defBal = defender.balance || { dmgMult: 1, takenMult: 1, critBonus: 0 };
    const isCrit = rng() < Math.min(0.95, attacker.critRate + (attBal.critBonus || 0) + (act === "burst" ? 0.15 : 0));
    const critMult = isCrit ? attacker.critDmg : 1.0;
    const variance = 0.9 + rng() * 0.2;
    const reaction = defender.elementAura ? resolveElementalReaction(attacker.element, defender.elementAura) : null;
    const reactMult = reaction ? reaction.mult : 1.0;
    const defShare = act === "burst" ? 0.45 : act === "skill" ? 0.5 : 0.55;
    const penBase = act === "burst" ? 0.15 : 0;
    const effPen = Math.min(0.75, attacker.armorPen + (reaction?.bonusPen || 0) + penBase);
    const effDef = defender.def * (1 - effPen);
    const defFactor = effDef / (effDef + attacker.atk * 0.9);
    const scale = act === "burst" ? 2.05 * (1 + attacker.skillDmgBonus) : act === "skill" ? 1.45 * (1 + attacker.skillDmgBonus) : 1.05;
    const ambush = act === "attack" && attacker.spd >= defender.spd * 1.4 && rng() < 0.2 ? 1.35 : 1.0;
    const rawBase = attacker.atk * scale * elemMult * reactMult * critMult * variance * ambush;
    let dmg = Math.round(rawBase * (1 - defShare * defFactor) * (attBal.dmgMult || 1) * (defBal.takenMult || 1));
    dmg = Math.round(dmg * (1 - (defender.dmgReduction || 0)));
    if (defender.defending) dmg = Math.round(dmg * (act === "burst" ? 0.65 : act === "skill" ? 0.55 : 0.5));
    const floor = act === "burst" ? 24 : act === "skill" ? 12 : 8;
    dmg = Math.max(floor, dmg);
    defender.hp = Math.max(0, defender.hp - dmg);
    defender.defending = false;
    if (act === "burst") {
      defender.elementAura = null;
      attacker.energy = 0;
    } else if (act === "skill") {
      defender.elementAura = reaction ? null : attacker.element;
      attacker.skillCooldown = 2;
      attacker.energy = Math.min(100, attacker.energy + 35 + attacker.energyBonus);
    } else {
      if (!defender.elementAura) defender.elementAura = attacker.element;
      if (attacker.skillCooldown > 0) attacker.skillCooldown -= 1;
      attacker.energy = Math.min(100, attacker.energy + 25 + attacker.energyBonus);
    }
    if (attacker.lifesteal > 0 && dmg > 0) {
      const drain = Math.max(2, Math.round(dmg * attacker.lifesteal));
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + drain);
    }
    log.push({ actor: attacker.jid, action: act, damage: dmg, isCrit, reaction: reaction?.key || null, ambush: ambush > 1 });
  };

  let rounds = 0;
  while (rounds < maxRounds && a.hp > 0 && b.hp > 0) {
    rounds += 1;
    if (turn.regenPct > 0 && turn.hp < turn.maxHp) {
      turn.hp = Math.min(turn.maxHp, turn.hp + Math.max(4, Math.round(turn.maxHp * turn.regenPct)));
    }
    turn.defending = false;
    const r = rng();
    if (turn.energy >= 100 && r < 0.7) strike(turn, other, "burst");
    else if (turn.skillCooldown <= 0 && r < 0.42) strike(turn, other, "skill");
    else if (r < 0.54) {
      turn.defending = true;
      turn.hp = Math.min(turn.maxHp, turn.hp + Math.max(8, Math.round(turn.maxHp * 0.1)));
      turn.energy = Math.min(100, turn.energy + 30 + turn.energyBonus);
      if (turn.skillCooldown > 0) turn.skillCooldown -= 1;
      log.push({ actor: turn.jid, action: "defend", damage: 0, isCrit: false, reaction: null, ambush: false });
    } else strike(turn, other, "attack");
    if (a.hp > 0 && b.hp > 0) {
      [turn, other] = [other, turn];
    }
  }

  let winner;
  if (a.hp > 0 && b.hp <= 0) winner = a;
  else if (b.hp > 0 && a.hp <= 0) winner = b;
  else winner = a.hp / a.maxHp >= b.hp / b.maxHp ? a : b;
  return { winnerJid: winner.jid, winnerIsA: winner === a, rounds, log };
}

// 📜 تسجيل نتيجة مباراة محاكاة (رهان/دوري) في التاريخ والإحصائيات والإنجازات
export async function recordSimulatedDuelResult({
  chatId = null,
  winnerJid,
  winnerName = "",
  winnerChar = "",
  loserJid,
  loserName = "",
  loserChar = "",
  rounds = 0,
  now = Date.now(),
  source = "sim",
} = {}) {
  if (!winnerJid || !loserJid || winnerJid === loserJid) {
    return { ok: false, error: "بيانات مباراة المحاكاة غير صالحة." };
  }
  const winnerUser = ensureUserRecord(winnerJid, winnerName);
  const loserUser = ensureUserRecord(loserJid, loserName);
  winnerUser.samurai.wins = (Number(winnerUser.samurai.wins) || 0) + 1;
  winnerUser.samurai.duelStreak = (Number(winnerUser.samurai.duelStreak) || 0) + 1;
  winnerUser.samurai.bestStreak = Math.max(Number(winnerUser.samurai.bestStreak || 0), winnerUser.samurai.duelStreak);
  loserUser.samurai.losses = (Number(loserUser.samurai.losses) || 0) + 1;
  loserUser.samurai.duelStreak = 0;
  unlockAchievement(winnerJid, "first_duel_win");
  if (winnerUser.samurai.wins >= 5) unlockAchievement(winnerJid, "duel_champion");

  const history = ensureDuelHistory();
  const id = `sim_${crypto.randomBytes(4).toString("hex")}`;
  history.push({
    id,
    chatId,
    winnerJid,
    winnerName: winnerName || winnerUser?.name || winnerJid.split("@")[0],
    winnerChar,
    loserJid,
    loserName: loserName || loserUser?.name || loserJid.split("@")[0],
    loserChar,
    rounds,
    practice: false,
    source,
    at: now,
  });
  if (history.length > MAX_DUEL_HISTORY) {
    history.splice(0, history.length - MAX_DUEL_HISTORY);
  }
  global.db?.touch?.();
  return { ok: true, id };
}

export function getDuelHistory(limit = 10, jid = null) {
  const history = ensureDuelHistory();
  const filtered = jid ? history.filter((h) => h.winnerJid === jid || h.loserJid === jid) : history;
  return filtered.slice(-Math.max(1, limit)).reverse();
}

export function getDuelLeaderboard(limit = 10) {
  const users = global.db?.users || {};
  return Object.entries(users)
    .map(([jid, data]) => ({
      jid,
      name: data?.name || data?.samurai?.displayName || jid.split("@")[0],
      wins: Number(data?.samurai?.wins || 0),
      losses: Number(data?.samurai?.losses || 0),
      bestStreak: Number(data?.samurai?.bestStreak || 0),
    }))
    .filter((u) => u.wins > 0)
    .sort((a, b) => b.wins - a.wins || a.losses - b.losses || b.bestStreak - a.bestStreak)
    .slice(0, limit);
}

export function clearAllDuels() {
  duelsById.clear();
  activeDuelByPlayer.clear();
  pairHistoryTracker.clear();
}
