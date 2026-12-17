/**
 * 🌐 MUSASHI BOT · lib/clanwars/unified.js
 * الخدمة الموحّدة لصفحة ساحة العشائر: قتالات العشائر + الأسلحة فقط.
 * الغاتشا رسميًا في /games/gacha وحدها — أفعالها القديمة هنا (pull/favoriteChar/
 * upgradeChar) تُردّ بإشارة تحويل دون تنفيذ أو خصم، وحالتها لا تُعرض هنا.
 * - حالة واحدة للصفحة (clan state + arsenal state).
 * - منع تكرار (idempotency) لكل فعل مُغيِّر بما فيه السحب: إعادة إرسال نفس
 *   المفتاح تُعيد النتيجة المخزّنة دون خصم/سحب ثانٍ. يُحفظ في حالة المحرك
 *   الدائمة (global.db.clanWarsWeb.arsenalIdem) فيصمد عبر إعادة التشغيل.
 * - السلاح/الشخصية المجهّزة تدخل ضرر قتال العشائر عبر combatProvider
 *   (يُربط في botStore/المعاينة) بسقوف موازنة داخل المحرك.
 */
import { gachaMovedResult } from "../gachaWebShared.js";

// أفعال غاتشا قديمة: تبقى معروفة للخادم كي تُردّ بتحويل واضح لا بخطأ غامض
export const GACHA_MOVED_ACTIONS = new Set(["pull", "favoriteChar", "upgradeChar"]);
const ARSENAL_ACTIONS = {
  weaponPull: (a, jid, p) => a.weaponPull(jid, { count: p.count }),
  equipWeapon: (a, jid, p) => a.equipWeapon(jid, p.uid),
  buyWeapon: (a, jid, p) => a.buyWeapon(jid, p.id),
  upgradeWeapon: (a, jid, p) => a.upgradeWeapon(jid, p.uid),
  enhanceWeapon: (a, jid, p) => a.enhanceWeapon?.(jid, p.uid) ?? { ok: false, error: "التطوير غير متاح هنا" },
  salvageWeapon: (a, jid, p) => a.salvageWeapon(jid, p.uid),
};
export const UNIFIED_ACTIONS = new Set([
  "challenge", "accept", "decline", "attack", "donate", "upgrade", "gear", "officer", "create", "join",
  ...Object.keys(ARSENAL_ACTIONS),
  ...GACHA_MOVED_ACTIONS,
]);

export function createUnifiedService({ engine, arsenal, allowStandaloneCreate = false }) {
  const eng = () => (typeof engine === "function" ? engine() : engine);
  async function idem(jid, action, key, fn) {
    const e = eng();
    if (!e.s.arsenalIdem || typeof e.s.arsenalIdem !== "object" || Array.isArray(e.s.arsenalIdem)) e.s.arsenalIdem = {};
    for (const dk of ["__proto__", "constructor", "prototype"])
      if (Object.prototype.hasOwnProperty.call(e.s.arsenalIdem, dk)) delete e.s.arsenalIdem[dk];
    const k = `${jid}|${action}|${String(key).slice(0, 80)}`;
    const prev = Object.prototype.hasOwnProperty.call(e.s.arsenalIdem, k) ? e.s.arsenalIdem[k] : null;
    if (prev && prev.result && typeof prev.result === "object" && Date.now() - (typeof prev.at === "number" ? prev.at : 0) < 24 * 3600 * 1000)
      return { ...structuredClone(prev.result), duplicate: true };
    const result = await fn();
    if (result?.ok) {
      e.s.arsenalIdem[k] = { at: Date.now(), result: structuredClone(result) };
      const keys = Object.keys(e.s.arsenalIdem);
      if (keys.length > 500) for (const old of keys.slice(0, keys.length - 500)) delete e.s.arsenalIdem[old];
      e.save();
    }
    return result;
  }
  return {
    state(jid) {
      const base = eng().stateFor(jid);
      let arsenalState = null;
      try { arsenalState = arsenal.state(jid); } catch { arsenalState = null; }
      if (arsenalState?.gacha) {
        // لا حالة غاتشا ثانية هنا: يبقى سحب الأسلحة وغبار النجوم فقط (لتبويب الأسلحة)
        const { weaponPull, pity } = arsenalState.gacha;
        arsenalState = { ...arsenalState, weaponPull: arsenalState.weaponPull || weaponPull, starDust: arsenalState.starDust ?? pity?.starDust ?? 0 };
        delete arsenalState.gacha;
      }
      return { ...base, arsenal: arsenalState };
    },
    async action(jid, action, p = {}, idempotencyKey) {
      if (!p || typeof p !== "object" || Array.isArray(p)) p = {};
      const e = eng();
      if (GACHA_MOVED_ACTIONS.has(action)) return gachaMovedResult(); // لا خصم ولا سحب من هنا
      if (ARSENAL_ACTIONS[action]) return idem(jid, action, idempotencyKey, () => ARSENAL_ACTIONS[action](arsenal, jid, p));
      switch (action) {
        case "challenge": return e.challenge(jid, p.target, { startsInMs: p.startsInMs, idempotencyKey });
        case "accept": return e.respondChallenge(jid, true, { idempotencyKey });
        case "decline": return e.respondChallenge(jid, false, { idempotencyKey });
        case "attack": return e.attack(jid, p.skill, { idempotencyKey });
        case "donate": return e.donate(jid, p.amount, { idempotencyKey });
        case "upgrade": return e.upgrade(jid, p.building, { idempotencyKey });
        case "gear": return e.buyGear(jid, p.kind, p.item, { idempotencyKey });
        case "officer": return e.setOfficer(jid, p.targetJid, p.promote !== false);
        case "create": return allowStandaloneCreate ? e.createClan(jid, p.name) : { ok: false, error: "أنشئ عشيرتك من واتساب: .عشيرة انشاء <اسم>" };
        case "join": return allowStandaloneCreate ? e.joinClan(jid, p.target) : { ok: false, error: "انضم من واتساب: .عشيرة انضمام <اسم>" };
        default: return { ok: false, error: "عملية غير معروفة" };
      }
    },
  };
}
