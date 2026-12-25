/**
 * 🔱 MUSASHI BOT · core/casino.js
 * المنطق المشترك الوحيد لألعاب الكازينو (روليت · ألغام) — يُستدعى من المحادثة
 * (.روليت / .الغام) ومن الويب (/api/casino/*) معاً — ممنوع أي مسار منطق موازٍ
 * حتى لا يختلف الاقتصاد بين الواجهتين ولا يحدث غش.
 *
 * - الرهان: 50 حتى 20,000 مون — الخصم ذري داخل قفل (المحفظة أولاً ثم البنك،
 *   نفس دالة weapons.takeCombinedPayment الحالية).
 * - روليت: عجلة أوروبية 0..36 — رقم ×36، أحمر/أسود وزوجي/فردي ×2 (الصفر يخسرها).
 * - ألغام: شبكة 5×5 فيها 3 ألغام — كل خانة آمنة ترفع المضاعف ×1.18؛
 *   فك لغم = خسارة الرهان، السحب في أي لحظة = الرهان×المضاعف.
 * - السجل: global.db.games.casinoLog[jid] (آخر 50) + أرشيف موحّد
 *   global.db.games.history[jid] (آخر 100 عبر كل الألعاب).
 */
import { withLock } from "./locks.js";
import { takeCombinedPayment } from "./weapons.js";
import { getBalance, creditBalance } from "../lib/economy/currency.js";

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
export const MINES_RTP = 1.02;       // عائد متوقع لصالح اللاعب 102% عند كل سحب واقعي
export const MINES_MAX_MULT = 250;   // سقف حماية الاقتصاد من ذيل الاحتمال النادر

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

/** احتمال النجاة الدقيق بعد كشف k خانة آمنة: C(22,k)/C(25,k). */
export function minesSurvivalProbability(safeRevealed) {
  const k = Math.max(0, Math.min(MINES_SAFE, Math.trunc(Number(safeRevealed) || 0)));
  let p = 1;
  for (let i = 0; i < k; i++) p *= (MINES_SAFE - i) / (MINES_SIZE - i);
  return p;
}

/**
 * مضاعف لصالح اللاعب: لا يقل عن الصيغة القديمة (1.18^k) أبداً، ولا يقل عن
 * العادل باحتمال النجاة الدقيق ×102% — فالقيمة المتوقعة ≥102% من الرهان
 * عند كل سحب حتى 20 خانة (بعدها يتدخل سقف ×250 حمايةً للاقتصاد).
 */
export function minesMultiplier(safeRevealed) {
  const k = Math.max(0, Math.min(MINES_SAFE, Math.trunc(Number(safeRevealed) || 0)));
  if (!k) return 1;
  const legacy = Math.round(Math.pow(MINES_GROWTH, k) * 100) / 100;
  const fair = Math.ceil((MINES_RTP / minesSurvivalProbability(k)) * 100) / 100;
  return Math.min(MINES_MAX_MULT, Math.max(legacy, fair));
}

/**
 * سلامة جولة ألغام مخزنة: رهان ضمن الحدود، 3 ألغام فريدة، خانات مكشوفة
 * فريدة لا تتقاطع مع الألغام. حالة تالفة/متلاعب بها لا تدفع أبدًا.
 */
function isValidMinesRound(round) {
  if (!round?.active) return false;
  if (!Number.isSafeInteger(round.bet) || round.bet < CASINO_MIN_BET || round.bet > CASINO_MAX_BET) return false;
  if (!Array.isArray(round.mines) || round.mines.length !== MINES_COUNT) return false;
  if (!Array.isArray(round.revealed) || round.revealed.length > MINES_SAFE) return false;
  const tiles = [...round.mines, ...round.revealed];
  if (!tiles.every((t) => Number.isSafeInteger(t) && t >= 0 && t < MINES_SIZE)) return false;
  return new Set(tiles).size === tiles.length;
}

export function getMinesState(jid) {
  const round = minesStore()[jid];
  if (!round?.active) return { active: false };
  if (!isValidMinesRound(round)) return { active: false, invalid: true };
  return {
    active: true,
    bet: round.bet,
    multiplier: minesMultiplier(round.revealed.length),
    revealed: [...round.revealed],
    minesCount: MINES_COUNT,
    size: MINES_SIZE,
    startedAt: round.startedAt,
    potentialPayout: Math.floor(round.bet * minesMultiplier(round.revealed.length)),
  };
}

/** بدء جولة ألغام — يخصم الرهان فوراً. */
export async function minesStartShared(jid, amount, { rng = Math.random, now = Date.now() } = {}) {
  const size = normalizeBetAmount(amount);
  if (!size.ok) return { ok: false, error: size.error };
  const { locked, result } = await withLock(`casino:${jid}`, () =>
    (async () => {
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
        const j = Math.floor(rng() * (i + 1));
        [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
      }
      store[jid] = { active: true, id: `${now.toString(36)}-${Math.floor(rng() * 1e9).toString(36)}`, bet: size.amount, mines: tiles.slice(0, MINES_COUNT).sort((a, b) => a - b), revealed: [], startedAt: now };
      global.db.touch?.();
      logCasinoOp(jid, { op: "ألغام", action: "بدء", amount: size.amount });
      return {
        ok: true, game: "mines", action: "start", started: true,
        bet: size.amount, minesCount: MINES_COUNT, size: MINES_SIZE,
        revealed: [], multiplier: 1, potentialPayout: size.amount,
        remainingCookies: getBalance(user),
        remainingBank: Number(global.db?.bank?.accounts?.[jid]?.balance || 0),
        message: `⛏️ بدأت جولة ألغام برهان *${size.amount}* مون — ${MINES_COUNT} ألغام مخبأة في ${MINES_SIZE} خانة. كشف خانات آمنة يرفع المضاعف، والسحب قبل لغم يربح!`,
      };
    })()
  );
  if (locked) return { ok: false, error: "⏳ جارية عمليات أخرى باسمك، انتظر لحظة." };
  return result;
}

/** فك خانة — لغم = خسارة ذرية للرهان، آمن = مضاعف أعلى. */
export async function minesRevealShared(jid, tile, { rng = Math.random } = {}) {
  const idx = strictPositiveInt(tile); // [5] و"5.5" و-5 تُرفض — لا تحويل صامت
  const { locked, result } = await withLock(`casino:${jid}`, () =>
    (async () => {
      const store = minesStore();
      const round = store[jid];
      if (!round?.active) return { ok: false, error: "⛏️ لا توجد جولة ألغام نشطة — ابدأ بـ *.الغام <مبلغ>*." };
      if (!isValidMinesRound(round)) { delete store[jid]; global.db.touch?.(); return { ok: false, error: "⛏️ جولة الألغام تالفة وأُغلقت دون دفع — ابدأ جولة جديدة." }; }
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
        return {
          ok: true, game: "mines", action: "reveal", exploded: true, tile: idx,
          // مواقع الألغام تُكشف فقط بعد انتهاء الجولة (انفجار) — لا قبلها أبدًا
          mines: [...round.mines], revealed: [...round.revealed],
          lost: round.bet, multiplier: 0, potentialPayout: 0,
          remainingCookies: getBalance(user),
          remainingBank: Number(global.db?.bank?.accounts?.[jid]?.balance || 0),
          message: `💥 لغم! خسرت رهانك *${round.bet}* مون. حظ أوفر في الجولة القادمة.`,
        };
      }

      round.revealed.push(pos);
      const mult = minesMultiplier(round.revealed.length);
      const potential = Math.floor(round.bet * mult);
      let autoCashout = null;
      if (round.revealed.length >= MINES_SAFE) {
        // فتح كل الخانات الآمنة = سحب إجباري بأقصى مضاعف
        const payout = potential;
        round.active = false;
        delete store[jid];
        if (user) creditBalance(user, payout, { source: "casino:mines" });
        global.db.touch?.();
        logCasinoOp(jid, { op: "ألغام", action: "سحب كامل", amount: round.bet, payout, mult });
        pushGameHistory(jid, { game: "ألغام", result: "فوز", delta: payout - round.bet });
        autoCashout = { payout, net: payout - round.bet, mines: [...round.mines] };
      } else {
        global.db.touch?.();
      }
      return {
        ok: true, game: "mines", action: "reveal", exploded: false, tile: idx,
        safe: true, multiplier: mult, potentialPayout: potential,
        revealedCount: round.revealed.length, safeLeft: MINES_SAFE - round.revealed.length,
        autoCashout,
        remainingCookies: getBalance(user),
        remainingBank: Number(global.db?.bank?.accounts?.[jid]?.balance || 0),
        message: autoCashout
          ? `🏆 أكملت كل الخانات الآمنة (${MINES_SAFE}/${MINES_SAFE}) — سحب تلقائي *${autoCashout.payout}* مون (ربح صافي +${autoCashout.net})!`
          : `✅ خانة آمنة! المضاعف الآن *×${mult}* — لو سحبت الآن تأخذ *${potential}* مون.`,
      };
    })()
  );
  if (locked) return { ok: false, error: "⏳ جارية عمليات أخرى باسمك، انتظر لحظة." };
  return result;
}

/** سحب الرهان×المضاعف وإغلاق الجولة. */
export async function minesCashoutShared(jid) {
  const { locked, result } = await withLock(`casino:${jid}`, () =>
    (async () => {
      const store = minesStore();
      const round = store[jid];
      if (!round?.active) return { ok: false, error: "⛏️ لا توجد جولة ألغام نشطة." };
      if (!isValidMinesRound(round)) { delete store[jid]; global.db.touch?.(); return { ok: false, error: "⛏️ جولة الألغام تالفة وأُغلقت دون دفع — ابدأ جولة جديدة." }; }
      if (!round.revealed.length) return { ok: false, error: "⛏️ افتح خانة آمنة واحدة على الأقل قبل السحب." };
      const user = global.db?.users?.[jid];
      const mult = minesMultiplier(round.revealed.length);
      const payout = Math.floor(round.bet * mult);
      round.active = false;
      delete store[jid];
      if (user) creditBalance(user, payout, { source: "casino:mines" });
      global.db.touch?.();
      const net = payout - round.bet;
      logCasinoOp(jid, { op: "ألغام", action: "سحب", amount: round.bet, payout, mult, revealed: round.revealed.length });
      pushGameHistory(jid, { game: "ألغام", result: "فوز", delta: net });
      return {
        ok: true, game: "mines", action: "cashout", cashedOut: true,
        // الجولة أُغلقت بالسحب — كشف المواقع الآن آمن ومقصود للعرض
        mines: [...round.mines], revealed: [...round.revealed],
        bet: round.bet, multiplier: mult, payout, net, revealedCount: round.revealed.length,
        remainingCookies: getBalance(user),
        remainingBank: Number(global.db?.bank?.accounts?.[jid]?.balance || 0),
        message: `🏦 سحبت *${payout}* مون (رهان ${round.bet} × ${mult}) — ربح صافي +${net}.`,
      };
    })()
  );
  if (locked) return { ok: false, error: "⏳ جارية عمليات أخرى باسمك، انتظر لحظة." };
  return result;
}
