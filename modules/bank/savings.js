/**
 * 🔱 MUSASHI BOT · modules/bank/savings.js
 * الوديعة بأرباح في بنك MUSASHI:
 * - .وديعة <مبلغ> — إيداع من المحفظة ثم البنك (سقف 100,000).
 * - .سحب_الوديعة — سحب الوديعة كاملة إلى المحفظة.
 * - فائدة يومية بشرائح (حتى 90 مون/يوم) تُحتسب عن الأيام الكاملة عند أول عملية.
 * نفس الدوال المشتركة تُستخدم من صفحة البنك (/api/bank/action savings_*) — لا منطق مكرر.
 */
import { depositSavings, withdrawSavings, savingsInfo } from "../../lib/bankWeb.js";

const fmt = (n) => Number(n || 0).toLocaleString("ar-EG");

const handler = async (m, { command, text = "" }) => {
  if (command === "وديعة") {
    const amount = String(text || "").trim().replace(/[\u0660-\u0669]/g, (d) => "\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669".indexOf(d));
    const res = await depositSavings(m.sender, amount);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply([
      `╭─┈─┈─⟢ 🏦 وديعة MUSASHI ⟣─┈─┈─╮`,
      `┃ ✅ أودعت: *${fmt(res.deposited)}* مون`,
      ...(res.cappedByLimit ? [`┃ ⚠️ تم تقليص المبلغ لبلوغ سقف الوديعة`] : []),
      `┃ 💰 إجمالي وديعتك: *${fmt(res.savings)}* مون`,
      `┃ 👛 المحفظة: ${fmt(res.wallet)} · 🏦 البنك: ${fmt(res.bank)}`,
      `┃ 📈 فائدة يومية بشرائح حتى 90 مون/يوم تُحتسب تلقائياً`,
      `╰─┈─┈─⟢ ⚔️ ⟣─┈─┈─╯`,
    ].join("\n"));
  }

  if (command === "سحب_الوديعة") {
    const res = await withdrawSavings(m.sender);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply([
      `╭─┈─┈─⟢ 🏦 سحب الوديعة ⟣─┈─┈─╮`,
      `┃ 💸 سُحبت: *${fmt(res.withdrawn)}* مون إلى محفظتك`,
      ...(res.interest > 0 ? [`┃ 🎁 منها فائدة مستحقة: *+${fmt(res.interest)}* مون`] : []),
      `┃ 👛 محفظتك الآن: *${fmt(res.wallet)}* مون`,
      `╰─┈─┈─⟢ ⚔️ ⟣─┈─┈─╯`,
    ].join("\n"));
  }

  if (command === "وديعتي") {
    const info = savingsInfo(m.sender);
    const last = info.lastInterestAt ? new Date(info.lastInterestAt).toLocaleString("ar-EG") : "لم تبدأ بعد";
    return m.reply([
      `╭─┈─┈─⟢ 🏦 وديعتك ⟣─┈─┈─╮`,
      `┃ 💰 المبلغ: *${fmt(info.savings)}* / ${fmt(info.cap)} مون`,
      `┃ 📈 الربح: فائدة يومية بشرائح حتى 90 مون/يوم`,
      `┃ ⏰ آخر فائدة: ${last}`,
      `╰─┈─┈─⟢ ⚔️ ⟣─┈─┈─╯`,
      `> للسحب: *.سحب_الوديعة* · السجل: *.بنك*`,
    ].join("\n"));
  }
};

handler.command = ["سحب_الوديعة", "وديعتي"]; // وديعة الشرائح الجديدة في bank_ops
handler.usage = ["سحب_الوديعة", "وديعتي"]; // وديعة الشرائح في bank_ops
handler.example = ".وديعة 5000";
handler.category = "bank";
handler.desc = "وديعة بنكية بفائدة يومية بشرائح حتى 90 مون/يوم (سقف 100,000 مون) — الفائدة تُحتسب عن الأيام الكاملة عند أول عملية، مع سجل كامل في .بنك وصفحة البنك.";
handler.usePrefix = true;

export default handler;
