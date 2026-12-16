/**
 * 🏦 MUSASHI BOT · lib/bank/messages.js
 * رسائل واتساب للبنك بعملة المون 🪙 — بطاقة الحساب وكشف الحساب والمساعدة.
 * الصورة الذهبية العلوية للويب محفوظة حرفياً: /assets/musashi/sunset-samurai.webp
 * (lib/webgames/bank.html سطر hero-art) — لا تُستبدل ولا تُعدَّل.
 */
import { BANK } from "../economy/balance.js";
import { statement } from "./bankCore.js";
import { bankHelpFeatureLines } from "./features.js";

const fmt = (n) => Math.round(Number(n) || 0).toLocaleString("en");
const BORDER = "╭─┰─┰─╼ 🏦 بنك MUSASHI ╾─┰─┰─╮";
const FOOT = "╰─┰─┰─╼ MUSASHI · المون 🪙 ╾─┰─┰─╯";

export function bankCardText(view, { name = "" } = {}) {
  if (!view) return "⚠️ تعذّر فتح حسابك البنكي.";
  const lines = [BORDER];
  if (name) lines.push(`│ ⚔️ *${name}*`);
  lines.push(`│ 🪪 Bank ID: *${view.bankId || view.number}* — شاركه ليحوّل لك أي أحد دون رقمك`);
  lines.push(
    `│ 👛 المحفظة: *${fmt(view.wallet)}* مون`,
    `│ 🏦 الحساب: *${fmt(view.balance)}* مون`,
    `│ 🌱 الوديعة: *${fmt(view.savings)}* مون (+${fmt(view.savingsDailyInterest)}/يوم)`,
  );
  if (view.vault.amount > 0)
    lines.push(view.vault.matured
      ? `│ 🔐 الخزنة: *${fmt(view.vault.amount)}* مون — ناضجة! اسحبها بـ *.خزنة سحب*`
      : `│ 🔐 الخزنة: *${fmt(view.vault.amount)}* مون مقفلة حتى ${new Date(view.vault.lockedUntil).toLocaleDateString("ar-EG-u-nu-latn")}`);
  if (view.loan)
    lines.push(`│ 💳 قرض قائم: متبقٍّ *${fmt(view.loan.remaining)}* مون${view.loan.lateDays ? ` ⚠️ متأخر ${view.loan.lateDays} يوم` : ` · يستحق ${new Date(view.loan.dueAt).toLocaleDateString("ar-EG-u-nu-latn")}`}`);
  lines.push(
    `│ 👑 الثروة الصافية: *${fmt(view.netWorth)}* مون · ⭐ ائتمان ${view.credit.score}`,
    "│",
    `│ 📊 حدود اليوم — إيداع متبقٍّ ${fmt(view.limits.depositLeft)} · سحب ${fmt(view.limits.withdrawLeft)} · تحويل ${fmt(view.limits.transferLeft)}`,
    "│",
    "│ *.إيداع <مبلغ>* · *.سحب_بنك <مبلغ>*",
    "│ 💸 تحويل: *.تحويل_مون @عضو 500* · *.تحويل_مون MUS-7K4P-9QX2 500* · *.تحويل_مون 9689XXXXXX 500*",
    "│ *.وديعة <مبلغ>* · *.خزنة قفل <مبلغ> <أيام>* · *.قرض <مبلغ>* · *.سداد الكل*",
    "│ *.كشف* سجل عملياتك · *.توب* الصدارة · *.بنك* صفحة الويب",
    FOOT,
  );
  return lines.join("\n");
}

export function statementText(db, jid, opts = {}) {
  const st = statement(db, jid, opts);
  if (!st) return "⚠️ تعذّر فتح كشف الحساب.";
  const lines = ["╭─┰─┰─╼ 🧾 كشف حساب MUSASHI ╾─┰─┰─╮",
    `│ 👛 ${fmt(st.view.wallet)} · 🏦 ${fmt(st.view.balance)} · 🌱 ${fmt(st.view.savings)} · 👑 صافي ${fmt(st.view.netWorth)} مون`,
    "│"];
  lines.push(...(st.lines.length ? st.lines.map((l) => `│ ${l.replace(/^> /, "")}`) : ["│ (لا عمليات بعد — أول عملية ستُسجَّل هنا)"]));
  lines.push("│", `│ 📊 متبقٍّ اليوم: إيداع ${fmt(st.view.limits.depositLeft)} · سحب ${fmt(st.view.limits.withdrawLeft)} · تحويل ${fmt(st.view.limits.transferLeft)}`, FOOT);
  return lines.join("\n");
}

export function bankHelpText() {
  const terms = BANK.loanTerms.map((t) => `${t.days} يوم ${Math.round(t.rate * 1000) / 10}%`).join(" · ");
  return [
    BORDER,
    "│ 🪙 عملة الإمبراطورية: *المون* (文)",
    "│",
    `│ 🏦 *.إيداع <مبلغ|الكل>* — محفظة ← حساب (حد يومي ${fmt(BANK.depositDailyCap)})`,
    `│ 👛 *.سحب_بنك <مبلغ|الكل>* — حساب ← محفظة (حد يومي ${fmt(BANK.withdrawDailyCap)})`,
    `│ 💸 التحويل بثلاث طرق — رسوم ${BANK.transferFeeRate * 100}% بسقف ${BANK.transferFeeCap}، حد يومي حسب مستواك:`,
    "│    *.تحويل_مون @عضو 500* (منشن)",
    "│    *.تحويل_مون MUS-7K4P-9QX2 500* (Bank ID — يظهر لصاحبه في *.حسابي*)",
    "│    *.تحويل_مون 9689XXXXXX 500* (رقم هاتف كامل)",
    `│ 🌱 *.وديعة <مبلغ>* — فائدة شرائح حتى +${BANK.savingsDailyInterestCap} مون/يوم`,
    `│ 🔐 *.خزنة قفل <مبلغ> <1-${BANK.vaultMaxLockDays} يوم>* — مكافأة نضج، كسر مبكر برسوم ${BANK.vaultEarlyBreakFeeRate * 100}%`,
    `│ 💳 *.قرض <مبلغ> [أجل]* — ${terms} · سداد مبكر مجاناً`,
    "│ ✅ *.سداد <مبلغ|الكل>* · 🧾 *.كشف* · 👑 *.توب* · ⚔️ *.الأقوى*",
    "│ 🛡️ كل عملية مسجلة ومحمية من التكرار والاحتيال.",
    ...bankHelpFeatureLines(),
    FOOT,
  ].join("\n");
}

export default { bankCardText, statementText, bankHelpText };
