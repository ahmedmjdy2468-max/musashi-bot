import * as chess from "./chess-engine.js";

const $ = (selector) => document.querySelector(selector);
const boardEl = $("#board");
const ui = {
  setup: $(".setup-card"),
  modeButtons: [...document.querySelectorAll("[data-mode]")],
  levelButtons: [...document.querySelectorAll("[data-level]")],
  colorButtons: [...document.querySelectorAll("[data-color]")],
  difficultyGroup: $("#difficultyGroup"),
  colorGroup: $("#colorGroup"),
  start: $("#startGame"),
  status: $("#statusText"),
  statusIcon: $("#statusIcon"),
  thinking: $("#thinkingText"),
  moveList: $("#moveList"),
  moveCount: $("#moveCount"),
  opponentCard: $("#opponentCard"),
  selfCard: $("#selfCard"),
  opponentName: $("#opponentName"),
  selfName: $("#selfName"),
  opponentCaption: $("#opponentCaption"),
  selfCaption: $("#selfCaption"),
  opponentAvatar: $("#opponentAvatar"),
  selfAvatar: $("#selfAvatar"),
  opponentTurn: $("#opponentTurn"),
  selfTurn: $("#selfTurn"),
  opponentCaptured: $("#opponentCaptured"),
  selfCaptured: $("#selfCaptured"),
  undo: $("#undoButton"),
  flip: $("#flipButton"),
  copy: $("#copyButton"),
  newGame: $("#newGameButton"),
  sound: $("#soundToggle"),
  promotion: $("#promotionDialog"),
  toast: $("#toast"),
  wins: $("#winsStat"),
};

const GLYPH = { K: "♔", Q: "♕", R: "♖", B: "♗", N: "♘", P: "♙", k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
const PIECE_NAME = { K: "ملك", Q: "وزير", R: "قلعة", B: "فيل", N: "حصان", P: "بيدق", k: "ملك", q: "وزير", r: "قلعة", b: "فيل", n: "حصان", p: "بيدق" };
const CODE_TO_LETTER = { 1: "p", 2: "n", 3: "b", 4: "r", 5: "q", 6: "k" };
const LEVEL_NAME = { 1: "هادئ", 2: "متوازن", 3: "خبير" };
const STORAGE_KEY = "musashi-chess-standalone-v1";

const config = { mode: "bot", level: 2, playerColor: 0 };
let position = chess.newChessGame();
let started = false;
let gameOver = false;
let thinking = false;
let flipped = false;
let selected = null;
let lastMove = null;
let promoRequest = null;
let captureLog = [];
let captured = { white: [], black: [] };
let audioContext = null;
let toastTimer = 0;
let gameVersion = 0;
let soundEnabled = readPrefs().soundEnabled !== false;
let endRecorded = false;

function readPrefs() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") || {}; }
  catch { return {}; }
}

function savePrefs(patch) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readPrefs(), ...patch })); }
  catch { /* Private browsing or disabled storage: the game still works. */ }
}

function stats() {
  const value = readPrefs();
  return { wins: Number(value.wins) || 0, losses: Number(value.losses) || 0, draws: Number(value.draws) || 0 };
}

function toast(message) {
  ui.toast.textContent = message;
  ui.toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove("is-visible"), 2100);
}

function sound(kind = "move") {
  if (!soundEnabled) return;
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    audioContext ||= new Audio();
    if (audioContext.state === "suspended") audioContext.resume();
    const now = audioContext.currentTime;
    const patterns = {
      click: [[610, 0, .035, .018]],
      select: [[420, 0, .055, .026]],
      move: [[270, 0, .065, .043], [185, .018, .05, .012]],
      capture: [[320, 0, .07, .05], [205, .045, .1, .034]],
      check: [[520, 0, .09, .044], [390, .09, .12, .035]],
      win: [[392, 0, .13, .04], [494, .12, .15, .045], [587, .26, .24, .05]],
      lose: [[330, 0, .15, .035], [247, .14, .21, .03]],
      draw: [[392, 0, .14, .035], [330, .14, .19, .03]],
    };
    for (const [frequency, offset, duration, volume] of patterns[kind] || patterns.move) {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = kind === "click" || kind === "select" ? "sine" : "triangle";
      oscillator.frequency.setValueAtTime(frequency, now + offset);
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(90, frequency * .72), now + offset + duration);
      gain.gain.setValueAtTime(.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(volume, now + offset + .008);
      gain.gain.exponentialRampToValueAtTime(.0001, now + offset + duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(now + offset);
      oscillator.stop(now + offset + duration + .015);
    }
  } catch { /* Audio is an enhancement, never a requirement for play. */ }
}

function setSelectedButton(buttons, active) {
  for (const button of buttons) {
    const isActive = button === active;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  }
}

function squareName(file, rank) {
  return `${"abcdefgh"[file]}${rank}`;
}

function boardIndex(name) {
  return (8 - Number(name[1])) * 8 + name.charCodeAt(0) - 97;
}

function isWhitePiece(piece) {
  return Boolean(piece) && piece === piece.toUpperCase();
}

function kingSquare(board, color) {
  const king = color === 0 ? "K" : "k";
  const index = board.indexOf(king);
  return index < 0 ? null : squareName(index % 8, 8 - Math.floor(index / 8));
}

function collectCapture(mover, capturedCode) {
  if (!capturedCode) {
    captureLog.push(null);
    return;
  }
  const type = capturedCode & 7;
  const black = capturedCode >= 9;
  const letter = CODE_TO_LETTER[type];
  const piece = black ? letter : letter.toUpperCase();
  const by = mover === 0 ? "white" : "black";
  const record = { by, piece, glyph: GLYPH[piece] };
  captured[by].push(record);
  captureLog.push(record);
}

function undoCapture() {
  const record = captureLog.pop();
  if (!record) return;
  const index = captured[record.by].lastIndexOf(record);
  if (index >= 0) captured[record.by].splice(index, 1);
}

function capturedText(color) {
  return captured[color].map((piece) => piece.glyph).join("");
}

function renderPlayers(turn = position.turn) {
  const topColor = flipped ? 0 : 1;
  const bottomColor = 1 - topColor;
  const nameFor = (color) => {
    if (config.mode === "bot") return color === config.playerColor ? "أنت" : "الذكاء الاصطناعي";
    return color === 0 ? "الأبيض" : "الأسود";
  };
  const captionFor = (color) => {
    const side = color === 0 ? "قطع بيضاء" : "قطع سوداء";
    if (config.mode === "bot" && color !== config.playerColor) return `${side} · ${LEVEL_NAME[config.level]}`;
    if (config.mode === "local") return `${side} · على الجهاز نفسه`;
    return `${side} · جاهز للعب`;
  };
  ui.opponentName.textContent = nameFor(topColor);
  ui.selfName.textContent = nameFor(bottomColor);
  ui.opponentCaption.textContent = captionFor(topColor);
  ui.selfCaption.textContent = captionFor(bottomColor);
  ui.opponentAvatar.textContent = topColor === 0 ? "♔" : "♚";
  ui.selfAvatar.textContent = bottomColor === 0 ? "♔" : "♚";
  ui.opponentAvatar.className = `avatar ${topColor === 0 ? "avatar-light" : "avatar-dark"}`;
  ui.selfAvatar.className = `avatar ${bottomColor === 0 ? "avatar-light" : "avatar-dark"}`;
  ui.opponentCaptured.textContent = capturedText(topColor === 0 ? "white" : "black");
  ui.selfCaptured.textContent = capturedText(bottomColor === 0 ? "white" : "black");
  ui.opponentCard.classList.toggle("is-turn", started && !gameOver && turn === topColor);
  ui.selfCard.classList.toggle("is-turn", started && !gameOver && turn === bottomColor);
  ui.opponentTurn.setAttribute("aria-label", turn === topColor ? "دور هذا اللاعب" : "ليس دوره");
  ui.selfTurn.setAttribute("aria-label", turn === bottomColor ? "دور هذا اللاعب" : "ليس دوره");
}

function renderBoard() {
  const board = chess.chessBoard64(position);
  const status = chess.chessStatus(position);
  const checkedSquare = status.check ? kingSquare(board, position.turn) : null;
  const legal = started && !gameOver ? chess.chessMovesAlgebraic(position) : [];
  const legalFrom = new Map();
  for (const move of legal) {
    if (!legalFrom.has(move.from)) legalFrom.set(move.from, []);
    legalFrom.get(move.from).push(move);
  }
  const ranks = flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const files = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const fragment = document.createDocumentFragment();

  for (let row = 0; row < 8; row++) {
    for (let column = 0; column < 8; column++) {
      const file = files[column];
      const rank = ranks[row];
      const name = squareName(file, rank);
      const piece = board[boardIndex(name)];
      const square = document.createElement("button");
      square.type = "button";
      square.className = `square ${(file + rank) % 2 ? "dark" : "light"}`;
      square.dataset.square = name;
      square.setAttribute("role", "gridcell");
      const colorName = piece ? (isWhitePiece(piece) ? "أبيض" : "أسود") : "فارغ";
      square.setAttribute("aria-label", `${name}${piece ? `، ${PIECE_NAME[piece]} ${colorName}` : ""}`);
      if (selected?.from === name) square.classList.add("is-selected");
      if (lastMove && (lastMove.from === name || lastMove.to === name)) square.classList.add("is-last");
      if (checkedSquare === name) square.classList.add("is-checked");
      if (piece) {
        const pieceEl = document.createElement("span");
        pieceEl.className = `piece ${isWhitePiece(piece) ? "white-piece" : "black-piece"}`;
        pieceEl.textContent = GLYPH[piece];
        pieceEl.setAttribute("aria-hidden", "true");
        square.append(pieceEl);
      }
      if (selected) {
        const target = (legalFrom.get(selected.from) || []).find((move) => move.to === name);
        if (target) square.classList.add(target.capture ? "is-capture" : "is-possible");
      }
      if (column === 0) {
        const coordinate = document.createElement("span");
        coordinate.className = "coordinate rank";
        coordinate.textContent = String(rank);
        coordinate.setAttribute("aria-hidden", "true");
        square.append(coordinate);
      }
      if (row === 7) {
        const coordinate = document.createElement("span");
        coordinate.className = "coordinate file";
        coordinate.textContent = "abcdefgh"[file];
        coordinate.setAttribute("aria-hidden", "true");
        square.append(coordinate);
      }
      fragment.append(square);
    }
  }
  boardEl.replaceChildren(fragment);
}

function renderMoves() {
  const sans = position.sans;
  ui.moveCount.textContent = String(sans.length);
  ui.copy.disabled = !started || sans.length === 0;
  if (!sans.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = started ? "أول نقلة بانتظارك." : "ستظهر نقلاتك هنا بمجرد أن تبدأ.";
    ui.moveList.replaceChildren(empty);
    return;
  }
  const fragment = document.createDocumentFragment();
  for (let index = 0; index < sans.length; index += 2) {
    const row = document.createElement("div");
    row.className = "move-row";
    const no = document.createElement("span");
    no.className = "move-no";
    no.textContent = `${Math.floor(index / 2) + 1}.`;
    row.append(no);
    for (const ply of [index, index + 1]) {
      const move = document.createElement("span");
      move.className = `move-san${ply === sans.length - 1 ? " is-latest" : ""}`;
      move.textContent = sans[ply] || "—";
      row.append(move);
    }
    fragment.append(row);
  }
  ui.moveList.replaceChildren(fragment);
  ui.moveList.scrollTop = ui.moveList.scrollHeight;
}

function describeResult(status) {
  if (status.result === "draw") {
    const reason = {
      stalemate: "تعادل بالجمود",
      fifty: "تعادل بقاعدة الخمسين نقلة",
      threefold: "تعادل بتكرار الوضعية",
      material: "تعادل لعدم كفاية القطع",
    }[status.reason] || "انتهت المباراة بالتعادل";
    return { text: reason, icon: "½", outcome: "draw" };
  }
  const winner = status.result === "w" ? 0 : 1;
  if (config.mode === "bot") {
    return winner === config.playerColor
      ? { text: status.reason === "checkmate" ? "كش مات — فزت بالمباراة!" : "أحسنت، أنت الفائز!", icon: "♔", outcome: "win" }
      : { text: status.reason === "checkmate" ? "كش مات — فاز الذكاء الاصطناعي" : "فاز الذكاء الاصطناعي", icon: "♚", outcome: "loss" };
  }
  return { text: `كش مات — فاز ${winner === 0 ? "الأبيض" : "الأسود"}`, icon: winner === 0 ? "♔" : "♚", outcome: "win" };
}

function updateStatus() {
  const status = chess.chessStatus(position);
  if (!started) {
    ui.status.textContent = "ابدأ مباراة لتظهر هنا";
    ui.statusIcon.textContent = "♟";
    ui.thinking.textContent = "";
    return status;
  }
  if (status.over || gameOver) {
    const result = describeResult(status);
    ui.status.textContent = result.text;
    ui.statusIcon.textContent = result.icon;
    ui.thinking.textContent = "";
    return status;
  }
  const userToMove = config.mode === "local" || position.turn === config.playerColor;
  ui.status.textContent = `${userToMove ? (config.mode === "local" ? (position.turn === 0 ? "دور الأبيض" : "دور الأسود") : "دورك الآن") : "الخصم يفكر في نقلته"}${status.check ? " · كش!" : ""}`;
  ui.statusIcon.textContent = status.check ? "!" : (position.turn === 0 ? "♔" : "♚");
  ui.thinking.textContent = thinking ? "لحظة، الخصم يحسب خطواته…" : "";
  return status;
}

function publish(type, detail = {}) {
  const payload = { source: "musashi-chess", type: `musashi-chess:${type}`, detail };
  try { window.dispatchEvent(new CustomEvent(payload.type, { detail })); } catch {}
  try {
    if (window.parent !== window) window.parent.postMessage(payload, "*");
  } catch {}
}

function snapshot() {
  const status = chess.chessStatus(position);
  return {
    started,
    mode: config.mode,
    level: config.level,
    playerColor: config.playerColor === 0 ? "white" : "black",
    turn: position.turn === 0 ? "white" : "black",
    fen: chess.chessFen(position),
    moves: [...position.sans],
    lastMove: lastMove ? { ...lastMove } : null,
    over: gameOver || status.over,
    result: status.over ? status.result : null,
    reason: status.over ? status.reason : null,
  };
}

function recordEnd(status) {
  if (endRecorded) return;
  endRecorded = true;
  const result = describeResult(status);
  if (config.mode === "bot") {
    const current = stats();
    current[result.outcome === "win" ? "wins" : result.outcome === "loss" ? "losses" : "draws"] += 1;
    savePrefs(current);
    ui.wins.textContent = String(current.wins);
  }
  sound(result.outcome === "draw" ? "draw" : result.outcome === "loss" ? "lose" : "win");
  publish("game-over", snapshot());
}

function render() {
  const status = updateStatus();
  renderBoard();
  renderMoves();
  renderPlayers(position.turn);
  ui.undo.disabled = !started || thinking || gameOver || position.sans.length === 0;
  if (status.over && started) {
    gameOver = true;
    recordEnd(status);
  }
}

function isPlayersPiece(piece) {
  if (!piece) return false;
  return position.turn === 0 ? isWhitePiece(piece) : !isWhitePiece(piece);
}

function canHumanMove() {
  return started && !gameOver && !thinking && (config.mode === "local" || position.turn === config.playerColor);
}

function showPromotion(from, to, hits) {
  promoRequest = { from, to, choices: hits.filter((move) => move.promo).map((move) => move.promo) };
  ui.promotion.showModal();
  sound("click");
}

function doMove(from, to, promo = null, { fromBot = false } = {}) {
  if (!started || gameOver) return false;
  const mover = position.turn;
  const result = chess.chessPlayMove(position, { from, to, promo });
  if (!result.ok) {
    toast(result.error || "هذه النقلة غير قانونية.");
    return false;
  }
  lastMove = { from, to };
  collectCapture(mover, result.move.captured);
  selected = null;
  const sfx = result.status.check ? "check" : result.move.captured ? "capture" : "move";
  sound(sfx);
  render();
  publish("move", { ...snapshot(), san: result.san, move: { from, to, promo } });
  if (!gameOver && config.mode === "bot" && !fromBot && position.turn !== config.playerColor) void botTurn();
  return true;
}

async function botTurn() {
  if (!started || gameOver || thinking || config.mode !== "bot" || position.turn === config.playerColor) return;
  const version = gameVersion;
  thinking = true;
  render();
  await new Promise((resolve) => setTimeout(resolve, 70));
  if (version !== gameVersion) return;
  const move = chess.chessBestMove(position, config.level);
  thinking = false;
  if (!move || gameOver) {
    render();
    return;
  }
  doMove(move.from, move.to, move.promo, { fromBot: true });
}

function startNewGame(overrides = {}) {
  gameVersion += 1;
  if (overrides.mode) config.mode = overrides.mode === "local" ? "local" : "bot";
  if (overrides.level) config.level = Math.max(1, Math.min(3, Number(overrides.level) || 2));
  if (overrides.playerColor) config.playerColor = overrides.playerColor === "black" ? 1 : 0;
  setSelectedButton(ui.modeButtons, ui.modeButtons.find((button) => button.dataset.mode === config.mode));
  setSelectedButton(ui.levelButtons, ui.levelButtons.find((button) => Number(button.dataset.level) === config.level));
  setSelectedButton(ui.colorButtons, ui.colorButtons.find((button) => button.dataset.color === (config.playerColor === 0 ? "white" : "black")));
  ui.difficultyGroup.hidden = config.mode !== "bot";
  ui.colorGroup.hidden = config.mode !== "bot";
  started = true;
  gameOver = false;
  thinking = false;
  selected = null;
  position = chess.newChessGame();
  lastMove = null;
  captured = { white: [], black: [] };
  captureLog = [];
  endRecorded = false;
  flipped = config.mode === "bot" && config.playerColor === 1;
  ui.start.textContent = "ابدأ من جديد";
  render();
  publish("game-start", snapshot());
  sound("click");
  if (config.mode === "bot" && position.turn !== config.playerColor) void botTurn();
}

function undoMove() {
  if (!started || thinking || gameOver || !position.sans.length) return;
  let plies = 1;
  if (config.mode === "bot" && position.turn === config.playerColor && position.sans.length >= 2) plies = 2;
  for (let count = 0; count < plies && chess.chessUndo(position); count++) {
    undoCapture();
  }
  selected = null;
  lastMove = position.hist.length
    ? { from: chess.chessSquareName(position.hist[position.hist.length - 1].from), to: chess.chessSquareName(position.hist[position.hist.length - 1].to) }
    : null;
  gameOver = false;
  render();
  sound("click");
  if (config.mode === "bot" && position.turn !== config.playerColor) void botTurn();
}

function makePgn() {
  const sans = position.sans;
  const lines = [];
  for (let index = 0; index < sans.length; index += 2) {
    lines.push(`${Math.floor(index / 2) + 1}. ${sans[index]}${sans[index + 1] ? ` ${sans[index + 1]}` : ""}`);
  }
  const result = gameOver ? (chess.chessStatus(position).result === "draw" ? "1/2-1/2" : chess.chessStatus(position).result === "w" ? "1-0" : "0-1") : "*";
  return `[Event "شطرنج مستقل"]\n[Site "Local"]\n[Result "${result}"]\n\n${lines.join(" ")} ${result}`.trim();
}

async function copyMoves() {
  try {
    await navigator.clipboard.writeText(makePgn());
    toast("نُسخت نقلات المباراة.");
  } catch {
    toast("تعذر النسخ هنا. افتح اللعبة عبر خادم محلي آمن.");
  }
  sound("click");
}

function updateMode(mode) {
  config.mode = mode;
  setSelectedButton(ui.modeButtons, ui.modeButtons.find((button) => button.dataset.mode === mode));
  const againstBot = mode === "bot";
  ui.difficultyGroup.hidden = !againstBot;
  ui.colorGroup.hidden = !againstBot;
  sound("click");
}

for (const button of ui.modeButtons) button.addEventListener("click", () => updateMode(button.dataset.mode));
for (const button of ui.levelButtons) {
  button.addEventListener("click", () => {
    config.level = Number(button.dataset.level);
    setSelectedButton(ui.levelButtons, button);
    sound("click");
  });
}
for (const button of ui.colorButtons) {
  button.addEventListener("click", () => {
    config.playerColor = button.dataset.color === "black" ? 1 : 0;
    setSelectedButton(ui.colorButtons, button);
    sound("click");
  });
}

ui.start.addEventListener("click", () => startNewGame());
ui.newGame.addEventListener("click", () => {
  ui.setup.scrollIntoView({ behavior: "smooth", block: "center" });
  $("#setupTitle").textContent = started ? "اختَر إعدادات المباراة التالية" : "ابدأ مباراة جديدة";
  sound("click");
});
ui.undo.addEventListener("click", undoMove);
ui.flip.addEventListener("click", () => {
  flipped = !flipped;
  render();
  sound("click");
});
ui.copy.addEventListener("click", copyMoves);
ui.sound.setAttribute("aria-pressed", String(soundEnabled));
ui.sound.setAttribute("aria-label", soundEnabled ? "إيقاف الصوت" : "تشغيل الصوت");
ui.sound.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  ui.sound.setAttribute("aria-pressed", String(soundEnabled));
  ui.sound.setAttribute("aria-label", soundEnabled ? "إيقاف الصوت" : "تشغيل الصوت");
  savePrefs({ soundEnabled });
  if (soundEnabled) sound("click");
  toast(soundEnabled ? "الصوت يعمل." : "تم إيقاف الصوت.");
});

boardEl.addEventListener("click", (event) => {
  const square = event.target.closest("[data-square]");
  if (!square) return;
  const name = square.dataset.square;
  if (!canHumanMove()) {
    if (!started) toast("ابدأ المباراة أولاً.");
    return;
  }
  const legal = chess.chessMovesAlgebraic(position);
  if (selected) {
    const hits = legal.filter((move) => move.from === selected.from && move.to === name);
    if (hits.length) {
      const from = selected.from;
      if (hits.some((move) => move.promo)) showPromotion(from, name, hits);
      else doMove(from, name);
      return;
    }
  }
  const piece = chess.chessBoard64(position)[boardIndex(name)];
  if (piece && isPlayersPiece(piece)) {
    selected = { from: name };
    sound("select");
  } else {
    selected = null;
    sound("click");
  }
  render();
});

ui.promotion.addEventListener("click", (event) => {
  const button = event.target.closest("[data-promo]");
  if (!button || !promoRequest) return;
  const { from, to, choices } = promoRequest;
  const promotion = button.dataset.promo;
  if (!choices.includes(promotion)) return;
  promoRequest = null;
  ui.promotion.close();
  doMove(from, to, promotion);
});
ui.promotion.addEventListener("close", () => { promoRequest = null; });

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && ui.promotion.open) {
    ui.promotion.close();
    promoRequest = null;
  }
});

ui.wins.textContent = String(stats().wins);
const onlineRoomLink = $("#onlineRoomLink");
if (onlineRoomLink) onlineRoomLink.href = `./online.html${location.search}`;
ui.sound.classList.toggle("is-muted", !soundEnabled);
render();

window.MusashiChess = Object.freeze({
  version: "1.0.0",
  newGame: startNewGame,
  makeMove: (move) => {
    if (!started) startNewGame();
    if (!move || !move.from || !move.to) return false;
    return doMove(String(move.from).toLowerCase(), String(move.to).toLowerCase(), move.promo || null);
  },
  undo: undoMove,
  flipBoard: () => { flipped = !flipped; render(); },
  setSound: (enabled) => {
    soundEnabled = Boolean(enabled);
    ui.sound.setAttribute("aria-pressed", String(soundEnabled));
    ui.sound.setAttribute("aria-label", soundEnabled ? "إيقاف الصوت" : "تشغيل الصوت");
    savePrefs({ soundEnabled });
  },
  getState: snapshot,
  on: (eventName, callback) => {
    if (typeof callback !== "function") return () => {};
    const event = `musashi-chess:${eventName}`;
    window.addEventListener(event, callback);
    return () => window.removeEventListener(event, callback);
  },
});

publish("ready", { version: "1.0.0" });
