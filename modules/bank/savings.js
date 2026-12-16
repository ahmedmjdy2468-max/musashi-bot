/**
 * 🔱 MUSASHI BOT · modules/bank/savings.js
 * الوديعة بأرباح في بنك MUSASHI:
 * - .وديعة <مبلغ> — إيداع من المحفظة ثم البنك (سقف 100,000).
 * - .سحب_الوديعة — سحب الوديعة كاملة إلى المحفظة.
 * - ربح يومي 3% يُحتسب عند أول عملية بعد مرور 24 ساعة (lastInterestAt).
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
      `┃ ✅ أودعت: *${fmt(res.deposited)}* كوكيز`,
      ...(res.cappedByLimit ? [`┃ ⚠️ تم تقليص المبلغ لبلوغ سقف الوديعة`] : []),
      `┃ 💰 إجمالي وديعتك: *${fmt(res.savings)}* كوكيز`,
      `┃ 👛 المحفظة: ${fmt(res.wallet)} · 🏦 البنك: ${fmt(res.bank)}`,
      `┃ 📈 ربح يومي 3% يُحتسب تلقائياً بعد 24 ساعة`,
      `╰─┈─┈─⟢ ⚔️ ⟣─┈─┈─╯`,
    ].join("\n"));
  }

  if (command === "سحب_الوديعة") {
    const res = await withdrawSavings(m.sender);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply([
      `╭─┈─┈─⟢ 🏦 سحب الوديعة ⟣─┈─┈─╮`,
      `┃ 💸 سُحبت: *${fmt(res.withdrawn)}* كوكيز إلى محفظتك`,
      ...(res.interest > 0 ? [`┃ 🎁 منها فائدة مستحقة: *+${fmt(res.interest)}* كوكيز`] : []),
      `┃ 👛 محفظتك الآن: *${fmt(res.wallet)}* كوكيز`,
      `╰─┈─┈─⟢ ⚔️ ⟣─┈─┈─╯`,
    ].join("\n"));
  }

  if (command === "وديعتي") {
    const info = savingsInfo(m.sender);
    const last = info.lastInterestAt ? new Date(info.lastInterestAt).toLocaleString("ar-EG") : "لم تبدأ بعد";
    return m.reply([
      `╭─┈─┈─⟢ 🏦 وديعتك ⟣─┈─┈─╮`,
      `┃ 💰 المبلغ: *${fmt(info.savings)}* / ${fmt(info.cap)} كوكيز`,
      `┃ 📈 الربح: 3% يومياً (بعد 24 ساعة من آخر احتساب)`,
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
handler.desc = "وديعة بنكية بعائد يومي 3% (سقف 100,000 كوكيز) — الفائدة تُحتسب عند أول عملية بعد 24 ساعة، مع سجل كامل في .بنك وصفحة البنك.";
handler.usePrefix = true;

export default handler;
