/**
 * ⚔️ MUSASHI BOT · lib/clanwars/botArsenal.js
 * ترسانة ساحة العشائر في البوت الحقيقي: الأسلحة فقط — تفويض كامل للأنظمة
 * القائمة، لا اقتصاد موازٍ، لا نسخ مخزون، لا فقد:
 * - الأسلحة: core/duels.js + core/weapons.js (user.weapons/equippedWeaponUid)
 * - الغاتشا رسميًا في /games/gacha وحدها (core/gacha.js)؛ من هنا تُقرأ فقط
 *   الشخصية المفضلة/الأقوى وغبار النجوم لحساب قوة قتال العشائر وعرضها.
 * الهجرة: لا شيء يُنقل؛ الويب يقرأ نفس الحقول التي تقرأها أوامر واتساب،
 * وensureWeaponsInventory/ensureGachaBucket القائمتان تستكملان الأشكال القديمة.
 */
import { MULTI_PULL_DISCOUNT, getPityStatus, getCollection } from "../../core/gacha.js";
import {
  WEAPON_CATALOG, WEAPON_PULL_COST, WEAPON_EPIC_PITY, WEAPON_HARD_PITY,
  getWeaponsInventory, getWeaponInfo, getWeaponBannerStatus, equipWeapon,
  pullWeapon, pullMultiWeapons, sellWeapon,
} from "../../core/duels.js";
import { buyWeaponShared, upgradeWeaponShared, enhanceWeaponShared, getWeaponsLog } from "../../core/weapons.js";
import { getBalance } from "../economy/currency.js";

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const isSafeId = (v) => typeof v === "string" && v.length > 0 && v.length <= 120 && !DANGEROUS_KEYS.has(v);
const badId = { ok: false, error: "معرّف غير صالح." };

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
    const inv = getWeaponsInventory(jid);
    const banner = getWeaponBannerStatus(jid);
    return {
      // لا بوابات/نسب/pity/سجل/شخصيات غاتشا هنا — كلها في /games/gacha الرسمية
      balance: getBalance(global.db?.users?.[jid]), // موحّد mon+قديم — لا صفر مضلّل
      starDust: pity.starDust,
      weaponPull: {
        cost: WEAPON_PULL_COST, multiCost: Math.round(WEAPON_PULL_COST * 10 * MULTI_PULL_DISCOUNT),
        pity: banner.pityCounter, hardPity: WEAPON_HARD_PITY, epicPity: banner.epicPity, epicHardPity: WEAPON_EPIC_PITY,
        featured: (banner.banner?.featuredWeapons || []).map((w) => ({ name: clean(w.name), rarity: w.rarity })),
        rates: [], // نسب بنر الأسلحة التفصيلية في core/duels.js — تُعرض حدود الضمان فقط حتى لا ننشر رقمًا غير موثّق
        history: getWeaponsLog(jid, 20),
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
  async weaponPull(jid, { count = 1 } = {}) {
    if (count !== 1 && count !== 10) return { ok: false, error: "عدد سحب غير صالح — 1 أو 10 فقط." };
    const res = count === 10 ? await pullMultiWeapons(jid, { count: 10 }) : await pullWeapon(jid);
    if (!res?.ok) return { ok: false, error: clean(res?.error, 300) || "تعذّر سحب السلاح" };
    const rolls = res.results || [res];
    return { ok: true, pulls: rolls.map((r) => ({ name: clean(r.weapon?.name || r.name), rarity: r.weapon?.rarity || r.rarity })) };
  },
  equipWeapon: (jid, uid) => { if (!isSafeId(uid)) return badId; const r = equipWeapon(jid, uid); return r.ok ? { ok: true, weapon: weaponView(r.weapon) } : { ok: false, error: clean(r.error, 300) }; },
  buyWeapon: async (jid, id) => { if (!isSafeId(id)) return badId; const r = await buyWeaponShared(jid, id); return r.ok ? { ok: true } : { ok: false, error: clean(r.error, 300) }; },
  upgradeWeapon: async (jid, uid) => { if (uid !== undefined && uid !== null && uid !== "" && !isSafeId(uid)) return badId; const r = await upgradeWeaponShared(jid, uid); return r.ok ? { ok: true, cost: r.cost } : { ok: false, error: clean(r.error, 300) }; },
  enhanceWeapon: async (jid, uid) => { if (uid !== undefined && uid !== null && uid !== "" && !isSafeId(uid)) return badId; const r = await enhanceWeaponShared(jid, uid); return r.ok ? { ok: true, success: r.success } : { ok: false, error: clean(r.error, 300) }; },
  salvageWeapon: async (jid, uid) => {
    if (!isSafeId(uid)) return badId;
    if (getWeaponsInventory(jid).equippedUid === uid) return { ok: false, error: "لا تفكك السلاح المجهّز — جهّز غيره أولًا." };
    const r = await sellWeapon(jid, uid, { confirm: true });
    return r.ok ? { ok: true, gained: r.gainedCookies ?? 0 } : { ok: false, error: clean(r.error, 300) };
  },
};
