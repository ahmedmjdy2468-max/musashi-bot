/**
 * 🔱 MUSASHI BOT · core/islamicMediaUtilities.js
 * حزمة Batch 3: إسلاميات (سبحة، مسابقة إسلامية، أسماء الله الحسنى، زكاة،
 * الصلاة القادمة، آية/حديث اليوم، أذكار صباح/مساء موجهة) + وسائط وأدوات
 * (QR وايفاي، قوة كلمة السر، كابشن صور، تقدير حجم ملف صوتي).
 * Clean-room: الأفكار من بوتات مفتوحة المصدر (MIT) كفكرة فقط، والكود
 * والأسئلة والقوالب مكتوبة أصلاً لهذا المشروع. نصوص القرآن والحديث
 * والأذكار وأسماء الله من التراث العام مع ذكر المصدر. لا scraping،
 * لا أسرار محفوظة (كلمة السر تُفحص ولا تُخزّن ولا تُطبع)، نقاط المسابقة
 * داخلية بسقف يومي وكل سؤال يُحتسب مرة واحدة.
 */

export const ISLAMIC_QUIZ_DAILY_CAP = 50;
export const TASBEEH_MAX_STEP = 1000;

function clean(value, max = 120) {
  return String(value ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
function touch() { try { global.db?.touch?.(); } catch {} }
export function dayKey(now = Date.now()) {
  return new Date(now + 4 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
export function ensureIslamic(jid) {
  if (!jid || typeof jid !== "string") return null;
  global.db ??= {}; global.db.users ??= {}; global.db.users[jid] ??= {};
  const u = global.db.users[jid];
  u.islamic ??= {};
  const s = u.islamic;
  s.tasbeeh = s.tasbeeh && typeof s.tasbeeh === "object" ? s.tasbeeh : { dhikr: "سبحان الله", count: 0, target: 33, total: 0 };
  s.quiz = s.quiz && typeof s.quiz === "object" ? s.quiz : null;
  s.points = Math.max(0, Math.floor(Number(s.points) || 0));
  s.pointsDay = typeof s.pointsDay === "string" ? s.pointsDay : "";
  s.pointsToday = Math.max(0, Math.floor(Number(s.pointsToday) || 0));
  s.adhkar = s.adhkar && typeof s.adhkar === "object" ? s.adhkar : null;
  return s;
}

/* ---------------- السبحة ---------------- */
export function tasbeehStatus(jid) {
  const s = ensureIslamic(jid); if (!s) return null;
  return { ...s.tasbeeh };
}
export function tasbeehAdd(jid, step = 1) {
  const s = ensureIslamic(jid); if (!s) return { ok: false, error: "مستخدم غير معروف" };
  const n = Math.floor(Number(step));
  if (!Number.isFinite(n) || n < 1 || n > TASBEEH_MAX_STEP)
    return { ok: false, error: `اكتب عدداً بين 1 و${TASBEEH_MAX_STEP}: *.سبحة 33*` };
  const t = s.tasbeeh;
  t.count += n; t.total = (Number(t.total) || 0) + n;
  const reached = t.target > 0 && t.count >= t.target;
  const rounds = reached ? Math.floor(t.count / t.target) : 0;
  if (reached) t.count = t.count % t.target;
  touch();
  return { ok: true, dhikr: t.dhikr, count: t.count, target: t.target, total: t.total, reached, rounds };
}
export function tasbeehSet(jid, { dhikr, target } = {}) {
  const s = ensureIslamic(jid); if (!s) return { ok: false, error: "مستخدم غير معروف" };
  if (dhikr !== undefined) {
    const d = clean(dhikr, 60);
    if (!d) return { ok: false, error: "اكتب الذكر: *.سبحة ذكر الحمد لله*" };
    s.tasbeeh.dhikr = d; s.tasbeeh.count = 0;
  }
  if (target !== undefined) {
    const n = Math.floor(Number(target));
    if (!Number.isFinite(n) || n < 1 || n > 100000) return { ok: false, error: "الهدف بين 1 و100000: *.سبحة هدف 100*" };
    s.tasbeeh.target = n;
  }
  touch();
  return { ok: true, ...s.tasbeeh };
}
export function tasbeehReset(jid) {
  const s = ensureIslamic(jid); if (!s) return { ok: false, error: "مستخدم غير معروف" };
  s.tasbeeh.count = 0; touch();
  return { ok: true, ...s.tasbeeh };
}

/* ---------------- مسابقة إسلامية (أسئلة أصلية) ---------------- */
export const ISLAMIC_QUIZ = [
  { q: "كم عدد سور القرآن الكريم؟", options: ["110", "114", "120"], answer: 1, why: "عدد سور القرآن 114 سورة." },
  { q: "ما أول سورة نزلت من القرآن؟", options: ["الفاتحة", "المدثر", "العلق"], answer: 2, why: "أول ما نزل: «اقرأ باسم ربك» من سورة العلق." },
  { q: "كم عدد أركان الإسلام؟", options: ["خمسة", "ستة", "أربعة"], answer: 0, why: "الشهادتان والصلاة والزكاة والصوم والحج." },
  { q: "في أي شهر يصوم المسلمون؟", options: ["شعبان", "رمضان", "ذو الحجة"], answer: 1, why: "شهر رمضان الذي أنزل فيه القرآن." },
  { q: "ما أطول سورة في القرآن؟", options: ["آل عمران", "النساء", "البقرة"], answer: 2, why: "سورة البقرة 286 آية." },
  { q: "كم عدد أجزاء القرآن؟", options: ["30", "40", "20"], answer: 0, why: "القرآن مقسم إلى ثلاثين جزءاً." },
  { q: "من أول الخلفاء الراشدين؟", options: ["عمر بن الخطاب", "أبو بكر الصديق", "علي بن أبي طالب"], answer: 1, why: "أبو بكر الصديق رضي الله عنه." },
  { q: "ما السورة التي تسمى قلب القرآن؟", options: ["يس", "الكهف", "الملك"], answer: 0, why: "سورة يس قلب القرآن." },
  { q: "كم صلاة مفروضة في اليوم والليلة؟", options: ["ثلاث", "خمس", "سبع"], answer: 1, why: "الفجر والظهر والعصر والمغرب والعشاء." },
  { q: "إلى أين كانت الهجرة النبوية؟", options: ["الطائف", "الحبشة", "المدينة المنورة"], answer: 2, why: "هاجر النبي ﷺ من مكة إلى المدينة." },
  { q: "ما أقصر سورة في القرآن؟", options: ["الكوثر", "الإخلاص", "العصر"], answer: 0, why: "سورة الكوثر ثلاث آيات." },
  { q: "في أي ليلة نزل القرآن؟", options: ["ليلة النصف من شعبان", "ليلة القدر", "ليلة عرفة"], answer: 1, why: "«إنا أنزلناه في ليلة القدر»." },
];
export function islamicQuizStart(jid, rng = Math.random) {
  const s = ensureIslamic(jid); if (!s) return { ok: false, error: "مستخدم غير معروف" };
  const idx = Math.floor(rng() * ISLAMIC_QUIZ.length) % ISLAMIC_QUIZ.length;
  s.quiz = { idx, id: `${dayKey()}-${idx}-${Math.floor(rng() * 1e9)}` };
  touch();
  const item = ISLAMIC_QUIZ[idx];
  return { ok: true, question: item.q, options: item.options };
}
export function islamicQuizAnswer(jid, choice) {
  const s = ensureIslamic(jid); if (!s) return { ok: false, error: "مستخدم غير معروف" };
  if (!s.quiz) return { ok: false, error: "لا سؤال جارٍ — ابدأ: *.مسابقة_إسلامية*" };
  const n = Math.floor(Number(choice));
  const item = ISLAMIC_QUIZ[s.quiz.idx];
  if (!Number.isFinite(n) || n < 1 || n > item.options.length)
    return { ok: false, error: `اختر رقماً بين 1 و${item.options.length}` };
  s.quiz = null; // يُستهلك مرة واحدة
  const correct = n - 1 === item.answer;
  let awarded = 0;
  if (correct) {
    const today = dayKey();
    if (s.pointsDay !== today) { s.pointsDay = today; s.pointsToday = 0; }
    awarded = Math.max(0, Math.min(10, ISLAMIC_QUIZ_DAILY_CAP - s.pointsToday));
    s.pointsToday += awarded; s.points += awarded;
  }
  touch();
  return { ok: true, correct, answerText: item.options[item.answer], why: item.why, awarded, points: s.points, pointsToday: s.pointsToday, cap: ISLAMIC_QUIZ_DAILY_CAP };
}

/* ---------------- أسماء الله الحسنى (القائمة المشهورة) ---------------- */
export const ALLAH_NAMES = ("الرحمن الرحيم الملك القدوس السلام المؤمن المهيمن العزيز الجبار المتكبر الخالق البارئ المصور الغفار القهار الوهاب الرزاق الفتاح العليم القابض الباسط الخافض الرافع المعز المذل السميع البصير الحكم العدل اللطيف الخبير الحليم العظيم الغفور الشكور العلي الكبير الحفيظ المقيت الحسيب الجليل الكريم الرقيب المجيب الواسع الحكيم الودود المجيد الباعث الشهيد الحق الوكيل القوي المتين الولي الحميد المحصي المبدئ المعيد المحيي المميت الحي القيوم الواجد الماجد الواحد الأحد الصمد القادر المقتدر المقدم المؤخر الأول الآخر الظاهر الباطن الوالي المتعالي البر التواب المنتقم العفو الرؤوف مالك_الملك ذو_الجلال_والإكرام المقسط الجامع الغني المغني المانع الضار النافع النور الهادي البديع الباقي الوارث الرشيد الصبور").split(" ").map((n) => n.replaceAll("_", " "));
export function allahName(query, rng = Math.random) {
  const q = clean(query, 40);
  if (!q) { const i = Math.floor(rng() * ALLAH_NAMES.length) % ALLAH_NAMES.length; return { ok: true, index: i + 1, name: ALLAH_NAMES[i] }; }
  const n = Math.floor(Number(q));
  if (Number.isFinite(n) && String(n) === q) {
    if (n < 1 || n > ALLAH_NAMES.length) return { ok: false, error: `الرقم بين 1 و${ALLAH_NAMES.length}` };
    return { ok: true, index: n, name: ALLAH_NAMES[n - 1] };
  }
  const i = ALLAH_NAMES.findIndex((name) => name.includes(q.replace(/^ال/, "")) || name.includes(q));
  if (i < 0) return { ok: false, error: "لم أجد هذا الاسم — جرّب رقماً من 1 إلى 99 أو جزءاً من الاسم" };
  return { ok: true, index: i + 1, name: ALLAH_NAMES[i] };
}

/* ---------------- الزكاة ---------------- */
export function zakatCalc({ amount, goldGrams, goldPricePerGram } = {}) {
  const price = Number(goldPricePerGram);
  if (goldGrams !== undefined && goldGrams !== null && goldGrams !== "") {
    const grams = Number(goldGrams);
    if (!Number.isFinite(grams) || grams <= 0) return { ok: false, error: "اكتب وزن الذهب بالغرام: *.زكاة ذهب 100 25* (الوزن ثم سعر الغرام)" };
    if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "أضف سعر غرام الذهب اليوم: *.زكاة ذهب 100 25*" };
    const value = grams * price;
    const nisabGrams = 85;
    return { ok: true, kind: "gold", grams, value: round2(value), nisabReached: grams >= nisabGrams, nisabGrams, zakat: grams >= nisabGrams ? round2(value * 0.025) : 0 };
  }
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) return { ok: false, error: "اكتب المبلغ: *.زكاة 10000* أو للذهب: *.زكاة ذهب 100 25*" };
  const out = { ok: true, kind: "money", amount: round2(amt), zakat: round2(amt * 0.025), nisabReached: null };
  if (Number.isFinite(price) && price > 0) {
    out.nisabValue = round2(85 * price);
    out.nisabReached = amt >= out.nisabValue;
    if (!out.nisabReached) out.zakat = 0;
  }
  return out;
}
function round2(n) { return Math.round(n * 100) / 100; }

/* ---------------- الصلاة القادمة ---------------- */
export const PRAYER_ORDER = [["Fajr", "الفجر"], ["Dhuhr", "الظهر"], ["Asr", "العصر"], ["Maghrib", "المغرب"], ["Isha", "العشاء"]];
export function nextPrayer(timings, nowMinutes) {
  const rows = PRAYER_ORDER.map(([key, label]) => {
    const m = /^(\d{1,2}):(\d{2})/.exec(String(timings?.[key] || ""));
    return m ? { key, label, minutes: Number(m[1]) * 60 + Number(m[2]), time: `${m[1].padStart(2, "0")}:${m[2]}` } : null;
  }).filter(Boolean);
  if (!rows.length || !Number.isFinite(nowMinutes)) return null;
  const upcoming = rows.find((r) => r.minutes > nowMinutes);
  if (upcoming) return { ...upcoming, inMinutes: upcoming.minutes - nowMinutes, tomorrow: false };
  const first = rows[0];
  return { ...first, inMinutes: first.minutes + 1440 - nowMinutes, tomorrow: true };
}
export function minutesInTimezone(timezone, now = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
    const h = Number(parts.find((p) => p.type === "hour")?.value);
    const min = Number(parts.find((p) => p.type === "minute")?.value);
    if (Number.isFinite(h) && Number.isFinite(min)) return (h % 24) * 60 + min;
  } catch {}
  return now.getHours() * 60 + now.getMinutes();
}
export function formatCountdown(minutes) {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} دقيقة`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} ساعة و${r} دقيقة` : `${h} ساعة`;
}

/* ---------------- آية / حديث اليوم (مختارات قصيرة موثقة المصدر) ---------------- */
export const DAILY_VERSES = [
  { text: "إِنَّ مَعَ الْعُسْرِ يُسْرًا", source: "الشرح ٦" },
  { text: "وَقُل رَّبِّ زِدْنِي عِلْمًا", source: "طه ١١٤" },
  { text: "فَاذْكُرُونِي أَذْكُرْكُمْ وَاشْكُرُوا لِي وَلَا تَكْفُرُونِ", source: "البقرة ١٥٢" },
  { text: "وَمَن يَتَّقِ اللَّهَ يَجْعَل لَّهُ مَخْرَجًا", source: "الطلاق ٢" },
  { text: "إِنَّ اللَّهَ مَعَ الصَّابِرِينَ", source: "البقرة ١٥٣" },
  { text: "وَقُلِ اعْمَلُوا فَسَيَرَى اللَّهُ عَمَلَكُمْ", source: "التوبة ١٠٥" },
  { text: "أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ", source: "الرعد ٢٨" },
];
export const DAILY_HADITHS = [
  { text: "إنما الأعمال بالنيات، وإنما لكل امرئ ما نوى", source: "متفق عليه" },
  { text: "خيركم من تعلّم القرآن وعلّمه", source: "رواه البخاري" },
  { text: "الطهور شطر الإيمان، والحمد لله تملأ الميزان", source: "رواه مسلم" },
  { text: "من غدا إلى المسجد أو راح أعدّ الله له في الجنة نزلاً", source: "متفق عليه" },
  { text: "يسّروا ولا تعسّروا، وبشّروا ولا تنفّروا", source: "متفق عليه" },
  { text: "أحب الأعمال إلى الله أدومها وإن قلّ", source: "متفق عليه" },
  { text: "من كان يؤمن بالله واليوم الآخر فليقل خيراً أو ليصمت", source: "متفق عليه" },
];
export function dailyPick(list, now = Date.now()) {
  const dayNum = Math.floor((now + 4 * 3600e3) / 86400e3);
  return list[((dayNum % list.length) + list.length) % list.length];
}

/* ---------------- أذكار الصباح/المساء الموجهة ---------------- */
export const ADHKAR_SESSIONS = {
  morning: [
    { text: "أصبحنا وأصبح الملك لله، والحمد لله، لا إله إلا الله وحده لا شريك له", count: 1 },
    { text: "اللهم بك أصبحنا وبك أمسينا وبك نحيا وبك نموت وإليك النشور", count: 1 },
    { text: "سيد الاستغفار: اللهم أنت ربي لا إله إلا أنت، خلقتني وأنا عبدك...", count: 1 },
    { text: "رضيت بالله رباً وبالإسلام ديناً وبمحمد ﷺ نبياً", count: 3 },
    { text: "بسم الله الذي لا يضر مع اسمه شيء في الأرض ولا في السماء وهو السميع العليم", count: 3 },
    { text: "سبحان الله وبحمده", count: 100 },
  ],
  evening: [
    { text: "أمسينا وأمسى الملك لله، والحمد لله، لا إله إلا الله وحده لا شريك له", count: 1 },
    { text: "اللهم بك أمسينا وبك أصبحنا وبك نحيا وبك نموت وإليك المصير", count: 1 },
    { text: "أعوذ بكلمات الله التامات من شر ما خلق", count: 3 },
    { text: "بسم الله الذي لا يضر مع اسمه شيء في الأرض ولا في السماء وهو السميع العليم", count: 3 },
    { text: "رضيت بالله رباً وبالإسلام ديناً وبمحمد ﷺ نبياً", count: 3 },
    { text: "سبحان الله وبحمده", count: 100 },
  ],
};
export function adhkarStart(jid, kind) {
  const s = ensureIslamic(jid); if (!s) return { ok: false, error: "مستخدم غير معروف" };
  const list = ADHKAR_SESSIONS[kind];
  if (!list) return { ok: false, error: "اختر: *.أذكار_الصباح* أو *.أذكار_المساء*" };
  s.adhkar = { kind, step: 0, day: dayKey() };
  touch();
  return { ok: true, kind, step: 1, total: list.length, item: list[0] };
}
export function adhkarNext(jid) {
  const s = ensureIslamic(jid); if (!s) return { ok: false, error: "مستخدم غير معروف" };
  if (!s.adhkar) return { ok: false, error: "لا جلسة أذكار — ابدأ: *.أذكار_الصباح* أو *.أذكار_المساء*" };
  const list = ADHKAR_SESSIONS[s.adhkar.kind];
  s.adhkar.step += 1;
  if (s.adhkar.step >= list.length) {
    const kind = s.adhkar.kind; s.adhkar = null; touch();
    return { ok: true, done: true, kind, total: list.length };
  }
  touch();
  return { ok: true, done: false, kind: s.adhkar.kind, step: s.adhkar.step + 1, total: list.length, item: list[s.adhkar.step] };
}

/* ---------------- QR وايفاي ---------------- */
function wifiEscape(v) { return String(v).replace(/([\\;,:"])/g, "\\$1"); }
export function wifiQrPayload(ssid, password, security = "WPA") {
  const s = clean(ssid, 64);
  if (!s) return { ok: false, error: "اكتب اسم الشبكة وكلمة السر: *.وايفاي_باركود اسم_الشبكة كلمة_السر* (أو *.وايفاي_باركود اسم_الشبكة مفتوحة*)" };
  const open = !password || ["مفتوحة", "open", "nopass"].includes(String(password).trim().toLowerCase());
  if (!open && String(password).length < 8) return { ok: false, error: "كلمة سر الوايفاي عادة 8 أحرف فأكثر — تحقق منها" };
  const payload = open
    ? `WIFI:T:nopass;S:${wifiEscape(s)};;`
    : `WIFI:T:${security};S:${wifiEscape(s)};P:${wifiEscape(password)};;`;
  return { ok: true, ssid: s, open, payload };
}

/* ---------------- قوة كلمة السر (فحص فقط، بلا تخزين) ---------------- */
const COMMON_PASSWORDS = new Set(["123456", "12345678", "password", "qwerty", "111111", "123123", "abc123", "password1", "iloveyou", "admin"]);
export function passwordStrength(pw) {
  const p = String(pw ?? "");
  if (!p) return { ok: false, error: "اكتب كلمة السر بعد الأمر (لا تُحفظ ولا تُطبع — واحذف رسالتك بعدها): *.قوة_كلمة_السر مثال123!*" };
  if (p.length > 128) return { ok: false, error: "طويلة جداً للفحص" };
  let pool = 0;
  if (/[a-z]/.test(p)) pool += 26;
  if (/[A-Z]/.test(p)) pool += 26;
  if (/\d/.test(p)) pool += 10;
  if (/[^A-Za-z0-9]/.test(p)) pool += 32;
  let bits = pool ? Math.round(p.length * Math.log2(pool)) : 0;
  const issues = [];
  if (COMMON_PASSWORDS.has(p.toLowerCase())) { bits = Math.min(bits, 10); issues.push("من كلمات السر الشائعة جداً"); }
  if (/(.)\1{2,}/.test(p)) { bits -= 8; issues.push("تكرار نفس الحرف"); }
  if (/(012|123|234|345|456|567|678|789|abc|qwe)/i.test(p)) { bits -= 8; issues.push("تسلسل متوقع"); }
  if (p.length < 8) issues.push("أقصر من 8 أحرف");
  if (!/[^A-Za-z0-9]/.test(p)) issues.push("بلا رموز");
  if (!/[A-Z]/.test(p) || !/[a-z]/.test(p)) issues.push("حالة أحرف واحدة");
  bits = Math.max(0, bits);
  const level = bits < 28 ? "ضعيفة جداً 🔴" : bits < 45 ? "ضعيفة 🟠" : bits < 65 ? "متوسطة 🟡" : bits < 90 ? "قوية 🟢" : "قوية جداً 💪";
  return { ok: true, bits, level, length: p.length, issues };
}

/* ---------------- كابشن صور (قوالب أصلية) ---------------- */
const CAPTION_TEMPLATES = {
  فخم: ["{t} — حضورٌ لا يحتاج تعريفاً ✨", "حين يتكلم {t}، تصمت التفاصيل 👑", "{t}… والباقي مجرد خلفية 🖤"],
  مضحك: ["{t}؟ أنا أصلاً جاي أتصور بس 😂", "وجهي يقول {t} وعقلي يقول نام 😴", "{t} بنسخة تجريبية، الأخطاء مقصودة 🤡"],
  هادئ: ["{t} على مهل، كأن الوقت صديق 🌿", "بين {t} والهدوء مسافة قصيرة ☁️", "{t}… وبعض الصمت أبلغ 🤍"],
  تحفيزي: ["{t} اليوم، وغداً خطوة أكبر 🚀", "لا تنتظر الظروف، اصنع {t} بنفسك 🔥", "{t} بداية، وليست النهاية 💪"],
};
export function captionFor(topic, style, rng = Math.random) {
  const t = clean(topic, 60);
  if (!t) return { ok: false, error: "اكتب موضوع الصورة: *.كابشن غروب البحر* أو بأسلوب: *.كابشن فخم سيارتي* (فخم/مضحك/هادئ/تحفيزي)" };
  const styles = Object.keys(CAPTION_TEMPLATES);
  const chosen = styles.includes(style) ? style : styles[Math.floor(rng() * styles.length) % styles.length];
  const list = CAPTION_TEMPLATES[chosen];
  const text = list[Math.floor(rng() * list.length) % list.length].replaceAll("{t}", t);
  return { ok: true, style: chosen, caption: text };
}

/* ---------------- تقدير حجم ملف صوتي ---------------- */
export function audioSizeEstimate(minutes, kbps = 128) {
  const m = Number(minutes), k = Number(kbps);
  if (!Number.isFinite(m) || m <= 0 || m > 100000) return { ok: false, error: "اكتب المدة بالدقائق: *.تقدير_حجم 60* أو مع الجودة: *.تقدير_حجم 60 320*" };
  if (!Number.isFinite(k) || k < 8 || k > 10000) return { ok: false, error: "الجودة (kbps) بين 8 و10000، الشائع: 128 أو 192 أو 320" };
  const mb = (m * 60 * k) / 8 / 1000;
  return { ok: true, minutes: m, kbps: k, mb: round2(mb), gb: round2(mb / 1000) };
}
