/**
 * ♟️ MUSASHI BOT · core/chessEngine.js
 * محرك شطرنج كامل مدمج — بدون أي اعتماديات خارجية:
 * - تمثيل اللوح 0x88 مع توليد حركات قانوني كامل: التبييت (القل الصغير/الكبير)،
 *   الأخذ بالتمرير، ترقية البيدق (وزير/قلعة/فيل/حصان)، منع الحركات التي تكشف الملك.
 * - كشف: كش، كش مات، تعادل بالجمود، القاعدة الخمسينية، التكرار الثلاثي،
 *   وعدم كفاية المواد.
 * - ترميز SAN للنقلات مع التمييز و+/#.
 * - ذكاء اصطناعي: Minimax مع تقليم ألفا-بيتا + ترتيب نقلات + جولة هدوء
 *   + جداول مواقع القطع + تعميق تدريجي بسقف زمني.
 * - يُقدَّم نفس الملف للمتصفح عبر /ui/chess-engine.js (ESM بدون أي import).
 */

export const CHESS_WHITE = 0;
export const CHESS_BLACK = 1;

const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;

const FLAG_CAPTURE = 1;
const FLAG_BIG_PAWN = 2;
const FLAG_EP = 4;
const FLAG_CASTLE_K = 8;
const FLAG_CASTLE_Q = 16;
const FLAG_PROMO = 32;

const KNIGHT_OFFSETS = [33, 31, 18, 14, -33, -31, -18, -14];
const BISHOP_OFFSETS = [15, 17, -15, -17];
const ROOK_OFFSETS = [1, -1, 16, -16];
const KING_OFFSETS = [1, -1, 16, -16, 15, 17, -15, -17];

const PIECE_CHARS = { 1: "P", 2: "N", 3: "B", 4: "R", 5: "Q", 6: "K" };
const CHAR_TYPES = { p: PAWN, n: KNIGHT, b: BISHOP, r: ROOK, q: QUEEN, k: KING };
const PROMO_CHARS = { q: QUEEN, r: ROOK, b: BISHOP, n: KNIGHT };
const PROMO_LETTERS = { 5: "q", 4: "r", 3: "b", 2: "n" };

const MATE_SCORE = 100000;
const NODE_CAP = 400000;

function onBoard(sq) {
  return sq >= 0 && sq < 128 && !(sq & 0x88);
}

function pieceType(p) {
  return p & 7;
}

function pieceColor(p) {
  return p >= 9 ? CHESS_BLACK : CHESS_WHITE;
}

function fileOf(sq) {
  return sq & 7;
}

function rankOf(sq) {
  return sq >> 4;
}

export function chessSquareName(sq) {
  return String.fromCharCode(97 + fileOf(sq)) + String(rankOf(sq) + 1);
}

export function chessParseSquare(name) {
  if (typeof name === "number") return onBoard(name) ? name : -1;
  const s = String(name || "").trim().toLowerCase();
  if (!/^[a-h][1-8]$/.test(s)) return -1;
  return (Number(s[1]) - 1) * 16 + (s.charCodeAt(0) - 97);
}

function buildKey(board, turn, castling, ep) {
  let key = turn === CHESS_WHITE ? "w" : "b";
  key += castling.toString(36);
  key += ep >= 0 ? chessSquareName(ep) : "-";
  for (let r = 7; r >= 0; r--) {
    for (let f = 0; f < 8; f++) {
      const p = board[r * 16 + f];
      if (!p) { key += "."; continue; }
      key += pieceColor(p) === CHESS_WHITE ? PIECE_CHARS[pieceType(p)] : PIECE_CHARS[pieceType(p)].toLowerCase();
    }
  }
  return key;
}

export function newChessGame() {
  const state = {
    board: new Array(128).fill(0),
    turn: CHESS_WHITE,
    castling: 0b1111,
    ep: -1,
    half: 0,
    full: 1,
    keys: [],
    hist: [],
    sans: [],
  };
  const back = ["r", "n", "b", "q", "k", "b", "n", "r"];
  for (let f = 0; f < 8; f++) {
    state.board[f] = CHAR_TYPES[back[f]];
    state.board[16 + f] = PAWN;
    state.board[96 + f] = PAWN | 8;
    state.board[112 + f] = CHAR_TYPES[back[f]] | 8;
  }
  state.keys.push(buildKey(state.board, state.turn, state.castling, state.ep));
  return state;
}

export function chessFen(state) {
  let out = "";
  for (let r = 7; r >= 0; r--) {
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = state.board[r * 16 + f];
      if (!p) { empty++; continue; }
      if (empty) { out += empty; empty = 0; }
      const ch = PIECE_CHARS[pieceType(p)];
      out += pieceColor(p) === CHESS_WHITE ? ch : ch.toLowerCase();
    }
    if (empty) out += empty;
    if (r) out += "/";
  }
  out += state.turn === CHESS_WHITE ? " w " : " b ";
  let c = "";
  if (state.castling & 1) c += "K";
  if (state.castling & 2) c += "Q";
  if (state.castling & 4) c += "k";
  if (state.castling & 8) c += "q";
  out += (c || "-") + " ";
  out += (state.ep >= 0 ? chessSquareName(state.ep) : "-") + " ";
  out += state.half + " " + state.full;
  return out;
}

export function chessFromFen(fen) {
  const parts = String(fen || "").trim().split(/\s+/);
  if (parts.length < 2) return null;
  const state = {
    board: new Array(128).fill(0),
    turn: parts[1] === "b" ? CHESS_BLACK : CHESS_WHITE,
    castling: 0,
    ep: -1,
    half: Number(parts[4]) || 0,
    full: Number(parts[5]) || 1,
    keys: [],
    hist: [],
    sans: [],
  };
  const rows = parts[0].split("/");
  if (rows.length !== 8) return null;
  for (let i = 0; i < 8; i++) {
    const r = 7 - i;
    let f = 0;
    for (const ch of rows[i]) {
      if (/[1-8]/.test(ch)) { f += Number(ch); continue; }
      const type = CHAR_TYPES[ch.toLowerCase()];
      if (!type || f > 7) return null;
      state.board[r * 16 + f] = ch === ch.toLowerCase() ? type | 8 : type;
      f++;
    }
    if (f !== 8) return null;
  }
  const wk = state.board.filter((p) => p === KING).length;
  const bk = state.board.filter((p) => p === (KING | 8)).length;
  if (wk !== 1 || bk !== 1) return null;
  for (let f = 0; f < 8; f++)
    if (pieceType(state.board[f]) === PAWN || pieceType(state.board[112 + f]) === PAWN) return null;
  const c = parts[2] || "-";
  if (c.includes("K")) state.castling |= 1;
  if (c.includes("Q")) state.castling |= 2;
  if (c.includes("k")) state.castling |= 4;
  if (c.includes("q")) state.castling |= 8;
  if (parts[3] && parts[3] !== "-") state.ep = chessParseSquare(parts[3]);
  // ملكان متجاوران وضع مستحيل يُرفض؛ وأسر الملك ممنوع في توليد النقلات
  // أصلًا حتى لو كان FEN المستورَد يضع ملك الخصم في كش.
  const wkSq = kingSquare(state, CHESS_WHITE), bkSq = kingSquare(state, CHESS_BLACK);
  if (Math.abs(fileOf(wkSq) - fileOf(bkSq)) <= 1 && Math.abs(rankOf(wkSq) - rankOf(bkSq)) <= 1) return null;
  // أسر بالتجاوز صالح فقط إن كان البيدق الضحية موجودًا فعلًا في مربعه
  // ومربعا التجاوز والمنشأ فارغين والرتبة صحيحة — غير ذلك يُلغى التجاوز
  // (FEN مستورَد خاطئ كان يسمح بأسر وزير/قطعة ليست بيدقًا بالتجاوز).
  if (state.ep >= 0) {
    const epRank = state.turn === CHESS_WHITE ? 5 : 2;
    const victimSq = state.ep + (state.turn === CHESS_WHITE ? -16 : 16);
    const originSq = state.ep + (state.turn === CHESS_WHITE ? 16 : -16);
    const victim = state.turn === CHESS_WHITE ? PAWN | 8 : PAWN;
    if (rankOf(state.ep) !== epRank || state.board[state.ep] || state.board[originSq]
      || state.board[victimSq] !== victim) state.ep = -1;
  }
  if (!Number.isFinite(state.half) || state.half < 0) state.half = 0;
  if (!Number.isFinite(state.full) || state.full < 1) state.full = 1;
  state.keys.push(buildKey(state.board, state.turn, state.castling, state.ep));
  return state;
}

function isAttacked(state, sq, byColor) {
  const board = state.board;
  const pawnStep = byColor === CHESS_WHITE ? -16 : 16;
  for (const side of [1, -1]) {
    const from = sq + pawnStep + side;
    if (onBoard(from) && board[from] === (byColor === CHESS_WHITE ? PAWN : PAWN | 8)) return true;
  }
  const knightCode = byColor === CHESS_WHITE ? KNIGHT : KNIGHT | 8;
  for (const off of KNIGHT_OFFSETS) {
    const t = sq + off;
    if (onBoard(t) && board[t] === knightCode) return true;
  }
  const kingCode = byColor === CHESS_WHITE ? KING : KING | 8;
  for (const off of KING_OFFSETS) {
    const t = sq + off;
    if (onBoard(t) && board[t] === kingCode) return true;
  }
  const rq = byColor === CHESS_WHITE ? [ROOK, QUEEN] : [ROOK | 8, QUEEN | 8];
  for (const off of ROOK_OFFSETS) {
    let t = sq + off;
    while (onBoard(t)) {
      const p = board[t];
      if (p) { if (rq.includes(p)) return true; break; }
      t += off;
    }
  }
  const bq = byColor === CHESS_WHITE ? [BISHOP, QUEEN] : [BISHOP | 8, QUEEN | 8];
  for (const off of BISHOP_OFFSETS) {
    let t = sq + off;
    while (onBoard(t)) {
      const p = board[t];
      if (p) { if (bq.includes(p)) return true; break; }
      t += off;
    }
  }
  return false;
}

function kingSquare(state, color) {
  const code = color === CHESS_WHITE ? KING : KING | 8;
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    if (state.board[sq] === code) return sq;
  }
  return -1;
}

export function chessInCheck(state, color = state.turn) {
  const ks = kingSquare(state, color);
  return ks >= 0 ? isAttacked(state, ks, 1 - color) : false;
}

function pushPawnMoves(state, from, moves) {
  const board = state.board;
  const color = pieceColor(board[from]);
  const dir = color === CHESS_WHITE ? 16 : -16;
  const startRank = color === CHESS_WHITE ? 1 : 6;
  const promoRank = color === CHESS_WHITE ? 7 : 0;
  const one = from + dir;
  if (onBoard(one) && !board[one]) {
    if (rankOf(one) === promoRank) {
      for (const t of [QUEEN, ROOK, BISHOP, KNIGHT]) {
        moves.push({ from, to: one, piece: board[from], captured: 0, promotion: t, flags: FLAG_PROMO });
      }
    } else {
      moves.push({ from, to: one, piece: board[from], captured: 0, promotion: 0, flags: 0 });
      const two = from + dir * 2;
      if (rankOf(from) === startRank && onBoard(two) && !board[two]) {
        moves.push({ from, to: two, piece: board[from], captured: 0, promotion: 0, flags: FLAG_BIG_PAWN });
      }
    }
  }
  for (const side of [dir - 1, dir + 1]) {
    const t = from + side;
    if (!onBoard(t)) continue;
    const target = board[t];
    if (target && pieceColor(target) !== color && pieceType(target) !== KING) {
      if (rankOf(t) === promoRank) {
        for (const p of [QUEEN, ROOK, BISHOP, KNIGHT]) {
          moves.push({ from, to: t, piece: board[from], captured: target, promotion: p, flags: FLAG_CAPTURE | FLAG_PROMO });
        }
      } else {
        moves.push({ from, to: t, piece: board[from], captured: target, promotion: 0, flags: FLAG_CAPTURE });
      }
    } else if (!target && t === state.ep && board[t - dir] === (color === CHESS_WHITE ? PAWN | 8 : PAWN)) {
      const victimSq = t - dir;
      moves.push({ from, to: t, piece: board[from], captured: board[victimSq], promotion: 0, flags: FLAG_CAPTURE | FLAG_EP });
    }
  }
}

function pushPieceMoves(state, from, offsets, sliding, moves) {
  const board = state.board;
  const p = board[from];
  const color = pieceColor(p);
  for (const off of offsets) {
    let t = from + off;
    while (onBoard(t)) {
      const target = board[t];
      if (!target) {
        moves.push({ from, to: t, piece: p, captured: 0, promotion: 0, flags: 0 });
        if (!sliding) break;
      } else {
        if (pieceColor(target) !== color && pieceType(target) !== KING) {
          moves.push({ from, to: t, piece: p, captured: target, promotion: 0, flags: FLAG_CAPTURE });
        }
        break;
      }
      if (!sliding) break;
      t += off;
    }
  }
}

function pushCastles(state, color, moves) {
  const board = state.board;
  if (color === CHESS_WHITE) {
    if ((state.castling & 3) && board[4] === KING && !isAttacked(state, 4, CHESS_BLACK)) {
      if ((state.castling & 1) && !board[5] && !board[6] && board[7] === ROOK
        && !isAttacked(state, 5, CHESS_BLACK) && !isAttacked(state, 6, CHESS_BLACK)) {
        moves.push({ from: 4, to: 6, piece: board[4], captured: 0, promotion: 0, flags: FLAG_CASTLE_K });
      }
      if ((state.castling & 2) && !board[3] && !board[2] && !board[1] && board[0] === ROOK
        && !isAttacked(state, 3, CHESS_BLACK) && !isAttacked(state, 2, CHESS_BLACK)) {
        moves.push({ from: 4, to: 2, piece: board[4], captured: 0, promotion: 0, flags: FLAG_CASTLE_Q });
      }
    }
  } else {
    if ((state.castling & 12) && board[116] === (KING | 8) && !isAttacked(state, 116, CHESS_WHITE)) {
      if ((state.castling & 4) && !board[117] && !board[118] && board[119] === (ROOK | 8)
        && !isAttacked(state, 117, CHESS_WHITE) && !isAttacked(state, 118, CHESS_WHITE)) {
        moves.push({ from: 116, to: 118, piece: board[116], captured: 0, promotion: 0, flags: FLAG_CASTLE_K });
      }
      if ((state.castling & 8) && !board[115] && !board[114] && !board[113] && board[112] === (ROOK | 8)
        && !isAttacked(state, 115, CHESS_WHITE) && !isAttacked(state, 114, CHESS_WHITE)) {
        moves.push({ from: 116, to: 114, piece: board[116], captured: 0, promotion: 0, flags: FLAG_CASTLE_Q });
      }
    }
  }
}

function pseudoMoves(state, color = state.turn) {
  const moves = [];
  const board = state.board;
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = board[sq];
    if (!p || pieceColor(p) !== color) continue;
    const type = pieceType(p);
    if (type === PAWN) pushPawnMoves(state, sq, moves);
    else if (type === KNIGHT) pushPieceMoves(state, sq, KNIGHT_OFFSETS, false, moves);
    else if (type === BISHOP) pushPieceMoves(state, sq, BISHOP_OFFSETS, true, moves);
    else if (type === ROOK) pushPieceMoves(state, sq, ROOK_OFFSETS, true, moves);
    else if (type === QUEEN) pushPieceMoves(state, sq, KING_OFFSETS, true, moves);
    else if (type === KING) pushPieceMoves(state, sq, KING_OFFSETS, false, moves);
  }
  pushCastles(state, color, moves);
  return moves;
}

function updateCastlingRights(state, move) {
  if (move.from === 4 || move.to === 4) state.castling &= ~3;
  if (move.from === 116 || move.to === 116) state.castling &= ~12;
  if (move.from === 7 || move.to === 7) state.castling &= ~1;
  if (move.from === 0 || move.to === 0) state.castling &= ~2;
  if (move.from === 119 || move.to === 119) state.castling &= ~4;
  if (move.from === 112 || move.to === 112) state.castling &= ~8;
}

function make(state, move, silent = false) {
  const board = state.board;
  const undo = {
    move,
    castling: state.castling,
    ep: state.ep,
    half: state.half,
    full: state.full,
    keyed: !silent,
  };
  state.hist.push(undo);
  const color = pieceColor(move.piece);
  board[move.from] = 0;
  board[move.to] = move.promotion
    ? (color === CHESS_WHITE ? move.promotion : move.promotion | 8)
    : move.piece;
  if (move.flags & FLAG_EP) {
    const victim = move.to + (color === CHESS_WHITE ? -16 : 16);
    board[victim] = 0;
  }
  if (move.flags & FLAG_CASTLE_K) {
    if (color === CHESS_WHITE) { board[7] = 0; board[5] = ROOK; }
    else { board[119] = 0; board[117] = ROOK | 8; }
  }
  if (move.flags & FLAG_CASTLE_Q) {
    if (color === CHESS_WHITE) { board[0] = 0; board[3] = ROOK; }
    else { board[112] = 0; board[115] = ROOK | 8; }
  }
  state.ep = (move.flags & FLAG_BIG_PAWN)
    ? (move.from + move.to) / 2
    : -1;
  if ((move.flags & FLAG_CAPTURE) || pieceType(move.piece) === PAWN) state.half = 0;
  else state.half++;
  if (color === CHESS_BLACK) state.full++;
  state.turn = 1 - color;
  updateCastlingRights(state, move);
  if (undo.keyed) state.keys.push(buildKey(board, state.turn, state.castling, state.ep));
  return undo;
}

function unmake(state) {
  const undo = state.hist.pop();
  if (!undo) return null;
  if (undo.keyed) state.keys.pop();
  const move = undo.move;
  const board = state.board;
  const color = pieceColor(move.piece);
  board[move.from] = move.piece;
  board[move.to] = 0;
  if (move.flags & FLAG_EP) {
    const victim = move.to + (color === CHESS_WHITE ? -16 : 16);
    board[victim] = move.captured;
  } else if (move.captured) {
    board[move.to] = move.captured;
  }
  if (move.flags & FLAG_CASTLE_K) {
    if (color === CHESS_WHITE) { board[5] = 0; board[7] = ROOK; }
    else { board[117] = 0; board[119] = ROOK | 8; }
  }
  if (move.flags & FLAG_CASTLE_Q) {
    if (color === CHESS_WHITE) { board[3] = 0; board[0] = ROOK; }
    else { board[115] = 0; board[112] = ROOK | 8; }
  }
  state.castling = undo.castling;
  state.ep = undo.ep;
  state.half = undo.half;
  state.full = undo.full;
  state.turn = color;
  return move;
}

function legalFromPseudo(state, pseudo) {
  const legal = [];
  const mover = state.turn;
  for (const m of pseudo) {
    make(state, m, true);
    if (!chessInCheck(state, mover)) legal.push(m);
    unmake(state);
  }
  return legal;
}

export function chessLegalMoves(state) {
  return legalFromPseudo(state, pseudoMoves(state, state.turn));
}

function sameMove(a, b) {
  return a.from === b.from && a.to === b.to && a.promotion === b.promotion;
}

function sanFor(state, move, legal) {
  if (move.flags & FLAG_CASTLE_K) return "O-O";
  if (move.flags & FLAG_CASTLE_Q) return "O-O-O";
  const type = pieceType(move.piece);
  let san = "";
  if (type === PAWN) {
    if (move.flags & FLAG_CAPTURE) san += chessSquareName(move.from)[0] + "x";
    san += chessSquareName(move.to);
    if (move.promotion) san += "=" + PIECE_CHARS[move.promotion];
  } else {
    san += PIECE_CHARS[type];
    const rivals = legal.filter((m) =>
      pieceType(m.piece) === type && m.to === move.to && m.from !== move.from);
    if (rivals.length) {
      const sameFile = rivals.some((m) => fileOf(m.from) === fileOf(move.from));
      const sameRank = rivals.some((m) => rankOf(m.from) === rankOf(move.from));
      if (!sameFile) san += chessSquareName(move.from)[0];
      else if (!sameRank) san += chessSquareName(move.from)[1];
      else san += chessSquareName(move.from);
    }
    if (move.flags & FLAG_CAPTURE) san += "x";
    san += chessSquareName(move.to);
  }
  return san;
}

function insufficientMaterial(state) {
  let whiteMinors = 0, blackMinors = 0;
  let whiteBishopSq = -1, blackBishopSq = -1;
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = state.board[sq];
    if (!p) continue;
    const type = pieceType(p);
    if (type === KING) continue;
    if (type === PAWN || type === ROOK || type === QUEEN) return false;
    if (pieceColor(p) === CHESS_WHITE) {
      whiteMinors++;
      if (type === BISHOP) whiteBishopSq = sq;
    } else {
      blackMinors++;
      if (type === BISHOP) blackBishopSq = sq;
    }
  }
  if (whiteMinors > 1 || blackMinors > 1) return false;
  if (whiteMinors === 1 && blackMinors === 1) {
    // تعادل فقط فيل ضد فيل على لون مربعات واحد؛ حصان ضد حصان/فيل
    // يمكن أن ينتهي بمات فلا يُعلن تعادلًا (كان يُعلن خطأً).
    if (whiteBishopSq < 0 || blackBishopSq < 0) return false;
    const light = (sq) => ((rankOf(sq) + fileOf(sq)) & 1) === 1;
    return light(whiteBishopSq) === light(blackBishopSq);
  }
  return true;
}

export function chessStatus(state) {
  const legal = chessLegalMoves(state);
  const check = chessInCheck(state, state.turn);
  if (!legal.length) {
    return check
      ? { over: true, result: state.turn === CHESS_WHITE ? "b" : "w", reason: "checkmate", check: true }
      : { over: true, result: "draw", reason: "stalemate", check: false };
  }
  if (state.half >= 100) return { over: true, result: "draw", reason: "fifty", check };
  const key = state.keys[state.keys.length - 1];
  let seen = 0;
  for (const k of state.keys) if (k === key) seen++;
  if (seen >= 3) return { over: true, result: "draw", reason: "threefold", check };
  if (insufficientMaterial(state)) return { over: true, result: "draw", reason: "material", check };
  return { over: false, result: null, reason: null, check };
}

/**
 * تنفيذ نقلة على الحالة مع كل التحقق.
 * move = { from, to, promo } — from/to بإحداثيات جبرية ("e2") أو رقم 0x88،
 * promo بأحد q/r/b/n (يُفترض وزير إن غاب مع ترقية).
 */
export function chessPlayMove(state, move = {}) {
  const from = typeof move.from === "number" ? move.from : chessParseSquare(move.from);
  const to = typeof move.to === "number" ? move.to : chessParseSquare(move.to);
  if (!onBoard(from) || !onBoard(to)) return { ok: false, error: "مربع غير صالح." };
  const legal = chessLegalMoves(state);
  const promoType = move.promo ? PROMO_CHARS[String(move.promo).toLowerCase()] : null;
  if (move.promo && !promoType) return { ok: false, error: "قطعة ترقية غير معروفة." };
  let chosen = legal.find((m) => m.from === from && m.to === to && (!m.promotion || m.promotion === (promoType || QUEEN)));
  if (!chosen) {
    if (legal.some((m) => m.from === from && m.to === to)) return { ok: false, error: "حدّد قطعة الترقية." };
    return { ok: false, error: "نقلة غير قانونية." };
  }
  let san = sanFor(state, chosen, legal);
  make(state, chosen);
  const status = chessStatus(state);
  if (status.reason === "checkmate") san += "#";
  else if (status.check) san += "+";
  state.sans.push(san);
  return { ok: true, san, move: chosen, status };
}

export function chessUndo(state) {
  const m = unmake(state);
  if (m) state.sans.pop();
  return m != null;
}

/** لوح مبسّط 64 خانة (من الرتبة 8 إلى 1) بأحرف — أبيض كبير، أسود صغير. */
export function chessBoard64(state) {
  const out = [];
  for (let r = 7; r >= 0; r--) {
    for (let f = 0; f < 8; f++) {
      const p = state.board[r * 16 + f];
      if (!p) { out.push(""); continue; }
      const ch = PIECE_CHARS[pieceType(p)];
      out.push(pieceColor(p) === CHESS_WHITE ? ch : ch.toLowerCase());
    }
  }
  return out;
}

/** قائمة النقلات القانونية بإحداثيات جبرية (لكل ترقية نقلة مستقلة). */
export function chessMovesAlgebraic(state) {
  return chessLegalMoves(state).map((m) => ({
    from: chessSquareName(m.from),
    to: chessSquareName(m.to),
    promo: m.promotion ? PROMO_LETTERS[m.promotion] : null,
    capture: Boolean(m.flags & FLAG_CAPTURE),
    castle: Boolean(m.flags & (FLAG_CASTLE_K | FLAG_CASTLE_Q)),
  }));
}

export function chessPerft(state, depth) {
  if (depth === 0) return 1;
  let nodes = 0;
  for (const m of chessLegalMoves(state)) {
    make(state, m, true);
    nodes += chessPerft(state, depth - 1);
    unmake(state);
  }
  return nodes;
}

/* ─────────── الذكاء الاصطناعي ─────────── */

const VALUES = [0, 100, 320, 330, 500, 900, 20000];

const PST = {
  [PAWN]: [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  [KNIGHT]: [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  [BISHOP]: [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20,
  ],
  [ROOK]: [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0,
  ],
  [QUEEN]: [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20,
  ],
  [KING]: [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20,
  ],
};

/** تقييم بالسنتابيدق من منظور الأبيض (لشريط التقييم والتحليل). */
export function chessEvaluate(state) {
  const v = evaluate(state);
  return state.turn === CHESS_WHITE ? v : -v;
}
function evaluate(state) {
  let score = 0;
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = state.board[sq];
    if (!p) continue;
    const type = pieceType(p);
    const r = rankOf(sq);
    const f = fileOf(sq);
    if (pieceColor(p) === CHESS_WHITE) score += VALUES[type] + PST[type][(7 - r) * 8 + f];
    else score -= VALUES[type] + PST[type][r * 8 + f];
  }
  return state.turn === CHESS_WHITE ? score : -score;
}

function moveOrderScore(m) {
  let s = 0;
  if (m.captured) s += 10 * VALUES[pieceType(m.captured)] - VALUES[pieceType(m.piece)];
  if (m.promotion) s += VALUES[m.promotion];
  if (m.flags & (FLAG_CASTLE_K | FLAG_CASTLE_Q)) s += 30;
  return s;
}

function ordered(moves) {
  return moves.map((m) => [moveOrderScore(m), m]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
}

function quiesce(state, alpha, beta, depth, counter) {
  counter.n++;
  if ((counter.n & 2047) === 0 && Date.now() > counter.deadline) throw counter.timeout;
  const inCheck = chessInCheck(state, state.turn);
  if (!inCheck) {
    const stand = evaluate(state);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
  }
  if (depth <= 0 || counter.n > NODE_CAP) return inCheck ? evaluate(state) : alpha;
  const legal = chessLegalMoves(state);
  if (!legal.length) return inCheck ? -MATE_SCORE : 0;
  const captures = inCheck ? legal : legal.filter((m) => m.flags & FLAG_CAPTURE);
  for (const m of ordered(captures)) {
    make(state, m, true);
    let score;
    try { score = -quiesce(state, -beta, -alpha, depth - 1, counter); } finally { unmake(state); }
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function negamax(state, depth, alpha, beta, ply, counter) {
  counter.n++;
  if ((counter.n & 2047) === 0 && Date.now() > counter.deadline) throw counter.timeout;
  if (state.half >= 100) return 0;
  if (depth <= 0) return quiesce(state, alpha, beta, 4, counter);
  const moves = chessLegalMoves(state);
  if (!moves.length) {
    return chessInCheck(state, state.turn) ? -MATE_SCORE + ply : 0;
  }
  if (counter.n > NODE_CAP) return evaluate(state);
  for (const m of ordered(moves)) {
    make(state, m, true);
    let score;
    try { score = -negamax(state, depth - 1, -beta, -alpha, ply + 1, counter); } finally { unmake(state); }
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

/**
 * أفضل نقلة للجهة التي عليها الدور.
 * level: 1 سهل · 2 متوسط · 3 قوي. يعيد { from, to, promo } أو null عند عدم وجود نقلات.
 */
export function chessBestMove(state, level = 2, { budgetMs = 1400, now = Date.now() } = {}) {
  const moves = chessLegalMoves(state);
  if (!moves.length) return null;
  const lvl = Math.max(1, Math.min(10, Number(level) || 2));
  const maxDepth = lvl <= 2 ? 1 : lvl <= 4 ? 2 : lvl <= 6 ? 3 : lvl <= 8 ? 4 : 5;
  const counter = { n: 0, deadline: now + budgetMs, timeout: new Error("chess-search-timeout") };
  let best = moves[0];
  const deadline = now + budgetMs;
  for (let depth = 1; depth <= maxDepth; depth++) {
   try {
    let alpha = -Infinity;
    let localBest = null;
    let completed = true;
    for (const m of ordered(moves)) {
      make(state, m, true);
      let score;
      try { score = -negamax(state, depth - 1, -Infinity, -alpha, 1, counter); } finally { unmake(state); }
      if (counter.n > NODE_CAP || Date.now() > deadline) { completed = false; break; }
      if (score > alpha) { alpha = score; localBest = m; }
    }
    if (completed && localBest) best = localBest;
    if (!completed || counter.n > NODE_CAP || Date.now() > deadline) break;
   } catch (e) { if (e !== counter.timeout) throw e; break; }
  }
  const blunderRate = [0, .55, .4, .28, .18, .1, .05, .02, 0, 0, 0][lvl];
  if (Math.random() < blunderRate) {
    const quiet = moves.filter((m) => !m.captured);
    const pool = quiet.length ? quiet : moves;
    return algebraicOf(pool[Math.floor(Math.random() * pool.length)]);
  }
  return algebraicOf(best);
}

function algebraicOf(m) {
  return {
    from: chessSquareName(m.from),
    to: chessSquareName(m.to),
    promo: m.promotion ? PROMO_LETTERS[m.promotion] : null,
  };
}

/** تنفيذ نقلة بصيغة SAN (لاستيراد PGN والتحليل). يعيد {ok,san,status} أو خطأ. */
export function chessPlaySan(state, san) {
  const target = String(san || "").replace(/[+#?!]+$/, "").trim();
  if (!target) return { ok: false, error: "نقلة فارغة." };
  const legal = chessLegalMoves(state);
  for (const m of legal) {
    if (sanFor(state, m, legal) === target) {
      return chessPlayMove(state, { from: m.from, to: m.to, promo: m.promotion ? PROMO_LETTERS[m.promotion] : null });
    }
  }
  return { ok: false, error: `نقلة SAN غير قانونية: ${san}` };
}
