/**
 * 🎴⚔️ MUSASHI BOT · lib/clanwars/botArsenal.js
 * ترسانة الويب الموحّد في البوت الحقيقي: تفويض كامل للأنظمة القائمة —
 * لا اقتصاد موازٍ، لا نسخ مخزون، لا فقد:
 * - الغاتشا: core/gacha.js (user.gacha: شخصيات/pity/غبار/سجل كما هي)
 * - الأسلحة: core/duels.js + core/weapons.js (user.weapons/equippedWeaponUid)
 * الهجرة: لا شيء يُنقل؛ الويب يقرأ نفس الحقول التي تقرأها أوامر واتساب،
 * وensureWeaponsInventory/ensureGachaBucket القائمتان تستكملان الأشكال القديمة.
 */
import {
  GACHA_TIERS, RARITIES, MULTI_PULL_DISCOUNT, pullCharacter, pullMultiCharacters,
  getPityStatus, getPullHistory, getCollection, setFavoriteCharacter, upgradeCharacter,
  getCurrentFeaturedBanner,
} from "../../core/gacha.js";
import {
  WEAPON_CATALOG, WEAPON_PULL_COST, WEAPON_EPIC_PITY, WEAPON_HARD_PITY,
  getWeaponsInventory, getWeaponInfo, getWeaponBannerStatus, equipWeapon,
  pullWeapon, pullMultiWeapons, sellWeapon,
} from "../../core/duels.js";
import { buyWeaponShared, upgradeWeaponShared, enhanceWeaponShared, getWeaponsLog } from "../../core/weapons.js";
import { tierRates } from "./arsenal.js";

const clean = (v, n = 48) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);
const weaponView = (w) => ({
  uid: w.uid, id: w.id, name: clean(w.name), rarity: w.rarity, badge: w.rarityMeta?.badge || w.rarity,
  level: w.level, refinement: w.refinement, refinementLabel: w.refinementLabel,
  atkBonus: w.atkBonus, defBonus: w.defBonus, upgradeCost: w.upgradeCost, sellValue: w.sellValue,
  salvageDust: 0, sellable: w.sellable, equipped: Boolean(w.equipped),
  power: (w.atkBonus || 0) * 2 + (w.defBonus || 0),
});

export const botArsenal = {
  state(jid) {
    const pity = getPityStatus(jid);
    const collection = getCollection(jid);
    const inv = getWeaponsInventory(jid);
    const banner = getWeaponBannerStatus(jid);
    const featured = getCurrentFeaturedBanner();
    return {
      gacha: {
        tiers: Object.values(GACHA_TIERS).map((t) => ({
          key: t.key, label: t.label, cost: t.cost, multiCost: Math.round(t.cost * 10 * MULTI_PULL_DISCOUNT),
          minLevel: t.minLevel, pityEligible: t.pityEligible, rates: tierRates(t),
        })),
        pity: {
          legendPity: pity.legendPity, legendSoftPity: pity.legendSoftPity, legendHardPity: pity.legendHardPity,
          epicPity: pity.epicPity, epicHardPity: pity.epicHardPity, pullsUntilHardPity: pity.pullsUntilHardPity,
          starDust: pity.starDust, totalPulls: pity.totalPulls, guaranteedFeatured: pity.guaranteedFeatured,
        },
        featured: featured?.featuredChar ? { name: clean(featured.featuredChar.name), rarity: featured.featuredChar.rarity, title: clean(featured.title, 80) } : null,
        characters: (collection.characters || []).map((c) => ({
          uid: c.uid, id: c.id, name: clean(c.name), rarity: c.rarity, badge: RARITIES[c.rarity]?.badge || c.rarity,
          element: c.element, level: c.level, awakening: c.awakening, atk: c.atk, def: c.def,
          power: c.power, isFavorite: Boolean(c.isFavorite),
        })).sort((a, b) => b.power - a.power),
        history: getPullHistory(jid, 20).map((h) => ({ name: clean(h.name), rarity: h.rarity, badge: RARITIES[h.rarity]?.badge || h.rarity, tier: h.tier, pityAtPull: h.pityAtPull, isNew: !h.isDuplicate, at: h.at })),
        weaponPull: {
          cost: WEAPON_PULL_COST, multiCost: Math.round(WEAPON_PULL_COST * 10 * MULTI_PULL_DISCOUNT),
          pity: banner.pityCounter, hardPity: WEAPON_HARD_PITY, epicPity: banner.epicPity, epicHardPity: WEAPON_EPIC_PITY,
          featured: (banner.banner?.featuredWeapons || []).map((w) => ({ name: clean(w.name), rarity: w.rarity })),
          rates: [], // نسب بنر الأسلحة التفصيلية في core/duels.js — تُعرض حدود الضمان فقط حتى لا ننشر رقمًا غير موثّق
          history: getWeaponsLog(jid, 20),
        },
      },
      weapons: {
        equippedUid: inv.equippedUid,
        inventory: inv.weapons.map(weaponView).sort((a, b) => b.power - a.power),
        shop: WEAPON_CATALOG.filter((w) => !w.gachaOnly).map((w) => ({
          id: w.id, name: clean(w.name), rarity: w.rarity, badge: w.rarity, price: w.price,
          baseAtk: w.baseAtk, baseDef: w.baseDef, power: w.baseAtk * 2 + w.baseDef, minLevel: w.minLevel,
        })),
      },
      combat: this.combatBonus(jid),
    };
  },
  /** مكافأة قتال العشائر من السلاح المجهّز + الشخصية المفضلة (تُسقّف في المحرك). */
  combatBonus(jid) {
    const w = getWeaponInfo(jid);
    const collection = getCollection(jid);
    const fav = (collection.characters || []).find((c) => c.isFavorite)
      || [...(collection.characters || [])].sort((a, b) => b.power - a.power)[0];
    return {
      atk: (w?.atkBonus || 0) + (fav ? Math.round(fav.atk / 4) : 0),
      def: (w?.defBonus || 0) + (fav ? Math.round(fav.def / 4) : 0),
      crit: Math.min(0.15, Number(w?.subStat?.type === "critRate" ? w.subStat.value : 0)),
      weaponName: clean(w?.name || ""), charName: clean(fav?.name || ""),
      power: (w?.atkBonus || 0) * 2 + (w?.defBonus || 0) + (fav?.power || 0),
    };
  },
  async pull(jid, { tier = "برونزي", count = 1 } = {}) {
    const res = count === 10 ? await pullMultiCharacters(jid, { tier, count: 10 }) : await pullCharacter(jid, { tier });
    if (!res?.ok) return { ok: false, error: clean(res?.error, 300) || "تعذّر السحب" };
    const rolls = res.results || [res];
    return { ok: true, cost: res.cost ?? res.totalCost ?? 0,
      pulls: rolls.map((r) => ({ name: clean(r.stats?.name || r.name), rarity: r.stats?.rarity || r.rarity, isNew: Boolean(r.isNew) })) };
  },
  async weaponPull(jid, { count = 1 } = {}) {
    const res = count === 10 ? await pullMultiWeapons(jid, { count: 10 }) : await pullWeapon(jid);
    if (!res?.ok) return { ok: false, error: clean(res?.error, 300) || "تعذّر سحب السلاح" };
    const rolls = res.results || [res];
    return { ok: true, pulls: rolls.map((r) => ({ name: clean(r.weapon?.name || r.name), rarity: r.weapon?.rarity || r.rarity })) };
  },
  equipWeapon: (jid, uid) => { const r = equipWeapon(jid, uid); return r.ok ? { ok: true, weapon: weaponView(r.weapon) } : { ok: false, error: clean(r.error, 300) }; },
  buyWeapon: async (jid, id) => { const r = await buyWeaponShared(jid, id); return r.ok ? { ok: true } : { ok: false, error: clean(r.error, 300) }; },
  upgradeWeapon: async (jid, uid) => { const r = await upgradeWeaponShared(jid, uid); return r.ok ? { ok: true, cost: r.cost } : { ok: false, error: clean(r.error, 300) }; },
  enhanceWeapon: async (jid, uid) => { const r = await enhanceWeaponShared(jid, uid); return r.ok ? { ok: true, success: r.success } : { ok: false, error: clean(r.error, 300) }; },
  salvageWeapon: async (jid, uid) => {
    if (getWeaponsInventory(jid).equippedUid === uid) return { ok: false, error: "لا تفكك السلاح المجهّز — جهّز غيره أولًا." };
    const r = await sellWeapon(jid, uid, { confirm: true });
    return r.ok ? { ok: true, gained: r.gainedCookies ?? 0 } : { ok: false, error: clean(r.error, 300) };
  },
  setFavoriteChar: (jid, uid) => { const r = setFavoriteCharacter(jid, uid); return r?.ok === false ? { ok: false, error: clean(r.error, 300) } : { ok: true }; },
  upgradeChar: async (jid, uid) => { const r = await upgradeCharacter(jid, uid); return r?.ok ? { ok: true } : { ok: false, error: clean(r?.error, 300) || "تعذّرت الترقية" }; },
};
