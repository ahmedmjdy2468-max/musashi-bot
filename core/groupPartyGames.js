/**
 * 🎉 ألعاب جماعية نصية (Batch 2) — محرك نقي قابل للاختبار.
 * دوري أسئلة (٥ جولات) · كلمة ملغومة (مقطع داخل كلمة) ·
 * قصة الإيموجي (كتابة ثم تصويت) · خمّن الرسمة (فن نصي أصلي).
 * نقاط داخلية فقط بسقف لكل جلسة، بلا عملة وبلا قمار؛ كل جولة/كلمة/صوت
 * يُستهلك مرة واحدة (idempotent) فلا تتكرر النقاط بإعادة الإرسال.
 * كل المحتوى مكتوب أصليًا لموساشي — لا نسخ من أي بوت آخر.
 */
import { normalizeArabic } from "./normalizeArabic.js";

export const GROUP_PARTY_POINT_CAPS = Object.freeze({
  triviaLeague: 100, wordBomb: 60, emojiStory: 50, drawing: 40,
});

const norm = (s) => normalizeArabic(String(s || "")).trim();
const pick = (arr, rng) => arr[Math.floor(rng() * arr.length) % arr.length];

/* ── دوري الأسئلة: ٥ جولات، أول إجابة صحيحة تحسم الجولة ── */
export const LEAGUE_QUESTIONS = [
  { q: "كم عدد ألوان قوس قزح؟", options: ["خمسة", "سبعة", "تسعة", "أربعة"], c: 1, why: "أحمر وبرتقالي وأصفر وأخضر وأزرق ونيلي وبنفسجي." },
  { q: "ما أكبر كوكب في المجموعة الشمسية؟", options: ["زحل", "الأرض", "المشتري", "المريخ"], c: 2, why: "المشتري أكبر كواكب المجموعة الشمسية." },
  { q: "كم دقيقة في ثلاث ساعات ونصف؟", options: ["١٩٠", "٢٠٠", "٢١٠", "٢٣٠"], c: 2, why: "٣٫٥ × ٦٠ = ٢١٠ دقائق." },
  { q: "ما عاصمة اليابان؟", options: ["سيول", "طوكيو", "بكين", "بانكوك"], c: 1, why: "طوكيو عاصمة اليابان." },
  { q: "أي عضو يضخ الدم في الجسم؟", options: ["الكبد", "القلب", "الرئة", "المعدة"], c: 1, why: "القلب يضخ الدم إلى الجسم كله." },
  { q: "كم ضلعًا للمثمن؟", options: ["ستة", "سبعة", "ثمانية", "عشرة"], c: 2, why: "المثمن له ثمانية أضلاع." },
  { q: "ما أسرع حيوان بري؟", options: ["الأسد", "الفهد", "الحصان", "الغزال"], c: 1, why: "الفهد أسرع حيوان بري." },
  { q: "كم يساوي ١٥٪ من ٢٠٠؟", options: ["٢٥", "٣٠", "٣٥", "٤٠"], c: 1, why: "٢٠٠ × ٠٫١٥ = ٣٠." },
  { q: "ما لغة البرازيل الرسمية؟", options: ["الإسبانية", "البرتغالية", "الفرنسية", "الإنجليزية"], c: 1, why: "البرتغالية لغة البرازيل الرسمية." },
  { q: "كم عدد لاعبي فريق كرة القدم داخل الملعب؟", options: ["تسعة", "عشرة", "أحد عشر", "اثنا عشر"], c: 2, why: "أحد عشر لاعبًا لكل فريق." },
];

export function createLeague(rng = Math.random) {
  const pool = [...LEAGUE_QUESTIONS];
  const questions = [];
  while (questions.length < 5 && pool.length) {
    questions.push(pool.splice(Math.floor(rng() * pool.length) % pool.length, 1)[0]);
  }
  return { kind: "triviaLeague", questions, round: 0, scores: {}, answeredBy: {}, done: false };
}
export function leagueCurrent(g) {
  if (!g || g.done) return null;
  const q = g.questions[g.round];
  return q ? { round: g.round + 1, total: g.questions.length, question: q.q, options: q.options } : null;
}
export function leagueAnswer(g, player, choice) {
  if (!g || g.done) return { ok: false, error: "لا يوجد دوري جارٍ — ابدأ بـ *.دوري_الأسئلة*" };
  const q = g.questions[g.round];
  const n = Number(choice);
  if (!Number.isInteger(n) || n < 1 || n > q.options.length) return { ok: false, error: "أجب برقم الخيار من ١ إلى ٤" };
  if (n - 1 !== q.c) return { ok: true, right: false, why: "حاول مرة أخرى — الجولة لم تُحسم بعد." };
  if (g.answeredBy[g.round]) return { ok: true, right: true, already: true, gained: 0 };
  g.answeredBy[g.round] = player;
  const gained = Math.min(20, GROUP_PARTY_POINT_CAPS.triviaLeague - (g.scores[player] || 0));
  g.scores[player] = (g.scores[player] || 0) + Math.max(0, gained);
  g.round += 1;
  if (g.round >= g.questions.length) g.done = true;
  return { ok: true, right: true, gained: Math.max(0, gained), why: q.why, done: g.done, next: leagueCurrent(g) };
}
export function leagueStandings(g) {
  return Object.entries(g?.scores || {}).sort((a, b) => b[1] - a[1]).map(([player, points]) => ({ player, points }));
}

/* ── كلمة ملغومة: كلمة تحوي المقطع، بلا تكرار، قبل انتهاء الوقت ── */
export const WORD_BOMB_FRAGMENTS = ["ما", "بح", "نور", "كتا", "شمس", "قل", "در", "سما", "حب", "فر"];
export function createWordBomb(rng = Math.random, now = Date.now(), seconds = 60) {
  return { kind: "wordBomb", fragment: pick(WORD_BOMB_FRAGMENTS, rng), used: {}, scores: {}, endsAt: now + seconds * 1000, done: false };
}
export function wordBombSubmit(g, player, word, now = Date.now()) {
  if (!g || g.done) return { ok: false, error: "لا توجد جولة جارية — ابدأ بـ *.كلمة_ملغومة*" };
  if (now >= g.endsAt) { g.done = true; return { ok: false, error: "💥 انفجرت! انتهى الوقت.", done: true }; }
  const w = norm(word);
  if (w.length < 3 || /\s/.test(w)) return { ok: false, error: "أرسل كلمة واحدة من ٣ حروف على الأقل" };
  if (!w.includes(norm(g.fragment))) return { ok: false, error: `الكلمة يجب أن تحوي «${g.fragment}»` };
  if (g.used[w]) return { ok: true, already: true, gained: 0, error: "هذه الكلمة استُخدمت — جرّب غيرها" };
  g.used[w] = player;
  const gained = Math.max(0, Math.min(5, GROUP_PARTY_POINT_CAPS.wordBomb - (g.scores[player] || 0)));
  g.scores[player] = (g.scores[player] || 0) + gained;
  return { ok: true, gained, count: Object.keys(g.used).length, secondsLeft: Math.max(0, Math.ceil((g.endsAt - now) / 1000)) };
}

/* ── قصة الإيموجي: اكتب قصة قصيرة ثم صوّت لأفضل قصة غير قصتك ── */
export const EMOJI_STORY_SETS = [
  ["🚀", "🌕", "🐱", "🍕"], ["🏴‍☠️", "🗺️", "🦜", "💎"], ["🌧️", "☂️", "🦆", "🏠"],
  ["⚽", "🏆", "😱", "🎉"], ["🧙", "🐉", "🔮", "🏰"], ["🚂", "🌲", "🦉", "⭐"],
];
export function createEmojiStory(rng = Math.random) {
  return { kind: "emojiStory", emojis: pick(EMOJI_STORY_SETS, rng), phase: "write", stories: {}, votes: {}, done: false };
}
export function emojiStorySubmit(g, player, text) {
  if (!g || g.done || g.phase !== "write") return { ok: false, error: "مرحلة الكتابة انتهت أو لا توجد جولة — ابدأ بـ *.قصة_الإيموجي*" };
  const t = String(text || "").trim();
  if (t.length < 10 || t.length > 280) return { ok: false, error: "القصة بين ١٠ و٢٨٠ حرفًا" };
  const replaced = Boolean(g.stories[player]);
  g.stories[player] = t;
  return { ok: true, replaced, count: Object.keys(g.stories).length };
}
export function emojiStoryOpenVote(g) {
  if (!g || g.phase !== "write") return { ok: false, error: "لا توجد مرحلة كتابة جارية" };
  if (Object.keys(g.stories).length < 2) return { ok: false, error: "تحتاج قصتين على الأقل لفتح التصويت" };
  g.phase = "vote";
  return { ok: true, entries: Object.entries(g.stories).map(([player, text], i) => ({ n: i + 1, player, text })) };
}
export function emojiStoryVote(g, voter, choice) {
  if (!g || g.phase !== "vote") return { ok: false, error: "التصويت لم يُفتح بعد — *.قصة_الإيموجي تصويت*" };
  const entries = Object.keys(g.stories);
  const n = Number(choice);
  if (!Number.isInteger(n) || n < 1 || n > entries.length) return { ok: false, error: `صوّت برقم من ١ إلى ${entries.length}` };
  if (entries[n - 1] === voter) return { ok: false, error: "لا يمكنك التصويت لقصتك" };
  if (g.votes[voter]) return { ok: true, already: true, error: "صوتك مسجل مسبقًا" };
  g.votes[voter] = entries[n - 1];
  return { ok: true, count: Object.keys(g.votes).length };
}
export function emojiStoryResult(g) {
  if (!g || g.phase !== "vote") return { ok: false, error: "افتح التصويت أولًا" };
  const tally = {};
  for (const target of Object.values(g.votes)) tally[target] = (tally[target] || 0) + 1;
  const ranked = Object.keys(g.stories)
    .map((player) => ({ player, votes: tally[player] || 0, points: Math.min(GROUP_PARTY_POINT_CAPS.emojiStory, (tally[player] || 0) * 10) }))
    .sort((a, b) => b.votes - a.votes);
  g.done = true; g.phase = "done";
  return { ok: true, ranked, winner: ranked[0]?.votes ? ranked[0] : null };
}

/* ── خمّن الرسمة: فن نصي أصلي، تلميح إضافي بعد كل محاولتين خاطئتين ── */
export const DRAWINGS = [
  { answer: "بيت", aliases: ["منزل", "دار"], art: "   /\\\n  /  \\\n /____\\\n | [] |\n |____|", hint: "تسكن فيه العائلة" },
  { answer: "قطة", aliases: ["قط", "هرة"], art: " /\\_/\\\n( o.o )\n > ^ <", hint: "تحب الحليب وتنام كثيرًا" },
  { answer: "سفينة", aliases: ["قارب", "مركب"], art: "    |\n   /|\\\n  /_|_\\\n\\_______/\n ~~~~~~~", hint: "تسير في البحر" },
  { answer: "شجرة", aliases: [], art: "   🌳\n  /|\\\n   |\n  _|_", hint: "تعطينا الظل والثمار" },
  { answer: "طائرة", aliases: ["طيارة"], art: "   __\n--o--o--\n   \\/", hint: "تطير بين المدن" },
  { answer: "سمكة", aliases: ["سمك"], art: "  ><>\n ><(((º>", hint: "تعيش في الماء" },
];
export function createDrawing(rng = Math.random) {
  const d = pick(DRAWINGS, rng);
  return { kind: "drawing", ...d, attempts: 0, done: false, winner: null };
}
export function drawingGuess(g, player, guess) {
  if (!g || g.done) return { ok: false, error: "لا توجد رسمة جارية — ابدأ بـ *.خمن_الرسمة*" };
  const guessNorm = norm(guess);
  const right = [g.answer, ...g.aliases].some((a) => norm(a) === guessNorm);
  if (!right) {
    g.attempts += 1;
    return { ok: true, right: false, attempts: g.attempts, hint: g.attempts % 2 === 0 ? g.hint : null };
  }
  g.done = true; g.winner = player;
  const gained = Math.max(10, GROUP_PARTY_POINT_CAPS.drawing - g.attempts * 5);
  return { ok: true, right: true, gained, answer: g.answer };
}

/* ── مخزن جلسات لكل محادثة (ذاكرة، تنتهي بإعادة التشغيل) ── */
const sessions = new Map();
export function getGroupPartySession(chat, kind) { return sessions.get(`${chat}|${kind}`) || null; }
export function setGroupPartySession(chat, kind, game) { sessions.set(`${chat}|${kind}`, game); return game; }
export function clearGroupPartySession(chat, kind) { sessions.delete(`${chat}|${kind}`); }
export function resetGroupPartySessions() { sessions.clear(); }
