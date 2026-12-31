/**
 * 🔴 MUSASHI BOT · lib/bankWeb.js
 * بنك MUSASHI — الواجهة الخلفية لصفحة البنك داخل متصفح واتساب الداخلي.
 * - توكن موقّع HMAC-SHA256 يحمل {u, c, exp} ولا يثق بأي رقم قادم من الرابط.
 * - كل عملية قراءة/تغيير تتحقق من التوكن أولاً (توقيع + انتهاء + مطابقة الرقم والمحادثة).
 * - عمليات تغيير الرصيد تُنفَّذ على السيرفر فقط داخل withLock مع حدود مبالغ ومعدل طلبات.
 * - البيانات كلها من UltraDB الحقيقي (db.users.mon بعد دمج cookies القديم، db.bank) — لا أرقام وهمية.
 */
import crypto from "node:crypto";
import { withLock, clearAllLocks as clearBankLocks } from "../core/locks.js";
import { ensureUserRecord, syncUserRank, grantReward } from "../core/samurai.js";
import { isIP } from "node:net";
import { isPrivateIp } from "./downloads/safeDownload.js";
import { SHOP_ITEMS, buyShopItem, getItemPrice, TRANSFER_MIN_AMOUNT, TRANSFER_DAILY_LIMIT, TRANSFER_TAX_RATE } from "../core/shop.js";
import { nextDailyStreak, dailyStreakBonus, DAILY_STREAK_MILESTONE } from "../core/streak.js";
import { isInstanceOwner } from "../core/config.js";

import { askWebAssistant, sanitizeHistory as sanitizeAiHistory } from "./webAssistant.js";
import {
  ensureAccount as ensureMonAccount, resolveBankTarget, walletOf, setWallet,
  accountView, deposit as coreDeposit, withdraw as coreWithdraw,
  takeLoan as coreTakeLoan, repayLoan as coreRepayLoan,
  accrueSavingsInterest as coreAccrueSavings,
  strictAmount, checkTransferDaily, recordTransferOut, transferDailyState,
} from "./bank/bankCore.js";
import { applyJob, claimSalary, listJobs as listModuleJobs } from "../modules/bank/jobs.js";
import { scopedWebLink } from "./bank/webToken.js";

// لا روابط سنة بعد الآن: التوكن الداخلي للمعالجات ساعة واحدة كحد أقصى،
// والروابط الخارجية مقيّدة النطاق من lib/bank/webToken.js (v3 معتمة).
export const BANK_TOKEN_TTL_MS = 60 * 60 * 1000;
export const GAMES_TOKEN_TTL_MS = 60 * 60 * 1000;
export const DEPOSIT_MAX = 50_000;
export const SAVINGS_CAP = 100_000; // سقف الوديعة
export const SAVINGS_INTEREST_RATE = 0.03; // ربح يومي 3%
export const SAVINGS_INTEREST_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const BANK_LOG_LIMIT = 30; // آخر 30 عملية في سجل الحساب
export const LOAN_MIN = 100;
export const LOAN_MAX = 5_000;
export const LOAN_INTEREST_RATE = 0.1;
export const MAX_ACTIVE_LOANS = 1;
export const SELL_RATIO = 0.6;
export const ACTIONS_PER_WINDOW = 20;
export const RATE_WINDOW_MS = 60 * 1000;
export const AI_WINDOW_MS = 5 * 60 * 1000;
export const AI_ACTIONS_PER_WINDOW = 8;
export const MAX_RICH_LIST = 20;

export const BANK_JOBS = Object.freeze([
  { id: "samurai", icon: "⚔️", name: "مبارز ساموراي", salary: 220 },
  { id: "merchant", icon: "🛒", name: "تاجر المون", salary: 180 },
  { id: "farmer", icon: "🌾", name: "مزارع", salary: 140 },
  { id: "fisher", icon: "🎣", name: "صيّاد", salary: 130 },
  { id: "smith", icon: "🔨", name: "حدّاد", salary: 200 },
  { id: "alchemist", icon: "🧪", name: "كيميائي", salary: 240 },
  { id: "explorer", icon: "🗺️", name: "مستكشف", salary: 160 },
  { id: "scholar", icon: "📚", name: "عالم", salary: 190 },
]);

const jobById = new Map(BANK_JOBS.map((j) => [j.id, j]));

/* ─────────── هدايا الويب (نفس منطق .يومي/.اسبوعي/.شهري في modules/bank/gift.js) ─────────── */
export const WEB_GIFTS = Object.freeze({
  daily: { xp: 100, cookies: 150, cooldown: 86_400_000, name: "يومي", icon: "🌅" },
  weekly: { xp: 400, cookies: 650, cooldown: 7 * 86_400_000, name: "أسبوعي", icon: "📅" },
  monthly: { xp: 1500, cookies: 2200, cooldown: 30 * 86_400_000, name: "شهري", icon: "🌙" },
});

export const DAILY_STREAK_MILESTONE_WEB = DAILY_STREAK_MILESTONE;

/** حالة الهدايا لعضو: جاهزة؟ وكم متبقٍّ على كل هدية + السلسلة اليومية. */
export function giftsState(jid, { now = Date.now() } = {}) {
  const user = global.db?.users?.[jid] || {};
  const out = { streak: Math.max(0, Math.floor(Number(user.dailyStreak || 0))), milestone: DAILY_STREAK_MILESTONE };
  for (const [type, reward] of Object.entries(WEB_GIFTS)) {
    const last = Number(user.time?.[type] || 0);
    const remaining = last && now - last < reward.cooldown ? reward.cooldown - (now - last) : 0;
    out[type] = { ready: remaining === 0, remainingMs: remaining };
  }
  return out;
}

const BANK_COMMANDS = Object.freeze([
  { cmd: "رصيدي", group: "مال", desc: "خزنة المحارب بالكامل: المون والخبرة والرتبة والحقائب." },
  { cmd: "تحويل_مون", group: "مال", desc: "تحويل مون لعضو آخر بـBank ID أو منشن." },
  { cmd: "يومي", group: "مال", desc: "المكافأة اليومية المجانية للمون." },
  { cmd: "سلسلة", group: "مال", desc: "عرض سلسلة الحضور اليومي ومكافآتها." },
  { cmd: "المتجر", group: "متجر", desc: "عرض عناصر المتجر وأسعارها." },
  { cmd: "شراء", group: "متجر", desc: "شراء عنصر من المتجر: .شراء <رقم العنصر>." },
  { cmd: "حقيبتي", group: "متجر", desc: "عرض عناصر حقيبتك." },
  { cmd: "استخدام", group: "متجر", desc: "تفعيل عنصر من الحقيبة: .استخدام <رقم>." },
  { cmd: "سرقة", group: "تحدي", desc: "محاولة سرقة نقاط عضو — قد تُخسر أو تربح، والدرع يحمي." },
  { cmd: "دووم", group: "تحدي", desc: "معركة دووم داخل الدردشة مع جوائز." },
  { cmd: "بنك", group: "مال", desc: "بطاقة بنك MUSASHI مع زر فتح الصفحة التفاعلية." },
]);

const OWNER_COMMANDS = Object.freeze([
  { cmd: "قسم المالك في صفحة البنك", desc: "إحصائيات البنك الحقيقية (الحسابات، الأرصدة، القروض، التحويلات) — متاحة لملك النسخة فقط عبر التوكن." },
]);

function bankStore() {
  global.db ??= {};
  global.db.bank ??= { accounts: {}, stats: { transfers: 0, transferred: 0 } };
  global.db.bank.accounts ??= {};
  global.db.bank.stats ??= { transfers: 0, transferred: 0 };
  return global.db.bank;
}

function todayKey(now = Date.now()) {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function cleanText(value, maxLen) {
  return String(value || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, maxLen);
}

/** اسم عرض آمن للبنك: الاسم الحقيقي أو «محارب» — لا رقم ولا جزء رقم أبداً. */
export function bankSafeName(user) {
  const raw = cleanText(user?.name || user?.pushName || user?.samurai?.displayName, 32);
  if (!raw || /^[+\d][\d\s\-()]*$/.test(raw)) return "محارب";
  return raw;
}

function webSecret() {
  // سرّ أقصر من 32 حرفًا ضعيف: يُتجاهل لصالح سرّ مؤقت (الجلسات تنتهي بإعادة التشغيل)
  if (process.env.WEB_SECRET && process.env.WEB_SECRET.length >= 32) return process.env.WEB_SECRET;
  global.__musashiEphemeralWebSecret ??= crypto.randomBytes(32).toString("hex");
  return global.__musashiEphemeralWebSecret;
}

function b64url(buf) {
  return Buffer.from(buf).toString("base64url");
}

function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

/**
 * التوكن الداخلي للمعالجات القائمة فقط — لا يُرسل للمستخدم أبدًا: البوابة
 * تبدّل التوكن المقيّد v3 به داخليًا وتمنع ظهوره في أي Location، وأي تقديم
 * خارجي له يُرفض. الحمولة مشفّرة AES-256-GCM بصيغة v2.iv.ct.tag حتى لا
 * يُقرأ الرقم/المحادثة/الاسم بفك base64 إن ظهر في سجل؛ التوكنات القديمة
 * payload.sig ما تزال تُتحقق حتى تنتهي ضمن عقد #87 (iat + سقف ساعة).
 * العمر ساعة كحد أقصى مهما طُلب (عدا توكن المانجا الدائم وحده).
 */
function webTokenKey() {
  return crypto.createHash("sha256").update(`${webSecret()}:web-token-v2`).digest();
}
export function signWebToken({ u, c, a = [], n = "", ttlMs = BANK_TOKEN_TTL_MS, now = Date.now(), manga = false }) {
  // ttlMs صريح ≤0 يعني منتهيًا فورًا — لا يُرقّى صامتًا إلى ساعة كاملة.
  // manga:true توكن رابط المانجا الدائم وحده (سطح منفصل عن أسطح البوت المالية):
  // لا سقف ساعة له، ويُرفض في كل تحقق غير مانجا (allowManga) أدناه.
  const ttl = Number.isFinite(ttlMs)
    ? (manga ? ttlMs : Math.min(ttlMs, BANK_TOKEN_TTL_MS))
    : BANK_TOKEN_TTL_MS;
  const payload = { u: String(u || ""), c: String(c || ""), iat: now, exp: now + ttl, int: 1, jti: crypto.randomBytes(9).toString("base64url") };
  if (manga) payload.m = 1;
  // أسماء بديلة للهوية الواحدة (LID مقابل رقم الهاتف) — اختيارية ولا تؤثر على التوكنات القديمة.
  if (Array.isArray(a) && a.length) payload.a = a.filter((x) => typeof x === "string" && x.includes("@")).slice(0, 6);
  const cleanName = cleanText(n, 24);
  if (cleanName) payload.n = cleanName;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", webTokenKey(), iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return `v2.${b64url(iv)}.${b64url(ct)}.${b64url(cipher.getAuthTag())}`;
}
function decryptWebToken(raw) {
  const parts = raw.split(".");
  if (parts.length !== 4 || parts[0] !== "v2") return null;
  try {
    const iv = Buffer.from(parts[1], "base64url");
    const ct = Buffer.from(parts[2], "base64url");
    const tag = Buffer.from(parts[3], "base64url");
    // ترميز قانوني فقط: آخر حرف base64url قد يحمل بتات حشو، وبدون هذا
    // الفحص يمرّ تعديل الحرف الأخير من الوسم وكأنه التوكن نفسه.
    if (iv.length !== 12 || tag.length !== 16
        || b64url(iv) !== parts[1] || b64url(ct) !== parts[2]
        || b64url(tag) !== parts[3]) return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", webTokenKey(), iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ct), decipher.final()]);
    return JSON.parse(plain.toString("utf8"));
  } catch { return null; }
}

/** التحقق من التوكن: توقيع صحيح + غير منتهي + مطابقة الرقم والمحادثة إن حُدّدا. */
export function verifyWebToken(token, { u, c, now = Date.now(), allowManga = false } = {}) {
  const raw = String(token || "");
  if (!raw || raw.length > 1024) return { ok: false, reason: "توكن غير صالح" };
  let payload;
  if (raw.startsWith("v2.")) {
    payload = decryptWebToken(raw);
    if (!payload) return { ok: false, reason: "التوقيع غير مطابق" };
  } else {
    // توكن قديم payload.sig — يُقبل حتى انتهائه، ولا يُصدر جديداً بهذه الصيغة
    const dot = raw.lastIndexOf(".");
    if (dot <= 0) return { ok: false, reason: "توكن غير صالح" };
    const body = raw.slice(0, dot);
    const sig = raw.slice(dot + 1);
    let expected;
    try {
      expected = crypto.createHmac("sha256", webSecret()).update(body).digest("base64url");
    } catch {
      return { ok: false, reason: "توكن غير صالح" };
    }
    if (!safeEqual(sig, expected)) return { ok: false, reason: "التوقيع غير مطابق" };
    try {
      payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    } catch {
      return { ok: false, reason: "توكن غير صالح" };
    }
  }
  // توكن المانجا الدائم لا يفتح أي سطح بوت: يُرفض إلا بتحقق مانجا صريح
  if (payload?.m === 1 && !allowManga) {
    return { ok: false, reason: "انتهت صلاحية هذا الرابط القديم — اطلب رابطاً جديداً من واتساب" };
  }
  // legacy بسنة (بلا iat أو بعمر > ساعة) مقطوع على أسطح البوت، والمستقبلي مرفوض.
  // سطح المانجا وحده (allowManga) يقبل رابطه الدائم القديم/الجديد كما كان.
  if (!payload || typeof payload.u !== "string" || !payload.u
    || !Number.isFinite(payload.iat) || !Number.isFinite(payload.exp)
    || payload.iat > now + 5 * 60 * 1000
    || payload.exp <= payload.iat
    || (!allowManga && payload.exp - payload.iat > BANK_TOKEN_TTL_MS + 60 * 1000)) {
    return { ok: false, reason: "انتهت صلاحية هذا الرابط القديم — اطلب رابطاً جديداً من واتساب" };
  }
  if (payload.exp <= now) {
    return { ok: false, reason: "انتهت صلاحية الجلسة، اطلب رابطاً جديداً من واتساب" };
  }
  if (u && String(payload.u || "") !== String(u)) return { ok: false, reason: "التوكن لا يخصّ هذا الحساب" };
  if (c && String(payload.c || "") !== String(c)) return { ok: false, reason: "التوكن لا يخصّ هذه المحادثة" };
  return { ok: true, payload };
}

function rateStore() {
  global.__bankWebRate ??= new Map();
  return global.__bankWebRate;
}

/** حد معدل أفعال البنك الكلاسيكي — يُصدَّر ليحسب gamesWeb التكرار/التعارض فيه أيضًا. */
export function checkBankWebRate(jid, now = Date.now()) {
  const store = rateStore();
  const entry = store.get(jid);
  if (!entry || now - entry.start > RATE_WINDOW_MS) {
    store.set(jid, { start: now, count: 1 });
    if (store.size > 5000) {
      for (const [k, v] of store) if (now - v.start > RATE_WINDOW_MS) store.delete(k);
    }
    return { allowed: true, remaining: ACTIONS_PER_WINDOW - 1 };
  }
  entry.count += 1;
  if (entry.count > ACTIONS_PER_WINDOW) return { allowed: false, remaining: 0 };
  return { allowed: true, remaining: ACTIONS_PER_WINDOW - entry.count };
}

function aiRateStore() {
  global.__bankWebAiRate ??= new Map();
  return global.__bankWebAiRate;
}

function checkAiRate(jid, now = Date.now()) {
  const store = aiRateStore();
  const entry = store.get(jid);
  if (!entry || now - entry.start > AI_WINDOW_MS) {
    store.set(jid, { start: now, count: 1 });
    return { allowed: true };
  }
  entry.count += 1;
  return { allowed: entry.count <= AI_ACTIONS_PER_WINDOW };
}

/** فتح حساب بنكي حقيقي لعضو (يُستدعى من أمر .بنك ومن أول زيارة للصفحة). */
export function ensureBankAccount(jid, { now = Date.now() } = {}) {
  let id = cleanText(jid, 64);
  const aliases = global.db?.identityAliases;
  if (aliases && typeof aliases === "object" && aliases[id]) id = aliases[id];
  if (!/^(?:\d{6,20})@s\.whatsapp\.net$/.test(id)) return null;
  // Bank ID ثابت فريد من محرك بنك المون (هجرة بلا فقد أرصدة)
  ensureMonAccount(global.db, id, { now });
  return bankStore().accounts[id];
}

/* ══════════ الوديعة بأرباح (Savings) + سجل عمليات البنك ══════════ */

/** إضافة عملية لسجل الحساب (آخر 30) — يُنفّذ داخل قفل المُستدعي أو خارج العمليات الحرجة. */
export function pushBankLog(jid, entry, { now = Date.now() } = {}) {
  const acc = ensureBankAccount(jid, { now });
  if (!acc) return;
  acc.log ??= [];
  acc.log.push({ at: now, type: String(entry?.type || "op").slice(0, 24), amount: Math.round(Number(entry?.amount) || 0), note: cleanText(entry?.note, 48) });
  if (acc.log.length > BANK_LOG_LIMIT) acc.log.splice(0, acc.log.length - BANK_LOG_LIMIT);
  global.db.touch?.();
}

export function getBankLog(jid, limit = BANK_LOG_LIMIT) {
  const bank = bankStore();
  const log = bank.accounts[jid]?.log;
  if (!Array.isArray(log)) return [];
  // خصوصية: لا JID كامل للطرف الآخر في أي عرض — Bank ID فقط كما الموحّد
  return log.slice(-limit).reverse().map((e) => {
    const { to, from, ...rest } = e || {};
    const other = to || from;
    const otherAcc = other ? bank.accounts[other] : null;
    return other
      ? { ...rest, counterpartyBankId: otherAcc?.bankId || otherAcc?.number || "" }
      : rest;
  });
}

/** ملخص أسبوعي من السجل: إجمالي دخل/مصروف آخر 7 أيام. */
export function weeklySummary(jid, { now = Date.now() } = {}) {
  const log = bankStore().accounts[jid]?.log;
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
  let income = 0;
  let expense = 0;
  for (const e of Array.isArray(log) ? log : []) {
    if (!e?.at || e.at < weekAgo) continue;
    const amount = Number(e.amount) || 0;
    if (amount >= 0) income += amount;
    else expense += Math.abs(amount);
  }
  return { income, expense };
}

/**
 * احتساب فائدة الوديعة عند أول عملية بعد مرور 24 ساعة (3% يومي) —
 * يُستدعى داخل withLock قبل أي عملية وديعة/سحب. يُرجع الفائدة المحسوبة أو 0.
 */
function accrueSavingsInterestLocked(jid, now) {
  // فائدة واحدة فقط: شرائح bankCore (لا 3% كلاسيكية موازية تخلق مراجحة/ازدواجاً)
  const before = Number(ensureBankAccount(jid, { now })?.savings || 0);
  coreAccrueSavings(global.db, jid, { now });
  const after = Number(global.db.bank.accounts[jid]?.savings || 0);
  return Math.max(0, after - before);
}

/** إيداع وديعة (من المحفظة ثم البنك) — سقف 100k. */
export async function depositSavings(jid, amount, { now = Date.now() } = {}) {
  const value = strictAmount(amount);
  if (!value) return { ok: false, error: "اكتب مبلغاً صحيحاً أكبر من صفر. مثال: *.وديعة 5000*" };
  const { locked, result } = await withLock(`bank:web:${jid}`, () => {
    const acc = ensureBankAccount(jid, { now });
    if (!acc) return { ok: false, error: "حساب بنكي غير صالح." };
    // تسوية فائدة الرصيد القديم قبل تغيّره — الإيداع الجديد لا يربح عن أيام ماضية
    accrueSavingsInterestLocked(jid, now);
    const wasZero = Number(acc.savings || 0) <= 0;
    const room = SAVINGS_CAP - Number(acc.savings || 0);
    if (room <= 0) return { ok: false, error: `🏦 وديعتك وصلت السقف (${SAVINGS_CAP.toLocaleString("en")} مون) — اسحب أولاً.` };
    const capped = Math.min(value, room);
    const user = global.db?.users?.[jid];
    if (!user) return { ok: false, error: "⚠️ تعذّر العثور على حسابك." };
    let wallet = walletOf(user);
    let bank = Number(acc.balance || 0);
    if (wallet + bank < capped) return { ok: false, error: `🪙 رصيدك لا يكفي (محفظة ${wallet} + بنك ${bank}) لإيداع *${capped}*.` };
    const fromWallet = Math.min(wallet, capped);
    const fromBank = capped - fromWallet;
    wallet -= fromWallet;
    bank -= fromBank;
    setWallet(user, wallet);
    acc.balance = bank;
    acc.savings = Number(acc.savings || 0) + capped;
    // بداية من صفر: ساعة الفائدة تبدأ الآن، لا من فترة الصفر السابقة
    if (wasZero) acc.savingsSince = now;
    acc.lastInterestAt = Number(acc.savingsSince || now);
    pushBankLog(jid, { type: "savings_deposit", amount: capped, note: "إيداع وديعة" }, { now });
    global.db.touch?.();
    return { ok: true, deposited: capped, savings: acc.savings, wallet, bank, cappedByLimit: capped < value };
  });
  if (locked) return { ok: false, error: "⏳ عملية بنكية جارية، انتظر لحظة." };
  return result;
}

/** سحب الوديعة كاملة إلى المحفظة (مع احتساب الفائدة المستحقة أولاً). */
export async function withdrawSavings(jid, { now = Date.now() } = {}) {
  const { locked, result } = await withLock(`bank:web:${jid}`, () => {
    const acc = ensureBankAccount(jid, { now });
    if (!acc) return { ok: false, error: "حساب بنكي غير صالح." };
    const interest = accrueSavingsInterestLocked(jid, now);
    const savings = Number(acc.savings || 0);
    if (savings <= 0) return { ok: false, error: "🏦 لا تملك وديعة لسحبها." };
    acc.savings = 0;
    // تصفير ساعة الفائدة مع الرصيد — إيداع لاحق لا يربح عن فترة الصفر
    acc.savingsSince = now;
    acc.lastInterestAt = now;
    global.db.users[jid] ??= {};
    setWallet(global.db.users[jid], wallet(jid) + savings);
    pushBankLog(jid, { type: "savings_withdraw", amount: savings, note: "سحب الوديعة" }, { now });
    global.db.touch?.();
    return { ok: true, withdrawn: savings, interest, wallet: walletOf(global.db.users[jid]) };
  });
  if (locked) return { ok: false, error: "⏳ عملية بنكية جارية، انتظر لحظة." };
  return result;
}

export function savingsInfo(jid, { now = Date.now() } = {}) {
  const acc = ensureBankAccount(jid, { now });
  return {
    savings: Number(acc?.savings || 0),
    cap: SAVINGS_CAP,
    rate: SAVINGS_INTEREST_RATE,
    intervalMs: SAVINGS_INTEREST_INTERVAL_MS,
    lastInterestAt: Number(acc?.lastInterestAt || acc?.savingsSince || 0),
  };
}

function wallet(jid) {
  const user = ensureUserRecord(jid);
  return user ? walletOf(user) : 0;
}

function totalAssets(jid) {
  return accountView(global.db, jid)?.netWorth ?? wallet(jid);
}

function activeLoan(jid) {
  const bank = bankStore();
  const id = bank.accounts[jid]?.loanId;
  if (!id || !Array.isArray(bank.loans?.[jid])) return null;
  return bank.loans[jid].find((l) => l.id === id && l.paid < l.total) || null;
}

/**
 * سعر اليوم المعروض = سعر الخصم عند الشراء حرفياً: مصدر واحد هو
 * getItemPrice في core/shop.js (نفس ما يستخدمه buyShopItem).
 * لا صيغة عرض موازية بعد اليوم — المعروض هو المخصوم دائماً.
 */
export function dailyPrice(item, now = Date.now()) {
  return getItemPrice(item, now);
}

export function sellPrice(item, now = Date.now()) {
  return Math.max(25, Math.round(dailyPrice(item, now) * SELL_RATIO));
}

function richList(limit = MAX_RICH_LIST, onlyJid = null) {
  const bank = bankStore();
  return Object.entries(global.db?.users || {})
    .filter(([jid]) => !onlyJid || jid === onlyJid)
    .map(([jid, user]) => {
      const acc = bank.accounts[jid] || {};
      const loan = (bank.loans?.[jid] || []).find((l) => l && (l.paid || 0) < (l.total || 0) && l.status !== "closed");
      const w = walletOf(user);
      const total = w + Number(acc.balance || 0) + Number(acc.savings || 0) + Number(acc.vault?.amount || 0)
        - (loan ? loan.total - loan.paid : 0);
      return { name: bankSafeName(user), wallet: w, bank: Number(acc.balance || 0), total, _jid: jid };
    })
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, limit)
    .map(({ _jid, ...r }) => r);
}

function rankOf(jid) {
  // كان يقارن jid مقنّعاً بالخام فلا يطابق أبداً («غير مصنّف» دائماً) — الآن حساب مباشر
  const bank = bankStore();
  const worth = (j, user) => {
    const acc = bank.accounts[j] || {};
    const loan = (bank.loans?.[j] || []).find((l) => l && (l.paid || 0) < (l.total || 0) && l.status !== "closed");
    return walletOf(user) + Number(acc.balance || 0) + Number(acc.savings || 0) + Number(acc.vault?.amount || 0)
      - (loan ? loan.total - loan.paid : 0);
  };
  const me = worth(jid, global.db?.users?.[jid] || {});
  if (me <= 0) return 0;
  let rank = 1;
  for (const [j, user] of Object.entries(global.db?.users || {})) {
    if (j !== jid && worth(j, user) > me) rank++;
  }
  return rank;
}

function jobsData() {
  const bank = bankStore();
  const byJob = new Map(BANK_JOBS.map((j) => [j.id, []]));
  for (const [jid, acc] of Object.entries(bank.accounts)) {
    if (acc.job && byJob.has(acc.job.id)) byJob.get(acc.job.id).push(jid);
  }
  return BANK_JOBS.map((j) => ({
    id: j.id,
    icon: j.icon,
    name: j.name,
    salary: j.salary,
    count: byJob.get(j.id).length,
    members: byJob.get(j.id).slice(0, 60).map((jid) => ({
      name: bankSafeName(global.db?.users?.[jid]),
    })),
  }));
}

function loansData(onlyJid = null) {
  const bank = bankStore();
  const rows = [];
  for (const [jid, loans] of Object.entries(bank.loans || {})) {
    if (onlyJid && jid !== onlyJid) continue; // قروض الآخرين لا تخرج لغير صاحبها
    for (const loan of loans) {
      if (loan.paid >= loan.total) continue;
      rows.push({
        name: bankSafeName(global.db?.users?.[jid]),
        amount: loan.principal,
        total: loan.total,
        paid: loan.paid,
      });
    }
  }
  return {
    rows: rows.slice(0, 40),
    remaining: rows.reduce((sum, l) => sum + (l.total - l.paid), 0),
    active: rows.length,
  };
}

function bankCommandsData(q) {
  const needle = cleanText(q, 48);
  const norm = needle.toLowerCase();
  return BANK_COMMANDS.filter((c) => !norm || c.cmd.includes(norm) || c.desc.includes(norm) || c.group.includes(norm));
}

function ownerStats() {
  const bank = bankStore();
  const users = global.db?.users || {};
  let walletTotal = 0;
  for (const user of Object.values(users)) walletTotal += walletOf(user);
  let depositTotal = 0;
  for (const acc of Object.values(bank.accounts)) depositTotal += Number(acc.balance || 0);
  const loans = loansData();
  return {
    accounts: Object.keys(bank.accounts).length,
    walletTotal,
    depositTotal,
    transfers: Number(bank.stats?.transfers || 0),
    transferred: Number(bank.stats?.transferred || 0),
    loansActive: loans.active,
    loansRemaining: loans.remaining,
  };
}

function statePayload(tokenPayload, { now = Date.now(), isOwner = false } = {}) {
  const jid = tokenPayload.u;
  const acc = ensureBankAccount(jid, { now });
  const user = global.db?.users?.[jid] || {};
  const rank = syncUserRank(user);
  const loan = activeLoan(jid);
  const shop = SHOP_ITEMS.map((item) => ({
    id: item.id,
    index: item.index,
    name: item.name,
    desc: item.desc,
    minLevel: item.minLevel,
    price: dailyPrice(item, now),
    sellPrice: sellPrice(item, now),
    owned: Number(user.inventory?.[item.id] || 0),
  }));
  return {
    ok: true,
    isOwner,
    client: {
      name: bankSafeName(user),
      accountNumber: acc?.bankId || acc?.number || "", bankId: acc?.bankId || acc?.number || "",
      wallet: wallet(jid),
      bank: Number(acc?.balance || 0),
      total: totalAssets(jid),
      rank: rankOf(jid),
      level: rank.level,
      xp: Number(user.xp || 0),
      job: (() => {
        const mj = listModuleJobs().find((j) => j.id === user.job);
        if (mj) return { ...mj, salaryReadyAt: Number(user.jobSalaryAt || 0) + 86400000 };
        return acc?.job ? { ...jobById.get(acc.job.id), hiredAt: acc.job.hiredAt, lastSalaryDay: acc.job.lastSalaryDay, legacy: true } : null;
      })(),
    },
    tiles: {
      richCount: richList(100_000).length,
      commandsCount: BANK_COMMANDS.length,
      jobsCount: Object.values(global.db?.users || {}).filter((u) => u?.job).length,
      loansActive: loansData().active,
    },
    stats: {
      accounts: Object.keys(bankStore().accounts).length,
      transfers: Number(bankStore().stats?.transfers || 0),
      transferred: Number(bankStore().stats?.transferred || 0),
    },
    // خصوصية: أرصدة وقروض الآخرين لصاحب الحساب فقط — الكلاسيكي يعرض
    // صف صاحب التوكن وحده (التصنيف العام مكانه /top بأسماء وقيم إجمالية).
    rich: richList(MAX_RICH_LIST, jid),
    jobs: listModuleJobs(),
    savings: savingsInfo(jid, { now }),
    log: getBankLog(jid, BANK_LOG_LIMIT),
    weekly: weeklySummary(jid, { now }),
    loans: { mine: loan, ...loansData(jid) },
    commands: bankCommandsData(),
    ownerSection: isOwner ? OWNER_COMMANDS.map((c) => ({ ...c, group: "owner" })).concat(bankCommandsData()) : null,
    ownerStats: isOwner ? ownerStats() : null,
    shop,
    gifts: giftsState(jid, { now }),
    limits: {
      depositMax: DEPOSIT_MAX,
      loanMin: LOAN_MIN,
      loanMax: LOAN_MAX,
      interest: LOAN_INTEREST_RATE,
      transferMin: TRANSFER_MIN_AMOUNT,
      transferDailyLimit: transferDailyState(global.db, jid, { now })?.limit ?? TRANSFER_DAILY_LIMIT,
      transferFee: TRANSFER_TAX_RATE,
      jobs: BANK_JOBS.map((j) => ({ id: j.id, salary: j.salary })),
    },
  };
}

function parseAmount(raw, max) {
  // صارم: [100]/سالب/كسري/كائن تُرفض ولا تتحول لمبلغ ضمنياً
  const n = strictAmount(raw);
  if (!n) return null;
  return Math.min(n, max);
}

export const BANK_ACTIONS = Object.freeze([
  "deposit", "withdraw", "hire", "salary", "loan_take", "loan_pay", "buy", "sell",
  "transfer", "gift_claim",
]);

const CLASSIC_JOB_MAP = { samurai: "guard", merchant: "merchant", farmer: "vendor", fisher: "courier", smith: "smith", alchemist: "engineer", explorer: "courier", scholar: "vendor" };

/**
 * التحويل الكلاسيكي (ضريبة 5% من المبلغ) — بنفس اقتصادياته القديمة،
 * لكن داخل قفل الحساب، وبمفتاح idempotency يُحفظ ويُفحص داخل القفل
 * (نفس المفتاح لا ينفّذ مرتين أبداً)، وبمبلغ صارم، ويُحسب في حد
 * التحويل اليومي الموحّد نفسه الذي يحسب فيه التحويل الأساسي والمجدول.
 */
export async function classicTransfer(jid, toJid, rawAmount, { now = Date.now(), idemKey = "" } = {}) {
  if (!jid || !toJid || typeof toJid !== "string") return { ok: false, error: "حدّد مستلم التحويل." };
  if (jid === toJid) return { ok: false, error: "لا يمكنك التحويل لنفسك — لم يُخصم شيء." };
  const { locked, result } = await withLock(`bank:${jid}`, () => {
    const acc = ensureBankAccount(jid, { now });
    const toAcc = ensureBankAccount(toJid, { now });
    if (!acc || !toAcc) return { ok: false, error: "حساب بنكي غير صالح." };
    if (idemKey && acc.idem?.[idemKey]?.message)
      return { ok: true, duplicate: true, amount: acc.idem[idemKey].amount || 0, message: acc.idem[idemKey].message };
    const amount = strictAmount(rawAmount);
    if (!amount || amount < TRANSFER_MIN_AMOUNT)
      return { ok: false, error: `الحد الأدنى للتحويل هو *${TRANSFER_MIN_AMOUNT}* مون، وبمبلغ صحيح.` };
    const daily = checkTransferDaily(global.db, jid, amount, { now });
    if (!daily.ok) return { ok: false, error: daily.error, code: daily.code };
    const sender = global.db.users[jid];
    const receiver = global.db.users[toJid];
    if (walletOf(sender) < amount)
      return { ok: false, error: `🪙 رصيدك غير كافٍ للتحويل (رصيدك: *${walletOf(sender)}* مون).` };
    const tax = Math.max(1, Math.round(amount * TRANSFER_TAX_RATE));
    const net = amount - tax;
    setWallet(sender, walletOf(sender) - amount);
    setWallet(receiver, walletOf(receiver) + net);
    recordTransferOut(global.db, jid, amount, { now });
    const bank = bankStore();
    bank.stats.transfers = Number(bank.stats.transfers || 0) + 1;
    bank.stats.transferred = Number(bank.stats.transferred || 0) + amount;
    acc.log ??= []; toAcc.log ??= [];
    acc.log.push({ at: now, type: "transfer", amount: -amount, fee: tax, to: toJid, note: "تحويل كلاسيكي" });
    toAcc.log.push({ at: now, type: "transfer", amount: net, from: jid, note: "تحويل كلاسيكي وارد" });
    for (const a of [acc, toAcc]) if (a.log.length > BANK_LOG_LIMIT) a.log.splice(0, a.log.length - BANK_LOG_LIMIT);
    const message = `💸 حُوِّل *${amount}* مون إلى 🪪 ${toAcc.bankId} — صافي الوصول *${net}* (ضريبة ${tax}).`;
    if (idemKey) {
      acc.idem ??= {};
      acc.idem[idemKey] = { ok: true, amount, at: now, message };
      const keys = Object.keys(acc.idem);
      if (keys.length > 80) for (const k of keys.slice(0, keys.length - 80)) delete acc.idem[k];
    }
    global.db.touch?.();
    return { ok: true, amount, tax, net, toBankId: toAcc.bankId, senderBalance: walletOf(sender), message };
  });
  if (locked) return { ok: false, error: "⏳ عملية بنكية جارية، انتظر لحظة." };
  return result;
}

export async function runClassicBankAction(jid, action, body, { now = Date.now() } = {}) {
  const acc = ensureBankAccount(jid, { now });
  if (!acc) return { ok: false, error: "حساب بنكي غير صالح." };
  const idemRaw = typeof body?.idemKey === "string" ? body.idemKey.slice(0, 80) : "";
  const idemKey = idemRaw ? `classic:${action}:${idemRaw}` : "";
  if (idemKey && acc.idem?.[idemKey]?.message) {
    return { ok: true, duplicate: true, message: acc.idem[idemKey].message };
  }
  const finish = (res) => {
    if (idemKey && res?.ok) {
      acc.idem ??= {};
      acc.idem[idemKey] = { ok: true, amount: Number(res.amount) || 0, at: now, message: res.message || "تمت العملية بنجاح" };
      global.db.touch?.();
    }
    return res;
  };

  if (action === "savings_deposit" || action === "savings_withdraw") {
    // معالجة مركزية عبر دوال الوديعة المشتركة (نفس منطق المحادثة حرفياً)
    if (action === "savings_deposit") return finish(await depositSavings(jid, parseAmount(body?.amount, SAVINGS_CAP), { now }));
    return finish(await withdrawSavings(jid, { now }));
  }

  if (action === "deposit" || action === "withdraw") {
    const amount = parseAmount(body?.amount, DEPOSIT_MAX);
    if (!amount) return { ok: false, error: `اكتب مبلغاً صحيحاً أكبر من صفر بالمُون.` };
    const { locked, result } = await withLock(`bank:${jid}`, () => {
      const fn = action === "deposit" ? coreDeposit : coreWithdraw;
      return fn(global.db, jid, amount, { now, idemKey: idemKey || undefined });
    });
    if (locked) return { ok: false, error: "⏳ عملية بنكية جارية، انتظر لحظة." };
    if (!result.ok) return result;
    return finish({ ...result, bank: Number(ensureBankAccount(jid, { now })?.balance || 0) });
  }

  if (action === "hire") {
    const rawId = cleanText(body?.jobId, 24);
    const selector = CLASSIC_JOB_MAP[rawId] || rawId;
    const res = await applyJob(jid, selector, { now });
    if (!res.ok) return res;
    acc.job = null; // لا نظام وظائف كلاسيكي موازٍ بعد اليوم
    return finish({ ok: true, job: res.job, message: `تم تعيينك: ${res.job.icon} ${res.job.name} — راتب يومي ${res.job.salary} مون.` });
  }

  if (action === "resign") {
    const { locked, result } = await withLock(`bank:web:${jid}`, () => {
      const account = ensureBankAccount(jid, { now });
      const user = global.db?.users?.[jid] || {};
      if (!account.job && !user.job) return { ok: false, error: "لا تملك وظيفة." };
      account.job = null;
      delete user.job;
      global.db.touch?.();
      return { ok: true, message: "تركت وظيفتك — اختر أخرى متى شئت." };
    });
    if (locked) return { ok: false, error: "⏳ عملية جارية، انتظر لحظة." };
    return result;
  }

  if (action === "salary") {
    if (global.db?.users?.[jid]?.job) {
      const res = await claimSalary(jid, { now });
      if (!res.ok) return res;
      pushBankLog(jid, { type: "salary", amount: Number(res.grant?.cookiesAdded) || 0, note: `راتب ${res.job.name}` }, { now });
      return finish({ ok: true, message: `💼 راتب ${res.job.name}: +${res.grant.cookiesAdded} مون إلى محفظتك.`, wallet: wallet(jid) });
    }
    const { locked, result } = await withLock(`bank:web:${jid}`, () => {
      const account = ensureBankAccount(jid, { now });
      const job = jobById.get(account.job?.id);
      if (!job) return { ok: false, error: "لا تملك وظيفة لاستلام راتب." };
      const day = todayKey(now);
      if (account.job.lastSalaryDay === day) return { ok: false, error: "استلمت راتب اليوم بالفعل — عد غداً." };
      account.job.lastSalaryDay = day;
      account.balance = Number(account.balance || 0) + job.salary;
      pushBankLog(jid, { type: "salary", amount: job.salary, note: `راتب ${job.name}` }, { now });
      global.db.touch?.();
      return { ok: true, message: `🏦 أُودع راتب *${job.salary}* مون في حسابك البنكي.`, bank: Number(account.balance || 0) };
    });
    if (locked) return { ok: false, error: "⏳ عملية جارية، انتظر لحظة." };
    return finish(result);
  }

  if (action === "loan_take") {
    const amount = parseAmount(body?.amount, 100000);
    if (!amount || amount < LOAN_MIN) return { ok: false, error: `الحد الأدنى للقرض *${LOAN_MIN}* مون.` };
    const { locked, result } = await withLock(`bank:${jid}`, () =>
      coreTakeLoan(global.db, jid, amount, strictAmount(body?.days) || 14, { now, idemKey: idemKey || undefined }));
    if (locked) return { ok: false, error: "⏳ عملية بنكية جارية، انتظر لحظة." };
    return finish(result);
  }

  if (action === "loan_pay") {
    const amount = body?.amount === undefined || body?.amount === null || body?.amount === ""
      ? "الكل" : parseAmount(body?.amount, 1000000);
    if (!amount) return { ok: false, error: "اكتب مبلغ السداد بالمُون أو اتركه فارغاً لسداد الكل." };
    const { locked, result } = await withLock(`bank:${jid}`, () =>
      coreRepayLoan(global.db, jid, amount, { now, idemKey: idemKey || undefined }));
    if (locked) return { ok: false, error: "⏳ عملية بنكية جارية، انتظر لحظة." };
    return finish(result);
  }

  if (action === "buy") {
    if (typeof body?.itemId !== "string" && typeof body?.itemId !== "number") return { ok: false, error: "عنصر غير معروف." };
    const res = await buyShopItem(jid, cleanText(body.itemId, 48));
    return finish(res.ok ? { ok: true, message: `🛒 تم شراء *${res.item.name}* — المتبقي: *${res.remainingCookies}* مون.` } : res);
  }

  if (action === "sell") {
    if (typeof body?.itemId !== "string") return { ok: false, error: "عنصر غير معروف." };
    const itemId = cleanText(body.itemId, 48);
    const tpl = SHOP_ITEMS.find((i) => i.id === itemId);
    if (!tpl) return { ok: false, error: "عنصر غير معروف." };
    const { locked, result } = await withLock(`bank:web:${jid}`, () => {
      const user = global.db?.users?.[jid];
      const owned = Number(user?.inventory?.[itemId] || 0);
      if (owned <= 0) return { ok: false, error: "لا تملك هذا العنصر لتبيعه." };
      const gain = sellPrice(tpl, now);
      user.inventory[itemId] = owned - 1;
      setWallet(user, wallet(jid) + gain);
      global.db.touch?.();
      return { ok: true, message: `💰 بِعت *${tpl.name}* بـ *${gain}* مون.` };
    });
    if (locked) return { ok: false, error: "⏳ عملية جارية، انتظر لحظة." };
    return finish(result);
  }

  if (action === "transfer") {
    if (typeof body?.to !== "string") return { ok: false, error: "حدّد مستلم التحويل بـBank ID أو رقمه." };
    const target = resolveBankTarget(global.db, cleanText(body.to, 32));
    if (!target.ok) return { ok: false, error: target.error };
    if (target.jid === jid) return { ok: false, error: "لا يمكنك التحويل لنفسك — لم يُخصم شيء." };
    // idempotency + حد موحّد + مبلغ صارم داخل classicTransfer وتحت القفل،
    // وfinish يحفظ النتيجة بالمفتاح نفسه فلا تنفيذ ثانٍ بنفس المفتاح.
    const res = await classicTransfer(jid, target.jid, body?.amount, { now, idemKey });
    return finish(res);
  }

  if (action === "gift_claim") {
    const type = cleanText(body?.type, 12);
    const reward = WEB_GIFTS[type];
    if (!reward) return { ok: false, error: "هدية غير معروفة." };
    const { locked, result } = await withLock(`gift:${type}:${jid}`, () => {
      const user = ensureUserRecord(jid);
      if (!user) return { ok: false, error: "❌ تعذَّر تحديد حسابك" };
      user.time ??= {};
      const lastClaim = Number(user.time[type] || 0);
      if (lastClaim && (now - lastClaim) < reward.cooldown) {
        const remainingMs = reward.cooldown - (now - lastClaim);
        const hours = Math.floor(remainingMs / 3600000);
        const minutes = Math.floor((remainingMs % 3600000) / 60000);
        return { ok: false, error: `❌ انتظر ${hours > 0 ? `${hours} ساعة و` : ""}${minutes} دقيقة لاستلام هدية ${reward.name}` };
      }
      let streak = user.dailyStreak || 0;
      let bonus = { xp: 0, cookies: 0 };
      if (type === "daily") {
        streak = nextDailyStreak(lastClaim, streak, now);
        bonus = dailyStreakBonus(streak);
        user.dailyStreak = streak;
      }
      user.time[type] = now;
      const grant = grantReward(jid, {
        xp: reward.xp + bonus.xp,
        cookies: reward.cookies + bonus.cookies,
        source: `gift:${type}`,
        bypassCap: true,
        bypassCookieCap: true,
        eventId: `gift:${type}:${jid}:${now}`,
        now,
      });
      pushBankLog(jid, { type: "gift", amount: Number(grant.cookiesAdded) || 0, note: `هدية ${reward.name}` }, { now });
      global.db.touch?.();
      return { ok: true, type, streak, grant };
    });
    if (locked) return { ok: false, error: "⏳ جاري تسليم هديتك، انتظر لحظة." };
    if (!result.ok) return result;
    const suffix = type === "daily" ? ` — سلسلتك: ${result.streak} يوم` : "";
    return finish({ ok: true, message: `🎁 هدية ${reward.name}: +${result.grant.xpAdded} نقطة خبرة و +${result.grant.cookiesAdded} مون${suffix}.` });
  }

  return { ok: false, error: "عملية غير معروفة." };
}

function sendJson(res, status, payload) {
  const out = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(out);
}

async function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 32 * 1024) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/** نقطة دخول طلبات /api/bank/* — تتحقق من التوكن في كل طلب. */
export async function handleBankWebRequest(req, res, url, { rateAlreadyCounted = false } = {}) {
  const token = url.searchParams.get("token") || "";
  let tokenCheck = verifyWebToken(token);
  let payload = null;
  if (req.method === "POST") {
    let body;
    try {
      body = JSON.parse((await readBody(req)) || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "JSON غير صالح" });
    }
    tokenCheck = verifyWebToken(String(body?.token || ""));
    payload = body;
  }
  if (!tokenCheck.ok) return sendJson(res, 401, { ok: false, error: tokenCheck.reason });

  const jid = tokenCheck.payload.u;
  const ownerJid = (() => {
    try {
      return isInstanceOwner(jid, {}) ? jid : null;
    } catch {
      return null;
    }
  })();

  if (req.method === "GET") {
    return sendJson(res, 200, statePayload(tokenCheck.payload, { isOwner: Boolean(ownerJid) }));
  }

  const action = cleanText(payload?.action, 24);
  if (action === "owner_stats") {
    if (!ownerJid) return sendJson(res, 403, { ok: false, error: "هذا القسم لملك النسخة فقط." });
    return sendJson(res, 200, { ok: true, stats: ownerStats() });
  }

  if (action === "ai_ask") {
    const ai = checkAiRate(jid);
    if (!ai.allowed) return sendJson(res, 429, { ok: false, error: "أسئلة كثيرة — انتظر قليلاً قبل سؤال جديد." });
    const history = sanitizeAiHistory(payload?.history);
    const out = await askWebAssistant({ domain: "bank", question: payload?.question, history });
    return sendJson(res, out.ok ? 200 : 400, out);
  }

  if (!rateAlreadyCounted) {
    const rate = checkBankWebRate(jid);
    if (!rate.allowed) return sendJson(res, 429, { ok: false, error: "عدد كبير من العمليات — انتظر دقيقة." });
  }
  const result = await runClassicBankAction(jid, action, payload || {}, {});
  return sendJson(res, result.ok ? 200 : 400, result);
}


function isPrivateHost(host) {
  const h = String(host || "").toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local")
      || h.endsWith(".internal")) return true;
  return isIP(h) ? isPrivateIp(h) : false;
}
let warnedNoPublicBase = false;

/**
 * العنوان العام HTTPS لخدمة البنك والألعاب — من GAMES_URL أو PUBLIC_WEB_URL.
 * يُرفض أي عنوان غير HTTPS أو عنوان داخلي/خاص (IP شبكة محلية مثل 172.18.x.x)
 * حتى لا تظهر للمستخدم روابط لا تصل إليها أجهزته. عند غياب عنوان صالح تُعاد null
 * وتتخلّى المواضع المستدعية عن الزر والرابط النصي معاً بدل تسريب رابط داخلي.
 */
export function publicWebBase() {
  const raw = String(process.env.GAMES_URL || process.env.PUBLIC_WEB_URL || "").trim().replace(/\/+$/, "");
  if (!raw) {
    if (!warnedNoPublicBase) {
      warnedNoPublicBase = true;
      console.warn("[web] GAMES_URL غير مضبوط — أزرار البنك والألعاب معطّلة حتى ضبط عنوان HTTPS عام (مثل Cloudflare Tunnel).\n");
    }
    return null;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" || isPrivateHost(parsed.hostname)) {
      if (!warnedNoPublicBase) {
        warnedNoPublicBase = true;
        console.warn(`[web] GAMES_URL يجب أن يكون عنوان HTTPS عاماً بشهادة صالحة — تم تجاهل القيمة غير الصالحة.`);
      }
      return null;
    }
    return raw;
  } catch {
    return null;
  }
}

/** رابط بنك MUSASHI مقيّد بنطاق bank وساعة واحدة و?t= فقط — لا رقم/اسم/محادثة. */
export function bankLink(chatId, sender, pushName = "") {
  return scopedWebLink(publicWebBase(), "/bank", { u: sender, c: chatId, scope: "bank" });
}

export function clearBankWebState() {
  clearBankLocks();
  rateStore().clear();
  aiRateStore().clear();
}
