/**
 * 🔴 MUSASHI BOT · lib/bankWeb.js
 * بنك MUSASHI — الواجهة الخلفية لصفحة البنك داخل متصفح واتساب الداخلي.
 * - توكن موقّع HMAC-SHA256 يحمل {u, c, exp} ولا يثق بأي رقم قادم من الرابط.
 * - كل عملية قراءة/تغيير تتحقق من التوكن أولاً (توقيع + انتهاء + مطابقة الرقم والمحادثة).
 * - عمليات تغيير الرصيد تُنفَّذ على السيرفر فقط داخل withLock مع حدود مبالغ ومعدل طلبات.
 * - البيانات كلها من UltraDB الحقيقي (db.users.cookies، db.bank) — لا أرقام وهمية.
 */
import crypto from "node:crypto";
import { withLock, clearAllLocks as clearBankLocks } from "../core/locks.js";
import { ensureUserRecord, syncUserRank, grantReward } from "../core/samurai.js";
import { SHOP_ITEMS, buyShopItem, transferCookies, TRANSFER_MIN_AMOUNT, TRANSFER_DAILY_LIMIT, TRANSFER_TAX_RATE } from "../core/shop.js";
import { nextDailyStreak, dailyStreakBonus, DAILY_STREAK_MILESTONE } from "../core/streak.js";
import { isInstanceOwner } from "../core/config.js";
import { maskJid, displayJid } from "../core/privacy.js";
import { askWebAssistant, sanitizeHistory as sanitizeAiHistory } from "./webAssistant.js";
import { ensureAccount as ensureMonAccount, resolveBankTarget } from "./bank/bankCore.js";

// روابط مفتوحة طويلة الأمد (سنة كاملة) — بطلب المالك: لا تنتهي صلاحيتها عملياً
export const BANK_TOKEN_TTL_MS = 365 * 24 * 60 * 60 * 1000;
export const GAMES_TOKEN_TTL_MS = 365 * 24 * 60 * 60 * 1000;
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
  { id: "merchant", icon: "🛒", name: "تاجر كوكيز", salary: 180 },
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
  { cmd: "رصيدي", group: "مال", desc: "خزنة المحارب بالكامل: الكوكيز والخبرة والرتبة والحقائب." },
  { cmd: "تحويل_كوكيز", group: "مال", desc: "تحويل كوكيز لعضو آخر مع ضريبة 5% وحد يومي 5000." },
  { cmd: "يومي", group: "مال", desc: "المكافأة اليومية المجانية للكوكيز." },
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

function webSecret() {
  if (process.env.WEB_SECRET && process.env.WEB_SECRET.length >= 8) return process.env.WEB_SECRET;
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

/** توقيع توكن بنك/ألعاب: payload.sig — يتحقق منه السيرفر في كل طلب. */
export function signWebToken({ u, c, a = [], ttlMs = BANK_TOKEN_TTL_MS, now = Date.now() }) {
  const payload = { u: String(u || ""), c: String(c || ""), exp: now + ttlMs };
  // أسماء بديلة للهوية الواحدة (LID مقابل رقم الهاتف) — اختيارية ولا تؤثر على التوكنات القديمة.
  if (Array.isArray(a) && a.length) payload.a = a.filter((x) => typeof x === "string" && x.includes("@")).slice(0, 6);
  const body = b64url(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", webSecret()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

/** التحقق من التوكن: توقيع صحيح + غير منتهي + مطابقة الرقم والمحادثة إن حُدّدا. */
export function verifyWebToken(token, { u, c, now = Date.now() } = {}) {
  const raw = String(token || "");
  const dot = raw.lastIndexOf(".");
  if (dot <= 0 || raw.length > 1024) return { ok: false, reason: "توكن غير صالح" };
  const body = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  let expected;
  try {
    expected = crypto.createHmac("sha256", webSecret()).update(body).digest("base64url");
  } catch {
    return { ok: false, reason: "توكن غير صالح" };
  }
  if (!safeEqual(sig, expected)) return { ok: false, reason: "التوقيع غير مطابق" };
  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "توكن غير صالح" };
  }
  if (!payload || typeof payload.exp !== "number" || payload.exp < now) {
    return { ok: false, reason: "انتهت صلاحية الجلسة، اطلب رابطاً جديداً" };
  }
  if (u && String(payload.u || "") !== String(u)) return { ok: false, reason: "التوكن لا يخصّ هذا الحساب" };
  if (c && String(payload.c || "") !== String(c)) return { ok: false, reason: "التوكن لا يخصّ هذه المحادثة" };
  return { ok: true, payload };
}

function rateStore() {
  global.__bankWebRate ??= new Map();
  return global.__bankWebRate;
}

function checkRate(jid, now = Date.now()) {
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
  const id = cleanText(jid, 64);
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
  const log = bankStore().accounts[jid]?.log;
  if (!Array.isArray(log)) return [];
  return log.slice(-limit).reverse();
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
  const acc = ensureBankAccount(jid, { now });
  if (!acc) return 0;
  const savings = Number(acc.savings || 0);
  if (savings <= 0) {
    if (!acc.lastInterestAt) acc.lastInterestAt = now;
    return 0;
  }
  const last = Number(acc.lastInterestAt || 0);
  if (!last || now - last < SAVINGS_INTEREST_INTERVAL_MS) return 0;
  const interest = Math.floor(savings * SAVINGS_INTEREST_RATE);
  if (interest <= 0) {
    acc.lastInterestAt = now;
    return 0;
  }
  acc.savings = Math.min(SAVINGS_CAP, savings + interest);
  acc.lastInterestAt = now;
  pushBankLog(jid, { type: "interest", amount: interest, note: "فائدة وديعة يومية 3%" }, { now });
  global.db.touch?.();
  return interest;
}

/** إيداع وديعة (من المحفظة ثم البنك) — سقف 100k. */
export async function depositSavings(jid, amount, { now = Date.now() } = {}) {
  const value = Math.floor(Number(amount));
  if (!Number.isFinite(value) || value <= 0) return { ok: false, error: "اكتب مبلغاً صحيحاً أكبر من صفر. مثال: *.وديعة 5000*" };
  const { locked, result } = await withLock(`bank:web:${jid}`, () => {
    const acc = ensureBankAccount(jid, { now });
    if (!acc) return { ok: false, error: "حساب بنكي غير صالح." };
    accrueSavingsInterestLocked(jid, now);
    const room = SAVINGS_CAP - Number(acc.savings || 0);
    if (room <= 0) return { ok: false, error: `🏦 وديعتك وصلت السقف (${SAVINGS_CAP.toLocaleString("ar-EG")} كوكيز) — اسحب أولاً.` };
    const capped = Math.min(value, room);
    const user = global.db?.users?.[jid];
    if (!user) return { ok: false, error: "⚠️ تعذّر العثور على حسابك." };
    let wallet = Number(user.cookies || 0);
    let bank = Number(acc.balance || 0);
    if (wallet + bank < capped) return { ok: false, error: `🍪 رصيدك لا يكفي (محفظة ${wallet} + بنك ${bank}) لإيداع *${capped}*.` };
    const fromWallet = Math.min(wallet, capped);
    const fromBank = capped - fromWallet;
    wallet -= fromWallet;
    bank -= fromBank;
    user.cookies = wallet;
    acc.balance = bank;
    acc.savings = Number(acc.savings || 0) + capped;
    if (!acc.lastInterestAt) acc.lastInterestAt = now;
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
    global.db.users[jid] ??= {};
    global.db.users[jid].cookies = wallet(jid) + savings;
    pushBankLog(jid, { type: "savings_withdraw", amount: savings, note: "سحب الوديعة" }, { now });
    global.db.touch?.();
    return { ok: true, withdrawn: savings, interest, wallet: Number(global.db.users[jid].cookies || 0) };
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
    lastInterestAt: Number(acc?.lastInterestAt || 0),
  };
}

function wallet(jid) {
  const user = ensureUserRecord(jid);
  return user ? Number(user.cookies || 0) : 0;
}

function totalAssets(jid) {
  const acc = bankStore().accounts[jid];
  return wallet(jid) + Number(acc?.balance || 0);
}

function activeLoan(jid) {
  const bank = bankStore();
  const id = bank.accounts[jid]?.loanId;
  if (!id || !Array.isArray(bank.loans?.[jid])) return null;
  return bank.loans[jid].find((l) => l.id === id && l.paid < l.total) || null;
}

/** أسعار اليوم: تذبذب يومي حتمي حسب التاريخ (نفس الأسعار للجميع، بلا عشوائية). */
export function dailyPrice(item, now = Date.now()) {
  const day = todayKey(now);
  const digest = crypto.createHash("sha256").update(`${day}:${item.id}`).digest();
  const swing = (digest[0] % 41) - 20;
  return Math.max(50, Math.round(item.price * (100 + swing) / 100));
}

export function sellPrice(item, now = Date.now()) {
  return Math.max(25, Math.round(dailyPrice(item, now) * SELL_RATIO));
}

function richList(limit = MAX_RICH_LIST) {
  const bank = bankStore();
  const rows = Object.entries(global.db?.users || {})
    .map(([jid, user]) => ({
      jid: maskJid(jid),
      name: displayJid(jid, cleanText(user.name, 32)),
      cookies: Number(user.cookies || 0),
      bank: Number(bank.accounts[jid]?.balance || 0),
    }))
    .map((r) => ({ ...r, total: r.cookies + r.bank }))
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, limit);
  return rows;
}

function rankOf(jid) {
  const rows = richList(100_000);
  const idx = rows.findIndex((r) => r.jid === jid);
  return idx >= 0 ? idx + 1 : 0;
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
      jid: maskJid(jid),
      name: displayJid(jid, cleanText(global.db?.users?.[jid]?.name, 32)),
    })),
  }));
}

function loansData() {
  const bank = bankStore();
  const rows = [];
  for (const [jid, loans] of Object.entries(bank.loans || {})) {
    for (const loan of loans) {
      if (loan.paid >= loan.total) continue;
      rows.push({
        jid: maskJid(jid),
        name: displayJid(jid, cleanText(global.db?.users?.[jid]?.name, 32)),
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
  for (const user of Object.values(users)) walletTotal += Number(user.cookies || 0);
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
      jid: maskJid(jid),
      name: displayJid(jid, cleanText(user.name, 32)),
      accountNumber: acc?.bankId || acc?.number || "", bankId: acc?.bankId || acc?.number || "",
      wallet: wallet(jid),
      bank: Number(acc?.balance || 0),
      total: totalAssets(jid),
      rank: rankOf(jid),
      level: rank.level,
      xp: Number(user.xp || 0),
      job: acc?.job ? { ...jobById.get(acc.job.id), hiredAt: acc.job.hiredAt, lastSalaryDay: acc.job.lastSalaryDay } : null,
    },
    tiles: {
      richCount: richList(100_000).length,
      commandsCount: BANK_COMMANDS.length,
      jobsCount: jobsData().reduce((sum, j) => sum + j.count, 0),
      loansActive: loansData().active,
    },
    stats: {
      accounts: Object.keys(bankStore().accounts).length,
      transfers: Number(bankStore().stats?.transfers || 0),
      transferred: Number(bankStore().stats?.transferred || 0),
    },
    rich: richList(),
    jobs: jobsData(),
    savings: savingsInfo(jid, { now }),
    log: getBankLog(jid, BANK_LOG_LIMIT),
    weekly: weeklySummary(jid, { now }),
    loans: { mine: loan, ...loansData() },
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
      transferDailyLimit: TRANSFER_DAILY_LIMIT,
      transferFee: TRANSFER_TAX_RATE,
      jobs: BANK_JOBS.map((j) => ({ id: j.id, salary: j.salary })),
    },
  };
}

function parseAmount(raw, max) {
  const ascii = String(raw ?? "").replace(/[\u0660-\u0669]/g, (d) => String("\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669".indexOf(d)));
  const n = Math.floor(Number(ascii));
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(n, max);
}

export const BANK_ACTIONS = Object.freeze([
  "deposit", "withdraw", "hire", "salary", "loan_take", "loan_pay", "buy", "sell",
  "transfer", "gift_claim",
]);

async function runAction(jid, action, body, { now = Date.now() } = {}) {
  const acc = ensureBankAccount(jid, { now });
  if (!acc) return { ok: false, error: "حساب بنكي غير صالح." };

  if (action === "savings_deposit" || action === "savings_withdraw") {
    // معالجة مركزية عبر دوال الوديعة المشتركة (نفس منطق المحادثة حرفياً)
    if (action === "savings_deposit") return depositSavings(jid, parseAmount(body?.amount, SAVINGS_CAP), { now });
    return withdrawSavings(jid, { now });
  }

  if (action === "deposit" || action === "withdraw") {
    const amount = parseAmount(body?.amount, DEPOSIT_MAX);
    if (!amount) return { ok: false, error: `اكتب مبلغاً صحيحاً بين 1 و ${DEPOSIT_MAX} كوكيز.` };
    const { locked, result } = await withLock(`bank:web:${jid}`, () => {
      const account = ensureBankAccount(jid, { now });
      const have = wallet(jid);
      if (action === "deposit") {
        if (have < amount) return { ok: false, error: `🍪 محفظتك لا تكفي. رصيد المحفظة: *${have}* كوكيز.` };
        global.db.users[jid].cookies = have - amount;
        account.balance = Number(account.balance || 0) + amount;
        pushBankLog(jid, { type: "deposit", amount, note: "إيداع في البنك" }, { now });
      } else {
        if (Number(account.balance || 0) < amount) return { ok: false, error: `🏦 رصيد البنك لا يكفي. رصيد البنك: *${account.balance}* كوكيز.` };
        account.balance -= amount;
        global.db.users[jid].cookies = have + amount;
        pushBankLog(jid, { type: "withdraw", amount: -amount, note: "سحب من البنك" }, { now });
      }
      global.db.touch?.();
      return { ok: true, wallet: Number(global.db.users[jid].cookies || 0), bank: Number(account.balance || 0) };
    });
    if (locked) return { ok: false, error: "⏳ عملية بنكية جارية، انتظر لحظة." };
    return result;
  }

  if (action === "hire") {
    const job = jobById.get(cleanText(body?.jobId, 24));
    if (!job) return { ok: false, error: "وظيفة غير معروفة." };
    const { locked, result } = await withLock(`bank:web:${jid}`, () => {
      const account = ensureBankAccount(jid, { now });
      if (account.job) {
        const current = jobById.get(account.job.id);
        return { ok: false, error: `لديك وظيفة بالفعل: ${current.icon} ${current.name}. اتركها أولاً عبر صفحة الوظائف.` };
      }
      account.job = { id: job.id, hiredAt: now, lastSalaryDay: "" };
      global.db.touch?.();
      return { ok: true, message: `تم تعيينك: ${job.icon} ${job.name} — راتب يومي ${job.salary} كوكيز.` };
    });
    if (locked) return { ok: false, error: "⏳ عملية جارية، انتظر لحظة." };
    return result;
  }

  if (action === "resign") {
    const { locked, result } = await withLock(`bank:web:${jid}`, () => {
      const account = ensureBankAccount(jid, { now });
      if (!account.job) return { ok: false, error: "لا تملك وظيفة." };
      account.job = null;
      global.db.touch?.();
      return { ok: true, message: "تمت إقالتك من الوظيفة." };
    });
    if (locked) return { ok: false, error: "⏳ عملية جارية، انتظر لحظة." };
    return result;
  }

  if (action === "salary") {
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
      return { ok: true, message: `🏦 أُودع راتب *${job.salary}* كوكيز في حسابك البنكي.`, bank: Number(account.balance || 0) };
    });
    if (locked) return { ok: false, error: "⏳ عملية جارية، انتظر لحظة." };
    return result;
  }

  if (action === "loan_take") {
    const amount = parseAmount(body?.amount, LOAN_MAX);
    if (!amount || amount < LOAN_MIN) return { ok: false, error: `مبلغ القرض بين *${LOAN_MIN}* و *${LOAN_MAX}* كوكيز.` };
    const { locked, result } = await withLock(`bank:web:${jid}`, () => {
      const account = ensureBankAccount(jid, { now });
      if (activeLoan(jid)) return { ok: false, error: "لديك قرض نشط بالفعل — سدّده أولاً." };
      const total = Math.round(amount * (1 + LOAN_INTEREST_RATE));
      bankStore().loans ??= {};
      bankStore().loans[jid] ??= [];
      const loan = { id: `L${now.toString(36)}${Math.floor(Math.random() * 1e4)}`, principal: amount, total, paid: 0, takenAt: now };
      bankStore().loans[jid].push(loan);
      account.loanId = loan.id;
      global.db.users[jid] ??= {};
      global.db.users[jid].cookies = wallet(jid) + amount;
      pushBankLog(jid, { type: "loan", amount, note: `صرف قرض (تسديد ${total})` }, { now });
      global.db.touch?.();
      return { ok: true, message: `💳 صُرف قرض *${amount}* كوكيز — تسدد *${total}* كوكيز (فائدة 10%).` };
    });
    if (locked) return { ok: false, error: "⏳ عملية جارية، انتظر لحظة." };
    return result;
  }

  if (action === "loan_pay") {
    const { locked, result } = await withLock(`bank:web:${jid}`, () => {
      const loan = activeLoan(jid);
      if (!loan) return { ok: false, error: "لا يوجد قرض نشط." };
      const maxPay = loan.total - loan.paid;
      const amount = parseAmount(body?.amount, maxPay) || maxPay;
      if (!amount) return { ok: false, error: `المتبقي على القرض: *${maxPay}* كوكيز.` };
      const have = wallet(jid);
      if (have < amount) return { ok: false, error: `🍪 محفظتك لا تكفي للسداد. المتاح: *${have}* كوكيز.` };
      global.db.users[jid].cookies = have - amount;
      loan.paid += amount;
      const cleared = loan.paid >= loan.total;
      if (cleared) {
        const account = ensureBankAccount(jid, { now });
        account.loanId = null;
      }
      pushBankLog(jid, { type: "loan_pay", amount: -amount, note: cleared ? "سداد القرض كاملاً" : "قسط سداد قرض" }, { now });
      global.db.touch?.();
      return { ok: true, message: cleared ? "✅ سدّدت القرض بالكامل!" : `تم السداد: ${loan.paid}/${loan.total} كوكيز.` };
    });
    if (locked) return { ok: false, error: "⏳ عملية جارية، انتظر لحظة." };
    return result;
  }

  if (action === "buy") {
    const res = await buyShopItem(jid, cleanText(body?.itemId, 48));
    return res.ok ? { ok: true, message: `🛒 تم شراء *${res.item.name}* — المتبقي: *${res.remainingCookies}* كوكيز.` } : res;
  }

  if (action === "sell") {
    const itemId = cleanText(body?.itemId, 48);
    const tpl = SHOP_ITEMS.find((i) => i.id === itemId);
    if (!tpl) return { ok: false, error: "عنصر غير معروف." };
    const { locked, result } = await withLock(`bank:web:${jid}`, () => {
      const user = global.db?.users?.[jid];
      const owned = Number(user?.inventory?.[itemId] || 0);
      if (owned <= 0) return { ok: false, error: "لا تملك هذا العنصر لتبيعه." };
      const gain = sellPrice(tpl, now);
      user.inventory[itemId] = owned - 1;
      user.cookies = wallet(jid) + gain;
      global.db.touch?.();
      return { ok: true, message: `💰 بِعت *${tpl.name}* بـ *${gain}* كوكيز.` };
    });
    if (locked) return { ok: false, error: "⏳ عملية جارية، انتظر لحظة." };
    return result;
  }

  if (action === "transfer") {
    const target = resolveBankTarget(global.db, cleanText(body?.to, 32));
    if (!target.ok) return { ok: false, error: target.error };
    if (target.jid === jid) return { ok: false, error: "لا يمكنك التحويل لنفسك — لم يُخصم شيء." };
    const res = await transferCookies(jid, target.jid, body?.amount, { now });
    if (res.ok) {
      const toBankId = ensureBankAccount(target.jid, { now })?.bankId || target.bankId || "—";
      pushBankLog(jid, { type: "transfer", amount: -Number(res.amount), note: `تحويل إلى ${toBankId}` }, { now });
      global.db.touch?.();
      return { ok: true, message: `💸 حُوِّل *${res.amount}* كوكيز إلى 🪪 ${toBankId} — صافي الوصول *${res.net}* (ضريبة ${res.tax}).` };
    }
    return res;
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
    return { ok: true, message: `🎁 هدية ${reward.name}: +${result.grant.xpAdded} نقطة خبرة و +${result.grant.cookiesAdded} كوكيز${suffix}.` };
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
export async function handleBankWebRequest(req, res, url) {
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

  const rate = checkRate(jid);
  if (!rate.allowed) return sendJson(res, 429, { ok: false, error: "عدد كبير من العمليات — انتظر دقيقة." });
  const result = await runAction(jid, action, payload || {}, {});
  return sendJson(res, result.ok ? 200 : 400, result);
}


function isPrivateHost(host) {
  const h = String(host || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h === "::1" || h === "0.0.0.0") return true;
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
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

/** رابط بنك MUSASHI موقّع — يُفتح داخل متصفح واتساب الداخلي، أو null إذا لم يُضبط عنوان HTTPS عام. */
export function bankLink(chatId, sender, pushName = "") {
  const base = publicWebBase();
  if (!base) return null;
  const token = signWebToken({ u: sender, c: chatId });
  const params = new URLSearchParams({ c: String(chatId || ""), u: String(sender || ""), n: String(pushName || ""), t: token });
  return `${base}/bank?${params.toString()}`;
}

export function clearBankWebState() {
  clearBankLocks();
  rateStore().clear();
  aiRateStore().clear();
}
