/**
 * 🔱 MUSASHI BOT · core/weapons.js
 * المنطق المشترك الوحيد لمتجر الأسلحة (شراء · ترقية · تطوير/تهذيب) —
 * تُستدعى هذه الدوال من المحادثة (.ترقية/.تطوير/.متجر_الاسلحة) ومن الويب
 * (/api/weapons/*) معاً — ممنوع أي مسار منطق موازٍ حتى لا يختلف الاقتصاد
 * بين الواجهتين ولا يحدث غش.
 *
 * - الشراء: نفس منطق duels.buyWeapon (نفس الأسعار، نفس شروط المستوى).
 * - الترقية: تكلفة upgradeBase×1.35^(level-1) بسقف MAX_WEAPON_LEVEL (10).
 * - التطوير (تهذيب الصقل R1→R5): حجارة الروح spiritStone [2,4,8,16]
 *   بنسب نجاح 100%/75%/50%/35% — عند الفشل يُسترد نصف الحجارة،
 *   وبعد فشلين متتاليين في نفس الرتبة يصبح النجاح مضموناً (pity).
 * - الدفع: المحفظة (cookies) أولاً ثم رصيد البنك — بنفس ترتيب البنك الحالي.
 * - سجل العمليات: global.db.bank.weaponsLog[jid] (آخر 50 عملية).
 */
import crypto from "node:crypto";
import { getBalance, setBalance } from "../lib/economy/currency.js";
import { withLock } from "./locks.js";
import {
  MAX_WEAPON_LEVEL,
  MAX_WEAPON_REFINEMENT,
  buyWeapon as duelsBuyWeapon,
  ensureWeaponsInventory,
  computeWeaponStats,
} from "./duels.js";
import { ensureBankAccount } from "../lib/bankWeb.js";
import { getUserMaterials } from "./gacha.js";

export const WEAPONS_RATE_LIMIT = 10; // عمليات/دقيقة لكل لاعب
export const WEAPONS_RATE_WINDOW_MS = 60 * 1000;
export const WEAPONS_LOG_LIMIT = 50;
/** تكلفة التطوير لكل رتبة صقل (R1→R2, R2→R3, R3→R4, R4→R5) بحجارة الروح. */
export const ENHANCE_STONE_COST = Object.freeze([2, 4, 8, 16]);
/** نسب النجاح المقابلة (R1→R2 مضمون). */
export const ENHANCE_SUCCESS_RATES = Object.freeze([1, 0.75, 0.5, 0.35]);
/** عدد الفشل المتتالي الذي يضمن نجاح المحاولة التالية في نفس الرتبة. */
export const ENHANCE_PITY_FAILS = 2;

function weaponsRateStore() {
  global.__mstWeaponsRate ??= new Map();
  return global.__mstWeaponsRate;
}

export function checkWeaponsRate(jid, now = Date.now()) {
  const store = weaponsRateStore();
  const entry = store.get(jid);
  if (!entry || now - entry.start > WEAPONS_RATE_WINDOW_MS) {
    store.set(jid, { start: now, count: 1 });
    if (store.size > 5000) for (const [k, v] of store) if (now - v.start > WEAPONS_RATE_WINDOW_MS) store.delete(k);
    return { allowed: true, remaining: WEAPONS_RATE_LIMIT - 1 };
  }
  entry.count += 1;
  if (entry.count > WEAPONS_RATE_LIMIT) return { allowed: false, remaining: 0 };
  return { allowed: true, remaining: WEAPONS_RATE_LIMIT - entry.count };
}

export function resetWeaponsRate() {
  weaponsRateStore().clear();
}

/** سجل عمليات الأسلحة (آخر 50 للاعب) في UltraDB. */
export function logWeaponOp(jid, entry) {
  try {
    global.db ??= {};
    global.db.bank ??= {};
    global.db.bank.weaponsLog ??= {};
    const log = global.db.bank.weaponsLog[jid] ??= [];
    log.push({ at: Date.now(), ...entry });
    if (log.length > WEAPONS_LOG_LIMIT) log.splice(0, log.length - WEAPONS_LOG_LIMIT);
    global.db.touch?.();
  } catch {}
}

export function getWeaponsLog(jid, limit = WEAPONS_LOG_LIMIT) {
  const log = global.db?.bank?.weaponsLog?.[jid];
  if (!Array.isArray(log)) return [];
  return log.slice(-limit).reverse();
}

/**
 * خصم ذري: المحفظة أولاً ثم رصيد البنك. يُنفّذ داخل قفل المُستدعي.
 * returns { ok, remainingCookies, remainingBank } أو { ok:false, error }.
 */
/**
 * خصم ذري مشترك (المحفظة ثم البنك) — تُستخدم من متجر الأسلحة ومن الكازينو (core/casino.js)
 * returns { ok, remainingCookies, remainingBank } أو { ok:false, error }.
 */
export function takeCombinedPayment(jid, amount) {
  const user = global.db?.users?.[jid];
  if (!user) return { ok: false, error: "⚠️ تعذّر العثور على حسابك." };
  let wallet = getBalance(user);
  const acc = ensureBankAccount(jid);
  let bank = Number(acc?.balance || 0);
  const total = wallet + bank;
  if (total < amount) {
    return { ok: false, error: `🪙 رصيدك لا يكفي! المطلوب: *${amount}* مون (لديك: *${total}* = محفظة ${wallet} + بنك ${bank}).` };
  }
  const walletUsed = Math.min(wallet, amount);
  wallet -= walletUsed;
  const bankUsed = amount - walletUsed;
  bank -= bankUsed;
  setBalance(user, wallet);
  if (acc && bankUsed > 0) acc.balance = bank;
  global.db.touch?.();
  return { ok: true, walletUsed, bankUsed, remainingCookies: wallet, remainingBank: bank };
}

/** تكلفة ترقية سلاح من مستواه الحالي للمستوى التالي (1.35 أُسّي). */
export function sharedUpgradeCost(tpl, level) {
  return Math.round(Number(tpl.upgradeBase || 200) * Math.pow(1.35, Math.max(0, level - 1)));
}

/**
 * شراء سلاح من المتجر (نفس منطق المحادثة الحالي حرفياً + سجل).
 * selector: رقم فهرسة المتجر أو id أو جزء من الاسم.
 */
export async function buyWeaponShared(jid, selector) {
  const res = await duelsBuyWeapon(jid, selector);
  if (res.ok) {
    logWeaponOp(jid, { op: "buy", weapon: res.weapon?.name, cost: res.weapon?.price || 0, slot: res.slot });
  }
  return res;
}

/**
 * ترقية سلاح (رفع المستوى حتى Lv.10) — تكلفة 1.35 أُسّي، الدفع محفظة→بنك.
 * selector اختياري: رقم/uid/id — الافتراضي السلاح المجهَّز.
 */
export async function upgradeWeaponShared(jid, selector = null) {
  const { locked, result } = await withLock(`weapons:op:${jid}`, () =>
    (async () => {
      const bag = ensureWeaponsInventory(jid);
      if (!bag) return { ok: false, error: "⚠️ تعذّر العثور على حسابك." };
      const { user, weapons } = bag;

      let entry = weapons.find((w) => w.uid === user.equippedWeaponUid) || weapons[0];
      if (selector != null && String(selector).trim() !== "") {
        const raw = String(selector).trim();
        const num = /^\d+$/.test(raw) ? Number(raw) : null;
        const idx = num !== null
          ? (num >= 1 && num <= weapons.length ? num - 1 : -1)
          : weapons.findIndex((w) => w.uid === raw || w.id === raw);
        if (idx === -1) return { ok: false, error: "❌ لم أجد هذا السلاح في مخزونك. اعرض أرقام أسلحتك عبر *.اسلحتي*." };
        entry = weapons[idx];
      }

      const info = computeWeaponStats(entry);
      if (info.isMax) {
        return { ok: false, error: `✨ سلاحك *${info.name}* وصل لأقصى مستوى (Lv.${MAX_WEAPON_LEVEL})!` };
      }
      const cost = sharedUpgradeCost(info, info.level);
      const pay = takeCombinedPayment(jid, cost);
      if (!pay.ok) return pay;
      entry.level = info.level + 1;
      global.db.touch?.();
      const updated = computeWeaponStats(entry);
      logWeaponOp(jid, { op: "upgrade", weapon: info.name, from: info.level, to: updated.level, cost, walletUsed: pay.walletUsed, bankUsed: pay.bankUsed });
      return { ok: true, weapon: updated, cost, remainingCookies: pay.remainingCookies, remainingBank: pay.remainingBank, walletUsed: pay.walletUsed, bankUsed: pay.bankUsed };
    })()
  );
  if (locked) return { ok: false, error: "⏳ جاري تنفيذ عملية أسلحة، انتظر لحظة." };
  return result;
}

/**
 * تطوير/تهذيب سلاح (صقل R1→R5) بحجارة الروح:
 * - التكلفة: 2, 4, 8, 16 حجارة لكل رتبة.
 * - النجاح: 100% / 75% / 50% / 35%.
 * - عند الفشل: يُسترد نصف الحجارة + عدّاد pity — فشلان متتاليان في نفس
 *   الرتبة يضمنان نجاح المحاولة التالية.
 * - سقف R5 يفتح التوهج الأسطوري.
 */
export async function enhanceWeaponShared(jid, selector = null, { rng = Math.random } = {}) {
  const { locked, result } = await withLock(`weapons:op:${jid}`, () =>
    (async () => {
      const bag = ensureWeaponsInventory(jid);
      if (!bag) return { ok: false, error: "⚠️ تعذّر العثور على حسابك." };
      const { user, weapons } = bag;

      let entry = weapons.find((w) => w.uid === user.equippedWeaponUid) || weapons[0];
      if (selector != null && String(selector).trim() !== "") {
        const raw = String(selector).trim();
        const num = /^\d+$/.test(raw) ? Number(raw) : null;
        const idx = num !== null
          ? (num >= 1 && num <= weapons.length ? num - 1 : -1)
          : weapons.findIndex((w) => w.uid === raw || w.id === raw);
        if (idx === -1) return { ok: false, error: "❌ لم أجد هذا السلاح في مخزونك. اعرض أرقام أسلحتك عبر *.اسلحتي*." };
        entry = weapons[idx];
      }

      const info = computeWeaponStats(entry);
      if (info.isMaxRefined) {
        return { ok: false, error: `✨ *${info.name}* في أقصى صقل (R${MAX_WEAPON_REFINEMENT}) — التوهج الأسطوري مفعّل!` };
      }

      const tierIdx = info.refinement - 1; // R1→R2 = 0 ... R4→R5 = 3
      const stoneCost = ENHANCE_STONE_COST[tierIdx];
      const successRate = ENHANCE_SUCCESS_RATES[tierIdx];

      const mats = getUserMaterials(jid);
      const stones = Number(mats?.spiritStone || 0);
      if (stones < stoneCost) {
        return { ok: false, error: `💎 تحتاج *${stoneCost}* حجر روح لتطوير *${info.name}* إلى R${info.refinement + 1} (لديك: ${stones}). اجمعها من الزنزانة أو السحب.` };
      }

      // pity: فشلان متتاليان في نفس الرتبة ⇒ نجاح مضمون
      user.weaponEnhancePity ??= {};
      const pity = user.weaponEnhancePity;
      const pityKey = String(entry.uid);
      const guaranteed = Number(pity[pityKey] || 0) >= ENHANCE_PITY_FAILS;

      mats.spiritStone = stones - stoneCost;
      const success = guaranteed || rng() < successRate;

      if (!success) {
        const refund = Math.ceil(stoneCost / 2);
        mats.spiritStone += refund;
        pity[pityKey] = Number(pity[pityKey] || 0) + 1;
        global.db.touch?.();
        logWeaponOp(jid, { op: "enhance", weapon: info.name, failed: true, to: info.refinement + 1, stones: stoneCost, refund });
        return {
          ok: true,
          success: false,
          weapon: info,
          stones: stoneCost,
          refund,
          successRate,
          pityLeft: Math.max(0, ENHANCE_PITY_FAILS - Number(pity[pityKey] || 0)),
          message: `💔 فشل التطوير! استُرد *${refund}* حجر روح. ${Number(pity[pityKey]) >= ENHANCE_PITY_FAILS ? "🎯 محاولتك القادمة مضمونة النجاح!" : `🎯 بعد ${ENHANCE_PITY_FAILS - Number(pity[pityKey])} فشل إضافي يصبح النجاح مضموناً.`}`,
        };
      }

      entry.refinement = info.refinement + 1;
      delete pity[pityKey];
      global.db.touch?.();
      const updated = computeWeaponStats(entry);
      logWeaponOp(jid, { op: "enhance", weapon: info.name, from: info.refinement, to: updated.refinement, stones: stoneCost, guaranteed });
      return {
        ok: true,
        success: true,
        weapon: updated,
        stones: stoneCost,
        successRate,
        guaranteed,
        remainingStones: mats.spiritStone,
        message: `🔥 تم تطوير *${info.name}* إلى *${updated.refinementLabel}* بخطوبه! ${updated.refinement >= MAX_WEAPON_REFINEMENT ? "✨ التوهج الأسطوري مفعّل!" : ""}`,
      };
    })()
  );
  if (locked) return { ok: false, error: "⏳ جاري تنفيذ عملية أسلحة، انتظر لحظة." };
  return result;
}
