/**
 * منطق ألعاب أركيد جديدة — نقي وقابل للاختبار، بلا اعتماديات.
 * سودوكو · ذاكرة · 2048 · كلمة عربية · رقم سري · كتابة سريعة ·
 * حجر-ورقة-مقص موسّع · داما · مينسويبر · ثعبان · تتريس مصغّر.
 */
const rnd = (rng) => rng || Math.random;
export const shuffle = (a, rng) => { const x = [...a]; const r = rnd(rng); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };

/* ── سودوكو ── */
function sudokuSolve(grid, limit = 2) {
  const g = grid.map((r) => [...r]); let solutions = 0; let first = null;
  const ok = (r, c, v) => {
    for (let i = 0; i < 9; i++) if (g[r][i] === v || g[i][c] === v) return false;
    const br = r - (r % 3), bc = c - (c % 3);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (g[br + i][bc + j] === v) return false;
    return true;
  };
  (function bt() {
    if (solutions >= limit) return;
    let best = null, bestOpts = null;
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (!g[r][c]) {
      const opts = [1,2,3,4,5,6,7,8,9].filter((v) => ok(r, c, v));
      if (!opts.length) return;
      if (!bestOpts || opts.length < bestOpts.length) { best = [r, c]; bestOpts = opts; }
    }
    if (!best) { solutions++; first ??= g.map((r) => [...r]); return; }
    for (const v of bestOpts) { g[best[0]][best[1]] = v; bt(); g[best[0]][best[1]] = 0; if (solutions >= limit) return; }
  })();
  return { solutions, solution: first };
}
export function newSudoku(difficulty = "medium", rng) {
  const r = rnd(rng);
  const base = shuffle([1,2,3,4,5,6,7,8,9], r);
  const pattern = (row, col) => base[(row * 3 + Math.floor(row / 3) + col) % 9];
  const rows = shuffle([0,1,2], r).flatMap((b) => shuffle([0,1,2], r).map((i) => b * 3 + i));
  const cols = shuffle([0,1,2], r).flatMap((b) => shuffle([0,1,2], r).map((i) => b * 3 + i));
  const solution = rows.map((row) => cols.map((col) => pattern(row, col)));
  const puzzle = solution.map((row) => [...row]);
  const remove = { easy: 36, medium: 46, hard: 54 }[difficulty] ?? 46;
  let removed = 0;
  for (const idx of shuffle([...Array(81).keys()], r)) {
    if (removed >= remove) break;
    const row = Math.floor(idx / 9), col = idx % 9, keep = puzzle[row][col];
    puzzle[row][col] = 0;
    if (sudokuSolve(puzzle).solutions !== 1) puzzle[row][col] = keep; else removed++;
  }
  return { puzzle, solution, difficulty };
}
export const sudokuWon = (grid, solution) => grid.every((row, r) => row.every((v, c) => v === solution[r][c]));

/* ── ذاكرة ── */
export function newMemory(pairs = 8, rng) {
  const icons = ["⚔️","🏯","🌸","🐉","🎋","🍵","🗡️","🏮","🎎","🌊","🦊","🍙"].slice(0, pairs);
  return { cards: shuffle(icons.flatMap((icon) => [{ icon, open: false, done: false }, { icon, open: false, done: false }]), rng), moves: 0, matched: 0 };
}
export function memoryFlip(game, i, j) {
  const a = game.cards[i], b = game.cards[j];
  if (!a || !b || i === j || a.done || b.done) return { ok: false, error: "اختيار غير صالح" };
  game.moves++;
  if (a.icon === b.icon) { a.done = b.done = true; game.matched++; return { ok: true, match: true, won: game.matched * 2 === game.cards.length }; }
  return { ok: true, match: false };
}

/* ── 2048 ── */
export function new2048(rng) { const g = Array.from({ length: 4 }, () => Array(4).fill(0)); spawn2048(g, rng); spawn2048(g, rng); return { grid: g, score: 0 }; }
export function spawn2048(grid, rng) {
  const empty = []; grid.forEach((row, r) => row.forEach((v, c) => { if (!v) empty.push([r, c]); }));
  if (!empty.length) return false;
  const [r, c] = empty[Math.floor(rnd(rng)() * empty.length)];
  grid[r][c] = rnd(rng)() < 0.9 ? 2 : 4; return true;
}
function slide2048(line) {
  const vals = line.filter(Boolean); const out = []; let gained = 0;
  for (let i = 0; i < vals.length; i++) {
    if (vals[i] === vals[i + 1]) { out.push(vals[i] * 2); gained += vals[i] * 2; i++; } else out.push(vals[i]);
  }
  while (out.length < 4) out.push(0);
  return { line: out, gained };
}
export function move2048(game, dir, rng) {
  const g = game.grid; const before = JSON.stringify(g); let gained = 0;
  for (let i = 0; i < 4; i++) {
    let line = dir === "left" ? [...g[i]] : dir === "right" ? [...g[i]].reverse()
      : dir === "up" ? g.map((r) => r[i]) : g.map((r) => r[i]).reverse();
    const res = slide2048(line); gained += res.gained; line = res.line;
    if (dir === "right" || dir === "down") line.reverse();
    for (let j = 0; j < 4; j++) { if (dir === "left" || dir === "right") g[i][j] = line[j]; else g[j][i] = line[j]; }
  }
  const moved = JSON.stringify(g) !== before;
  if (moved) { game.score += gained; spawn2048(g, rng); }
  const over = !g.flat().includes(0) && !g.some((row, r) => row.some((v, c) => v === g[r][c + 1] || v === g[r + 1]?.[c]));
  return { moved, gained, over, won: g.flat().includes(2048) };
}

/* ── كلمة عربية (تخمين) ── */
export const ARABIC_WORDS = ["ساموراي","شطرنج","موساشي","يابان","سيف","قمر","نجمة","بحر","صحراء","واحة","فارس","قلعة","مكتبة","حديقة","مطر","برق","رعد","ثلج","نار","ريح","جبل","وادي","نهر","جزيرة","مقهى","سوق","مدرسة","جامعة","كتاب","قلم"];
export const normalizeArabicWord = (s) => String(s || "").replace(/[ً-ٰٟ]/g, "").replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").trim();
export function wordGuess(secret, guess) {
  const s = [...normalizeArabicWord(secret)], g = [...normalizeArabicWord(guess)];
  if (s.length !== g.length) return { ok: false, error: `الكلمة ${s.length} أحرف` };
  const res = Array(s.length).fill("⬛"); const rest = {};
  s.forEach((ch, i) => { if (g[i] === ch) res[i] = "🟩"; else rest[ch] = (rest[ch] || 0) + 1; });
  g.forEach((ch, i) => { if (res[i] !== "🟩" && rest[ch]) { res[i] = "🟨"; rest[ch]--; } });
  return { ok: true, marks: res.join(""), won: res.every((m) => m === "🟩") };
}

/* ── رقم سري ── */
export function newNumberGame(max = 100, rng) { return { secret: 1 + Math.floor(rnd(rng)() * max), max, tries: 0 }; }
export function numberGuess(game, n) {
  n = Number(n); if (!Number.isInteger(n) || n < 1 || n > game.max) return { ok: false, error: `رقم بين 1 و${game.max}` };
  game.tries++;
  return { ok: true, hint: n === game.secret ? "🎯 أصبت!" : n < game.secret ? "⬆️ أكبر" : "⬇️ أصغر", won: n === game.secret, tries: game.tries };
}

/* ── كتابة سريعة ── */
export const TYPING_TEXTS = ["السيف لا يقطع إلا بيد تعرف متى تتوقف", "من جد وجد ومن زرع حصد", "الصبر مفتاح الفرج والعمل طريق النجاح", "العلم في الصغر كالنقش على الحجر"];
export function typingScore(target, typed, seconds) {
  const t = [...target], y = [...typed];
  const correct = t.filter((ch, i) => y[i] === ch).length;
  const accuracy = t.length ? Math.round((correct / t.length) * 100) : 0;
  const wpm = seconds > 0 ? Math.round((correct / 5) / (seconds / 60)) : 0;
  return { accuracy, wpm, points: Math.round(wpm * accuracy / 10) };
}

/* ── حجر ورقة مقص موسّع (RPSLS) ── */
export const RPSLS = { حجر: ["مقص", "سحلية"], ورقة: ["حجر", "سبوك"], مقص: ["ورقة", "سحلية"], سحلية: ["ورقة", "سبوك"], سبوك: ["حجر", "مقص"] };
export function rpsls(player, bot) {
  if (!RPSLS[player] || !RPSLS[bot]) return { ok: false, error: "اختر: حجر/ورقة/مقص/سحلية/سبوك" };
  return { ok: true, result: player === bot ? "draw" : RPSLS[player].includes(bot) ? "win" : "lose" };
}

/* ── مينسويبر ── */
export function newMines(rows = 8, cols = 8, mines = 10, rng) {
  const cells = shuffle([...Array(rows * cols).keys()], rng).slice(0, mines);
  const grid = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => ({ mine: cells.includes(r * cols + c), open: false, flag: false, n: 0 })));
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++)
    grid[r][c].n = neighbors(r, c, rows, cols).filter(([x, y]) => grid[x][y].mine).length;
  return { grid, rows, cols, mines, opened: 0, over: false, won: false };
}
const neighbors = (r, c, rows, cols) => [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]].map(([a,b]) => [r+a, c+b]).filter(([x,y]) => x>=0&&y>=0&&x<rows&&y<cols);
export function minesOpen(game, r, c) {
  const cell = game.grid[r]?.[c];
  if (!cell || game.over || cell.open || cell.flag) return { ok: false };
  if (cell.mine) { game.over = true; return { ok: true, boom: true }; }
  const stack = [[r, c]];
  while (stack.length) {
    const [x, y] = stack.pop(); const cur = game.grid[x][y];
    if (cur.open || cur.mine) continue;
    cur.open = true; game.opened++;
    if (!cur.n) stack.push(...neighbors(x, y, game.rows, game.cols));
  }
  game.won = game.opened === game.rows * game.cols - game.mines;
  if (game.won) game.over = true;
  return { ok: true, boom: false, won: game.won };
}

/* ── ثعبان (منطق خطوة) ── */
export function newSnake(size = 12, rng) {
  const g = { size, snake: [[6, 6], [6, 5], [6, 4]], dir: [0, 1], food: null, score: 0, over: false };
  placeFood(g, rng); return g;
}
function placeFood(g, rng) {
  const taken = new Set(g.snake.map(([r, c]) => r * g.size + c));
  const free = [...Array(g.size * g.size).keys()].filter((i) => !taken.has(i));
  const pick = free[Math.floor(rnd(rng)() * free.length)];
  g.food = [Math.floor(pick / g.size), pick % g.size];
}
export function snakeStep(g, dir, rng) {
  if (g.over) return g;
  const dirs = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] };
  const d = dirs[dir];
  if (d && !(d[0] === -g.dir[0] && d[1] === -g.dir[1])) g.dir = d;
  const head = [g.snake[0][0] + g.dir[0], g.snake[0][1] + g.dir[1]];
  if (head[0] < 0 || head[1] < 0 || head[0] >= g.size || head[1] >= g.size ||
      g.snake.some(([r, c]) => r === head[0] && c === head[1])) { g.over = true; return g; }
  g.snake.unshift(head);
  if (head[0] === g.food[0] && head[1] === g.food[1]) { g.score += 10; placeFood(g, rng); } else g.snake.pop();
  return g;
}

/* ── تتريس مصغّر (منطق) ── */
export const TETROMINOES = { I: [[1,1,1,1]], O: [[1,1],[1,1]], T: [[0,1,0],[1,1,1]], S: [[0,1,1],[1,1,0]], Z: [[1,1,0],[0,1,1]], J: [[1,0,0],[1,1,1]], L: [[0,0,1],[1,1,1]] };
export const rotatePiece = (p) => p[0].map((_, i) => p.map((row) => row[i]).reverse());
export function tetrisCollides(board, piece, x, y) {
  return piece.some((row, r) => row.some((v, c) => v && (y + r >= board.length || x + c < 0 || x + c >= board[0].length || board[y + r]?.[x + c])));
}
export function tetrisLock(board, piece, x, y) {
  piece.forEach((row, r) => row.forEach((v, c) => { if (v && board[y + r]) board[y + r][x + c] = 1; }));
  let cleared = 0;
  for (let r = board.length - 1; r >= 0; r--) if (board[r].every(Boolean)) { board.splice(r, 1); board.unshift(Array(board[0].length).fill(0)); cleared++; r++; }
  return cleared;
}

/* ── داما (Checkers مبسطة بقواعد الأسر الإجباري والأسر المتعدد) ── */
export function newCheckers() {
  const board = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2) board[r][c] = "b";
  for (let r = 5; r < 8; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2) board[r][c] = "w";
  return { board, turn: "w" };
}
const owner = (p) => (p ? p.toLowerCase() : null);
export function checkersMoves(game, onlyFrom = null) {
  const captures = [], quiet = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const p = game.board[r][c];
    if (owner(p) !== game.turn || (onlyFrom && (onlyFrom[0] !== r || onlyFrom[1] !== c))) continue;
    const king = p === p.toUpperCase();
    const dirs = king ? [[-1,-1],[-1,1],[1,-1],[1,1]] : game.turn === "w" ? [[-1,-1],[-1,1]] : [[1,-1],[1,1]];
    for (const [dr, dc] of dirs) {
      const r1 = r + dr, c1 = c + dc, r2 = r + 2 * dr, c2 = c + 2 * dc;
      if (game.board[r2]?.[c2] === null && owner(game.board[r1]?.[c1]) && owner(game.board[r1][c1]) !== game.turn)
        captures.push({ from: [r, c], to: [r2, c2], capture: [r1, c1] });
      else if (game.board[r1]?.[c1] === null) quiet.push({ from: [r, c], to: [r1, c1] });
    }
  }
  return captures.length ? captures : quiet; // الأسر إجباري
}
export function checkersPlay(game, from, to) {
  const move = checkersMoves(game).find((m) => m.from.join() === from.join() && m.to.join() === to.join());
  if (!move) return { ok: false, error: "نقلة غير قانونية (الأسر إجباري إن توفر)" };
  let p = game.board[from[0]][from[1]];
  game.board[from[0]][from[1]] = null;
  if (move.capture) game.board[move.capture[0]][move.capture[1]] = null;
  if ((p === "w" && to[0] === 0) || (p === "b" && to[0] === 7)) p = p.toUpperCase();
  game.board[to[0]][to[1]] = p;
  const again = move.capture && checkersMoves({ board: game.board, turn: game.turn }, to).some((m) => m.capture);
  if (!again) game.turn = game.turn === "w" ? "b" : "w";
  const enemy = game.board.flat().filter((x) => owner(x) === game.turn).length;
  return { ok: true, capture: Boolean(move.capture), mustContinue: again, winner: enemy === 0 || !checkersMoves(game).length ? (game.turn === "w" ? "b" : "w") : null };
}
