/**
 * 🪙 MUSASHI BOT · lib/economy/balance.js
 * ثوابت التوازن الاقتصادي الموحّدة (مون) — مصدر الحقيقة الواحد للأرقام.
 * كل رقم هنا مبرَّر في docs/BALANCE.md ومُتحقَّق منه بـ scripts/simulate.mjs.
 * وحدة نقية بلا تبعيات: تُستورد من البنك والغاتشا والأسلحة والعشائر.
 */

/* ───────── البنك ───────── */
export const BANK = Object.freeze({
  depositMin: 10,
  depositDailyCap: 20_000,      // إيداع محفظة→حساب يومياً
  withdrawDailyCap: 10_000,     // سحب حساب→محفظة يومياً (حماية سرقة/احتيال)
  transferMin: 50,
  transferFeeRate: 0.03,        // 3% (كان 5%) بسقف — مصرف صغير لا يعاقب الصغار
  transferFeeCap: 60,
  transferDailyBase: 5_000,     // +1,000 لكل مستوى، بسقف 20,000
  transferDailyPerLevel: 1_000,
  transferDailyCap: 20_000,
  // الوديعة: شرائح يومية بدل 3%/يوم القديمة (كانت حتى 3,000/يوم سلبياً!)
  savingsTiers: Object.freeze([
    { upTo: 10_000, rate: 0.003 },   // 0.3%/يوم على أول 10 آلاف (أقل من فائدة القرض دائماً — لا مراجحة)
    { upTo: 30_000, rate: 0.0015 },  // 0.15%/يوم على الـ20 ألفاً التالية
    { upTo: Infinity, rate: 0 },     // فوق 30 ألفاً: حفظ آمن بلا فائدة
  ]),
  savingsDailyInterestCap: 90,  // 30 + 30 + هامش — سقف صلب مهما كبر الرصيد
  savingsCap: 100_000,          // سقف التخزين (كما كان — لا فقد لأي رصيد قائم)
  // الخزنة المقفلة: مكافأة نضج بسيطة، كسر مبكر برسوم
  vaultMin: 500,
  vaultCap: 50_000,
  vaultBonusPerDay: 0.0015,     // 0.15%/يوم قفل، تُدفع عند النضج فقط
  vaultMaxLockDays: 30,
  vaultEarlyBreakFeeRate: 0.05,
  // القروض: فائدة حسب الأجل (عادلة: أعلى من الوديعة فلا مراجحة، وأقل من القديمة 10% المسطّحة للأجل القصير)
  loanMin: 100,
  loanTerms: Object.freeze([
    { days: 7, rate: 0.04 },
    { days: 14, rate: 0.07 },
    { days: 30, rate: 0.12 },
  ]),
  loanBaseCap: 1_000,           // حد أساسي + 500/مستوى + مكافأة ائتمان، بسقف 10,000
  loanPerLevel: 500,
  loanHardCap: 10_000,
  loanNewAccountCap: 500,       // حساب عمره < 7 أيام (منع حسابات وهمية)
  loanNewAccountDays: 7,
  loanCooldownDays: 3,          // بعد سداد كامل قبل قرض جديد
  loanLateFeePerDay: 0.005,     // 0.5%/يوم تأخير على المتبقي
  loanLateFeeCapRate: 0.10,     // بسقف 10% من الأصل — لا دوّامة ديون
  // حماية احتيال/تكرار
  velocityMaxOps: 8,            // عمليات مالية / دقيقة
  velocityWindowMs: 60_000,
  duplicateWindowMs: 10_000,    // نفس التحويل خلال 10 ثوانٍ بلا مفتاح idempotency = مرفوض
  logLimit: 50,
  idempotencyKeep: 50,
});

const numOr0 = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** فائدة وديعة يوم واحد لمبلغ معيّن (شرائح + سقف صلب). مبلغ شاذ النوع = 0. */
export function savingsDailyInterest(amount) {
  let rest = Math.max(0, Math.floor(numOr0(amount)));
  let prev = 0, interest = 0;
  for (const tier of BANK.savingsTiers) {
    const slice = Math.min(rest, tier.upTo - prev);
    if (slice > 0) interest += slice * tier.rate;
    rest -= slice; prev = tier.upTo;
    if (rest <= 0) break;
  }
  return Math.min(BANK.savingsDailyInterestCap, Math.floor(interest));
}

/** حد القرض الأقصى لمستخدم: مستوى + ائتمان + عمر الحساب. */
export function loanCap(opts = {}) {
  const { level = 0, creditScore = 0, accountAgeDays = 999 } = (opts && typeof opts === "object" && !Array.isArray(opts)) ? opts : {};
  let cap = BANK.loanBaseCap + Math.max(0, numOr0(level)) * BANK.loanPerLevel + Math.max(0, numOr0(creditScore)) * 25;
  cap = Math.min(BANK.loanHardCap, cap);
  if (typeof accountAgeDays !== "number" || !Number.isFinite(accountAgeDays) || accountAgeDays < BANK.loanNewAccountDays) cap = Math.min(cap, BANK.loanNewAccountCap);
  return cap;
}

export function transferDailyLimit(level = 0) {
  return Math.min(BANK.transferDailyCap, BANK.transferDailyBase + Math.max(0, numOr0(level)) * BANK.transferDailyPerLevel);
}

export function transferFee(amount) {
  if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount <= 0) return 0;
  return Math.min(BANK.transferFeeCap, Math.max(1, Math.round(amount * BANK.transferFeeRate)));
}

/* ───────── الغاتشا (مطابقة لثوابت PR#27 arsenal.js — لا تغيير أسعار) ───────── */
export const GACHA = Object.freeze({
  multiDiscount: 0.9,
  epicPityHard: 10, legendPitySoft: 20, legendPityHard: 30,
  tiers: Object.freeze({
    "برونزي": { cost: 500, weights: { "عادية": 88, "نادرة": 12 } },
    "فضي":    { cost: 1500, weights: { "عادية": 48, "نادرة": 40, "ملحمية": 11, "أسطورية": 1 } },
    "مميز":   { cost: 3000, weights: { "عادية": 20, "نادرة": 44, "ملحمية": 25, "أسطورية": 9.5, "سرية": 1.5 } },
    "ذهبي":   { cost: 3500, weights: { "عادية": 15, "نادرة": 45, "ملحمية": 30, "أسطورية": 9, "سرية": 1 } },
    "اسطوري": { cost: 8000, weights: { "نادرة": 15, "ملحمية": 52, "أسطورية": 28, "سرية": 5 } },
  }),
  // قيمة بيع/تفكيك الشخصية حسب الندرة (من arsenal.js RARITIES.sell)
  sellValue: Object.freeze({ "عادية": 120, "نادرة": 320, "ملحمية": 850, "أسطورية": 2200, "سرية": 5000 }),
  dust: Object.freeze({ "عادية": 5, "نادرة": 12, "ملحمية": 30, "أسطورية": 80, "سرية": 150 }),
});

/** القيمة المتوقعة (مون) لسحبة واحدة إن بِيع كل شيء — نسبة العائد يجب أن تبقى < 35%. */
export function gachaExpectedReturn(tierKey) {
  const tier = (typeof tierKey === "string" && Object.prototype.hasOwnProperty.call(GACHA.tiers, tierKey)) ? GACHA.tiers[tierKey] : null;
  if (!tier) return null;
  const total = Object.values(tier.weights).reduce((a, b) => a + b, 0);
  let ev = 0;
  for (const [rarity, w] of Object.entries(tier.weights)) ev += (w / total) * GACHA.sellValue[rarity];
  return { cost: tier.cost, ev: Math.round(ev), returnRate: ev / tier.cost };
}

/* ───────── الأسلحة ───────── */
export const WEAPONS = Object.freeze({
  pullCost: 1200, epicPity: 10, hardPity: 20,
  weights: Object.freeze({ "نادرة": 62, "ملحمية": 28, "أسطورية": 8.5, "سرية": 1.5 }),
  // تفكيك مضبوط: EV ≈ 330 = 27% من تكلفة السحب — لا حلقة ربح ممكنة
  // (الصيغة القديمة sellValue كانت تعطي حتى 2,260 لسلاح واحد > تكلفة السحب!)
  salvageValue: Object.freeze({ "عادية": 60, "نادرة": 180, "ملحمية": 420, "أسطورية": 900, "سرية": 1600 }),
  upgradeGrowth: 1.35,          // تكلفة ترقية المستوى n = upgradeBase × 1.35^(n-1)
  maxLevel: 10,
  catalog: Object.freeze([
    { id: "kunai_blade", price: 600, baseAtk: 9, upgradeBase: 260 },
    { id: "steel_katana", price: 1800, baseAtk: 16, upgradeBase: 380 },
    { id: "crimson_naginata", price: 4000, baseAtk: 26, upgradeBase: 550 },
    { id: "enma_katana", price: 0, baseAtk: 40, upgradeBase: 900 },
    { id: "heaven_earth_twin", price: 0, baseAtk: 55, upgradeBase: 1400 },
  ]),
});

export function weaponUpgradeTotal(upgradeBase, toLevel = WEAPONS.maxLevel) {
  if (typeof upgradeBase !== "number" || !Number.isFinite(upgradeBase) || upgradeBase < 0) return 0;
  const cap = typeof toLevel === "number" && Number.isFinite(toLevel) ? Math.max(1, Math.min(WEAPONS.maxLevel, Math.trunc(toLevel))) : WEAPONS.maxLevel;
  let total = 0;
  for (let lvl = 1; lvl < cap; lvl++) total += Math.round(upgradeBase * Math.pow(WEAPONS.upgradeGrowth, lvl - 1));
  return total;
}

export function weaponSalvageEV() {
  const total = Object.values(WEAPONS.weights).reduce((a, b) => a + b, 0);
  let ev = 0;
  for (const [r, w] of Object.entries(WEAPONS.weights)) ev += (w / total) * WEAPONS.salvageValue[r];
  return Math.round(ev);
}

/* ───────── العشائر (مطابقة engine.js PR#27) ───────── */
export const CLAN = Object.freeze({
  winPool: 1200, lossPool: 300,               // تُقسّم على المشاركين (مصدر محدود)
  lootRate: 0.10, lootCap: 3000,              // غنيمة من خزنة الخاسر = تحويل لا طباعة
  treasuryBaseCap: 20_000, treasuryPerVaultLevel: 20_000,
  buildingGrowth: 1.6,
  buildings: Object.freeze({
    banner: { baseCost: 1500, max: 10 }, fort: { baseCost: 2000, max: 10 },
    vault: { baseCost: 1200, max: 10 }, temple: { baseCost: 1200, max: 10 },
  }),
  seasonPrizes: Object.freeze([5000, 3000, 1500]), // لخزائن أفضل 3 — مرة بالموسم
  donationDailyCap: 2_000,                    // مقترح: يمنع تبييض/نقل ثروة فوري للخزنة
});

export function buildingTotal(baseCost, max = 10) {
  if (typeof baseCost !== "number" || !Number.isFinite(baseCost) || baseCost < 0) return 0;
  const cap = typeof max === "number" && Number.isFinite(max) ? Math.max(0, Math.min(10, Math.trunc(max))) : 10;
  let total = 0;
  for (let lvl = 0; lvl < cap; lvl++) total += Math.round(baseCost * Math.pow(CLAN.buildingGrowth, lvl));
  return total;
}

/* ───────── مصادر الدخل اليومية (من البوت الحالي) ───────── */
export const INCOME = Object.freeze({
  daily: 150, weeklyPerDay: Math.round(650 / 7), monthlyPerDay: Math.round(2200 / 30),
  dailyQuestsTotal: 340,        // 60+80+90+110 (core/quests.js)
  weeklyQuestsPerDay: Math.round(1010 / 7),
  jobs: Object.freeze({ courier: 60, vendor: 100, guard: 160, smith: 240, merchant: 350, engineer: 500, general: 700, advisor: 1000 }),
});

export default { BANK, GACHA, WEAPONS, CLAN, INCOME, savingsDailyInterest, loanCap, transferDailyLimit, transferFee, gachaExpectedReturn, weaponUpgradeTotal, weaponSalvageEV, buildingTotal };
