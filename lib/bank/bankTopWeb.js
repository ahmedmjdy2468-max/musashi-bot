/**
 * 🏦 MUSASHI BOT · lib/bank/bankTopWeb.js
 * البنك الموحّد الواحد: صفحة /bank (bank-top.html بالصورة الذهبية) تحوي كل
 * ميزات البنك القديمة والجديدة داخلها، على حساب واحد ومصدر رصيد واحد.
 *   GET  /bank            → bank-top.html
 *   GET  /bank-classic    → تحويل 302 إلى /bank مع حفظ الاستعلام (التوكن) كاملاً
 *   GET  /top             → bank-top.html?view=top
 *   GET  /api/bank/view   → accountView + كل أقسام البنك (وظائف/متجر/هدايا/…)
 *   POST /api/bank/op     → كل العمليات، بمفتاح idempotency لا يخصم مرتين
 *   GET  /api/top?kind=   → buildTop + أفاتار آمن أو null، بلا jid/رقم
 * كل API خلف توكن HMAC (verifyWebToken) والحساب من payload.u حصراً —
 * لا يُقبل أي jid من العميل، ولا يخرج أي رقم هاتف أو جزء منه.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  verifyWebToken, giftsState, runClassicBankAction, bankSafeName,
  dailyPrice, sellPrice, WEB_GIFTS, ensureBankAccount,
} from "../bankWeb.js";
import { withLock } from "../../core/locks.js";
import {
  accountView, accrueSavingsInterest, deposit, withdraw, transferByTarget,
  savingsDeposit, savingsWithdraw, vaultLock, vaultWithdraw,
  takeLoan, repayLoan, ensureAccount, resolveBankTarget, walletOf,
  strictAmount, resolveOwnedId, transferDailyState,
} from "./bankCore.js";
import { buildTop } from "./leaderboard.js";
import { injectBuildVersion, NO_STORE_HEADERS, INLINE_PAGE_CSP } from "../buildVersion.js";
import { getAvatarUrls, safeAvatarUrl } from "./avatars.js";
import { listJobs } from "../../modules/bank/jobs.js";
import { SHOP_ITEMS, getUserBag, useShopItem, consumeShieldIfAvailable } from "../../core/shop.js";
import { GIFT_CATALOG, sendGift, getInbox, getCollection } from "../polish/gifts.js";
import { spendMon, earnMon } from "../../core/economy.js";
import { listGoals, goalCreate, goalDeposit, goalClose } from "../../core/bankGoals.js";
import {
  certificateBuyShared, certificateRedeemShared, certificatesListShared,
  insuranceSubscribeShared, insuranceStatusShared, insuranceCoverTheftLoss,
  transferScheduleShared, listScheduledTransfers, cancelScheduledTransferShared,
  getStatement, CERT_TERMS, CERT_MIN, CERT_MAX, INSURANCE_FEE,
} from "../../core/bankAdvanced.js";
import { ensureUserRecord, syncUserRank, getSamuraiProfile } from "../../core/samurai.js";
import { currentDailyStreak, DAILY_STREAK_MILESTONE } from "../../core/streak.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const BANK_TOP_PAGE = path.join(__dirname, "..", "webgames", "bank-top.html");
export const BANK_CLASSIC_PAGE = path.join(__dirname, "..", "webgames", "bank.html");
const MAX_BODY_BYTES = 16 * 1024;

function sendJson(res, status, obj) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(obj));
}

function servePage(res, file) {
  if (!fs.existsSync(file)) return sendJson(res, 404, { ok: false, error: "الصفحة غير موجودة" });
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    ...NO_STORE_HEADERS,
    "Content-Security-Policy": INLINE_PAGE_CSP,
    "X-Content-Type-Options": "nosniff",
  });
  return res.end(injectBuildVersion(fs.readFileSync(file, "utf8")));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (c) => {
      total += c.length;
      if (total > MAX_BODY_BYTES) { reject(new Error("body-too-large")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/** هوية الطالب من التوكن فقط. */
function authJid(url, body) {
  const token = url.searchParams.get("t") || body?.token || "";
  const check = verifyWebToken(token);
  if (!check.ok) return { ok: false, reason: check.reason };
  const jid = String(check.payload?.u || "");
  if (!/^\d{6,20}@s\.whatsapp\.net$/.test(jid)) return { ok: false, reason: "توكن بلا حساب صالح" };
  return { ok: true, jid };
}

/**
 * withLock في core/locks يرجع { locked, result } — فكّ الغلاف هنا دائماً.
 * (كان العرض ينشر الغلاف نفسه فتصل الصفحة بلا حقول وتظهر الأرصدة أصفاراً.)
 */
async function runLocked(lock, key, fn) {
  const out = await lock(key, fn);
  if (out && typeof out === "object" && "locked" in out && "result" in out) {
    if (out.locked) return { ok: false, locked: true, error: "⏳ عملية بنكية جارية، انتظر لحظة." };
    return out.result;
  }
  return out;
}

/** تنظيف أي ملاحظة سجل قديمة قد تحمل رقماً مقنّعاً/كاملاً قبل خروجها للويب. */
function cleanNote(note, max = 80) {
  return String(note || "")
    .replace(/\d{3,}•{2,}\d*/g, "عضو")
    .replace(/\b\d{9,15}\b/g, "عضو")
    .replace(/مون/g, "مون")
    .slice(0, max);
}

/** العرض الموحّد الكامل لحساب واحد — نفس Bank ID والرصيد في كل قسم. */
export function buildUnifiedBankView(db, jid, { now = Date.now() } = {}) {
  accrueSavingsInterest(db, jid, { now });
  const view = accountView(db, jid, { now });
  const user = db.users[jid] || {};
  const storedLevel = Math.max(0, Math.trunc(Number(user.level) || 0));
  let rank = null;
  try { rank = syncUserRank(user); } catch { rank = null; }
  const level = Math.max(storedLevel, rank?.level || 0, view.level || 0);
  const profile = (() => { try { return getSamuraiProfile(jid); } catch { return null; } })();
  const myJob = listJobs().find((j) => j.id === user.job) || null;
  const legacyJob = !myJob && db.bank.accounts[jid]?.job ? db.bank.accounts[jid].job : null;
  const gifts = giftsState(jid, { now });
  const inbox = (() => { try { return getInbox(jid, { db, limit: 10 }); } catch { return []; } })();
  const collection = (() => { try { return getCollection(jid, { db }); } catch { return []; } })();
  const bag = (() => { try { return getUserBag(jid); } catch { return { items: [], premium: false, buffs: {} }; } })();
  const statement = (() => { try { return getStatement(jid, { days: 30, now }); } catch { return null; } })();
  return {
    ...view,
    name: bankSafeName(user),
    level,
    xp: Math.max(0, Math.trunc(Number(user.xp) || 0)),
    rankName: rank?.name || user.nameLevel || "",
    registered: Boolean(user.name || user.age || profile?.registered),
    age: Number(user.age) || null,
    profile: {
      level, xp: Math.max(0, Math.trunc(Number(user.xp) || 0)),
      rankName: rank?.name || user.nameLevel || "",
      clanName: profile?.clanName || "بلا عشيرة",
      wins: profile?.wins || 0,
      achievementsCount: profile?.achievementsCount || 0,
      wallet: view.wallet, bank: view.balance, netWorth: view.netWorth, bankId: view.bankId,
    },
    job: myJob
      ? { ...myJob, salaryReadyAt: Number(user.jobSalaryAt || 0) + 86_400_000 }
      : legacyJob
        ? { id: legacyJob.id, name: "وظيفة كلاسيكية", icon: "💼", salary: 0, legacy: true }
        : null,
    jobs: listJobs(),
    rewards: {
      streak: currentDailyStreak(user.time?.daily, user.dailyStreak, now),
      milestone: DAILY_STREAK_MILESTONE,
      daily: { ...gifts.daily, ...WEB_GIFTS.daily },
      weekly: { ...gifts.weekly, ...WEB_GIFTS.weekly },
      monthly: { ...gifts.monthly, ...WEB_GIFTS.monthly },
    },
    shop: SHOP_ITEMS.map((item) => ({
      id: item.id, index: item.index, name: item.name,
      desc: String(item.desc || "").replace(/مون/g, "مون"),
      minLevel: item.minLevel, price: dailyPrice(item, now),
      sellPrice: sellPrice(item, now),
      owned: Number(user.inventory?.[item.id] || 0),
    })),
    bag: {
      items: bag.items || [], premium: Boolean(bag.premium),
      shieldCharges: Number(bag.buffs?.shieldCharges || 0),
      xpBoostUntil: Number(bag.buffs?.xpBoostUntil || 0),
    },
    giftCatalog: GIFT_CATALOG,
    giftInbox: inbox.map((e) => ({
      gift: e.gift, note: cleanNote(e.note), at: e.at,
      fromBankId: e.from ? (ensureAccount(db, e.from, { now })?.bankId || null) : null,
      fromName: e.from ? bankSafeName(db.users[e.from]) : "محارب",
    })),
    giftCollection: collection,
    goals: (() => { try { return listGoals(jid, { now }); } catch { return []; } })(),
    certificates: (() => { try { return certificatesListShared(jid, { now }); } catch { return []; } })(),
    certTerms: CERT_TERMS, certMin: CERT_MIN, certMax: CERT_MAX,
    insurance: (() => {
      try {
        const s = insuranceStatusShared(jid, { now });
        return { ...s, fee: INSURANCE_FEE };
      } catch { return { active: false, fee: INSURANCE_FEE }; }
    })(),
    remittances: (() => { try { return listScheduledTransfers(jid, { now }); } catch { return []; } })(),
    statement: statement
      ? {
          totals: statement.totals, days: statement.days,
          entries: statement.entries.map((e) => ({ at: e.at, type: e.type, amount: e.amount, note: cleanNote(e.note) })),
        }
      : null,
    log: view.log.map((e) => ({ ...e, note: cleanNote(e.note || e.type) })),
  };
}

const CORE_OPS = {
  deposit: (db, jid, amount, opts) => deposit(db, jid, amount, opts),
  withdraw: (db, jid, amount, opts) => withdraw(db, jid, amount, opts),
  savings_in: (db, jid, amount, opts) => savingsDeposit(db, jid, amount, opts),
  savings_out: (db, jid, amount, opts) => savingsWithdraw(db, jid, amount, opts),
  vault_lock: (db, jid, amount, opts, body) => vaultLock(db, jid, amount, strictAmount(body?.days) || 14, opts),
  vault_out: (db, jid, _amount, opts, body) => vaultWithdraw(db, jid, { ...opts, breakEarly: body?.breakEarly === true }),
  loan: (db, jid, amount, opts, body) => takeLoan(db, jid, amount, strictAmount(body?.days) || 14, opts),
  repay: (db, jid, amount, opts) => repayLoan(db, jid, amount, opts),
  transfer: (db, jid, amount, opts, body) => transferByTarget(db, jid, String(body?.to || ""), amount, opts),
};

async function robbery(db, jid, body, { now = Date.now() } = {}) {
  const target = resolveBankTarget(db, String(body?.to || ""));
  if (!target.ok) return target;
  if (target.jid === jid) return { ok: false, error: "لا يمكنك سرقة نفسك." };
  const acc = ensureAccount(db, jid, { now });
  const last = Number(acc.theftAt || 0);
  if (last && now - last < 3_600_000) {
    return { ok: false, error: `⏳ انتظر ${Math.ceil((3_600_000 - (now - last)) / 60000)} دقيقة قبل محاولة سرقة أخرى.` };
  }
  const victim = db.users[target.jid];
  if (!victim || Number(victim.xp || 0) < 50) return { ok: false, error: "هذا العضو نقاطه قليلة — اختر هدفاً آخر بـBank ID." };
  const thief = ensureUserRecord(jid);
  acc.theftAt = now;
  const shield = consumeShieldIfAvailable(target.jid);
  if (shield.shielded) {
    thief.xp = Math.max(0, Number(thief.xp || 0) - 80);
    syncUserRank(thief);
    db.touch?.();
    return { ok: true, message: `🛡️ صدّ درع الحماية محاولتك — خسرت 80 نقطة خبرة غرامة.` };
  }
  const amount = Math.floor(Math.random() * 201) + 100;
  if (Math.random() >= 0.7) {
    const penalty = Math.floor(amount / 2);
    thief.xp = Math.max(0, Number(thief.xp || 0) - penalty);
    syncUserRank(thief);
    db.touch?.();
    return { ok: true, message: `❌ فشلت السرقة وخسرت ${penalty} نقطة خبرة. حاول بعد ساعة.` };
  }
  const stolen = Math.min(amount, Number(victim.xp || 0));
  victim.xp = Number(victim.xp || 0) - stolen;
  thief.xp = Number(thief.xp || 0) + stolen;
  syncUserRank(thief); syncUserRank(victim);
  let note = "";
  try {
    const cover = insuranceCoverTheftLoss(target.jid, stolen, { now });
    if (cover?.covered) note = ` ضحيتك مؤمّنة وعُوّضت ${cover.amount} نقطة.`;
  } catch { /* التأمين لا يكسر السرقة */ }
  db.touch?.();
  return { ok: true, amount: stolen, message: `🥷 نجحت السرقة: +${stolen} نقطة خبرة من 🪪 ${ensureAccount(db, target.jid, { now })?.bankId}.${note}` };
}

async function dispatchOp(db, jid, action, body, idemKey) {
  const now = Date.now();
  const amount = body?.amount === "الكل" || body?.amount === "all" ? "الكل" : body?.amount;
  if (CORE_OPS[action]) {
    if (action === "transfer") {
      // نفس قفل التحويل الكلاسيكي (bank:jid): فحص الحد الموحّد والخصم
      // لا يسبقهما تحويل من مسار آخر على العدّاد نفسه.
      const { locked, result } = await withLock(`bank:${jid}`, () =>
        CORE_OPS[action](db, jid, amount, { idemKey, now }, body));
      if (locked) return { ok: false, error: "⏳ عملية بنكية جارية، انتظر لحظة." };
      return result;
    }
    return CORE_OPS[action](db, jid, amount, { idemKey, now }, body);
  }
  const classic = {
    hire: "hire", job_apply: "hire", salary: "salary", resign: "resign",
    shop_buy: "buy", shop_sell: "sell", gift_claim: "gift_claim",
    savings_deposit: "savings_deposit", savings_withdraw: "savings_withdraw",
  }[action];
  if (classic) {
    const res = await runClassicBankAction(jid, classic, { ...body, idemKey: body?.idemKey }, { now });
    return res;
  }
  switch (action) {
    case "shop_use": {
      const selector = body?.itemId ?? body?.selector;
      if (typeof selector !== "string" && typeof selector !== "number") return { ok: false, error: "عنصر غير معروف." };
      const res = await useShopItem(jid, String(selector), { now });
      return res.ok ? { ok: true, message: String(res.message || "تم الاستخدام").replace(/مون/g, "مون") } : res;
    }
    case "gift_send": {
      const target = resolveBankTarget(db, String(body?.to || ""));
      if (!target.ok) return target;
      if (target.jid === jid) return { ok: false, error: "لا يمكنك إهداء نفسك." };
      const res = sendGift({
        from: jid, to: target.jid, giftId: String(body?.giftId || ""),
        note: String(body?.note || "").slice(0, 120),
        wallet: { spend: spendMon, earn: earnMon }, db, now,
      });
      if (!res.ok) {
        return { ok: false, error: res.code === "not_enough_cookies" ? "رصيدك من المون لا يكفي لهذه الهدية."
          : res.code === "cooldown" ? "انتظر دقيقة قبل هدية أخرى."
          : res.code === "daily_limit" ? "بلغت حد الهدايا اليومي."
          : "تعذّر إرسال الهدية — تأكد من Bank ID والهدية." };
      }
      return { ok: true, message: `🎀 أهديت ${res.gift.icon} ${res.gift.name} إلى 🪪 ${ensureAccount(db, target.jid, { now })?.bankId} — رصيدك ${res.balance} مون.` };
    }
    case "goal_create": {
      const target = strictAmount(body?.target ?? body?.amount);
      if (!target || typeof body?.name !== "string") return { ok: false, error: "اكتب اسم الهدف ومبلغاً مستهدفاً صحيحاً." };
      const res = await goalCreate(jid, body.name, target, { now });
      return res.ok ? { ok: true, message: `🎯 أُنشئ هدف «${res.goal.name}» بمستهدف ${res.goal.target} مون.` } : res;
    }
    case "goal_deposit": {
      const amount = strictAmount(body?.amount);
      const goalId = typeof body?.goalId === "string" && listGoals(jid, { now }).some((g) => g.id === body.goalId) ? body.goalId : null;
      if (!amount || !goalId) return { ok: false, error: "هدف غير موجود أو مبلغ غير صحيح — لم يُخصم شيء." };
      const res = await goalDeposit(jid, goalId, amount, { now });
      return res.ok ? { ok: true, message: `🎯 أودعت في «${res.goal.name}»: ${res.goal.saved}/${res.goal.target} مون${res.completed ? " — اكتمل الهدف 🎉" : ""}.` } : res;
    }
    case "goal_close": {
      const goalId = typeof body?.goalId === "string" && listGoals(jid, { now }).some((g) => g.id === body.goalId) ? body.goalId : null;
      if (!goalId) return { ok: false, error: "هدف غير موجود — لم يُغلق شيء." };
      const res = await goalClose(jid, goalId, { now });
      return res.ok ? { ok: true, message: `🎯 أُغلق الهدف وسُحب ${res.payout} مون إلى محفظتك.` } : res;
    }
    case "cert_buy": {
      const amount = strictAmount(body?.amount);
      const term = strictAmount(body?.term ?? body?.days);
      if (!amount || !term) return { ok: false, error: "اكتب مبلغ شهادة وآجلاً صحيحين." };
      const res = await certificateBuyShared(jid, amount, term, { now });
      return res.ok ? { ok: true, message: `📜 اشتريت شهادة ${res.certificate.amount} مون لمدة ${res.certificate.termDays} أيام — الربح المتوقع +${res.profit} مون.` } : res;
    }
    case "cert_redeem": {
      const certId = resolveOwnedId(certificatesListShared(jid, { now }), body?.certId);
      if (!certId) return { ok: false, error: "📜 شهادة غير موجودة بهذا المعرّف — لم يُسترد شيء." };
      const res = await certificateRedeemShared(jid, certId, { now });
      return res.ok ? { ok: true, message: res.matured
        ? `📜 استرددت شهادتك: ${res.principal} + ربح ${res.profit} مون في حسابك.`
        : `📜 استرداد مبكر: رُدّ ${res.principal} مون بعد رسوم ${res.fee}.` } : res;
    }
    case "insurance_buy": {
      const res = await insuranceSubscribeShared(jid, { now });
      return res.ok ? { ok: true, message: `🛡️ فعّلت التأمين 7 أيام برسوم ${res.fee} مون — تعويض 80% عند سرقة ناجحة ضدك.` } : res;
    }
    case "remittance_schedule": {
      const amount = strictAmount(body?.amount);
      const hours = strictAmount(body?.hours);
      if (!amount || !hours || typeof body?.to !== "string" || (body?.repeat !== undefined && typeof body.repeat !== "string"))
        return { ok: false, error: "اكتب مستلماً ومبلغاً وساعات تأخير صحيحة للحوالة." };
      const limit = transferDailyState(db, jid, { now })?.limit ?? 0;
      if (amount > limit)
        return { ok: false, error: `مبلغ الحوالة يتجاوز حد التحويل اليومي الموحّد لمستواك (${limit.toLocaleString("en")} مون) — لن تُنفَّذ أبداً بهذا المبلغ، قسّمها أو ارفع مستواك.` };
      const res = await transferScheduleShared(jid, body.to, amount, hours, body?.repeat, { now });
      return res.ok ? { ok: true, message: `⏰ جدولت حوالة ${res.transfer.amount} مون إلى 🪪 ${res.transfer.toBankId} — التنفيذ ${new Date(res.transfer.execAt).toLocaleString("ar-EG-u-nu-latn")}.` } : res;
    }
    case "remittance_cancel": {
      const transferId = resolveOwnedId(listScheduledTransfers(jid, { now }), body?.transferId);
      if (!transferId) return { ok: false, error: "📅 حوالة مجدولة غير موجودة بهذا المعرّف — لم يُلغَ شيء." };
      const res = await cancelScheduledTransferShared(jid, transferId, { now });
      return res.ok ? { ok: true, message: `🚫 أُلغيت الحوالة المجدولة (${res.cancelled.amount} مون).` } : res;
    }
    case "robbery":
      return robbery(db, jid, body, { now });
    case "register": {
      const name = String(body?.name || "").replace(/[<>\u0000-\u001f]/g, "").trim().slice(0, 32);
      const age = Math.trunc(Number(body?.age));
      if (!name || /^[+\d][\d\s\-()]*$/.test(name)) return { ok: false, error: "اكتب اسماً صحيحاً للتسجيل." };
      if (!Number.isFinite(age) || age < 5 || age > 80) return { ok: false, error: "العمر بين 5 و80." };
      const user = ensureUserRecord(jid);
      user.name = name; user.age = age;
      db.touch?.();
      return { ok: true, message: `✅ سُجّلت باسم ${name} — أهلاً بك في الإمبراطورية.` };
    }
    case "unregister": {
      const user = db.users[jid] || {};
      if (!user.name && !user.age) return { ok: false, error: "لا يوجد تسجيل لحذفه." };
      delete user.name; delete user.age;
      db.touch?.();
      return { ok: true, message: "🗑️ حُذف تسجيلك — رصيدك وحسابك البنكي كما هما." };
    }
    default:
      return { ok: false, error: "عملية غير معروفة" };
  }
}

export const BANK_TOP_ACTIONS = Object.freeze([
  ...Object.keys(CORE_OPS),
  "hire", "job_apply", "salary", "resign", "shop_buy", "shop_sell", "shop_use",
  "gift_claim", "gift_send", "savings_deposit", "savings_withdraw",
  "goal_create", "goal_deposit", "goal_close", "cert_buy", "cert_redeem",
  "insurance_buy", "remittance_schedule", "remittance_cancel", "robbery",
  "register", "unregister",
]);

/**
 * معالج مسارات البنك/top. يُرجع true إن تولّى الطلب.
 * deps قابلة للحقن للاختبارات (db/lock) دون تشغيل البوت.
 */
export async function handleBankTopWebRequest(req, res, url, parts, deps = {}) {
  const db = deps.db ?? global.db;
  const lock = deps.withLock ?? withLock;
  const isPage = (req.method === "GET" || req.method === "HEAD") && parts.length === 1 &&
    ["bank", "bank-classic", "top"].includes(parts[0]);
  const isView = req.method === "GET" && parts.join("/") === "api/bank/view";
  const isOp = req.method === "POST" && parts.join("/") === "api/bank/op";
  const isTop = req.method === "GET" && parts.join("/") === "api/top";
  if (!isPage && !isView && !isOp && !isTop) return false;

  if (isPage) {
    if (parts[0] === "bank-classic") {
      // بنك واحد: الكلاسيكي يحوّل للجديد مع حفظ التوكن وكل الاستعلام
      const qs = url.searchParams.toString();
      res.writeHead(302, { Location: `/bank${qs ? `?${qs}` : ""}`, "Cache-Control": "no-store" });
      res.end();
      return true;
    }
    servePage(res, BANK_TOP_PAGE);
    return true;
  }

  let body = null;
  if (isOp) {
    try { body = JSON.parse((await readBody(req)) || "{}"); }
    catch { sendJson(res, 400, { ok: false, error: "JSON غير صالح" }); return true; }
  }
  const auth = authJid(url, body);
  if (!auth.ok) { sendJson(res, 401, { ok: false, error: auth.reason }); return true; }
  if (!db || typeof db !== "object") { sendJson(res, 503, { ok: false, error: "قاعدة البيانات غير جاهزة" }); return true; }
  const jid = auth.jid;
  ensureBankAccount(jid);

  try {
    if (isView) {
      const view = await runLocked(lock, `bank:${jid}`, () => buildUnifiedBankView(db, jid));
      if (view?.locked) { sendJson(res, 409, view); return true; }
      sendJson(res, 200, { ok: true, ...view });
      return true;
    }
    if (isTop) {
      const kind = url.searchParams.get("kind") === "power" ? "power" : "rich";
      const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit")) || 10));
      const top = buildTop(db, { kind, limit, me: jid });
      let avatars = new Map();
      try {
        const fetchAvatars = deps.getAvatarUrls ?? getAvatarUrls;
        avatars = await fetchAvatars(top.rows.map((r) => r.jid), {
          conn: deps.conn,
          timeoutMs: deps.avatarTimeoutMs,
          totalTimeoutMs: deps.avatarTotalTimeoutMs ?? 4000,
        }) || new Map();
      } catch { avatars = new Map(); }
      const avatarOf = (row) => {
        const raw = avatars instanceof Map ? avatars.get(row.jid) : avatars?.[row.jid];
        return safeAvatarUrl(raw, row.jid);
      };
      sendJson(res, 200, {
        ok: true, kind, total: top.total,
        rows: top.rows.map((r) => ({
          rank: r.rank,
          name: /^[+\d][\d\s\-()•]*$/.test(String(r.name || "")) ? "محارب" : r.name,
          value: r.value, medal: r.medal, level: r.level,
          avatar: avatarOf(r),
        })),
        me: top.me ? { rank: top.me.rank, value: top.me.value, inTop: top.me.inTop } : null,
      });
      return true;
    }
    // isOp — كل العمليات تحت قفل واحد للحساب + idempotency شامل
    const action = String(body?.action || "");
    if (!BANK_TOP_ACTIONS.includes(action)) {
      sendJson(res, 400, { ok: false, error: "عملية غير معروفة" });
      return true;
    }
    const rawKey = typeof body?.idemKey === "string" && body.idemKey
      ? body.idemKey.slice(0, 80)
      : (typeof req.headers?.["idempotency-key"] === "string" ? req.headers["idempotency-key"].slice(0, 80) : "");
    const idemKey = rawKey ? `web:${action}:${rawKey}` : undefined;
    const result = await runLocked(lock, `bank:op:${jid}`, async () => {
      const acc = ensureAccount(db, jid);
      if (idemKey && acc.idem?.[idemKey]) {
        const prev = acc.idem[idemKey];
        return { ok: true, duplicate: true, message: prev.message || "نُفّذت هذه العملية من قبل — لم يُخصم شيء مرتين." };
      }
      accrueSavingsInterest(db, jid);
      const out = await dispatchOp(db, jid, action, body, idemKey);
      if (idemKey && out?.ok) {
        acc.idem ??= {};
        acc.idem[idemKey] = {
          ok: true, amount: Number(out.amount) || 0, at: Date.now(),
          message: out.message || "تمت العملية بنجاح",
        };
        const keys = Object.keys(acc.idem);
        if (keys.length > 80) for (const k of keys.slice(0, keys.length - 80)) delete acc.idem[k];
        db.touch?.();
      }
      return out;
    });
    const cleanMsg = cleanNote(result?.message || result?.error || "", 300);
    sendJson(res, result?.ok ? 200 : 400, {
      ok: Boolean(result?.ok),
      message: cleanMsg,
      error: result?.ok ? undefined : (cleanMsg || "تعذّرت العملية"),
      duplicate: result?.duplicate || undefined,
      view: result?.ok ? buildUnifiedBankView(db, jid) : undefined,
    });
    return true;
  } catch (e) {
    console.error("[MUSASHI][bankTopWeb]", e?.stack || e);
    sendJson(res, 500, { ok: false, error: "تعذّر تنفيذ الطلب — لم يُخصم شيء" });
    return true;
  }
}
