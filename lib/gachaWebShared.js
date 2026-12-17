/**
 * 🎴 MUSASHI BOT · lib/gachaWebShared.js
 * الغاتشا الرسمية الوحيدة هي /games/gacha (lib/webgames/gacha.html + /api/gacha/*).
 * هذا الملف هو نقطة الاشتراك الوحيدة بينها وبين أي مدخل قديم:
 * - canonicalGachaPath(): تحويل الروابط القديمة (/clanwars?tab=gacha) مع حفظ
 *   t/c/u/n فقط — لا تُسرَّب معاملات أخرى.
 * - tierRates(): نسب معلنة من أوزان GACHA_TIERS نفسها في core/gacha.js.
 * - runGachaPullIdempotent(): منع تكرار مشترك للسحب — نفس (المستخدم + المفتاح)
 *   لا يخصم مرتين مهما كان المدخل، ويُحفظ في global.db.gachaWebIdem (دائم عبر
 *   إعادة التشغيل) مع قفل أثناء التنفيذ ضد الطلبات المتزامنة.
 * البيانات نفسها لم تتغير إطلاقًا: user.gacha (شخصيات/pity/
 * epicPity/50-50/starDust/pullHistory/favoriteUid) عبر core/gacha.js فقط.
 * الرصيد موحّد عبر lib/economy/currency.js: مجموع mon + المفتاح القديم —
 * أي قارئ غاتشا يستخدم gachaBalance/normalizeGachaBalance هنا بدل مفتاح واحد،
 * حتى لا يظهر صفر لمن رصيده في البنك ولا يضيع نصف الرصيد عند التساوي.
 */
import { getBalance, normalizeBalance } from "./economy/currency.js";

/** رصيد الغاتشا الموحّد من سجل المستخدم (mon + قديم، جمع دائمًا). */
export function gachaBalance(user) { return getBalance(user); }
/** طيّ الرصيد الموحّد في mon قبل أي خصم/إضافة غاتشا (داخل قفل المستدعي). */
export function normalizeGachaBalance(user) { return normalizeBalance(user); }
export const CANONICAL_GACHA_PATH = "/games/gacha";
const IDEM_TTL_MS = 24 * 3600 * 1000;
const IDEM_CAP = 500;
const inFlight = new Map(); // `${jid}|${key}` -> Promise (طلبات متزامنة بنفس المفتاح)
const memoryStore = {}; // بديل فقط حين لا توجد global.db (اختبارات معزولة)

/** مسار الغاتشا الرسمية مع حفظ معاملات الهوية t/c/u/n من رابط قديم. */
export function canonicalGachaPath(searchParams) {
  const out = new URLSearchParams();
  for (const k of ["c", "u", "n", "t"]) {
    const v = searchParams?.get?.(k);
    if (v) out.set(k, v);
  }
  const qs = out.toString();
  return qs ? `${CANONICAL_GACHA_PATH}?${qs}` : CANONICAL_GACHA_PATH;
}

/** نتيجة موحّدة لأي فعل غاتشا قديم عبر /api/clanwars/action — لا تنفيذ ولا خصم. */
export function gachaMovedResult() {
  return {
    ok: false,
    code: "gacha_moved",
    redirect: CANONICAL_GACHA_PATH,
    error: "الغاتشا انتقلت إلى صفحتها الرسمية الوحيدة — افتح .غاتشا أو بوابة الغاتشا. لم يُخصم منك شيء.",
  };
}

/** نسب البوابة كنسب مئوية من أوزانها الفعلية (مجموعها 100). */
export function tierRates(tier, rarities = {}) {
  const raw = (tier && typeof tier === "object" && tier.weights && typeof tier.weights === "object" && !Array.isArray(tier.weights)) ? tier.weights : {};
  const entries = Object.entries(raw).filter(([rarity, w]) =>
    !["__proto__", "constructor", "prototype"].includes(rarity) &&
    typeof w === "number" && Number.isFinite(w) && w > 0);
  const total = entries.reduce((a, [, w]) => a + w, 0) || 1;
  const safeRarities = (rarities && typeof rarities === "object" && !Array.isArray(rarities)) ? rarities : {};
  return entries.map(([rarity, w]) => ({
    rarity,
    badge: (Object.prototype.hasOwnProperty.call(safeRarities, rarity) ? safeRarities[rarity]?.badge : null) || rarity,
    pct: Math.round((w / total) * 1000) / 10,
  }));
}

function idemStore() {
  if (global.db && typeof global.db === "object") {
    if (!global.db.gachaWebIdem || typeof global.db.gachaWebIdem !== "object" || Array.isArray(global.db.gachaWebIdem))
      global.db.gachaWebIdem = {};
    for (const dk of ["__proto__", "constructor", "prototype"])
      if (Object.prototype.hasOwnProperty.call(global.db.gachaWebIdem, dk)) delete global.db.gachaWebIdem[dk];
    return global.db.gachaWebIdem;
  }
  return memoryStore;
}

/**
 * تنفيذ سحب بمنع تكرار مشترك. بلا مفتاح: يُنفَّذ كما كان (توافق عملاء قدامى) —
 * صفحة الغاتشا الرسمية ترسل مفتاحًا جديدًا لكل نقرة مقصودة دائمًا.
 * النتيجة الناجحة فقط تُخزَّن؛ الفشل (رصيد/تبريد) لا يُحجز به المفتاح.
 */
export async function runGachaPullIdempotent(jid, rawKey, fn) {
  const key = String(rawKey || "").trim().slice(0, 80);
  if (!key) return fn();
  const k = `${jid}|pull|${key}`;
  const store = idemStore();
  const prev = Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null;
  if (prev && prev.result && typeof prev.result === "object" && Date.now() - (typeof prev.at === "number" ? prev.at : 0) < IDEM_TTL_MS) {
    return { ...structuredClone(prev.result), duplicate: true };
  }
  if (inFlight.has(k)) {
    const result = await inFlight.get(k);
    return result?.ok ? { ...structuredClone(result), duplicate: true } : result;
  }
  const promise = (async () => {
    const result = await fn();
    if (result?.ok) {
      store[k] = { at: Date.now(), result: structuredClone(result) };
      const keys = Object.keys(store);
      if (keys.length > IDEM_CAP) for (const old of keys.slice(0, keys.length - IDEM_CAP)) delete store[old];
      try { global.db?.touch?.(); } catch {}
      try { global.db?.flushSync?.(); } catch {}
    }
    return result;
  })();
  inFlight.set(k, promise);
  try { return await promise; } finally { inFlight.delete(k); }
}

/** تصفير ذاكرة منع التكرار الاحتياطية (اختبارات فقط). */
export function resetGachaIdemMemory() {
  for (const k of Object.keys(memoryStore)) delete memoryStore[k];
  inFlight.clear();
}
