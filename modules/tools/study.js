/**
 * 🔱 MUSASHI BOT · modules/tools/study.js
 * نظام «مذاكرة موساشي» (إضافي بالكامل — لا يمس أي أمر قديم):
 * - .مذاكرة — ملخصك + زر CTA أخضر لصفحة الويب (في المجموعات يصلك في الخاص).
 * - .مذاكرة مهمة <نص> · .مذاكرة مهامي · .مذاكرة انجزت <رقم> · .مذاكرة احذف_مهمة <رقم>
 * - .مذاكرة بطاقة <وجه> | <ظهر> · .مذاكرة بطاقاتي · .مذاكرة راجع · .مذاكرة قيّم <رقم> نسيت/تذكرت/سهلة
 * - .مذاكرة تركيز <دقائق> · .مذاكرة انهاء · .مذاكرة الغاء
 * نفس بيانات صفحة الويب /study (core/studySystem.js) — بلا منطق مكرر.
 */
import { IDENTITY } from "../../core/theme.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { openWebviewButton, ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";
import { studyLink } from "../../lib/studyWeb.js";
import {
  studySummary, addStudyTask, completeStudyTask, deleteStudyTask,
  addStudyCard, reviewStudyCard, deleteStudyCard,
  startFocusSession, finishFocusSession, dueStudyCards,
} from "../../core/studySystem.js";

const HELP = [
  "╭─┈─┈─⨠ 📚 مذاكرة موساشي ⨠─┈─┈─╮",
  "│ ✅ *.مذاكرة مهمة <نص>* — مهمة جديدة",
  "│ 📋 *.مذاكرة مهامي* · *.مذاكرة انجزت <رقم>*",
  "│ 🃏 *.مذاكرة بطاقة <وجه> | <ظهر>*",
  "│ 🔁 *.مذاكرة راجع* · *.مذاكرة قيّم <رقم> تذكرت*",
  "│ ⏱️ *.مذاكرة تركيز 25* · *.مذاكرة انهاء*",
  "│ 🌐 *.مذاكرة* وحدها تفتح صفحة الويب بزر أخضر",
  "╰─┈─┈─⨠ ⚔️ ⨠─┈─┈─╯",
].join("\n");

function summaryText(s) {
  if (!s.tasks.length && !s.cards.length && !s.focus.sessions && !s.focus.active) {
    return [
      "╭─┈─┈─⨠ 📚 مذاكرة موساشي ⨠─┈─┈─╮",
      "│ حساب مذاكرتك فارغ بعد — ابدأ بخطوة واحدة:",
      "│ 1️⃣ *.مذاكرة مهمة مراجعة درس اليوم*",
      "│ 2️⃣ *.مذاكرة بطاقة كلمة جديدة | معناها*",
      "│ 3️⃣ *.مذاكرة تركيز 25* لجلسة تركيز",
      "╰─┈─┈─⨠ ⚔️ ⨠─┈─┈─╯",
    ].join("\n");
  }
  const lines = [
    "╭─┈─┈─⨠ 📚 مذاكرة موساشي ⨠─┈─┈─╮",
    `│ ✅ مهام نشطة: *${s.activeTasks}* · منجزة: *${s.doneTasks}*`,
    `│ 🃏 بطاقات: *${s.cards.length}* · مستحقة الآن: *${s.dueCards}*`,
    `│ ⏱️ تركيز: *${s.focus.totalMinutes}* دقيقة في *${s.focus.sessions}* جلسة`,
    `│ 🔥 سلسلة الأيام: *${s.focus.streak}* (الأفضل ${s.focus.bestStreak})`,
  ];
  if (s.focus.active) {
    lines.push(`│ ▶️ جلسة جارية — تبقّى نحو *${Math.ceil(s.focus.remainingMs / 60000)}* دقيقة (انهها بـ *.مذاكرة انهاء*)`);
  }
  if (s.dueCards) lines.push("│ 🔁 لديك بطاقات مستحقة — ابدأ بـ *.مذاكرة راجع*");
  lines.push("╰─┈─┈─⨠ ⚔️ ⨠─┈─┈─╯");
  return lines.join("\n");
}

function tasksText(s) {
  if (!s.tasks.length) return "📋 لا مهام بعد — أضف أول مهمة: *.مذاكرة مهمة مراجعة درس اليوم*";
  const lines = s.tasks.map((t, i) => `${i + 1}. ${t.doneAt ? "✅" : "⬜"} ${t.text}`);
  return ["╭─┈─┈─⨠ ✅ مهام المذاكرة ⨠─┈─┈─╮", ...lines.map((l) => `│ ${l}`),
    "╰─┈─┈─⨠ ⚔️ ⨠─┈─┈─╯", "> إنجاز: *.مذاكرة انجزت <رقم>* · حذف: *.مذاكرة احذف_مهمة <رقم>*"].join("\n");
}

function cardsText(s, now = Date.now()) {
  if (!s.cards.length) return "🃏 لا بطاقات بعد — أضف أول بطاقة: *.مذاكرة بطاقة abundant | وفير*";
  const lines = s.cards.map((c, i) =>
    `${i + 1}. ${c.front} — ${c.dueAt <= now ? "مستحقة الآن 🔁" : `المراجعة ${new Date(c.dueAt).toLocaleDateString("ar-EG")}`}`);
  return ["╭─┈─┈─⨠ 🃏 بطاقات المراجعة ⨠─┈─┈─╮", ...lines.map((l) => `│ ${l}`),
    "╰─┈─┈─⨠ ⚔️ ⨠─┈─┈─╯", "> مراجعة: *.مذاكرة راجع* · حذف: *.مذاكرة احذف_بطاقة <رقم>*"].join("\n");
}

async function sendStudyCard(m, conn, body) {
  const url = studyLink(m.chat, m.sender, m.pushName || "");
  const fullBody = url ? body : `${body}\n> ⚙️ صفحة الويب غير مهيأة بعد — أوامر واتساب تعمل كاملة.`;
  const isGroup = String(m.chat || "").endsWith("@g.us");
  const targetJid = isGroup ? m.sender : m.chat;
  const fallbackText = url ? webCtaFallback(fullBody, ".مذاكرة") : fullBody;
  try {
    await sendInteractiveCard(conn, targetJid, {
      title: "📚 مذاكرة موساشي",
      body: fullBody,
      fallbackBody: fallbackText,
      footer: IDENTITY.signature,
      buttons: url ? [openWebviewButton("📚 افتح مذاكرتي", url), ctaUrlButton("🌐 فتح في المتصفح", url)] : [],
    }, isGroup ? null : m);
  } catch {
    if (!isGroup) return m.reply(fallbackText);
    await conn.sendMessage(m.sender, { text: fallbackText }).catch(() => {});
  }
  if (isGroup) return m.reply("📩 أرسلت لك بطاقة مذاكرتك في الخاص — افتحها من الزر الأخضر 📚");
}

const handler = async (m, { conn, text = "" }) => {
  const raw = String(text || "").trim();
  const [firstWord = "", ...restWords] = raw.split(/\s+/).filter(Boolean);
  const sub = normalizeArabic(firstWord);
  const rest = restWords.join(" ").trim();
  const jid = m.sender;

  if (!raw || sub === normalizeArabic("مساعدة") || sub === normalizeArabic("شرح")) {
    if (sub) return m.reply(HELP);
    return sendStudyCard(m, conn, summaryText(studySummary(jid)));
  }
  if (sub === normalizeArabic("مهمة") || sub === normalizeArabic("أضف_مهمة")) {
    const res = addStudyTask(jid, rest);
    return m.reply(res.ok ? `✅ أُضيفت المهمة: *${res.task.text}*\n> اعرض مهامك: *.مذاكرة مهامي*` : `❌ ${res.error}`);
  }
  if (sub === normalizeArabic("مهامي") || sub === normalizeArabic("مهام")) {
    return m.reply(tasksText(studySummary(jid)));
  }
  if (sub === normalizeArabic("انجزت") || sub === normalizeArabic("أنجزت") || sub === normalizeArabic("تم")) {
    const res = completeStudyTask(jid, restWords[0]);
    return m.reply(res.ok
      ? `🎉 أنجزت: *${res.task.text}* — تبقّى ${res.remaining} مهمة نشطة.`
      : `❌ ${res.error}`);
  }
  if (sub === normalizeArabic("احذف_مهمة")) {
    const res = deleteStudyTask(jid, restWords[0]);
    return m.reply(res.ok ? `🗑️ حُذفت المهمة: *${res.deleted.text}*` : `❌ ${res.error}`);
  }
  if (sub === normalizeArabic("بطاقة") || sub === normalizeArabic("أضف_بطاقة")) {
    const [front, ...backParts] = rest.split("|");
    const res = addStudyCard(jid, front, backParts.join("|"));
    return m.reply(res.ok
      ? `🃏 أُضيفت البطاقة: *${res.card.front}* — مستحقة للمراجعة الآن بـ *.مذاكرة راجع*`
      : `❌ ${res.error}`);
  }
  if (sub === normalizeArabic("بطاقاتي") || sub === normalizeArabic("بطاقات")) {
    return m.reply(cardsText(studySummary(jid)));
  }
  if (sub === normalizeArabic("احذف_بطاقة")) {
    const res = deleteStudyCard(jid, restWords[0]);
    return m.reply(res.ok ? `🗑️ حُذفت البطاقة: *${res.deleted.front}*` : `❌ ${res.error}`);
  }
  if (sub === normalizeArabic("راجع") || sub === normalizeArabic("مراجعة")) {
    const due = dueStudyCards(jid);
    if (!due.length) {
      const s = studySummary(jid);
      return m.reply(s.cards.length
        ? "🎉 لا بطاقات مستحقة الآن — كل بطاقاتك مجدولة لمراجعات قادمة."
        : "🃏 لا بطاقات بعد — أضف أول بطاقة: *.مذاكرة بطاقة abundant | وفير*");
    }
    const s = studySummary(jid);
    const idx = s.cards.findIndex((c) => c.id === due[0].id) + 1;
    return m.reply([
      `🃏 *بطاقة للمراجعة* (${due.length} مستحقة)`,
      `❓ ${due[0].front}`,
      "",
      `> فكّر في الإجابة ثم قيّم نفسك: *.مذاكرة قيّم ${idx} تذكرت* أو *نسيت* أو *سهلة*`,
      `> الإجابة (لا تنظر قبل التقييم): ${due[0].back}`,
    ].join("\n"));
  }
  if (sub === normalizeArabic("قيّم") || sub === normalizeArabic("قيم")) {
    const res = reviewStudyCard(jid, restWords[0], restWords[1]);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    const when = res.nextInDays === 0 ? "اليوم مجددًا" : res.nextInDays === 1 ? "غدًا" : `بعد ${res.nextInDays} أيام`;
    return m.reply(`✅ قُيّمت البطاقة *${res.card.front}* — مراجعتها القادمة ${when}. مستحق الآن: ${res.dueRemaining}`);
  }
  if (sub === normalizeArabic("تركيز")) {
    const res = startFocusSession(jid, restWords[0] || 25);
    return m.reply(res.ok
      ? `⏱️ بدأت جلسة تركيز *${res.active.plannedMinutes} دقيقة* — ركّز، وعند الانتهاء: *.مذاكرة انهاء*`
      : `❌ ${res.error}`);
  }
  if (sub === normalizeArabic("انهاء") || sub === normalizeArabic("إنهاء") || sub === normalizeArabic("خلصت")) {
    const res = finishFocusSession(jid);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    if (res.tooShort) return m.reply("⏱️ الجلسة أقصر من دقيقة — لم تُحتسب. ابدأ جلسة حقيقية: *.مذاكرة تركيز 25*");
    return m.reply(`🏁 انتهت الجلسة — احتُسبت *${res.creditedMinutes} دقيقة*. مجموعك ${res.focus.totalMinutes} دقيقة · سلسلة ${res.focus.streak} يوم 🔥`);
  }
  if (sub === normalizeArabic("الغاء") || sub === normalizeArabic("إلغاء")) {
    const res = finishFocusSession(jid, { cancel: true });
    return m.reply(res.ok ? "🛑 أُلغيت جلسة التركيز دون احتساب." : `❌ ${res.error}`);
  }
  return m.reply(`${HELP}\n> لم أفهم «${firstWord}» — جرّب أحد الأوامر فوق.`);
};

handler.command = ["مذاكرة", "مذاكرتي"];
handler.usage = [".مذاكرة", ".مذاكرة مهمة <نص>", ".مذاكرة بطاقة <وجه> | <ظهر>", ".مذاكرة تركيز 25"];
handler.category = "tools";
handler.desc = "نظام مذاكرة موساشي: مهام مذاكرة، بطاقات مراجعة بتكرار متباعد، وجلسات تركيز بسلسلة أيام — في واتساب وصفحة ويب بزر أخضر.";
export default handler;
