/**
 * 🔴 MUSASHI BOT · core/bankAdvanced.js
 * البنك المتقدم — المنطق المشترك الوحيد (محادثة + ويب) — ممنوع أي مسار منطق موازٍ.
 * - شهادات إيداع: آجال 3/7/14 يوماً بأرباح 5%/8%/12% (أعلى من الوديعة 3%).
 *   الشراء من رصيد البنك أولاً ثم المحفظة (عكس takeCombinedPayment) لأن الشهادة أداة بنكية.
 *   الاسترداد قبل الأجل = رسوم 10% من الأصل بلا ربح. الاسترداد بعد الأجل = أصل + ربح كامل.
 * - تأمين: اشتراك 7 أيام برسوم ثابتة — يعوّض 80% من نقاط مأخوذة بسرقة ناجحة (حتى 5000 نقطة).
 * - حوالة مجدولة: تحويل مون بموعد مستقبلي (مرة/يومي/أسبوعي) — تُخزَّن في db.bank.scheduled
 *   وتُنفَّذ lazily عند أول رسالة بعد الموعد (نمط فائدة الوديعة) عبر modules/auto/00-bank-transfers.js.
 * - كشف حساب موسّع: من bank.accounts[jid].log مع فلترة نوع/أيام وإجماليات.
 * - كل عملية اقتصادية: withLock(`bank:adv:${jid}`) + rate limit + سجل عمليات البنك.
 */
import { withLock } from "./locks.js";
import { pushBankLog, getBankLog, ensureBankAccount } from "../lib/bankWeb.js";
import { takeCombinedPayment } from "./weapons.js";
import { resolveBankTarget, ensureAccount as ensureMonAccount, activeLoan } from "../lib/bank/bankCore.js";
import { getBalance, setBalance } from "../lib/economy/currency.js";

/* ═════════════ الثوابت ═════════════ */

export const CERT_MIN = 500;
export const CERT_MAX = 50_000;
export const CERT_MAX_ACTIVE = 3;
// سقف شراء يومي (أصل الشهادات المشتراة في يوم UTC واحد) = أقصى تعرّض نشط
// أصلاً (3 × 50,000) — يمنع تجاوز الحد بتكرار الشراء/الاسترداد في اليوم نفسه
// دون تقليص ما كان مسموحاً به كشهادات نشطة.
export const CERT_DAILY_BUY_CAP = CERT_MAX * CERT_MAX_ACTIVE;
export const CERT_EARLY_FEE_RATE = 0.10; // استرداد قبل الأجل: رسوم 10% من الأصل بلا ربح

export const CERT_TERMS = Object.freeze([
  { days: 3, rate: 0.05, label: "قصير" },
  { days: 7, rate: 0.08, label: "متوسط" },
  { days: 14, rate: 0.12, label: "طويل" },
]);

export const INSURANCE_FEE = 1500;          // رسوم الاشتراك
export const INSURANCE_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
export const INSURANCE_PAYOUT_RATE = 0.80;  // تعويض 80% من الخسارة
export const INSURANCE_MAX_PAYOUT = 5000;

export const TRANSFER_MIN = 100;
export const TRANSFER_MAX = 20_000;
export const TRANSFER_FEE_RATE = 0.02;      // رسوم الحوالة المجدولة 2%
export const TRANSFER_MAX_ACTIVE = 5;

export const ADV_RATE_LIMIT = 10;           // عمليات/دقيقة لكل لاعب
export const ADV_RATE_WINDOW_MS = 60 * 1000;

/* ═════════════ rate limit ═════════════ */

function advRateStore() {
  global.__mstBankAdvRate ??= new Map();
  return global.__mstBankAdvRate;
}

export function checkBankAdvRate(jid, now = Date.now()) {
  const store = advRateStore();
  const entry = store.get(jid);
  if (!entry || now - entry.start > ADV_RATE_WINDOW_MS) {
    store.set(jid, { start: now, count: 1 });
    if (store.size > 5000) for (const [k, v] of store) if (now - v.start > ADV_RATE_WINDOW_MS) store.delete(k);
    return { allowed: true, remaining: ADV_RATE_LIMIT - 1 };
  }
  entry.count += 1;
  if (entry.count > ADV_RATE_LIMIT) return { allowed: false, remaining: 0 };
  return { allowed: true, remaining: ADV_RATE_LIMIT - entry.count };
}

export function resetBankAdvRate() {
  advRateStore().clear();
}

/* ═════════════ مخازن UltraDB ═════════════ */

function certStore() {
  global.db ??= {};
  global.db.bank ??= {};
  global.db.bank.certificates ??= {};
  return global.db.bank.certificates;
}

function insuranceStore() {
  global.db ??= {};
  global.db.bank ??= {};
  global.db.bank.insurance ??= {};
  return global.db.bank.insurance;
}

function scheduledStore() {
  global.db ??= {};
  global.db.bank ??= {};
  global.db.bank.scheduled ??= {};
  return global.db.bank.scheduled;
}

function fmt(n) {
  return Number(n || 0).toLocaleString("ar-EG");
}

function normalizePhoneJid(raw) {
  const s = String(raw || "").trim().replace(/[^\d]/g, "");
  if (!/^\d{6,20}$/.test(s)) return null;
  return `${s}@s.whatsapp.net`;
}

/** خصم عكسي: رصيد البنك أولاً ثم المحفظة (الشهادات أداة بنكية). داخل القفل. */
function takeBankFirstLocked(jid, amount, { now = Date.now() } = {}) {
  const acc = ensureBankAccount(jid, { now });
  if (!acc) return { ok: false, error: "⚠️ تعذّر الوصول إلى حسابك البنكي." };
  const user = (global.db.users ??= {})[jid] ??= {};
  let bank = Number(acc.balance || 0);
  let wallet = getBalance(user);
  if (bank + wallet < amount) {
    return { ok: false, error: `🏦 رصيدك لا يكفي! المطلوب: *${fmt(amount)}* مون (لديك: بنك ${fmt(bank)} + محفظة ${fmt(wallet)}).` };
  }
  const bankUsed = Math.min(bank, amount);
  bank -= bankUsed;
  const walletUsed = amount - bankUsed;
  wallet -= walletUsed;
  acc.balance = bank;
  setBalance(user, wallet);
  global.db.touch?.();
  return { ok: true, bankUsed, walletUsed, remainingBank: bank, remainingCookies: wallet };
}

/* ═════════════ شهادات الإيداع ═════════════ */

export function certTermByDays(days) {
  return CERT_TERMS.find((t) => t.days === Number(days)) || null;
}

export async function certificateBuyShared(jid, amount, termDays, { now = Date.now() } = {}) {
  const value = Math.floor(Number(amount));
  if (!Number.isFinite(value) || value <= 0) {
    return { ok: false, error: `💰 اكتب مبلغاً صحيحاً بين *${fmt(CERT_MIN)}* و *${fmt(CERT_MAX)}*. مثال: *.شهادة 5000 7*` };
  }
  if (value < CERT_MIN || value > CERT_MAX) {
    return { ok: false, error: `💰 مبلغ الشهادة بين *${fmt(CERT_MIN)}* و *${fmt(CERT_MAX)}* مون.` };
  }
  const term = certTermByDays(termDays);
  if (!term) {
    return { ok: false, error: `⏳ الآجال المتاحة: ${CERT_TERMS.map((t) => `${t.days} أيام (${Math.round(t.rate * 100)}%)`).join(" · ")}.` };
  }
  const { locked, result } = await withLock(`bank:adv:${jid}`, () => {
    const acc = ensureBankAccount(jid, { now });
    if (!acc) return { ok: false, error: "⚠️ لا يوجد حساب بنكي صالح." };
    const list = certStore()[jid] ??= [];
    if (list.length >= CERT_MAX_ACTIVE) {
      return { ok: false, error: `📜 لديك ${CERT_MAX_ACTIVE} شهادات نشطة — استردد واحدة أولاً (.شهاداتي).` };
    }
    // منع مراجحة القرض→الشهادة: عائد الشهادة (5%/3 أيام، 8%/7، 12%/14) أعلى
    // من تكلفة القرض لأجل مماثل (4%/7 أيام، 7%/14) — شراء شهادة بمال مقترض
    // كان ربحاً مضموناً بلا مخاطرة. القاعدة على الشراء الجديد فقط؛ شهادة
    // وقرض قائمان معاً لا يُمسّان، والاسترداد والسداد يبقيان متاحين دائماً.
    if (activeLoan(global.db, jid, { now })) {
      return { ok: false, error: "📜 لا يمكن شراء شهادة أثناء وجود قرض قائم — سدّد القرض أولاً ثم اشترِ الشهادة. لم يُخصم شيء." };
    }
    const day = new Date(now).toISOString().slice(0, 10);
    const boughtToday = acc.certBuyDaily?.day === day
      ? Math.max(0, Math.trunc(Number(acc.certBuyDaily.total) || 0)) : 0;
    if (boughtToday + value > CERT_DAILY_BUY_CAP) {
      return { ok: false, error: `📜 بلغت سقف شراء الشهادات اليومي (${fmt(CERT_DAILY_BUY_CAP)} مون) — حاول غداً. لم يُخصم شيء.` };
    }
    const pay = takeBankFirstLocked(jid, value, { now });
    if (!pay.ok) return pay;
    const cert = {
      id: `C${now.toString(36)}${Math.floor(Math.random() * 1e4)}`,
      amount: value,
      termDays: term.days,
      rate: term.rate,
      boughtAt: now,
      maturesAt: now + term.days * 24 * 60 * 60 * 1000,
    };
    list.push(cert);
    acc.certBuyDaily = { day, total: boughtToday + value };
    global.db.touch?.();
    pushBankLog(jid, { type: "certificate", amount: -value, note: `شراء شهادة ${term.days} أيام` }, { now });
    return { ok: true, certificate: cert, profit: Math.floor(value * term.rate), ...pay };
  });
  if (locked) return { ok: false, error: "⏳ عملية بنكية جارية، انتظر لحظة." };
  return result;
}

export async function certificateRedeemShared(jid, certId, { now = Date.now() } = {}) {
  const { locked, result } = await withLock(`bank:adv:${jid}`, () => {
    const list = certStore()[jid];
    if (!Array.isArray(list) || !list.length) return { ok: false, error: "📜 لا تملك شهادات إيداع." };
    const idx = list.findIndex((c) => c.id === String(certId || "").trim());
    const cert = idx >= 0 ? list[idx] : list[0];
    const matured = now >= cert.maturesAt;
    const acc = ensureBankAccount(jid, { now });
    if (!acc) return { ok: false, error: "⚠️ لا يوجد حساب بنكي صالح." };
    let payout;
    if (matured) {
      payout = { principal: cert.amount, profit: Math.floor(cert.amount * cert.rate), fee: 0 };
    } else {
      const fee = Math.floor(cert.amount * CERT_EARLY_FEE_RATE);
      payout = { principal: cert.amount - fee, profit: 0, fee };
    }
    acc.balance = Number(acc.balance || 0) + payout.principal + payout.profit;
    list.splice(idx >= 0 ? idx : 0, 1);
    global.db.touch?.();
    pushBankLog(jid, {
      type: "certificate",
      amount: payout.principal + payout.profit,
      note: matured ? "استرداد شهادة مستحقة بالربح" : "استرداد مبكر بخصم رسوم",
    }, { now });
    return { ok: true, matured, certificate: cert, ...payout, remainingBank: Number(acc.balance || 0) };
  });
  if (locked) return { ok: false, error: "⏳ عملية بنكية جارية، انتظر لحظة." };
  return result;
}

export function certificatesListShared(jid, { now = Date.now() } = {}) {
  const list = certStore()[jid] || [];
  return list.map((c) => ({
    ...c,
    matured: now >= c.maturesAt,
    profit: Math.floor(c.amount * c.rate),
    remainingMs: Math.max(0, c.maturesAt - now),
    earlyFee: Math.floor(c.amount * CERT_EARLY_FEE_RATE),
  }));
}

/* ═════════════ التأمين ═════════════ */

export function insuranceStatusShared(jid, { now = Date.now() } = {}) {
  const rec = insuranceStore()[jid];
  if (!rec || Number(rec.until || 0) <= now) return { active: false };
  return { active: true, until: rec.until, remainingMs: rec.until - now, claims: Number(rec.claims || 0) };
}

export async function insuranceSubscribeShared(jid, { now = Date.now() } = {}) {
  const { locked, result } = await withLock(`bank:adv:${jid}`, () => {
    const status = insuranceStatusShared(jid, { now });
    if (status.active) {
      return { ok: false, error: `🛡️ تأمينك نشط بالفعل حتى ${new Date(status.until).toLocaleDateString("ar-EG")}.` };
    }
    const pay = takeCombinedPayment(jid, INSURANCE_FEE);
    if (!pay.ok) return pay;
    const until = now + INSURANCE_DURATION_MS;
    insuranceStore()[jid] = { until, claims: 0, startedAt: now };
    global.db.touch?.();
    pushBankLog(jid, { type: "insurance", amount: -INSURANCE_FEE, note: "اشتراك تأمين 7 أيام" }, { now });
    return { ok: true, until, fee: INSURANCE_FEE, ...pay };
  });
  if (locked) return { ok: false, error: "⏳ عملية بنكية جارية، انتظر لحظة." };
  return result;
}

/**
 * تعويض ضحية سرقة ناجحة — يُستدعى من modules/bank/theft.js داخل قفل السرقة نفسه
 * (متزامن بلا قفل إضافي حتى لا يحدث تعشيق أقفال).
 */
export function insuranceCoverTheftLoss(victimJid, stolenXp, { now = Date.now() } = {}) {
  try {
    const status = insuranceStatusShared(victimJid, { now });
    if (!status.active) return { covered: false, reason: "بلا تأمين" };
    const rec = insuranceStore()[victimJid];
    const user = global.db?.users?.[victimJid];
    if (!user) return { covered: false, reason: "بلا حساب" };
    const payout = Math.min(INSURANCE_MAX_PAYOUT, Math.floor(Number(stolenXp) * INSURANCE_PAYOUT_RATE));
    if (payout <= 0) return { covered: false, reason: "خسارة صفر" };
    user.xp = Number(user.xp || 0) + payout;
    rec.claims = Number(rec.claims || 0) + 1;
    rec.claimsLog ??= [];
    rec.claimsLog.push({ at: now, amount: payout });
    if (rec.claimsLog.length > 20) rec.claimsLog.splice(0, rec.claimsLog.length - 20);
    global.db.touch?.();
    pushBankLog(victimJid, { type: "insurance", amount: payout, note: "تعويض تأمين عن سرقة" }, { now });
    return { covered: true, amount: payout };
  } catch {
    return { covered: false, reason: "خطأ" };
  }
}

/* ═════════════ الحوالة المجدولة ═════════════ */

export const TRANSFER_REPEATS = Object.freeze({ once: 0, daily: 24 * 60 * 60 * 1000, weekly: 7 * 24 * 60 * 60 * 1000 });

function parseRepeat(raw) {
  const norm = String(raw || "").trim().replace(/[ً-ْٰ]/g, "").replace(/ة/g, "ه").toLowerCase();
  if (!norm || ["مره", "واحده", "مرة واحدة", "once", "مرة"].includes(norm)) return "once";
  if (["يومي", "يوميا", "daily"].includes(norm)) return "daily";
  if (["اسبوعي", "اسبوعيا", "weekly", "أسبوعي", "أسبوعيا"].includes(norm)) return "weekly";
  return null;
}

export async function transferScheduleShared(jid, toRaw, amount, delayHours, repeatRaw, { now = Date.now() } = {}) {
  const value = Math.floor(Number(amount));
  if (!Number.isFinite(value) || value < TRANSFER_MIN || value > TRANSFER_MAX) {
    return { ok: false, error: `💸 مبلغ الحوالة بين *${fmt(TRANSFER_MIN)}* و *${fmt(TRANSFER_MAX)}* مون.` };
  }
  const target = resolveBankTarget(global.db, String(toRaw || ""));
  const to = target.ok ? target.jid : normalizePhoneJid(toRaw);
  if (!to) return { ok: false, error: target.error || "👤 حدّد Bank ID العضو أو رقمه. مثال: *.حوالة MUS-XXXX-XXXX 500 24 يومي*" };
  if (to === jid) return { ok: false, error: "❌ لا يمكنك جدولة حوالة لنفسك." };
  const delay = Number(delayHours);
  if (!Number.isFinite(delay) || delay < 1 || delay > 24 * 30) {
    return { ok: false, error: "⏰ التأخير بين *ساعة واحدة* و *720 ساعة* (شهر)." };
  }
  const repeat = parseRepeat(repeatRaw);
  if (repeat === null) return { ok: false, error: "🔁 التكرار: مرة (افتراضي) · يومي · اسبوعي." };
  const { locked, result } = await withLock(`bank:adv:${jid}`, () => {
    const list = scheduledStore()[jid] ??= [];
    if (list.length >= TRANSFER_MAX_ACTIVE) {
      return { ok: false, error: `📅 لديك ${TRANSFER_MAX_ACTIVE} حوالات مجدولة — ألغِ واحدة أولاً (.حوالاتي).` };
    }
    const fee = Math.ceil(value * TRANSFER_FEE_RATE);
    const rec = {
      id: `T${now.toString(36)}${Math.floor(Math.random() * 1e4)}`,
      to,
      amount: value,
      fee,
      repeat,
      createdAt: now,
      execAt: now + Math.round(delay * 60 * 60 * 1000),
      lastStatus: "pending",
    };
    list.push(rec);
    global.db.touch?.();
    const { to: _t, ...pub } = rec; return { ok: true, transfer: { ...pub, toBankId: ensureMonAccount(global.db, _t)?.bankId || null } };
  });
  if (locked) return { ok: false, error: "⏳ عملية بنكية جارية، انتظر لحظة." };
  return result;
}

export function listScheduledTransfers(jid, { now = Date.now() } = {}) {
  const list = scheduledStore()[jid] || [];
  // لا jid/رقم للمستلم في أي عرض — Bank ID فقط
  return list.map(({ to, ...t }) => ({
    ...t, due: now >= t.execAt,
    toBankId: ensureMonAccount(global.db, to)?.bankId || null,
  }));
}

export async function cancelScheduledTransferShared(jid, transferId, { now = Date.now() } = {}) {
  const { locked, result } = await withLock(`bank:adv:${jid}`, () => {
    const list = scheduledStore()[jid];
    if (!Array.isArray(list) || !list.length) return { ok: false, error: "📅 لا تملك حوالات مجدولة." };
    const idx = list.findIndex((t) => t.id === String(transferId || "").trim());
    const target = idx >= 0 ? idx : 0;
    const [removed] = list.splice(target, 1);
    global.db.touch?.();
    const { to: _to, ...cancelled } = removed; return { ok: true, cancelled: { ...cancelled, toBankId: ensureMonAccount(global.db, _to)?.bankId || null } };
  });
  if (locked) return { ok: false, error: "⏳ عملية بنكية جارية، انتظر لحظة." };
  return result;
}

/** تنفيذ الحوالات المستحقة — يُستدعى lazily من before hook (أول رسالة بعد الموعد). */
export async function processDueScheduledTransfers({ now = Date.now() } = {}) {
  const store = scheduledStore();
  const results = [];
  for (const [from, list] of Object.entries(store)) {
    if (!Array.isArray(list) || !list.length) continue;
    for (const t of list) {
      if (now < Number(t.execAt || 0)) continue;
      const { locked, result } = await withLock(`bank:adv:${from}`, () => {
        const acc = ensureBankAccount(from, { now });
        const toAcc = ensureBankAccount(t.to, { now });
        if (!acc || !toAcc) return { ok: false, error: "حساب غير صالح" };
        const total = t.amount + t.fee;
        const pay = takeBankFirstLocked(from, total, { now });
        if (!pay.ok) {
          t.lastStatus = `فشل: ${pay.error}`;
          global.db.touch?.();
          return { ok: false, error: pay.error, transfer: t };
        }
        toAcc.balance = Number(toAcc.balance || 0) + t.amount;
        pushBankLog(from, { type: "transfer", amount: -t.amount, note: `حوالة مجدولة إلى ${ensureMonAccount(global.db, t.to)?.bankId || "عضو"}` }, { now });
        pushBankLog(t.to, { type: "transfer", amount: t.amount, note: `حوالة مجدولة من ${ensureMonAccount(global.db, from)?.bankId || "عضو"}` }, { now });
        if (t.repeat !== "once") {
          t.execAt = now + (TRANSFER_REPEATS[t.repeat] || 0);
          t.lastStatus = "نُفِّذت وأُعيدت الجدولة";
        } else {
          const idx = list.indexOf(t);
          if (idx >= 0) list.splice(idx, 1);
        }
        global.db.touch?.();
        return { ok: true, transfer: t, ...pay, toBalance: Number(toAcc.balance || 0) };
      });
      const outcome = locked ? { ok: false, error: "\u23f3 \u0639\u0645\u0644\u064a\u0629 \u0628\u0646\u0643\u064a\u0629 \u062c\u0627\u0631\u064a\u0629\u060c \u0627\u0646\u062a\u0638\u0631 \u0644\u062d\u0638\u0629.", transfer: t } : result;
      results.push({ from, ...outcome });
      if (outcome.ok) {
        const { notifyWhatsapp } = await import("../lib/webNotify.js");
        notifyWhatsapp(from, `💸 نُفِّذت حوالتك المجدولة: *${fmt(t.amount)}* مون إلى 🪪 ${ensureMonAccount(global.db, t.to)?.bankId || "عضو"} (رسوم ${fmt(t.fee)}).`);
        notifyWhatsapp(t.to, `💰 استلمت حوالة مجدولة بقيمة *${fmt(t.amount)}* مون من 🪪 ${ensureMonAccount(global.db, from)?.bankId || "عضو"} — رصيد بنكك: *${fmt(outcome.toBalance)}*.`);
      } else {
        const { notifyWhatsapp } = await import("../lib/webNotify.js");
        notifyWhatsapp(from, `⚠️ فشلت حوالتك المجدولة (مبلغ ${fmt(t.amount)}) — ${outcome.error || "رصيد غير كافٍ"}.`);
      }
    }
  }
  return results;
}

/* ═════════════ كشف الحساب الموسّع ═════════════ */

const KNOWN_TYPES = ["deposit", "withdraw", "transfer", "loan", "loan_pay", "interest", "certificate", "insurance", "salary"];

export function getStatement(jid, { days = 7, type = null, limit = 30, now = Date.now() } = {}) {
  const entries = getBankLog(jid, 100); // السجل يخزّن آخر 30 — نطلبها كاملة ثم نفلتر
  const from = now - Math.max(1, Math.min(90, Number(days) || 7)) * 24 * 60 * 60 * 1000;
  const normType = type ? String(type).trim().toLowerCase() : null;
  const filtered = entries.filter((e) => {
    if (e.at < from) return false;
    if (normType && normType !== "الكل" && String(e.type || "").toLowerCase() !== normType) return false;
    return true;
  });
  let income = 0;
  let expense = 0;
  for (const e of filtered) {
    const amount = Number(e.amount) || 0;
    if (amount >= 0) income += amount;
    else expense += Math.abs(amount);
  }
  return {
    ok: true,
    days: Math.max(1, Math.min(90, Number(days) || 7)),
    type: normType || "الكل",
    entries: filtered.slice(0, limit),
    totals: { income, expense, net: income - expense, count: filtered.length },
    knownTypes: KNOWN_TYPES,
  };
}
