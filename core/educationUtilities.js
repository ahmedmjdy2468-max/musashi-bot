/**
 * 🔱 MUSASHI BOT · core/educationUtilities.js
 * حزمة التعليم والأدوات (Batch 1): آيلتس (مفردات/اختبار/حاسبة باند/كتابة/تحدث)
 * + نحو عربي + تدريب رياضيات + عادات + قائمة مشتركة + مصاريف جماعية
 * + تركيز جماعي. محتوى أصلي مكتوب لهذا المشروع (clean-room) — لا نصوص
 * منسوخة من أي بوت آخر. النقاط داخلية تعليمية فقط، بسقف يومي، وكل سؤال
 * يُحتسب مرة واحدة (idempotent) فلا يمكن تكرار الإجابة لنقاط إضافية.
 */

export const EDU_DAILY_POINT_CAP = 50;
export const HABIT_MAX = 20;
export const SHARED_TODO_MAX = 50;
export const EXPENSE_MAX_ENTRIES = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

function clean(value, max = 120) {
  return String(value ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
export function eduDayKey(now = Date.now()) {
  return new Date(now + 4 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
function prevDay(key) {
  const t = Date.parse(`${key}T00:00:00Z`);
  return Number.isFinite(t) ? new Date(t - DAY_MS).toISOString().slice(0, 10) : "";
}
function touch() { try { global.db?.touch?.(); } catch {} }

export function ensureEdu(jid) {
  if (!jid || typeof jid !== "string") return null;
  global.db ??= {}; global.db.users ??= {}; global.db.users[jid] ??= {};
  const u = global.db.users[jid];
  u.edu ??= {};
  const e = u.edu;
  if (!Array.isArray(e.habits)) e.habits = [];
  e.points = Math.max(0, Math.floor(Number(e.points) || 0));
  e.pointsDay = typeof e.pointsDay === "string" ? e.pointsDay : "";
  e.pointsToday = Math.max(0, Math.floor(Number(e.pointsToday) || 0));
  e.quiz = e.quiz && typeof e.quiz === "object" ? e.quiz : null;
  e.math = e.math && typeof e.math === "object" ? e.math : null;
  e.answered = e.answered && typeof e.answered === "object" ? e.answered : {};
  return e;
}
function ensureChat(chat) {
  if (!chat || typeof chat !== "string") return null;
  global.db ??= {}; global.db.chats ??= {}; global.db.chats[chat] ??= {};
  const c = global.db.chats[chat];
  if (!Array.isArray(c.sharedTodo)) c.sharedTodo = [];
  if (!Array.isArray(c.expenses)) c.expenses = [];
  c.groupFocus = c.groupFocus && typeof c.groupFocus === "object" ? c.groupFocus : null;
  return c;
}
/** نقاط بسقف يومي — تُرجع ما أُضيف فعلاً. */
export function awardEduPoints(jid, amount, now = Date.now()) {
  const e = ensureEdu(jid); if (!e) return 0;
  const day = eduDayKey(now);
  if (e.pointsDay !== day) { e.pointsDay = day; e.pointsToday = 0; }
  const add = Math.max(0, Math.min(Math.floor(amount) || 0, EDU_DAILY_POINT_CAP - e.pointsToday));
  e.points += add; e.pointsToday += add; touch();
  return add;
}

/* ─────────────── آيلتس: حاسبة الباند ─────────────── */
/** تقريب الآيلتس الرسمي: .25 تصعد لنصف، .75 تصعد لعدد كامل. */
export function ieltsBandOverall(listening, reading, writing, speaking) {
  const parts = [listening, reading, writing, speaking].map(Number);
  if (parts.some((p) => !Number.isFinite(p) || p < 0 || p > 9)) return null;
  const avg = parts.reduce((a, b) => a + b, 0) / 4;
  const whole = Math.floor(avg); const frac = avg - whole;
  const overall = frac < 0.25 ? whole : frac < 0.75 ? whole + 0.5 : whole + 1;
  return { average: Number(avg.toFixed(3)), overall: Math.min(9, overall) };
}

/* ─────────────── آيلتس: مفردات أصلية ─────────────── */
export const IELTS_VOCAB = [
  ["abundant", "وفير / غزير", "Water is abundant in this region."],
  ["crucial", "حاسم / بالغ الأهمية", "Sleep is crucial for memory."],
  ["inevitable", "لا مفرّ منه", "Change is inevitable in technology."],
  ["significant", "ملحوظ / مهم", "There was a significant increase in prices."],
  ["consequently", "وبالتالي", "He missed the bus; consequently, he was late."],
  ["whereas", "بينما / في حين أن", "Cities are crowded, whereas villages are quiet."],
  ["beneficial", "مفيد / نافع", "Reading is beneficial for vocabulary."],
  ["detrimental", "ضارّ", "Smoking is detrimental to health."],
  ["approximately", "تقريبًا", "The journey takes approximately two hours."],
  ["particularly", "خصوصًا / لا سيما", "I enjoy sports, particularly football."],
  ["furthermore", "علاوة على ذلك", "Furthermore, the plan saves money."],
  ["nevertheless", "ومع ذلك", "It was hard; nevertheless, he finished."],
  ["phenomenon", "ظاهرة", "Rain in summer is a rare phenomenon here."],
  ["contribute", "يُسهم / يساهم", "Exercise contributes to good health."],
  ["decline", "ينخفض / تراجع", "Sales declined last year."],
  ["emphasise", "يؤكد / يشدّد على", "Teachers emphasise daily practice."],
  ["inefficient", "غير فعّال", "The old system was inefficient."],
  ["majority", "الأغلبية", "The majority of students passed."],
  ["minority", "الأقلية", "Only a minority opposed the idea."],
  ["obtain", "يحصل على", "You can obtain a certificate online."],
  ["potential", "محتمل / إمكانية", "The plan has great potential."],
  ["previous", "سابق", "In the previous lesson, we studied verbs."],
  ["primary", "أساسي / رئيسي", "Safety is our primary concern."],
  ["range", "نطاق / مجموعة", "The course covers a wide range of topics."],
  ["require", "يتطلّب", "The job requires experience."],
  ["resource", "مورد", "Time is a valuable resource."],
  ["consequence", "نتيجة / عاقبة", "Every action has a consequence."],
  ["sufficient", "كافٍ", "We have sufficient time to finish."],
  ["tend", "يميل إلى", "Children tend to learn quickly."],
  ["tradition", "تقليد / عادة متوارثة", "Hospitality is a strong tradition."],
  ["urban", "حضري / مدني", "Urban areas grow faster."],
  ["rural", "ريفي", "Rural life is calmer."],
  ["vehicle", "مركبة", "Electric vehicles are becoming common."],
  ["widespread", "واسع الانتشار", "The disease became widespread."],
  ["yield", "يُنتج / محصول", "The farm yields tons of dates."],
  ["zone", "منطقة", "This is a quiet zone."],
];
export function ieltsWordOfDay(now = Date.now()) {
  const key = eduDayKey(now);
  let h = 0; for (const ch of key) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  const [word, meaning, example] = IELTS_VOCAB[h % IELTS_VOCAB.length];
  return { word, meaning, example, day: key };
}
export function ieltsVocabRandom(rand = Math.random) {
  const [word, meaning, example] = IELTS_VOCAB[Math.floor(rand() * IELTS_VOCAB.length) % IELTS_VOCAB.length];
  return { word, meaning, example };
}

/* ─────────────── أسئلة أصلية (آيلتس + نحو) ─────────────── */
export const IELTS_QUIZ = [
  ["Choose the correct sentence:", ["She don't like coffee.", "She doesn't likes coffee.", "She doesn't like coffee.", "She not like coffee."], 2, "مع she نستخدم doesn't + فعل مجرد."],
  ["The report was ___ yesterday.", ["submit", "submitted", "submitting", "submits"], 1, "مبني للمجهول: was + التصريف الثالث."],
  ["If I ___ more time, I would practise daily.", ["have", "has", "had", "having"], 2, "الشرط الثاني: If + ماضٍ بسيط."],
  ["A synonym of 'rapid' is:", ["slow", "fast", "weak", "rare"], 1, "rapid = سريع."],
  ["He has lived here ___ 2020.", ["for", "from", "since", "at"], 2, "since + نقطة بداية زمنية."],
  ["The data ___ a clear trend.", ["shows", "show", "showing", "shown"], 0, "data تُعامل غالبًا كمفرد في الكتابة الأكاديمية."],
  ["Choose the best linker: 'Prices rose; ___, demand fell.'", ["however", "therefore", "meanwhile", "similarly"], 1, "النتيجة: therefore."],
  ["Which word is a noun?", ["decide", "decision", "decisive", "decisively"], 1, "decision اسم."],
  ["They arrived ___ the airport early.", ["in", "on", "at", "to"], 2, "arrive at + مكان محدد."],
  ["The graph illustrates the ___ of students.", ["number", "amount", "much", "many"], 0, "number + اسم معدود."],
  ["By 2030, the city ___ its new airport.", ["will complete", "will have completed", "completes yesterday", "complete"], 1, "مستقبل تام: will have + p.p."],
  ["'A wide range of' means:", ["few", "many different", "exactly one", "none"], 1, "مجموعة واسعة ومتنوعة."],
];
export const GRAMMAR_QUIZ = [
  ["ما إعراب «العلمُ» في: العلمُ نافعٌ؟", ["خبر", "مبتدأ مرفوع", "فاعل", "مفعول به"], 1, "جملة اسمية: العلمُ مبتدأ مرفوع بالضمة."],
  ["اختر الجملة الصحيحة:", ["ذهبَ الطلابُ إلى المدرسةِ", "ذهبَ الطلابَ إلى المدرسةُ", "ذهبوا الطلابُ إلى المدرسة", "ذهبت الطلابُ إلى المدرسةَ"], 0, "الفاعل مرفوع، والمجرور بعد إلى."],
  ["جمع كلمة «كتاب» جمع تكسير:", ["كتابون", "كتب", "كتابات", "كاتبون"], 1, "كتاب ← كُتُب."],
  ["ما نوع «لم» في: لم يكتبْ الدرسَ؟", ["حرف نفي وجزم", "حرف نصب", "حرف جر", "اسم استفهام"], 0, "لم: حرف نفي وجزم وقلب."],
  ["المثنى من «قلم»:", ["أقلام", "قلمان", "قلمون", "قلمات"], 1, "المثنى بالألف والنون رفعًا."],
  ["في: «إنَّ الصدقَ منجاةٌ» اسم إنَّ هو:", ["منجاةٌ", "الصدقَ", "إنَّ", "لا يوجد"], 1, "اسم إنَّ منصوب: الصدقَ."],
  ["ضد كلمة «الكرم»:", ["الجود", "البخل", "السخاء", "العطاء"], 1, "ضد الكرم: البخل."],
  ["ما الفعل الماضي من «يكتب»؟", ["كاتب", "كتبَ", "اكتبْ", "مكتوب"], 1, "الماضي: كتبَ."],
  ["اختر الهمزة الصحيحة:", ["انطلقَ الطالبُ", "إنطلقَ الطالبُ", "أنطلقَ الطالبُ", "آنطلقَ الطالبُ"], 0, "همزة وصل في انطلق."],
  ["«الذي» اسم:", ["إشارة", "موصول", "استفهام", "شرط"], 1, "الذي: اسم موصول."],
];
export const WRITING_PROMPTS = [
  "Some people think children should start school at a very early age, while others disagree. Discuss both views and give your opinion.",
  "Technology has made people less social. To what extent do you agree or disagree?",
  "In many cities, traffic is a serious problem. What are the causes and what solutions can you suggest?",
  "Some believe university education should be free for all students. Discuss both views and give your opinion.",
  "Working from home is becoming more common. What are the advantages and disadvantages?",
  "People today buy more things than they need. Why is this happening, and is it a positive or negative trend?",
  "Learning a foreign language is easier for children than adults. To what extent do you agree or disagree?",
  "Some think governments should invest more in public transport than in roads. Discuss both views and give your opinion.",
];
export const SPEAKING_TOPICS = [
  "Describe a skill you would like to learn. You should say: what it is, why you want to learn it, how you would learn it, and how it would help you.",
  "Describe a place you enjoy visiting. You should say: where it is, how often you go, what you do there, and why you enjoy it.",
  "Describe a person who has influenced you. You should say: who they are, how you know them, what they did, and why they influenced you.",
  "Describe a journey you remember well. You should say: where you went, who you were with, what happened, and why you remember it.",
  "Describe a book or film you enjoyed. You should say: what it was, what it was about, when you read/watched it, and why you liked it.",
  "Describe a goal you have for the future. You should say: what it is, why it matters, what you need to do, and when you hope to achieve it.",
];
export function pickPrompt(list, rand = Math.random) {
  return list[Math.floor(rand() * list.length) % list.length];
}

/** بدء سؤال (آيلتس/نحو). الإجابة الصحيحة لا تخرج في الرد. */
export function startQuiz(jid, kind, rand = Math.random) {
  const e = ensureEdu(jid); if (!e) return null;
  const bank = kind === "grammar" ? GRAMMAR_QUIZ : IELTS_QUIZ;
  const idx = Math.floor(rand() * bank.length) % bank.length;
  const [question, options] = bank[idx];
  e.quiz = { kind: kind === "grammar" ? "grammar" : "ielts", idx, at: Date.now(), id: `${kind}:${idx}:${Date.now()}` };
  touch();
  return { question, options: [...options] };
}
export function answerQuiz(jid, choice, now = Date.now()) {
  const e = ensureEdu(jid);
  if (!e?.quiz) return { ok: false, error: "لا يوجد سؤال جارٍ — ابدأ بسؤال جديد أولاً." };
  const bank = e.quiz.kind === "grammar" ? GRAMMAR_QUIZ : IELTS_QUIZ;
  const [, options, correct, why] = bank[e.quiz.idx] || [];
  const picked = Number(choice) - 1;
  if (!Number.isInteger(picked) || picked < 0 || picked >= options.length)
    return { ok: false, error: `اختر رقمًا من 1 إلى ${options.length}.` };
  const id = e.quiz.id; e.quiz = null; // يُستهلك السؤال: إجابة ثانية لا تُحتسب
  const right = picked === correct;
  const gained = right && !e.answered[id] ? awardEduPoints(jid, 5, now) : 0;
  e.answered[id] = true; touch();
  return { ok: true, right, correctText: options[correct], why, gained, points: e.points };
}

/* ─────────────── تدريب رياضيات ─────────────── */
export function startMath(jid, level = 1, rand = Math.random) {
  const e = ensureEdu(jid); if (!e) return null;
  const lv = Math.min(3, Math.max(1, Math.floor(Number(level)) || 1));
  const max = [20, 99, 250][lv - 1];
  const ops = lv === 1 ? ["+", "-"] : ["+", "-", "×"];
  const op = ops[Math.floor(rand() * ops.length) % ops.length];
  let a = 2 + Math.floor(rand() * max), b = 2 + Math.floor(rand() * (op === "×" ? 12 : max));
  if (op === "-" && b > a) [a, b] = [b, a];
  const answer = op === "+" ? a + b : op === "-" ? a - b : a * b;
  e.math = { a, b, op, answer, level: lv, id: `math:${Date.now()}` }; touch();
  return { a, b, op, level: lv };
}
export function answerMath(jid, value, now = Date.now()) {
  const e = ensureEdu(jid);
  if (!e?.math) return { ok: false, error: "لا توجد مسألة جارية — ابدأ بـ *.رياضيات*." };
  const given = Number(String(value).replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  if (!Number.isFinite(given)) return { ok: false, error: "اكتب الإجابة رقمًا، مثال: *.رياضيات جواب 42*" };
  const { answer, a, b, op, id } = e.math; e.math = null;
  const right = given === answer;
  const gained = right && !e.answered[id] ? awardEduPoints(jid, 3, now) : 0;
  e.answered[id] = true; touch();
  return { ok: true, right, answer, a, b, op, gained, points: e.points };
}

/* ─────────────── العادات ─────────────── */
export function addHabit(jid, name, now = Date.now()) {
  const e = ensureEdu(jid); const text = clean(name, 60);
  if (!e || !text) return { ok: false, error: "اكتب اسم العادة، مثال: *.عادات أضف قراءة 20 دقيقة*" };
  if (e.habits.length >= HABIT_MAX) return { ok: false, error: `وصلت حد ${HABIT_MAX} عادة.` };
  if (e.habits.some((h) => h.name === text)) return { ok: false, error: "هذه العادة موجودة أصلاً." };
  const habit = { name: text, days: [], createdAt: now };
  e.habits.push(habit); touch();
  return { ok: true, habit };
}
export function habitStreak(habit, now = Date.now()) {
  const days = new Set(habit.days || []);
  let key = eduDayKey(now); if (!days.has(key)) key = prevDay(key);
  let streak = 0;
  while (days.has(key)) { streak++; key = prevDay(key); }
  return streak;
}
export function doneHabit(jid, index, now = Date.now()) {
  const e = ensureEdu(jid); const h = e?.habits[Math.floor(Number(index)) - 1];
  if (!h) return { ok: false, error: "رقم العادة غير موجود — اعرضها بـ *.عادات*." };
  const day = eduDayKey(now);
  const already = h.days.includes(day);
  if (!already) { h.days.push(day); h.days = h.days.slice(-365); touch(); }
  return { ok: true, habit: h, already, streak: habitStreak(h, now) };
}
export function listHabits(jid, now = Date.now()) {
  const e = ensureEdu(jid); if (!e) return [];
  const day = eduDayKey(now);
  return e.habits.map((h, i) => ({ n: i + 1, name: h.name, doneToday: h.days.includes(day), streak: habitStreak(h, now), total: h.days.length }));
}
export function deleteHabit(jid, index) {
  const e = ensureEdu(jid); const i = Math.floor(Number(index)) - 1;
  if (!e?.habits[i]) return { ok: false, error: "رقم العادة غير موجود." };
  const [deleted] = e.habits.splice(i, 1); touch();
  return { ok: true, deleted };
}

/* ─────────────── قائمة مشتركة (لكل محادثة) ─────────────── */
export function sharedTodoAdd(chat, text, by = "") {
  const c = ensureChat(chat); const t = clean(text, 120);
  if (!c || !t) return { ok: false, error: "اكتب المهمة، مثال: *.قائمة_مشتركة أضف حليب*" };
  if (c.sharedTodo.filter((x) => !x.doneAt).length >= SHARED_TODO_MAX)
    return { ok: false, error: `القائمة ممتلئة (${SHARED_TODO_MAX} مهمة نشطة).` };
  const item = { text: t, by: clean(by, 40), doneAt: 0, createdAt: Date.now() };
  c.sharedTodo.push(item); touch();
  return { ok: true, item, n: c.sharedTodo.length };
}
export function sharedTodoList(chat) {
  const c = ensureChat(chat); if (!c) return [];
  return c.sharedTodo.map((x, i) => ({ n: i + 1, ...x }));
}
export function sharedTodoDone(chat, index) {
  const c = ensureChat(chat); const item = c?.sharedTodo[Math.floor(Number(index)) - 1];
  if (!item) return { ok: false, error: "رقم المهمة غير موجود — اعرض القائمة أولاً." };
  const already = !!item.doneAt;
  if (!already) { item.doneAt = Date.now(); touch(); }
  return { ok: true, item, already };
}
export function sharedTodoDelete(chat, index) {
  const c = ensureChat(chat); const i = Math.floor(Number(index)) - 1;
  if (!c?.sharedTodo[i]) return { ok: false, error: "رقم المهمة غير موجود." };
  const [deleted] = c.sharedTodo.splice(i, 1); touch();
  return { ok: true, deleted };
}

/* ─────────────── مصاريف جماعية ─────────────── */
export function splitExpense(amount, people) {
  const total = Number(amount), n = Math.floor(Number(people));
  if (!Number.isFinite(total) || total <= 0 || !Number.isInteger(n) || n < 1 || n > 1000) return null;
  return { total, people: n, each: Number((total / n).toFixed(3)) };
}
export function expenseAdd(chat, payer, amount, note = "") {
  const c = ensureChat(chat); const who = clean(payer, 40); const amt = Number(amount);
  if (!c || !who || !Number.isFinite(amt) || amt <= 0)
    return { ok: false, error: "الاستخدام: *.مصاريف أضف <الاسم> <المبلغ> [ملاحظة]*" };
  if (c.expenses.length >= EXPENSE_MAX_ENTRIES) return { ok: false, error: "سجل المصاريف ممتلئ — صفِّه بـ *.مصاريف تصفية*." };
  const entry = { payer: who, amount: Number(amt.toFixed(3)), note: clean(note, 80), at: Date.now() };
  c.expenses.push(entry); touch();
  return { ok: true, entry };
}
export function expenseSummary(chat) {
  const c = ensureChat(chat); if (!c) return { entries: [], total: 0, perPayer: [], share: 0 };
  const totals = new Map();
  for (const e of c.expenses) totals.set(e.payer, (totals.get(e.payer) || 0) + e.amount);
  const total = [...totals.values()].reduce((a, b) => a + b, 0);
  const people = totals.size;
  const share = people ? total / people : 0;
  const perPayer = [...totals.entries()].map(([name, paid]) => ({
    name, paid: Number(paid.toFixed(3)), balance: Number((paid - share).toFixed(3)),
  })).sort((a, b) => b.balance - a.balance);
  return { entries: c.expenses.map((e, i) => ({ n: i + 1, ...e })), total: Number(total.toFixed(3)), share: Number(share.toFixed(3)), perPayer };
}
export function expenseClear(chat) {
  const c = ensureChat(chat); if (!c) return 0;
  const n = c.expenses.length; c.expenses = []; touch(); return n;
}

/* ─────────────── تركيز جماعي ─────────────── */
export function groupFocusStart(chat, minutes = 25, now = Date.now()) {
  const c = ensureChat(chat); if (!c) return { ok: false, error: "تعذّر بدء الجلسة." };
  if (c.groupFocus && c.groupFocus.endsAt > now)
    return { ok: false, error: `توجد جلسة جارية — تبقّى ${Math.ceil((c.groupFocus.endsAt - now) / 60000)} دقيقة.` };
  const mins = Math.min(180, Math.max(5, Math.floor(Number(minutes)) || 25));
  c.groupFocus = { startedAt: now, endsAt: now + mins * 60000, minutes: mins }; touch();
  return { ok: true, minutes: mins, endsAt: c.groupFocus.endsAt };
}
export function groupFocusStatus(chat, now = Date.now()) {
  const c = ensureChat(chat); if (!c?.groupFocus) return { active: false };
  const remainingMs = c.groupFocus.endsAt - now;
  return remainingMs > 0
    ? { active: true, remainingMinutes: Math.ceil(remainingMs / 60000), minutes: c.groupFocus.minutes }
    : { active: false, finished: true, minutes: c.groupFocus.minutes };
}
export function groupFocusEnd(chat, now = Date.now()) {
  const c = ensureChat(chat); if (!c?.groupFocus) return { ok: false, error: "لا توجد جلسة تركيز جماعية جارية." };
  const elapsed = Math.floor((now - c.groupFocus.startedAt) / 60000);
  const planned = c.groupFocus.minutes; c.groupFocus = null; touch();
  return { ok: true, elapsedMinutes: Math.max(0, Math.min(elapsed, planned)), planned };
}
export function eduSummary(jid, now = Date.now()) {
  const e = ensureEdu(jid); if (!e) return null;
  const day = eduDayKey(now);
  return {
    points: e.points,
    pointsToday: e.pointsDay === day ? e.pointsToday : 0,
    cap: EDU_DAILY_POINT_CAP,
    habits: listHabits(jid, now),
  };
}
