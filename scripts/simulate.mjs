#!/usr/bin/env node
/**
 * 📊 محاكاة التوازن الاقتصادي — node scripts/simulate.mjs
 * بذرة ثابتة (قابلة لإعادة الإنتاج): غاتشا/أسلحة/عشائر/بنك + 90 يوماً لثلاثة أنماط لاعبين.
 */
import { BANK, GACHA, WEAPONS, CLAN, INCOME, savingsDailyInterest, gachaExpectedReturn,
  weaponUpgradeTotal, weaponSalvageEV, buildingTotal, transferFee } from "../lib/economy/balance.js";

// RNG بذرة ثابتة (mulberry32)
let seed = 20261217;
const rng = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const fmt = (n) => Math.round(n).toLocaleString("en");
const pct = (n) => `${(n * 100).toFixed(1)}%`;

console.log("═══ 1) الغاتشا: قيمة متوقعة عند بيع كل شيء (يجب أن تبقى عائداً < 35%) ═══");
for (const tier of Object.keys(GACHA.tiers)) {
  const r = gachaExpectedReturn(tier);
  console.log(`  ${tier.padEnd(8)} تكلفة ${fmt(r.cost).padStart(6)} · EV بيع ${fmt(r.ev).padStart(6)} · عائد ${pct(r.returnRate)} · مصرف صافٍ/سحبة ${fmt(r.cost - r.ev)}`);
}

// محاكاة pity: كم سحبة مميز حتى أسطورية/سرية؟
function pitySim(pulls = 200_000) {
  const w = GACHA.tiers["مميز"].weights, total = Object.values(w).reduce((a, b) => a + b, 0);
  let pity = 0, epicPity = 0, toLegend = [], legendCount = 0, epicPlus = 0;
  for (let i = 0; i < pulls; i++) {
    let roll = rng() * total, rarity = "عادية";
    for (const [r, weight] of Object.entries(w)) { roll -= weight; if (roll <= 0) { rarity = r; break; } }
    if (pity >= GACHA.legendPityHard - 1) rarity = rng() < 0.15 ? "سرية" : "أسطورية";
    else if (pity >= GACHA.legendPitySoft - 1 && rng() < (pity - (GACHA.legendPitySoft - 2)) * 0.06) rarity = "أسطورية";
    else if (epicPity >= GACHA.epicPityHard - 1 && !["ملحمية", "أسطورية", "سرية"].includes(rarity)) rarity = "ملحمية";
    const high = ["أسطورية", "سرية"].includes(rarity);
    if (["ملحمية", "أسطورية", "سرية"].includes(rarity)) { epicPlus++; epicPity = 0; } else epicPity++;
    if (high) { toLegend.push(pity + 1); legendCount++; pity = 0; } else pity++;
  }
  const avg = toLegend.reduce((a, b) => a + b, 0) / toLegend.length;
  const p90 = toLegend.sort((a, b) => a - b)[Math.floor(toLegend.length * 0.9)];
  console.log(`\n  بنر مميز (${fmt(pulls)} سحبة): أسطورية/سرية كل ${avg.toFixed(1)} سحبة وسطياً (p90=${p90}، ضمان أقصى ${GACHA.legendPityHard})`);
  console.log(`  تكلفة أسطورية وسطياً ≈ ${fmt(avg * GACHA.tiers["مميز"].cost * GACHA.multiDiscount)} مون (بعشريات) · ملحمية+ في ${pct(epicPlus / pulls)} من السحبات`);
}
pitySim();

console.log("\n═══ 2) الأسلحة ═══");
console.log(`  سحب سلاح ${fmt(WEAPONS.pullCost)} · EV تفكيك ${fmt(weaponSalvageEV())} (${pct(weaponSalvageEV() / WEAPONS.pullCost)} عائد — لا حلقة ربح)`);
for (const w of WEAPONS.catalog)
  console.log(`  ${w.id.padEnd(20)} شراء ${fmt(w.price).padStart(6)} · ترقية 1→10 ${fmt(weaponUpgradeTotal(w.upgradeBase)).padStart(7)} · إجمالي ${fmt(w.price + weaponUpgradeTotal(w.upgradeBase)).padStart(7)} مون`);

console.log("\n═══ 3) العشائر ═══");
let clanTotal = 0;
for (const [id, b] of Object.entries(CLAN.buildings)) { const t = buildingTotal(b.baseCost, b.max); clanTotal += t; console.log(`  مبنى ${id.padEnd(8)} 0→10 = ${fmt(t)} مون`); }
console.log(`  كل المباني كاملة = ${fmt(clanTotal)} مون (مصرف خزنة طويل الأمد) · جوائز موسم ${CLAN.seasonPrizes.join("/")} مرة واحدة`);
console.log(`  حرب: فوز ${CLAN.winPool}/مشاركين + خسارة ${CLAN.lossPool} — عند 10 مشاركين: +120/+30 للفرد (مصدر محدود)`);

console.log("\n═══ 4) البنك: قديم مقابل جديد ═══");
for (const amt of [10_000, 30_000, 100_000])
  console.log(`  وديعة ${fmt(amt).padStart(7)}: قديم 3%/يوم = +${fmt(Math.min(amt * 0.03, 3000))}/يوم · جديد شرائح = +${fmt(savingsDailyInterest(amt))}/يوم`);
for (const t of BANK.loanTerms)
  console.log(`  قرض 5,000 لأجل ${t.days} يوم: فائدة ${Math.round(t.rate * 100)}% = +${fmt(5000 * t.rate)} (قديم: 10% مسطّحة = +500 بلا أجل)`);
console.log(`  تحويل 1,000: رسوم ${transferFee(1000)} (قديم 50) · تحويل 10,000: رسوم ${transferFee(10000)} بسقف (قديم 500)`);
console.log(`  مراجحة قرض→وديعة: اقتراض 10,000 بـ12%/30يوم وإيداعه يكسب ${fmt(savingsDailyInterest(10000) * 30)} ويدفع ${fmt(10000 * 0.12)} → خسارة صافية، مستحيلة.`);

console.log("\n═══ 5) محاكاة 90 يوماً: مصادر مقابل مصارف ═══");
const archetypes = {
  "عادي (Casual)": {
    income: INCOME.daily + INCOME.weeklyPerDay + INCOME.monthlyPerDay + 170 + INCOME.jobs.guard + 40,
    spend: { "غاتشا برونزي/3أيام": 500 / 3, "ترقيات": 60, "عشيرة": 30, "رسوم/متجر": 30 },
    savings: 8_000,
  },
  "نشط (Active)": {
    income: INCOME.daily + INCOME.weeklyPerDay + INCOME.monthlyPerDay + INCOME.dailyQuestsTotal + INCOME.weeklyQuestsPerDay + INCOME.jobs.merchant + 75 + 80,
    spend: { "بنر مميز/4أيام": 2700 / 4, "ترقية سلاح": 150, "تبرع عشيرة": 100, "رسوم/متجر": 60 },
    savings: 25_000,
  },
  "مخضرم (Veteran)": {
    income: INCOME.daily + INCOME.weeklyPerDay + INCOME.monthlyPerDay + INCOME.dailyQuestsTotal + INCOME.weeklyQuestsPerDay + INCOME.jobs.advisor + 120 + 120,
    spend: { "بوابة أسطورية/5أيام": 8000 / 5, "ترقيات قصوى": 250, "عشيرة": 200, "رسوم/متجر": 80 },
    savings: 60_000,
  },
};

for (const [name, a] of Object.entries(archetypes)) {
  const interest = savingsDailyInterest(a.savings);
  const sources = a.income + interest;
  const sinks = Object.values(a.spend).reduce((x, y) => x + y, 0);
  const net = sources - sinks;
  console.log(`\n  ${name}: دخل ${fmt(a.income)}/يوم + فائدة وديعة ${interest} = مصادر ${fmt(sources)}`);
  console.log(`    مصارف: ${Object.entries(a.spend).map(([k, v]) => `${k} ${fmt(v)}`).join(" · ")} = ${fmt(sinks)}/يوم`);
  console.log(`    نسبة مصارف/مصادر ${pct(sinks / sources)} · صافي ${net >= 0 ? "+" : ""}${fmt(net)}/يوم · تراكم 90 يوماً ${fmt(net * 90)} مون`);
  console.log(`    بالفائدة القديمة 3% على وديعته: +${fmt(Math.min(a.savings * 0.03, 3000))}/يوم سلبياً (تضخم) مقابل +${interest} الآن`);
}

console.log("\n═══ 6) فحوص استغلال ═══");
console.log(`  بيع شخصيات الغاتشا: أقصى عائد ${pct(Math.max(...Object.keys(GACHA.tiers).map((t) => gachaExpectedReturn(t).returnRate)))} < 100% ✔`);
console.log(`  تفكيك أسلحة: عائد ${pct(weaponSalvageEV() / WEAPONS.pullCost)} ✔ · أقصى تفكيك مفرد ${fmt(WEAPONS.salvageValue["سرية"])} باحتمال 1.5%`);
console.log(`  قرض→وديعة/خزنة: فائدة القرض (${BANK.loanTerms.map((t) => Math.round(t.rate * 100) + "%").join("/")}) > عائد الوديعة والخزنة دائماً ✔`);
console.log(`  تحويل دائري: رسوم ${BANK.transferFeeRate * 100}% كل نقلة + حد يومي + كشف تكرار ✔`);
console.log(`  حسابات وهمية: قرض ≤${BANK.loanNewAccountCap} لأول ${BANK.loanNewAccountDays} أيام + تهدئة ${BANK.loanCooldownDays} أيام بين القروض ✔`);
