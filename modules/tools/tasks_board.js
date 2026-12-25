/**
 * 🔱 MUSASHI BOT · modules/tools/tasks_board.js
 * «لوحة موساشي الموحدة» (إضافية بالكامل — لا تمس أي أمر قديم):
 * - .لوحتي — ملخص يومك الموحد + زر CTA أخضر لصفحة الويب (في المجموعات تصلك في الخاص).
 * - .لوحتي أضف [!عاجل] [#تصنيف] [@غدًا] <نص> · .لوحتي قائمة
 * - .لوحتي أنجز <رقم> · .لوحتي أعد <رقم> · .لوحتي احذف <رقم> · .لوحتي نظّف
 * - .لوحتي أولوية <رقم> عاجلة/عادية/هادئة · .لوحتي موعد <رقم> غدًا/بعد3/بدون
 * نفس بيانات صفحة الويب /board (core/tasksBoard.js) — بلا منطق مكرر.
 * تجمع قراءةً فقط: مهام المذاكرة (.مذاكرة) ومهام اللعب (.مهامي) والتذكيرات (.ذكرني).
 */
import { IDENTITY } from "../../core/theme.js";
import { normalizeArabic } from "../../core/normalizeArabic.js";
import { openWebviewButton, ctaUrlButton, sendInteractiveCard, webCtaFallback } from "../../lib/interactive.js";
import { boardLink } from "../../lib/tasksBoardWeb.js";
import {
  boardSummary, addBoardTask, completeBoardTask, reopenBoardTask,
  deleteBoardTask, setBoardTaskPriority, setBoardTaskDue, clearDoneBoardTasks,
  BOARD_PRIORITY_LABELS,
} from "../../core/tasksBoard.js";

const HELP = [
  "╭─┈─┈─⨠ 🗂️ لوحة موساشي الموحدة ⨠─┈─┈─╮",
  "│ ➕ *.لوحتي أضف <نص>* — مهمة جديدة",
  "│    اختياري قبل النص: *!عاجل* · *#تصنيف* · *@غدًا* أو *@بعد3* أو *@2026-12-30*",
  "│ 📋 *.لوحتي قائمة* — مهامك مرقّمة (متأخرة ثم اليوم ثم الأقرب)",
  "│ ✅ *.لوحتي أنجز <رقم>* · ↩️ *.لوحتي أعد <رقم>* · 🗑️ *.لوحتي احذف <رقم>*",
  "│ 🔴 *.لوحتي أولوية <رقم> عاجلة* · 📅 *.لوحتي موعد <رقم> غدًا*",
  "│ 🧹 *.لوحتي نظّف* — حذف المنجزة كلها",
  "│ 🌐 *.لوحتي* وحدها: ملخص موحد + صفحة ويب بزر أخضر",
  "╰─┈─┈─⨠ ⚔️ ⨠─┈─┈─╯",
].join("\n");

function taskLine(t, i) {
  const bits = [BOARD_PRIORITY_LABELS[t.priority] || BOARD_PRIORITY_LABELS.normal];
  if (t.category) bits.push(`#${t.category}`);
  if (t.due && !t.doneAt) {
    bits.push(t.overdue ? `⚠️ متأخرة (${t.due})` : t.dueToday ? "📅 اليوم" : `📅 ${t.due}`);
  }
  return `${i + 1}. ${t.doneAt ? "✅" : "⬜"} ${t.text}\n   ${bits.join(" · ")}`;
}

function listText(s) {
  if (!s.tasks.length) {
    return "🗂️ لوحتك فارغة بعد — أضف أول مهمة:\n*.لوحتي أضف !عاجل #دراسة @غدًا مراجعة الفصل الثالث*";
  }
  const lines = s.tasks.map(taskLine);
  return [
    "╭─┈─┈─⨠ 🗂️ مهامي ⨠─┈─┈─╮",
    ...lines.map((l) => `│ ${l.replace(/\n/g, "\n│ ")}`),
    "╰─┈─┈─⨠ ⚔️ ⨠─┈─┈─╯",
    "> إنجاز: *.لوحتي أنجز <رقم>* · حذف: *.لوحتي احذف <رقم>*",
  ].join("\n");
}

function summaryText(s) {
  const empty = !s.tasks.length && !s.study.activeTasks && !s.study.dueCards
    && !s.reminders.length && !s.quests.claimable;
  if (empty) {
    return [
      "╭─┈─┈─⨠ 🗂️ لوحة موساشي الموحدة ⨠─┈─┈─╮",
      "│ لوحتك فارغة بعد — كل مهامك ستتجمع هنا:",
      "│ 1️⃣ *.لوحتي أضف مهمتي الأولى*",
      "│ 2️⃣ مهام مذاكرتك من *.مذاكرة* تظهر هنا تلقائيًا",
      "│ 3️⃣ مكافآت مهام اللعب والتذكيرات أيضًا",
      "╰─┈─┈─⨠ ⚔️ ⨠─┈─┈─╯",
    ].join("\n");
  }
  const lines = [
    "╭─┈─┈─⨠ 🗂️ لوحة موساشي الموحدة ⨠─┈─┈─╮",
    `│ ✅ مهامي: *${s.stats.active}* نشطة · أنجزت اليوم *${s.stats.doneToday}*`,
  ];
  if (s.stats.overdue) lines.push(`│ ⚠️ متأخرة: *${s.stats.overdue}* — ابدأ بها: *.لوحتي قائمة*`);
  if (s.stats.dueToday) lines.push(`│ 📅 موعدها اليوم: *${s.stats.dueToday}*`);
  if (s.stats.urgent) lines.push(`│ 🔴 عاجلة: *${s.stats.urgent}*`);
  if (s.study.activeTasks || s.study.dueCards) {
    lines.push(`│ 📚 مذاكرة: *${s.study.activeTasks}* مهمة نشطة · *${s.study.dueCards}* بطاقة مستحقة`);
  }
  if (s.quests.claimable) lines.push(`│ 🎁 مكافآت مهام لعب جاهزة: *${s.quests.claimable}* — استلم بـ *.استلام*`);
  if (s.reminders.length) {
    const next = s.reminders[0];
    lines.push(`│ ⏰ أقرب تذكير: ${next.message} (${new Date(next.dueAt).toLocaleString("ar")})`);
  }
  const nextTask = s.tasks.find((t) => !t.doneAt);
  if (nextTask) lines.push(`│ ▶️ التالية: *${nextTask.text}*`);
  lines.push("╰─┈─┈─⨠ ⚔️ ⨠─┈─┈─╯");
  return lines.join("\n");
}

async function sendBoardCard(m, conn, body) {
  const url = boardLink(m.chat, m.sender, m.pushName || "");
  const fullBody = url ? body : `${body}\n> ⚙️ صفحة الويب غير مهيأة بعد — أوامر واتساب تعمل كاملة.`;
  const isGroup = String(m.chat || "").endsWith("@g.us");
  const targetJid = isGroup ? m.sender : m.chat;
  const fallbackText = url ? webCtaFallback(fullBody, ".لوحتي") : fullBody;
  try {
    await sendInteractiveCard(conn, targetJid, {
      title: "🗂️ لوحة موساشي الموحدة",
      body: fullBody,
      fallbackBody: fallbackText,
      footer: IDENTITY.signature,
      buttons: url ? [openWebviewButton("🗂️ افتح لوحتي", url), ctaUrlButton("🌐 فتح في المتصفح", url)] : [],
    }, isGroup ? null : m);
  } catch {
    if (!isGroup) return m.reply(fallbackText);
    await conn.sendMessage(m.sender, { text: fallbackText }).catch(() => {});
  }
  if (isGroup) return m.reply("📩 أرسلت لك بطاقة لوحتك في الخاص — افتحها من الزر الأخضر 🗂️");
}

const handler = async (m, { conn, text = "" }) => {
  const raw = String(text || "").trim();
  const [firstWord = "", ...restWords] = raw.split(/\s+/).filter(Boolean);
  const sub = normalizeArabic(firstWord);
  const rest = restWords.join(" ").trim();
  const jid = m.sender;

  if (!raw) return sendBoardCard(m, conn, summaryText(boardSummary(jid)));
  if (["مساعدة", "شرح", "help"].includes(sub)) return m.reply(HELP);

  if (["اضف", "أضف", "جديدة", "مهمة"].map(normalizeArabic).includes(sub)) {
    const res = addBoardTask(jid, rest);
    if (!res.ok) return m.reply(`❌ ${res.error}`);
    const t = res.task;
    const bits = [BOARD_PRIORITY_LABELS[t.priority]];
    if (t.category) bits.push(`#${t.category}`);
    if (t.due) bits.push(`📅 ${t.due}`);
    return m.reply(`✅ أُضيفت إلى لوحتك: *${t.text}*\n> ${bits.join(" · ")}\n> اعرض لوحتك: *.لوحتي قائمة*`);
  }
  if (["قائمة", "قائمتي", "مهامي", "الكل"].map(normalizeArabic).includes(sub)) {
    return m.reply(listText(boardSummary(jid)));
  }
  if (["انجز", "أنجز", "انجزت", "أنجزت", "تم", "خلصت"].map(normalizeArabic).includes(sub)) {
    const res = completeBoardTask(jid, restWords[0]);
    return m.reply(res.ok
      ? `🎉 أنجزت: *${res.task.text}* — أنجزت اليوم ${res.doneToday}، وتبقّى ${res.remaining} نشطة.`
      : `❌ ${res.error}`);
  }
  if (["اعد", "أعد", "رجع", "رجّع"].map(normalizeArabic).includes(sub)) {
    const res = reopenBoardTask(jid, restWords[0]);
    return m.reply(res.ok ? `↩️ أُعيدت إلى النشطة: *${res.task.text}*` : `❌ ${res.error}`);
  }
  if (["احذف", "حذف"].map(normalizeArabic).includes(sub)) {
    const res = deleteBoardTask(jid, restWords[0]);
    return m.reply(res.ok ? `🗑️ حُذفت: *${res.deleted.text}*` : `❌ ${res.error}`);
  }
  if (["نظف", "نظّف", "تنظيف"].map(normalizeArabic).includes(sub)) {
    const res = clearDoneBoardTasks(jid);
    return m.reply(res.ok ? `🧹 حُذفت ${res.removed} مهمة منجزة — لوحتك نظيفة.` : `❌ ${res.error}`);
  }
  if (sub === normalizeArabic("أولوية")) {
    const res = setBoardTaskPriority(jid, restWords[0], restWords[1]);
    return m.reply(res.ok
      ? `✅ أولوية «${res.task.text}» الآن: ${BOARD_PRIORITY_LABELS[res.task.priority]}`
      : `❌ ${res.error}`);
  }
  if (sub === normalizeArabic("موعد")) {
    const res = setBoardTaskDue(jid, restWords[0], restWords.slice(1).join(" "));
    return m.reply(res.ok
      ? (res.task.due ? `📅 موعد «${res.task.text}»: ${res.task.due}` : `📅 أُلغي موعد «${res.task.text}».`)
      : `❌ ${res.error}`);
  }
  return m.reply(`${HELP}\n> لم أفهم «${firstWord}» — جرّب أحد الأوامر فوق.`);
};

handler.command = ["لوحتي", "لوحة_مهامي"];
handler.usage = [".لوحتي", ".لوحتي أضف !عاجل #دراسة @غدًا <نص>", ".لوحتي قائمة", ".لوحتي أنجز <رقم>"];
handler.category = "tools";
handler.desc = "لوحة موساشي الموحدة: مهام شخصية بأولوية وتصنيف وموعد، تجمع مهام المذاكرة ومهام اللعب والتذكيرات في ملخص واحد وصفحة ويب بزر أخضر.";
export default handler;
