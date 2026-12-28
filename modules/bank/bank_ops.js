/**
 * 🏦 MUSASHI BOT · modules/bank/bank_ops.js
 * أوامر البنك في واتساب بعملة المون: إيداع/سحب/تحويل/وديعة/خزنة/قرض/سداد/كشف.
 * يحل محل منطق modules/bank/loans.js + savings.js عند الدمج (انظر README-MERGE.md).
 * القفل عبر withLock كما في بقية البوت؛ مفتاح idempotency من معرّف الرسالة يمنع التكرار.
 */
import { withLock } from "../../core/locks.js";
import {
  accountView, deposit, withdraw, transfer, transferByTarget, normalizeBankId, savingsDeposit, savingsWithdraw,
  accrueSavingsInterest, vaultLock, vaultWithdraw, takeLoan, repayLoan,
} from "../../lib/bank/bankCore.js";
import { bankCardText, statementText, bankHelpText } from "../../lib/bank/messages.js";
import { runIdempotent } from "../../lib/bank/idempotency.js";
import { recordVerifiedAlias, resolveCanonicalJid } from "../../lib/bank/identityMerge.js";

function parseTarget(m, args) {
  const mentioned = m.mentionedJid?.[0] || m.msg?.contextInfo?.mentionedJid?.[0];
  if (mentioned) return { jid: mentioned };
  const list = args || [];
  const idTok = list.find((a) => normalizeBankId(a) || /^mus/i.test(String(a).replace(/[\s-]/g, "")));
  if (idTok) return { raw: idTok };
  const num = list.find((a) => /^\+?\d{7,15}$/.test(String(a).replace(/[@\s]/g, "")));
  return num ? { raw: num } : null;
}
const transferAmount = (args, target) => (args || []).find((a) =>
  /^\d+$/.test(String(a)) && String(a) !== String(target?.raw ?? "").replace(/\D/g, ""));
const amountArg = (args) => (args || []).find((a) => a === "الكل" || /^\d+$/.test(String(a)));

const handler = async (m, { conn, args, command }) => {
  const db = global.db;
  // Verified same-event LID<->PN only (participantAlt/Pn, remoteJidAlt):
  // record the link, then act as canonical PN. No bare-digit guessing and
  // no automatic balance merge here — merging stays an explicit operation.
  recordVerifiedAlias(db, m);
  const actor = resolveCanonicalJid(db, m.sender);
  const cmd = String(command || "").trim();
  const idemKey = m.id ? `${cmd}:${m.id}` : undefined;
  // idempotency دائم مرتبط بالمبلغ والهدف: تكرار الرسالة يعيد الرد الأصلي
  // دون خصم ثانٍ، ونفس المفتاح بمبلغ/هدف مختلف تعارض صريح لا نجاح صامت.
  // withLock يرجع غلاف {locked, result} لا النتيجة نفسها — فكّه هنا حتى
  // يفحص المعالج res.ok/message/error الحقيقية ورد التكرار يصل للمستخدم.
  const run = async (op, amount, target, fn) => {
    const { locked, result } = await withLock(`bank:${actor}`, () =>
      runIdempotent(db, { actor, key: idemKey, op, amount, target }, fn));
    if (locked) return { ok: false, error: "⏳ عملية بنكية جارية — انتظر لحظة ثم أعد المحاولة." };
    return result;
  };

  try {
    if (cmd === "حسابي" || cmd === "رصيد_البنك") {
      accrueSavingsInterest(db, actor);
      return m.reply(bankCardText(accountView(db, actor), { name: m.pushName || "" }));
    }
    if (cmd === "مساعدة_البنك") return m.reply(bankHelpText());
    if (cmd === "كشف_حساب" || cmd === "سجل_البنك") return m.reply(statementText(db, actor));

    if (cmd === "إيداع") {
      const res = await run(cmd, amountArg(args), "", () => deposit(db, actor, amountArg(args), { idemKey }));
      return m.reply(res.ok ? res.message : `⚠️ ${res.error}`);
    }
    if (cmd === "سحب_بنك" || cmd === "سحب_من_البنك") {
      const res = await run(cmd, amountArg(args), "", () => withdraw(db, actor, amountArg(args), { idemKey }));
      return m.reply(res.ok ? res.message : `⚠️ ${res.error}`);
    }
    if (cmd === "تحويل_مون") {
      const target = parseTarget(m, args); if (target?.jid) target.jid = resolveCanonicalJid(db, target.jid);
      if (!target) return m.reply("💸 حوّل بمنشن أو Bank ID أو رقم:\n*.تحويل_مون @عضو 500*\n*.تحويل_مون MUS-7K4P-9QX2 500*\n*.تحويل_مون 9689XXXXXX 500*");
      const amount = transferAmount(args, target);
      const res = await run(cmd, amount, target.jid || target.raw, () => target.jid
        ? transfer(db, actor, target.jid, amount, { idemKey })
        : transferByTarget(db, actor, target.raw, amount, { idemKey }));
      if (!res.ok) return m.reply(`⚠️ ${res.error}`);
      // لا رقم هاتف في الرد — Bank ID المستلم فقط
      const toId = res.toBankId || (target.jid ? accountView(db, target.jid)?.bankId : null);
      return m.reply(toId && !res.message.includes(toId) ? `${res.message}\n> وصل إلى 🪪 *${toId}*` : res.message);
    }
    if (cmd === "وديعة") {
      const sub = String(args?.[0] || "");
      const res = await run(`${cmd}:${sub}`, amountArg(args), "", () => (sub === "سحب"
        ? savingsWithdraw(db, actor, amountArg(args.slice(1)), { idemKey })
        : savingsDeposit(db, actor, amountArg(args), { idemKey })));
      return m.reply(res.ok ? res.message : `⚠️ ${res.error}`);
    }
    if (cmd === "خزنة") {
      const sub = String(args?.[0] || "");
      let res;
      if (sub === "قفل") res = await run(`${cmd}:${sub}`, amountArg(args.slice(1)), args[2], () => vaultLock(db, actor, amountArg(args.slice(1)), args[2], { idemKey }));
      else if (sub === "سحب") res = await run(`${cmd}:${sub}`, "", "", () => vaultWithdraw(db, actor, { idemKey }));
      else if (sub === "كسر") res = await run(`${cmd}:${sub}`, "", "break", () => vaultWithdraw(db, actor, { idemKey, breakEarly: true }));
      else {
        const view = accountView(db, actor);
        return m.reply(view.vault.amount
          ? `🔐 خزنتك: *${view.vault.amount.toLocaleString("en")} مون* — ${view.vault.matured ? "ناضجة، اسحبها بـ *.خزنة سحب*" : `مقفلة حتى ${new Date(view.vault.lockedUntil).toLocaleDateString("ar-EG-u-nu-latn")} (كسر مبكر: *.خزنة كسر*)`}`
          : "🔐 خزنتك فارغة. اقفل موناً واربح مكافأة نضج: *.خزنة قفل 2000 14*");
      }
      return m.reply(res.ok ? res.message : `⚠️ ${res.error}`);
    }
    if (cmd === "قرض") {
      const res = await run(cmd, amountArg(args), args?.[1] || "", () => takeLoan(db, actor, amountArg(args), args?.[1], { idemKey }));
      return m.reply(res.ok ? res.message : `⚠️ ${res.error}`);
    }
    if (cmd === "سداد") {
      const res = await run(cmd, amountArg(args), "", () => repayLoan(db, actor, amountArg(args), { idemKey }));
      return m.reply(res.ok ? res.message : `⚠️ ${res.error}`);
    }
  } catch (e) {
    console.error("[MUSASHI][bank_ops]", e?.stack || e);
    return m.reply("❌ تعذّر تنفيذ عملية البنك — لم يُخصم شيء من رصيدك.");
  }
};

handler.command = ["حسابي", "رصيد_البنك", "مساعدة_البنك", "سجل_البنك", // كشف_حساب الموسّع في modules/bank/advanced.js — لا تعارض
  "إيداع", "سحب_بنك", "سحب_من_البنك", "تحويل_مون", "وديعة", "خزنة", "قرض", "سداد"];
handler.category = "bank";
handler.usage = ["إيداع <مبلغ>", "سحب_بنك <مبلغ>", "تحويل_مون @عضو|MUS-XXXX-XXXX|رقم <مبلغ>", "وديعة <مبلغ>",
  "خزنة قفل <مبلغ> <أيام>", "قرض <مبلغ> [7|14|30]", "سداد <مبلغ|الكل>", "سجل_البنك"];
handler.desc = "بنك المون: إيداع وسحب وتحويل ووديعة بفائدة شرائح وخزنة مقفلة وقروض عادلة وكشف حساب — بحدود يومية وحماية تكرار.";

export default handler;
