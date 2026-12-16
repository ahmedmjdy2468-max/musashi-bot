/**
 * 🏦 MUSASHI BOT · modules/bank/bank_ops.js
 * أوامر البنك في واتساب بعملة المون: إيداع/سحب/تحويل/وديعة/خزنة/قرض/سداد/كشف.
 * يحل محل منطق modules/bank/loans.js + savings.js عند الدمج (انظر README-MERGE.md).
 * القفل عبر withLock كما في بقية البوت؛ مفتاح idempotency من معرّف الرسالة يمنع التكرار.
 */
import { withLock } from "../../core/locks.js";
import {
  accountView, deposit, withdraw, transfer, savingsDeposit, savingsWithdraw,
  accrueSavingsInterest, vaultLock, vaultWithdraw, takeLoan, repayLoan,
} from "../../lib/bank/bankCore.js";
import { bankCardText, statementText, bankHelpText } from "../../lib/bank/messages.js";

function parseTarget(m, args) {
  const mentioned = m.mentionedJid?.[0] || m.msg?.contextInfo?.mentionedJid?.[0];
  if (mentioned) return mentioned;
  const num = (args || []).find((a) => /^\+?\d{7,15}$/.test(String(a).replace(/[@\s]/g, "")));
  return num ? `${String(num).replace(/\D/g, "")}@s.whatsapp.net` : null;
}
const amountArg = (args) => (args || []).find((a) => a === "الكل" || /^\d+$/.test(String(a)));

const handler = async (m, { conn, args, command }) => {
  const db = global.db;
  const cmd = String(command || "").trim();
  const idemKey = m.id ? `${cmd}:${m.id}` : undefined;
  const run = (fn) => withLock(`bank:${m.sender}`, () => fn());

  try {
    if (cmd === "حسابي" || cmd === "رصيد_البنك") {
      accrueSavingsInterest(db, m.sender);
      return m.reply(bankCardText(accountView(db, m.sender), { name: m.pushName || "" }));
    }
    if (cmd === "مساعدة_البنك") return m.reply(bankHelpText());
    if (cmd === "كشف_حساب" || cmd === "سجل_البنك") return m.reply(statementText(db, m.sender));

    if (cmd === "إيداع") {
      const res = await run(() => deposit(db, m.sender, amountArg(args), { idemKey }));
      return m.reply(res.ok ? res.message : `⚠️ ${res.error}`);
    }
    if (cmd === "سحب_بنك" || cmd === "سحب_من_البنك") {
      const res = await run(() => withdraw(db, m.sender, amountArg(args), { idemKey }));
      return m.reply(res.ok ? res.message : `⚠️ ${res.error}`);
    }
    if (cmd === "تحويل_مون") {
      const target = parseTarget(m, args);
      if (!target) return m.reply("💸 منشن العضو واكتب المبلغ. مثال: *.تحويل_مون @عضو 500*");
      const res = await run(() => transfer(db, m.sender, target, amountArg(args), { idemKey }));
      if (!res.ok) return m.reply(`⚠️ ${res.error}`);
      await conn.sendMessage(m.chat, { text: `${res.message}\n> وصل إلى @${target.split("@")[0]}`, mentions: [target] }, { quoted: m }).catch(() => m.reply(res.message));
      return;
    }
    if (cmd === "وديعة") {
      const sub = String(args?.[0] || "");
      const res = await run(() => (sub === "سحب"
        ? savingsWithdraw(db, m.sender, amountArg(args.slice(1)), { idemKey })
        : savingsDeposit(db, m.sender, amountArg(args), { idemKey })));
      return m.reply(res.ok ? res.message : `⚠️ ${res.error}`);
    }
    if (cmd === "خزنة") {
      const sub = String(args?.[0] || "");
      let res;
      if (sub === "قفل") res = await run(() => vaultLock(db, m.sender, amountArg(args.slice(1)), args[2], { idemKey }));
      else if (sub === "سحب") res = await run(() => vaultWithdraw(db, m.sender, { idemKey }));
      else if (sub === "كسر") res = await run(() => vaultWithdraw(db, m.sender, { idemKey, breakEarly: true }));
      else {
        const view = accountView(db, m.sender);
        return m.reply(view.vault.amount
          ? `🔐 خزنتك: *${view.vault.amount.toLocaleString("en")} مون* — ${view.vault.matured ? "ناضجة، اسحبها بـ *.خزنة سحب*" : `مقفلة حتى ${new Date(view.vault.lockedUntil).toLocaleDateString("ar-EG-u-nu-latn")} (كسر مبكر: *.خزنة كسر*)`}`
          : "🔐 خزنتك فارغة. اقفل موناً واربح مكافأة نضج: *.خزنة قفل 2000 14*");
      }
      return m.reply(res.ok ? res.message : `⚠️ ${res.error}`);
    }
    if (cmd === "قرض") {
      const res = await run(() => takeLoan(db, m.sender, amountArg(args), args?.[1], { idemKey }));
      return m.reply(res.ok ? res.message : `⚠️ ${res.error}`);
    }
    if (cmd === "سداد") {
      const res = await run(() => repayLoan(db, m.sender, amountArg(args), { idemKey }));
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
handler.usage = ["إيداع <مبلغ>", "سحب_بنك <مبلغ>", "تحويل_مون @عضو <مبلغ>", "وديعة <مبلغ>",
  "خزنة قفل <مبلغ> <أيام>", "قرض <مبلغ> [7|14|30]", "سداد <مبلغ|الكل>", "سجل_البنك"];
handler.desc = "بنك المون: إيداع وسحب وتحويل ووديعة بفائدة شرائح وخزنة مقفلة وقروض عادلة وكشف حساب — بحدود يومية وحماية تكرار.";

export default handler;
