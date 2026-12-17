/**
 * 🔱 MUSASHI BOT · core/bankGoals.js
 * أهداف الادخار: أنشئ هدفاً بمبلغ مستهدف وأودع تدريجياً حتى اكتماله، ثم اسحب المبلغ كاملاً للمحفظة.
 * إضافي بالكامل فوق lib/bankWeb.js و core/bankAdvanced.js — بلا أي تعديل عليهما.
 * نفس الحساب البنكي الحقيقي (UltraDB: global.db.bank.accounts) مع حقل إضافي acc.goals.
 */
import { withLock } from "./locks.js";
import { ensureBankAccount, pushBankLog } from "../lib/bankWeb.js";
import { getBalance, setBalance } from "../lib/economy/currency.js";

export const GOAL_MAX_ACTIVE = 3;
export const GOAL_TARGET_MIN = 500;
export const GOAL_TARGET_MAX = 100_000;
export const GOAL_NAME_MAX = 24;
export const GOAL_DEPOSIT_MIN = 100;

function cleanText(value, maxLen) {
  return String(value || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, maxLen);
}

function goalsOf(acc) {
  acc.goals ??= [];
  if (!Array.isArray(acc.goals)) acc.goals = [];
  return acc.goals;
}

/** قائمة أهداف العضو (الأحدث أولاً). */
export function listGoals(jid, { now = Date.now() } = {}) {
  const acc = ensureBankAccount(jid, { now });
  if (!acc) return [];
  return goalsOf(acc)
    .slice()
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

/** إنشاء هدف ادخار جديد: .هدف_ادخار <الاسم> <المبلغ المستهدف> */
export async function goalCreate(jid, nameRaw, targetRaw, { now = Date.now() } = {}) {
  const name = cleanText(nameRaw, GOAL_NAME_MAX);
  const target = Math.floor(Number(targetRaw));
  if (!name) return { ok: false, error: "اكتب اسم الهدف. مثال: *.هدف_ادخار سياف ساموراي 5000*" };
  if (!Number.isFinite(target) || target < GOAL_TARGET_MIN || target > GOAL_TARGET_MAX) {
    return { ok: false, error: `المبلغ المستهدف يجب أن يكون بين ${GOAL_TARGET_MIN.toLocaleString("ar-EG")} و ${GOAL_TARGET_MAX.toLocaleString("ar-EG")} مون.` };
  }
  const { locked, result } = await withLock(`bank:web:${jid}`, () => {
    const acc = ensureBankAccount(jid, { now });
    if (!acc) return { ok: false, error: "حساب بنكي غير صالح." };
    const goals = goalsOf(acc);
    const active = goals.filter((g) => !g.completedAt);
    if (active.length >= GOAL_MAX_ACTIVE) {
      return { ok: false, error: `لديك ${GOAL_MAX_ACTIVE} أهداف نشطة — أغلق أحداً أولاً.` };
    }
    const goal = {
      id: `g${now.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`,
      name,
      target,
      saved: 0,
      createdAt: now,
      completedAt: 0,
    };
    goals.push(goal);
    pushBankLog(jid, { type: "goal_create", amount: 0, note: `هدف: ${name}` }, { now });
    global.db.touch?.();
    return { ok: true, goal };
  });
  if (locked) return { ok: false, error: "⏳ عملية بنكية جارية، انتظر لحظة." };
  return result;
}

/** إيداع في هدف: .هدف_ادخار ايداع <رقم> <مبلغ> — من المحفظة ثم البنك. */
export async function goalDeposit(jid, goalId, amount, { now = Date.now() } = {}) {
  const value = Math.floor(Number(amount));
  if (!Number.isFinite(value) || value < GOAL_DEPOSIT_MIN) {
    return { ok: false, error: `أقل إيداع ${GOAL_DEPOSIT_MIN.toLocaleString("ar-EG")} مون. مثال: *.هدف_ادخار ايداع 1 2000*` };
  }
  const { locked, result } = await withLock(`bank:web:${jid}`, () => {
    const acc = ensureBankAccount(jid, { now });
    if (!acc) return { ok: false, error: "حساب بنكي غير صالح." };
    const goals = goalsOf(acc);
    const index = Number.isInteger(Number(goalId)) && Number(goalId) >= 1 && !goals.some((g) => g.id === goalId)
      ? Number(goalId) - 1
      : goals.findIndex((g) => g.id === goalId);
    const goal = goals[index];
    if (!goal) return { ok: false, error: "لم أجد هذا الهدف — اعرض أهدافك أولاً." };
    if (goal.completedAt) return { ok: false, error: "هذا الهدف مكتمل — أغلقه لسحب المبلغ." };
    const user = global.db?.users?.[jid];
    if (!user) return { ok: false, error: "⚠️ تعذّر العثور على حسابك." };
    let wallet = getBalance(user);
    let bank = Number(acc.balance || 0);
    const remaining = Math.max(0, Number(goal.target) - Number(goal.saved || 0));
    const effective = Math.min(value, remaining);
    if (wallet + bank < effective) return { ok: false, error: `🪙 رصيدك لا يكفي (محفظة ${wallet} + بنك ${bank}) لإيداع *${value}*.` };
    const fromWallet = Math.min(wallet, effective);
    const fromBank = effective - fromWallet;
    wallet -= fromWallet;
    bank -= fromBank;
    setBalance(user, wallet);
    acc.balance = bank;
    goal.saved = Number(goal.saved || 0) + effective;
    const completed = goal.saved >= goal.target;
    if (completed) goal.completedAt = now;
    pushBankLog(jid, { type: completed ? "goal_done" : "goal_deposit", amount: -effective, note: `هدف: ${goal.name}` }, { now });
    global.db.touch?.();
    return { ok: true, goal: { ...goal }, wallet, bank, completed };
  });
  if (locked) return { ok: false, error: "⏳ عملية بنكية جارية، انتظر لحظة." };
  return result;
}

/** إغلاق هدف وسحب ما ادّخرته إلى المحفظة: .هدف_ادخار اغلاق <رقم> */
export async function goalClose(jid, goalId, { now = Date.now() } = {}) {
  const { locked, result } = await withLock(`bank:web:${jid}`, () => {
    const acc = ensureBankAccount(jid, { now });
    if (!acc) return { ok: false, error: "حساب بنكي غير صالح." };
    const goals = goalsOf(acc);
    const index = Number.isInteger(Number(goalId)) && Number(goalId) >= 1 && !goals.some((g) => g.id === goalId)
      ? Number(goalId) - 1
      : goals.findIndex((g) => g.id === goalId);
    if (index === -1) return { ok: false, error: "لم أجد هذا الهدف — اعرض أهدافك أولاً." };
    const goal = goals[index];
    const payout = Number(goal.saved || 0);
    if (payout > 0) {
      global.db.users[jid] ??= {};
      setBalance(global.db.users[jid], getBalance(global.db.users[jid]) + payout);
    }
    goals.splice(index, 1);
    pushBankLog(jid, { type: "goal_close", amount: payout, note: `إغلاق هدف: ${goal.name}` }, { now });
    global.db.touch?.();
    return { ok: true, closed: { ...goal }, payout, wallet: getBalance(global.db.users?.[jid]) };
  });
  if (locked) return { ok: false, error: "⏳ عملية بنكية جارية، انتظر لحظة." };
  return result;
}

/** إعادة ضبط حالة الاختبار. */
export function resetBankGoalsForTests() {
  if (global.db?.bank?.accounts) delete global.db.bank.accounts;
  if (global.db?.users) delete global.db.users;
}
