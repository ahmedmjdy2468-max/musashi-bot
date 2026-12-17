/**
 * 🎴⚔️ MUSASHI BOT · lib/clanwars/arsenal.js
 * واجهة ترسانة مستقلة للمعاينة/الاختبارات فقط (اقتصاد وهمي منفصل تمامًا).
 * في البوت الحقيقي الغاتشا رسميًا في /games/gacha وحدها، والخدمة الموحّدة
 * تحجب أفعال غاتشا هذه النسخة وتخفي حالتها — لا تصل لأي بيانات حقيقية.
 *
 * في البوت الحقيقي لا تُستخدم هذه النسخة المستقلة للاقتصاد: lib/clanwars/
 * botArsenal.js يُفوِّض إلى core/gacha.js وcore/duels.js+core/weapons.js
 * القائمة (مخزون user.gacha / user.weapons كما هو — هجرة بلا فقد ولا نسخ).
 * هذه النسخة المستقلة بنفس الواجهة تمامًا للمعاينة والاختبارات، وتطابق
 * ثوابت البوت: بوابات/أوزان الغاتشا، pity ملحمي 10 · ناعم 20 · أقصى 30،
 * سحب عشري بخصم 10%، غبار نجوم، وأسلحة بمستوى/صقل وتفكيك.
 * RNG خادمي (crypto) — العميل لا يرسل أي نتيجة.
 */
import crypto from "node:crypto";

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const isSafeKey = (v) => typeof v === "string" && v.length > 0 && v.length <= 120 && !DANGEROUS_KEYS.has(v);
const own = (obj, key) => (obj && typeof obj === "object" && isSafeKey(key) && Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined);
const storedInt = (v, fallback = 0, lo = 0, hi = Number.MAX_SAFE_INTEGER) =>
  (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.trunc(v))) : fallback);
/** عدد سحب صالح: 1 أو 10 كرقم فقط — غيره مرفوض لا يُقرَّب صامتًا. */
export const isValidPullCount = (count) => count === 1 || count === 10;

export const RARITIES = {
  "عادية":   { rank: 1, badge: "⚪ عادية",   dust: 5,   sell: 120 },
  "نادرة":   { rank: 2, badge: "🔵 نادرة",   dust: 12,  sell: 320 },
  "ملحمية":  { rank: 3, badge: "🟣 ملحمية",  dust: 30,  sell: 850 },
  "أسطورية": { rank: 4, badge: "🟡 أسطورية", dust: 80,  sell: 2200 },
  "سرية":    { rank: 5, badge: "🔴 سرية",    dust: 150, sell: 5000 },
};
export const GACHA_TIERS = {
  "برونزي": { key: "برونزي", label: "🥉 بوابة المبتدئين", cost: 500,  minLevel: 0, pityEligible: false, weights: { "عادية": 88, "نادرة": 12 } },
  "فضي":    { key: "فضي",    label: "🥈 بوابة المحاربين", cost: 1500, minLevel: 2, pityEligible: false, weights: { "عادية": 48, "نادرة": 40, "ملحمية": 11, "أسطورية": 1 } },
  "مميز":   { key: "مميز",   label: "🌟 البنر المميز",    cost: 3000, minLevel: 2, pityEligible: true,  weights: { "عادية": 20, "نادرة": 44, "ملحمية": 25, "أسطورية": 9.5, "سرية": 1.5 } },
  "ذهبي":   { key: "ذهبي",   label: "🥇 بوابة النخبة",    cost: 3500, minLevel: 4, pityEligible: true,  weights: { "عادية": 15, "نادرة": 45, "ملحمية": 30, "أسطورية": 9, "سرية": 1 } },
  "اسطوري": { key: "اسطوري", label: "👑 بوابة الشوغون",   cost: 8000, minLevel: 7, pityEligible: true,  weights: { "نادرة": 15, "ملحمية": 52, "أسطورية": 28, "سرية": 5 } },
};
export const EPIC_PITY_HARD = 10, LEGEND_PITY_SOFT = 20, LEGEND_PITY_HARD = 30;
export const MULTI_DISCOUNT = 0.9, WEAPON_PULL_COST = 1200;
export const WEAPON_EPIC_PITY = 10, WEAPON_HARD_PITY = 20;

/** نسب معروضة بشفافية: أوزان البوابة كنسب مئوية مجموعها 100. */
export function tierRates(tier) {
  const weights = (tier && typeof tier === "object" && tier.weights && typeof tier.weights === "object" && !Array.isArray(tier.weights)) ? tier.weights : {};
  const entries = Object.entries(weights).filter(([rarity, w]) => own(RARITIES, rarity) && typeof w === "number" && Number.isFinite(w) && w > 0);
  const total = entries.reduce((a, [, w]) => a + w, 0) || 1;
  return entries.map(([rarity, w]) => ({ rarity, badge: RARITIES[rarity].badge, pct: Math.round((w / total) * 1000) / 10 }));
}

/* كتالوج مستقل مصغّر (معاينة/اختبار) — البوت يستخدم CHARACTER_POOL/WEAPON_CATALOG الحقيقيين */
export const CHAR_POOL = [
  { id: "tanjiro", name: "تانجيرو كامادو", rarity: "عادية", element: "ماء", atk: 24, def: 16 },
  { id: "deku", name: "إيزوكو ميدوريا", rarity: "عادية", element: "ريح", atk: 25, def: 16 },
  { id: "zoro", name: "رورونوا زورو", rarity: "نادرة", element: "ريح", atk: 34, def: 21 },
  { id: "killua", name: "كيلوا زولديك", rarity: "نادرة", element: "برق", atk: 36, def: 18 },
  { id: "levi", name: "ليفاي أكرمان", rarity: "ملحمية", element: "ريح", atk: 44, def: 25 },
  { id: "itachi", name: "إيتاتشي أوتشيها", rarity: "ملحمية", element: "نار", atk: 46, def: 26 },
  { id: "gojo", name: "ساتورو غوجو", rarity: "أسطورية", element: "نور", atk: 56, def: 34 },
  { id: "sukuna", name: "ريومن سوكونا", rarity: "أسطورية", element: "نار", atk: 58, def: 32 },
  { id: "musashi_prime", name: "مياموتو موساشي الأوحد", rarity: "سرية", element: "نور", atk: 68, def: 42 },
];
export const WEAPON_POOL = [
  { id: "wooden_sword", name: "🗡️ سيف التدريب الخشبي", rarity: "عادية", price: 0, baseAtk: 4, baseDef: 2, upgradeBase: 200, sellable: false, gachaOnly: false },
  { id: "kunai_blade", name: "🔪 خنجر الكوناي", rarity: "نادرة", price: 600, baseAtk: 9, baseDef: 4, upgradeBase: 260, sellable: true, gachaOnly: false },
  { id: "steel_katana", name: "⚔️ كاتانا الساموراي", rarity: "نادرة", price: 1800, baseAtk: 16, baseDef: 8, upgradeBase: 380, sellable: true, gachaOnly: false },
  { id: "crimson_naginata", name: "🔱 رمح الناغيناتا القرمزي", rarity: "ملحمية", price: 4000, baseAtk: 26, baseDef: 14, upgradeBase: 550, sellable: true, gachaOnly: false },
  { id: "enma_katana", name: "🔥 كاتانا إنما", rarity: "أسطورية", price: 0, baseAtk: 40, baseDef: 20, upgradeBase: 900, sellable: true, gachaOnly: true },
  { id: "heaven_earth_twin", name: "☯️ نصل السماء والأرض", rarity: "سرية", price: 0, baseAtk: 55, baseDef: 28, upgradeBase: 1400, sellable: true, gachaOnly: true },
];
const weaponById = new Map(WEAPON_POOL.map((w) => [w.id, w]));
const charById = new Map(CHAR_POOL.map((c) => [c.id, c]));
export function weaponStats(entry) {
  const tpl = weaponById.get(entry?.id) || WEAPON_POOL[0];
  const level = storedInt(entry?.level, 1, 1, 10);
  const refinement = storedInt(entry?.refinement, 1, 1, 5);
  return {
    uid: entry?.uid, id: tpl.id, name: tpl.name, rarity: tpl.rarity, badge: RARITIES[tpl.rarity].badge,
    level, refinement, refinementLabel: `R${refinement}`,
    atkBonus: Math.round((tpl.baseAtk + (level - 1) * 3) * (1 + (refinement - 1) * 0.08)),
    defBonus: Math.round((tpl.baseDef + (level - 1) * 2) * (1 + (refinement - 1) * 0.08)),
    upgradeCost: level >= 10 ? 0 : Math.round(tpl.upgradeBase * Math.pow(1.35, level - 1)),
    sellValue: tpl.sellable ? Math.round(tpl.price * 0.55 + (level - 1) * tpl.upgradeBase * 0.4) + RARITIES[tpl.rarity].dust * 2 : 0,
    salvageDust: RARITIES[tpl.rarity].dust, sellable: tpl.sellable, price: tpl.price,
    power: 0,
  };
}
const withPower = (w) => ({ ...w, power: w.atkBonus * 2 + w.defBonus });

/**
 * هجرة بلا فقد من أشكال قديمة إلى شكل المخزون الحالي (نقية، قابلة للاختبار):
 * - user.weapon {level} المفرد → user.weapons[wooden_sword] بنفس المستوى
 * - شخصيات بلا uid/مستوى → تُستكمل دون حذف أي عنصر
 * - عدادات pity/starDust تُحفظ كما هي. لا تحذف شيئًا أبدًا.
 */
export function migrateLegacyInventory(user) {
  const u = structuredClone(user && typeof user === "object" && !Array.isArray(user) ? user : {});
  for (const k of Object.keys(u)) if (DANGEROUS_KEYS.has(k)) delete u[k];
  if (!u.gacha || typeof u.gacha !== "object" || Array.isArray(u.gacha)) u.gacha = {};
  const g = u.gacha;
  g.characters = (Array.isArray(g.characters) ? g.characters : [])
    .filter((c) => c && typeof c === "object" && !Array.isArray(c) && isSafeKey(c.id))
    .map((c, i) => ({ uid: isSafeKey(c.uid) ? c.uid : `legacy_char_${i}_${c.id}`, id: c.id,
                      level: storedInt(c.level, 1, 1, 20), awakening: storedInt(c.awakening, 0, 0, 6) }));
  g.pityCounter = storedInt(g.pityCounter, 0); g.epicPity = storedInt(g.epicPity, 0);
  g.starDust = storedInt(g.starDust, 0); g.totalPulls = storedInt(g.totalPulls, 0);
  g.pullHistory = (Array.isArray(g.pullHistory) ? g.pullHistory : []).filter((r) => r && typeof r === "object" && !Array.isArray(r));
  g.favoriteUid = g.characters.some((c) => c.uid === g.favoriteUid) ? g.favoriteUid : (g.characters[0]?.uid || null);
  if (!Array.isArray(u.weapons) || !u.weapons.length) {
    const lvl = storedInt(u.weapon?.level, 1, 1, 10);
    u.weapons = [{ uid: "legacy_starter", id: u.weapon?.id && weaponById.has(u.weapon.id) ? u.weapon.id : "wooden_sword", level: lvl, refinement: 1, boughtAt: 0 }];
  }
  u.weapons = u.weapons
    .filter((w) => w && typeof w === "object" && !Array.isArray(w))
    .map((w, i) => ({ uid: isSafeKey(w.uid) ? w.uid : `legacy_wpn_${i}`,
                      id: weaponById.has(w.id) ? w.id : "wooden_sword",
                      level: storedInt(w.level, 1, 1, 10), refinement: storedInt(w.refinement, 1, 1, 5),
                      boughtAt: storedInt(w.boughtAt, 0) }));
  if (!u.weapons.length) u.weapons = [{ uid: "legacy_starter", id: "wooden_sword", level: 1, refinement: 1, boughtAt: 0 }];
  if (!u.weapons.some((w) => w.uid === u.equippedWeaponUid)) u.equippedWeaponUid = u.weapons[0].uid;
  if (!u.weaponGacha || typeof u.weaponGacha !== "object" || Array.isArray(u.weaponGacha)) u.weaponGacha = {};
  u.weaponGacha.pityCounter = storedInt(u.weaponGacha.pityCounter, 0);
  u.weaponGacha.epicPity = storedInt(u.weaponGacha.epicPity, 0);
  u.weaponGacha.totalPulls = storedInt(u.weaponGacha.totalPulls, 0);
  u.weaponGacha.pullHistory = (Array.isArray(u.weaponGacha.pullHistory) ? u.weaponGacha.pullHistory : []).filter((r) => r && typeof r === "object" && !Array.isArray(r));
  return u;
}

export class StandaloneArsenal {
  /** state: {users:{jid: userLike}} · currency adapter · rng قابل للحقن للاختبار (افتراضي crypto) */
  constructor({ state = { users: {} }, currency, rng = () => crypto.randomInt(0, 1_000_000) / 1_000_000, persist = () => {} }) {
    this.s = (state && typeof state === "object" && !Array.isArray(state)) ? state : { users: {} };
    if (!this.s.users || typeof this.s.users !== "object" || Array.isArray(this.s.users)) this.s.users = {};
    for (const k of Object.keys(this.s.users)) if (!isSafeKey(k)) delete this.s.users[k];
    this.currency = currency; this.rng = rng; this.persist = persist;
  }
  user(jid) {
    if (!isSafeKey(jid)) return migrateLegacyInventory({}); // معرّف خطر: كائن عابر لا يُخزَّن ولا يلوّث
    if (!own(this.s.users, jid)) this.s.users[jid] = migrateLegacyInventory({});
    else this.s.users[jid] = migrateLegacyInventory(this.s.users[jid]);
    return this.s.users[jid];
  }
  save() { try { this.persist(this.s); } catch {} }
  rollRarity(tier, g) {
    if (tier.pityEligible && g.pityCounter >= LEGEND_PITY_HARD - 1) {
      const secretShare = tier.weights["سرية"] ? Math.min(25, tier.weights["سرية"] * 4) : 0;
      return this.rng() * 100 < secretShare ? "سرية" : "أسطورية";
    }
    if (tier.pityEligible && g.pityCounter >= LEGEND_PITY_SOFT - 1) {
      const steps = g.pityCounter - (LEGEND_PITY_SOFT - 2);
      const baseHigh = (tier.weights["أسطورية"] || 0) + (tier.weights["سرية"] || 0);
      if (this.rng() * 100 < Math.min(95, baseHigh + steps * 6)) {
        const ratio = tier.weights["سرية"] ? tier.weights["سرية"] / Math.max(1, baseHigh) : 0;
        return this.rng() < ratio ? "سرية" : "أسطورية";
      }
    }
    if (tier.pityEligible && g.epicPity >= EPIC_PITY_HARD - 1) {
      const pool = Object.entries(tier.weights).filter(([k]) => RARITIES[k].rank >= 3);
      if (pool.length) return this.weighted(pool);
    }
    return this.weighted(Object.entries(tier.weights));
  }
  weighted(entries) {
    const total = entries.reduce((s, [, w]) => s + w, 0);
    let roll = this.rng() * total;
    for (const [k, w] of entries) { roll -= w; if (roll <= 0) return k; }
    return entries[entries.length - 1][0];
  }
  pull(jid, { tier: tierKey = "برونزي", count = 1 } = {}) {
    const tier = own(GACHA_TIERS, tierKey);
    if (!tier) return { ok: false, error: "بوابة سحب غير معروفة." };
    if (!isValidPullCount(count)) return { ok: false, error: "عدد سحب غير صالح — 1 أو 10 فقط." };
    const n = count;
    const cost = Math.round(tier.cost * n * (n === 10 ? MULTI_DISCOUNT : 1));
    const paid = this.currency.spend(jid, cost, { type: "gacha_pull", note: tierKey });
    if (!paid.ok) return { ok: false, error: paid.error || "رصيد غير كافٍ." };
    const u = this.user(jid), g = u.gacha, pulls = [];
    for (let i = 0; i < n; i++) {
      const pityBefore = g.pityCounter;
      let rarity = this.rollRarity(tier, g);
      if (n === 10 && i === 9 && RARITIES[rarity].rank < 3) rarity = "ملحمية"; // ضمان العشري
      const candidates = CHAR_POOL.filter((c) => c.rarity === rarity);
      const picked = candidates[Math.floor(this.rng() * candidates.length)] || CHAR_POOL[0];
      const high = RARITIES[rarity].rank >= 4, epicPlus = RARITIES[rarity].rank >= 3;
      if (tier.pityEligible) { g.pityCounter = high ? 0 : pityBefore + 1; g.epicPity = epicPlus ? 0 : g.epicPity + 1; }
      g.totalPulls++; g.starDust += RARITIES[rarity].dust;
      const existing = g.characters.find((c) => c.id === picked.id);
      let isNew = false;
      if (existing) { existing.awakening = Math.min(6, (existing.awakening || 0) + 1); }
      else { g.characters.push({ uid: `char_${crypto.randomBytes(4).toString("hex")}`, id: picked.id, level: 1, awakening: 0 }); isNew = true; if (!g.favoriteUid) g.favoriteUid = g.characters[g.characters.length - 1].uid; }
      const rec = { charId: picked.id, name: picked.name, rarity, badge: RARITIES[rarity].badge, tier: tierKey, pityAtPull: pityBefore + 1, isNew, at: Date.now() };
      g.pullHistory.push(rec); if (g.pullHistory.length > 50) g.pullHistory = g.pullHistory.slice(-50);
      pulls.push(rec);
    }
    this.save();
    return { ok: true, pulls, cost, balance: paid.balance, pity: this.pityView(g) };
  }
  weaponPull(jid, { count = 1 } = {}) {
    if (!isValidPullCount(count)) return { ok: false, error: "عدد سحب غير صالح — 1 أو 10 فقط." };
    const n = count;
    const cost = Math.round(WEAPON_PULL_COST * n * (n === 10 ? MULTI_DISCOUNT : 1));
    const paid = this.currency.spend(jid, cost, { type: "weapon_pull" });
    if (!paid.ok) return { ok: false, error: paid.error || "رصيد غير كافٍ." };
    const u = this.user(jid), wg = u.weaponGacha, pulls = [];
    const weights = { "نادرة": 62, "ملحمية": 28, "أسطورية": 8.5, "سرية": 1.5 };
    for (let i = 0; i < n; i++) {
      let rarity;
      if (wg.pityCounter >= WEAPON_HARD_PITY - 1) rarity = this.rng() < 0.15 ? "سرية" : "أسطورية";
      else if (wg.epicPity >= WEAPON_EPIC_PITY - 1) rarity = this.weighted(Object.entries(weights).filter(([k]) => RARITIES[k].rank >= 3));
      else rarity = this.weighted(Object.entries(weights));
      const candidates = WEAPON_POOL.filter((w) => w.rarity === rarity);
      const picked = candidates[Math.floor(this.rng() * candidates.length)] || WEAPON_POOL[1];
      const high = RARITIES[rarity].rank >= 4;
      wg.pityCounter = high ? 0 : wg.pityCounter + 1;
      wg.epicPity = RARITIES[rarity].rank >= 3 ? 0 : wg.epicPity + 1;
      wg.totalPulls++;
      const entry = { uid: `wpn_${crypto.randomBytes(4).toString("hex")}`, id: picked.id, level: 1, refinement: 1, boughtAt: Date.now() };
      u.weapons.push(entry);
      const rec = { weaponId: picked.id, name: picked.name, rarity, badge: RARITIES[rarity].badge, uid: entry.uid, at: Date.now() };
      wg.pullHistory.push(rec); pulls.push(rec);
    }
    this.save();
    return { ok: true, pulls, cost, balance: paid.balance };
  }
  pityView(g) {
    return { legendPity: g.pityCounter, legendSoftPity: LEGEND_PITY_SOFT, legendHardPity: LEGEND_PITY_HARD,
      epicPity: g.epicPity, epicHardPity: EPIC_PITY_HARD, pullsUntilHardPity: Math.max(0, LEGEND_PITY_HARD - g.pityCounter),
      starDust: g.starDust, totalPulls: g.totalPulls };
  }
  equipWeapon(jid, uid) {
    if (!isSafeKey(uid)) return { ok: false, error: "معرّف سلاح غير صالح." };
    const u = this.user(jid);
    const w = u.weapons.find((x) => x.uid === uid);
    if (!w) return { ok: false, error: "السلاح غير موجود في مخزونك." };
    u.equippedWeaponUid = uid; this.save();
    return { ok: true, weapon: withPower(weaponStats(w)) };
  }
  buyWeapon(jid, id) {
    if (!isSafeKey(id)) return { ok: false, error: "معرّف سلاح غير صالح." };
    const tpl = weaponById.get(id);
    if (!tpl || tpl.gachaOnly) return { ok: false, error: "سلاح غير متاح في المتجر." };
    if (tpl.price > 0) { const p = this.currency.spend(jid, tpl.price, { type: "weapon_buy", note: tpl.name }); if (!p.ok) return { ok: false, error: p.error || "رصيد غير كافٍ." }; }
    const u = this.user(jid);
    const entry = { uid: `wpn_${crypto.randomBytes(4).toString("hex")}`, id, level: 1, refinement: 1, boughtAt: Date.now() };
    u.weapons.push(entry); this.save();
    return { ok: true, weapon: withPower(weaponStats(entry)) };
  }
  upgradeWeapon(jid, uid) {
    const u = this.user(jid);
    const w = u.weapons.find((x) => x.uid === (uid || u.equippedWeaponUid));
    if (!w) return { ok: false, error: "السلاح غير موجود." };
    const st = weaponStats(w);
    if (st.level >= 10) return { ok: false, error: "أقصى مستوى." };
    const p = this.currency.spend(jid, st.upgradeCost, { type: "weapon_upgrade", note: st.name });
    if (!p.ok) return { ok: false, error: p.error || "رصيد غير كافٍ." };
    w.level = st.level + 1; this.save();
    return { ok: true, weapon: withPower(weaponStats(w)), cost: st.upgradeCost };
  }
  salvageWeapon(jid, uid) { // تفكيك: مون + غبار نجوم، لا يُفكك المجهّز/الأخير/غير القابل
    if (!isSafeKey(uid)) return { ok: false, error: "معرّف سلاح غير صالح." };
    const u = this.user(jid);
    const idx = u.weapons.findIndex((x) => x.uid === uid);
    if (idx < 0) return { ok: false, error: "السلاح غير موجود." };
    if (uid === u.equippedWeaponUid) return { ok: false, error: "لا تفكك السلاح المجهّز — جهّز غيره أولًا." };
    if (u.weapons.length <= 1) return { ok: false, error: "لا تفكك سلاحك الأخير." };
    const st = weaponStats(u.weapons[idx]);
    if (!st.sellable) return { ok: false, error: "هذا السلاح غير قابل للتفكيك." };
    u.weapons.splice(idx, 1);
    u.gacha.starDust += st.salvageDust;
    const paid = this.currency.earn(jid, st.sellValue, { type: "weapon_salvage", note: st.name });
    this.save();
    return { ok: true, gained: st.sellValue, dust: st.salvageDust, balance: paid.balance };
  }
  setFavoriteChar(jid, uid) {
    if (!isSafeKey(uid)) return { ok: false, error: "معرّف شخصية غير صالح." };
    const u = this.user(jid);
    if (!u.gacha.characters.some((c) => c.uid === uid)) return { ok: false, error: "الشخصية غير موجودة." };
    u.gacha.favoriteUid = uid; this.save();
    return { ok: true, favoriteUid: uid };
  }
  upgradeChar(jid, uid) {
    if (!isSafeKey(uid)) return { ok: false, error: "معرّف شخصية غير صالح." };
    const u = this.user(jid);
    const c = u.gacha.characters.find((x) => x.uid === uid);
    if (!c) return { ok: false, error: "الشخصية غير موجودة." };
    if ((c.level || 1) >= 20) return { ok: false, error: "أقصى مستوى." };
    const cost = 200 * (c.level || 1);
    const p = this.currency.spend(jid, cost, { type: "char_upgrade" });
    if (!p.ok) return { ok: false, error: p.error || "رصيد غير كافٍ." };
    c.level = (c.level || 1) + 1; this.save();
    return { ok: true, level: c.level, cost };
  }
  charView(c, favoriteUid) {
    const tpl = charById.get(c.id) || { name: String(c.id || "شخصية").slice(0, 32), rarity: "عادية", element: "—", atk: 20, def: 12 };
    const mult = 1 + ((c.level || 1) - 1) * 0.06 + (c.awakening || 0) * 0.08;
    const atk = Math.round(tpl.atk * mult), def = Math.round(tpl.def * mult);
    return { uid: c.uid, id: c.id, name: tpl.name, rarity: tpl.rarity, badge: (own(RARITIES, tpl.rarity) || RARITIES["عادية"]).badge, element: tpl.element,
      level: c.level || 1, awakening: c.awakening || 0, atk, def, power: atk * 2 + def, isFavorite: c.uid === favoriteUid };
  }
  combatBonus(jid) {
    const u = this.user(jid);
    const w = withPower(weaponStats(u.weapons.find((x) => x.uid === u.equippedWeaponUid) || u.weapons[0]));
    const fav = u.gacha.characters.find((c) => c.uid === u.gacha.favoriteUid);
    const ch = fav ? this.charView(fav, u.gacha.favoriteUid) : null;
    return { atk: w.atkBonus + (ch ? Math.round(ch.atk / 4) : 0), def: w.defBonus + (ch ? Math.round(ch.def / 4) : 0),
      crit: 0, weaponName: w.name, charName: ch?.name || "", power: w.power + (ch?.power || 0) };
  }
  state(jid) {
    const u = this.user(jid), g = u.gacha;
    const weapons = u.weapons.map((w) => ({ ...withPower(weaponStats(w)), equipped: w.uid === u.equippedWeaponUid }));
    return {
      gacha: {
        tiers: Object.values(GACHA_TIERS).map((t) => ({ key: t.key, label: t.label, cost: t.cost, multiCost: Math.round(t.cost * 10 * MULTI_DISCOUNT), minLevel: t.minLevel, pityEligible: t.pityEligible, rates: tierRates(t) })),
        pity: this.pityView(g),
        characters: g.characters.map((c) => this.charView(c, g.favoriteUid)).sort((a, b) => b.power - a.power),
        history: [...g.pullHistory].slice(-20).reverse(),
        weaponPull: { cost: WEAPON_PULL_COST, multiCost: Math.round(WEAPON_PULL_COST * 10 * MULTI_DISCOUNT),
          pity: u.weaponGacha.pityCounter, hardPity: WEAPON_HARD_PITY, epicPity: u.weaponGacha.epicPity, epicHardPity: WEAPON_EPIC_PITY,
          rates: [{ rarity: "نادرة", pct: 62 }, { rarity: "ملحمية", pct: 28 }, { rarity: "أسطورية", pct: 8.5 }, { rarity: "سرية", pct: 1.5 }],
          history: [...(u.weaponGacha.pullHistory || [])].slice(-20).reverse() },
      },
      weapons: { equippedUid: u.equippedWeaponUid, inventory: weapons.sort((a, b) => b.power - a.power),
        shop: WEAPON_POOL.filter((w) => !w.gachaOnly).map((w) => ({ id: w.id, name: w.name, rarity: w.rarity, badge: RARITIES[w.rarity].badge, price: w.price, baseAtk: w.baseAtk, baseDef: w.baseDef, power: w.baseAtk * 2 + w.baseDef })) },
      combat: this.combatBonus(jid),
    };
  }
}
