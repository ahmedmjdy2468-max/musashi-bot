/**
 * 🔱 MUSASHI BOT — إسلاميات إضافية (Batch 3)
 * .سبحة [عدد/ذكر <ذكر>/هدف <n>/تصفير]  سبحة إلكترونية بعدّاد وهدف
 * .مسابقة_إسلامية + .مسابقة_إسلامية جواب <n>  أسئلة بنقاط داخلية بسقف
 * .أسماء_الله [رقم/اسم]  من أسماء الله الحسنى
 * .زكاة <مبلغ> [سعر_الغرام] · .زكاة ذهب <غرام> <سعر_الغرام>
 * .الصلاة_القادمة [مدينة]  عدّاد للصلاة التالية (Aladhan)
 * .آية_اليوم · .حديث_اليوم  مختار ثابت كل يوم مع المصدر
 * .أذكار_الصباح / .أذكار_المساء + .أذكار_التالي  جلسة موجهة خطوة بخطوة
 */
import {
  tasbeehStatus, tasbeehAdd, tasbeehSet, tasbeehReset,
  islamicQuizStart, islamicQuizAnswer, allahName, ALLAH_NAMES,
  zakatCalc, nextPrayer, minutesInTimezone, formatCountdown,
  DAILY_VERSES, DAILY_HADITHS, dailyPick, adhkarStart, adhkarNext,
} from "../../core/islamicMediaUtilities.js";

const HELP = [
  "🕌 *إسلاميات موساشي الإضافية*",
  "• *.سبحة* عدّاد تسبيح — *.سبحة 33* · *.سبحة ذكر الحمد لله* · *.سبحة هدف 100* · *.سبحة تصفير*",
  "• *.مسابقة_إسلامية* سؤال جديد ثم *.مسابقة_إسلامية جواب 2*",
  "• *.أسماء_الله* اسم عشوائي · *.أسماء_الله 42* · *.أسماء_الله الرزاق*",
  "• *.زكاة 10000* زكاة المال · *.زكاة ذهب 100 25* زكاة الذهب",
  "• *.الصلاة_القادمة صلالة* كم تبقّى للصلاة التالية",
  "• *.آية_اليوم* · *.حديث_اليوم*",
  "• *.أذكار_الصباح* / *.أذكار_المساء* ثم *.أذكار_التالي* خطوة بخطوة",
  "> للمواقيت الكاملة: *.مواقيت* · لذكر عشوائي: *.اذكار*",
].join("\n");

const handler = async (m, { command, text = "" }) => {
  const cmd = String(command || "");
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const sub = words[0] || "";
  const jid = m.sender;

  if (cmd === "سبحة") {
    if (["تصفير", "صفر", "reset"].includes(sub)) {
      const r = tasbeehReset(jid);
      return m.reply(r.ok ? `📿 صُفّر العدّاد — *${r.dhikr}* 0/${r.target} (المجموع الكلي: ${r.total})` : `❌ ${r.error}`);
    }
    if (["ذكر", "غيّر", "غير"].includes(sub)) {
      const r = tasbeehSet(jid, { dhikr: words.slice(1).join(" ") });
      return m.reply(r.ok ? `📿 الذكر الآن: *${r.dhikr}* — العدّاد 0/${r.target}. زد: *.سبحة* أو *.سبحة 10*` : `❌ ${r.error}`);
    }
    if (["هدف", "target"].includes(sub)) {
      const r = tasbeehSet(jid, { target: words[1] });
      return m.reply(r.ok ? `🎯 الهدف: *${r.target}* — الحالي ${r.count}/${r.target} (${r.dhikr})` : `❌ ${r.error}`);
    }
    if (!sub) {
      const t = tasbeehStatus(jid);
      const r = tasbeehAdd(jid, 1);
      if (!r.ok) return m.reply(`❌ ${r.error}`);
      return m.reply(r.reached
        ? `🎉 أتممت *${r.rounds}* دورة من «${r.dhikr}» (${r.target}) — تقبل الله! المجموع الكلي: ${r.total}`
        : `📿 *${r.dhikr}* — ${r.count}/${r.target} (المجموع: ${r.total})${t && t.count === 0 ? "\n> زد بعدد: *.سبحة 33* · غيّر الذكر: *.سبحة ذكر الحمد لله*" : ""}`);
    }
    const r = tasbeehAdd(jid, sub);
    if (!r.ok) return m.reply(`❌ ${r.error}\n${HELP}`);
    return m.reply(r.reached
      ? `🎉 أتممت *${r.rounds}* دورة من «${r.dhikr}» (${r.target}) — تقبل الله! المجموع الكلي: ${r.total}، والعدّاد الآن ${r.count}/${r.target}`
      : `📿 *${r.dhikr}* — ${r.count}/${r.target} (المجموع: ${r.total})`);
  }

  if (cmd === "مسابقة_إسلامية" || cmd === "مسابقه_اسلاميه") {
    if (["جواب", "اجابة", "إجابة"].includes(sub)) {
      const r = islamicQuizAnswer(jid, words[1]);
      if (!r.ok) return m.reply(`❌ ${r.error}`);
      return m.reply(r.correct
        ? `✅ *صحيح!* ${r.why}\n⭐ +${r.awarded} نقطة (اليوم ${r.pointsToday}/${r.cap} — المجموع ${r.points})\n> سؤال آخر: *.مسابقة_إسلامية*`
        : `❌ ليست الإجابة — الصحيحة: *${r.answerText}*. ${r.why}\n> حاول بسؤال جديد: *.مسابقة_إسلامية*`);
    }
    const r = islamicQuizStart(jid);
    if (!r.ok) return m.reply(`❌ ${r.error}`);
    return m.reply(["🕌 *مسابقة إسلامية*", `❓ ${r.question}`,
      ...r.options.map((o, i) => `${i + 1}. ${o}`),
      "> أجب برقم الخيار: *.مسابقة_إسلامية جواب 2*"].join("\n"));
  }

  if (cmd === "أسماء_الله" || cmd === "اسماء_الله") {
    const r = allahName(words.join(" "));
    if (!r.ok) return m.reply(`❌ ${r.error}`);
    return m.reply(`✨ *${r.name}* — الاسم رقم ${r.index} من ${ALLAH_NAMES.length} في القائمة المشهورة لأسماء الله الحسنى.\n> اسم آخر: *.أسماء_الله* · برقم: *.أسماء_الله ${r.index === ALLAH_NAMES.length ? 1 : r.index + 1}*`);
  }

  if (cmd === "زكاة") {
    const r = sub === "ذهب"
      ? zakatCalc({ goldGrams: words[1], goldPricePerGram: words[2] })
      : zakatCalc({ amount: words[0], goldPricePerGram: words[1] });
    if (!r.ok) return m.reply(`❌ ${r.error}`);
    if (r.kind === "gold") {
      return m.reply(r.nisabReached
        ? `💰 *زكاة الذهب*\nالوزن: ${r.grams} غرام (النصاب ${r.nisabGrams} غرام ✅)\nالقيمة: *${r.value}*\nالزكاة (2.5%): *${r.zakat}*\n> حساب تقريبي — تأكد من سعر اليوم وحولان الحول.`
        : `💰 *زكاة الذهب*\nالوزن: ${r.grams} غرام — دون النصاب (${r.nisabGrams} غرام) فلا زكاة فيه وحده.\nالقيمة: ${r.value}`);
    }
    const nisabLine = r.nisabReached === null
      ? "> لمعرفة بلوغ النصاب أضف سعر غرام الذهب: *.زكاة 10000 25*"
      : r.nisabReached ? `النصاب (85 غرام ذهب): ${r.nisabValue} ✅ بلغته` : `النصاب (85 غرام ذهب): ${r.nisabValue} — لم تبلغه فلا زكاة`;
    return m.reply(`💰 *زكاة المال*\nالمبلغ: ${r.amount}\n${nisabLine}\nالزكاة (2.5%): *${r.zakat}*\n> حساب تقريبي بشرط حولان الحول — راجع أهل العلم لحالتك.`);
  }

  if (cmd === "الصلاة_القادمة" || cmd === "الصلاه_القادمه") {
    const city = words.join(" ") || global.db?.users?.[jid]?.city || "مسقط";
    try {
      const url = `https://api.aladhan.com/v1/timingsByCity?city=${encodeURIComponent(city)}&country=&method=4`;
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.code !== 200 || !json?.data) throw new Error("city");
      const { timings, meta } = json.data;
      const nowMin = minutesInTimezone(meta?.timezone || "Asia/Muscat");
      const next = nextPrayer(timings, nowMin);
      if (!next) throw new Error("times");
      return m.reply(`🕌 الصلاة القادمة في *${city}*: *${next.label}* الساعة *${next.time}*${next.tomorrow ? " (غداً)" : ""}\n⏳ تبقّى: *${formatCountdown(next.inMinutes)}*\n> كل المواقيت: *.مواقيت ${city}*`);
    } catch {
      return m.reply(`❌ تعذّر جلب مواقيت «${city}» — جرّب اسم مدينة آخر: *.الصلاة_القادمة صلالة*`);
    }
  }

  if (cmd === "آية_اليوم" || cmd === "اية_اليوم") {
    const v = dailyPick(DAILY_VERSES);
    return m.reply(`📖 *آية اليوم*\n﴿${v.text}﴾\n— سورة ${v.source}\n> لآية عشوائية: *.اية* · للبحث: *.بحث_قران*`);
  }
  if (cmd === "حديث_اليوم") {
    const h = dailyPick(DAILY_HADITHS);
    return m.reply(`🌙 *حديث اليوم*\n«${h.text}»\n— ${h.source}\n> للبحث في الأحاديث: *.بحث_حديث*`);
  }

  if (cmd === "أذكار_الصباح" || cmd === "اذكار_الصباح" || cmd === "أذكار_المساء" || cmd === "اذكار_المساء") {
    const kind = cmd.includes("المساء") ? "evening" : "morning";
    const r = adhkarStart(jid, kind);
    if (!r.ok) return m.reply(`❌ ${r.error}`);
    return m.reply(`🌅 *أذكار ${kind === "morning" ? "الصباح" : "المساء"}* (${r.step}/${r.total})\n${r.item.text}${r.item.count > 1 ? `\n🔁 تُقال ${r.item.count} مرة` : ""}\n> التالي: *.أذكار_التالي*`);
  }
  if (cmd === "أذكار_التالي" || cmd === "اذكار_التالي") {
    const r = adhkarNext(jid);
    if (!r.ok) return m.reply(`❌ ${r.error}`);
    if (r.done) return m.reply(`✅ أتممت أذكار ${r.kind === "morning" ? "الصباح" : "المساء"} (${r.total} أذكار) — تقبل الله 🤲`);
    return m.reply(`🌅 *أذكار ${r.kind === "morning" ? "الصباح" : "المساء"}* (${r.step}/${r.total})\n${r.item.text}${r.item.count > 1 ? `\n🔁 تُقال ${r.item.count} مرة` : ""}\n> التالي: *.أذكار_التالي*`);
  }

  return m.reply(HELP);
};

handler.command = ["سبحة", "مسابقة_إسلامية", "أسماء_الله", "زكاة", "الصلاة_القادمة", "آية_اليوم", "حديث_اليوم", "أذكار_الصباح", "أذكار_المساء", "أذكار_التالي", "إسلاميات_إضافية"];
handler.usage = [".سبحة 33", ".مسابقة_إسلامية", ".أسماء_الله", ".زكاة 10000", ".الصلاة_القادمة صلالة", ".آية_اليوم", ".حديث_اليوم", ".أذكار_الصباح"];
handler.category = "islamic";
handler.desc = "إسلاميات إضافية: سبحة بعدّاد وهدف، مسابقة إسلامية بنقاط بسقف، أسماء الله الحسنى، حاسبة زكاة المال والذهب، عدّاد الصلاة القادمة، آية وحديث اليوم، وأذكار صباح/مساء موجهة خطوة بخطوة.";
export default handler;
