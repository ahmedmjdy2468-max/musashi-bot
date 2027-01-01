/**
 * ألعاب Musashi المباشرة داخل واتساب — clean-room.
 * أزرار/قوائم/استطلاع عند توفرها، ونفس الأوامر النصية دائمًا كبديل.
 */
import { quickReplyButton, sendInteractiveCard, sendSectionMenu } from "../../lib/interactive.js";

const TTL_MS = 5 * 60 * 1000;
const sessions = new Map();
const keyOf = (m, game) => `${m.chat}:${game}:${m.sender}`;
const groupKey = (m, game) => `${m.chat}:${game}:group`;
const norm = (s = "") => String(s).trim().toLowerCase().replace(/[إأآ]/g, "ا").replace(/ة/g, "ه");
const rand = (n, rng = Math.random) => Math.floor(rng() * n);

function get(key) {
  const s = sessions.get(key);
  if (s && Date.now() - s.at > TTL_MS) { sessions.delete(key); return null; }
  return s || null;
}
function set(key, value) { value.at = Date.now(); sessions.set(key, value); return value; }

async function card(m, conn, title, body, buttons) {
  const fallback = `${body}\n\n⌨️ البديل النصي يعمل دائمًا بالأوامر الظاهرة أعلاه.`;
  return sendInteractiveCard(conn, m.chat, {
    title, body, fallbackBody: fallback,
    buttons: buttons.map(([label, id]) => quickReplyButton(label, id)),
  }, m);
}

async function editBoard(m, conn, session, text) {
  if (!session?.boardKey || typeof conn?.sendMessage !== "function") return false;
  try {
    await conn.sendMessage(m.chat, { text, edit: session.boardKey });
    return true;
  } catch { return false; }
}

export const DIRECT_GAMES = [
  ["كنز_الأبواب", "🚪 خمسة طوابق وثلاثة أبواب"],
  ["مبارزة_النرد", "🎲 ارمِ أو ثبّت ضد البوت"],
  ["اتجاه_السهم", "🧭 خمّن الاتجاه وحافظ على السلسلة"],
  ["تصويت_الكنز", "🗳️ تصويت جماعي على باب الكنز"],
  ["أمثال", "📜 أكمل المثل العربي"],
  ["ترتيب_الجملة", "🔤 رتّب كلمات الجملة"],
  ["مزاد_المون", "💰 مزاد جماعي بمون المزاد"],
  ["مرادف", "🟢 اختر مرادف الكلمة"],
  ["عكس_الكلمة", "🔁 اختر عكس الكلمة"],
  ["جمع_الكلمة", "📚 اختر جمع الكلمة"],
  ["مفرد_الجمع", "1️⃣ اختر مفرد الجمع"],
  ["نوع_الكلمة", "🧩 اسم أو فعل أو حرف"],
  ["مذكر_مؤنث", "⚖️ اختر المذكر أو المؤنث"],
  ["حرف_أول", "🔤 اختر أول حرف"],
  ["كلمة_معكوسة", "🔃 أعد الكلمة لأصلها"],
  ["حرف_أخير", "🔚 اختر آخر حرف"],
  ["عدد_الحروف", "🔢 اختر عدد الحروف"],
  ["حرف_وسط", "🎯 اختر الحرف الأوسط"],
  ["كلمة_ناقصة", "✏️ أكمل الحرف الناقص"],
  ["حرف_قبل_الأخير", "📍 اختر الحرف قبل الأخير"],
  ["عدد_الكلمات", "🧮 اختر عدد كلمات العبارة"],
  ["حرف_ثاني", "2️⃣ اختر الحرف الثاني"],
  ["مثنى_الكلمة", "2️⃣ اختر مثنى الكلمة"],
  ["حرف_ثالث", "3️⃣ اختر الحرف الثالث"],
  ["نوع_الجملة", "📝 اسمية أو فعلية"],
  ["حرف_رابع", "4️⃣ اختر الحرف الرابع"],
  ["مفرد_المثنى", "1️⃣ اختر مفرد المثنى"],
  ["حرف_خامس", "5️⃣ اختر الحرف الخامس"],
  ["جمع_المؤنث", "📚 اختر جمع المؤنث"],
  ["حرف_سادس", "6️⃣ اختر الحرف السادس"],
  ["جمع_المذكر", "📚 اختر جمع المذكر"],
  ["جذر_الكلمة", "🌱 اختر جذر الكلمة"],
  ["وزن_الكلمة", "⚖️ اختر وزن الكلمة"],
  ["همزة_الكلمة", "ء حدّد نوع الهمزة"],
  ["ترتيب_زمني", "🕰️ رتّب الأحداث زمنيًا"],
  ["تاء_مربوطة", "ة ميّز التاء المربوطة"],
  ["ألف_مقصورة", "ى ميّز الألف المقصورة"],
  ["تنوين_الكلمة", "ً حدّد نوع التنوين"],
];

const SYNONYMS = [
  { q: "سعيد", a: "فرحان", opts: ["فرحان", "حزين", "غاضب"] },
  { q: "سريع", a: "عاجل", opts: ["عاجل", "بطيء", "ثقيل"] },
  { q: "جميل", a: "حسن", opts: ["حسن", "قبيح", "باهت"] },
  { q: "شجاع", a: "جريء", opts: ["جريء", "جبان", "خائف"] },
];
const PLURALS = [
  { q: "كتاب", a: "كتب", opts: ["كتب", "كتابان", "مكتبة"] },
  { q: "قلم", a: "أقلام", opts: ["أقلام", "قلمان", "مقلمة"] },
  { q: "بيت", a: "بيوت", opts: ["بيوت", "بيتان", "حي"] },
  { q: "ولد", a: "أولاد", opts: ["أولاد", "ولدان", "طفل"] },
];
const SINGULARS = [
  { q: "كتب", a: "كتاب", opts: ["كتاب", "كاتب", "مكتبة"] },
  { q: "أقلام", a: "قلم", opts: ["قلم", "قلمان", "مقلمة"] },
  { q: "بيوت", a: "بيت", opts: ["بيت", "حي", "دار"] },
  { q: "أولاد", a: "ولد", opts: ["ولد", "طفل", "ابن"] },
];
const WORD_TYPES = [
  { q: "مدرسة", a: "اسم", opts: ["اسم", "فعل", "حرف"] },
  { q: "يجري", a: "فعل", opts: ["فعل", "اسم", "حرف"] },
  { q: "في", a: "حرف", opts: ["حرف", "اسم", "فعل"] },
  { q: "كتاب", a: "اسم", opts: ["اسم", "فعل", "حرف"] },
];
const GENDERS = [
  { q: "معلم", a: "مذكر", opts: ["مذكر", "مؤنث", "جمع"] },
  { q: "طبيبة", a: "مؤنث", opts: ["مؤنث", "مذكر", "جمع"] },
  { q: "ولد", a: "مذكر", opts: ["مذكر", "مؤنث", "جمع"] },
  { q: "بنت", a: "مؤنث", opts: ["مؤنث", "مذكر", "جمع"] },
];
const FIRSTS = [
  { q: "مدرسة", a: "م", opts: ["م", "د", "س"] },
  { q: "كتاب", a: "ك", opts: ["ك", "ت", "ب"] },
  { q: "قمر", a: "ق", opts: ["ق", "م", "ر"] },
  { q: "بيت", a: "ب", opts: ["ب", "ي", "ت"] },
];
const REVERSED = [
  { q: "باتك", a: "كتاب", opts: ["كتاب", "كاتب", "مكتب"] },
  { q: "ةسردم", a: "مدرسة", opts: ["مدرسة", "درس", "مدرس"] },
  { q: "رمق", a: "قمر", opts: ["قمر", "رقم", "قرم"] },
  { q: "تيب", a: "بيت", opts: ["بيت", "تيب", "باب"] },
];
const LASTS = [
  { q: "مدرسة", a: "ة", opts: ["ة", "س", "م"] },
  { q: "كتاب", a: "ب", opts: ["ب", "ا", "ك"] },
  { q: "قمر", a: "ر", opts: ["ر", "م", "ق"] },
  { q: "بيت", a: "ت", opts: ["ت", "ي", "ب"] },
];
const LENGTHS = [
  { q: "كتاب", a: "٤", opts: ["٤", "٣", "٥"] },
  { q: "مدرسة", a: "٥", opts: ["٥", "٤", "٦"] },
  { q: "قمر", a: "٣", opts: ["٣", "٢", "٤"] },
  { q: "بيت", a: "٣", opts: ["٣", "٤", "٢"] },
];
const MIDDLES = [
  { q: "قمر", a: "م", opts: ["م", "ق", "ر"] },
  { q: "بيت", a: "ي", opts: ["ي", "ب", "ت"] },
  { q: "قلم", a: "ل", opts: ["ل", "ق", "م"] },
  { q: "مدرسة", a: "ر", opts: ["ر", "د", "س"] },
];
const MISSING = [
  { q: "كت_ب", a: "ا", opts: ["ا", "و", "ي"] },
  { q: "ق_ر", a: "م", opts: ["م", "ل", "ن"] },
  { q: "ب_ت", a: "ي", opts: ["ي", "ا", "و"] },
  { q: "مدر_ة", a: "س", opts: ["س", "ش", "ص"] },
];
const PENULTS = [
  { q: "قمر", a: "م", opts: ["م", "ق", "ر"] },
  { q: "بيت", a: "ي", opts: ["ي", "ب", "ت"] },
  { q: "كتاب", a: "ا", opts: ["ا", "ت", "ب"] },
  { q: "مدرسة", a: "س", opts: ["س", "ر", "ة"] },
];
const WORDCOUNTS = [
  { q: "موساشي يحرس المكتبة", a: "٣", opts: ["٣", "٢", "٤"] },
  { q: "القمر يضيء", a: "٢", opts: ["٢", "١", "٣"] },
  { q: "أحب القراءة كل مساء", a: "٤", opts: ["٤", "٣", "٥"] },
  { q: "باب", a: "١", opts: ["١", "٢", "٣"] },
];
const SECONDS = [
  { q: "قمر", a: "م", opts: ["م", "ق", "ر"] },
  { q: "بيت", a: "ي", opts: ["ي", "ب", "ت"] },
  { q: "كتاب", a: "ت", opts: ["ت", "ك", "ب"] },
  { q: "مدرسة", a: "د", opts: ["د", "م", "ر"] },
];
const DUALS = [
  { q: "كتاب", a: "كتابان", opts: ["كتابان", "كتب", "مكتبة"] },
  { q: "قلم", a: "قلمان", opts: ["قلمان", "أقلام", "مقلمة"] },
  { q: "بيت", a: "بيتان", opts: ["بيتان", "بيوت", "حي"] },
  { q: "ولد", a: "ولدان", opts: ["ولدان", "أولاد", "طفل"] },
];
const THIRDS = [
  { q: "قمر", a: "ر", opts: ["ر", "ق", "م"] },
  { q: "بيت", a: "ت", opts: ["ت", "ب", "ي"] },
  { q: "كتاب", a: "ا", opts: ["ا", "ك", "ت"] },
  { q: "مدرسة", a: "ر", opts: ["ر", "م", "د"] },
];
const SENTENCE_TYPES = [
  { q: "السماء صافية", a: "اسمية", opts: ["اسمية", "فعلية", "شرطية"] },
  { q: "يقرأ الولد", a: "فعلية", opts: ["فعلية", "اسمية", "نداء"] },
  { q: "الكتاب جديد", a: "اسمية", opts: ["اسمية", "فعلية", "استفهام"] },
  { q: "ذهب المسافر", a: "فعلية", opts: ["فعلية", "اسمية", "تعجب"] },
];
const FOURTHS = [
  { q: "كتاب", a: "ب", opts: ["ب", "ك", "ا"] },
  { q: "مكتب", a: "ب", opts: ["ب", "م", "ت"] },
  { q: "حديقة", a: "ق", opts: ["ق", "ح", "ي"] },
  { q: "مدرسة", a: "س", opts: ["س", "م", "ر"] },
];
const DUAL_SINGULARS = [
  { q: "كتابان", a: "كتاب", opts: ["كتاب", "كتب", "مكتبة"] },
  { q: "قلمان", a: "قلم", opts: ["قلم", "أقلام", "مقلمة"] },
  { q: "بيتان", a: "بيت", opts: ["بيت", "بيوت", "حي"] },
  { q: "ولدان", a: "ولد", opts: ["ولد", "أولاد", "طفل"] },
];
const FIFTHS = [
  { q: "مدرسة", a: "ة", opts: ["ة", "م", "س"] },
  { q: "حاسوب", a: "ب", opts: ["ب", "ح", "و"] },
  { q: "مكتبة", a: "ة", opts: ["ة", "م", "ب"] },
  { q: "حديقة", a: "ة", opts: ["ة", "ح", "ق"] },
];
const FEM_PLURALS = [
  { q: "معلمة", a: "معلمات", opts: ["معلمات", "معلمون", "معلم"] },
  { q: "طالبة", a: "طالبات", opts: ["طالبات", "طلاب", "طالبة"] },
  { q: "مكتبة", a: "مكتبات", opts: ["مكتبات", "مكاتب", "كتاب"] },
  { q: "سيارة", a: "سيارات", opts: ["سيارات", "سائق", "طريق"] },
];
const SIXTHS = [
  { q: "مستشفى", a: "ى", opts: ["ى", "م", "ف"] },
  { q: "برتقال", a: "ل", opts: ["ل", "ب", "ق"] },
  { q: "برنامج", a: "ج", opts: ["ج", "ب", "م"] },
  { q: "مفاتيح", a: "ح", opts: ["ح", "م", "ت"] },
];
const MASC_PLURALS = [
  { q: "معلم", a: "معلمون", opts: ["معلمون", "معلمات", "معلم"] },
  { q: "طالب", a: "طلاب", opts: ["طلاب", "طالبات", "طالب"] },
  { q: "مهندس", a: "مهندسون", opts: ["مهندسون", "مهندسات", "مهندس"] },
  { q: "لاعب", a: "لاعبون", opts: ["لاعبون", "لاعبات", "لاعب"] },
];
const ANTONYMS = [
  { q: "ليل", a: "نهار", opts: ["نهار", "مساء", "فجر"] },
  { q: "حار", a: "بارد", opts: ["بارد", "دافئ", "مغلي"] },
  { q: "قريب", a: "بعيد", opts: ["بعيد", "مجاور", "ملاصق"] },
  { q: "سهل", a: "صعب", opts: ["صعب", "يسير", "هيّن"] },
];
const ROOTS = [
  { q: "كاتب", a: "كتب", opts: ["كتب", "كبر", "كتم"] },
  { q: "مدرسة", a: "درس", opts: ["درس", "درج", "درك"] },
  { q: "مفتاح", a: "فتح", opts: ["فتح", "فتر", "فحص"] },
  { q: "مكتبة", a: "كتب", opts: ["كتب", "كتم", "كبر"] },
];
const PATTERNS = [
  { q: "كاتب", a: "فاعل", opts: ["فاعل", "مفعول", "فعيل"] },
  { q: "مكتوب", a: "مفعول", opts: ["مفعول", "فاعل", "مفعال"] },
  { q: "مفتاح", a: "مفعال", opts: ["مفعال", "مفعل", "فاعل"] },
  { q: "جميل", a: "فعيل", opts: ["فعيل", "فاعل", "فعول"] },
];
const HAMZAS = [
  { q: "أكل", a: "قطع", opts: ["قطع", "وصل", "متوسطة"] },
  { q: "اسم", a: "وصل", opts: ["وصل", "قطع", "متطرفة"] },
  { q: "سأل", a: "متوسطة", opts: ["متوسطة", "قطع", "وصل"] },
  { q: "سماء", a: "متطرفة", opts: ["متطرفة", "متوسطة", "وصل"] },
];
const CHRONO = [
  { events: ["الهجرة النبوية", "فتح مكة", "حجة الوداع"], order: "1 2 3" },
  { events: ["غزوة بدر", "غزوة أحد", "غزوة الخندق"], order: "1 2 3" },
  { events: ["بيعة العقبة", "الهجرة النبوية", "غزوة بدر"], order: "1 2 3" },
];
const TA_MARBUTA = [
  { q: "مدرسة", a: "مربوطة", opts: ["مربوطة", "مفتوحة", "هاء"] },
  { q: "وجه", a: "مفتوحة", opts: ["مفتوحة", "مربوطة", "تاء"] },
  { q: "حديقة", a: "مربوطة", opts: ["مربوطة", "مفتوحة", "هاء"] },
  { q: "فقه", a: "مفتوحة", opts: ["مفتوحة", "مربوطة", "تاء"] },
];
const ALEF_MAQSURA = [
  { q: "مستشفى", a: "مقصورة", opts: ["مقصورة", "ممدودة", "همزة"] },
  { q: "عصا", a: "ممدودة", opts: ["ممدودة", "مقصورة", "تاء"] },
  { q: "هدى", a: "مقصورة", opts: ["مقصورة", "ممدودة", "ياء"] },
  { q: "دعا", a: "ممدودة", opts: ["ممدودة", "مقصورة", "واو"] },
];
const TANWEEN = [
  { q: "كتابٌ", a: "ضم", opts: ["ضم", "فتح", "كسر"] },
  { q: "كتابًا", a: "فتح", opts: ["فتح", "ضم", "كسر"] },
  { q: "كتابٍ", a: "كسر", opts: ["كسر", "ضم", "فتح"] },
  { q: "قلمٌ", a: "ضم", opts: ["ضم", "فتح", "كسر"] },
];

const PROVERBS = [
  { q: "الصبر مفتاح …", a: "الفرج", opts: ["الفرج", "الباب", "الطريق"] },
  { q: "في التأني …", a: "السلامة", opts: ["السلامة", "السرعة", "الندم"] },
  { q: "يد واحدة لا …", a: "تصفق", opts: ["تصفق", "تبني", "تكتب"] },
  { q: "الجار قبل …", a: "الدار", opts: ["الدار", "السوق", "السفر"] },
];
const SENTENCES = [
  { words: ["أحب", "القراءة", "كل", "مساء"], answer: "أحب القراءة كل مساء" },
  { words: ["موساشي", "يحرس", "المكتبة", "ليلًا"], answer: "موساشي يحرس المكتبة ليلًا" },
  { words: ["القمر", "يضيء", "طريق", "العودة"], answer: "القمر يضيء طريق العودة" },
];

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

async function menu(m, conn) {
  const body = [
    "🎮 *ألعاب مباشرة داخل واتساب*",
    DIRECT_GAMES.map(([c]) => `.${c}`).join(" · "),
    "اختر من القائمة أو اكتب اسم الأمر. البديل النصي يعمل دائمًا.",
  ].join("\n");
  const sections = chunk(DIRECT_GAMES, 10).map((rows, i) => ({
    title: `مجموعة ${i + 1}`,
    rows: rows.map(([c, d]) => ({ title: `.${c}`.slice(0, 24), description: d, id: `.${c}` })),
  }));
  try {
    return await sendSectionMenu(conn, m.chat, { title: "🎮 ألعاب مباشرة", body, sections }, m);
  } catch {
    return card(m, conn, "🎮 ألعاب مباشرة", body, DIRECT_GAMES.slice(0, 3).map(([c]) => [`🎮 ${c}`, `.${c}`]));
  }
}

async function doors(m, conn, arg, rng) {
  const key = keyOf(m, "doors");
  let s = get(key);
  const pick = Number(arg);
  if (!s || ![1, 2, 3].includes(pick)) {
    s = set(key, { floor: 1, score: 0, trap: 1 + rand(3, rng), boardKey: null });
    const msg = await card(m, conn, "🚪 كنز الأبواب",
      `الطابق *1/5* — اختر بابًا:\n*.كنز_الأبواب 1* أو *2* أو *3*`,
      [["🚪 1", ".كنز_الأبواب 1"], ["🚪 2", ".كنز_الأبواب 2"], ["🚪 3", ".كنز_الأبواب 3"]]);
    s.boardKey = msg?.key || null;
    return msg;
  }
  if (pick === s.trap) {
    sessions.delete(key);
    await editBoard(m, conn, s, `💥 وقعت في فخ الطابق ${s.floor}. النقاط: ${s.score}`);
    return m.reply(`💥 باب ${pick} كان فخًا! انتهت الجولة بنقاط *${s.score}*. ابدأ: *.كنز_الأبواب*`);
  }
  s.score += s.floor * 10;
  if (s.floor === 5) {
    sessions.delete(key);
    await editBoard(m, conn, s, `🏆 وصلت الكنز! النقاط: ${s.score}`);
    return m.reply(`🏆 فتحت باب الكنز! نقاطك *${s.score}*.`);
  }
  s.floor += 1; s.trap = 1 + rand(3, rng); s.at = Date.now();
  await editBoard(m, conn, s, `✅ نجوت! الطابق ${s.floor}/5 · النقاط ${s.score}`);
  const msg = await card(m, conn, "🚪 كنز الأبواب",
    `✅ نجوت! الطابق *${s.floor}/5* · النقاط *${s.score}*\nاختر: *.كنز_الأبواب 1/2/3*`,
    [["🚪 1", ".كنز_الأبواب 1"], ["🚪 2", ".كنز_الأبواب 2"], ["🚪 3", ".كنز_الأبواب 3"]]);
  s.boardKey = msg?.key || s.boardKey;
  return msg;
}

async function dice(m, conn, arg, rng) {
  const key = keyOf(m, "dice");
  let s = get(key);
  const action = norm(arg);
  if (!s || !["رمي", "ارم", "ثبت", "تثبيت"].includes(action)) {
    s = set(key, { total: 0, rolls: 0, bot: 12 + rand(7, rng) });
    return card(m, conn, "🎲 مبارزة النرد",
      `هدف البوت السري بين 12 و18. مجموعك *0*.\n*.مبارزة_النرد رمي* أو *.مبارزة_النرد ثبت*`,
      [["🎲 ارمِ", ".مبارزة_النرد رمي"], ["🛑 ثبّت", ".مبارزة_النرد ثبت"]]);
  }
  if (action === "رمي" || action === "ارم") {
    const roll = 1 + rand(6, rng);
    s.total += roll; s.rolls += 1; s.at = Date.now();
    if (s.total > 21) {
      sessions.delete(key);
      return m.reply(`🎲 رميت *${roll}* فصار مجموعك *${s.total}* وتجاوزت 21 — خسرت.`);
    }
    return card(m, conn, "🎲 مبارزة النرد",
      `🎲 رميت *${roll}* · مجموعك *${s.total}* · رميات ${s.rolls}\n*.مبارزة_النرد رمي* أو *.مبارزة_النرد ثبت*`,
      [["🎲 ارمِ", ".مبارزة_النرد رمي"], ["🛑 ثبّت", ".مبارزة_النرد ثبت"]]);
  }
  sessions.delete(key);
  const result = s.total > s.bot ? "🏆 فزت" : s.total === s.bot ? "🤝 تعادل" : "💀 خسرت";
  return m.reply(`${result}! مجموعك *${s.total}* ضد البوت *${s.bot}*.`);
}

async function arrow(m, conn, arg, rng) {
  const dirs = [["يمين", "➡️"], ["يسار", "⬅️"], ["فوق", "⬆️"]];
  const key = keyOf(m, "arrow");
  let s = get(key);
  const pick = dirs.findIndex(([name]) => norm(arg) === norm(name));
  if (!s || pick < 0) {
    s = set(key, { streak: 0, answer: rand(3, rng) });
    return card(m, conn, "🧭 اتجاه السهم",
      "خمّن اتجاه السهم المخفي:\n*.اتجاه_السهم يمين/يسار/فوق*",
      dirs.map(([name, icon]) => [`${icon} ${name}`, `.اتجاه_السهم ${name}`]));
  }
  if (pick !== s.answer) {
    const streak = s.streak;
    sessions.delete(key);
    return m.reply(`❌ كان الاتجاه ${dirs[s.answer][1]} *${dirs[s.answer][0]}*. سلسلتك: *${streak}*.`);
  }
  s.streak += 1; s.answer = rand(3, rng); s.at = Date.now();
  return card(m, conn, "🧭 اتجاه السهم",
    `✅ صحيح! السلسلة *${s.streak}*. خمّن التالي:\n*.اتجاه_السهم يمين/يسار/فوق*`,
    dirs.map(([name, icon]) => [`${icon} ${name}`, `.اتجاه_السهم ${name}`]));
}

async function vote(m, conn, arg, rng) {
  const key = groupKey(m, "vote");
  let s = get(key);
  const pick = Number(arg);
  if (!s || ![1, 2, 3].includes(pick)) {
    s = set(key, { treasure: 1 + rand(3, rng), votes: new Map() });
    try {
      await conn.sendMessage(m.chat, {
        poll: { name: "🗳️ أي باب يخفي الكنز؟", values: ["🚪 الباب 1", "🚪 الباب 2", "🚪 الباب 3"], selectableCount: 1 },
      });
    } catch {}
    return card(m, conn, "🗳️ تصويت الكنز",
      "صوّت بزر أو نصًا: *.تصويت_الكنز 1/2/3*\nعند اكتمال 3 أصوات يُفتح الباب.",
      [["🚪 1", ".تصويت_الكنز 1"], ["🚪 2", ".تصويت_الكنز 2"], ["🚪 3", ".تصويت_الكنز 3"]]);
  }
  if (s.votes.has(m.sender)) return m.reply("🗳️ صوتك مسجل مسبقًا.");
  s.votes.set(m.sender, pick); s.at = Date.now();
  if (s.votes.size < 3) return m.reply(`🗳️ سُجّل صوتك للباب ${pick} (${s.votes.size}/3).`);
  const counts = [0, 0, 0];
  for (const v of s.votes.values()) counts[v - 1] += 1;
  const chosen = counts.indexOf(Math.max(...counts)) + 1;
  sessions.delete(key);
  return m.reply(chosen === s.treasure
    ? `🏆 اختارت المجموعة الباب ${chosen} ووجدت الكنز! الأصوات: ${counts.join(" · ")}`
    : `💥 اختارت المجموعة الباب ${chosen}، لكن الكنز كان خلف ${s.treasure}. الأصوات: ${counts.join(" · ")}`);
}

async function proverb(m, conn, arg, rng) {
  const key = keyOf(m, "proverb");
  let s = get(key);
  const pick = String(arg || "").trim();
  if (!s || !pick) {
    const item = PROVERBS[rand(PROVERBS.length, rng)];
    s = set(key, { answer: item.a, opts: item.opts, q: item.q });
    return card(m, conn, "📜 أمثال",
      `أكمل المثل:\n*${item.q}*\nاكتب *.أمثال ${item.opts[0]}* أو اختر زرًا.`,
      item.opts.map((opt) => [opt, `.أمثال ${opt}`]));
  }
  sessions.delete(key);
  return m.reply(norm(pick) === norm(s.answer)
    ? `✅ صحيح! المثل: *${s.q.replace("…", s.answer)}*`
    : `❌ الجواب: *${s.answer}*. أعد: *.أمثال*`);
}

async function sentence(m, conn, args, rng) {
  const key = keyOf(m, "sentence");
  let s = get(key);
  const guess = args.join(" ").trim();
  if (!s || !guess) {
    const item = SENTENCES[rand(SENTENCES.length, rng)];
    const shuffled = [...item.words].sort(() => rng() - 0.5);
    s = set(key, { answer: item.answer, shuffled });
    return card(m, conn, "🔤 ترتيب الجملة",
      `رتّب الكلمات:\n*${shuffled.join(" · ")}*\nاكتب: *.ترتيب_الجملة ${item.answer}*`,
      [["🔤 أعد الخلط", ".ترتيب_الجملة"]]);
  }
  sessions.delete(key);
  return m.reply(norm(guess) === norm(s.answer)
    ? `✅ جملة صحيحة: *${s.answer}*`
    : `❌ الترتيب الصحيح: *${s.answer}*`);
}

async function auction(m, conn, arg, rng) {
  const key = groupKey(m, "auction");
  let s = get(key);
  const bid = Number(arg);
  if (!s || !Number.isFinite(bid) || bid <= 0) {
    s = set(key, { prize: 40 + rand(40, rng), bids: new Map() });
    return card(m, conn, "💰 مزاد المون",
      `معروض للمزاد: صندوق موساشي.\nزايد بمون المزاد (نقاط الجولة فقط، بلا خصم من محفظتك):\n*.مزاد_المون 50*\nبعد 3 مزايدات يُغلق المزاد.`,
      [["💰 30", ".مزاد_المون 30"], ["💰 50", ".مزاد_المون 50"], ["💰 80", ".مزاد_المون 80"]]);
  }
  if (bid > 500) return m.reply("💰 الحد الأقصى لمون المزاد هو 500.");
  const prev = s.bids.get(m.sender) || 0;
  if (bid <= prev) return m.reply(`💰 مزايدتك الحالية *${prev}*. ارفع الرقم.`);
  s.bids.set(m.sender, bid); s.at = Date.now();
  if (s.bids.size < 3) return m.reply(`💰 سُجّلت مزايدتك *${bid}* (${s.bids.size}/3).`);
  let winner = null, top = 0;
  for (const [jid, value] of s.bids) if (value > top) { top = value; winner = jid; }
  sessions.delete(key);
  const mine = winner === m.sender;
  return m.reply(mine
    ? `🏆 فزت بالمزاد بمون *${top}*. الجائزة الرمزية: صندوق موساشي بقيمة ${s.prize}.`
    : `🏆 أُغلق المزاد. أعلى مزايدة *${top}* مون. جائزتك الرمزية لم تُخصم من محفظتك.`);
}

function shuffleEvents(events, rng) {
  const arr = events.map((ev, i) => ({ ev, n: i + 1 }));
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rand(i + 1, rng);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function chrono(m, conn, args, rng) {
  const key = keyOf(m, "chrono");
  let s = get(key);
  const pick = args.join(" ").trim();
  if (!s || !pick) {
    const item = CHRONO[rand(CHRONO.length, rng)];
    const mixed = shuffleEvents(item.events, rng);
    const shown = mixed.map((row, i) => `${i + 1}) ${row.ev}`).join("\n");
    const order = mixed
      .map((row, i) => ({ n: row.n, pos: i + 1 }))
      .sort((a, b) => a.n - b.n)
      .map((row) => row.pos)
      .join(" ");
    s = set(key, { order, shown: item.events.join(" ← ") });
    return m.reply(`🕰️ *ترتيب زمني*\nرتّب الأحداث من الأقدم إلى الأحدث بأرقامها:\n${shown}\nمثال: *.ترتيب_زمني 2 1 3*`);
  }
  sessions.delete(key);
  const normalized = pick.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[^\d]+/g, " ").trim();
  return m.reply(normalized === s.order
    ? `✅ ترتيب صحيح: ${s.shown}`
    : `❌ الترتيب الصحيح: ${s.order}. أعد: *.ترتيب_زمني*`);
}

async function choiceGame(m, conn, { command, title, prompt, bank, arg, rng }) {
  const key = keyOf(m, command);
  let s = get(key);
  const pick = String(arg || "").trim();
  if (!s || !pick) {
    const item = bank[rand(bank.length, rng)];
    s = set(key, { answer: item.a, opts: item.opts, q: item.q });
    return card(m, conn, title,
      `${prompt}: *${item.q}*\nاكتب *.${command} ${item.opts[0]}* أو اختر زرًا.`,
      item.opts.map((opt) => [opt, `.${command} ${opt}`]));
  }
  sessions.delete(key);
  return m.reply(norm(pick) === norm(s.answer)
    ? `✅ صحيح! *${s.q}* ← *${s.answer}*`
    : `❌ الجواب: *${s.answer}*. أعد: *.${command}*`);
}

export function resetDirectGames() { sessions.clear(); }

async function handler(m, { command, args = [], conn, rng = Math.random }) {
  const arg = args[0] || "";
  if (command === "العاب_مباشرة" || command === "ألعاب_مباشرة") return menu(m, conn);
  if (command === "كنز_الأبواب") return doors(m, conn, arg, rng);
  if (command === "مبارزة_النرد") return dice(m, conn, arg, rng);
  if (command === "اتجاه_السهم") return arrow(m, conn, arg, rng);
  if (command === "تصويت_الكنز") return vote(m, conn, arg, rng);
  if (command === "أمثال" || command === "امثال") return proverb(m, conn, args.join(" "), rng);
  if (command === "ترتيب_الجملة") return sentence(m, conn, args, rng);
  if (command === "مزاد_المون") return auction(m, conn, arg, rng);
  if (command === "مرادف") return choiceGame(m, conn, { command, title: "🟢 مرادف", prompt: "اختر مرادف", bank: SYNONYMS, arg: args.join(" "), rng });
  if (command === "عكس_الكلمة") return choiceGame(m, conn, { command, title: "🔁 عكس الكلمة", prompt: "اختر عكس", bank: ANTONYMS, arg: args.join(" "), rng });
  if (command === "جمع_الكلمة") return choiceGame(m, conn, { command, title: "📚 جمع الكلمة", prompt: "اختر جمع", bank: PLURALS, arg: args.join(" "), rng });
  if (command === "مفرد_الجمع") return choiceGame(m, conn, { command, title: "1️⃣ مفرد الجمع", prompt: "اختر مفرد", bank: SINGULARS, arg: args.join(" "), rng });
  if (command === "نوع_الكلمة") return choiceGame(m, conn, { command, title: "🧩 نوع الكلمة", prompt: "اختر نوع", bank: WORD_TYPES, arg: args.join(" "), rng });
  if (command === "مذكر_مؤنث") return choiceGame(m, conn, { command, title: "⚖️ مذكر ومؤنث", prompt: "اختر", bank: GENDERS, arg: args.join(" "), rng });
  if (command === "حرف_أول") return choiceGame(m, conn, { command, title: "🔤 حرف أول", prompt: "اختر أول حرف", bank: FIRSTS, arg: args.join(" "), rng });
  if (command === "كلمة_معكوسة") return choiceGame(m, conn, { command, title: "🔃 كلمة معكوسة", prompt: "أعد الكلمة", bank: REVERSED, arg: args.join(" "), rng });
  if (command === "حرف_أخير") return choiceGame(m, conn, { command, title: "🔚 حرف أخير", prompt: "اختر آخر حرف", bank: LASTS, arg: args.join(" "), rng });
  if (command === "عدد_الحروف") return choiceGame(m, conn, { command, title: "🔢 عدد الحروف", prompt: "اختر العدد", bank: LENGTHS, arg: args.join(" "), rng });
  if (command === "حرف_وسط") return choiceGame(m, conn, { command, title: "🎯 حرف وسط", prompt: "اختر الحرف الأوسط", bank: MIDDLES, arg: args.join(" "), rng });
  if (command === "كلمة_ناقصة") return choiceGame(m, conn, { command, title: "✏️ كلمة ناقصة", prompt: "أكمل الحرف الناقص", bank: MISSING, arg: args.join(" "), rng });
  if (command === "حرف_قبل_الأخير") return choiceGame(m, conn, { command, title: "📍 حرف قبل الأخير", prompt: "اختر الحرف قبل الأخير", bank: PENULTS, arg: args.join(" "), rng });
  if (command === "عدد_الكلمات") return choiceGame(m, conn, { command, title: "🧮 عدد الكلمات", prompt: "اختر عدد الكلمات", bank: WORDCOUNTS, arg: args.join(" "), rng });
  if (command === "حرف_ثاني") return choiceGame(m, conn, { command, title: "2️⃣ حرف ثاني", prompt: "اختر الحرف الثاني", bank: SECONDS, arg: args.join(" "), rng });
  if (command === "مثنى_الكلمة") return choiceGame(m, conn, { command, title: "2️⃣ مثنى الكلمة", prompt: "اختر المثنى", bank: DUALS, arg: args.join(" "), rng });
  if (command === "حرف_ثالث") return choiceGame(m, conn, { command, title: "3️⃣ حرف ثالث", prompt: "اختر الحرف الثالث", bank: THIRDS, arg: args.join(" "), rng });
  if (command === "نوع_الجملة") return choiceGame(m, conn, { command, title: "📝 نوع الجملة", prompt: "اختر نوع الجملة", bank: SENTENCE_TYPES, arg: args.join(" "), rng });
  if (command === "حرف_رابع") return choiceGame(m, conn, { command, title: "4️⃣ حرف رابع", prompt: "اختر الحرف الرابع", bank: FOURTHS, arg: args.join(" "), rng });
  if (command === "مفرد_المثنى") return choiceGame(m, conn, { command, title: "1️⃣ مفرد المثنى", prompt: "اختر مفرد المثنى", bank: DUAL_SINGULARS, arg: args.join(" "), rng });
  if (command === "حرف_خامس") return choiceGame(m, conn, { command, title: "5️⃣ حرف خامس", prompt: "اختر الحرف الخامس", bank: FIFTHS, arg: args.join(" "), rng });
  if (command === "جمع_المؤنث") return choiceGame(m, conn, { command, title: "📚 جمع المؤنث", prompt: "اختر جمع المؤنث", bank: FEM_PLURALS, arg: args.join(" "), rng });
  if (command === "حرف_سادس") return choiceGame(m, conn, { command, title: "6️⃣ حرف سادس", prompt: "اختر الحرف السادس", bank: SIXTHS, arg: args.join(" "), rng });
  if (command === "جمع_المذكر") return choiceGame(m, conn, { command, title: "📚 جمع المذكر", prompt: "اختر جمع المذكر", bank: MASC_PLURALS, arg: args.join(" "), rng });
  if (command === "جذر_الكلمة") return choiceGame(m, conn, { command, title: "🌱 جذر الكلمة", prompt: "اختر الجذر", bank: ROOTS, arg: args.join(" "), rng });
  if (command === "وزن_الكلمة") return choiceGame(m, conn, { command, title: "⚖️ وزن الكلمة", prompt: "اختر الوزن", bank: PATTERNS, arg: args.join(" "), rng });
  if (command === "همزة_الكلمة") return choiceGame(m, conn, { command, title: "ء همزة الكلمة", prompt: "اختر نوع الهمزة", bank: HAMZAS, arg: args.join(" "), rng });
  if (command === "ترتيب_زمني") return chrono(m, conn, args, rng);
  if (command === "تاء_مربوطة") return choiceGame(m, conn, { command, title: "ة تاء مربوطة", prompt: "اختر نوع التاء", bank: TA_MARBUTA, arg: args.join(" "), rng });
  if (command === "ألف_مقصورة" || command === "الف_مقصورة") return choiceGame(m, conn, { command: "ألف_مقصورة", title: "ى ألف مقصورة", prompt: "اختر نوع الألف", bank: ALEF_MAQSURA, arg: args.join(" "), rng });
  if (command === "تنوين_الكلمة") return choiceGame(m, conn, { command, title: "ً تنوين الكلمة", prompt: "اختر نوع التنوين", bank: TANWEEN, arg: args.join(" "), rng });
  return menu(m, conn);
}

handler.usage = ["العاب_مباشرة", "كنز_الأبواب", "مبارزة_النرد", "اتجاه_السهم", "تصويت_الكنز", "أمثال", "ترتيب_الجملة", "مزاد_المون", "مرادف", "عكس_الكلمة", "جمع_الكلمة", "مفرد_الجمع", "نوع_الكلمة", "مذكر_مؤنث", "حرف_أول", "كلمة_معكوسة", "حرف_أخير", "عدد_الحروف", "حرف_وسط", "كلمة_ناقصة", "حرف_قبل_الأخير", "عدد_الكلمات", "حرف_ثاني", "مثنى_الكلمة", "حرف_ثالث", "نوع_الجملة", "حرف_رابع", "مفرد_المثنى", "حرف_خامس", "جمع_المؤنث", "حرف_سادس", "جمع_المذكر", "جذر_الكلمة", "وزن_الكلمة", "همزة_الكلمة", "ترتيب_زمني", "تاء_مربوطة", "ألف_مقصورة", "تنوين_الكلمة"];
handler.category = "games";
handler.command = ["العاب_مباشرة", "كنز_الأبواب", "مبارزة_النرد", "اتجاه_السهم", "تصويت_الكنز", "أمثال", "امثال", "ترتيب_الجملة", "مزاد_المون", "مرادف", "عكس_الكلمة", "جمع_الكلمة", "مفرد_الجمع", "نوع_الكلمة", "مذكر_مؤنث", "حرف_أول", "كلمة_معكوسة", "حرف_أخير", "عدد_الحروف", "حرف_وسط", "كلمة_ناقصة", "حرف_قبل_الأخير", "عدد_الكلمات", "حرف_ثاني", "مثنى_الكلمة", "حرف_ثالث", "نوع_الجملة", "حرف_رابع", "مفرد_المثنى", "حرف_خامس", "جمع_المؤنث", "حرف_سادس", "جمع_المذكر", "جذر_الكلمة", "وزن_الكلمة", "همزة_الكلمة", "ترتيب_زمني", "تاء_مربوطة", "ألف_مقصورة", "الف_مقصورة", "تنوين_الكلمة"];
handler.desc = "ألعاب عربية مباشرة داخل واتساب بالأزرار والقوائم والتصويت مع بديل نصي";
export default handler;
