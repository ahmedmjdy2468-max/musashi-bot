/**
 * 💼 MUSASHI BOT · modules/bank/advanced.js
 * البنك المتقدم داخل المحادثة — نفس دوال core/bankAdvanced.js حرفياً (نفس منطق الويب):
 * - .شهادة <مبلغ> <آجل 3|7|14>  — شراء شهادة إيداع بأرباح 5%/8%/12% (سقف 50,000).
 * - .شهاداتي [استرداد <رقم>]    — شهاداتي النشطة / استرداد شهادة (قبل الأجل = رسوم 10%).
 * - .تأمين [اشتراك]             — تأمين 7 أيام برسوم 1500 — يعوّض 80% من سرقة ناجحة.
 * - .حوالة @عضو <مبلغ> <ساعات> [مرة|يومي|اسبوعي] — حوالة مجدولة (رسوم 2% عند التنفيذ).
 * - .حوالاتي [الغاء <رقم>]      — حوالاتي المجدولة / إلغاء واحدة.
 * - .كشف_حساب [أيام] [نوع]      — كشف حساب موسّع مع إجماليات (افتراضي 7 أيام).
 * في المجموعات: روابط الويب في الخاص فقط + إشعار نصي بلا روابط (نمط البوابات).
 */
import { IDENTITY } from "../../core/theme.js";
import { MENU_BORDER, creditLine } from "../../core/menuStyle.js";
import {
  certificateBuyShared,
  certificateRedeemShared,
  certificatesListShared,
  CERT_TERMS,
  CERT_MIN,
  CERT_MAX,
  CERT_MAX_ACTIVE,
  CERT_EARLY_FEE_RATE,
  insuranceSubscribeShared,
  insuranceStatusShared,
  insuranceCoverTheftLoss,
  INSURANCE_FEE,
  INSURANCE_PAYOUT_RATE,
  INSURANCE_MAX_PAYOUT,
  transferScheduleShared,
  listScheduledTransfers,
  cancelScheduledTransferShared,
  TRANSFER_MIN,
  TRANSFER_MAX,
  TRANSFER_FEE_RATE,
  TRANSFER_MAX_ACTIVE,
  getStatement,
  checkBankAdvRate,
} from "../../core/bankAdvanced.js";
import { ensureBankAccount } from "../../lib/bankWeb.js";
import { strictAmount, resolveOwnedId, transferDailyState } from "../../lib/bank/bankCore.js";

const fmt = (n) => Number(n || 0).toLocaleString("ar-EG");
const norm = (s) =>
  String(s || "").trim()
    .replace(/[\u064B-\u065F\u0640]/g, "")
    .replace(/[\u0623\u0625\u0622]/g, "\u0627")
    .replace(/\u0629/g, "\u0647")
    .toLowerCase();

function rateBlocked() {
  return "⏳ عمليات بنكية كثيرة في دقيقة واحدة — خذ نفساً وعُد بعد لحظات.";
}

/** معرّف عنصر مملوك: حقيقي أو ترتيبي صحيح؛ الوهمي يُرفض ولا يصيب الأول.
 * بلا معرّف: عنصر وحيد فقط يُقبل (راحة قديمة)، وأكثر من واحد يطلب الرقم. */
function ownedSelector(list, raw) {
  if (!raw) return list.length === 1 ? list[0].id : null;
  return resolveOwnedId(list, raw);
}

function dueIn(ms) {
  if (ms <= 0) return "استحقّت!";
  const h = Math.floor(ms / 3_600_000);
  const d = Math.floor(h / 24);
  if (d >= 1) return `بعد ${d} يوم و${h % 24} ساعة`;
  return `بعد ${h} ساعة و${Math.floor((ms % 3_600_000) / 60_000)} دقيقة`;
}

const handler = async (m, { conn, command, text = "" }) => {
  const args = String(text || "").trim().split(/\s+/).filter(Boolean);
  /* ───── شهادات الإيداع ───── */
  if (command === "شهادة" || command === "شهاده") {
    const rate = checkBankAdvRate(m.sender);
    if (!rate.allowed) return m.reply(rateBlocked());
    const amount = strictAmount(args[0]);
    const termDays = strictAmount(args[1]);
    if (!amount || !termDays) return m.reply(`❌ اكتب مبلغاً وآجلاً صحيحين. مثال: *.شهادة 5000 7*`);
    const res = await certificateBuyShared(m.sender, amount, termDays);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    const c = res.certificate;
    return m.reply([
      `╭─┈─┈─⍟📜⍟─┈─┈─╮`,
      `│ ✅ شهادة إيداع MUSASHI`,
      `╰─┈─┈─⍟📜⍟─┈─┈─╯`,
      ``,
      `> 💰 *المبلغ:* ${fmt(c.amount)} مون`,
      `> ⏳ *الآجل:* ${c.termDays} أيام (${Math.round(c.rate * 100)}%)`,
      `> 🎁 *الربح عند الاستحقاق:* +${fmt(res.profit)} مون`,
      `> 📅 *الاستحقاق:* ${new Date(c.maturesAt).toLocaleDateString("ar-EG")}`,
      `> 🏦 *رصيد البنك الآن:* ${fmt(res.remainingBank)}`,
      ``,
      `> 📌 الاسترداد المبكر يخصم ${Math.round(CERT_EARLY_FEE_RATE * 100)}% من الأصل بلا ربح`,
      `> 🧾 الاسترداد: *.شهاداتي استرداد*`,
    ].join("\n"));
  }

  if (command === "شهاداتي") {
    const sub = norm(args[0] || "");
    if (sub === "استرداد" || sub === "استرد") {
      const rate = checkBankAdvRate(m.sender);
      if (!rate.allowed) return m.reply(rateBlocked());
      const certId = ownedSelector(certificatesListShared(m.sender), args[1] || "");
      if (!certId) return m.reply("❌ شهادة غير موجودة بهذا الرقم — اعرض شهاداتك بـ *.شهاداتي* ثم استردد برقمها. لم يُسترد شيء.");
      const res = await certificateRedeemShared(m.sender, certId);
      if (!res.ok) return m.reply(`❌ ${res.error}`);
      return m.reply([
        `╭─┈─┈─⍟🏦⍟─┈─┈─╮`,
        `│ ${res.matured ? "✅ استرداد شهادة مستحقة" : "⚠️ استرداد مبكر (بخصم رسوم)"}`,
        `╰─┈─┈─⍟🏦⍟─┈─┈─╯`,
        ``,
        `> 💰 *الأصل المُعاد:* ${fmt(res.principal)} مون`,
        ...(res.profit > 0 ? [`> 🎁 *الربح:* +${fmt(res.profit)} مون`] : res.fee > 0 ? [`> ✂️ *رسوم الاسترداد المبكر:* -${fmt(res.fee)} مون`] : []),
        `> 🏦 *رصيد البنك الآن:* ${fmt(res.remainingBank)} مون`,
      ].join("\n"));
    }
    const list = certificatesListShared(m.sender);
    if (!list.length) {
      return m.reply(`📜 لا تملك شهادات إيداع بعد.\n> الشراء: *.شهادة <مبلغ> <آجل 3|7|14>*\n> الآجال: ${CERT_TERMS.map((t) => `${t.days} أيام (${Math.round(t.rate * 100)}%)`).join(" · ")}`);
    }
    const lines = list.map((c, i) =>
      `> ${i + 1}) ${c.matured ? "✅ مستحقة" : "⏳"} ${fmt(c.amount)} مون · ${c.termDays} أيام · ربح +${fmt(c.profit)} · ${c.matured ? "جاهزة للاسترداد" : dueIn(c.remainingMs)}`);
    return m.reply([
      `╭─┈─┈─⍟📜⍟─┈─┈─╮`,
      `│ 📜 شهاداتك (${list.length}/${CERT_MAX_ACTIVE})`,
      `╰─┈─┈─⍟📜⍟─┈─┈─╯`,
      ``,
      ...lines,
      ``,
      `> 🧾 الاسترداد: *.شهاداتي استرداد <رقم>*`,
    ].join("\n"));
  }

  /* ───── التأمين ───── */
  if (command === "تأمين" || command === "تامين") {
    const sub = norm(args[0] || "");
    if (sub === "اشتراك" || sub === "شراء" || sub === "تشغيل") {
      const rate = checkBankAdvRate(m.sender);
      if (!rate.allowed) return m.reply(rateBlocked());
      const res = await insuranceSubscribeShared(m.sender);
      if (!res.ok) return m.reply(`❌ ${res.error}`);
      return m.reply([
        `╭─┈─┈─⍟🛡️⍟─┈─┈─╮`,
        `│ 🛡️ تأمين MUSASHI مُفعَّل`,
        `╰─┈─┈─⍟🛡️⍟─┈─┈─╯`,
        ``,
        `> 💰 *الرسوم:* ${fmt(res.fee)} مون`,
        `> 📅 *ينتهي:* ${new Date(res.until).toLocaleDateString("ar-EG")}`,
        `> 🎁 *التعويض:* ${Math.round(INSURANCE_PAYOUT_RATE * 100)}% من نقاط مأخوذة بسرقة ناجحة (حتى ${fmt(INSURANCE_MAX_PAYOUT)} نقطة)`,
        ``,
        `> 🧾 الحالة: *.تأمين*`,
      ].join("\n"));
    }
    const st = insuranceStatusShared(m.sender);
    if (!st.active) {
      return m.reply([
        `╭─┈─┈─⍟🛡️⍟─┈─┈─╮`,
        `│ 🛡️ تأمين MUSASHI`,
        `╰─┈─┈─⍟🛡️⍟─┈─┈─╯`,
        ``,
        `> ❌ *حالتك:* غير مؤمَّن`,
        `> 💰 *الرسوم:* ${fmt(INSURANCE_FEE)} مون لمدة 7 أيام`,
        `> 🎁 *التعويض:* ${Math.round(INSURANCE_PAYOUT_RATE * 100)}% من أي نقاط تُسرق منك (حتى ${fmt(INSURANCE_MAX_PAYOUT)})`,
        ``,
        `> ✅ للاشتراك: *.تأمين اشتراك*`,
      ].join("\n"));
    }
    return m.reply([
      `╭─┈─┈─⍟🛡️⍟─┈─┈─╮`,
      `│ 🛡️ تأمينك نشط`,
      `╰─┈─┈─⍟🛡️⍟─┈─┈─╯`,
      ``,
      `> 📅 *ينتهي:* ${new Date(st.until).toLocaleDateString("ar-EG")} (${dueIn(st.remainingMs)})`,
      `> 🧾 *مطالبات سابقة:* ${st.claims}`,
      ``,
      `> 💡 أي سرقة ناجحة ضدك تُعوَّض تلقائياً 80%.`,
    ].join("\n"));
  }

  /* ───── الحوالة المجدولة ───── */
  if (command === "حوالة" || command === "حواله") {
    if (!args.length) {
      return m.reply([
        `╭─┈─┈─⍟💸⍟─┈─┈─╮`,
        `│ 💸 الحوالة المجدولة`,
        `╰─┈─┈─⍟💸⍟─┈─┈─╯`,
        ``,
        `> 📌 الصيغة: *.حوالة @عضو <مبلغ> <ساعات> [مرة|يومي|اسبوعي]*`,
        `> 💡 مثال: *.حوالة @أحمد 1000 24 يومي*`,
        `> 💰 الحدود: ${fmt(TRANSFER_MIN)} — ${fmt(TRANSFER_MAX)} مون · رسوم ${Math.round(TRANSFER_FEE_RATE * 100)}% عند التنفيذ`,
        `> 🧾 حوالاتك: *.حوالاتي*`,
      ].join("\n"));
    }
    const rate = checkBankAdvRate(m.sender);
    if (!rate.allowed) return m.reply(rateBlocked());
    const target = m.mentionedJid?.[0] || (args[0] && /^\d+$/.test(args[0]) ? `${args[0]}@s.whatsapp.net` : args[0] || null);
    const amount = strictAmount(args[1]);
    const delay = strictAmount(args[2]);
    const repeat = args[3] || "";
    if (!amount || !delay) return m.reply("❌ اكتب مبلغاً وساعات تأخير صحيحة. مثال: *.حوالة @أحمد 1000 24 يومي*");
    const limit = transferDailyState(global.db, m.sender)?.limit ?? 0;
    if (amount > limit) return m.reply(`❌ مبلغ الحوالة يتجاوز حد التحويل اليومي الموحّد لمستواك (${fmt(limit)} مون) — لن تُنفَّذ أبداً بهذا المبلغ، قسّمها أو ارفع مستواك.`);
    const res = await transferScheduleShared(m.sender, target, amount, delay, repeat);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    const t = res.transfer;
    return m.reply([
      `╭─┈─┈─⍟💸⍟─┈─┈─╮`,
      `│ ✅ حوالة مجدولة`,
      `╰─┈─┈─⍟💸⍟─┈─┈─╯`,
      ``,
      `> 👤 *إلى:* @${t.to.split("@")[0]}`,
      `> 💰 *المبلغ:* ${fmt(t.amount)} مون (رسوم ${fmt(t.fee)})`,
      `> ⏰ *التنفيذ:* ${new Date(t.execAt).toLocaleString("ar-EG")}`,
      `> 🔁 *التكرار:* ${t.repeat === "daily" ? "يومي" : t.repeat === "weekly" ? "أسبوعي" : "مرة واحدة"}`,
      ``,
      `> ⚠️ يجب أن يكون رصيدك كافياً لحظة التنفيذ`,
      `> 🧾 الإدارة: *.حوالاتي*`,
    ].join("\n"));
  }

  if (command === "حوالاتي" || command === "حوالات") {
    const sub = norm(args[0] || "");
    if (sub === "الغاء" || sub === "الغاء" || sub === "ازالة") {
      const rate = checkBankAdvRate(m.sender);
      if (!rate.allowed) return m.reply(rateBlocked());
      const transferId = ownedSelector(listScheduledTransfers(m.sender), args[1] || "");
      if (!transferId) return m.reply("❌ حوالة مجدولة غير موجودة بهذا الرقم — اعرض حوالاتك بـ *.حوالاتي* ثم ألغِ برقمها. لم يُلغَ شيء.");
      const res = await cancelScheduledTransferShared(m.sender, transferId);
      if (!res.ok) return m.reply(`❌ ${res.error}`);
      return m.reply(`✅ أُلغيت الحوالة (${fmt(res.cancelled.amount)} مون إلى @${res.cancelled.to.split("@")[0]}).`);
    }
    const list = listScheduledTransfers(m.sender);
    if (!list.length) {
      return m.reply(`📅 لا تملك حوالات مجدولة.\n> الجدولة: *.حوالة @عضو <مبلغ> <ساعات> [مرة|يومي|اسبوعي]*`);
    }
    const lines = list.map((t, i) =>
      `> ${i + 1}) ${t.due ? "⏰ مستحقة الآن" : "⏳"} ${fmt(t.amount)} مون → @${t.to.split("@")[0]} · ${t.repeat === "daily" ? "يومي" : t.repeat === "weekly" ? "أسبوعي" : "مرة"} · ${new Date(t.execAt).toLocaleString("ar-EG")}`);
    return m.reply([
      `╭─┈─┈─⍟💸⍟─┈─┈─╮`,
      `│ 💸 حوالاتك المجدولة (${list.length}/${TRANSFER_MAX_ACTIVE})`,
      `╰─┈─┈─⍟💸⍟─┈─┈─╯`,
      ``,
      ...lines,
      ``,
      `> 🧾 الإلغاء: *.حوالاتي الغاء <رقم>*`,
    ].join("\n"));
  }

  /* ───── كشف الحساب الموسّع ───── */
  if (command === "كشف_حساب" || command === "كشف_الحساب") {
    const days = Math.max(1, Math.min(90, Number(args[0]) || 7));
    const type = args[1] ? norm(args[1]) : null;
    const st = getStatement(m.sender, { days, type });
    const acc = ensureBankAccount(m.sender);
    const lines = st.entries.slice(0, 15).map((e) => {
      const d = new Date(e.at).toLocaleDateString("ar-EG", { day: "numeric", month: "numeric" });
      const sign = Number(e.amount) >= 0 ? "+" : "";
      return `> ${d} · ${e.type} · ${sign}${fmt(e.amount)}${e.note ? ` — ${e.note}` : ""}`;
    });
    return m.reply([
      `╭─┈─┈─⍟🧾⍟─┈─┈─╮`,
      `│ 🧾 كشف حساب MUSASHI`,
      `╰─┈─┈─⍟🧾⍟─┈─┈─╯`,
      ``,
      `> 🏦 *رقم الحساب:* ${acc?.number || "—"}`,
      `> 📆 *النطاق:* آخر ${st.days} يوم · النوع: ${st.type}`,
      `> 📊 *الإجماليات:* دخل +${fmt(st.totals.income)} · مصروف -${fmt(st.totals.expense)} · صافي ${fmt(st.totals.net)}`,
      `> 🔢 *عدد العمليات:* ${st.totals.count}`,
      ``,
      ...(lines.length ? lines : [`> (لا عمليات في هذا النطاق)`]),
      ``,
      `> 💡 الكشف الكامل والفلترة: صفحة البنك (زر .بنك)`,
      `> *${creditLine()}*`,
    ].join("\n"));
  }

  return m.reply("🏦 *البنك المتقدم*\n> *.شهادة <مبلغ> <آجل>* · *.شهاداتي* · *.تأمين* · *.حوالة* · *.حوالاتي* · *.كشف_حساب [أيام]*");
};

handler.command = ["شهادة", "شهاده", "شهاداتي", "تأمين", "تامين", "حوالة", "حواله", "حوالاتي", "حوالات", "كشف_حساب", "كشف_الحساب"];
handler.usage = [
  "شهادة <مبلغ> <آجل 3|7|14>",
  "شهاداتي [استرداد <رقم>]",
  "تأمين [اشتراك]",
  "حوالة @عضو <مبلغ> <ساعات> [مرة|يومي|اسبوعي]",
  "حوالاتي [الغاء <رقم>]",
  "كشف_حساب [أيام] [نوع]",
];
handler.example = ".شهادة 5000 7";
handler.category = "bank";
handler.desc = "البنك المتقدم: شهادات إيداع بآجال وأرباح أعلى (5%/8%/12%)، تأمين يعوّض 80% من السرقة، حوالات مجدولة (مرة/يومي/أسبوعي)، وكشف حساب موسّع بإجماليات — نفس المنطق في المحادثة وصفحة البنك.";
handler.usePrefix = true;

export default handler;
