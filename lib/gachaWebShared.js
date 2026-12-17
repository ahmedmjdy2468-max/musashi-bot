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
 * البيانات نفسها لم تتغير إطلاقًا: user.cookies وuser.gacha (شخصيات/pity/
 * epicPity/50-50/starDust/pullHistory/favoriteUid) عبر core/gacha.js فقط.
 */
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
  const weights = tier?.weights || {};
  const total = Object.values(weights).reduce((a, b) => a + Number(b || 0), 0) || 1;
  return Object.entries(weights).map(([rarity, w]) => ({
    rarity,
    badge: rarities[rarity]?.badge || rarity,
    pct: Math.round((Number(w || 0) / total) * 1000) / 10,
  }));
}

function idemStore() {
  if (global.db && typeof global.db === "object") {
    if (!global.db.gachaWebIdem || typeof global.db.gachaWebIdem !== "object") global.db.gachaWebIdem = {};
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
  const prev = store[k];
  if (prev && Date.now() - prev.at < IDEM_TTL_MS) {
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
