/**
 * 🔱 MUSASHI BOT · core/tasksBoard.js
 * «لوحة موساشي الموحدة» (.لوحتي): مهام شخصية بأولوية وتصنيف وموعد،
 * تجمع في عرض واحد — قراءة فقط — مهام المذاكرة ومهام اللعب اليومية/
 * الأسبوعية وتذكيراتك القادمة، حتى لا تتشتت بين الأنظمة.
 * البيانات الحقيقية فقط في global.db.users[jid].board — الجديد يبدأ فارغًا.
 * نفس الدوال تخدم واتساب (modules/tools/tasks_board.js) والويب
 * (lib/tasksBoardWeb.js) — بلا منطق مكرر، وبلا لمس بيانات الأنظمة الأخرى.
 */
import { listStudyTasks, studySummary } from "./studySystem.js";
import { getUserQuests } from "./quests.js";
import { normalizeArabic } from "./normalizeArabic.js";

export const BOARD_TASK_MAX_ACTIVE = 100;
export const BOARD_TASK_TEXT_MAX = 160;
export const BOARD_CATEGORY_MAX = 24;
export const BOARD_PRIORITIES = Object.freeze(["high", "normal", "low"]);
export const BOARD_PRIORITY_LABELS = Object.freeze({
  high: "🔴 عاجلة",
  normal: "🟡 عادية",
  low: "🔵 هادئة",
});
const DAY_MS = 24 * 60 * 60 * 1000;
const TZ_OFFSET_MS = 4 * 60 * 60 * 1000; // توقيت البوت (+04) مثل نظام المذاكرة

function cleanText(value, maxLen) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function newId(now) {
  return `b${now.toString(36)}${Math.floor(Math.random() * 46656).toString(36)}`;
}

/** مفتاح اليوم بتوقيت +04 — أساس تصنيف «اليوم/متأخرة/قادمة». */
export function boardDayKey(now = Date.now()) {
  return new Date(now + TZ_OFFSET_MS).toISOString().slice(0, 10);
}

function dayKeyToMs(dayKey) {
  const t = Date.parse(`${dayKey}T00:00:00Z`);
  return Number.isFinite(t) ? t - TZ_OFFSET_MS : NaN;
}

export function addDaysToKey(dayKey, days) {
  const ms = dayKeyToMs(dayKey);
  if (!Number.isFinite(ms)) return "";
  return boardDayKey(ms + days * DAY_MS);
}

/**
 * تحليل موعد عربي/رقمي: اليوم · غدًا/بكرة · بعد N يوم/أيام · YYYY-MM-DD · DD/MM
 * يرجع مفتاح يوم YYYY-MM-DD أو "" عند الفشل. لا يقبل موعدًا قبل اليوم.
 */
export function parseDueInput(raw, { now = Date.now() } = {}) {
  const text = normalizeArabic(String(raw ?? "").trim().replace(/^@/, ""));
  if (!text) return "";
  const today = boardDayKey(now);
  if (["اليوم", "today"].includes(text)) return today;
  if (["غدا", "غد", "بكرة", "بكره", "tomorrow"].includes(text)) return addDaysToKey(today, 1);
  const after = text.match(/^بعد\s*(\d{1,3})\s*(يوم|ايام|أيام)?$/);
  if (after) {
    const n = Number(after[1]);
    if (n >= 1 && n <= 365) return addDaysToKey(today, n);
    return "";
  }
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    const key = `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
    // تحقق من تاريخ حقيقي (لا 2026-02-31) ومن أنه ليس في الماضي
    if (boardDayKey(dayKeyToMs(key)) === key && key >= today) return key;
    return "";
  }
  const dm = text.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (dm) {
    const year = Number(today.slice(0, 4));
    let key = `${year}-${dm[2].padStart(2, "0")}-${dm[1].padStart(2, "0")}`;
    if (boardDayKey(dayKeyToMs(key)) !== key) return "";
    if (key < today) key = `${year + 1}-${key.slice(5)}`; // أقرب حدوث قادم
    return key;
  }
  return "";
}

export function parsePriorityInput(raw) {
  const text = normalizeArabic(String(raw ?? "").trim().replace(/^!/, ""));
  const inList = (words) => words.map((w) => normalizeArabic(w)).includes(text);
  if (inList(["عاجل", "عاجلة", "عالية", "عالي", "مهم", "مهمة", "high", "urgent"])) return "high";
  if (inList(["هادئة", "هادي", "منخفضة", "منخفض", "low"])) return "low";
  if (inList(["عادية", "عادي", "متوسطة", "normal"])) return "normal";
  return "";
}

/**
 * تحليل سطر إضافة واتساب: [!عاجل] [#تصنيف] [@غدًا] نص المهمة
 * العلامات في أي ترتيب في بداية السطر؛ الباقي هو النص.
 */
export function parseBoardAddInput(raw, { now = Date.now() } = {}) {
  let rest = String(raw ?? "").trim();
  let priority = "normal";
  let category = "";
  let due = "";
  let dueInvalid = false;
  for (let i = 0; i < 4; i++) {
    const m = rest.match(/^([!#@])(\S+)\s*/);
    if (!m) break;
    const [, mark, word] = m;
    if (mark === "!") {
      const p = parsePriorityInput(word);
      if (!p) break;
      priority = p;
    } else if (mark === "#") {
      category = cleanText(word.replace(/_/g, " "), BOARD_CATEGORY_MAX);
    } else {
      // @بعد3 / @بعد_3_أيام تُكتب بلا مسافات داخل العلامة
      const dueWord = word.replace(/_/g, " ").replace(/^بعد\s*(\d)/, "بعد $1");
      const parsed = parseDueInput(dueWord, { now });
      if (!parsed) dueInvalid = true;
      else due = parsed;
    }
    rest = rest.slice(m[0].length).trim();
  }
  return { text: cleanText(rest, BOARD_TASK_TEXT_MAX), priority, category, due, dueInvalid };
}

/** يهيئ لوحة العضو عند أول لمسة — فارغة تمامًا بلا بيانات مصنوعة. */
export function ensureBoard(jid, { now = Date.now() } = {}) {
  if (!jid || typeof jid !== "string") return null;
  global.db ??= {};
  global.db.users ??= {};
  global.db.users[jid] ??= {};
  const user = global.db.users[jid];
  user.board ??= {};
  const b = user.board;
  if (!Array.isArray(b.tasks)) b.tasks = [];
  b.tasks = b.tasks.filter((t) => t && typeof t === "object" && typeof t.text === "string");
  b.createdAt = Number(b.createdAt) || now;
  return b;
}

function touch() {
  try { global.db?.touch?.(); } catch {}
}

const PRIORITY_RANK = { high: 0, normal: 1, low: 2 };

/** ترتيب العرض: النشطة أولًا (متأخرة ثم اليوم ثم الأقرب موعدًا ثم الأولوية)، ثم المنجزة. */
export function sortBoardTasks(tasks, { now = Date.now() } = {}) {
  const today = boardDayKey(now);
  const bucket = (t) => {
    if (t.doneAt) return 4;
    if (t.due && t.due < today) return 0;
    if (t.due === today) return 1;
    if (t.due) return 2;
    return 3;
  };
  return tasks.slice().sort((a, b) =>
    bucket(a) - bucket(b)
    || String(a.due || "9999").localeCompare(String(b.due || "9999"))
    || (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1)
    || (a.createdAt || 0) - (b.createdAt || 0));
}

export function listBoardTasks(jid, { now = Date.now() } = {}) {
  const b = ensureBoard(jid, { now });
  if (!b) return [];
  const today = boardDayKey(now);
  return sortBoardTasks(b.tasks, { now }).map((t) => ({
    id: t.id,
    text: t.text,
    priority: BOARD_PRIORITIES.includes(t.priority) ? t.priority : "normal",
    category: t.category || "",
    due: t.due || "",
    overdue: Boolean(!t.doneAt && t.due && t.due < today),
    dueToday: Boolean(!t.doneAt && t.due === today),
    createdAt: t.createdAt || 0,
    doneAt: t.doneAt || 0,
  }));
}

export function addBoardTask(jid, input, { now = Date.now() } = {}) {
  const parsed = typeof input === "string"
    ? parseBoardAddInput(input, { now })
    : {
        text: cleanText(input?.text, BOARD_TASK_TEXT_MAX),
        priority: BOARD_PRIORITIES.includes(input?.priority) ? input.priority : "normal",
        category: cleanText(input?.category, BOARD_CATEGORY_MAX),
        due: input?.due ? parseDueInput(input.due, { now }) : "",
        dueInvalid: Boolean(input?.due) && !parseDueInput(input.due, { now }),
      };
  if (parsed.dueInvalid) {
    return { ok: false, error: "الموعد غير مفهوم أو في الماضي — جرّب @اليوم أو @غدًا أو @بعد3 أو @2026-12-30." };
  }
  if (!parsed.text) {
    return { ok: false, error: "اكتب نص المهمة. مثال: *.لوحتي أضف !عاجل #دراسة @غدًا مراجعة الفصل الثالث*" };
  }
  const b = ensureBoard(jid, { now });
  if (!b) return { ok: false, error: "حساب غير صالح." };
  const active = b.tasks.filter((t) => !t.doneAt);
  if (active.length >= BOARD_TASK_MAX_ACTIVE) {
    return { ok: false, error: `لديك ${BOARD_TASK_MAX_ACTIVE} مهمة نشطة — أنجز أو احذف واحدة أولًا.` };
  }
  const task = {
    id: newId(now),
    text: parsed.text,
    priority: parsed.priority,
    category: parsed.category,
    due: parsed.due,
    createdAt: now,
    doneAt: 0,
  };
  b.tasks.push(task);
  touch();
  return { ok: true, task: { ...task } };
}

function resolveBoardTask(b, ref, now) {
  const list = sortBoardTasks(b.tasks, { now });
  const byId = list.find((t) => t.id === ref);
  if (byId) return b.tasks.find((t) => t.id === byId.id);
  const n = Math.floor(Number(ref));
  if (Number.isInteger(n) && n >= 1 && n <= list.length) {
    return b.tasks.find((t) => t.id === list[n - 1].id);
  }
  return null;
}

export function completeBoardTask(jid, ref, { now = Date.now() } = {}) {
  const b = ensureBoard(jid, { now });
  if (!b) return { ok: false, error: "حساب غير صالح." };
  const task = resolveBoardTask(b, ref, now);
  if (!task) return { ok: false, error: "لم أجد مهمة بهذا الرقم — اعرض لوحتك بـ *.لوحتي قائمة*." };
  if (task.doneAt) return { ok: false, error: "هذه المهمة منجزة أصلًا ✅" };
  task.doneAt = now;
  touch();
  return {
    ok: true,
    task: { ...task },
    remaining: b.tasks.filter((t) => !t.doneAt).length,
    doneToday: b.tasks.filter((t) => t.doneAt && boardDayKey(t.doneAt) === boardDayKey(now)).length,
  };
}

export function reopenBoardTask(jid, ref, { now = Date.now() } = {}) {
  const b = ensureBoard(jid, { now });
  if (!b) return { ok: false, error: "حساب غير صالح." };
  const task = resolveBoardTask(b, ref, now);
  if (!task) return { ok: false, error: "لم أجد مهمة بهذا الرقم — اعرض لوحتك بـ *.لوحتي قائمة*." };
  if (!task.doneAt) return { ok: false, error: "هذه المهمة نشطة أصلًا." };
  task.doneAt = 0;
  touch();
  return { ok: true, task: { ...task } };
}

export function deleteBoardTask(jid, ref, { now = Date.now() } = {}) {
  const b = ensureBoard(jid, { now });
  if (!b) return { ok: false, error: "حساب غير صالح." };
  const task = resolveBoardTask(b, ref, now);
  if (!task) return { ok: false, error: "لم أجد مهمة بهذا الرقم — اعرض لوحتك بـ *.لوحتي قائمة*." };
  b.tasks = b.tasks.filter((t) => t.id !== task.id);
  touch();
  return { ok: true, deleted: { ...task } };
}

export function setBoardTaskPriority(jid, ref, priorityRaw, { now = Date.now() } = {}) {
  const priority = BOARD_PRIORITIES.includes(priorityRaw) ? priorityRaw : parsePriorityInput(priorityRaw);
  if (!priority) return { ok: false, error: "الأولوية: عاجلة أو عادية أو هادئة. مثال: *.لوحتي أولوية 2 عاجلة*" };
  const b = ensureBoard(jid, { now });
  if (!b) return { ok: false, error: "حساب غير صالح." };
  const task = resolveBoardTask(b, ref, now);
  if (!task) return { ok: false, error: "لم أجد مهمة بهذا الرقم — اعرض لوحتك بـ *.لوحتي قائمة*." };
  task.priority = priority;
  touch();
  return { ok: true, task: { ...task } };
}

export function setBoardTaskDue(jid, ref, dueRaw, { now = Date.now() } = {}) {
  const clear = ["بدون", "الغاء", "إلغاء", "none"].includes(normalizeArabic(String(dueRaw ?? "").trim()));
  const due = clear ? "" : parseDueInput(dueRaw, { now });
  if (!clear && !due) {
    return { ok: false, error: "الموعد غير مفهوم أو في الماضي — جرّب: اليوم · غدًا · بعد 3 · 2026-12-30 · بدون." };
  }
  const b = ensureBoard(jid, { now });
  if (!b) return { ok: false, error: "حساب غير صالح." };
  const task = resolveBoardTask(b, ref, now);
  if (!task) return { ok: false, error: "لم أجد مهمة بهذا الرقم — اعرض لوحتك بـ *.لوحتي قائمة*." };
  task.due = due;
  touch();
  return { ok: true, task: { ...task } };
}

/** حذف المنجزة كلها دفعة واحدة (تنظيف اللوحة). */
export function clearDoneBoardTasks(jid, { now = Date.now() } = {}) {
  const b = ensureBoard(jid, { now });
  if (!b) return { ok: false, error: "حساب غير صالح." };
  const removed = b.tasks.filter((t) => t.doneAt).length;
  if (!removed) return { ok: false, error: "لا مهام منجزة لحذفها." };
  b.tasks = b.tasks.filter((t) => !t.doneAt);
  touch();
  return { ok: true, removed };
}

/**
 * الملخص الموحد: مهامك الشخصية + (قراءة فقط) مهام مذاكرة نشطة،
 * مهام لعب جارية/جاهزة للاستلام، وتذكيرات قادمة باسمك.
 * لا يعدّل بيانات الأنظمة الأخرى (تهيئة فارغة عند أول قراءة فقط).
 */
export function boardSummary(jid, { now = Date.now() } = {}) {
  const tasks = listBoardTasks(jid, { now });
  const today = boardDayKey(now);
  const active = tasks.filter((t) => !t.doneAt);
  const done = tasks.filter((t) => t.doneAt);

  let study = { activeTasks: 0, dueCards: 0, tasks: [] };
  try {
    const s = studySummary(jid, { now });
    study = {
      activeTasks: s.activeTasks,
      dueCards: s.dueCards,
      tasks: listStudyTasks(jid).filter((t) => !t.doneAt).slice(0, 5)
        .map((t) => ({ id: t.id, text: t.text })),
    };
  } catch {}

  let quests = { claimable: 0, daily: [], weekly: [] };
  try {
    const q = getUserQuests(jid, { now, markLogin: false });
    const slim = (list) => list.map((x) => ({
      id: x.id, title: x.title, progress: x.progress, target: x.target,
      completed: x.completed, claimed: x.claimed, claimable: x.claimable,
    }));
    quests = { claimable: q.claimableCount, daily: slim(q.daily), weekly: slim(q.weekly) };
  } catch {}

  const reminders = (Array.isArray(global.db?.reminders) ? global.db.reminders : [])
    .filter((r) => r && r.sender === jid && Number(r.dueAt) > now)
    .sort((a, b) => a.dueAt - b.dueAt)
    .slice(0, 5)
    .map((r) => ({ id: r.id, message: cleanText(r.message, 120), dueAt: Number(r.dueAt) }));

  const categories = {};
  for (const t of active) {
    if (t.category) categories[t.category] = (categories[t.category] || 0) + 1;
  }

  return {
    today,
    tasks,
    stats: {
      active: active.length,
      done: done.length,
      overdue: active.filter((t) => t.overdue).length,
      dueToday: active.filter((t) => t.dueToday).length,
      urgent: active.filter((t) => t.priority === "high").length,
      doneToday: done.filter((t) => boardDayKey(t.doneAt) === today).length,
      completionRate: tasks.length ? Math.round((done.length / tasks.length) * 100) : 0,
    },
    categories,
    study,
    quests,
    reminders,
  };
}
