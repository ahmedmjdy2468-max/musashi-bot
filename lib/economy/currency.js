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
 * - الاثنان معاً ومتساويان: نسخة مكررة — تُحذف القديمة.
 * - الاثنان معاً ومختلفان: يُجمعان (لا فقد لأي رصيد كُتب بأي نسخة)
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

/** قيمة رقمية صحيحة من أي مدخل، أو null إن لم تكن رقماً صالحاً. */
function toIntOrNull(value) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

function hasOwn(obj, key) {
  return Boolean(obj) && typeof obj === "object" &&
    Object.prototype.hasOwnProperty.call(obj, key);
}

/**
 * رصيد المستخدم الحالي. يقرأ mon أولاً، ويسقط على cookies القديم
 * إن لم تُهاجَر بياناته بعد — فلا يظهر رصيد صفر لأي مستخدم قديم.
 * إن وُجد الاثنان مختلفين (قبل الهجرة) يُجمعان حتى لا يختفي أي جزء.
 */
export function getBalance(user) {
  if (!user || typeof user !== "object") return 0;
  const mon = toIntOrNull(user[CURRENCY_KEY]);
  const legacy = toIntOrNull(user[LEGACY_CURRENCY_KEY]);
  if (mon !== null && legacy !== null) return mon === legacy ? mon : mon + legacy;
  if (mon !== null) return mon;
  if (legacy !== null) return legacy;
  return 0;
}

/** كتابة الرصيد في المفتاح الجديد فقط وحذف القديم (داخل قفل المستدعي). */
export function setBalance(user, value) {
  if (!user || typeof user !== "object") return 0;
  const next = Math.trunc(Number(value) || 0);
  user[CURRENCY_KEY] = next;
  if (hasOwn(user, LEGACY_CURRENCY_KEY)) delete user[LEGACY_CURRENCY_KEY];
  return next;
}

export function addBalance(user, amount) {
  return setBalance(user, getBalance(user) + Math.trunc(Number(amount) || 0));
}

/**
 * هجرة حقل واحد من مفتاح قديم إلى جديد داخل كائن واحد.
 * تُرجع وصفاً لما حدث أو null إن لم يتغير شيء.
 */
function migrateField(obj, legacyKey, newKey, report) {
  const hasLegacy = hasOwn(obj, legacyKey);
  if (!hasLegacy) return null;
  const rawLegacy = obj[legacyKey];
  const legacy = toIntOrNull(rawLegacy);
  const hasNew = hasOwn(obj, newKey);
  const current = hasNew ? toIntOrNull(obj[newKey]) : null;

  if (legacy === null) {
    // قيمة تالفة غير رقمية: لا رصيد حقيقياً فيها، تُوثَّق وتُزال.
    delete obj[legacyKey];
    if (!hasNew) obj[newKey] = 0;
    report.invalid.push({ field: legacyKey, raw: String(rawLegacy).slice(0, 40) });
    return { action: "invalid-legacy-removed", legacy: 0, result: toIntOrNull(obj[newKey]) || 0 };
  }

  const fractional = Number(rawLegacy) - legacy;
  if (fractional !== 0) report.fractionalDropped += fractional;

  if (!hasNew || current === null) {
    obj[newKey] = legacy;
    delete obj[legacyKey];
    return { action: "moved", legacy, result: legacy };
  }
  if (current === legacy) {
    delete obj[legacyKey];
    return { action: "duplicate-removed", legacy, result: current };
  }
  // مختلفان: جمع بلا فقد (رصيد كُتب بنسختين مختلفتين من البوت).
  obj[newKey] = current + legacy;
  delete obj[legacyKey];
  report.conflicts.push({ field: legacyKey, legacy, current, result: current + legacy });
  return { action: "merged-sum", legacy, current, result: current + legacy };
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
    daily = migrateField(user.samurai, "dailyBonusCookies", "dailyBonusMon", report);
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

  const users = db.users && typeof db.users === "object" ? db.users : {};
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
  setBalance,
  addBalance,
  migrateUser,
  migrateDb,
  migrateDatabaseFile,
};
