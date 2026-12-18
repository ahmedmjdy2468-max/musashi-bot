/**
 * 🪙 MUSASHI BOT · lib/economy/currency.js
 * العملة الرسمية: «المون» (文) — بديل الكوكيز 🍪.
 *
 * لماذا «مون»؟
 * - «مون» (Mon / 文) عملة يابانية تاريخية حقيقية (عملات نحاسية مثقوبة
 *   تداولها الساموراي وعامة اليابان قروناً قبل الين).
 * - «المون» أيضاً اسم شعار العشيرة عند الساموراي (家紋 Kamon) — الشعار
 *   الذي تحمله كل عشيرة على رايتها. فالعملة تحمل معنى مزدوجاً:
 *   مال المحارب + شعار عشيرته. لا اسم أنسب لبوت موساشي وعشائره.
 * - قصير، سهل النطق والكتابة بالعربية، ويعمل أمراً واسماً بلا التباس.
 *
 * قواعد الهجرة (بلا أي فقد):
 * - الرصيد الجديد يُخزَّن في user.mon بدل user.cookies (1 كوكيز = 1 مون).
 * - مستخدم قديم فقط (cookies): يُنقل كما هو.
 * - مستخدم جديد فقط (mon): لا يُمسّ.
 * - الاثنان معاً (متساويان أو مختلفان): يُجمعان دائمًا — أنظمة قائمة تكتب
 *   في كل مفتاح مستقلًا (بنك/متجر في mon، غاتشا/مبارزات في المفتاح القديم)،
 *   فالتساوي ليس نسخة مكررة واعتباره كذلك يبتلع نصف الرصيد.
 *   ويُوثَّق ذلك في تقرير الهجرة كتعارض مُصالَح بالجمع.
 * - idempotent: تشغيل الهجرة مرة ثانية لا يغيّر شيئاً.
 * - أرصدة البنك (bank.accounts[].balance/savings/loans) وخزنة العشيرة
 *   (clans[].treasury) مفاتيحها عامة لا تحمل اسم العملة، فقيمها تبقى
 *   كما هي 1:1 دون أي تعديل — الهجرة تتحقق من مجاميعها فقط.
 *
 * وحدة نقية بلا تبعيات على بقية البوت (عدا node:fs لنسخة الملف الاحتياطية)،
 * ولا تقفل بنفسها: المستدعي يقفل عبر withLock كما في core/economy.js.
 */
import fs from "node:fs";
import path from "node:path";

export const CURRENCY = Object.freeze({
  id: "mon",
  key: "mon", // مفتاح JSON الجديد: user.mon
  legacyKey: "cookies", // مفتاح JSON القديم: user.cookies
  name: "مون",
  definiteName: "المون",
  singular: "مون",
  dual: "مونان",
  plural: "مونات", // 3–10
  symbol: "文",
  icon: "🪙",
  legacyName: "كوكيز",
  legacyIcon: "🍪",
  rate: 1, // 1 كوكيز = 1 مون — لا إعادة تسعير لأي شيء
});

export const CURRENCY_KEY = CURRENCY.key;
export const LEGACY_CURRENCY_KEY = CURRENCY.legacyKey;

/**
 * حدود صلبة ضد الطباعة/التجاوز (anti-minting):
 * - MAX_BALANCE: سقف رصيد المحفظة — يمنع قيمًا شاذة (1e308) من التحول
 *   لرصيد غير آمن حسابيًا. أعلى بكثير من أي رصيد مشروع (أكبر جائزة
 *   مفردة في النظام: كود هدية 1,000,000 · ألغام ~764,000).
 * - MAX_SINGLE_DELTA: سقف عملية إضافة/خصم واحدة عبر addBalance/credit/debit.
 *   مسارات الصرف الكبيرة المشروعة (تحويل/شراء) تمر عبر setBalance بعد
 *   فحص رصيدها الخاص، فلا تتأثر.
 */
export const MAX_BALANCE = 1_000_000_000;
export const MAX_SINGLE_DELTA = 10_000_000;
export const MON_LEDGER_LIMIT = 50;

/** مرادفات الأوامر: القديم يبقى يعمل، والجديد هو الرسمي. */
export const COMMAND_ALIASES = Object.freeze({
  "تحويل_كوكيز": "تحويل_مون",
  "كوكيز": "رصيدي",
  "مون": "رصيدي",
  "موني": "رصيدي",
  "رصيد_مون": "رصيدي",
});

export function resolveCommandAlias(command) {
  const cmd = String(command || "").trim();
  return COMMAND_ALIASES[cmd] || cmd;
}

/** الكلمة العربية الصحيحة بعد العدد: مون / مونان / مونات / مون. */
export function monWord(amount) {
  const n = Math.abs(Math.floor(Number(amount) || 0));
  if (n === 1) return CURRENCY.singular;
  if (n === 2) return CURRENCY.dual;
  if (n >= 3 && n <= 10) return CURRENCY.plural;
  return CURRENCY.singular;
}

/**
 * تنسيق مبلغ للعرض: "1,500 مون 🪙" / "مونان" / "5 مونات".
 * opts: { icon=true, word=true, locale="ar-EG-u-nu-latn" }
 */
export function formatMon(amount, opts = {}) {
  const value = Math.floor(Number(amount) || 0);
  const locale = opts.locale || "ar-EG-u-nu-latn";
  const grouped = Math.abs(value).toLocaleString(locale);
  const sign = value < 0 ? "-" : "";
  const parts = [`${sign}${grouped}`];
  if (opts.word !== false) parts.push(monWord(value));
  if (opts.icon !== false) parts.push(CURRENCY.icon);
  return parts.join(" ");
}

/**
 * قيمة رقمية صحيحة مخزّنة، أو null. يقبل عددًا منتهيًا أو نصًا رقميًا
 * صريحًا فقط — الأنواع الشاذة (بوليان/مصفوفة/كائن/نص غير رقمي) مرفوضة
 * حتى لا تتحول إلى رصيد (Number(true)=1 وNumber([5000])=5000).
 */
function toIntOrNull(value) {
  if (typeof value === "number") return Number.isFinite(value) ? Math.trunc(value) : null;
  if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value.trim())) return Math.trunc(Number(value.trim()));
  return null;
}

function hasOwn(obj, key) {
  return Boolean(obj) && typeof obj === "object" &&
    Object.prototype.hasOwnProperty.call(obj, key);
}

/**
 * رصيد المستخدم الموحّد: مجموع mon + المفتاح القديم دائمًا (كل مكوّن
 * يُقصّ عند الصفر حتى لا يبتلع مكوّن سالب تالف الجزء السليم).
 * هكذا لا تظهر الغاتشا/البنك صفرًا لمن ثروته في المفتاح الآخر،
 * ولا يضيع النصف عند تساوي القيمتين.
 */
export function getBalance(user) {
  if (!user || typeof user !== "object" || Array.isArray(user)) return 0;
  const mon = toIntOrNull(user[CURRENCY_KEY]);
  const legacy = toIntOrNull(user[LEGACY_CURRENCY_KEY]);
  // قصّ عند السقف: قيمة مخزنة شاذة (تجاوز/تلاعب) لا تصبح رصيدًا قابلًا للصرف فوقه
  return Math.min(MAX_BALANCE, Math.max(0, mon ?? 0) + Math.max(0, legacy ?? 0));
}

/**
 * طيّ الرصيد الموحّد في mon وحذف المفتاح القديم (داخل قفل المستدعي).
 * أي قارئ/كاتب قديم يجب أن ينادي هذا أولًا بدل قراءة مفتاح واحد.
 */
export function normalizeBalance(user) {
  if (!user || typeof user !== "object" || Array.isArray(user)) return 0;
  return setBalance(user, getBalance(user));
}

/** كتابة الرصيد في المفتاح الجديد فقط وحذف القديم (داخل قفل المستدعي).
 *  قيمة شاذة النوع لا تمسح الرصيد: تُبقي الحالي كما هو. */
export function setBalance(user, value) {
  if (!user || typeof user !== "object" || Array.isArray(user)) return 0;
  if (typeof value !== "number" || !Number.isFinite(value)) return getBalance(user);
  const next = Math.min(MAX_BALANCE, Math.max(0, Math.trunc(value)));
  user[CURRENCY_KEY] = next;
  if (hasOwn(user, LEGACY_CURRENCY_KEY)) delete user[LEGACY_CURRENCY_KEY];
  return next;
}

/**
 * دفتر مون مصغّر على سجل المستخدم (user.monLedger، آخر 50) — حقل إضافي
 * اختياري متوافق رجعيًا: غيابه في البيانات القديمة طبيعي ويُنشأ عند أول
 * عملية موثّقة بمصدر. يُستخدم لتتبع مصدر الطباعة عند التدقيق.
 */
function pushMonLedger(user, delta, balance, source) {
  try {
    if (!Array.isArray(user.monLedger)) user.monLedger = [];
    user.monLedger.push({ at: Date.now(), delta, balance, source: String(source).slice(0, 40) });
    if (user.monLedger.length > MON_LEDGER_LIMIT) {
      user.monLedger.splice(0, user.monLedger.length - MON_LEDGER_LIMIT);
    }
  } catch {}
}

/**
 * إضافة مبلغ: عدد صحيح آمن فقط (قد يكون سالبًا للخصم) وبسقف عملية واحدة —
 * غيره مرفوض بلا تغيير. opts.source يوثّق العملية في user.monLedger.
 * الخصم عبر addBalance لا يفحص كفاية الرصيد (يُقصّ عند الصفر) — للخصم
 * المشروط استخدم debitBalance.
 */
export function addBalance(user, amount, opts = {}) {
  if (!user || typeof user !== "object" || Array.isArray(user)) return 0;
  if (typeof amount !== "number" || !Number.isSafeInteger(amount)) return getBalance(user);
  if (amount === 0 || Math.abs(amount) > MAX_SINGLE_DELTA) return getBalance(user);
  const next = setBalance(user, getBalance(user) + amount);
  if (opts && typeof opts === "object" && opts.source) pushMonLedger(user, amount, next, opts.source);
  return next;
}

/** مبلغ موجب صارم لعمليات credit/debit: عدد صحيح آمن ضمن سقف العملية. */
function validDelta(amount) {
  return typeof amount === "number" && Number.isSafeInteger(amount) &&
    amount > 0 && amount <= MAX_SINGLE_DELTA;
}

/**
 * إيداع موثّق: يرفض غير الموجب/الشاذ/فوق السقف بدل تحويله صامتًا.
 * @returns {{ok:boolean, balance:number, amount?:number, error?:string}}
 */
export function creditBalance(user, amount, opts = {}) {
  if (!user || typeof user !== "object" || Array.isArray(user)) {
    return { ok: false, balance: 0, error: "حساب غير صالح." };
  }
  if (!validDelta(amount)) return { ok: false, balance: getBalance(user), error: "مبلغ غير صالح." };
  const balance = addBalance(user, amount, opts);
  return { ok: true, amount, balance };
}

/**
 * خصم موثّق مع فحص رصيد (داخل قفل المستدعي): لا خصم فوق الرصيد أبدًا،
 * ولا مبلغ سالب يتحول لإيداع.
 * @returns {{ok:boolean, balance:number, amount?:number, error?:string}}
 */
export function debitBalance(user, amount, opts = {}) {
  if (!user || typeof user !== "object" || Array.isArray(user)) {
    return { ok: false, balance: 0, error: "حساب غير صالح." };
  }
  if (!validDelta(amount)) return { ok: false, balance: getBalance(user), error: "مبلغ غير صالح." };
  const balance = getBalance(user);
  if (balance < amount) return { ok: false, balance, error: "رصيدك غير كافٍ." };
  return { ok: true, amount, balance: addBalance(user, -amount, opts) };
}

/**
 * هجرة حقل واحد من مفتاح قديم إلى جديد داخل كائن واحد.
 * تُرجع وصفاً لما حدث أو null إن لم يتغير شيء.
 */
function migrateField(obj, legacyKey, newKey, report, mode = "sum") {
  const hasLegacy = hasOwn(obj, legacyKey);
  if (!hasLegacy) return null;
  const rawLegacy = obj[legacyKey];
  const legacy = toIntOrNull(rawLegacy);
  const hasNew = hasOwn(obj, newKey);
  const current = hasNew ? toIntOrNull(obj[newKey]) : null;

  if (legacy === null) {
    // قيمة تالفة/شاذة النوع: لا رصيد حقيقياً فيها، تُوثَّق وتُزال دون مسح الجديد.
    delete obj[legacyKey];
    if (!hasNew || current === null) obj[newKey] = 0;
    else obj[newKey] = Math.max(0, current);
    report.invalid.push({ field: legacyKey, raw: String(rawLegacy).slice(0, 40) });
    return { action: "invalid-legacy-removed", legacy: 0, result: obj[newKey] };
  }

  const legacyClamped = Math.max(0, legacy);
  const fractional = (typeof rawLegacy === "number" ? rawLegacy : Number(rawLegacy)) - legacy;
  if (fractional !== 0) report.fractionalDropped += fractional;

  if (!hasNew || current === null) {
    obj[newKey] = legacyClamped;
    delete obj[legacyKey];
    return { action: "moved", legacy: legacyClamped, result: legacyClamped };
  }
  const currentClamped = Math.max(0, current);
  // المحفظة: جمع دائمًا ولو تساوت القيمتان (مفتاحان كُتبا مستقلًا — لا نسخة مكررة).
  // عدّاد يومي (mode=max): الأكبر فقط حتى لا يتضاعف حدّ اليوم ولا يُمنح فوقه.
  const result = mode === "max" ? Math.max(currentClamped, legacyClamped) : currentClamped + legacyClamped;
  obj[newKey] = result;
  delete obj[legacyKey];
  report.conflicts.push({ field: legacyKey, legacy: legacyClamped, current: currentClamped, result });
  return { action: mode === "max" ? "merged-max" : "merged-sum", legacy: legacyClamped, current: currentClamped, result };
}

/**
 * هجرة مستخدم واحد: user.cookies → user.mon
 * و user.samurai.dailyBonusCookies → dailyBonusMon (عدّاد الحد اليومي).
 */
export function migrateUser(user, report = newReport()) {
  if (!user || typeof user !== "object") return null;
  const wallet = migrateField(user, LEGACY_CURRENCY_KEY, CURRENCY_KEY, report);
  let daily = null;
  if (user.samurai && typeof user.samurai === "object") {
    daily = migrateField(user.samurai, "dailyBonusCookies", "dailyBonusMon", report, "max");
  }
  if (!wallet && !daily) return null;
  return { wallet, daily };
}

function newReport() {
  return {
    usersScanned: 0,
    usersMigrated: 0,
    moved: 0,
    duplicatesRemoved: 0,
    conflicts: [],
    invalid: [],
    fractionalDropped: 0,
    walletTotalBefore: 0,
    walletTotalAfter: 0,
    bankTotal: 0, // للتحقق فقط — لا يُعدَّل
    clanTreasuryTotal: 0, // للتحقق فقط — لا يُعدَّل
    changed: false,
  };
}

function sumWallet(users) {
  let total = 0;
  for (const user of Object.values(users || {})) total += getBalance(user);
  return total;
}

/**
 * هجرة قاعدة البيانات كاملة (كائن global.db أو JSON مُحلَّل).
 * idempotent، وتُرجع تقريراً كاملاً. لا تعدّل البنك ولا خزائن العشائر.
 */
export function migrateDb(db, { now = Date.now() } = {}) {
  const report = newReport();
  if (!db || typeof db !== "object") return { ...report, error: "قاعدة بيانات غير صالحة" };

  const users = db.users && typeof db.users === "object" && !Array.isArray(db.users) ? db.users : {};
  report.usersScanned = Object.keys(users).length;
  report.walletTotalBefore = sumWallet(users);

  for (const [jid, user] of Object.entries(users)) {
    const before = { conflicts: report.conflicts.length, invalid: report.invalid.length };
    const result = migrateUser(user, report);
    if (!result) continue;
    report.usersMigrated += 1;
    if (result.wallet?.action === "moved") report.moved += 1;
    if (result.wallet?.action === "duplicate-removed") report.duplicatesRemoved += 1;
    for (let i = before.conflicts; i < report.conflicts.length; i++) report.conflicts[i].jid = jid;
    for (let i = before.invalid; i < report.invalid.length; i++) report.invalid[i].jid = jid;
  }

  report.walletTotalAfter = sumWallet(users);

  // مجاميع تحقق فقط: هذه المفاتيح عامة (balance/savings/treasury) وتبقى 1:1.
  for (const acc of Object.values(db.bank?.accounts || {})) {
    report.bankTotal += (toIntOrNull(acc?.balance) || 0) + (toIntOrNull(acc?.savings) || 0);
  }
  for (const clan of Object.values(db.clans || {})) {
    report.clanTreasuryTotal += toIntOrNull(clan?.treasury) || 0;
  }

  report.changed = report.usersMigrated > 0;
  if (report.changed) {
    db._meta = db._meta && typeof db._meta === "object" ? db._meta : {};
    if (!db._meta.currency) {
      db._meta.currency = { id: CURRENCY.id, from: CURRENCY.legacyKey, version: 1, migratedAt: now };
    }
  }
  return report;
}

/**
 * هجرة ملف database.json على القرص بأمان:
 * نسخة احتياطية مؤرخة قبل أي كتابة + كتابة ذرية (tmp ثم rename).
 * dryRun: تقرير فقط دون لمس الملف.
 */
export function migrateDatabaseFile(filePath, { dryRun = false, now = Date.now() } = {}) {
  const abs = path.resolve(String(filePath || ""));
  const raw = fs.readFileSync(abs, "utf8");
  const db = JSON.parse(raw);
  const report = migrateDb(db, { now });
  let backupPath = null;
  if (!dryRun && report.changed) {
    backupPath = `${abs}.bak-mon-${now}`;
    fs.copyFileSync(abs, backupPath);
    const tmp = `${abs}.tmp-mon-${process.pid}-${now}`;
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, abs);
  }
  return { ...report, file: abs, backupPath, dryRun };
}

export default {
  CURRENCY,
  CURRENCY_KEY,
  LEGACY_CURRENCY_KEY,
  COMMAND_ALIASES,
  resolveCommandAlias,
  monWord,
  formatMon,
  getBalance,
  normalizeBalance,
  setBalance,
  addBalance,
  creditBalance,
  debitBalance,
  MAX_BALANCE,
  MAX_SINGLE_DELTA,
  migrateUser,
  migrateDb,
  migrateDatabaseFile,
};
