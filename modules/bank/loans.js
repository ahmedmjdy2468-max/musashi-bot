/**
 * 🔱 MUSASHI BOT · modules/bank/loans.js
 * نظام القروض والسداد: اقترض مون بفائدة 10% وسدّد تدريجياً.
 * كل العمليات على السيرفر (UltraDB) مع قفل ضد السبق وسجل معاملات.
 */
import { IDENTITY } from "../../core/theme.js";
import { withLock } from "../../core/locks.js";
import { ensureUserRecord, syncUserRank } from "../../core/samurai.js";
import { recordTransaction } from "../../core/transactions.js";
import {
  accountView, activeLoan, ensureAccount, takeLoan as coreTakeLoan,
  repayLoan as coreRepayLoan, walletOf,
} from "../../lib/bank/bankCore.js";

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
  // حالة القرض من سجل البنك الواحد (نفس ما تراه صفحة /bank) — لا user.loan موازٍ
  if (!global.db || !jid) return { active: false };
  ensureAccount(global.db, jid);
  const loan = activeLoan(global.db, jid);
  if (!loan) return { active: false };
  return { active: true, principal: loan.principal, debt: loan.remaining, total: loan.total, paid: loan.paid, dueAt: loan.dueAt || 0 };
}

function parseAmount(raw) {
  // صارم: رقم/نص أرقام فقط — [100]/سالب/كسري تُرفض ولا تتحول ضمنياً
  if (typeof raw === "number") return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  if (typeof raw !== "string") return null;
  const s = raw.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[,_]/g, "").trim();
  if (!/^[1-9]\d*$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

export async function takeLoan(jid, rawAmount, { now = Date.now() } = {}) {
  const amount = parseAmount(rawAmount);
  if (!amount) return { ok: false, error: "💳 اكتب مبلغ القرض. مثال: *.قرض 500* — ولحدودك: *.ديوني*" };
  const { locked, result } = await withLock(`bank:${jid}`, () =>
    coreTakeLoan(global.db, jid, amount, 14, { now }));
  if (locked) return { ok: false, error: "⏳ جاري معالجة طلب القرض، انتظر لحظة." };
  if (!result.ok) return result;
  return { ok: true, principal: result.amount, debt: result.total, message: result.message };
}

export async function repayLoan(jid, rawAmount, { now = Date.now() } = {}) {
  const raw = String(rawAmount || "").trim();
  const amount = (!raw || raw === "الكل" || raw === "كامل") ? "الكل" : parseAmount(raw);
  if (!amount) return { ok: false, error: "💳 اكتب مبلغ السداد. مثال: *.سداد 200* أو *.سداد الكل*" };
  const { locked, result } = await withLock(`bank:${jid}`, () =>
    coreRepayLoan(global.db, jid, amount, { now }));
  if (locked) return { ok: false, error: "⏳ جاري معالجة السداد، انتظر لحظة." };
  if (!result.ok) return result;
  return {
    ok: true, paid: result.amount, remaining: result.remaining, cleared: result.cleared,
    balance: walletOf(global.db?.users?.[jid]), message: result.message,
  };
}

const handler = async (m, { command, text = "", prefix = "." }) => {
  const cmd = String(command || "").trim();

  if (cmd === "قرض") {
    const res = await takeLoan(m.sender, text);
    if (!res.ok) return m.reply(res.error);
    return m.reply([
      "╭─┰─┰─╼ 🏦 تم صرف القرض ╾─┰─┰─╮",
      `│ 💰 المبلغ المستلم: *${res.principal}* مون`,
      `│ 📈 الفائدة: *${Math.round(LOAN_INTEREST_RATE * 100)}%* — دينك الإجمالي: *${res.debt}* مون`,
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
        `│ ✅ سددت *${res.paid}* مون — سجلك البنكي نظيف!`,
        `│ 🪙 رصيدك الحالي: *${res.balance}* مون`,
        `╰─┰─┰─╼ ${IDENTITY.signature} ╾─┰─┰─╯`,
      ].join("\n"));
    }
    return m.reply([
      "✅ تم سداد جزئي بنجاح!",
      `│ 💰 المبلغ: *${res.paid}* مون`,
      `│ 📉 المتبقي على دينك: *${res.remaining}* مون`,
      `> أكمل السداد عبر: *${prefix}سداد الكل*`,
    ].join("\n"));
  }

  if (cmd === "ديوني" || cmd === "قرضي") {
    const st = getLoanStatus(m.sender);
    if (!st.active) {
      const cap = accountView(global.db, m.sender)?.limits?.loanCap ?? 0;
      return m.reply(
        `✅ لا يوجد عليك دين.\n> حدّك الأقصى للقرض: *${cap}* مون — للتقديم: *${prefix}قرض <مبلغ>*`
      );
    }
    return m.reply([
      "╭─┰─┰─╼ 📋 حالة القرض ╾─┰─┰─╮",
      `│ 💸 الدين المتبقي: *${st.debt}* مون (أصله ${st.principal})`,
      `│ 🛠️ السداد: *${prefix}سداد <مبلغ>* أو *${prefix}سداد الكل*`,
      `╰─┰─┰─╼ ${IDENTITY.signature} ╾─┰─┰─╯`,
    ].join("\n"));
  }
};

handler.command = ["ديوني", "قرضي"]; // قرض/سداد الجديدان في bank_ops بفوائد متوازنة
handler.category = "bank";
handler.usage = ["ديوني", "قرضي"]; // قرض/سداد في bank_ops — usage هنا لأوامر هذا الملف فقط
handler.desc = "حالة قرضك من بنك المون الموحّد — نفس دين صفحة البنك";

export default handler;
