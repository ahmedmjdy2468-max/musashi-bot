/**
 * 🔱 MUSASHI BOT · modules/bank/loans.js
 * نظام القروض والسداد: اقترض كوكيز بفائدة 10% وسدّد تدريجياً.
 * كل العمليات على السيرفر (UltraDB) مع قفل ضد السبق وسجل معاملات.
 */
import { IDENTITY } from "../../core/theme.js";
import { withLock } from "../../core/locks.js";
import { ensureUserRecord, syncUserRank } from "../../core/samurai.js";
import { recordTransaction } from "../../core/transactions.js";

export const LOAN_INTEREST_RATE = 0.10;
export const LOAN_MIN_AMOUNT = 100;
export const LOAN_BASE_LIMIT = 500;
export const LOAN_LIMIT_PER_LEVEL = 250;
export const LOAN_MAX_CAP = 10000;

export function maxLoanFor(user) {
  const rank = user ? syncUserRank(user) : { level: 0 };
  return Math.min(LOAN_MAX_CAP, LOAN_BASE_LIMIT + rank.level * LOAN_LIMIT_PER_LEVEL);
}

export function getLoanStatus(jid) {
  const user = global.db?.users?.[jid];
  const loan = user?.loan;
  if (!loan || Number(loan.debt || 0) <= 0) return { active: false };
  return { active: true, ...loan };
}

function parseAmount(raw) {
  const s = String(raw || "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[,_]/g, "").trim();
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
}

export async function takeLoan(jid, rawAmount, { now = Date.now() } = {}) {
  const { locked, result } = await withLock(`loan:${jid}`, () => {
    const user = ensureUserRecord(jid);
    if (!user) return { ok: false, error: "تعذّر تحديد حسابك." };

    const existing = Number(user.loan?.debt || 0);
    if (existing > 0) {
      return {
        ok: false,
        error: `⛔ لديك قرض قائم بمبلغ *${existing}* كوكيز (أصله ${user.loan.principal}). سدّده أولاً عبر *.سداد <مبلغ>* قبل قرض جديد.`,
      };
    }

    const amount = parseAmount(rawAmount);
    if (!amount) {
      return { ok: false, error: "💳 اكتب مبلغ القرض. مثال: *.قرض 500* — ولحدودك: *.ديوني*" };
    }

    const limit = maxLoanFor(user);
    if (amount < LOAN_MIN_AMOUNT) {
      return { ok: false, error: `📉 أقل مبلغ للقرض هو *${LOAN_MIN_AMOUNT}* كوكيز.` };
    }
    if (amount > limit) {
      return {
        ok: false,
        error: `🔒 حدّك الأقصى للقرض هو *${limit}* كوكيز (يتزايد مع مستواك). ارفع مستواك أو ابدأ بمبلغ أصغر. مثال: *.قرض ${limit}*`,
      };
    }

    const debt = Math.round(amount * (1 + LOAN_INTEREST_RATE));
    user.cookies = Number(user.cookies || 0) + amount;
    user.loan = { principal: amount, debt, at: now };
    recordTransaction(jid, { type: "loan_in", direction: "in", amount, note: `قرض (دين ${debt})`, at: now });
    global.db?.touch?.();
    return { ok: true, principal: amount, debt };
  });

  return locked ? { ok: false, error: "⏳ جاري معالجة طلب القرض، انتظر لحظة." } : result;
}

export async function repayLoan(jid, rawAmount, { now = Date.now() } = {}) {
  const { locked, result } = await withLock(`loan:${jid}`, () => {
    const user = ensureUserRecord(jid);
    if (!user) return { ok: false, error: "تعذّر تحديد حسابك." };

    const loan = user.loan;
    const debt = Number(loan?.debt || 0);
    if (!loan || debt <= 0) {
      return { ok: false, error: "✅ لا يوجد عليك دين! أنت نظيف السجل البنكي." };
    }

    const balance = Number(user.cookies || 0);
    let pay;
    const raw = String(rawAmount || "").trim();
    if (!raw || raw === "الكل" || raw === "كامل") {
      pay = Math.min(debt, balance);
    } else {
      pay = parseAmount(raw);
      if (pay === null) {
        return { ok: false, error: "💳 اكتب مبلغ السداد. مثال: *.سداد 200* أو *.سداد الكل* — لديك دين: *" + debt + "* كوكيز." };
      }
      pay = Math.min(pay, debt);
    }

    if (balance < LOAN_MIN_AMOUNT || pay <= 0) {
      return {
        ok: false,
        error: `🍪 رصيدك غير كافٍ للسداد (رصيدك: *${balance}* · دينك: *${debt}*). اكسب كوكيز عبر *.وظائف* والألعاب ثم أعد المحاولة.`,
      };
    }

    user.cookies = balance - pay;
    loan.debt = debt - pay;
    loan.paidAt = now;
    const cleared = loan.debt <= 0;
    if (cleared) user.loan = null;
    recordTransaction(jid, { type: "loan_repay", direction: "out", amount: pay, note: cleared ? "سداد كامل" : `سداد جزئي (متبقي ${loan.debt})`, at: now });
    global.db?.touch?.();
    return { ok: true, paid: pay, remaining: cleared ? 0 : loan.debt, cleared, balance: user.cookies };
  });

  return locked ? { ok: false, error: "⏳ جاري معالجة السداد، انتظر لحظة." } : result;
}

const handler = async (m, { command, text = "", prefix = "." }) => {
  const cmd = String(command || "").trim();

  if (cmd === "قرض") {
    const res = await takeLoan(m.sender, text);
    if (!res.ok) return m.reply(res.error);
    return m.reply([
      "╭─┰─┰─╼ 🏦 تم صرف القرض ╾─┰─┰─╮",
      `│ 💰 المبلغ المستلم: *${res.principal}* كوكيز`,
      `│ 📈 الفائدة: *${Math.round(LOAN_INTEREST_RATE * 100)}%* — دينك الإجمالي: *${res.debt}* كوكيز`,
      `│ 🛠️ السداد: *${prefix}سداد <مبلغ>* أو *${prefix}سداد الكل*`,
      `│ ⚠️ لا يمكنك طلب قرض جديد قبل سداد القائم.`,
      `╰─┰─┰─╼ ${IDENTITY.signature} ╾─┰─┰─╯`,
    ].join("\n"));
  }

  if (cmd === "سداد") {
    const res = await repayLoan(m.sender, text);
    if (!res.ok) return m.reply(res.error);
    if (res.cleared) {
      return m.reply([
        "╭─┰─┰─╼ 🎉 تم سداد كامل الدين ╾─┰─┰─╮",
        `│ ✅ سددت *${res.paid}* كوكيز — سجلك البنكي نظيف!`,
        `│ 🍪 رصيدك الحالي: *${res.balance}* كوكيز`,
        `╰─┰─┰─╼ ${IDENTITY.signature} ╾─┰─┰─╯`,
      ].join("\n"));
    }
    return m.reply([
      "✅ تم سداد جزئي بنجاح!",
      `│ 💰 المبلغ: *${res.paid}* كوكيز`,
      `│ 📉 المتبقي على دينك: *${res.remaining}* كوكيز`,
      `> أكمل السداد عبر: *${prefix}سداد الكل*`,
    ].join("\n"));
  }

  if (cmd === "ديوني" || cmd === "قرضي") {
    const st = getLoanStatus(m.sender);
    if (!st.active) {
      const user = ensureUserRecord(m.sender);
      return m.reply(
        `✅ لا يوجد عليك دين.\n> حدّك الأقصى للقرض: *${maxLoanFor(user)}* كوكيز — للتقديم: *${prefix}قرض <مبلغ>*`
      );
    }
    return m.reply([
      "╭─┰─┰─╼ 📋 حالة القرض ╾─┰─┰─╮",
      `│ 💸 الدين المتبقي: *${st.debt}* كوكيز (أصله ${st.principal})`,
      `│ 🛠️ السداد: *${prefix}سداد <مبلغ>* أو *${prefix}سداد الكل*`,
      `╰─┰─┰─╼ ${IDENTITY.signature} ╾─┰─┰─╯`,
    ].join("\n"));
  }
};

handler.command = ["ديوني", "قرضي"]; // قرض/سداد الجديدان في bank_ops بفوائد متوازنة
handler.category = "bank";
handler.usage = ["ديوني", "قرضي"]; // قرض/سداد في bank_ops — usage هنا لأوامر هذا الملف فقط
handler.desc = "نظام القروض: اقترض كوكيز بفائدة 10% حسب مستواك وسدّد تدريجياً";

export default handler;
