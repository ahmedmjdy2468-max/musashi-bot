/**
 * شطرنج موساشي الموحّد — صفحة واحدة لكل الأوضاع (محرك/غرفة/لغز/محلي).
 * التصميم الأساس أخضر/كريمي (غرفة Art). لا مباراة تبدأ عند الدخول:
 * شاشة اختيار وضع أولًا، والبدء بزر صريح فقط (أو إنشاء/انضمام غرفة).
 * المحرك: /ui/chess-engine.js (core/chessEngine) · إضافات: /ui/chess-legend.js
 * الغرف/الملف: /api/rooms · /api/chess/profile · /api/chess/result
 */
import * as E from "/ui/chess-engine.js";
import { PUZZLES, detectOpening, analyzeGame, toPgn, parsePgn, evalToWinPct } from "/ui/chess-legend.js";
import {
  squareOrder, coordLabels, TIME_CONTROLS, tcById, formatClock, LocalClock,
  THEMES, engineElo, LEVEL_LABEL, eloUpdate, initialUiState,
  createPuzzleSession, expectedPuzzleMove, judgePuzzleMove, advancePuzzleOpponent,
  puzzleHint, puzzleUndoPlies, settlePuzzleRating, nextPuzzle, puzzlePlayerMoves,
} from "./chess-ui-core.js";

const $ = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search);
const TOKEN = qs.get("t") || "";
const MY_NAME = (qs.get("n") || "أنت").slice(0, 24);
const PREVIEW = qs.get("preview") || "";
/* قطع SVG أصلية مرسومة للمشروع (إلهام ستونتون عام فقط — لا أصول من أي موقع).
   جسم ممتلئ + خطوط تفصيل + ظل أرضي خفيف لعمق ثلاثي. */
const PIECE_ART = {
  P: '<circle class="b" cx="50" cy="26" r="12.5"/><path class="h" d="M42 19a10 10 0 0 1 6-4"/><path class="b" d="M35 42c4 3 9 4.5 15 4.5S61 45 65 42l2.5 8H32.5z"/><path class="b" d="M39 50c-.5 8-2.5 14-6 20h34c-3.5-6-5.5-12-6-20z"/><path class="b" d="M28 70h44l2.5 7h-49z"/><path class="b" d="M24 77h52l3 12H21z"/><path class="d" d="M30 83h40"/>',
  R: '<path class="b" d="M26 13h13v9h7v-9h8v9h7v-9h13v21H26z"/><path class="d" d="M26 27h48"/><path class="b" d="M31 34h38l-2.5 8h-33z"/><path class="b" d="M36 42h28l3 28H33z"/><path class="d" d="M43 48v16M57 48v16"/><path class="b" d="M28 70h44l2.5 7h-49z"/><path class="b" d="M24 77h52l3 12H21z"/><path class="d" d="M30 83h40"/>',
  N: '<path class="b" d="M56 9l-4 9-15 11c-8 6-13 11-14.5 16-.8 3 1 5.5 4.5 5.5l10-1-2 8c-.8 4-1 8-.5 12.5h38c-.5-18-4.5-33-12-45l3.5-13z"/><path class="d" d="M60 17c7 10 10.5 22 11 36"/><path class="d" d="M52 20c-6 5-12 10-17 16"/><circle class="a" cx="43" cy="31" r="3.1"/><circle class="a" cx="29" cy="46" r="2.2"/><path class="d" d="M28 51c4 1 8 .5 11-1.5"/><path class="b" d="M24 70h52l2.5 7h-57z"/><path class="b" d="M21 77h58l3 12H18z"/><path class="d" d="M27 83h46"/>',
  B: '<circle class="b" cx="50" cy="12" r="5.5"/><path class="b" d="M50 19c11 9 17 20 16.5 33-.2 4-2 6-5 6h-23c-3 0-4.8-2-5-6C33 39 39 28 50 19z"/><path class="d thick" d="M41 49 59 31"/><path class="h" d="M42 27c-3 4-5 8-6 13"/><path class="b" d="M32 58h36l-3 8H35z"/><path class="b" d="M38 66h24l4 4H34z"/><path class="b" d="M27 70h46l2.5 7h-51z"/><path class="b" d="M23 77h54l3 12H20z"/><path class="d" d="M29 83h42"/>',
  Q: '<circle class="b" cx="21" cy="27" r="5"/><circle class="b" cx="35.5" cy="18" r="5.4"/><circle class="b" cx="50" cy="14.5" r="5.8"/><circle class="b" cx="64.5" cy="18" r="5.4"/><circle class="b" cx="79" cy="27" r="5"/><path class="b" d="M21 32l9 12 6-18 7 15 7-19 7 19 7-15 6 18 9-12-4 26H25z"/><path class="d" d="M31 51c6-3 12-4.5 19-4.5S63 48 69 51"/><circle class="a" cx="50" cy="53" r="2.6"/><path class="b" d="M31 58h38l4 12H27z"/><path class="b" d="M26 70h48l2.5 7h-53z"/><path class="b" d="M22 77h56l3 12H19z"/><path class="d" d="M28 83h44"/>',
  K: '<path class="b" d="M46.5 5h7v7.5H61v7h-7.5V27h-7v-7.5H39v-7h7.5z"/><path class="b" d="M29 42c2-9 9-14 21-14s19 5 21 14l1.5 16h-45z"/><path class="d" d="M37 35c4 5 8 7.5 13 7.5S59 40 63 35"/><path class="d" d="M33 50c5-3 11-4.5 17-4.5S62 47 67 50"/><path class="b" d="M31 58h38l4 12H27z"/><path class="b" d="M26 70h48l2.5 7h-53z"/><path class="b" d="M22 77h56l3 12H19z"/><path class="d" d="M28 83h44"/>',
};
function pieceSvg(piece, cls = "") {
  const art = PIECE_ART[String(piece || "").toUpperCase()];
  if (!art) return "";
  const side = piece === String(piece).toUpperCase() ? "w" : "b";
  return `<svg class="piece-svg ${side} ${cls}" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><ellipse class="sh" cx="50" cy="91" rx="27" ry="5"/>${art}</svg>`;
}
const REASON_AR = {
  checkmate: "كش مات", stalemate: "جمود", fifty: "قاعدة الخمسين نقلة", threefold: "تكرار ثلاثي",
  material: "مواد غير كافية", timeout: "انتهى الوقت", resignation: "استسلام", agreement: "تعادل بالاتفاق",
};
const init = initialUiState(location.search);

const S = {
  mode: init.mode === "menu" ? null : init.mode,
  gameStarted: false, flipped: false, selected: null, lastMove: null,
  arrows: [], arrowMode: false, arrowFrom: null, premove: null, dragFrom: null, suppressClick: false,
  sound: localStorage.getItem("musashi-chess-sound") !== "off",
  theme: THEMES[localStorage.getItem("musashi-chess-theme")] ? localStorage.getItem("musashi-chess-theme") : "green",
  level: 4, color: "white", tcId: "rapid10",
  local: null, room: null, promoResolve: null, outcomeKey: "",
};
let ratings = { bullet: 800, blitz: 800, rapid: 800, classical: 800, puzzle: 800, games: {} };
try {
  const old = JSON.parse(localStorage.getItem("musashi-chess-ratings-v2") || localStorage.getItem("musashi-chess-ratings") || "{}");
  ratings = { ...ratings, ...old, games: old.games || {} };
} catch {}
const saveRatings = () => { try { localStorage.setItem("musashi-chess-ratings-v2", JSON.stringify(ratings)); } catch {} renderEloChip(); };
/* آخر ألغاز لُعبت (محفوظة) — التالي عشوائي من بقية البنك بلا تكرار قريب */
let recentPuzzleIds = [];
try { recentPuzzleIds = JSON.parse(localStorage.getItem("musashi-chess-recent-puzzles") || "[]").filter((x) => typeof x === "string"); } catch {}
function pickPuzzle(currentId = null) {
  const p = nextPuzzle(PUZZLES, currentId, Math.random, recentPuzzleIds);
  if (p) {
    recentPuzzleIds = [p.id, ...recentPuzzleIds.filter((id) => id !== p.id)].slice(0, 12);
    try { localStorage.setItem("musashi-chess-recent-puzzles", JSON.stringify(recentPuzzleIds)); } catch {}
  }
  return p;
}
function renderEloChip() { $("eloChipVal").textContent = S.mode === "puzzle" ? ratings.puzzle : ratings[tcById(S.tcId).cat] || 800; }

let toastTimer = 0;
function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}

/* ── أصوات أصلية مولّدة (WebAudio) ── */
let audioCtx = null;
function tone(freq, dur = 0.07, type = "sine", gain = 0.05, when = 0) {
  if (!S.sound) return;
  try {
    audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
    const t0 = audioCtx.currentTime + when;
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(audioCtx.destination); o.start(t0); o.stop(t0 + dur);
  } catch {}
}
const sfx = {
  move: () => tone(220, 0.06, "triangle", 0.06),
  capture: () => { tone(160, 0.09, "square", 0.04); tone(320, 0.06, "triangle", 0.05, 0.03); },
  check: () => { tone(660, 0.1, "sine", 0.06); tone(880, 0.12, "sine", 0.05, 0.08); },
  castle: () => { tone(262, 0.07, "triangle", 0.05); tone(392, 0.09, "triangle", 0.05, 0.07); },
  promote: () => [523, 659, 784].forEach((f, i) => tone(f, 0.1, "sine", 0.05, i * 0.07)),
  illegal: () => tone(140, 0.12, "sawtooth", 0.03),
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.14, "sine", 0.055, i * 0.1)),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, 0.16, "sine", 0.05, i * 0.12)),
  draw: () => { tone(440, 0.12); tone(440, 0.12, "sine", 0.05, 0.14); },
  chat: () => tone(990, 0.05, "sine", 0.03),
};
function moveSfx(played, status) {
  if (status?.reason === "checkmate") return;
  if (status?.check) return sfx.check();
  const san = played?.san || "";
  if (san.startsWith("O-O")) return sfx.castle();
  if (san.includes("=")) return sfx.promote();
  if (san.includes("x")) return sfx.capture();
  sfx.move();
}

/* ── ثيم ── */
function applyTheme(id) {
  S.theme = THEMES[id] ? id : "green";
  document.documentElement.style.setProperty("--board-light", THEMES[S.theme].light);
  document.documentElement.style.setProperty("--board-dark", THEMES[S.theme].dark);
  try { localStorage.setItem("musashi-chess-theme", S.theme); } catch {}
  for (const sel of [$("themeSelect"), $("themeSelectGame")]) if (sel) sel.value = S.theme;
}
for (const sel of [$("themeSelect"), $("themeSelectGame")]) {
  for (const [id, t] of Object.entries(THEMES)) {
    const o = document.createElement("option"); o.value = id; o.textContent = t.label; sel.append(o);
  }
  sel.addEventListener("change", () => applyTheme(sel.value));
}
applyTheme(S.theme);
$("soundBtn").setAttribute("aria-pressed", String(S.sound));
$("soundBtn").addEventListener("click", () => {
  S.sound = !S.sound;
  try { localStorage.setItem("musashi-chess-sound", S.sound ? "on" : "off"); } catch {}
  $("soundBtn").setAttribute("aria-pressed", String(S.sound));
  if (S.sound) sfx.move();
});

/* ── شاشات ── */
function showScreen(name) {
  $("homeScreen").hidden = name !== "home";
  $("gameScreen").hidden = name !== "game";
  window.scrollTo({ top: 0 });
}
function showSetup(mode) {
  S.mode = mode;
  const titles = { engine: "ضد المحرك", room: "غرفة مع صديق", puzzle: "لغز تكتيكي", local: "لاعبان على الجهاز" };
  $("setupTitle").textContent = titles[mode] || "إعداد المباراة";
  $("setupPanel").hidden = false;
  $("levelBlock").hidden = mode !== "engine";
  $("colorBlock").hidden = mode !== "engine";
  $("tcBlock").hidden = mode === "puzzle";
  $("roomBlock").hidden = mode !== "room";
  $("startBtn").hidden = mode === "room";
  $("startBtn").textContent = mode === "puzzle" ? "ابدأ اللغز" : "ابدأ المباراة";
  $("setupNote").textContent = mode === "room"
    ? "الساعة تُختار عند إنشاء الغرفة وتسري على اللاعبين."
    : mode === "puzzle" ? `تصنيف ألغازك: ${ratings.puzzle} · كل لغز كش مات قسري — الخطأ الأول يحسم التقييم، والتلميح بنصف نقطة.`
    : "قوانين كاملة: تبييت، أخذ بالتجاوز، ترقية، كش مات وجمود.";
  renderEloChip();
  $("setupPanel").scrollIntoView({ behavior: "smooth", block: "nearest" });
}
document.querySelectorAll(".mode-card").forEach((b) => b.addEventListener("click", () => showSetup(b.dataset.mode)));
$("setupBack").addEventListener("click", () => { $("setupPanel").hidden = true; S.mode = null; });
$("brandHome").addEventListener("click", exitToHome);
$("exitGameBtn").addEventListener("click", exitToHome);
function exitToHome() {
  stopRoomStream();
  S.gameStarted = false; S.local = null; S.room = null; S.selected = null; S.arrows = [];
  hideOutcome();
  showScreen("home");
}

/* إعدادات: مستوى/لون/ساعة */
function renderLevel() {
  $("levelLabel").textContent = `مستوى ${S.level} · ${LEVEL_LABEL[S.level]} (~${engineElo(S.level)})`;
}
$("levelRange").addEventListener("input", (e) => { S.level = Number(e.target.value); renderLevel(); });
renderLevel();
document.querySelectorAll("[data-color]").forEach((b) => b.addEventListener("click", () => {
  S.color = b.dataset.color;
  document.querySelectorAll("[data-color]").forEach((x) => {
    x.classList.toggle("is-active", x === b); x.setAttribute("aria-pressed", String(x === b));
  });
}));
const CAT_AR = { bullet: "رصاصة", blitz: "خاطف", rapid: "سريع", classical: "كلاسيك" };
for (const tc of TIME_CONTROLS) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "tc-btn" + (tc.id === S.tcId ? " is-active" : "");
  b.dataset.tc = tc.id;
  b.innerHTML = "";
  b.append(document.createTextNode(tc.label));
  const small = document.createElement("small"); small.textContent = CAT_AR[tc.cat]; b.append(small);
  b.addEventListener("click", () => {
    S.tcId = tc.id;
    document.querySelectorAll(".tc-btn").forEach((x) => x.classList.toggle("is-active", x === b));
    renderEloChip();
  });
  $("tcGrid").append(b);
}
renderEloChip();
if (init.roomCode) $("roomCodeInput").value = init.roomCode;
if (S.mode) showSetup(S.mode); // وضع مقترح من رابط قديم — إعداد فقط، لا بدء

/* ── رسم الرقعة (dir=ltr دائمًا — الإحداثيات صحيحة مهما اتجاه الصفحة) ── */
function boardIndex(sq) { return (8 - Number(sq[1])) * 8 + "abcdefgh".indexOf(sq[0]); }
function capturedTrays(board) {
  const start = { P: 8, N: 2, B: 2, R: 2, Q: 1, p: 8, n: 2, b: 2, r: 2, q: 1 };
  const seen = {};
  for (const c of board) if (c && start[c] !== undefined) seen[c] = (seen[c] || 0) + 1;
  const byWhite = [], byBlack = [];
  for (const k of ["q", "r", "b", "n", "p"]) for (let i = 0; i < start[k] - (seen[k] || 0); i++) byWhite.push(k);
  for (const k of ["Q", "R", "B", "N", "P"]) for (let i = 0; i < start[k] - (seen[k] || 0); i++) byBlack.push(k);
  return { byWhite, byBlack };
}
function renderBoard({ board, legal = [], turn = 0, check = false }) {
  const el = $("board");
  el.replaceChildren();
  const legalFromSelected = S.selected ? legal.filter((m) => m.from === S.selected) : [];
  const kingSq = check ? (() => { const k = turn === 0 ? "K" : "k"; const i = board.indexOf(k);
    return i >= 0 ? `${"abcdefgh"[i % 8]}${8 - Math.floor(i / 8)}` : null; })() : null;
  for (const sq of squareOrder(S.flipped)) {
    const idx = boardIndex(sq);
    const piece = board[idx] || "";
    const file = idx % 8, rankIdx = Math.floor(idx / 8);
    const b = document.createElement("button");
    b.type = "button";
    b.className = `sq ${(file + rankIdx) % 2 === 0 ? "light" : "dark"}`;
    b.dataset.square = sq;
    b.setAttribute("role", "gridcell");
    b.setAttribute("aria-label", piece ? `${sq} ${piece}` : sq);
    if (S.selected === sq) b.classList.add("is-selected");
    if (S.lastMove && (S.lastMove.from === sq || S.lastMove.to === sq)) b.classList.add("is-last");
    if (S.premove && (S.premove.from === sq || S.premove.to === sq)) b.classList.add("is-premove");
    if (kingSq === sq) b.classList.add("is-check");
    const target = legalFromSelected.find((m) => m.to === sq);
    if (target) b.classList.add(target.capture || piece ? "is-capture" : "is-legal");
    const coords = coordLabels(sq, S.flipped);
    if (coords.rank) { const c = document.createElement("span"); c.className = "coord rank"; c.textContent = coords.rank; b.append(c); }
    if (coords.file) { const c = document.createElement("span"); c.className = "coord file"; c.textContent = coords.file; b.append(c); }
    if (piece) {
      const p = document.createElement("span");
      p.className = `piece ${piece === piece.toUpperCase() ? "w" : "b"}`;
      p.innerHTML = pieceSvg(piece);
      b.append(p);
    }
    b.addEventListener("click", () => {
      if (S.suppressClick) { S.suppressClick = false; return; }
      onSquare(sq);
    });
    b.addEventListener("pointerdown", (e) => {
      if (e.button === 0 && piece) S.dragFrom = sq;
    });
    b.addEventListener("pointerup", (e) => {
      if (e.button !== 0 || !S.dragFrom) return;
      const from = S.dragFrom; S.dragFrom = null;
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest?.(".sq")?.dataset?.square;
      if (target && target !== from) {
        S.suppressClick = true;
        S.selected = from;
        onSquare(target);
      }
    });
    b.addEventListener("contextmenu", (e) => e.preventDefault());
    b.addEventListener("pointerdown", (e) => { if (e.button === 2) S.arrowFrom = sq; });
    b.addEventListener("pointerup", (e) => {
      if (e.button === 2 && S.arrowFrom && S.arrowFrom !== sq) { toggleArrow(S.arrowFrom, sq); }
      if (e.button === 2) S.arrowFrom = null;
    });
    el.append(b);
  }
  drawArrows();
}
function sqCenter(sq) {
  const order = squareOrder(S.flipped);
  const i = order.indexOf(sq);
  return { x: (i % 8) * 100 + 50, y: Math.floor(i / 8) * 100 + 50 };
}
function toggleArrow(from, to) {
  const i = S.arrows.findIndex(([a, b]) => a === from && b === to);
  if (i >= 0) S.arrows.splice(i, 1); else S.arrows.push([from, to]);
  drawArrows();
}
function drawArrows() {
  const svg = $("arrows");
  const NS = "http://www.w3.org/2000/svg";
  svg.replaceChildren();
  const defs = document.createElementNS(NS, "defs");
  defs.innerHTML = `<marker id="ah" markerWidth="4" markerHeight="4" refX="2.4" refY="2" orient="auto"><path d="M0,0 L4,2 L0,4 z" fill="rgba(216,150,40,.9)"/></marker>`;
  svg.append(defs);
  for (const [a, b] of S.arrows) {
    const p = sqCenter(a), q = sqCenter(b);
    const line = document.createElementNS(NS, "line");
    line.setAttribute("x1", p.x); line.setAttribute("y1", p.y);
    line.setAttribute("x2", q.x); line.setAttribute("y2", q.y);
    line.setAttribute("stroke", "rgba(216,150,40,.85)"); line.setAttribute("stroke-width", "17");
    line.setAttribute("stroke-linecap", "round"); line.setAttribute("marker-end", "url(#ah)");
    svg.append(line);
  }
}
function renderMoves(sans) {
  const list = $("movesList");
  list.replaceChildren();
  $("moveCount").textContent = sans.length;
  if (!sans.length) { const p = document.createElement("p"); p.className = "empty"; p.textContent = "لا نقلات بعد."; list.append(p); return; }
  for (let i = 0; i < sans.length; i += 2) {
    const row = document.createElement("div"); row.className = "move-row";
    const no = document.createElement("span"); no.className = "no"; no.textContent = `${i / 2 + 1}.`;
    const w = document.createElement("span"); w.textContent = sans[i] || "";
    const bl = document.createElement("span"); bl.textContent = sans[i + 1] || "";
    if (i === sans.length - 1) w.className = "latest";
    if (i + 1 === sans.length - 1) bl.className = "latest";
    row.append(no, w, bl); list.append(row);
  }
  list.scrollTop = list.scrollHeight;
}
function renderEval(cp) {
  const pct = evalToWinPct(Math.max(-1500, Math.min(1500, cp || 0)));
  $("evalFill").style.height = `${S.flipped ? 100 - pct : pct}%`;
  $("evalNum").textContent = (cp >= 0 ? "+" : "") + (cp / 100).toFixed(1);
}
function setPlayerBars(top, bottom) {
  for (const [prefix, d] of [["top", top], ["bottom", bottom]]) {
    $(`${prefix}Name`).textContent = d.name;
    $(`${prefix}Sub`).textContent = d.sub || "";
    $(`${prefix}Avatar`).innerHTML = pieceSvg(d.dark ? "k" : "K", "avatar-piece");
    $(`${prefix}Avatar`).classList.toggle("dark-side", Boolean(d.dark));
    $(`${prefix}Captured`).innerHTML = (Array.isArray(d.captured) ? d.captured : []).map((c) => pieceSvg(c, "mini")).join("");
    $(`${prefix}Bar`).classList.toggle("is-turn", Boolean(d.turn));
  }
}
function setClocks(topMs, bottomMs, activeSide /* 'top'|'bottom'|null */) {
  for (const [prefix, ms] of [["top", topMs], ["bottom", bottomMs]]) {
    const el = $(`${prefix}Clock`);
    el.textContent = formatClock(ms);
    el.classList.toggle("active", activeSide === prefix);
    el.classList.toggle("low", Number.isFinite(ms) && ms < 20_000);
    el.classList.toggle("critical", Number.isFinite(ms) && ms < 10_000);
  }
}
function showOutcome(icon, title, detail) {
  $("outcomeIcon").textContent = icon;
  $("outcomeTitle").textContent = title;
  $("outcomeDetail").textContent = detail || "";
  $("outcome").hidden = false;
}
function hideOutcome() { $("outcome").hidden = true; $("outcomeNextBtn").hidden = true; S.outcomeKey = ""; }
$("outcomeClose").addEventListener("click", hideOutcome);

/* ترقية باختيار */
function askPromotion(color) {
  return new Promise((resolve) => {
    S.promoResolve = resolve;
    document.querySelectorAll("#promoRow button").forEach((b) => {
      b.innerHTML = pieceSvg(color === 0 ? b.dataset.promo.toUpperCase() : b.dataset.promo);
    });
    $("promoOverlay").hidden = false;
  });
}
document.querySelectorAll("#promoRow button").forEach((b) => b.addEventListener("click", () => {
  $("promoOverlay").hidden = true; S.promoResolve?.(b.dataset.promo); S.promoResolve = null;
}));
$("promoCancel").addEventListener("click", () => {
  $("promoOverlay").hidden = true; S.promoResolve?.(null); S.promoResolve = null;
});

/* ═══════════ لعب محلي: محرك / لغز / لاعبان / مستورَد ═══════════ */
function startLocal({ mode, state = null, startFen = null, puzzle = null, presetSans = [], puzzleCarry = null }) {
  stopRoomStream();
  const playerColor = mode === "engine"
    ? (S.color === "random" ? (Math.random() < 0.5 ? 0 : 1) : S.color === "black" ? 1 : 0)
    : puzzle ? (puzzle.fen.split(" ")[1] === "b" ? 1 : 0) : 0;
  // وضع اللغز يُبنى من puzzle.fen نفسه — لا من بداية مباراة (كان العطل: startFen
  // الفارغ يطغى فيظهر اللغز من وضع البداية). FEN غير صالح = لا بدء صامت خاطئ.
  const fen = startFen || (puzzle ? puzzle.fen : null);
  const initialState = state || (fen ? E.chessFromFen(fen) : E.newChessGame());
  if (!initialState) { toast("تعذر تحميل هذا الوضع — جرّب لغزًا آخر"); return false; }
  const clock = new LocalClock(mode === "puzzle" ? "unlimited" : S.tcId);
  clock.turn = initialState.turn;
  S.local = {
    mode, state: initialState,
    startFen: fen, puzzle,
    puzzleSession: puzzle ? createPuzzleSession(puzzle, puzzleCarry || {}) : null,
    clock,
    level: S.level, playerColor, over: false, thinking: false, rated: false,
    drawOfferBy: null, puzzleSolved: false,
  };
  if (presetSans.length) for (const san of presetSans) E.chessPlaySan(S.local.state, san);
  S.room = null; S.gameStarted = true; S.selected = null; S.arrows = []; S.premove = null;
  // جلسة لعب خادمية مربوطة بالمستوى: نتيجة البوت لا تُصنَّف بلا مباراة بدأت فعلًا
  S.local.sessionId = null;
  if (mode === "engine" && TOKEN && !PREVIEW && !presetSans.length) {
    const lvl = S.local.level;
    S.local.sessionPromise = fetch("/api/games/session", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: TOKEN, game: "chess", level: lvl }) })
      .then((r) => r.json()).then((d) => { if (S.local) S.local.sessionId = d?.ok ? d.sessionId : null; })
      .catch(() => {});
  }
  S.lastMove = null;
  S.flipped = playerColor === 1;
  $("chatPanel").hidden = true;
  $("roomChip").hidden = true;
  $("copyRoomBtn").hidden = true; $("reclaimBtn").hidden = true;
  $("drawBanner").hidden = true;
  $("analysisBox").hidden = true;
  $("gameTitle").textContent = mode === "engine" ? `ضد المحرك · مستوى ${S.level}`
    : mode === "puzzle" ? "لغز تكتيكي" : mode === "import" ? "موقف مستورَد" : "لاعبان على الجهاز";
  hideOutcome();
  showScreen("game");
  renderLocal();
  maybeEngineMove();
  return true;
}
$("startBtn").addEventListener("click", () => {
  if (S.mode === "puzzle") {
    startLocal({ mode: "puzzle", puzzle: pickPuzzle(S.local?.puzzle?.id || null) });
  } else if (S.mode === "engine" || S.mode === "local") {
    startLocal({ mode: S.mode });
  }
});
function humanTurn() {
  const L = S.local;
  if (!L || L.over) return false;
  if (L.mode === "local" || L.mode === "import") return true;
  if (L.mode === "puzzle") return !L.thinking && Boolean(expectedPuzzleMove(L.puzzle, L.puzzleSession));
  return L.state.turn === L.playerColor;
}
function localLegal() {
  const L = S.local;
  if (!L || L.over) return [];
  return E.chessMovesAlgebraic(L.state);
}
function renderLocal(statusText = null) {
  const L = S.local; if (!L) return;
  const st = E.chessStatus(L.state);
  const board = E.chessBoard64(L.state);
  renderBoard({ board, legal: humanTurn() || L.thinking ? localLegal() : [], turn: L.state.turn, check: st.check });
  renderMoves(L.state.sans);
  renderEval(st.reason === "checkmate" ? (st.result === "w" ? 1500 : -1500) : E.chessEvaluate(L.state));
  const trays = capturedTrays(board);
  const tc = tcById(S.tcId);
  const names = L.mode === "engine"
    ? { me: MY_NAME, meSub: `Elo ${ratings[tc.cat]}`, op: `المحرك · مستوى ${L.level}`, opSub: `~${engineElo(L.level)} · ${LEVEL_LABEL[L.level]}` }
    : L.mode === "puzzle"
      ? { me: MY_NAME, meSub: `ألغاز ${ratings.puzzle}`, op: L.puzzle.theme, opSub: `${L.puzzle.goal} · تصنيف ${L.puzzle.rating}` }
      : { me: "الأبيض", meSub: "", op: "الأسود", opSub: "" };
  const bottomIsWhite = !S.flipped;
  const side = (isWhite) => {
    const isMe = L.mode === "local" || L.mode === "import" ? isWhite : (isWhite ? 0 : 1) === L.playerColor;
    return {
      name: L.mode === "local" || L.mode === "import" ? (isWhite ? "الأبيض" : "الأسود") : isMe ? names.me : names.op,
      sub: isMe ? names.meSub : names.opSub,
      avatar: isWhite ? "♔" : "♚", dark: !isWhite,
      captured: isWhite ? trays.byWhite : trays.byBlack,
      turn: !L.over && L.state.turn === (isWhite ? 0 : 1),
    };
  };
  setPlayerBars(side(!bottomIsWhite), side(bottomIsWhite));
  drawLocalClocks();
  const opening = detectOpening(L.state.sans);
  $("openingLine").textContent = opening ? `الافتتاحية: ${opening.ar} (${opening.name})` : "";
  $("nextPuzzleBtn").hidden = L.mode !== "puzzle";
  if (statusText) { $("statusLine").textContent = statusText; }
  else if (!L.over) {
    $("statusLine").textContent = L.mode === "puzzle" ? puzzleStatusText(L)
      : L.thinking ? "المحرك يفكّر…"
      : `${L.state.turn === 0 ? "دور الأبيض ♔" : "دور الأسود ♚"}${st.check ? " — كش!" : ""}`;
  }
  $("undoBtn").disabled = L.mode === "puzzle"
    ? L.thinking || L.puzzleSession.step === 0
    : L.state.sans.length === 0;
  $("hintBtn").disabled = L.over || (L.mode === "puzzle" && !expectedPuzzleMove(L.puzzle, L.puzzleSession));
  renderEloChip();
}
function drawLocalClocks() {
  const L = S.local; if (!L) return;
  const [w, b] = L.clock.snapshot();
  const bottomIsWhite = !S.flipped;
  setClocks(bottomIsWhite ? b : w, bottomIsWhite ? w : b,
    L.over ? null : (L.state.turn === 0) === bottomIsWhite ? "bottom" : "top");
}
async function tryLocalMove(from, to) {
  const L = S.local;
  const options = localLegal().filter((m) => m.from === from && m.to === to);
  if (!options.length) return false;
  let promo = null;
  if (options.some((m) => m.promo)) {
    promo = await askPromotion(L.state.turn);
    if (!promo) { renderLocal(); return true; }
  }
  return playLocal({ from, to, promo });
}
function playLocal(move) {
  const L = S.local;
  const mover = L.state.turn;
  const played = E.chessPlayMove(L.state, move);
  if (!played.ok) { sfx.illegal(); toast(played.error || "نقلة غير قانونية"); return false; }
  S.lastMove = { from: move.from, to: move.to };
  S.selected = null; S.arrows = [];
  // اللغز: لا ضغط ساعة قبل الحكم — النقلة الخاطئة تُلغى فلا زيادة ولا تبديل دور
  const flagged = L.mode === "puzzle" ? null : L.clock.press();
  moveSfx(played, played.status);
  if (L.mode === "puzzle") return puzzleAfterMove(move, played);
  if (flagged !== null) return finishLocal(flagged === 0 ? "0-1" : "1-0", "timeout");
  if (played.status.over) {
    const r = played.status.result;
    return finishLocal(r === "draw" ? "1/2-1/2" : r === "w" ? "1-0" : "0-1", played.status.reason);
  }
  renderLocal();
  maybeEngineMove();
  return true;
}
function puzzleStatusText(L) {
  const ses = L.puzzleSession;
  const total = puzzlePlayerMoves(L.puzzle);
  const done = Math.min(total, Math.ceil(ses.step / 2));
  const side = L.playerColor === 0 ? "الأبيض" : "الأسود";
  if (L.thinking) return "أحسنت — الخصم يردّ…";
  return `${L.puzzle.goal} · ${side} يلعب · نقلتك ${Math.min(total, done + 1)} من ${total}`
    + (ses.mistakes ? ` · أخطاء ${ses.mistakes}` : "")
    + (ses.hintUsed ? " · استُخدم تلميح" : "");
}
/** حسم Elo اللغز مرة واحدة لكل محاولة — التراجع/إعادة الحل لا يمنح من جديد. */
function settlePuzzle(score) {
  const L = S.local;
  const res = settlePuzzleRating(L.puzzleSession,
    { rating: ratings.puzzle, games: ratings.games.puzzle || 0 }, L.puzzle.rating, score);
  if (res.applied) {
    ratings.puzzle = res.rating;
    ratings.games.puzzle = res.games;
    saveRatings();
  }
  return res;
}
function puzzleAfterMove(move, played) {
  const L = S.local;
  const uci = `${move.from}${move.to}${move.promo || ""}`;
  const verdict = judgePuzzleMove(L.puzzle, L.puzzleSession, uci);
  if (verdict.type !== "wrong") L.clock.press();
  if (verdict.type === "wrong") {
    E.chessUndo(L.state);
    S.lastMove = null;
    const res = verdict.firstMistake ? settlePuzzle(0) : null;
    renderLocal(res?.applied
      ? `ليست النقلة الحاسمة — حُسم تقييم اللغز (${res.delta} Elo) وأكمل للتعلم`
      : "ليست النقلة الحاسمة — جرّب مرة أخرى");
    sfx.illegal();
    return true;
  }
  if (verdict.type === "solved") {
    L.over = true; L.puzzleSolved = true; L.clock.stop();
    const res = settlePuzzle(verdict.score);
    const eloText = res.applied
      ? `${res.delta >= 0 ? "+" : ""}${res.delta} Elo ألغاز`
      : "التقييم حُسم سابقًا في هذه المحاولة";
    renderLocal(`🎉 كش مات! حللت «${L.puzzle.theme}» (${eloText}) — تصنيفك ${ratings.puzzle}`);
    showOutcome("♞", "لغز محلول!", `${L.puzzle.line.join(" ")} · ${L.puzzle.note}`);
    $("outcomeNextBtn").hidden = false;
    sfx.win();
    return true;
  }
  if (verdict.type === "correct") {
    L.thinking = true;
    renderLocal();
    schedulePuzzleOpponent(L);
    return true;
  }
  renderLocal();
  return true;
}
/** رد الخصم المكتوب في الحل — يُلعب تلقائيًا بعد مهلة قصيرة. */
function schedulePuzzleOpponent(L) {
  setTimeout(() => {
    if (S.local !== L || L.over || L.mode !== "puzzle") return;
    const reply = L.puzzle.solution[L.puzzleSession.step];
    if (!reply) { L.thinking = false; renderLocal(); return; }
    const played = E.chessPlayMove(L.state,
      { from: reply.slice(0, 2), to: reply.slice(2, 4), promo: reply[4] || null });
    L.thinking = false;
    if (!played.ok) { renderLocal("تعذر لعب رد الخصم — تراجع وحاول مجددًا"); return; }
    advancePuzzleOpponent(L.puzzle, L.puzzleSession);
    L.clock.press(); // رد الخصم نقلة كاملة: ضغط ساعة بعده فيعود الدور للاعب
    S.lastMove = { from: reply.slice(0, 2), to: reply.slice(2, 4) };
    moveSfx(played, played.status);
    renderLocal();
  }, 550);
}
function maybeEngineMove() {
  const L = S.local;
  if (!L || L.mode !== "engine" || L.over || L.state.turn === L.playerColor) return;
  L.thinking = true; renderLocal();
  setTimeout(() => {
    if (S.local !== L || L.over) return;
    const bm = E.chessBestMove(L.state, L.level, { budgetMs: L.level >= 8 ? 2200 : 1300 });
    L.thinking = false;
    if (!bm) { renderLocal(); return; }
    playLocal(bm);
    if (S.premove && !L.over) {
      const pre = S.premove; S.premove = null;
      if (localLegal().some((m) => m.from === pre.from && m.to === pre.to)) tryLocalMove(pre.from, pre.to);
      else renderLocal();
    }
  }, 320);
}
function finishLocal(result, reason) {
  const L = S.local;
  L.over = true; L.overReason = reason; L.clock.stop(); L.thinking = false;
  const reasonAr = REASON_AR[reason] || reason || "";
  let title, icon;
  if (result === "1/2-1/2") { title = "تعادل"; icon = "½"; sfx.draw(); }
  else if (L.mode === "engine") {
    const iWon = (result === "1-0") === (L.playerColor === 0);
    title = iWon ? "مبروك! فزت على المحرك" : "فاز المحرك هذه المرة";
    icon = iWon ? "♔" : "♞"; iWon ? sfx.win() : sfx.lose();
  } else { title = result === "1-0" ? "فاز الأبيض" : "فاز الأسود"; icon = "👑"; sfx.win(); }
  let eloLine = "";
  if (L.mode === "engine" && !L.rated) {
    L.rated = true;
    const cat = tcById(S.tcId).cat;
    const score = result === "1/2-1/2" ? 0.5 : (result === "1-0") === (L.playerColor === 0) ? 1 : 0;
    const before = ratings[cat];
    ratings[cat] = eloUpdate(ratings[cat], engineElo(L.level), score, ratings.games[cat] || 0);
    ratings.games[cat] = (ratings.games[cat] || 0) + 1; saveRatings();
    eloLine = ` · Elo ${cat}: ${before} ← ${ratings[cat]}`;
    postBotResult(score === 1 ? "win" : score === 0 ? "loss" : "draw", reason);
  }
  renderLocal(`${title}${reasonAr ? ` — ${reasonAr}` : ""}`);
  showOutcome(icon, title, `${reasonAr}${eloLine}`);
  return true;
}
async function postBotResult(result, reason) {
  if (!TOKEN || PREVIEW) return;
  try {
    try { await S.local.sessionPromise; } catch {}
    await fetch("/api/chess/result", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: TOKEN, result, level: S.local.level, moves: S.local.state.sans.length,
        sessionId: S.local.sessionId || "",
        reason: String(reason || ""), checkmate: reason === "checkmate" }),
    });
  } catch {}
}
/* ساعة محلية: فحص سقوط العلم */
setInterval(() => {
  const L = S.local;
  if (!L || L.over || !S.gameStarted) { if (S.room) drawRoomClocks(); return; }
  drawLocalClocks();
  const flagged = L.clock.flagged();
  if (flagged !== null) finishLocal(flagged === 0 ? "0-1" : "1-0", "timeout");
}, 200);

/* ── النقر على المربعات (محلي + غرفة) ── */
async function onSquare(sq) {
  if (S.arrowMode) {
    if (!S.arrowFrom) { S.arrowFrom = sq; toast(`سهم من ${sq} — اختر الهدف`); return; }
    if (S.arrowFrom !== sq) toggleArrow(S.arrowFrom, sq);
    S.arrowFrom = null; return;
  }
  if (S.room) return onRoomSquare(sq);
  const L = S.local; if (!L || L.over) return;
  const legal = localLegal();
  if (!humanTurn()) { // نقلة مسبقة أثناء تفكير المحرك
    if (!S.selected) {
      if (legal.some((m) => m.from === sq) || pieceAt(sq)) { S.selected = sq; renderLocal(); }
      return;
    }
    if (S.selected === sq) { S.selected = null; renderLocal(); return; }
    S.premove = { from: S.selected, to: sq }; S.selected = null; renderLocal();
    toast("نقلة مسبقة محفوظة");
    return;
  }
  if (!S.selected) {
    if (legal.some((m) => m.from === sq)) { S.selected = sq; S.arrows = []; renderLocal(); }
    return;
  }
  if (S.selected === sq) { S.selected = null; renderLocal(); return; }
  if (legal.some((m) => m.from === S.selected && m.to === sq)) {
    const from = S.selected; S.selected = null;
    await tryLocalMove(from, sq);
    return;
  }
  S.selected = legal.some((m) => m.from === sq) ? sq : null;
  renderLocal();
}
function pieceAt(sq) {
  if (S.room) return S.room.data?.state?.board?.[boardIndex(sq)] || "";
  if (S.local) return E.chessBoard64(S.local.state)[boardIndex(sq)] || "";
  return "";
}

/* ── أزرار المباراة ── */
$("moreBtn").addEventListener("click", () => {
  const sheet = $("moreSheet");
  sheet.hidden = !sheet.hidden;
  $("moreBtn").setAttribute("aria-expanded", String(!sheet.hidden));
});
$("flipBtn").addEventListener("click", () => {
  S.flipped = !S.flipped;
  if (S.room) renderRoom(); else renderLocal();
});
$("arrowBtn").addEventListener("click", () => {
  S.arrowMode = !S.arrowMode; S.arrowFrom = null;
  $("arrowBtn").setAttribute("aria-pressed", String(S.arrowMode));
  toast(S.arrowMode ? "وضع الأسهم: انقر مربع البداية ثم الهدف" : "أُوقف وضع الأسهم");
});
$("undoBtn").addEventListener("click", () => {
  const L = S.local;
  if (S.room) { toast("التراجع غير متاح في الغرف — اتفقا على مباراة جديدة"); return; }
  if (!L || L.thinking) return;
  if (L.mode === "puzzle") {
    const plies = puzzleUndoPlies(L.puzzleSession);
    if (!plies) { toast("لا نقلات للتراجع عنها"); return; }
    for (let i = 0; i < plies; i++) E.chessUndo(L.state);
    L.over = false; L.puzzleSolved = false; S.lastMove = null; S.selected = null; S.arrows = [];
    hideOutcome();
    if (L.puzzleSession.step % 2 === 1) { // تراجعنا لما قبل رد الخصم — يعيد الرد نفسه
      L.thinking = true; renderLocal(); schedulePuzzleOpponent(L);
    } else renderLocal();
    return;
  }
  const steps = L.mode === "engine" && L.state.sans.length >= 2 ? 2 : 1;
  for (let i = 0; i < steps; i++) E.chessUndo(L.state);
  L.over = false; L.rated = false; S.lastMove = null; S.selected = null; hideOutcome();
  // التراجع لا يعيد الساعة كاملة (كان يزيد الوقت كل تراجع): نحفظ المتبقي
  // كما هو ونستأنف من دور صاحب النقلة — إلا بعد سقوط علم فنبدأ ساعة جديدة.
  if (L.overReason === "timeout") L.clock = new LocalClock(S.tcId);
  else { L.clock.remaining = L.clock.snapshot(); }
  L.overReason = null;
  L.clock.turn = L.state.turn; L.clock.lastAt = Date.now();
  L.clock.running = Number.isFinite(L.clock.baseMs);
  renderLocal();
});
$("hintBtn").addEventListener("click", () => {
  const L = S.local;
  if (S.room) { toast("التلميح غير متاح ضد صديق"); return; }
  if (!L || L.over) return;
  if (L.mode === "puzzle") {
    const sol = puzzleHint(L.puzzle, L.puzzleSession);
    if (!sol) { toast("لا تلميح الآن — انتظر رد الخصم"); return; }
    S.arrows = [[sol.slice(0, 2), sol.slice(2, 4)]]; drawArrows();
    renderLocal();
    S.arrows = [[sol.slice(0, 2), sol.slice(2, 4)]]; drawArrows();
    toast(`تلميح نقلتك الحالية: ${sol.slice(0, 2)} ← ${sol.slice(2, 4)} (الحل بعدها بنصف نقطة)`);
    return;
  }
  const bm = E.chessBestMove(L.state, Math.max(6, L.level || 6), { budgetMs: 900 });
  if (bm) { S.arrows = [[bm.from, bm.to]]; drawArrows(); toast(`أفضل نقلة مقترحة: ${bm.from} → ${bm.to}`); }
});
$("resignBtn").addEventListener("click", () => {
  if (S.room) { if (confirm("هل تريد الاستسلام وإنهاء المباراة؟")) roomAction("resign"); return; }
  const L = S.local; if (!L || L.over) return;
  if (!confirm("هل تريد الاستسلام؟")) return;
  if (L.mode === "puzzle") {
    L.puzzleSession.revealed = true;
    const res = settlePuzzle(0);
    L.over = true; L.clock.stop();
    renderLocal(`الحل الكامل: ${L.puzzle.line.join(" ")} — ${L.puzzle.note}`
      + (res.applied ? ` (${res.delta} Elo)` : ""));
    showOutcome("♞", "انكشف الحل", `${L.puzzle.theme} · ${L.puzzle.line.join(" ")}`);
    $("outcomeNextBtn").hidden = false;
    return;
  }
  const loser = L.mode === "engine" ? L.playerColor : L.state.turn;
  finishLocal(loser === 0 ? "0-1" : "1-0", "resignation");
});
$("drawBtn").addEventListener("click", () => {
  if (S.room) { roomAction("offer-draw"); toast("أُرسل عرض التعادل"); return; }
  const L = S.local; if (!L || L.over) return;
  if (L.mode === "engine") {
    const cp = E.chessEvaluate(L.state) * (L.playerColor === 0 ? 1 : -1);
    if (cp >= -80) finishLocal("1/2-1/2", "agreement");
    else toast("المحرك يرفض التعادل — موقفه أفضل");
    return;
  }
  if (L.mode === "puzzle") { toast("لا تعادل في الألغاز"); return; }
  L.drawOfferBy = L.state.turn;
  $("drawBannerText").textContent = `${L.state.turn === 0 ? "الأبيض" : "الأسود"} يعرض التعادل`;
  $("drawBanner").hidden = false;
});
$("acceptDrawBtn").addEventListener("click", () => {
  $("drawBanner").hidden = true;
  if (S.room) return roomAction("accept-draw");
  if (S.local) finishLocal("1/2-1/2", "agreement");
});
$("declineDrawBtn").addEventListener("click", () => {
  $("drawBanner").hidden = true;
  if (S.room) return roomAction("decline-draw");
  toast("رُفض عرض التعادل");
});
$("rematchBtn").addEventListener("click", () => {
  $("moreSheet").hidden = true; hideOutcome();
  if (S.room) return roomMove({ rematch: true });
  const L = S.local; if (!L) return;
  if (L.mode === "puzzle") startLocal({ mode: "puzzle", puzzle: pickPuzzle(L.puzzle.id) });
  else if (L.mode === "import") startLocal({ mode: "import", startFen: L.startFen });
  else startLocal({ mode: L.mode });
});
function goNextPuzzle() {
  $("moreSheet").hidden = true; hideOutcome();
  const currentId = S.local?.puzzle?.id || null;
  S.mode = "puzzle";
  startLocal({ mode: "puzzle", puzzle: pickPuzzle(currentId) });
}
$("nextPuzzleBtn").addEventListener("click", goNextPuzzle);
$("outcomeNextBtn").addEventListener("click", goNextPuzzle);
async function copyText(text, label) {
  try { await navigator.clipboard.writeText(text); toast(`نُسخ ${label}`); }
  catch { toast(text.slice(0, 120)); }
}
function currentPgnFen() {
  if (S.room) {
    const st = S.room.data?.state || {};
    return { pgn: toPgn(st.history || [], { white: S.room.data?.players?.[0]?.name || "أبيض", black: S.room.data?.players?.[1]?.name || "أسود" }), fen: st.fen || "" };
  }
  const L = S.local;
  return { pgn: toPgn(L.state.sans, { white: MY_NAME, black: L.mode === "engine" ? `محرك ${L.level}` : "أسود" }), fen: E.chessFen(L.state) };
}
$("copyPgnBtn").addEventListener("click", () => copyText(currentPgnFen().pgn, "PGN"));
$("copyFenBtn").addEventListener("click", () => copyText(currentPgnFen().fen, "FEN"));

/* ── تحليل بعد المباراة ── */
const engineAdapter = {
  newGame: () => E.newChessGame(), fromFen: (f) => E.chessFromFen(f),
  bestMove: (s, lvl) => E.chessBestMove(s, lvl, { budgetMs: 500 }),
  playSan: (s, san) => E.chessPlaySan(s, san), fen: (s) => E.chessFen(s),
};
function renderAnalysis(box, sans, startFen = null) {
  box.hidden = false;
  box.replaceChildren();
  if (!sans.length) { box.textContent = "لا نقلات لتحليلها بعد."; return; }
  box.textContent = "جارٍ التحليل…";
  setTimeout(() => {
    const res = analyzeGame(engineAdapter, sans, { startFen, level: 4 });
    box.replaceChildren();
    const head = document.createElement("div");
    head.innerHTML = "";
    const b = document.createElement("b");
    b.textContent = `الدقة التقريبية — أبيض ${res.accuracy.w}% · أسود ${res.accuracy.b}%`;
    head.append(b, document.createTextNode(` · أخطاء فادحة ${res.blunders} · أخطاء ${res.mistakes}`));
    box.append(head);
    const clsAr = { blunder: "خطأ فادح", mistake: "خطأ", inaccuracy: "غير دقيقة", good: "جيدة" };
    res.rows.forEach((r, i) => {
      const row = document.createElement("div");
      const moveNo = `${Math.floor(i / 2) + 1}${r.mover === "w" ? "." : "…"}`;
      row.append(document.createTextNode(`${moveNo} ${r.san} — `));
      const span = document.createElement("span");
      span.className = `cls-${r.class}`;
      span.textContent = clsAr[r.class] || r.class;
      row.append(span);
      if (r.class !== "good" && r.best) row.append(document.createTextNode(` · الأفضل ${r.best}`));
      box.append(row);
    });
  }, 30);
}
$("analyzeBtn").addEventListener("click", () => {
  if (S.room) return renderAnalysis($("analysisBox"), S.room.data?.state?.history || []);
  if (S.local) renderAnalysis($("analysisBox"), S.local.state.sans, S.local.startFen);
});

/* ── أدوات الرئيسية: استيراد / تصنيفات / ملف ── */
$("importToggle").addEventListener("click", () => { $("importBox").hidden = !$("importBox").hidden; });
function parseImport() {
  const txt = $("importText").value.trim();
  if (!txt) { toast("الصق PGN أو FEN أولًا"); return null; }
  const fenState = txt.includes("/") ? E.chessFromFen(txt.split("\n")[0].trim()) : null;
  if (fenState) return { state: fenState, startFen: txt.split("\n")[0].trim(), sans: [] };
  const sans = parsePgn(txt);
  const state = E.newChessGame();
  let ok = 0;
  for (const san of sans) { if (E.chessPlaySan(state, san).ok) ok++; else break; }
  if (!ok) { toast("لم أتعرف على PGN/FEN صالح"); return null; }
  return { state, startFen: null, sans: state.sans };
}
$("importBtn").addEventListener("click", () => {
  const parsed = parseImport(); if (!parsed) return;
  S.mode = "local";
  startLocal({ mode: "import", state: parsed.state, startFen: parsed.startFen });
  toast("فُتح الموقف — العب أو حلّل من «المزيد»");
});
$("analyzeImportBtn").addEventListener("click", () => {
  const parsed = parseImport(); if (!parsed) return;
  renderAnalysis($("homeAnalysis"), parsed.sans, parsed.startFen);
});
$("ratingsBtn").addEventListener("click", () => {
  const box = $("ratingsBox");
  box.hidden = !box.hidden;
  if (box.hidden) return;
  box.replaceChildren();
  const rows = [["رصاصة", ratings.bullet], ["خاطف", ratings.blitz], ["سريع", ratings.rapid],
    ["كلاسيك", ratings.classical], ["ألغاز", ratings.puzzle]];
  for (const [label, val] of rows) {
    const row = document.createElement("div");
    row.append(document.createTextNode(`${label}: `));
    const b = document.createElement("b"); b.textContent = val; row.append(b);
    box.append(row);
  }
});
$("profileBtn").addEventListener("click", async () => {
  showScreen("home");
  const box = $("profileBox");
  box.hidden = false;
  if (!TOKEN || PREVIEW) { box.textContent = "افتح الشطرنج من رابط البوت لعرض ملفك ونقاطك."; return; }
  box.textContent = "جارٍ تحميل ملفك…";
  try {
    const res = await fetch(`/api/chess/profile?t=${encodeURIComponent(TOKEN)}`, { cache: "no-store" });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "تعذر التحميل");
    const p = data.profile;
    box.replaceChildren();
    const lines = [
      `نقاطي: ${p.points} · ${p.rank}`,
      `فوز ${p.wins} · خسارة ${p.losses} · تعادل ${p.draws} · نسبة الفوز ${p.winRate}%`,
      `كش مات ${p.checkmates} · سلسلة ${p.streak} (الأفضل ${p.bestStreak})`,
      `ضد البوت: ف${p.vsBot.wins} / خ${p.vsBot.losses} / ت${p.vsBot.draws}`,
    ];
    for (const line of lines) { const d = document.createElement("div"); d.textContent = line; box.append(d); }
    for (const h of (p.history || []).slice(0, 5)) {
      const d = document.createElement("div");
      d.textContent = `${h.result === "win" ? "فوز" : h.result === "loss" ? "خسارة" : "تعادل"} · ${h.mode === "room" ? "غرفة" : `بوت ${h.level || ""}`} · ${h.delta >= 0 ? "+" : ""}${h.delta} نقطة`;
      box.append(d);
    }
  } catch (err) { box.textContent = err.message || "تعذر تحميل الملف."; }
  box.scrollIntoView({ behavior: "smooth", block: "nearest" });
});
if (TOKEN && !PREVIEW) {
  setInterval(() => {
    fetch("/api/games/heartbeat", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ game: "chess", token: TOKEN }) }).catch(() => {});
  }, 60000);
}

/* ═══════════ غرف لاعبين (رمز + دردشة + استسلام/تعادل) ═══════════ */
/* سر مقعد الغرفة: يُحفظ في جلسة المتصفح ويُرفق مع reclaim — استعادة
   المقعد لم تعد بالاسم المعروض وحده (الاسم علني وقابل للانتحال). */
function seatSecrets() {
  try { return JSON.parse(sessionStorage.getItem("musashi-seat-secrets") || "{}"); } catch { return {}; }
}
function saveSeatSecret(key, secret) {
  if (!key || !secret) return;
  try {
    const all = seatSecrets(); all[key] = secret;
    sessionStorage.setItem("musashi-seat-secrets", JSON.stringify(all));
  } catch {}
}
async function roomPost(payload) {
  const secrets = seatSecrets();
  const seatSecret = payload.seatSecret || secrets[payload.roomId] || secrets[payload.code] || undefined;
  const res = await fetch("/api/rooms", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: TOKEN, name: MY_NAME, ...payload, ...(seatSecret ? { seatSecret } : {}) }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(data.error || "تعذر تنفيذ العملية.");
  if (data.seatSecret) {
    saveSeatSecret(data.room?.id || data.roomId, data.seatSecret);
    saveSeatSecret(data.room?.code || data.code, data.seatSecret);
  }
  return data;
}
function roomNotice(msg) { $("roomNotice").textContent = msg || ""; }
function requireToken() {
  if (TOKEN) return true;
  roomNotice("افتح الشطرنج من رابط البوت في واتساب حتى تُعرَف هويتك في الغرف.");
  return false;
}
$("createRoomBtn").addEventListener("click", async () => {
  if (!requireToken()) return;
  try {
    roomNotice("جارٍ إنشاء الغرفة…");
    const data = await roomPost({ op: "create", game: "chess", tc: S.tcId });
    enterRoom(data.roomId, data.code);
    if (data.room) renderRoomData(data.room);
    toast(`رمز غرفتك: ${data.code} — أرسله لصديقك`);
  } catch (err) { roomNotice(err.message); }
});
async function joinByCode(watch) {
  if (!requireToken()) return;
  const rawCode = $("roomCodeInput").value.trim();
  const code = rawCode.length > 8 ? rawCode : rawCode.toUpperCase();
  if (!code) return roomNotice("اكتب رمز الغرفة أولًا.");
  try {
    roomNotice("جارٍ البحث عن الغرفة…");
    if (code.length > 8) { // رابط قديم يحمل معرّف الغرفة لا رمزها
      if (!watch) await roomPost({ op: "join", roomId: code });
      enterRoom(code, code);
      return;
    }
    // أكواد الغرف لم تعد تُنشر في قائمة: الانضمام/المشاهدة بالكود مباشرة
    if (watch) {
      const found = await roomPost({ op: "lookup", code });
      enterRoom(found.roomId || found.room.id, code);
      return;
    }
    let joined;
    try { joined = await roomPost({ op: "join", code }); }
    catch (err) {
      if (!/مكتملة/.test(err.message)) throw err;
      joined = await roomPost({ op: "join", code, reclaim: true });
    }
    enterRoom(joined.room.id, joined.room.code || code);
    if (joined.room) renderRoomData(joined.room);
  } catch (err) { roomNotice(err.message); }
}
$("joinRoomBtn").addEventListener("click", () => joinByCode(false));
$("watchRoomBtn").addEventListener("click", () => joinByCode(true));
function enterRoom(roomId, code) {
  S.local = null; S.gameStarted = true; S.selected = null; S.arrows = []; S.lastMove = null;
  S.room = { id: roomId, code: code || roomId, data: null, source: null, lastFen: "", lastChat: 0, preview: false };
  try { sessionStorage.setItem("musashi-chess-room", JSON.stringify({ roomId, code })); } catch {}
  const params = new URLSearchParams(location.search);
  params.set("mode", "room"); params.set("room", code || roomId);
  history.replaceState(null, "", `${location.pathname}?${params}`);
  $("chatPanel").hidden = false;
  $("roomChip").hidden = false;
  $("roomChipCode").textContent = code || roomId;
  $("copyRoomBtn").hidden = false;
  $("gameTitle").textContent = "غرفة أونلاين";
  $("analysisBox").hidden = true;
  hideOutcome();
  showScreen("game");
  $("statusLine").textContent = "جارٍ الاتصال بالغرفة…";
  const source = new EventSource(`/api/rooms/${encodeURIComponent(roomId)}/events?t=${encodeURIComponent(TOKEN)}`);
  S.room.source = source;
  source.addEventListener("open", () => { $("connState").textContent = "متصل ●"; });
  source.addEventListener("state", (ev) => { try { renderRoomData(JSON.parse(ev.data)); } catch {} });
  source.addEventListener("closed", () => { $("connState").textContent = "أُغلقت الغرفة"; source.close(); });
  source.onerror = () => { $("connState").textContent = "يعيد الاتصال…"; };
}
function stopRoomStream() { try { S.room?.source?.close(); } catch {} }
function isRoomPlayer() { return Boolean(S.room?.data && S.room.data.myIndex >= 0); }
function renderRoomData(data) {
  if (!S.room) return;
  const prevFen = S.room.lastFen;
  S.room.data = data;
  S.room.code = data.code || S.room.code;
  $("roomChipCode").textContent = S.room.code;
  if (data.myIndex === 1 && prevFen === "") S.flipped = true;
  if (prevFen && data.state?.fen && prevFen !== data.state.fen) {
    const hist = data.state.history || [];
    const san = hist[hist.length - 1] || "";
    if (data.state.check) sfx.check();
    else if (san.includes("x")) sfx.capture();
    else if (san.startsWith("O-O")) sfx.castle();
    else sfx.move();
    S.selected = null;
  }
  S.room.lastFen = data.state?.fen || prevFen;
  const chat = data.state?.chat || [];
  if (chat.length > S.room.lastChat && S.room.lastChat > 0) sfx.chat();
  S.room.lastChat = chat.length;
  renderRoom();
}
function renderRoom() {
  const room = S.room; if (!room?.data) return;
  const data = room.data, st = data.state || {};
  const legal = isRoomPlayer() && data.status === "playing" && data.myTurn ? (st.legal || []) : [];
  renderBoard({ board: st.board || Array(64).fill(""), legal, turn: st.turn || 0, check: Boolean(st.check) });
  renderMoves(st.history || []);
  const fenState = st.fen ? E.chessFromFen(st.fen) : null;
  renderEval(fenState ? E.chessEvaluate(fenState) : 0);
  const trays = capturedTrays(st.board || []);
  const players = data.players || [];
  const side = (isWhite) => {
    const p = players[isWhite ? 0 : 1];
    return {
      name: p?.name || (isWhite ? "الأبيض" : "بانتظار لاعب"),
      sub: `${isWhite ? "الأبيض" : "الأسود"}${data.myIndex === (isWhite ? 0 : 1) ? " · أنت" : ""}`,
      avatar: isWhite ? "♔" : "♚", dark: !isWhite,
      captured: isWhite ? trays.byWhite : trays.byBlack,
      turn: data.status === "playing" && st.turn === (isWhite ? 0 : 1),
    };
  };
  setPlayerBars(side(S.flipped), side(!S.flipped));
  drawRoomClocks();
  const opening = detectOpening(st.history || []);
  $("openingLine").textContent = opening ? `الافتتاحية: ${opening.ar} (${opening.name})` : "";
  const finished = data.status === "ended-round" || st.winner != null;
  const reasonAr = REASON_AR[st.reason] || "";
  if (data.status === "waiting") {
    $("statusLine").textContent = `بانتظار اللاعب الثاني — رمز الغرفة ${room.code}`;
  } else if (finished) {
    const won = isRoomPlayer() && st.winner === data.myIndex;
    const tied = st.winner === "draw";
    $("statusLine").textContent = tied ? `انتهت بالتعادل${reasonAr ? ` — ${reasonAr}` : ""}`
      : won ? "مبروك! أنت الفائز" : isRoomPlayer() ? "انتهت المباراة — أنت الخاسر" : "انتهت المباراة";
    const key = `${data.id}:${st.round}:${st.winner}:${st.reason}:${(st.history || []).length}`;
    if (key !== S.outcomeKey) {
      S.outcomeKey = key;
      showOutcome(tied ? "½" : won ? "♔" : "♞", $("statusLine").textContent, reasonAr);
      if (isRoomPlayer()) tied ? sfx.draw() : won ? sfx.win() : sfx.lose();
    }
  } else {
    hideOutcome();
    $("statusLine").textContent = data.myTurn ? `دورك الآن${st.check ? " — كش!" : ""}`
      : isRoomPlayer() ? `دور الخصم${st.check ? " — كش!" : ""}` : "أنت مشاهد";
  }
  const offered = st.drawOffer;
  $("drawBanner").hidden = !(isRoomPlayer() && offered && !offered.mine && !finished);
  if (!$("drawBanner").hidden) $("drawBannerText").textContent = `${offered.from} يعرض التعادل`;
  $("undoBtn").disabled = true;
  $("hintBtn").disabled = true;
  $("reclaimBtn").hidden = isRoomPlayer();
  renderChat(st.chat || []);
}
function roomClockLeft(side) {
  const st = S.room?.data?.state;
  if (!st?.clock) return Infinity;
  const base = st.clock.remainingMs[side] ?? Infinity;
  if (!Number.isFinite(base)) return Infinity;
  if (st.clock.runningSince == null || st.turn !== side || S.room.data.status !== "playing") return base;
  // اختلاف ساعة الجهاز عن الخادم لا يجعل العرض يزيد فوق المتبقي المرسل
  return Math.max(0, Math.min(base, base - Math.max(0, Date.now() - st.clock.runningSince)));
}
function drawRoomClocks() {
  if (!S.room?.data) return;
  const st = S.room.data.state || {};
  const bottomSide = S.flipped ? 1 : 0;
  setClocks(roomClockLeft(1 - bottomSide), roomClockLeft(bottomSide),
    S.room.data.status === "playing" ? (st.turn === bottomSide ? "bottom" : "top") : null);
}
function renderChat(chat) {
  const log = $("chatLog");
  log.replaceChildren();
  if (!chat.length) {
    const d = document.createElement("div"); d.className = "chat-item";
    d.textContent = "لا رسائل بعد — قل مرحبًا لخصمك 👋"; log.append(d);
  }
  for (const item of chat) {
    const row = document.createElement("div"); row.className = "chat-item";
    const author = document.createElement("b"); author.textContent = item.name;
    const time = document.createElement("time");
    time.textContent = new Date(item.at).toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" });
    row.append(author, document.createTextNode(` ${item.text}`), time);
    log.append(row);
  }
  log.scrollTop = log.scrollHeight;
  $("chatInput").disabled = !isRoomPlayer();
}
async function roomMove(move) {
  if (!S.room) return;
  if (S.room.preview) { toast("معاينة اختبار — لا خادم هنا"); return; }
  try {
    const data = await roomPost({ op: "move", roomId: S.room.id, move });
    if (data.room) renderRoomData(data.room);
  } catch (err) { toast(err.message); }
}
async function roomAction(action, message = "") {
  if (!S.room) return;
  if (S.room.preview) { toast("معاينة اختبار — لا خادم هنا"); return; }
  try {
    const data = await roomPost({ op: "chess-action", roomId: S.room.id, action, message });
    if (data.room) renderRoomData(data.room);
  } catch (err) { toast(err.message); }
}
async function onRoomSquare(sq) {
  const data = S.room?.data;
  if (!data?.myTurn || data.status !== "playing") return;
  const legal = data.state?.legal || [];
  if (!S.selected) {
    if (legal.some((m) => m.from === sq)) { S.selected = sq; S.arrows = []; renderRoom(); }
    return;
  }
  if (S.selected === sq) { S.selected = null; renderRoom(); return; }
  const options = legal.filter((m) => m.from === S.selected && m.to === sq);
  if (!options.length) {
    S.selected = legal.some((m) => m.from === sq) ? sq : null;
    renderRoom(); return;
  }
  const from = S.selected; S.selected = null;
  let promo = null;
  if (options.some((m) => m.promo)) {
    promo = await askPromotion(data.myIndex);
    if (!promo) { renderRoom(); return; }
  }
  S.lastMove = { from, to: sq };
  await roomMove({ from, to: sq, promo });
}
$("chatForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = $("chatInput");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  roomAction("chat", text);
});
$("copyRoomBtn").addEventListener("click", () => copyText(S.room?.code || "", "رمز الغرفة"));
$("reclaimBtn").addEventListener("click", async () => {
  if (!S.room || S.room.preview) return;
  try {
    const data = await roomPost({ op: "join", roomId: S.room.id, reclaim: true });
    if (data.room) renderRoomData(data.room);
    toast(data.reclaimed ? "تمت استعادة مقعدك" : "أنت داخل الغرفة");
  } catch (err) { toast(err.message); }
});

/* ═══════════ معاينات موسومة (بيانات اختبار فقط) ═══════════ */
if (PREVIEW) {
  $("previewBanner").hidden = false;
  if (PREVIEW === "engine") {
    S.level = 6; $("levelRange").value = "6"; renderLevel();
    startLocal({ mode: "engine", presetSans: ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6"] });
    S.local.clock.remaining = [512_000, 548_000];
    S.selected = "b5";
    renderLocal("دورك يا Art — بيانات اختبار للمعاينة");
    $("bottomName").textContent = "Art";
  } else if (PREVIEW === "puzzle" || PREVIEW === "puzzle2") {
    const wanted = PREVIEW === "puzzle2" ? "smothered" : "scholar";
    startLocal({ mode: "puzzle", puzzle: PUZZLES.find((p) => p.id === wanted) || PUZZLES[0] });
    renderLocal("لغز من وضعه الحقيقي — بيانات اختبار للمعاينة");
  } else if (PREVIEW === "room") {
    const state = E.newChessGame();
    for (const san of ["e4", "c5", "Nf3", "d6", "d4", "cxd4"]) E.chessPlaySan(state, san);
    S.room = { id: "preview", code: "7W66H", source: null, lastFen: "", lastChat: 0, preview: true, data: null };
    S.gameStarted = true; S.local = null; S.flipped = false;
    $("chatPanel").hidden = false; $("roomChip").hidden = false; $("roomChipCode").textContent = "7W66H";
    $("copyRoomBtn").hidden = false; $("gameTitle").textContent = "غرفة أونلاين";
    showScreen("game");
    renderRoomData({
      id: "preview", code: "7W66H", status: "playing", myIndex: 0, myTurn: true,
      players: [{ name: "Art", me: true }, { name: "خصم تجريبي", me: false }],
      state: {
        board: E.chessBoard64(state), turn: state.turn, check: false, winner: null, reason: null,
        history: state.sans, legal: E.chessMovesAlgebraic(state), fen: E.chessFen(state),
        clock: { remainingMs: [463_000, 441_000], runningSince: null }, drawOffer: null,
        chat: [
          { name: "خصم تجريبي", text: "لعبة موفقة يا Art ♟", at: Date.now() - 120000 },
          { name: "Art", text: "بالتوفيق! بيانات اختبار للمعاينة", at: Date.now() - 60000 },
        ],
      },
    });
    $("connState").textContent = "معاينة";
  }
}
