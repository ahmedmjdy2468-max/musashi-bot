/**
 * 🔱 MUSASHI BOT · core/casino.js
 * المنطق المشترك الوحيد لألعاب الكازينو (روليت · ألغام) — يُستدعى من المحادثة
 * (.روليت / .الغام) ومن الويب (/api/casino/*) معاً — ممنوع أي مسار منطق موازٍ
 * حتى لا يختلف الاقتصاد بين الواجهتين ولا يحدث غش.
 *
 * - الرهان: 50 حتى 20,000 مون — الخصم ذري داخل قفل (المحفظة أولاً ثم البنك،
 *   نفس دالة weapons.takeCombinedPayment الحالية).
 * - روليت: عجلة أوروبية 0..36 — رقم ×36، أحمر/أسود وزوجي/فردي ×2 (الصفر يخسرها).
 * - ألغام: شبكة 5×5 فيها 3 ألغام — المضاعف max(1.18^k, ceil(102/P)/100)
 *   حيث P=C(22,k)/C(25,k) احتمال النجاة الدقيق، بسقف ×250؛ فالقيمة
 *   المتوقعة للدفع الفعلي (ceil) ≥102% عند كل سحب حتى 20 خانة آمنة،
 *   وعند 20 يحدث سحب تلقائي إجباري (لا استمرار لذيل 21/22 المُسقَّف
 *   الذي تنهار قيمته). فك لغم = خسارة الرهان، السحب = ceil(الرهان×المضاعف).
 * - هوية اللاعب هي jid الحرفي كما يصل (LID أو رقم هاتف): لا توحيد
 *   تخميني قبل #92، فقد تنقسم الجولة/المحفظة بين الهويتين. القفل
 *   (core/locks.js) بالذاكرة لعملية واحدة فقط — تعدد العمليات يحتاج
 *   قفلًا موزعًا لاحقًا، وroundId/idempotency لا يغنيان عنه.
 * - السجل: global.db.games.casinoLog[jid] (آخر 50) + أرشيف موحّد
 *   global.db.games.history[jid] (آخر 100 عبر كل الألعاب).
 */
import { withLock } from "./locks.js";
import { takeCombinedPayment } from "./weapons.js";
import { randomBytes, randomInt, createHash } from "node:crypto";
import { getBalance, creditBalance, MAX_BALANCE } from "../lib/economy/currency.js";

export const CASINO_MIN_BET = 50;
export const CASINO_MAX_BET = 20_000;
export const CASINO_RATE_LIMIT = 20; // عمليات/دقيقة لكل لاعب (ألعاب متكررة أكثر من الشراء)
export const CASINO_RATE_WINDOW_MS = 60 * 1000;
export const CASINO_LOG_LIMIT = 50;
export const HISTORY_LIMIT = 100;

export const ROULETTE_RED_NUMBERS = Object.freeze(new Set([
  1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36,
]));

export const MINES_SIZE = 25;        // شبكة 5×5
export const MINES_COUNT = 3;
export const MINES_SAFE = MINES_SIZE - MINES_COUNT; // 22 خانة آمنة
export const MINES_GROWTH = 1.18;    // أرضية المضاعف القديمة لكل خانة آمنة
export const MINES_RTP = 1.02;       // عائد متوقع لصالح اللاعب 102% حتى السحب التلقائي
export const MINES_MAX_MULT = 250;   // سقف حماية الاقتصاد من ذيل الاحتمال النادر
export const MINES_AUTO_CASHOUT_AT = 20; // سحب إجباري: بعده ينهار EV بسبب السقف
export const MINES_IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
export const MINES_IDEMPOTENCY_MAX_PER_PLAYER = 100;

/* ═══════════════ rate limit ═══════════════ */

function casinoRateStore() {
  global.__mstCasinoRate ??= new Map();
  return global.__mstCasinoRate;
}

export function checkCasinoRate(jid, now = Date.now()) {
  const store = casinoRateStore();
  const entry = store.get(jid);
  if (!entry || now - entry.start > CASINO_RATE_WINDOW_MS) {
    store.set(jid, { start: now, count: 1 });
    if (store.size > 5000) for (const [k, v] of store) if (now - v.start > CASINO_RATE_WINDOW_MS) store.delete(k);
    return { allowed: true, remaining: CASINO_RATE_LIMIT - 1 };
  }
  entry.count += 1;
  if (entry.count > CASINO_RATE_LIMIT) return { allowed: false, remaining: 0 };
  return { allowed: true, remaining: CASINO_RATE_LIMIT - entry.count };
}

export function resetCasinoRate() {
  casinoRateStore().clear();
}

/* ═══════════════ السجلات ═══════════════ */

function casinoLogStore() {
  global.db ??= {};
  global.db.games ??= {};
  return global.db.games;
}

export function logCasinoOp(jid, entry) {
  try {
    const store = casinoLogStore();
    store.casinoLog ??= {};
    const log = store.casinoLog[jid] ??= [];
    log.push({ at: Date.now(), ...entry });
    if (log.length > CASINO_LOG_LIMIT) log.splice(0, log.length - CASINO_LOG_LIMIT);
    global.db.touch?.();
  } catch {}
}

export function getCasinoLog(jid, limit = CASINO_LOG_LIMIT) {
  const log = global.db?.games?.casinoLog?.[jid];
  if (!Array.isArray(log)) return [];
  return log.slice(-limit).reverse();
}

/** أرشيف موحّد لكل الألعاب (جديدة وقديمة عبر رقّة الألعاب الأخرى لاحقاً) — آخر 100. */
export function pushGameHistory(jid, entry) {
  try {
    const store = casinoLogStore();
    store.history ??= {};
    const list = store.history[jid] ??= [];
    list.push({ at: Date.now(), ...entry });
    if (list.length > HISTORY_LIMIT) list.splice(0, list.length - HISTORY_LIMIT);
    global.db.touch?.();
  } catch {}
}

export function getGameHistory(jid, limit = 30) {
  const list = global.db?.games?.history?.[jid];
  if (!Array.isArray(list)) return [];
  return list.slice(-limit).reverse();
}

/* ═══════════════ أدوات مشتركة ═══════════════ */

/**
 * مبلغ صحيح موجب بصرامة: رقم JSON صحيح أو نص أرقام فقط (أوامر المحادثة).
 * تُرفض الأنواع الشاذة التي كانت تُحوَّل بصمت: [100] و-100 و"+100" و"1e3"
 * و100.5 وtrue — كان تجريد غير الأرقام يحوّل -100 إلى رهان 100.
 * الأرقام العربية المشرقية (٠-٩) تُقبل وتُحوَّل.
 */
export function strictPositiveInt(raw) {
  if (typeof raw === "number") {
    return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw === "string") {
    const latin = raw.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
    if (!/^\d+$/.test(latin)) return null;
    const n = Number(latin);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  return null;
}

export function normalizeBetAmount(raw) {
  const n = strictPositiveInt(raw);
  if (n === null) {
    return { ok: false, error: "💰 المبلغ يجب أن يكون رقمًا صحيحًا موجبًا (مثال: 100)." };
  }
  if (n < CASINO_MIN_BET) {
    return { ok: false, error: `💰 أدنى رهان *${CASINO_MIN_BET}* مون (الحد الأقصى *${CASINO_MAX_BET}*).` };
  }
  if (n > CASINO_MAX_BET) {
    return { ok: false, error: `💰 الحد الأقصى للرهان *${CASINO_MAX_BET}* مون.` };
  }
  return { ok: true, amount: n };
}

/** تدويل أنواع رهان الروليت من نص عربي حر. */
export function parseRouletteBet(text) {
  const parts = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { ok: false, error: "🎲 حدّد نوع الرهان: احمر · اسود · زوجي · فردي · رقم <0-36>" };
  const norm = (s) => String(s || "").replace(/[\u064B-\u065F\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").toLowerCase();
  const kind = norm(parts[0]);
  if (kind === "احمر" || kind === "حمراء" || kind === "احمار") return { ok: true, type: "red", value: null };
  if (kind === "اسود" || kind === "سوداء") return { ok: true, type: "black", value: null };
  if (kind === "زوجي" || kind === "زوجيه" || kind === "زوج") return { ok: true, type: "even", value: null };
  if (kind === "فردي" || kind === "فرديه" || kind === "فرد") return { ok: true, type: "odd", value: null };
  if (kind === "رقم" || kind === "عدد" || /^\d+$/.test(kind)) {
    const rawNum = /^\d+$/.test(kind) ? kind : parts[1];
    const n = Number(rawNum);
    if (!Number.isInteger(n) || n < 0 || n > 36) return { ok: false, error: "🎲 رقم الروليت يجب أن يكون بين 0 و 36." };
    return { ok: true, type: "number", value: n };
  }
  return { ok: false, error: "🎲 نوع رهان غير معروف. الصيح: احمر · اسود · زوجي · فردي · رقم <0-36>" };
}

function colorOf(n) {
  if (n === 0) return "green";
  return ROULETTE_RED_NUMBERS.has(n) ? "red" : "black";
}

/* ═══════════════ الروليت ═══════════════ */

/**
 * لفّة روليت — الخصم ثم التدوير ثم الدفع ذرياً داخل قفل واحد.
 * bet: ناتج parseRouletteBet. returns { ok, number, color, won, payout, net, message }
 */
export async function rouletteSpinShared(jid, bet, amount, { rng = Math.random } = {}) {
  if (!bet?.ok) return { ok: false, error: bet?.error || "🎲 رهان غير صالح." };
  if (!["red", "black", "even", "odd", "number"].includes(bet.type) ||
      (bet.type === "number" && (!Number.isSafeInteger(bet.value) || bet.value < 0 || bet.value > 36))) {
    return { ok: false, error: "🎲 رهان غير صالح." };
  }
  const size = normalizeBetAmount(amount);
  if (!size.ok) return { ok: false, error: size.error };

  const { locked, result } = await withLock(`casino:${jid}`, () =>
    (async () => {
      const user = global.db?.users?.[jid];
      if (!user) return { ok: false, error: "⚠️ تعذّر العثور على حسابك." };
      const pay = takeCombinedPayment(jid, size.amount);
      if (!pay.ok) return pay;

      const number = Math.floor(rng() * 37); // 0..36
      const color = colorOf(number);
      let won = false;
      let multiplier = 0;
      if (bet.type === "number") {
        won = bet.value === number; multiplier = 36;
      } else if (bet.type === "red") {
        won = color === "red"; multiplier = 2;
      } else if (bet.type === "black") {
        won = color === "black"; multiplier = 2;
      } else if (bet.type === "even") {
        won = number !== 0 && number % 2 === 0; multiplier = 2;
      } else if (bet.type === "odd") {
        won = number !== 0 && number % 2 === 1; multiplier = 2;
      }

      const payout = won ? size.amount * multiplier : 0;
      if (won) {
        // دفع موثّق بسقف عملية واحدة — الرهان خُصم أصلاً داخل هذا القفل قبل الدفع
        creditBalance(user, payout, { source: "casino:roulette" });
      }
      global.db.touch?.();
      const net = payout - size.amount;
      const label = { red: "أحمر", black: "أسود", even: "زوجي", odd: "فردي", number: `رقم ${bet.value}` }[bet.type];
      const message = won
        ? `🎉 توقّعك صحيح! خرج *${number} ${color === "red" ? "أحمر" : color === "black" ? "أسود" : "أخضر (صفر)"}* — ربحت *${payout}* مون (ربح صافي +${net}).`
        : `💸 خرج *${number} ${color === "red" ? "أحمر" : color === "black" ? "أسود" : "أخضر (صفر)"}* — خسرت رهانك *${size.amount}* مون (${label}).`;

      logCasinoOp(jid, { op: "روليت", bet: label, amount: size.amount, number, won, payout });
      pushGameHistory(jid, { game: "روليت", result: won ? "فوز" : "خسارة", delta: net });
      return {
        ok: true, game: "roulette", number, color,
        betType: bet.type, betValue: bet.value, betLabel: label,
        amount: size.amount, won, payout, net,
        remainingCookies: getBalance(user),
        remainingBank: Number(global.db?.bank?.accounts?.[jid]?.balance || 0),
        message,
      };
    })()
  );
  if (locked) return { ok: false, error: "⏳ جارية رهانات أخرى باسمك، انتظر لحظة." };
  return result;
}

/* ═══════════════ ألغام ═══════════════ */

function minesStore() {
  const store = casinoLogStore();
  store.mines ??= {};
  return store.mines;
}

/** k صالح فقط: عدد صحيح 0..22 — سالب/كسر/NaN/نص/>22 خطأ صريح لا قصّ صامت. */
function assertMinesK(safeRevealed) {
  if (!Number.isSafeInteger(safeRevealed) || safeRevealed < 0 || safeRevealed > MINES_SAFE) {
    throw new RangeError(`mines k must be an integer 0..${MINES_SAFE}, got ${String(safeRevealed)}`);
  }
  return safeRevealed;
}

/** احتمال النجاة الدقيق بعد كشف k خانة آمنة: C(22,k)/C(25,k). */
export function minesSurvivalProbability(safeRevealed) {
  const k = assertMinesK(safeRevealed);
  let p = 1;
  for (let i = 0; i < k; i++) p *= (MINES_SAFE - i) / (MINES_SIZE - i);
  return p;
}

/**
 * المضاعف بمئات صحيحة (hundredths) حتى لا تُسقط أخطاء الفاصلة العائمة
 * الدفع تحت 102%: fair = ceil(102/P) حيث 102 = 100×1.02، وP كسر دقيق
 * يُحسب بـBigInt: ceil(102×∏(25-i)/∏(22-i)). الأرضية القديمة 1.18^k
 * تبقى حدًّا أدنى، والسقف ×250 (25000 مئة) يتدخل عند k=21/22 فقط —
 * ولهذا السحب التلقائي الإجباري عند 20 قبل الذيل المُسقَّف.
 */
const minesHundredthsCache = new Array(MINES_SAFE + 1).fill(null);
export function minesMultiplierHundredths(safeRevealed) {
  const k = assertMinesK(safeRevealed);
  if (minesHundredthsCache[k] !== null) return minesHundredthsCache[k];
  if (!k) return (minesHundredthsCache[k] = 100);
  const legacy = Math.round(Math.pow(MINES_GROWTH, k) * 100);
  let num = 102n;
  let den = 1n;
  for (let i = 0; i < k; i++) {
    num *= BigInt(MINES_SIZE - i);
    den *= BigInt(MINES_SAFE - i);
  }
  const fair = Number((num + den - 1n) / den); // ceil دقيق
  return (minesHundredthsCache[k] = Math.min(MINES_MAX_MULT * 100, Math.max(legacy, fair)));
}

export function minesMultiplier(safeRevealed) {
  return minesMultiplierHundredths(safeRevealed) / 100;
}

/**
 * الدفع الفعلي: ceil(bet×mult) بحساب صحيح — floor كان يُسقط EV تحت
 * 102% للرهانات الصغيرة عند k=11..20 (أسوأ 101.78% عند رهان 51 وk=11).
 * مع ceil يبقى EV الدفع ≥102% لكل رهان 50..20000 وكل k≤20.
 */
export function minesPayout(bet, safeRevealed) {
  if (!Number.isSafeInteger(bet) || bet < CASINO_MIN_BET || bet > CASINO_MAX_BET) {
    throw new RangeError(`mines bet must be an integer ${CASINO_MIN_BET}..${CASINO_MAX_BET}, got ${String(bet)}`);
  }
  const hundredths = minesMultiplierHundredths(safeRevealed);
  return Math.floor((bet * hundredths + 99) / 100); // ceil صحيح
}

/**
 * سلامة جولة ألغام مخزنة: رهان ضمن الحدود، 3 ألغام فريدة، خانات مكشوفة
 * فريدة لا تتقاطع مع الألغام. حالة تالفة/متلاعب بها لا تدفع أبدًا.
 * roundId (حقل id) اختياري للجولات القديمة قبل هذا التحديث؛ إن وُجد
 * يجب أن يكون نصًا معقولًا.
 */
function isValidMinesRound(round) {
  if (!round?.active) return false;
  if (!Number.isSafeInteger(round.bet) || round.bet < CASINO_MIN_BET || round.bet > CASINO_MAX_BET) return false;
  if (!Array.isArray(round.mines) || round.mines.length !== MINES_COUNT) return false;
  if (!Array.isArray(round.revealed) || round.revealed.length > MINES_SAFE) return false;
  if (round.id !== undefined && (typeof round.id !== "string" || !round.id || round.id.length > 80)) return false;
  const tiles = [...round.mines, ...round.revealed];
  if (!tiles.every((t) => Number.isSafeInteger(t) && t >= 0 && t < MINES_SIZE)) return false;
  return new Set(tiles).size === tiles.length;
}

export function getMinesState(jid) {
  const round = minesStore()[jid];
  if (!round?.active) return { active: false };
  if (!isValidMinesRound(round)) return { active: false, invalid: true };
  const k = round.revealed.length;
  return {
    active: true,
    roundId: round.id || null, // جولة قديمة بلا معرّف: null حتى تنتهي
    bet: round.bet,
    multiplier: minesMultiplier(k),
    revealed: [...round.revealed],
    revealedCount: k,
    minesCount: MINES_COUNT,
    size: MINES_SIZE,
    startedAt: round.startedAt,
    autoCashoutAt: MINES_AUTO_CASHOUT_AT,
    // تحذير الذيل: الخانة التالية عند 19 هي الأخيرة ثم سحب تلقائي؛
    // جولة قديمة عند ≥20 تُسوّى فورًا عند أي كشف/سحب ولا تستمر.
    tailWarning: k >= MINES_AUTO_CASHOUT_AT - 1,
    potentialPayout: k ? minesPayout(round.bet, k) : round.bet,
  };
}

/* ── roundId + idempotency ──────────────────────────────────────────
 * roundId يُولّد عند البدء ويُعاد للعميل، ويُشترط في كشف/سحب الويب
 * (requireRoundId) حتى لا تمسّ إعادة قديمة جولة جديدة بدأت بعد سحب.
 * أوامر المحادثة تمرّر معرّف الجولة الحالية من getMinesState.
 * توافق خلفي: جولة مخزنة بلا id (قبل التحديث) تُقبل بلا roundId مرة
 * أخيرة حتى تنتهي؛ والنداءات الداخلية القديمة بلا خيارات تعمل كما هي
 * (لكن الويب يشترط المعرّف والمفتاح — عميل قديم مخزّن يحتاج تحديثًا).
 * idempotencyKey: نفس المفتاح+نفس البصمة = إعادة الرد الأصلي دون
 * تنفيذ ثانٍ (حتى بعد بدء جولة جديدة)؛ نفس المفتاح ببصمة مختلفة =
 * تعارض صريح. تُحفظ النتائج الناجحة فقط، بمفتاح مُجزّأ، في
 * global.db.games.minesIdempotency[jid] بسقف وTTL. الفحص والحفظ داخل
 * قفل casino:jid نفسه، فلا سباق داخل العملية الواحدة.
 */
const MINES_IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9._:\-]{8,160}$/;

function normalizeIdempotencyKey(raw) {
  if (raw === undefined || raw === null || raw === "") return { ok: true, key: null };
  if (typeof raw !== "string" || !MINES_IDEMPOTENCY_KEY_RE.test(raw)) {
    return { ok: false, error: "🛡️ مفتاح عدم التكرار غير صالح." };
  }
  return { ok: true, key: raw };
}

function minesIdempotencyBucket(jid, now) {
  const store = casinoLogStore();
  store.minesIdempotency ??= {};
  const bucket = store.minesIdempotency[jid] ??= {};
  for (const [k, rec] of Object.entries(bucket)) {
    if (!rec || typeof rec !== "object" || now - Number(rec.at || 0) > MINES_IDEMPOTENCY_TTL_MS) delete bucket[k];
  }
  const keys = Object.keys(bucket);
  if (keys.length > MINES_IDEMPOTENCY_MAX_PER_PLAYER) {
    keys.sort((a, b) => Number(bucket[a].at || 0) - Number(bucket[b].at || 0));
    for (const k of keys.slice(0, keys.length - MINES_IDEMPOTENCY_MAX_PER_PLAYER)) delete bucket[k];
  }
  return bucket;
}

function minesIdempotencyCheck(jid, key, fingerprint, now) {
  if (!key) return null;
  const bucket = minesIdempotencyBucket(jid, now);
  const rec = bucket[createHash("sha256").update(key).digest("hex")];
  if (!rec) return null;
  if (rec.fp !== fingerprint) {
    return {
      ok: false, code: "idempotency_conflict",
      error: "🛡️ هذا المفتاح استُخدم لعملية ألغام مختلفة — لم يُنفَّذ شيء. أعد المحاولة بمفتاح جديد إن قصدت عملية جديدة.",
    };
  }
  return { ...structuredClone(rec.result), duplicate: true, idempotentReplay: true };
}

function minesIdempotencyRecord(jid, key, fingerprint, result, now) {
  if (!key || !result?.ok) return;
  const bucket = minesIdempotencyBucket(jid, now);
  bucket[createHash("sha256").update(key).digest("hex")] = {
    fp: fingerprint, at: now, result: structuredClone(result),
  };
  global.db.touch?.();
}

function checkRoundId(round, { roundId, requireRoundId } = {}) {
  const stored = round.id || null;
  if (roundId === undefined || roundId === null || roundId === "") {
    if (requireRoundId && stored) {
      return { ok: false, code: "round_id_required", error: "⛏️ معرّف الجولة مطلوب — حدّث الصفحة ثم أعد المحاولة." };
    }
    return { ok: true }; // نداء داخلي قديم، أو جولة قديمة بلا معرّف
  }
  if (typeof roundId !== "string" || !stored || roundId !== stored) {
    return { ok: false, code: "round_id_mismatch", error: "⛏️ هذه العملية تخص جولة سابقة — لم تُمسّ جولتك الحالية. حدّث الحالة ثم أعد المحاولة." };
  }
  return { ok: true };
}

/**
 * تسوية دفع داخل القفل: يفحص المستخدم وسقف الرصيد ونتيجة الإيداع
 * قبل حذف الجولة. إن تعذّر الإيداع كاملًا (مستخدم مفقود/قصّ
 * MAX_BALANCE/رفض creditBalance) تبقى الجولة نشطة كما هي ليُعاد
 * السحب لاحقًا — لا حذف ولا إعلان عن مبلغ لم يصل. عند النجاح يُعلن
 * المودع الفعلي (فرق الرصيد) لا الاسمي فقط.
 */
function settleMinesPayout(jid, store, round, { actionLabel }) {
  const k = round.revealed.length;
  const mult = minesMultiplier(k);
  const nominalPayout = minesPayout(round.bet, k);
  const user = global.db?.users?.[jid];
  const base = {
    roundId: round.id || null, bet: round.bet, multiplier: mult,
    revealedCount: k, nominalPayout,
  };
  if (!user) {
    return {
      ok: false, code: "user_missing", ...base, potentialPayout: nominalPayout,
      error: "⚠️ تعذّر العثور على حسابك — جولتك محفوظة ولم تُحذف، أعد السحب بعد إصلاح الحساب.",
    };
  }
  const balanceBefore = getBalance(user);
  const headroom = MAX_BALANCE - balanceBefore;
  if (nominalPayout > headroom) {
    return {
      ok: false, code: "payout_exceeds_balance_cap", ...base,
      potentialPayout: nominalPayout, headroom,
      error: `🏦 دفعك *${nominalPayout}* مون يتجاوز مساحة محفظتك حتى السقف (${headroom}) — جولتك محفوظة كما هي، فرّغ من رصيدك ثم اسحب.`,
    };
  }
  const credit = creditBalance(user, nominalPayout, { source: "casino:mines" });
  if (!credit.ok) {
    return {
      ok: false, code: "credit_failed", ...base, potentialPayout: nominalPayout,
      error: "⚠️ فشل إيداع الدفع — جولتك محفوظة ولم تُحذف، أعد السحب بعد لحظات.",
    };
  }
  const credited = credit.balance - balanceBefore; // الفعلي بعد أي قصّ
  round.active = false;
  delete store[jid];
  global.db.touch?.();
  const net = credited - round.bet;
  logCasinoOp(jid, { op: "ألغام", action: actionLabel, amount: round.bet, payout: credited, nominalPayout, mult, revealed: k });
  pushGameHistory(jid, { game: "ألغام", result: "فوز", delta: net });
  return {
    ok: true, ...base, payout: credited, credited, net,
    cappedByMaxBalance: credited < nominalPayout,
    mines: [...round.mines], revealed: [...round.revealed],
    remainingCookies: getBalance(user),
    remainingBank: Number(global.db?.bank?.accounts?.[jid]?.balance || 0),
  };
}

const lockedError = () => ({ ok: false, error: "⏳ جارية عمليات أخرى باسمك، انتظر لحظة." });

/**
 * بدء جولة ألغام — يخصم الرهان فوراً. الخلط Fisher-Yates بـ
 * crypto.randomInt (CSPRNG، توزيع صحيح بلا انحياز modulo).
 * خيار rng القديم يُتجاهل عمدًا: لا عشوائية غير آمنة قابلة للحقن.
 */
export async function minesStartShared(jid, amount, { idempotencyKey, now = Date.now() } = {}) {
  const size = normalizeBetAmount(amount);
  if (!size.ok) return { ok: false, error: size.error };
  const idem = normalizeIdempotencyKey(idempotencyKey);
  if (!idem.ok) return idem;
  const fingerprint = `start|${size.amount}`;
  const { locked, result } = await withLock(`casino:${jid}`, () =>
    (async () => {
      const replay = minesIdempotencyCheck(jid, idem.key, fingerprint, now);
      if (replay) return replay;
      const user = global.db?.users?.[jid];
      if (!user) return { ok: false, error: "⚠️ تعذّر العثور على حسابك." };
      const store = minesStore();
      if (store[jid]?.active) {
        return { ok: false, error: "⛏️ لديك جولة ألغام نشطة — أكملها أو اسحب رصيدك أولاً." };
      }
      const pay = takeCombinedPayment(jid, size.amount);
      if (!pay.ok) return pay;

      const tiles = Array.from({ length: MINES_SIZE }, (_, i) => i);
      for (let i = tiles.length - 1; i > 0; i--) {
        const j = randomInt(i + 1); // 0..i شاملًا، بلا انحياز
        [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
      }
      const roundId = randomBytes(16).toString("hex");
      store[jid] = { active: true, id: roundId, bet: size.amount, mines: tiles.slice(0, MINES_COUNT).sort((a, b) => a - b), revealed: [], startedAt: now };
      global.db.touch?.();
      logCasinoOp(jid, { op: "ألغام", action: "بدء", amount: size.amount });
      const started = {
        ok: true, game: "mines", action: "start", started: true, roundId,
        bet: size.amount, minesCount: MINES_COUNT, size: MINES_SIZE,
        revealed: [], revealedCount: 0, multiplier: 1, potentialPayout: size.amount,
        autoCashoutAt: MINES_AUTO_CASHOUT_AT, tailWarning: false,
        remainingCookies: getBalance(user),
        remainingBank: Number(global.db?.bank?.accounts?.[jid]?.balance || 0),
        message: `⛏️ بدأت جولة ألغام برهان *${size.amount}* مون — ${MINES_COUNT} ألغام مخبأة في ${MINES_SIZE} خانة. المضاعف لا يقل عن ×1.18 لكل خانة آمنة ويزيد بعمق الجولة، وعند ${MINES_AUTO_CASHOUT_AT} خانة آمنة سحب تلقائي إجباري.`,
      };
      minesIdempotencyRecord(jid, idem.key, fingerprint, started, now);
      return started;
    })()
  );
  if (locked) return lockedError();
  return result;
}

/** فك خانة — لغم = خسارة ذرية للرهان، آمن = مضاعف أعلى، 20 = سحب تلقائي. */
export async function minesRevealShared(jid, tile, { roundId, requireRoundId = false, idempotencyKey, now = Date.now() } = {}) {
  const idx = strictPositiveInt(tile); // [5] و"5.5" و-5 تُرفض — لا تحويل صامت
  const idem = normalizeIdempotencyKey(idempotencyKey);
  if (!idem.ok) return idem;
  const fingerprint = `reveal|${roundId || ""}|${idx ?? String(tile)}`;
  const { locked, result } = await withLock(`casino:${jid}`, () =>
    (async () => {
      const replay = minesIdempotencyCheck(jid, idem.key, fingerprint, now);
      if (replay) return replay;
      const store = minesStore();
      const round = store[jid];
      if (!round?.active) return { ok: false, error: "⛏️ لا توجد جولة ألغام نشطة — ابدأ بـ *.الغام <مبلغ>*." };
      if (!isValidMinesRound(round)) { delete store[jid]; global.db.touch?.(); return { ok: false, error: "⛏️ جولة الألغام تالفة وأُغلقت دون دفع — ابدأ جولة جديدة." }; }
      const roundCheck = checkRoundId(round, { roundId, requireRoundId });
      if (!roundCheck.ok) return roundCheck;

      // جولة عند ≥20 (قديمة قبل السحب التلقائي، أو تسوية علقت بسبب
      // سقف الرصيد): تُسوّى فورًا دون كشف خانة جديدة — لا فخ ذيل.
      if (round.revealed.length >= MINES_AUTO_CASHOUT_AT) {
        const settled = settleMinesPayout(jid, store, round, { actionLabel: "سحب تلقائي" });
        if (!settled.ok) return settled;
        const done = {
          ok: true, game: "mines", action: "reveal", exploded: false, safe: true,
          roundId: settled.roundId, multiplier: settled.multiplier,
          potentialPayout: settled.payout, revealedCount: settled.revealedCount,
          safeLeft: MINES_SAFE - settled.revealedCount,
          autoCashout: { payout: settled.payout, nominalPayout: settled.nominalPayout, credited: settled.credited, net: settled.net, mines: settled.mines },
          remainingCookies: settled.remainingCookies, remainingBank: settled.remainingBank,
          message: `🏆 وصلت ${settled.revealedCount} خانة آمنة — سحب تلقائي إجباري *${settled.credited}* مون (ربح صافي +${settled.net}) قبل ذيل المضاعف المُسقَّف.`,
        };
        minesIdempotencyRecord(jid, idem.key, fingerprint, done, now);
        return done;
      }

      if (idx === null || idx < 1 || idx > MINES_SIZE) {
        return { ok: false, error: `⛏️ رقم الخانة يجب أن يكون بين 1 و ${MINES_SIZE}.` };
      }
      const pos = idx - 1; // الواجهة تبدأ من 1
      if (round.revealed.includes(pos)) return { ok: false, error: "⛏️ هذه الخانة مكشوفة بالفعل." };

      const user = global.db?.users?.[jid];
      if (round.mines.includes(pos)) {
        round.active = false;
        delete store[jid];
        global.db.touch?.();
        logCasinoOp(jid, { op: "ألغام", action: "انفجار", amount: round.bet, tile: idx, lost: round.bet });
        pushGameHistory(jid, { game: "ألغام", result: "خسارة", delta: -round.bet });
        const boom = {
          ok: true, game: "mines", action: "reveal", exploded: true, tile: idx,
          roundId: round.id || null,
          // مواقع الألغام تُكشف فقط بعد انتهاء الجولة (انفجار) — لا قبلها أبدًا
          mines: [...round.mines], revealed: [...round.revealed],
          lost: round.bet, multiplier: 0, potentialPayout: 0,
          remainingCookies: getBalance(user),
          remainingBank: Number(global.db?.bank?.accounts?.[jid]?.balance || 0),
          message: `💥 لغم! خسرت رهانك *${round.bet}* مون. حظ أوفر في الجولة القادمة.`,
        };
        minesIdempotencyRecord(jid, idem.key, fingerprint, boom, now);
        return boom;
      }

      round.revealed.push(pos);
      const k = round.revealed.length;
      const mult = minesMultiplier(k);
      const potential = minesPayout(round.bet, k);
      let autoCashout = null;
      let settled = null;
      if (k >= MINES_AUTO_CASHOUT_AT) {
        // 20 خانة آمنة = سحب إجباري قبل ذيل 21/22 المُسقَّف (EV منهار)
        settled = settleMinesPayout(jid, store, round, { actionLabel: "سحب تلقائي" });
        if (!settled.ok) {
          // الخانة كُشفت والجولة محفوظة عند 20 — السحب اليدوي يعيد التسوية
          global.db.touch?.();
          return { ...settled, exploded: false, safe: true, tile: idx, revealedCount: k, multiplier: mult };
        }
        autoCashout = { payout: settled.payout, nominalPayout: settled.nominalPayout, credited: settled.credited, net: settled.net, mines: settled.mines };
      } else {
        global.db.touch?.();
      }
      const tailWarning = k >= MINES_AUTO_CASHOUT_AT - 1;
      const done = {
        ok: true, game: "mines", action: "reveal", exploded: false, tile: idx,
        roundId: round.id || null,
        safe: true, multiplier: mult, potentialPayout: autoCashout ? autoCashout.payout : potential,
        revealedCount: k, safeLeft: MINES_SAFE - k, autoCashout, tailWarning,
        autoCashoutAt: MINES_AUTO_CASHOUT_AT,
        remainingCookies: settled ? settled.remainingCookies : getBalance(user),
        remainingBank: settled ? settled.remainingBank : Number(global.db?.bank?.accounts?.[jid]?.balance || 0),
        message: autoCashout
          ? `🏆 أكملت ${MINES_AUTO_CASHOUT_AT} خانة آمنة — سحب تلقائي إجباري *${autoCashout.credited}* مون (ربح صافي +${autoCashout.net}) قبل ذيل المضاعف المُسقَّف!`
          : tailWarning
            ? `✅ خانة آمنة! المضاعف الآن *×${mult}* — لو سحبت الآن تأخذ *${potential}* مون. ⚠️ الخانة الآمنة التالية (${MINES_AUTO_CASHOUT_AT}) تُنهي الجولة بسحب تلقائي إجباري، فلا استمرار بعدها.`
            : `✅ خانة آمنة! المضاعف الآن *×${mult}* — لو سحبت الآن تأخذ *${potential}* مون.`,
      };
      minesIdempotencyRecord(jid, idem.key, fingerprint, done, now);
      return done;
    })()
  );
  if (locked) return lockedError();
  return result;
}

/** سحب ceil(الرهان×المضاعف) وإغلاق الجولة — بعد فحص الإيداع الفعلي. */
export async function minesCashoutShared(jid, { roundId, requireRoundId = false, idempotencyKey, now = Date.now() } = {}) {
  const idem = normalizeIdempotencyKey(idempotencyKey);
  if (!idem.ok) return idem;
  const fingerprint = `cashout|${roundId || ""}`;
  const { locked, result } = await withLock(`casino:${jid}`, () =>
    (async () => {
      const replay = minesIdempotencyCheck(jid, idem.key, fingerprint, now);
      if (replay) return replay;
      const store = minesStore();
      const round = store[jid];
      if (!round?.active) return { ok: false, error: "⛏️ لا توجد جولة ألغام نشطة." };
      if (!isValidMinesRound(round)) { delete store[jid]; global.db.touch?.(); return { ok: false, error: "⛏️ جولة الألغام تالفة وأُغلقت دون دفع — ابدأ جولة جديدة." }; }
      const roundCheck = checkRoundId(round, { roundId, requireRoundId });
      if (!roundCheck.ok) return roundCheck;
      if (!round.revealed.length) return { ok: false, error: "⛏️ افتح خانة آمنة واحدة على الأقل قبل السحب." };
      const settled = settleMinesPayout(jid, store, round, { actionLabel: "سحب" });
      if (!settled.ok) return settled;
      const done = {
        ok: true, game: "mines", action: "cashout", cashedOut: true,
        // الجولة أُغلقت بالسحب — كشف المواقع الآن آمن ومقصود للعرض
        mines: settled.mines, revealed: settled.revealed,
        roundId: settled.roundId, bet: settled.bet, multiplier: settled.multiplier,
        payout: settled.payout, nominalPayout: settled.nominalPayout,
        credited: settled.credited, cappedByMaxBalance: settled.cappedByMaxBalance,
        net: settled.net, revealedCount: settled.revealedCount,
        remainingCookies: settled.remainingCookies, remainingBank: settled.remainingBank,
        message: settled.cappedByMaxBalance
          ? `🏦 سحبت وأُودع فعليًا *${settled.credited}* مون من أصل ${settled.nominalPayout} (قُصّ عند سقف المحفظة) — ربح صافي +${settled.net}.`
          : `🏦 سحبت *${settled.credited}* مون (رهان ${settled.bet} × ${settled.multiplier}، مقربًا لأعلى) — ربح صافي +${settled.net}.`,
      };
      minesIdempotencyRecord(jid, idem.key, fingerprint, done, now);
      return done;
    })()
  );
  if (locked) return lockedError();
  return result;
}
