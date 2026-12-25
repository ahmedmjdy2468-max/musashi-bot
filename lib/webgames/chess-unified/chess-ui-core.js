/**
 * منطق نقي لواجهة الشطرنج الموحّدة (متصفح + اختبارات Node).
 * لا DOM هنا: ترتيب المربعات/الإحداثيات، الساعات، الثيمات، Elo، ومسارات قديمة.
 * التصميم الأساس: أخضر/كريمي (صفحة غرفة Art) — ألوان أصلية للمشروع.
 */
export const FILES = "abcdefgh";

/** ترتيب عرض المربعات بصريًا (يسار→يمين، أعلى→أسفل) لأي اتجاه رقعة. */
export function squareOrder(flipped = false) {
  const out = [];
  const ranks = flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const files = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  for (const rank of ranks) for (const file of files) out.push(`${FILES[file]}${rank}`);
  return out;
}

/**
 * إحداثيات تُرسم داخل المربع: حرف الملف على الصف السفلي البصري فقط،
 * ورقم الرتبة على العمود الأيسر البصري فقط. مع dir=ltr على الرقعة
 * يكون الصف السفلي a..h (أبيض) أو h..a (مقلوبة) — صحيح في الحالتين.
 */
export function coordLabels(square, flipped = false) {
  const file = FILES.indexOf(square[0]);
  const rank = Number(square[1]);
  const bottomRank = flipped ? 8 : 1;
  const leftFile = flipped ? 7 : 0;
  return {
    file: rank === bottomRank ? FILES[file] : "",
    rank: file === leftFile ? String(rank) : "",
  };
}

export const TIME_CONTROLS = Object.freeze([
  { id: "bullet1", cat: "bullet", label: "رصاصة 1+0", baseMs: 60_000, incMs: 0 },
  { id: "bullet2", cat: "bullet", label: "رصاصة 2+1", baseMs: 120_000, incMs: 1_000 },
  { id: "blitz3", cat: "blitz", label: "خاطف 3+2", baseMs: 180_000, incMs: 2_000 },
  { id: "blitz5", cat: "blitz", label: "خاطف 5+0", baseMs: 300_000, incMs: 0 },
  { id: "rapid10", cat: "rapid", label: "سريع 10+5", baseMs: 600_000, incMs: 5_000 },
  { id: "rapid15", cat: "rapid", label: "سريع 15+10", baseMs: 900_000, incMs: 10_000 },
  { id: "classical30", cat: "classical", label: "كلاسيك 30+0", baseMs: 1_800_000, incMs: 0 },
  { id: "classical60", cat: "classical", label: "كلاسيك 60+30", baseMs: 3_600_000, incMs: 30_000 },
  { id: "unlimited", cat: "classical", label: "بلا ساعة", baseMs: Infinity, incMs: 0 },
]);
export const tcById = (id) => TIME_CONTROLS.find((t) => t.id === id) || TIME_CONTROLS[4];

export function formatClock(ms) {
  if (!Number.isFinite(ms)) return "∞";
  const t = Math.max(0, ms);
  const m = Math.floor(t / 60000);
  const s = Math.floor(t / 1000) % 60;
  const base = `${m}:${String(s).padStart(2, "0")}`;
  return t < 20_000 ? `${base}.${Math.floor(t / 100) % 10}` : base;
}

/**
 * ساعة محلية: الوقت ينقص من صاحب الدور أثناء تفكيره فقط، والزيادة
 * (increment) تُضاف مرة واحدة بعد نقلته هو فقط — لا أثناء الانتظار ولا
 * للخصم. السقف = زمن البداية: نقلة سريعة في 10+5 لا ترفع الساعة فوق
 * 10:00 (كانت تزيد كل نقلة إلى 10:04، 10:08… فيظن اللاعب أنها معطوبة).
 * elapsed السالب (اختلاف ساعة الجهاز) لا يزيد الوقت أبدًا.
 */
export class LocalClock {
  constructor(tcId = "rapid10", now = Date.now()) {
    const tc = tcById(tcId);
    this.tc = tc;
    this.baseMs = tc.baseMs;
    this.remaining = [tc.baseMs, tc.baseMs]; // [أبيض, أسود]
    this.turn = 0;
    this.lastAt = now;
    this.running = Number.isFinite(tc.baseMs);
  }
  snapshot(now = Date.now()) {
    const r = [...this.remaining];
    if (this.running) {
      const elapsed = Math.max(0, now - this.lastAt);
      r[this.turn] = Math.max(0, Math.min(r[this.turn], r[this.turn] - elapsed));
    }
    return r;
  }
  /** بعد نقلة صاحب الدور فقط: خصم زمن تفكيره ثم زيادة بسقف البداية. */
  press(now = Date.now()) {
    if (!this.running) { this.turn = 1 - this.turn; this.lastAt = now; return null; }
    this.remaining[this.turn] -= Math.max(0, now - this.lastAt);
    if (this.remaining[this.turn] <= 0) {
      this.remaining[this.turn] = 0;
      this.running = false;
      return this.turn;
    }
    this.remaining[this.turn] = Math.min(this.baseMs, this.remaining[this.turn] + this.tc.incMs);
    this.turn = 1 - this.turn;
    this.lastAt = now;
    return null;
  }
  flagged(now = Date.now()) {
    if (!this.running) return null;
    return this.snapshot(now)[this.turn] <= 0 ? this.turn : null;
  }
  stop() { this.running = false; }
}

export const THEMES = Object.freeze({
  green: { label: "زمردي وبيج", light: "#f0e6cf", dark: "#4f7a5f" },
  sage: { label: "مريمية موساشي", light: "#dfd4bd", dark: "#6f806d" },
  wood: { label: "خشبي", light: "#ecdcb9", dark: "#a5714f" },
  blue: { label: "أزرق هادئ", light: "#dee3e6", dark: "#8ca2ad" },
  slate: { label: "أردوازي", light: "#d7dbe0", dark: "#64707d" },
  classic: { label: "كلاسيك", light: "#f0d9b5", dark: "#b58863" },
});

export const engineElo = (level) => 400 + Math.max(1, Math.min(10, Number(level) || 1)) * 180;
export const LEVEL_LABEL = ["", "مبتدئ", "هادئ", "سهل", "متوازن", "متوسط", "قوي", "خبير", "أستاذ", "وحش", "أسطورة"];

export function eloUpdate(rating, opponent, score, games = 0) {
  const expected = 1 / (1 + 10 ** ((opponent - rating) / 400));
  const k = games < 30 ? 40 : rating >= 2400 ? 16 : 32;
  return Math.max(100, Math.round(rating + k * (score - expected)));
}

/** وجهة أي مسار شطرنج قديم — مسار موحّد واحد /chess/ مع حفظ الاستعلام. */
export function legacyChessRedirect(pathname, search = "") {
  const p = String(pathname || "").replace(/\/+$/, "") || "/";
  const params = new URLSearchParams(String(search || "").replace(/^\?/, ""));
  const keep = () => (params.toString() ? `?${params.toString()}` : "");
  if (p === "/games/chess") { if (!params.get("mode")) params.set("mode", "menu"); return `/chess/${keep()}`; }
  if (p === "/games/chesslegend") { if (!params.get("mode")) params.set("mode", "engine"); return `/chess/${keep()}`; }
  if (p === "/chess2" || p === "/chess2/index.html") return `/chess/${keep()}`;
  if (p === "/chess2/online.html") { if (!params.get("mode")) params.set("mode", "room"); return `/chess/${keep()}`; }
  const assets = {
    "/chess2/style.css": "/chess/style.css",
    "/chess2/app.js": "/chess/app.js",
    "/chess2/online.css": "/chess/style.css",
    "/chess2/online.js": "/chess/app.js",
    "/chess2/chess-engine.js": "/ui/chess-engine.js",
    "/chess2/bridge.js": "/chess/app.js",
  };
  return assets[p] || null;
}

/** الحالة الابتدائية للصفحة: اختيار وضع فقط — لا مباراة ولا ساعة تعمل. */
export function initialUiState(search = "") {
  const q = new URLSearchParams(String(search || "").replace(/^\?/, ""));
  const mode = ["engine", "room", "puzzle", "local"].includes(q.get("mode")) ? q.get("mode") : "menu";
  return { screen: "home", mode, gameStarted: false, clockRunning: false, roomCode: (q.get("room") || "").slice(0, 40) };
}

/* ═══════════ جلسة لغز تكتيكي (منطق نقي — متصفح + اختبارات) ═══════════
 * الحل تسلسل كامل متناوب: خطوة زوجية = نقلة اللاعب، فردية = رد الخصم
 * المكتوب في puzzle.solution. step = مؤشر النقلة التالية في التسلسل.
 * التقييم يُحسم مرة واحدة فقط لكل محاولة (rated): أول خطأ أو الاستسلام
 * خسارة، والحل بعد تلميح نصف نقطة، والحل النظيف نقطة — ولا منح مكرر
 * مهما تراجع اللاعب أو أعاد حل اللغز نفسه داخل المحاولة. */
export function createPuzzleSession(puzzle, carry = {}) {
  return {
    puzzleId: puzzle?.id || "",
    step: 0,
    mistakes: 0,
    hintUsed: false,
    rated: Boolean(carry.rated),
    solved: false,
    revealed: false,
    score: carry.score ?? null,
    delta: 0,
  };
}
/** عدد نقلات اللاعب في الحل (الخطوات الزوجية). */
export const puzzlePlayerMoves = (puzzle) => Math.ceil((puzzle?.solution?.length || 0) / 2);
/** نقلة اللاعب المنتظرة الآن (UCI) أو null إن انتهى أو كان دور الخصم. */
export function expectedPuzzleMove(puzzle, session) {
  if (!puzzle || !session || session.solved || session.revealed) return null;
  if (session.step % 2 !== 0 || session.step >= puzzle.solution.length) return null;
  return puzzle.solution[session.step];
}
/**
 * حكم نقلة لاعب (UCI). يحدّث الجلسة:
 * wrong: mistakes++ (الواجهة تتراجع عن النقلة وتحسم الخسارة أول مرة).
 * correct: step يتقدم لرد الخصم ويُرجع opponentMove لتلعبه الواجهة ثم
 * تستدعي advancePuzzleOpponent. solved: اكتمل التسلسل.
 */
export function judgePuzzleMove(puzzle, session, uci) {
  const expected = expectedPuzzleMove(puzzle, session);
  if (!expected) return { type: "ignored", expected: null };
  if (uci !== expected) {
    session.mistakes += 1;
    return { type: "wrong", expected, mistakes: session.mistakes, firstMistake: session.mistakes === 1 };
  }
  session.step += 1;
  if (session.step >= puzzle.solution.length) {
    session.solved = true;
    return { type: "solved", expected, score: session.hintUsed ? 0.5 : 1 };
  }
  return { type: "correct", expected, opponentMove: puzzle.solution[session.step] };
}
/** بعد أن تلعب الواجهة رد الخصم المكتوب: تقدّم لخطوة اللاعب التالية. */
export function advancePuzzleOpponent(puzzle, session) {
  if (!puzzle || !session || session.step % 2 !== 1 || session.step >= puzzle.solution.length) return null;
  const played = puzzle.solution[session.step];
  session.step += 1;
  return played;
}
/** تلميح الخطوة الحالية (لا solution[0] دائمًا) — يعلّم الجلسة أن تلميحًا استُخدم. */
export function puzzleHint(puzzle, session) {
  const move = expectedPuzzleMove(puzzle, session);
  if (move) session.hintUsed = true;
  return move;
}
/**
 * تراجع زوج نقلات: يُرجع عدد الأنصاف (plies) الواجب التراجع عنها على الرقعة
 * ويعيد step للخلف بنفس العدد (بعد الحل: زوج كامل إن توفر، فيعود رد الخصم
 * ليُلعب من جديد؛ وفي مات النقلة الواحدة: النقلة الوحيدة). التقييم المحسوم
 * لا يُلغى بالتراجع.
 */
export function puzzleUndoPlies(session) {
  if (!session || session.step <= 0) return 0;
  const plies = Math.min(2, session.step);
  session.step -= plies;
  session.solved = false;
  session.revealed = false;
  return plies;
}
/**
 * حسم Elo الألغاز مرة واحدة: إن كانت المحاولة محسومة (rated) لا يتغير شيء.
 * state = { rating, games } — يُرجع الحالة الجديدة وdelta.
 */
export function settlePuzzleRating(session, state, puzzleRating, score) {
  const rating = Number(state?.rating) || 800;
  const games = Number(state?.games) || 0;
  if (!session || session.rated) return { rating, games, delta: 0, applied: false };
  const next = eloUpdate(rating, Number(puzzleRating) || 800, score, games);
  session.rated = true;
  session.score = score;
  session.delta = next - rating;
  return { rating: next, games: games + 1, delta: session.delta, applied: true };
}
/**
 * لغز تالٍ عشوائي: لا الحالي ولا أيًّا من recentIds (آخر ألغاز لُعبت)
 * ما دام يتبقى بديل — فلا تتكرر نفس الألغاز القليلة بالتناوب.
 */
export function nextPuzzle(puzzles, currentId = null, rand = Math.random, recentIds = []) {
  const all = puzzles || [];
  const recent = new Set([currentId, ...(Array.isArray(recentIds) ? recentIds : [])].filter(Boolean));
  let pool = all.filter((p) => !recent.has(p.id));
  if (!pool.length) pool = all.filter((p) => p.id !== currentId);
  if (!pool.length) return all[0] || null;
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}
