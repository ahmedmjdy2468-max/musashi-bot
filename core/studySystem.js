/**
 * 🔱 MUSASHI BOT · core/studySystem.js
 * نظام «مذاكرة موساشي»: مهام مذاكرة شخصية + بطاقات مراجعة بتكرار متباعد
 * + جلسات تركيز (بومودورو) بسلسلة أيام — بيانات حقيقية لكل عضو في
 * global.db.users[jid].study، بلا أي بيانات وهمية: الجديد يبدأ فارغًا.
 * نفس الدوال تخدم أوامر واتساب (modules/tools/study.js) وصفحة الويب
 * (lib/studyWeb.js) — بلا منطق مكرر.
 */

export const STUDY_TASK_MAX_ACTIVE = 50;
export const STUDY_TASK_TEXT_MAX = 120;
export const STUDY_CARD_MAX = 200;
export const STUDY_CARD_FRONT_MAX = 160;
export const STUDY_CARD_BACK_MAX = 400;
export const STUDY_FOCUS_MIN_MINUTES = 5;
export const STUDY_FOCUS_MAX_MINUTES = 180;
/** فواصل المراجعة بالأيام حسب صندوق البطاقة (تكرار متباعد مبسّط). */
export const STUDY_REVIEW_INTERVALS_DAYS = [0, 1, 3, 7, 14, 30, 60];
const DAY_MS = 24 * 60 * 60 * 1000;

function cleanText(value, maxLen) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function newId(prefix, now) {
  return `${prefix}${now.toString(36)}${Math.floor(Math.random() * 46656).toString(36)}`;
}

/** مفتاح اليوم بتوقيت البوت (+04) حتى لا تنكسر السلسلة عند منتصف الليل UTC. */
export function studyDayKey(now = Date.now()) {
  return new Date(now + 4 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function previousDayKey(dayKey) {
  const t = Date.parse(`${dayKey}T00:00:00Z`);
  return Number.isFinite(t) ? new Date(t - DAY_MS).toISOString().slice(0, 10) : "";
}

/** يهيئ حساب المذاكرة للعضو عند أول لمسة — فارغ تمامًا بلا بيانات مصنوعة. */
export function ensureStudy(jid, { now = Date.now() } = {}) {
  if (!jid || typeof jid !== "string") return null;
  global.db ??= {};
  global.db.users ??= {};
  global.db.users[jid] ??= {};
  const user = global.db.users[jid];
  user.study ??= {};
  const s = user.study;
  if (!Array.isArray(s.tasks)) s.tasks = [];
  if (!Array.isArray(s.cards)) s.cards = [];
  s.focus ??= {};
  if (typeof s.focus !== "object" || Array.isArray(s.focus)) s.focus = {};
  s.focus.active ??= null;
  s.focus.totalMinutes = Math.max(0, Math.floor(Number(s.focus.totalMinutes) || 0));
  s.focus.sessions = Math.max(0, Math.floor(Number(s.focus.sessions) || 0));
  s.focus.streak = Math.max(0, Math.floor(Number(s.focus.streak) || 0));
  s.focus.bestStreak = Math.max(s.focus.streak, Math.floor(Number(s.focus.bestStreak) || 0));
  s.focus.lastDay = typeof s.focus.lastDay === "string" ? s.focus.lastDay : "";
  s.createdAt = Number(s.createdAt) || now;
  return s;
}

function touch() {
  try { global.db?.touch?.(); } catch {}
}

/* ─────────────── مهام المذاكرة ─────────────── */

export function listStudyTasks(jid, { includeDone = true } = {}) {
  const s = ensureStudy(jid);
  if (!s) return [];
  return s.tasks
    .filter((t) => includeDone || !t.doneAt)
    .slice()
    .sort((a, b) => (a.doneAt ? 1 : 0) - (b.doneAt ? 1 : 0) || (a.createdAt || 0) - (b.createdAt || 0))
    .map((t) => ({ ...t }));
}

export function addStudyTask(jid, textRaw, { now = Date.now() } = {}) {
  const text = cleanText(textRaw, STUDY_TASK_TEXT_MAX);
  if (!text) return { ok: false, error: "اكتب نص المهمة. مثال: *.مذاكرة مهمة مراجعة كلمات الوحدة الأولى*" };
  const s = ensureStudy(jid, { now });
  if (!s) return { ok: false, error: "حساب غير صالح." };
  const active = s.tasks.filter((t) => !t.doneAt);
  if (active.length >= STUDY_TASK_MAX_ACTIVE) {
    return { ok: false, error: `لديك ${STUDY_TASK_MAX_ACTIVE} مهمة نشطة — أنجز أو احذف واحدة أولًا.` };
  }
  const task = { id: newId("t", now), text, createdAt: now, doneAt: 0 };
  s.tasks.push(task);
  touch();
  return { ok: true, task: { ...task } };
}

function resolveTask(s, ref) {
  const list = listStudyTasksFrom(s);
  const byId = list.find((t) => t.id === ref);
  if (byId) return s.tasks.find((t) => t.id === byId.id);
  const n = Math.floor(Number(ref));
  if (Number.isInteger(n) && n >= 1 && n <= list.length) {
    return s.tasks.find((t) => t.id === list[n - 1].id);
  }
  return null;
}

function listStudyTasksFrom(s) {
  return s.tasks
    .slice()
    .sort((a, b) => (a.doneAt ? 1 : 0) - (b.doneAt ? 1 : 0) || (a.createdAt || 0) - (b.createdAt || 0));
}

export function completeStudyTask(jid, ref, { now = Date.now() } = {}) {
  const s = ensureStudy(jid, { now });
  if (!s) return { ok: false, error: "حساب غير صالح." };
  const task = resolveTask(s, ref);
  if (!task) return { ok: false, error: "لم أجد مهمة بهذا الرقم — اعرض مهامك بـ *.مذاكرة مهامي*." };
  if (task.doneAt) return { ok: false, error: "هذه المهمة منجزة أصلًا ✅" };
  task.doneAt = now;
  touch();
  return { ok: true, task: { ...task }, remaining: s.tasks.filter((t) => !t.doneAt).length };
}

export function deleteStudyTask(jid, ref, { now = Date.now() } = {}) {
  const s = ensureStudy(jid, { now });
  if (!s) return { ok: false, error: "حساب غير صالح." };
  const task = resolveTask(s, ref);
  if (!task) return { ok: false, error: "لم أجد مهمة بهذا الرقم — اعرض مهامك بـ *.مذاكرة مهامي*." };
  s.tasks = s.tasks.filter((t) => t.id !== task.id);
  touch();
  return { ok: true, deleted: { ...task } };
}

/* ─────────────── بطاقات المراجعة ─────────────── */

export function listStudyCards(jid) {
  const s = ensureStudy(jid);
  if (!s) return [];
  return s.cards.slice().sort((a, b) => (a.dueAt || 0) - (b.dueAt || 0)).map((c) => ({ ...c }));
}

export function dueStudyCards(jid, { now = Date.now() } = {}) {
  return listStudyCards(jid).filter((c) => (c.dueAt || 0) <= now);
}

export function addStudyCard(jid, frontRaw, backRaw, { now = Date.now() } = {}) {
  const front = cleanText(frontRaw, STUDY_CARD_FRONT_MAX);
  const back = cleanText(backRaw, STUDY_CARD_BACK_MAX);
  if (!front || !back) {
    return { ok: false, error: "اكتب وجهي البطاقة مفصولين بـ |. مثال: *.مذاكرة بطاقة كلمة abundant | وفير*" };
  }
  const s = ensureStudy(jid, { now });
  if (!s) return { ok: false, error: "حساب غير صالح." };
  if (s.cards.length >= STUDY_CARD_MAX) {
    return { ok: false, error: `وصلت حد ${STUDY_CARD_MAX} بطاقة — احذف بطاقات قديمة أولًا.` };
  }
  const card = { id: newId("c", now), front, back, box: 0, dueAt: now, reviews: 0, createdAt: now };
  s.cards.push(card);
  touch();
  return { ok: true, card: { ...card } };
}

export function deleteStudyCard(jid, ref, { now = Date.now() } = {}) {
  const s = ensureStudy(jid, { now });
  if (!s) return { ok: false, error: "حساب غير صالح." };
  const list = listStudyCards(jid);
  const n = Math.floor(Number(ref));
  const found = list.find((c) => c.id === ref) || (n >= 1 && n <= list.length ? list[n - 1] : null);
  if (!found) return { ok: false, error: "لم أجد بطاقة بهذا الرقم — اعرض بطاقاتك بـ *.مذاكرة بطاقاتي*." };
  s.cards = s.cards.filter((c) => c.id !== found.id);
  touch();
  return { ok: true, deleted: found };
}

/**
 * تقييم مراجعة بطاقة: again (نسيتها → ترجع للصفر وتستحق اليوم) ·
 * good (تذكّرتها → صندوق أعلى) · easy (سهلة → صندوقان).
 */
export function reviewStudyCard(jid, ref, gradeRaw, { now = Date.now() } = {}) {
  const grade = String(gradeRaw || "").trim().toLowerCase();
  const grades = { again: "again", نسيت: "again", صعبة: "again", good: "good", تذكرت: "good", صح: "good", easy: "easy", سهلة: "easy" };
  const g = grades[grade];
  if (!g) return { ok: false, error: "قيّم البطاقة: *نسيت* أو *تذكرت* أو *سهلة*." };
  const s = ensureStudy(jid, { now });
  if (!s) return { ok: false, error: "حساب غير صالح." };
  const list = listStudyCards(jid);
  const n = Math.floor(Number(ref));
  const found = list.find((c) => c.id === ref) || (n >= 1 && n <= list.length ? list[n - 1] : null);
  if (!found) return { ok: false, error: "لم أجد بطاقة بهذا الرقم — ابدأ المراجعة بـ *.مذاكرة راجع*." };
  const card = s.cards.find((c) => c.id === found.id);
  const maxBox = STUDY_REVIEW_INTERVALS_DAYS.length - 1;
  if (g === "again") card.box = 0;
  else if (g === "good") card.box = Math.min(maxBox, (card.box || 0) + 1);
  else card.box = Math.min(maxBox, (card.box || 0) + 2);
  card.reviews = (card.reviews || 0) + 1;
  card.lastReviewedAt = now;
  card.dueAt = now + STUDY_REVIEW_INTERVALS_DAYS[card.box] * DAY_MS;
  touch();
  return {
    ok: true,
    card: { ...card },
    nextInDays: STUDY_REVIEW_INTERVALS_DAYS[card.box],
    dueRemaining: s.cards.filter((c) => (c.dueAt || 0) <= now).length,
  };
}

/* ─────────────── جلسات التركيز ─────────────── */

export function startFocusSession(jid, minutesRaw, { now = Date.now() } = {}) {
  const minutes = Math.floor(Number(String(minutesRaw ?? "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))));
  if (!Number.isFinite(minutes) || minutes < STUDY_FOCUS_MIN_MINUTES || minutes > STUDY_FOCUS_MAX_MINUTES) {
    return { ok: false, error: `مدة التركيز بين ${STUDY_FOCUS_MIN_MINUTES} و ${STUDY_FOCUS_MAX_MINUTES} دقيقة. مثال: *.مذاكرة تركيز 25*` };
  }
  const s = ensureStudy(jid, { now });
  if (!s) return { ok: false, error: "حساب غير صالح." };
  if (s.focus.active && s.focus.active.endsAt > now) {
    const left = Math.ceil((s.focus.active.endsAt - now) / 60000);
    return { ok: false, error: `لديك جلسة تركيز جارية — تبقّى نحو ${left} دقيقة. أنهها بـ *.مذاكرة انهاء* أو ألغها بـ *.مذاكرة الغاء*.` };
  }
  s.focus.active = { startedAt: now, endsAt: now + minutes * 60000, plannedMinutes: minutes };
  touch();
  return { ok: true, active: { ...s.focus.active } };
}

/**
 * إنهاء جلسة التركيز: تُحتسب الدقائق المنقضية فعليًا (بسقف المخطط)،
 * ولا تُحتسب جلسة أقل من دقيقة. السلسلة تُبنى على أيام (+04) متتالية.
 */
export function finishFocusSession(jid, { now = Date.now(), cancel = false } = {}) {
  const s = ensureStudy(jid, { now });
  if (!s) return { ok: false, error: "حساب غير صالح." };
  const active = s.focus.active;
  if (!active) return { ok: false, error: "لا توجد جلسة تركيز جارية — ابدأ بـ *.مذاكرة تركيز 25*." };
  s.focus.active = null;
  if (cancel) {
    touch();
    return { ok: true, cancelled: true, creditedMinutes: 0, focus: focusView(s, now) };
  }
  const elapsedMinutes = Math.floor((now - active.startedAt) / 60000);
  const credited = Math.max(0, Math.min(active.plannedMinutes || 0, elapsedMinutes));
  if (credited < 1) {
    touch();
    return { ok: true, cancelled: false, creditedMinutes: 0, tooShort: true, focus: focusView(s, now) };
  }
  s.focus.totalMinutes += credited;
  s.focus.sessions += 1;
  const today = studyDayKey(now);
  if (s.focus.lastDay !== today) {
    s.focus.streak = s.focus.lastDay === previousDayKey(today) ? s.focus.streak + 1 : 1;
    s.focus.lastDay = today;
    s.focus.bestStreak = Math.max(s.focus.bestStreak, s.focus.streak);
  }
  touch();
  return { ok: true, cancelled: false, creditedMinutes: credited, plannedMinutes: active.plannedMinutes, focus: focusView(s, now) };
}

function focusView(s, now) {
  const active = s.focus.active && s.focus.active.endsAt > now ? { ...s.focus.active } : null;
  return {
    active,
    remainingMs: active ? Math.max(0, active.endsAt - now) : 0,
    totalMinutes: s.focus.totalMinutes,
    sessions: s.focus.sessions,
    streak: s.focus.streak,
    bestStreak: s.focus.bestStreak,
    lastDay: s.focus.lastDay,
  };
}

/** ملخص المذاكرة الكامل — يُعرض في واتساب والويب كما هو. */
export function studySummary(jid, { now = Date.now() } = {}) {
  const s = ensureStudy(jid, { now });
  if (!s) return null;
  const tasks = listStudyTasks(jid);
  const cards = listStudyCards(jid);
  return {
    tasks,
    activeTasks: tasks.filter((t) => !t.doneAt).length,
    doneTasks: tasks.filter((t) => t.doneAt).length,
    cards,
    dueCards: cards.filter((c) => (c.dueAt || 0) <= now).length,
    focus: focusView(s, now),
    now,
  };
}
