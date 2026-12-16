/**
 * إضافات الشطرنج الأسطوري فوق محرك core/chessEngine.js الأصلي في المشروع:
 * افتتاحيات مسماة، ألغاز تكتيكية أصلية، Elo منفصل لكل نمط زمني، ساعة،
 * تقييم موقف من FEN، تحليل بعد المباراة، PGN تصدير/استيراد.
 * لا أصول أو نصوص من chess.com — ميزات على غرارها بكود أصلي.
 */

export const TIME_CONTROLS = {
  bullet: { label: "رصاصة 1+0", baseMs: 60_000, incMs: 0 },
  bullet2: { label: "رصاصة 2+1", baseMs: 120_000, incMs: 1_000 },
  blitz: { label: "خاطف 3+2", baseMs: 180_000, incMs: 2_000 },
  blitz5: { label: "خاطف 5+0", baseMs: 300_000, incMs: 0 },
  rapid: { label: "سريع 10+5", baseMs: 600_000, incMs: 5_000 },
  classical: { label: "كلاسيك 30+0", baseMs: 1_800_000, incMs: 0 },
  unlimited: { label: "بلا ساعة", baseMs: Infinity, incMs: 0 },
};
export function tcCategory(baseMs, incMs) {
  if (!isFinite(baseMs)) return "classical";
  const est = baseMs / 1000 + 40 * (incMs / 1000);
  return est < 180 ? "bullet" : est < 600 ? "blitz" : est < 1800 ? "rapid" : "classical";
}

/** ساعة مباراة: خصم زمن التفكير + زيادة لكل نقلة، وكشف سقوط العلم. */
export class ChessClock {
  constructor(tc = "rapid", now = Date.now()) {
    const c = TIME_CONTROLS[tc] || TIME_CONTROLS.rapid;
    this.tc = tc; this.incMs = c.incMs;
    this.remaining = { w: c.baseMs, b: c.baseMs };
    this.turn = "w"; this.lastAt = now; this.running = isFinite(c.baseMs);
  }
  tick(now = Date.now()) {
    if (!this.running) return null;
    const elapsed = now - this.lastAt; this.lastAt = now;
    this.remaining[this.turn] -= elapsed;
    if (this.remaining[this.turn] <= 0) { this.remaining[this.turn] = 0; this.running = false; return this.turn; }
    return null;
  }
  press(now = Date.now()) {
    const flagged = this.tick(now);
    if (flagged) return flagged;
    if (isFinite(this.remaining[this.turn])) this.remaining[this.turn] += this.incMs;
    this.turn = this.turn === "w" ? "b" : "w"; this.lastAt = now;
    return null;
  }
  snapshot(now = Date.now()) {
    const r = { ...this.remaining };
    if (this.running) r[this.turn] = Math.max(0, r[this.turn] - (now - this.lastAt));
    return r;
  }
}
export const formatClock = (ms) => !isFinite(ms) ? "∞"
  : `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}${ms < 20000 ? "." + Math.floor(ms / 100) % 10 : ""}`;

/** Elo قياسي K=32 (أقل من 2400) / 16 بعدها. */
export function eloUpdate(rating, opponent, score, games = 0) {
  const expected = 1 / (1 + 10 ** ((opponent - rating) / 400));
  const k = games < 30 ? 40 : rating >= 2400 ? 16 : 32;
  return Math.max(100, Math.round(rating + k * (score - expected)));
}
export function newRatings() { return { bullet: 800, blitz: 800, rapid: 800, classical: 800, puzzle: 800, games: {} }; }

/** افتتاحيات أشهر الخطوط (تسلسلات SAN أصلية التوثيق، أسماء قياسية عامة). */
export const OPENINGS = [
  ["Ruy Lopez", "روي لوبيز", "e4 e5 Nf3 Nc6 Bb5"], ["Italian Game", "الإيطالية", "e4 e5 Nf3 Nc6 Bc4"],
  ["Sicilian Defense", "الدفاع الصقلي", "e4 c5"], ["Sicilian Najdorf", "صقلي ناجدورف", "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6"],
  ["French Defense", "الدفاع الفرنسي", "e4 e6"], ["Caro-Kann", "كارو-كان", "e4 c6"],
  ["Scandinavian", "الإسكندنافي", "e4 d5"], ["Pirc Defense", "بيرك", "e4 d6"],
  ["Queen's Gambit", "غامبت الملكة", "d4 d5 c4"], ["London System", "نظام لندن", "d4 d5 Bf4"],
  ["King's Indian", "الهندي الملكي", "d4 Nf6 c4 g6"], ["Nimzo-Indian", "نيمزو-هندي", "d4 Nf6 c4 e6 Nc3 Bb4"],
  ["English Opening", "الإنجليزية", "c4"], ["Réti Opening", "ريتي", "Nf3 d5 c4"],
  ["King's Gambit", "غامبت الملك", "e4 e5 f4"], ["Vienna Game", "فيينا", "e4 e5 Nc3"],
  ["Scotch Game", "الاسكتلندية", "e4 e5 Nf3 Nc6 d4"], ["Petrov Defense", "بتروف", "e4 e5 Nf3 Nf6"],
  ["Dutch Defense", "الهولندي", "d4 f5"], ["Grünfeld", "غرونفيلد", "d4 Nf6 c4 g6 Nc3 d5"],
].map(([name, ar, line]) => ({ name, ar, moves: line.split(" ") }));
export function detectOpening(sans = []) {
  const clean = sans.map((s) => s.replace(/[+#]$/, ""));
  let best = null;
  for (const o of OPENINGS)
    if (o.moves.every((m, i) => clean[i] === m) && (!best || o.moves.length > best.moves.length)) best = o;
  return best;
}

/** ألغاز تكتيكية أصلية التركيب (FEN + حل UCI) — كش مات/كسب مادة. */
export const PUZZLES = [
  { fen: "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1", solution: ["e1e8"], theme: "كش مات بالصف الأخير", rating: 600 },
  { fen: "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 1", solution: ["h5f7"], theme: "مات الراعي", rating: 500 },
  { fen: "6k1/pp3ppp/8/8/8/8/PP3PPP/3Q2K1 w - - 0 1", solution: ["d1d8"], theme: "كش مات بالوزير", rating: 650 },
  { fen: "r3k2r/ppp2ppp/8/8/8/8/PPP2PPP/R3K2R w KQkq - 0 1", solution: ["e1g1"], theme: "تبييت آمن", rating: 700 },
  { fen: "8/5k2/3p4/1p1Pp2p/pP2Pp1P/P4P1K/8/8 b - - 0 1", solution: ["f7e7"], theme: "نهاية بيادق", rating: 900 },
  { fen: "2rr3k/pp3ppp/8/8/8/8/PP3PPP/2RR3K w - - 0 1", solution: ["d1d8"], theme: "تبادل وكسب", rating: 950 },
  { fen: "6k1/6pp/8/8/8/8/6PP/6KQ w - - 0 1", solution: ["h1a8"], theme: "وزير ضد ملك مكشوف", rating: 750 },
  { fen: "r1b1k2r/ppppqppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1", solution: ["c4f7"], theme: "تضحية على f7", rating: 1100 },
];
export function puzzleCheck(puzzle, uciMoves) {
  return uciMoves.every((m, i) => puzzle.solution[i] === m) && uciMoves.length >= puzzle.solution.length;
}

/** تقييم مادي+مواقعي مبسط من FEN (سنتابيدق، موجب للأبيض). */
const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
export function evaluateFen(fen) {
  const board = String(fen || "").split(" ")[0];
  let score = 0;
  for (const ch of board) {
    const v = VAL[ch.toLowerCase()];
    if (v) score += ch === ch.toUpperCase() ? v : -v;
  }
  return score;
}
export const evalToWinPct = (cp) => Math.round(50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1));

/**
 * تحليل بعد المباراة: يقارن تقييم كل نقلة بأفضل بديل من المحرك المحقون.
 * engine = { fromFen, bestMove, playMove, fen } — يُحقن من core/chessEngine.
 * يعيد لكل نقلة: SAN، التقييم قبل/بعد، التصنيف، وأفضل نقلة، ودقة تقريبية.
 */
export function analyzeGame(engine, sans, { startFen = null, level = 3 } = {}) {
  const rows = []; let losses = { w: [], b: [] };
  let state = startFen ? engine.fromFen(startFen) : engine.newGame();
  if (!state) return { rows, accuracy: { w: 100, b: 100 } };
  for (const san of sans) {
    const before = evaluateFen(engine.fen(state));
    const mover = engine.fen(state).split(" ")[1];
    const best = engine.bestMove(state, level);
    const played = engine.playSan(state, san);
    if (!played?.ok) break;
    const after = evaluateFen(engine.fen(state));
    const swing = mover === "w" ? before - after : after - before; // موجب = خسارة للمحرّك
    const cls = swing >= 300 ? "blunder" : swing >= 150 ? "mistake" : swing >= 60 ? "inaccuracy" : "good";
    rows.push({ san, mover, evalBefore: before, evalAfter: after, swing, class: cls, best: best ? `${best.from}${best.to}${best.promo || ""}` : null });
    losses[mover].push(Math.max(0, swing));
  }
  const acc = (arr) => arr.length ? Math.max(0, Math.round(100 - (arr.reduce((a, b) => a + b, 0) / arr.length) / 4)) : 100;
  return { rows, accuracy: { w: acc(losses.w), b: acc(losses.b) },
    blunders: rows.filter((r) => r.class === "blunder").length,
    mistakes: rows.filter((r) => r.class === "mistake").length };
}

export function toPgn(sans, { white = "أبيض", black = "أسود", result = "*", event = "Musashi Chess" } = {}) {
  const head = `[Event "${event}"]\n[White "${white}"]\n[Black "${black}"]\n[Result "${result}"]\n\n`;
  const body = sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ` : "") + s).join(" ");
  return `${head}${body} ${result}`.trim() + "\n";
}
export function parsePgn(pgn) {
  const text = String(pgn || "").replace(/\[[^\]]*\]/g, " ").replace(/\{[^}]*\}/g, " ");
  return text.split(/\s+/).filter((t) => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t))
    .map((t) => t.replace(/^\d+\.+/, ""));
}
