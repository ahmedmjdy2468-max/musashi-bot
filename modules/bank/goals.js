/**
 * 🔱 MUSASHI BOT · modules/bank/goals.js
 * أهداف الادخار في بنك MUSASHI (إضافي بالكامل — لا يمس أي أمر قديم):
 * - .هدف_ادخار <اسم> <المبلغ> — إنشاء هدف ادخار.
 * - .هدف_ادخار ايداع <رقم> <مبلغ> — إيداع في هدف.
 * - .هدف_ادخار اغلاق <رقم> — إغلاق الهدف وسحب الادّخار للمحفظة.
 * - .اهدافي — عرض كل الأهداف مع نسبة التقدم.
 * نفس الدوال المشتركة تخدم صفحة الويب (/api/bank/goals) — بلا منطق مكرر.
 */
import {
  listGoals, goalCreate, goalDeposit, goalClose,
  GOAL_MAX_ACTIVE, GOAL_TARGET_MIN, GOAL_TARGET_MAX, GOAL_DEPOSIT_MIN,
} from "../../core/bankGoals.js";
import { strictAmount, resolveOwnedId } from "../../lib/bank/bankCore.js";

const fmt = (n) => Number(n || 0).toLocaleString("ar-EG");

function toLatinDigits(s) {
  return String(s || "").replace(/[\u0660-\u0669]/g, (d) => "\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669".indexOf(d));
}

function goalsListText(goals) {
  if (!goals.length) {
    return [
      "╭─┈─┈─⨠ 🎯 أهداف الادخار ⨠─┈─┈─╮",
      "│ لا تملك أهدافاً بعد.",
      "│ أنشئ هدفك: *.هدف_ادخار <اسم> <المبلغ>*",
      `│ (من ${fmt(GOAL_TARGET_MIN)} إلى ${fmt(GOAL_TARGET_MAX)} مون · حتى ${GOAL_MAX_ACTIVE} أهداف نشطة)`,
      "╰─┈─┈─⨠ ⚔️ ⨠─┈─┈─╯",
    ].join("\n");
  }
  const lines = goals.map((g, i) => {
    const pct = Math.min(100, Math.floor(((Number(g.saved) || 0) / Math.max(1, g.target)) * 100));
    const bar = "█".repeat(Math.round(pct / 10)) + "░".repeat(10 - Math.round(pct / 10));
    const state = g.completedAt ? "✅ مكتمل — أغلقه للسحب" : `${pct}%`;
    return `│ ${i + 1}. ${g.name}\n│    ${bar} ${fmt(g.saved)}/${fmt(g.target)} — ${state}`;
  });
  return ["╭─┈─┈─⨠ 🎯 أهداف الادخار ⨠─┈─┈─╮", ...lines, "╰─┈─┈─⨠ ⚔️ ⨠─┈─┈─╯",
    "> ايداع: *.هدف_ادخار ايداع <رقم> <مبلغ>* · إغلاق: *.هدف_ادخار اغلاق <رقم>*"].join("\n");
}

const handler = async (m, { command, text = "", args = [] }) => {
  const argv = (args && args.length ? args : String(text || "").trim().split(/\s+/)).filter(Boolean);

  if (command === "اهدافي") {
    return m.reply(goalsListText(listGoals(m.sender)));
  }

  const sub = (argv[0] || "").toLowerCase();
  if (sub === "ايداع" || sub === "إيداع") {
    const goalId = resolveOwnedId(listGoals(m.sender), toLatinDigits(argv[1]));
    const amount = strictAmount(toLatinDigits(argv[2]));
    if (!goalId || !amount) return m.reply("❌ هدف غير موجود أو مبلغ غير صحيح — اعرض أهدافك بـ *.اهدافي*. لم يُخصم شيء.");
    const res = await goalDeposit(m.sender, goalId, amount);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    const g = res.goal;
    return m.reply([
      "╭─┈─┈─⨠ 🎯 إيداع في الهدف ⨠─┈─┈─╮",
      `│ ✅ ${g.name}: *${fmt(g.saved)}/${fmt(g.target)}* مون`,
      `│ 🪙 المحفظة: ${fmt(res.wallet)} · 🏦 البنك: ${fmt(res.bank)}`,
      ...(res.completed ? ["│ 🎉 اكتمل الهدف! أغلقه الآن: *.هدف_ادخار اغلاق*"] : []),
      "╰─┈─┈─⨠ ⚔️ ⨠─┈─┈─╯",
    ].join("\n"));
  }

  if (sub === "اغلاق" || sub === "إغلاق") {
    const goalId = resolveOwnedId(listGoals(m.sender), toLatinDigits(argv[1]));
    if (!goalId) return m.reply("❌ هدف غير موجود بهذا الرقم — اعرض أهدافك بـ *.اهدافي*. لم يُغلق شيء.");
    const res = await goalClose(m.sender, goalId);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    return m.reply([
      "╭─┈─┈─⨠ 🎯 إغلاق هدف ⨠─┈─┈─╮",
      `│ 🏁 ${res.closed.name} — سُحب *${fmt(res.payout)}* مون إلى محفظتك`,
      `│ 🪙 المحفظة الآن: *${fmt(res.wallet)}* مون`,
      "╰─┈─┈─⨠ ⚔️ ⨠─┈─┈─╯",
    ].join("\n"));
  }

  const norm = toLatinDigits(argv.join(" "));
  if (/-\s*\d[\d,]*\s*$/.test(norm)) return m.reply("❌ المبلغ المستهدف يجب أن يكون موجباً — السالب لا يتحول لموجب.");
  const target = norm.match(/(\d[\d,]*)\s*$/);
  const name = (target ? norm.slice(0, target.index) : norm).trim();
  if (!name && !target) return m.reply(goalsListText(listGoals(m.sender)));
  const res = await goalCreate(m.sender, name, target ? target[1].replace(/,/g, "") : null);
  if (!res.ok) return m.reply(`❌ ${res.error}`);
  return m.reply([
    "╭─┈─┈─⨠ 🎯 هدف جديد ⨠─┈─┈─╮",
    `│ ✅ ${res.goal.name} — المستهدف: *${fmt(res.goal.target)}* مون`,
    `│ 📥 ابدأ الإيداع: *.هدف_ادخار ايداع 1 <مبلغ>* (أقل إيداع ${fmt(GOAL_DEPOSIT_MIN)})`,
    "╰─┈─┈─⨠ ⚔️ ⨠─┈─┈─╯",
  ].join("\n"));
};

handler.command = ["هدف_ادخار", "اهدافي"];
handler.usage = [".هدف_ادخار <اسم> <المبلغ>", ".اهدافي"];
handler.category = "bank";
handler.desc = "أهداف ادخار في بنك MUSASHI: أنشئ هدفاً بمبلغ مستهدف، أودع تدريجياً، وأغلق الهدف لسحب الادّخار إلى محفظتك.";
export default handler;
