/**
 * 🔱 MUSASHI BOT · modules/tools/education_utilities.js
 * تعليم وأدوات جماعية (Batch 1) — أوامر عربية فوق core/educationUtilities.js:
 *   .ايلتس كلمة|مفردات|اختبار|جواب <رقم>|باند <4 درجات>|كتابة|تحدث|نقاطي
 *   .نحو (سؤال نحو) · .نحو جواب <رقم>
 *   .رياضيات [مستوى 1-3] · .رياضيات جواب <رقم>
 *   .عادات أضف/تم/احذف/قائمة
 *   .قائمة_مشتركة أضف/تم/احذف/قائمة (لكل محادثة)
 *   .مصاريف قسم <مبلغ> <عدد> · أضف <اسم> <مبلغ> · ملخص · تصفية
 *   .تركيز_جماعي [دقائق] · حالة · انهاء
 * البطاقات والمهام الشخصية وبومودورو الشخصي موجودة أصلاً في .مذاكرة — لا تكرار.
 */
import { normalizeArabic } from "../../core/normalizeArabic.js";
import {
  ieltsBandOverall, ieltsWordOfDay, ieltsVocabRandom, startQuiz, answerQuiz,
  startMath, answerMath, addHabit, doneHabit, listHabits, deleteHabit,
  sharedTodoAdd, sharedTodoList, sharedTodoDone, sharedTodoDelete,
  splitExpense, expenseAdd, expenseSummary, expenseClear,
  groupFocusStart, groupFocusStatus, groupFocusEnd, eduSummary,
  pickPrompt, WRITING_PROMPTS, SPEAKING_TOPICS,
} from "../../core/educationUtilities.js";

const HELP = [
  "╭─┈─┈─⨠ 🎓 تعليم وأدوات موساشي ⨠─┈─┈─╮",
  "│ 🇬🇧 *.ايلتس كلمة* — كلمة اليوم · *.ايلتس مفردات* — كلمة عشوائية",
  "│ 📝 *.ايلتس اختبار* ثم *.ايلتس جواب 2*",
  "│ 🎯 *.ايلتس باند 6 5.5 5 6* — حاسبة الباند الكلي",
  "│ ✍️ *.ايلتس كتابة* · 🗣️ *.ايلتس تحدث* · ⭐ *.ايلتس نقاطي*",
  "│ 📚 *.نحو* — سؤال نحو · *.نحو جواب 1*",
  "│ 🔢 *.رياضيات 2* — مسألة · *.رياضيات جواب 42*",
  "│ 🌱 *.عادات أضف قراءة* · *.عادات تم 1* · *.عادات*",
  "│ 🛒 *.قائمة_مشتركة أضف حليب* · *.قائمة_مشتركة تم 1*",
  "│ 💸 *.مصاريف قسم 90 3* · *.مصاريف أضف أحمد 30 عشاء* · *.مصاريف ملخص*",
  "│ ⏱️ *.تركيز_جماعي 25* · *.تركيز_جماعي حالة* · *.تركيز_جماعي انهاء*",
  "│ 🃏 بطاقات مراجعة ومهام شخصية: *.مذاكرة*",
  "╰─┈─┈─⨠ ⚔️ ⨠─┈─┈─╯",
].join("\n");

const norm = (s) => normalizeArabic(String(s || ""));
const is = (sub, ...words) => words.some((w) => sub === norm(w));

function quizText(title, q, answerCmd) {
  return [
    `╭─┈─┈─⨠ ${title} ⨠─┈─┈─╮`,
    `│ ${q.question}`,
    ...q.options.map((o, i) => `│ ${i + 1}️⃣ ${o}`),
    "╰─┈─┈─⨠ ⚔️ ⨠─┈─┈─╯",
    `> أجب برقم الخيار: *${answerCmd} <رقم>*`,
  ].join("\n");
}
function quizResult(r, nextCmd) {
  if (!r.ok) return `❌ ${r.error}`;
  return r.right
    ? `✅ *إجابة صحيحة!* ${r.why}\n⭐ +${r.gained} نقطة تعليمية (مجموعك ${r.points}) — سؤال آخر: *${nextCmd}*`
    : `❌ ليست الصحيحة. الصحيحة: *${r.correctText}*\n💡 ${r.why}\n> جرّب سؤالاً آخر: *${nextCmd}*`;
}

const handler = async (m, { command, text = "" }) => {
  const cmd = norm(command);
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const sub = norm(words[0] || "");
  const rest = words.slice(1).join(" ").trim();
  const jid = m.sender, chat = m.chat;

  if (is(cmd, "ايلتس", "آيلتس")) {
    if (!sub || is(sub, "مساعدة", "شرح")) return m.reply(HELP);
    if (is(sub, "كلمة", "كلمه_اليوم", "يومية")) {
      const w = ieltsWordOfDay();
      return m.reply(`🇬🇧 *كلمة آيلتس اليوم*\n• *${w.word}* — ${w.meaning}\n• مثال: _${w.example}_\n> احفظها بطاقة مراجعة: *.مذاكرة بطاقة ${w.word} | ${w.meaning}*`);
    }
    if (is(sub, "مفردات", "كلمات")) {
      const w = ieltsVocabRandom();
      return m.reply(`🇬🇧 *مفردة آيلتس*\n• *${w.word}* — ${w.meaning}\n• مثال: _${w.example}_`);
    }
    if (is(sub, "اختبار", "سؤال", "كويز")) return m.reply(quizText("📝 اختبار آيلتس", startQuiz(jid, "ielts"), ".ايلتس جواب"));
    if (is(sub, "جواب", "اجابة", "إجابة")) return m.reply(quizResult(answerQuiz(jid, words[1]), ".ايلتس اختبار"));
    if (is(sub, "باند", "حاسبة", "درجة")) {
      const r = ieltsBandOverall(words[1], words[2], words[3], words[4]);
      return m.reply(r
        ? `🎯 *الباند الكلي: ${r.overall}*\n(المتوسط قبل التقريب ${r.average} — الاستماع ${words[1]} · القراءة ${words[2]} · الكتابة ${words[3]} · التحدث ${words[4]})`
        : "🎯 الاستخدام: *.ايلتس باند <استماع> <قراءة> <كتابة> <تحدث>*\nمثال: *.ايلتس باند 6 5.5 5 6*");
    }
    if (is(sub, "كتابة", "موضوع")) return m.reply(`✍️ *موضوع كتابة آيلتس (Task 2)*\n${pickPrompt(WRITING_PROMPTS)}\n> اكتب 250 كلمة على الأقل في 40 دقيقة.`);
    if (is(sub, "تحدث", "محادثة", "speaking")) return m.reply(`🗣️ *موضوع تحدث آيلتس (Part 2)*\n${pickPrompt(SPEAKING_TOPICS)}\n> دقيقة تحضير، ثم تحدث دقيقتين.`);
    if (is(sub, "نقاطي", "تقدمي", "ملخص")) {
      const s = eduSummary(jid);
      return m.reply(`⭐ *نقاطك التعليمية: ${s.points}*\n• اليوم: ${s.pointsToday}/${s.cap} (سقف يومي ضد التكرار)\n• عاداتك: ${s.habits.length} — اعرضها بـ *.عادات*`);
    }
    return m.reply(HELP);
  }

  if (is(cmd, "نحو")) {
    if (is(sub, "جواب", "اجابة", "إجابة")) return m.reply(quizResult(answerQuiz(jid, words[1]), ".نحو"));
    return m.reply(quizText("📚 سؤال نحو عربي", startQuiz(jid, "grammar"), ".نحو جواب"));
  }

  if (is(cmd, "رياضيات", "حساب_تدريب")) {
    if (is(sub, "جواب", "اجابة", "إجابة")) {
      const r = answerMath(jid, words[1]);
      if (!r.ok) return m.reply(`❌ ${r.error}`);
      return m.reply(r.right
        ? `✅ *صح!* ${r.a} ${r.op} ${r.b} = ${r.answer}\n⭐ +${r.gained} نقطة (مجموعك ${r.points}) — مسألة أخرى: *.رياضيات*`
        : `❌ الإجابة الصحيحة: *${r.answer}* (${r.a} ${r.op} ${r.b})\n> مسألة أخرى: *.رياضيات*`);
    }
    const q = startMath(jid, words[0] || 1);
    return m.reply(`🔢 *تدريب رياضيات — مستوى ${q.level}*\nكم يساوي: *${q.a} ${q.op} ${q.b} = ؟*\n> أجب: *.رياضيات جواب <رقم>*`);
  }

  if (is(cmd, "عادات", "عاداتي")) {
    if (is(sub, "أضف", "اضف", "جديدة")) {
      const r = addHabit(jid, rest);
      return m.reply(r.ok ? `🌱 أُضيفت عادة: *${r.habit.name}*\n> أنجزها اليوم: *.عادات تم ${listHabits(jid).length}*` : `❌ ${r.error}`);
    }
    if (is(sub, "تم", "انجزت", "أنجزت")) {
      const r = doneHabit(jid, words[1]);
      return m.reply(r.ok
        ? r.already
          ? `🌱 *${r.habit.name}* منجزة اليوم أصلاً — سلسلتك ${r.streak} يوم 🔥 (لا احتساب مكرر)`
          : `🎉 أحسنت! *${r.habit.name}* — سلسلة ${r.streak} يوم 🔥`
        : `❌ ${r.error}`);
    }
    if (is(sub, "احذف", "حذف")) {
      const r = deleteHabit(jid, words[1]);
      return m.reply(r.ok ? `🗑️ حُذفت عادة: *${r.deleted.name}*` : `❌ ${r.error}`);
    }
    const list = listHabits(jid);
    if (!list.length) return m.reply("🌱 لا عادات بعد — ابدأ: *.عادات أضف قراءة 20 دقيقة*");
    return m.reply(["╭─┈─┈─⨠ 🌱 عاداتي ⨠─┈─┈─╮",
      ...list.map((h) => `│ ${h.n}. ${h.doneToday ? "✅" : "⬜"} ${h.name} — 🔥 ${h.streak} يوم (مجموع ${h.total})`),
      "╰─┈─┈─⨠ ⚔️ ⨠─┈─┈─╯", "> إنجاز: *.عادات تم <رقم>* · إضافة: *.عادات أضف <عادة>*"].join("\n"));
  }

  if (is(cmd, "قائمة_مشتركة", "مهام_جماعية")) {
    if (is(sub, "أضف", "اضف")) {
      const r = sharedTodoAdd(chat, rest, m.pushName || "");
      return m.reply(r.ok ? `🛒 أُضيف للقائمة المشتركة (#${r.n}): *${r.item.text}*` : `❌ ${r.error}`);
    }
    if (is(sub, "تم", "انجزت", "أنجزت")) {
      const r = sharedTodoDone(chat, words[1]);
      return m.reply(r.ok ? (r.already ? `✅ *${r.item.text}* منجزة أصلاً.` : `🎉 أُنجزت: *${r.item.text}*`) : `❌ ${r.error}`);
    }
    if (is(sub, "احذف", "حذف")) {
      const r = sharedTodoDelete(chat, words[1]);
      return m.reply(r.ok ? `🗑️ حُذفت: *${r.deleted.text}*` : `❌ ${r.error}`);
    }
    const list = sharedTodoList(chat);
    if (!list.length) return m.reply("🛒 القائمة المشتركة فارغة — أضف: *.قائمة_مشتركة أضف حليب*");
    return m.reply(["╭─┈─┈─⨠ 🛒 القائمة المشتركة ⨠─┈─┈─╮",
      ...list.map((x) => `│ ${x.n}. ${x.doneAt ? "✅" : "⬜"} ${x.text}${x.by ? ` — ${x.by}` : ""}`),
      "╰─┈─┈─⨠ ⚔️ ⨠─┈─┈─╯", "> إضافة: *.قائمة_مشتركة أضف <شيء>* · إنجاز: *.قائمة_مشتركة تم <رقم>*"].join("\n"));
  }

  if (is(cmd, "مصاريف", "تقسيم_مصاريف")) {
    if (is(sub, "قسم", "قسّم", "تقسيم")) {
      const r = splitExpense(words[1], words[2]);
      return m.reply(r ? `💸 *تقسيم مصاريف*\n• المجموع: ${r.total}\n• على ${r.people} أشخاص\n• نصيب كل شخص: *${r.each}*`
        : "💸 الاستخدام: *.مصاريف قسم <المبلغ> <عدد الأشخاص>*\nمثال: *.مصاريف قسم 90 3*");
    }
    if (is(sub, "أضف", "اضف")) {
      const r = expenseAdd(chat, words[1], words[2], words.slice(3).join(" "));
      return m.reply(r.ok ? `💸 سُجّل: *${r.entry.payer}* دفع ${r.entry.amount}${r.entry.note ? ` (${r.entry.note})` : ""}\n> الملخص: *.مصاريف ملخص*` : `❌ ${r.error}`);
    }
    if (is(sub, "تصفية", "مسح", "صفّر")) {
      const n = expenseClear(chat);
      return m.reply(n ? `🧹 صُفّي سجل المصاريف (${n} قيد).` : "💸 السجل فارغ أصلاً.");
    }
    const s = expenseSummary(chat);
    if (!s.entries.length) return m.reply("💸 لا مصاريف مسجلة هنا — أضف: *.مصاريف أضف أحمد 30 عشاء* أو قسّم مباشرة: *.مصاريف قسم 90 3*");
    return m.reply(["╭─┈─┈─⨠ 💸 ملخص المصاريف ⨠─┈─┈─╮",
      `│ المجموع: *${s.total}* · نصيب كل شخص: *${s.share}*`,
      ...s.perPayer.map((p) => `│ ${p.name}: دفع ${p.paid} — ${p.balance > 0 ? `له ${p.balance}` : p.balance < 0 ? `عليه ${Math.abs(p.balance)}` : "متعادل ✅"}`),
      "╰─┈─┈─⨠ ⚔️ ⨠─┈─┈─╯", "> تصفية السجل: *.مصاريف تصفية*"].join("\n"));
  }

  if (is(cmd, "تركيز_جماعي")) {
    if (is(sub, "حالة", "كم")) {
      const s = groupFocusStatus(chat);
      return m.reply(s.active ? `⏱️ جلسة تركيز جماعية جارية — تبقّى *${s.remainingMinutes} دقيقة* من ${s.minutes}. ركّزوا!`
        : s.finished ? "🏁 انتهت جلسة التركيز الجماعية — أحسنتم! ابدأوا أخرى: *.تركيز_جماعي 25*"
        : "⏱️ لا جلسة جارية — ابدأ: *.تركيز_جماعي 25*");
    }
    if (is(sub, "انهاء", "إنهاء", "خلصنا")) {
      const r = groupFocusEnd(chat);
      return m.reply(r.ok ? `🏁 انتهت الجلسة الجماعية — تركيز فعلي *${r.elapsedMinutes} دقيقة* من ${r.planned}.` : `❌ ${r.error}`);
    }
    const r = groupFocusStart(chat, words[0] || 25);
    return m.reply(r.ok ? `⏱️ *بدأ تركيز جماعي ${r.minutes} دقيقة!*\nضعوا الهواتف جانبًا — الحالة: *.تركيز_جماعي حالة*` : `❌ ${r.error}`);
  }

  return m.reply(HELP);
};

handler.command = ["ايلتس", "نحو", "رياضيات", "عادات", "قائمة_مشتركة", "مصاريف", "تركيز_جماعي"];
handler.usage = [".ايلتس كلمة", ".ايلتس اختبار", ".ايلتس باند 6 5.5 5 6", ".نحو", ".رياضيات", ".عادات", ".قائمة_مشتركة", ".مصاريف قسم 90 3", ".تركيز_جماعي 25"];
handler.category = "tools";
handler.desc = "تعليم وأدوات: آيلتس (مفردات واختبار وحاسبة باند وكتابة وتحدث)، نحو، رياضيات، عادات بسلسلة أيام، قائمة مشتركة، مصاريف جماعية، وتركيز جماعي.";
export default handler;
