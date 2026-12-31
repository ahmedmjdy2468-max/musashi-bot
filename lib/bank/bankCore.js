/**
 * 🏦 MUSASHI BOT · lib/bank/bankCore.js
 * محرك بنك المون 🪙 — وحدة نقية تعمل على كائن db (global.db في البوت):
 *   db.users[jid].mon            المحفظة (يقرأ cookies القديم إن لم يُهاجَر)
 *   db.bank.accounts[jid]        { number, balance, savings, log, vault, daily, credit, idem }
 *   db.bank.loans[jid][]         { id, principal, total, paid, takenAt, dueAt, rate, status }
 * متوافق مع حقول lib/bankWeb.js القائمة — لا فقد لأي رصيد، الحقول الجديدة تُضاف عند أول لمسة.
 * لا يقفل بنفسه: المستدعي يقفل عبر withLock كما في بقية البوت.
 * كل عملية: تحقق مبلغ صحيح + حدود يومية + idempotency + سرعة (velocity) + سجل.
 */
import crypto from "node:crypto";
import { BANK, savingsDailyInterest, loanCap, transferDailyLimit, transferFee } from "../economy/balance.js";

const DAY = 86_400_000;
export const HERO_IMAGE = "/assets/musashi/sunset-samurai.webp"; // الصورة الذهبية العلوية — محفوظة حرفياً كما في bank.html

/* ── Bank ID: معرّف ثابت فريد لكل مستخدم، لا يكشف رقم الهاتف ──
   الصيغة MUS-XXXX-XXXX من أبجدية بلا أحرف ملتبسة (لا 0/O/1/I/L). */
export const BANK_ID_RE = /^MUS-[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4}$/;
const BANK_ID_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function normalizeBankId(raw) {
  const compact = String(raw ?? "").trim().toUpperCase().replace(/[\s-]/g, "");
  const m = compact.match(/^MUS([A-HJ-KM-NP-Z2-9]{8})$/);
  return m ? `MUS-${m[1].slice(0, 4)}-${m[1].slice(4)}` : null;
}
export const isBankId = (raw) => normalizeBankId(raw) !== null;
function randomBankId() {
  let out = "";
  for (let i = 0; i < 8; i++) out += BANK_ID_ALPHABET[crypto.randomInt(BANK_ID_ALPHABET.length)];
  return `MUS-${out.slice(0, 4)}-${out.slice(4)}`;
}
/** يضمن Bank ID فريدًا للحساب ويفهرسه في db.bank.byId. القديم الصالح يُبقى، والمتصادم يُستبدل. */
export function ensureBankId(db, jid, acc) {
  db.bank.byId ??= {};
  const claimedByOther = (id) => db.bank.byId[id] && db.bank.byId[id] !== jid;
  let id = normalizeBankId(acc.bankId) || normalizeBankId(acc.number);
  if (!id || claimedByOther(id)) {
    do { id = randomBankId(); } while (claimedByOther(id) ||
      Object.entries(db.bank.accounts).some(([j, a]) => j !== jid && normalizeBankId(a?.bankId) === id));
  }
  acc.bankId = id; acc.number = id; db.bank.byId[id] = jid;
  return id;
}
/** هجرة لمرة واحدة: Bank ID لكل مستخدم وحساب موجود، بلا مساس بالأرصدة. */
export function migrateBankIds(db, { now = Date.now() } = {}) {
  if (!db || typeof db !== "object") return 0;
  db.users ??= {}; db.bank ??= { accounts: {}, loans: {} };
  db.bank.accounts ??= {}; db.bank.byId ??= {};
  if (db.bank.bankIdsMigratedAt) return 0;
  db.bank.bankIdsMigratedAt = now; // قبل الحلقة: منع إعادة الدخول من ensureAccount
  let n = 0;
  for (const jid of new Set([...Object.keys(db.users), ...Object.keys(db.bank.accounts)])) {
    if (!jid.includes("@")) continue;
    db.users[jid] ??= { mon: 0, xp: 0, level: 0 };
    const acc = db.bank.accounts[jid] ??= { balance: 0, savings: 0, createdAt: now, job: null, loanId: null };
    ensureBankId(db, jid, acc); n++;
  }
  return n;
}
/** حلّ هدف التحويل: Bank ID أو رقم هاتف. لا يخصم شيئًا، ورسائله عربية واضحة. */
export function resolveBankTarget(db, raw) {
  const input = String(raw ?? "").trim();
  if (!input) return fail("اكتب Bank ID المستلم أو رقمه. مثال: *.تحويل_مون MUS-7K4P-9QX2 500*");
  migrateBankIds(db);
  const id = normalizeBankId(input);
  if (id) {
    const jid = db.bank.byId?.[id];
    return jid ? { ok: true, jid, bankId: id, via: "bankId" }
      : fail(`🪪 لا يوجد حساب بهذا الـBank ID ‏(${id}) — تأكد منه من صاحبه (يظهر له في *.حسابي*)، ولم يُخصم شيء.`, { code: "bank_id_not_found" });
  }
  if (/^mus/i.test(input.replace(/[\s-]/g, "")))
    return fail("🪪 صيغة Bank ID غير صحيحة — الصيغة: *MUS-XXXX-XXXX* (مثال MUS-7K4P-9QX2). لم يُخصم شيء.", { code: "bank_id_format" });
  const digits = input.replace(/[^\d]/g, "");
  if (/^\+?[\d\s()-]+$/.test(input) && digits.length >= 7 && digits.length <= 15)
    return { ok: true, jid: `${digits}@s.whatsapp.net`, via: "phone" };
  return fail("هدف التحويل غير مفهوم — استخدم منشنًا أو رقم هاتف كاملًا أو Bank ID بصيغة *MUS-XXXX-XXXX*. لم يُخصم شيء.", { code: "target_format" });
}

/* ── محفظة: mon أولاً، cookies قديم يُقرأ ويُدمج بلا فقد ── */
function storedBalance(value) {
  // رصيد مخزّن: رقم أو نص رقمي فقط — مصفوفة/كائن لا يتحولان لرصيد ضمنياً
  if (typeof value === "number") return Number.isFinite(value) ? Math.trunc(value) : null;
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) return Math.trunc(Number(value.trim()));
  return null;
}
export function walletOf(user) {
  if (!user || typeof user !== "object") return 0;
  const mon = storedBalance(user.mon);
  const legacy = storedBalance(user.cookies);
  // mon وcookies رصيدان تاريخيان مستقلان تُكتب فيهما أنظمة مختلفة:
  // المجموع دائماً (التساوي ليس مرآة — كان يبتلع النصف)، كل مكوّن مقصوص عند الصفر،
  // ثم ensureAccount/setWallet يحذفان cookies فيبقى mon مصدراً واحداً.
  return Math.max(0, mon ?? 0) + Math.max(0, legacy ?? 0);
}
export function setWallet(user, value) {
  user.mon = Math.max(0, Math.trunc(value));
  if ("cookies" in user) delete user.cookies;
  return user.mon;
}

function dayKey(now) { const d = new Date(now); return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`; }
function paddedDayKey(now) {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}
/**
 * مبلغ صارم: عدد صحيح موجب كرقم، أو نص أرقام فقط (لاتينية/عربية).
 * يُرفض كل ما عداه: مصفوفات/كائنات/بوليان ([100] كان يمرّ عبر Number)،
 * سالب، كسري، أسّي، فارغ — لا تحويل ضمني ولا قيمة مطلقة أبداً.
 */
export function strictAmount(raw) {
  if (typeof raw === "number")
    return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  if (typeof raw === "string") {
    const ascii = raw.trim().replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
    if (!/^[1-9]\d*$/.test(ascii)) return null;
    const n = Number(ascii);
    return Number.isSafeInteger(n) ? n : null;
  }
  return null;
}
function cleanAmount(raw) { return strictAmount(raw); }
const fail = (error, extra = {}) => ({ ok: false, error, ...extra });

export function ensureAccount(db, jid, { now = Date.now() } = {}) {
  if (!db || typeof db !== "object" || !jid || typeof jid !== "string") return null;
  const aliases = db.identityAliases;
  if (aliases && typeof aliases === "object" && aliases[jid]) jid = aliases[jid];
  db.users ??= {}; db.bank ??= { accounts: {}, loans: {}, stats: { transfers: 0, transferred: 0 } };
  db.bank.accounts ??= {}; db.bank.loans ??= {};
  db.users[jid] ??= { mon: 0, xp: 0, level: 0 };
  const acc = db.bank.accounts[jid] ??= { balance: 0, savings: 0, createdAt: now, job: null, loanId: null };
  migrateBankIds(db, { now });
  ensureBankId(db, jid, acc);
  // مصدر واحد للمحفظة: أي رصيد قديم (cookies) يُدمج في mon عند أول لمسة بنكية
  // حتى يرى البنك الجديد والكلاسيكي والأوامر الرقم نفسه دائماً.
  setWallet(db.users[jid], walletOf(db.users[jid]));
  acc.balance = Math.max(0, Math.trunc(Number(acc.balance) || 0));
  acc.savings = Math.max(0, Math.trunc(Number(acc.savings) || 0));
  acc.log ??= [];
  acc.vault ??= { amount: 0, lockedUntil: 0, lockedAt: 0 };
  acc.credit ??= { score: 0, taken: 0, repaid: 0, late: 0, lastRepaidAt: 0 };
  acc.idem ??= {};
  if (!acc.daily || acc.daily.day !== dayKey(now)) acc.daily = { day: dayKey(now), deposit: 0, withdraw: 0, transferOut: 0, ops: [] };
  acc.daily.ops ??= [];
  // قرض كلاسيكي قديم (user.loan) يُهاجَر لسجل قروض البنك الواحد بلا فقد دين
  const legacyLoan = db.users[jid]?.loan;
  if (legacyLoan && Number(legacyLoan.debt) > 0) {
    db.bank.loans[jid] ??= [];
    const debt = Math.trunc(Number(legacyLoan.debt));
    db.bank.loans[jid].push({
      id: `Llegacy${now.toString(36)}`, principal: Math.trunc(Number(legacyLoan.principal) || debt),
      total: debt, paid: 0, rate: 0, termDays: 0,
      takenAt: Number(legacyLoan.at) || now, dueAt: 0, status: "active", legacy: true,
    });
    delete db.users[jid].loan;
  }
  return acc;
}

/* ── حد تحويل يومي موحّد: عدّاد واحد لكل المسارات ──
   المصدر الوحيد acc.daily.transferOut. التحويل الأساسي والكلاسيكي
   والحوالات المجدولة كلها تُحسب فيه وتُفحص ضده — اختيار المسار لا
   يمنح حداً إضافياً. عدّاد الكلاسيكي القديم (samurai.transferredToday)
   يُطوى فيه مرة واحدة في اليوم ثم يصبح مرآة له لا عدّاداً موازياً. */
export function transferDailyState(db, jid, { now = Date.now() } = {}) {
  const acc = ensureAccount(db, jid, { now });
  if (!acc) return null;
  const user = db.users[jid];
  const today = paddedDayKey(now);
  const legacyUsed = user?.samurai?.transferDay === today
    ? Math.max(0, Math.trunc(Number(user.samurai.transferredToday) || 0)) : 0;
  if (legacyUsed > 0 && acc.daily.legacyClassicFolded !== today) {
    acc.daily.transferOut = Math.max(0, Math.trunc(Number(acc.daily.transferOut) || 0)) + legacyUsed;
    acc.daily.legacyClassicFolded = today;
  }
  const used = Math.max(0, Math.trunc(Number(acc.daily.transferOut) || 0));
  const limit = transferDailyLimit(user?.level || 0);
  return { limit, used, remaining: Math.max(0, limit - used) };
}
export function recordTransferOut(db, jid, amount, { now = Date.now() } = {}) {
  const acc = ensureAccount(db, jid, { now });
  const value = strictAmount(amount);
  if (!acc || !value) return null;
  acc.daily.transferOut = Math.max(0, Math.trunc(Number(acc.daily.transferOut) || 0)) + value;
  acc.daily.legacyClassicFolded = paddedDayKey(now);
  const user = db.users[jid];
  if (user && typeof user === "object") {
    user.samurai = user.samurai && typeof user.samurai === "object" ? user.samurai : {};
    user.samurai.transferDay = paddedDayKey(now);
    user.samurai.transferredToday = acc.daily.transferOut; // مرآة للقرّاء القدامى فقط
  }
  db.touch?.();
  return transferDailyState(db, jid, { now });
}
export function checkTransferDaily(db, jid, amount, { now = Date.now() } = {}) {
  const value = strictAmount(amount);
  const state = transferDailyState(db, jid, { now });
  if (!state || !value) return { ok: false, error: "مبلغ تحويل غير صالح.", code: "bad_amount" };
  if (value > state.remaining)
    return { ok: false, code: "daily_limit", ...state,
      error: `تجاوزت حد التحويل اليومي الموحّد (${state.limit} مون لمستواك، يشمل كل مسارات التحويل والحوالات المجدولة). المتبقي اليوم: ${state.remaining}.` };
  return { ok: true, ...state };
}

/**
 * حلّ معرّف عنصر يملكه المستخدم (شهادة/حوالة): معرّف حقيقي موجود، أو
 * رقم ترتيبي 1..الطول كما يظهر في القائمة. أي معرّف وهمي/خارج النطاق
 * يُرفض (null) — لا سقوط على العنصر الأول أبداً.
 */
export function resolveOwnedId(list, raw) {
  if (!Array.isArray(list) || !list.length) return null;
  if (typeof raw === "string") {
    const exact = list.find((item) => item && item.id === raw.trim());
    if (exact) return exact.id;
  }
  const index = strictAmount(raw);
  if (index && index <= list.length) return list[index - 1]?.id ?? null;
  return null;
}

/**
 * بوابة تنفيذ الحوالات المجدولة ضد الحد اليومي الموحّد: المستحقة ضمن
 * المتبقي تُحجز مبالغها في العدّاد فوراً (فلا يتجاوزها تحويل متزامن)،
 * وما فوق المتبقي يُؤجَّل لليوم التالي بدل تنفيذه فوق الحد.
 * الحجز يُحرَّر بـreleaseScheduledReservations إن فشل التنفيذ.
 */
export function gateScheduledTransfers(db, { now = Date.now() } = {}) {
  const store = db?.bank?.scheduled;
  const allowed = [], deferred = [], reservations = [];
  if (!store || typeof store !== "object") return { allowed, deferred, reservations };
  const d = new Date(now);
  const nextDay = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  for (const [from, list] of Object.entries(store)) {
    if (!Array.isArray(list) || !list.length) continue;
    let remaining = transferDailyState(db, from, { now })?.remaining ?? 0;
    const due = list.filter((t) => t && now >= Number(t.execAt || 0))
      .sort((a, b) => Number(a.execAt || 0) - Number(b.execAt || 0));
    for (const t of due) {
      const amount = strictAmount(t.amount);
      if (amount && amount <= remaining) {
        remaining -= amount;
        recordTransferOut(db, from, amount, { now }); // حجز فوري في العدّاد الموحّد
        reservations.push({ jid: from, id: t.id, amount, day: dayKey(now) });
        allowed.push(t.id);
      } else {
        t.execAt = nextDay;
        t.lastStatus = "مؤجلة: بلغت حد التحويل اليومي الموحّد — تُنفَّذ في يوم لاحق ضمن الحد";
        deferred.push(t.id);
      }
    }
  }
  if (deferred.length) db.touch?.();
  return { allowed, deferred, reservations };
}
export function releaseScheduledReservations(db, reservations, { now = Date.now() } = {}) {
  for (const r of reservations || []) {
    if (!r || r.day !== dayKey(now)) continue; // عدّاد يوم جديد لا يُمسّ
    const acc = ensureAccount(db, r.jid, { now });
    if (!acc) continue;
    acc.daily.transferOut = Math.max(0, Math.trunc(Number(acc.daily.transferOut) || 0) - r.amount);
    const user = db.users[r.jid];
    if (user?.samurai && typeof user.samurai === "object")
      user.samurai.transferredToday = acc.daily.transferOut;
  }
  db?.touch?.();
}

function log(acc, type, amount, note, now) {
  acc.log.push({ at: now, type, amount: Math.trunc(amount), note: String(note || "").slice(0, 64) });
  if (acc.log.length > BANK.logLimit) acc.log.splice(0, acc.log.length - BANK.logLimit);
}

/** بوابة حماية مشتركة: idempotency + velocity. تُرجع نتيجة سابقة إن تكرر المفتاح. */
function guard(acc, { idemKey, now }) {
  if (idemKey && acc.idem[idemKey]) return { duplicate: true, result: { ...acc.idem[idemKey], duplicate: true } };
  acc.daily.ops = acc.daily.ops.filter((t) => now - t < BANK.velocityWindowMs);
  if (acc.daily.ops.length >= BANK.velocityMaxOps)
    return { blocked: fail("🛡️ عمليات كثيرة بسرعة كبيرة — انتظر دقيقة ثم حاول مجدداً (حماية من التكرار والاحتيال).", { code: "velocity" }) };
  return {};
}
function commit(db, acc, idemKey, now, result) {
  acc.daily.ops.push(now);
  if (idemKey) {
    acc.idem[idemKey] = { ok: result.ok, amount: result.amount || 0, at: now };
    const keys = Object.keys(acc.idem);
    if (keys.length > BANK.idempotencyKeep) for (const k of keys.slice(0, keys.length - BANK.idempotencyKeep)) delete acc.idem[k];
  }
  db.touch?.();
  return result;
}

export function accountView(db, jid, { now = Date.now() } = {}) {
  const acc = ensureAccount(db, jid, { now });
  if (!acc) return null;
  const user = db.users[jid];
  const loan = activeLoan(db, jid, { now });
  const wallet = walletOf(user);
  const netWorth = wallet + acc.balance + acc.savings + (acc.vault.amount || 0) - (loan ? loan.remaining : 0);
  const rawName = String(user.name || user.pushName || user.samurai?.displayName || "").trim().slice(0, 32);
  const safeName = rawName && !/^[+\d][\d\s\-()]*$/.test(rawName) ? rawName : "محارب";
  return {
    number: acc.bankId, bankId: acc.bankId, wallet, balance: acc.balance, savings: acc.savings,
    name: safeName, xp: Math.max(0, Math.trunc(Number(user.xp) || 0)),
    level: Math.max(0, Math.trunc(Number(user.level) || 0)),
    savingsDailyInterest: savingsDailyInterest(acc.savings),
    vault: { ...acc.vault, matured: !acc.vault.amount || now >= acc.vault.lockedUntil },
    loan, credit: { ...acc.credit }, netWorth,
    limits: {
      depositLeft: Math.max(0, BANK.depositDailyCap - acc.daily.deposit),
      withdrawLeft: Math.max(0, BANK.withdrawDailyCap - acc.daily.withdraw),
      transferLeft: transferDailyState(db, jid, { now })?.remaining ?? 0,
      transferDailyLimit: transferDailyLimit(user.level || 0),
      loanCap: loanCap({ level: user.level || 0, creditScore: acc.credit.score, accountAgeDays: (now - (acc.createdAt || now)) / DAY }),
    },
    // لا jid/رقم في السجل المعروض — Bank ID الطرف الآخر فقط
    log: [...acc.log].slice(-15).reverse().map(({ to, from, ...e }) => ({
      ...e, counterpartyBankId: (to || from) ? (db.bank.accounts[to || from]?.bankId || null) : null })),
  };
}

/* ── إيداع / سحب ── */
export function deposit(db, jid, rawAmount, { now = Date.now(), idemKey } = {}) {
  const acc = ensureAccount(db, jid, { now }); if (!acc) return fail("حساب غير صالح.");
  const g = guard(acc, { idemKey, now }); if (g.duplicate) return g.result; if (g.blocked) return g.blocked;
  const amount = rawAmount === "الكل" || rawAmount === "all" ? walletOf(db.users[jid]) : cleanAmount(rawAmount);
  if (!amount || amount < BANK.depositMin) return fail(`الحد الأدنى للإيداع ${BANK.depositMin} مون، وبمبلغ صحيح.`);
  if (walletOf(db.users[jid]) < amount) return fail("محفظتك لا تكفي لهذا الإيداع.");
  if (acc.daily.deposit + amount > BANK.depositDailyCap)
    return fail(`تجاوزت حد الإيداع اليومي (${BANK.depositDailyCap.toLocaleString("en")} مون). المتبقي اليوم: ${BANK.depositDailyCap - acc.daily.deposit}.`);
  setWallet(db.users[jid], walletOf(db.users[jid]) - amount);
  acc.balance += amount; acc.daily.deposit += amount;
  log(acc, "deposit", amount, "إيداع من المحفظة", now);
  return commit(db, acc, idemKey, now, { ok: true, amount, wallet: walletOf(db.users[jid]), balance: acc.balance,
    message: `🏦 أودعت *${amount.toLocaleString("en")} مون* 🪙 — رصيد حسابك الآن *${acc.balance.toLocaleString("en")} مون*.` });
}

export function withdraw(db, jid, rawAmount, { now = Date.now(), idemKey } = {}) {
  const acc = ensureAccount(db, jid, { now }); if (!acc) return fail("حساب غير صالح.");
  const g = guard(acc, { idemKey, now }); if (g.duplicate) return g.result; if (g.blocked) return g.blocked;
  const amount = rawAmount === "الكل" || rawAmount === "all" ? Math.min(acc.balance, BANK.withdrawDailyCap - acc.daily.withdraw) : cleanAmount(rawAmount);
  if (!amount || amount < BANK.depositMin) return fail(`الحد الأدنى للسحب ${BANK.depositMin} مون، وبمبلغ صحيح.`);
  if (acc.balance < amount) return fail("رصيد حسابك البنكي لا يكفي.");
  if (acc.daily.withdraw + amount > BANK.withdrawDailyCap)
    return fail(`تجاوزت حد السحب اليومي (${BANK.withdrawDailyCap.toLocaleString("en")} مون) — حماية لحسابك. المتبقي اليوم: ${BANK.withdrawDailyCap - acc.daily.withdraw}.`);
  acc.balance -= amount; acc.daily.withdraw += amount;
  setWallet(db.users[jid], walletOf(db.users[jid]) + amount);
  log(acc, "withdraw", -amount, "سحب إلى المحفظة", now);
  return commit(db, acc, idemKey, now, { ok: true, amount, wallet: walletOf(db.users[jid]), balance: acc.balance,
    message: `👛 سحبت *${amount.toLocaleString("en")} مون* 🪙 إلى محفظتك — محفظتك الآن *${walletOf(db.users[jid]).toLocaleString("en")} مون*.` });
}

/* ── تحويل بين الأعضاء ── */
export function transfer(db, fromJid, toJid, rawAmount, { now = Date.now(), idemKey } = {}) {
  if (!fromJid || !toJid || fromJid === toJid) return fail("لا يمكنك التحويل لنفسك.");
  const acc = ensureAccount(db, fromJid, { now }); const toAcc = ensureAccount(db, toJid, { now });
  if (!acc || !toAcc) return fail("حساب غير صالح.");
  const g = guard(acc, { idemKey, now }); if (g.duplicate) return g.result; if (g.blocked) return g.blocked;
  const amount = cleanAmount(rawAmount);
  if (!amount || amount < BANK.transferMin) return fail(`الحد الأدنى للتحويل ${BANK.transferMin} مون، وبمبلغ صحيح.`);
  // تكرار مشبوه: نفس المبلغ لنفس الشخص خلال 10 ثوانٍ بلا مفتاح idempotency
  const recent = acc.log.filter((e) => e.type === "transfer_out" && e.to === toJid && e.amount === -amount && now - e.at < BANK.duplicateWindowMs);
  if (!idemKey && recent.length) return fail("🛡️ يبدو أن هذا التحويل تكرر للتو — انتظر ثوانيَ إن كنت تقصده فعلاً.", { code: "duplicate" });
  const fee = transferFee(amount);
  const daily = checkTransferDaily(db, fromJid, amount, { now });
  if (!daily.ok) return fail(daily.error, { code: daily.code });
  if (walletOf(db.users[fromJid]) < amount + fee)
    return fail(`محفظتك لا تكفي: تحتاج ${amount + fee} مون (المبلغ + رسوم ${fee}).`);
  setWallet(db.users[fromJid], walletOf(db.users[fromJid]) - amount - fee);
  setWallet(db.users[toJid], walletOf(db.users[toJid]) + amount);
  recordTransferOut(db, fromJid, amount, { now });
  acc.log.push({ at: now, type: "transfer_out", amount: -amount, fee, to: toJid, note: "تحويل صادر" });
  toAcc.log.push({ at: now, type: "transfer_in", amount, from: fromJid, note: "تحويل وارد" });
  for (const a of [acc, toAcc]) if (a.log.length > BANK.logLimit) a.log.splice(0, a.log.length - BANK.logLimit);
  db.bank.stats ??= { transfers: 0, transferred: 0 };
  db.bank.stats.transfers++; db.bank.stats.transferred += amount;
  return commit(db, acc, idemKey, now, { ok: true, amount, fee, wallet: walletOf(db.users[fromJid]),
    message: `💸 حوّلت *${amount.toLocaleString("en")} مون* 🪙 (رسوم ${fee}) — محفظتك الآن *${walletOf(db.users[fromJid]).toLocaleString("en")} مون*.` });
}

/** تحويل بهدف نصي (Bank ID أو رقم) — نفس رسوم/حدود/idempotency transfer. */
export function transferByTarget(db, fromJid, rawTarget, rawAmount, opts = {}) {
  const target = resolveBankTarget(db, rawTarget);
  if (!target.ok) return target;
  if (target.jid === fromJid) return fail("لا يمكنك التحويل لنفسك — هذا Bank ID/رقمك أنت. لم يُخصم شيء.", { code: "self" });
  const res = transfer(db, fromJid, target.jid, rawAmount, opts);
  if (!res.ok) return res;
  const toBankId = ensureAccount(db, target.jid, opts)?.bankId || target.bankId || null;
  return { ...res, toBankId, via: target.via,
    message: `${res.message}\n> وصل إلى 🪪 *${toBankId}*` };
}

/* ── الوديعة والفائدة ── */
/**
 * تسوية فائدة الوديعة على الرصيد القائم قبل أي تغيّر فيه.
 * - الفائدة عن الأيام الكاملة المنقضية فقط، وعلى الرصيد الذي كان موجوداً
 *   خلالها — مبلغ يُودع اليوم لا يربح عن أيام ماضية.
 * - رصيد صفر: تُصفَّر الساعة إلى الآن، فلا فائدة عن فترة الصفر عند إيداع لاحق.
 * - ساعة مفقودة/غير صالحة/مستقبلية (بيانات قديمة): تبدأ من الآن بلا أثر رجعي.
 * - بقية اليوم الجزئي تُحفظ (savingsSince يتقدم بأيام كاملة فقط).
 */
function settleSavingsInterest(acc, now) {
  if (!acc.savings) {
    acc.savingsSince = now;
    acc.lastInterestAt = now;
    return { interest: 0, days: 0 };
  }
  const since = Number(acc.savingsSince);
  if (!Number.isFinite(since) || since <= 0 || since > now) {
    acc.savingsSince = now;
    acc.lastInterestAt = now;
    return { interest: 0, days: 0 };
  }
  const days = Math.floor((now - since) / DAY);
  if (days <= 0) return { interest: 0, days: 0 };
  const perDay = savingsDailyInterest(acc.savings);
  const interest = Math.min(perDay * days, Math.max(0, BANK.savingsCap - acc.savings));
  acc.savings += interest;
  acc.savingsSince = since + days * DAY;
  acc.lastInterestAt = acc.savingsSince;
  if (interest > 0) log(acc, "interest", interest, `فائدة وديعة ${days} يوم`, now);
  return { interest, days };
}

export function savingsDeposit(db, jid, rawAmount, { now = Date.now(), idemKey } = {}) {
  const acc = ensureAccount(db, jid, { now }); if (!acc) return fail("حساب غير صالح.");
  const g = guard(acc, { idemKey, now }); if (g.duplicate) return g.result; if (g.blocked) return g.blocked;
  const amount = cleanAmount(rawAmount);
  if (!amount || amount < BANK.depositMin) return fail(`الحد الأدنى للوديعة ${BANK.depositMin} مون.`);
  // تسوية فائدة الرصيد القديم أولاً — الإيداع الجديد لا يشارك في أيام ماضية
  const settled = settleSavingsInterest(acc, now);
  if (acc.savings + amount > BANK.savingsCap) return fail(`سقف الوديعة ${BANK.savingsCap.toLocaleString("en")} مون.`);
  if (acc.balance < amount) return fail("رصيد حسابك لا يكفي — أودع من محفظتك أولاً (.إيداع).");
  acc.balance -= amount; acc.savings += amount;
  log(acc, "savings_in", amount, "إيداع وديعة", now);
  return commit(db, acc, idemKey, now, { ok: true, amount, savings: acc.savings, interestSettled: settled.interest,
    message: `🌱 وديعتك الآن *${acc.savings.toLocaleString("en")} مون* — تربح ~*${savingsDailyInterest(acc.savings)} مون/يوم* (شرائح، بسقف ${BANK.savingsDailyInterestCap}/يوم).` });
}

export function savingsWithdraw(db, jid, rawAmount, { now = Date.now(), idemKey } = {}) {
  const acc = ensureAccount(db, jid, { now }); if (!acc) return fail("حساب غير صالح.");
  const g = guard(acc, { idemKey, now }); if (g.duplicate) return g.result; if (g.blocked) return g.blocked;
  const wantsAll = rawAmount === "الكل" || rawAmount === "all";
  if (!wantsAll && !cleanAmount(rawAmount)) return fail("مبلغ غير صالح.");
  // تسوية الفائدة المستحقة قبل السحب — «الكل» يشمل فائدة الأيام المنقضية
  const settled = settleSavingsInterest(acc, now);
  const amount = wantsAll ? acc.savings : cleanAmount(rawAmount);
  if (!amount) return fail("مبلغ غير صالح.");
  if (acc.savings < amount) return fail("وديعتك لا تكفي.");
  acc.savings -= amount; acc.balance += amount;
  if (!acc.savings) { acc.savingsSince = now; acc.lastInterestAt = now; }
  log(acc, "savings_out", -amount, "سحب وديعة", now);
  return commit(db, acc, idemKey, now, { ok: true, amount, savings: acc.savings, balance: acc.balance, interestSettled: settled.interest,
    message: `🏦 سحبت *${amount.toLocaleString("en")} مون* من الوديعة إلى حسابك.` });
}

/** صرف فائدة الوديعة عن الأيام الكاملة المنقضية (يُستدعى عند فتح البنك/يومياً). */
export function accrueSavingsInterest(db, jid, { now = Date.now() } = {}) {
  const acc = ensureAccount(db, jid, { now });
  if (!acc) return { ok: true, interest: 0, days: 0, savings: 0 };
  const { interest, days } = settleSavingsInterest(acc, now);
  db.touch?.();
  return { ok: true, interest, days, savings: acc.savings };
}

/* ── الخزنة المقفلة ── */
export function vaultLock(db, jid, rawAmount, lockDays, { now = Date.now(), idemKey } = {}) {
  const acc = ensureAccount(db, jid, { now }); if (!acc) return fail("حساب غير صالح.");
  const g = guard(acc, { idemKey, now }); if (g.duplicate) return g.result; if (g.blocked) return g.blocked;
  const amount = cleanAmount(rawAmount);
  const days = Math.trunc(Number(lockDays) || 0);
  if (!amount || amount < BANK.vaultMin) return fail(`الحد الأدنى للخزنة ${BANK.vaultMin} مون.`);
  if (days < 1 || days > BANK.vaultMaxLockDays) return fail(`مدة القفل من 1 إلى ${BANK.vaultMaxLockDays} يوماً.`);
  if (acc.vault.amount > 0 && now < acc.vault.lockedUntil) return fail("لديك خزنة مقفلة قائمة — انتظر نضجها أو اكسرها أولاً.");
  if (acc.vault.amount > 0) return fail("اسحب خزنتك الناضجة أولاً (.خزنة سحب).");
  if (amount > BANK.vaultCap) return fail(`سقف الخزنة ${BANK.vaultCap.toLocaleString("en")} مون.`);
  if (acc.balance < amount) return fail("رصيد حسابك لا يكفي — أودع من محفظتك أولاً.");
  acc.balance -= amount;
  acc.vault = { amount, lockedAt: now, lockedUntil: now + days * DAY, days };
  const bonus = Math.floor(amount * BANK.vaultBonusPerDay * days);
  log(acc, "vault_lock", amount, `قفل خزنة ${days} يوم`, now);
  return commit(db, acc, idemKey, now, { ok: true, amount, days, bonus, lockedUntil: acc.vault.lockedUntil,
    message: `🔐 قفلت *${amount.toLocaleString("en")} مون* في الخزنة ${days} يوماً — مكافأة النضج *+${bonus} مون*. الكسر المبكر برسوم ${BANK.vaultEarlyBreakFeeRate * 100}%.` });
}

export function vaultWithdraw(db, jid, { now = Date.now(), idemKey, breakEarly = false } = {}) {
  const acc = ensureAccount(db, jid, { now }); if (!acc) return fail("حساب غير صالح.");
  const g = guard(acc, { idemKey, now }); if (g.duplicate) return g.result; if (g.blocked) return g.blocked;
  if (!acc.vault.amount) return fail("خزنتك فارغة.");
  const matured = now >= acc.vault.lockedUntil;
  if (!matured && !breakEarly) {
    const left = Math.ceil((acc.vault.lockedUntil - now) / DAY);
    return fail(`🔐 الخزنة مقفلة — تنضج بعد ${left} يوم. للكسر المبكر (رسوم ${BANK.vaultEarlyBreakFeeRate * 100}%): .خزنة كسر`, { code: "vault_locked" });
  }
  const amount = acc.vault.amount;
  const bonus = matured ? Math.floor(amount * BANK.vaultBonusPerDay * (acc.vault.days || 0)) : 0;
  const fee = matured ? 0 : Math.ceil(amount * BANK.vaultEarlyBreakFeeRate);
  acc.vault = { amount: 0, lockedUntil: 0, lockedAt: 0 };
  acc.balance += amount + bonus - fee;
  log(acc, matured ? "vault_mature" : "vault_break", amount + bonus - fee, matured ? "نضج خزنة" : "كسر خزنة مبكر", now);
  return commit(db, acc, idemKey, now, { ok: true, amount, bonus, fee, balance: acc.balance,
    message: matured
      ? `🎉 نضجت خزنتك: *${amount.toLocaleString("en")} + ${bonus} مكافأة* مون أُضيفت لحسابك.`
      : `🔓 كسرت الخزنة مبكراً: استلمت *${(amount - fee).toLocaleString("en")} مون* (رسوم ${fee}).` });
}

/* ── القروض ── */
/**
 * عرض قرض واحد مع رسوم التأخير المستحقة فعلاً:
 * المستحق = الرسوم المحسوبة عن التأخير − ما دُفع منها سابقاً (lateFeesPaid).
 * بدون هذا الخصم كانت الرسوم المدفوعة تظهر من جديد وتُدفع مراراً.
 */
function loanView(loan, now) {
  const principal = Math.max(0, Math.trunc(Number(loan.principal) || 0));
  const total = Math.max(0, Math.trunc(Number(loan.total) || 0));
  const paid = Math.max(0, Math.trunc(Number(loan.paid) || 0));
  const lateDays = loan.dueAt && now > loan.dueAt ? Math.floor((now - loan.dueAt) / DAY) : 0;
  const lateFeeGross = lateDays > 0 ? Math.min(
    Math.floor(principal * BANK.loanLateFeeCapRate),
    Math.floor(Math.max(0, total - paid) * BANK.loanLateFeePerDay * lateDays)
  ) : 0;
  const lateFeesPaid = Math.max(0, Math.trunc(Number(loan.lateFeesPaid) || 0));
  const lateFee = Math.max(0, lateFeeGross - lateFeesPaid);
  return { ...loan, principal, total, paid, lateDays, lateFeeGross, lateFeesPaid, lateFee,
    remaining: Math.max(0, total - paid) + lateFee };
}

export function activeLoan(db, jid, { now = Date.now() } = {}) {
  const loans = db?.bank?.loans?.[jid] || [];
  for (const loan of loans) {
    if (!loan || loan.status === "closed") continue;
    const view = loanView(loan, now);
    if (view.remaining > 0) return view;
  }
  return null;
}

export function takeLoan(db, jid, rawAmount, termDays = 14, { now = Date.now(), idemKey } = {}) {
  const acc = ensureAccount(db, jid, { now }); if (!acc) return fail("حساب غير صالح.");
  const g = guard(acc, { idemKey, now }); if (g.duplicate) return g.result; if (g.blocked) return g.blocked;
  if (activeLoan(db, jid, { now })) return fail("لديك قرض قائم — سدّده أولاً (.سداد الكل).");
  const cooldownEnd = (acc.credit.lastRepaidAt || 0) + BANK.loanCooldownDays * DAY;
  if (acc.credit.lastRepaidAt && now < cooldownEnd)
    return fail(`⏳ فترة تهدئة بعد السداد — قرضك التالي بعد ${Math.ceil((cooldownEnd - now) / DAY)} يوم (منع دوّامة اقتراض).`);
  const term = BANK.loanTerms.find((t) => t.days === Math.trunc(Number(termDays))) || BANK.loanTerms[1];
  const amount = cleanAmount(rawAmount);
  if (!amount || amount < BANK.loanMin) return fail(`الحد الأدنى للقرض ${BANK.loanMin} مون.`);
  const cap = loanCap({ level: db.users[jid].level || 0, creditScore: acc.credit.score, accountAgeDays: (now - (acc.createdAt || now)) / DAY });
  if (amount > cap)
    return fail(`حدّك الائتماني الحالي *${cap.toLocaleString("en")} مون* (يرتفع مع مستواك وسجل سدادك). اطلب مبلغاً أقل أو ارفع مستواك.`);
  const total = Math.round(amount * (1 + term.rate));
  const loan = { id: `L${now.toString(36)}${crypto.randomInt(1000, 9999)}`, principal: amount, total, paid: 0, lateFeesPaid: 0,
    rate: term.rate, termDays: term.days, takenAt: now, dueAt: now + term.days * DAY, status: "active" };
  db.bank.loans[jid] ??= []; db.bank.loans[jid].push(loan);
  acc.loanId = loan.id; acc.credit.taken++;
  setWallet(db.users[jid], walletOf(db.users[jid]) + amount);
  log(acc, "loan", amount, `قرض ${term.days} يوم (تسديد ${total})`, now);
  return commit(db, acc, idemKey, now, { ok: true, amount, total, dueAt: loan.dueAt, rate: term.rate, loanId: loan.id,
    message: `💳 صُرف قرض *${amount.toLocaleString("en")} مون* — تسدّد *${total.toLocaleString("en")} مون* خلال ${term.days} يوماً (فائدة ${term.rate * 100}%). السداد المبكر بلا أي رسوم إضافية.` });
}

export function repayLoan(db, jid, rawAmount, { now = Date.now(), idemKey } = {}) {
  const acc = ensureAccount(db, jid, { now }); if (!acc) return fail("حساب غير صالح.");
  const g = guard(acc, { idemKey, now }); if (g.duplicate) return g.result; if (g.blocked) return g.blocked;
  const view = activeLoan(db, jid, { now });
  if (!view) return fail("لا يوجد قرض قائم — سجلّك نظيف ✨");
  const amount = rawAmount === "الكل" || rawAmount === "all" ? view.remaining : cleanAmount(rawAmount);
  if (!amount) return fail("اكتب مبلغ السداد أو «الكل». مثال: .سداد 200");
  const pay = Math.min(amount, view.remaining);
  if (walletOf(db.users[jid]) < pay) return fail(`محفظتك لا تكفي: تحتاج ${pay.toLocaleString("en")} مون (رصيدك ${walletOf(db.users[jid]).toLocaleString("en")}).`);
  const loan = db.bank.loans[jid].find((l) => l.id === view.id);
  // رسوم التأخير المستحقة (المحسوبة ناقص المدفوع سابقاً) تُدفع أولاً ثم أصل الدين
  const latePart = Math.min(pay, view.lateFee);
  loan.paid = view.paid + (pay - latePart);
  loan.lateFeesPaid = view.lateFeesPaid + latePart;
  setWallet(db.users[jid], walletOf(db.users[jid]) - pay);
  const lateFeeRemaining = view.lateFee - latePart;
  const cleared = loan.paid >= loan.total && lateFeeRemaining <= 0;
  if (cleared) {
    loan.status = "closed"; loan.closedAt = now; acc.loanId = null;
    acc.credit.repaid++; acc.credit.lastRepaidAt = now;
    if (view.lateDays > 0) { acc.credit.late++; acc.credit.score = Math.max(0, acc.credit.score - 5); }
    else acc.credit.score = Math.min(100, acc.credit.score + 10);
  }
  log(acc, "loan_pay", -pay, cleared ? "سداد قرض كامل" : "قسط سداد قرض", now);
  const remaining = cleared ? 0 : Math.max(0, loan.total - loan.paid) + lateFeeRemaining;
  return commit(db, acc, idemKey, now, { ok: true, amount: pay, cleared, remaining, lateFeePaid: latePart, lateFeeRemaining, creditScore: acc.credit.score,
    message: cleared
      ? `🎉 سدّدت قرضك بالكامل! نقاط ائتمانك الآن *${acc.credit.score}* — حدّك القادم أكبر.`
      : `✅ سددت *${pay.toLocaleString("en")} مون* — المتبقي *${remaining.toLocaleString("en")} مون*.` });
}

/** كشف حساب نصي (واتساب) — آخر العمليات + حدود اليوم. */
export function statement(db, jid, { now = Date.now(), limit = 10 } = {}) {
  const view = accountView(db, jid, { now });
  if (!view) return null;
  const icons = { deposit: "🏦⬇️", withdraw: "👛⬆️", transfer_out: "💸", transfer_in: "💰", savings_in: "🌱", savings_out: "🌿",
    interest: "✨", vault_lock: "🔐", vault_mature: "🎉", vault_break: "🔓", loan: "💳", loan_pay: "✅" };
  const lines = view.log.slice(0, limit).map((e) => {
    const d = new Date(e.at).toLocaleDateString("ar-EG-u-nu-latn", { day: "numeric", month: "numeric" });
    const sign = e.amount >= 0 ? "+" : "";
    return `> ${icons[e.type] || "•"} ${d} · ${e.note || e.type} · *${sign}${e.amount.toLocaleString("en")}*`;
  });
  return { view, lines };
}

export default { setWallet, strictAmount, transferDailyState, recordTransferOut, checkTransferDaily, resolveOwnedId, gateScheduledTransfers, releaseScheduledReservations, HERO_IMAGE, BANK_ID_RE, normalizeBankId, isBankId, ensureBankId, migrateBankIds, resolveBankTarget, walletOf, ensureAccount, accountView, deposit, withdraw, transfer, transferByTarget,
  savingsDeposit, savingsWithdraw, accrueSavingsInterest, vaultLock, vaultWithdraw, activeLoan, takeLoan, repayLoan, statement };
