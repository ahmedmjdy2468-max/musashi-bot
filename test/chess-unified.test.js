/**
 * شطرنج واحد موحّد /chess/ — قواعد، إحداثيات، لا بدء تلقائي، لا فيض بنيوي،
 * تحويلات المسارات القديمة، ساعات الغرف، ومستويات المحرك 1-10.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  squareOrder, coordLabels, legacyChessRedirect, initialUiState,
  TIME_CONTROLS, LocalClock, formatClock, THEMES,
} from "../lib/webgames/chess-unified/chess-ui-core.js";
import {
  newChessGame, chessFromFen, chessFen, chessPlayMove, chessPlaySan, chessStatus, chessMovesAlgebraic,
} from "../core/chessEngine.js";
import { createGameRoom, joinGameRoom, applyRoomMove, roomSnapshot, resetGameRoomsForTests } from "../core/gameRooms.js";
import { recordChessResult, getChessProfile, resetChessProfilesForTests } from "../core/chessProfile.js";

const ROOT = process.cwd();
const read = (p) => readFileSync(path.join(ROOT, p), "utf8");
const html = read("lib/webgames/chess-unified/index.html");
const css = read("lib/webgames/chess-unified/style.css");
const app = read("lib/webgames/chess-unified/app.js");

test("CU1) إحداثيات a-h صحيحة في الاتجاهين (الرقعة dir=ltr)", () => {
  assert.match(html, /id="board" dir="ltr"/);
  const white = squareOrder(false);
  assert.deepEqual(white.slice(0, 8), ["a8", "b8", "c8", "d8", "e8", "f8", "g8", "h8"]);
  assert.deepEqual(white.slice(56), ["a1", "b1", "c1", "d1", "e1", "f1", "g1", "h1"]);
  const bottomFiles = white.slice(56).map((sq) => coordLabels(sq, false).file).join("");
  assert.equal(bottomFiles, "abcdefgh", "الصف السفلي a..h لا h..a");
  assert.equal(white.slice(0, 64).filter((_, i) => i % 8 === 0)
    .map((sq) => coordLabels(sq, false).rank).join(""), "87654321");
  const black = squareOrder(true);
  assert.deepEqual(black.slice(56), ["h8", "g8", "f8", "e8", "d8", "c8", "b8", "a8"]);
  assert.equal(black.slice(56).map((sq) => coordLabels(sq, true).file).join(""), "hgfedcba");
  assert.match(css, /\.board\{[^}]*direction:ltr/);
});

test("CU2) لا بدء مباراة تلقائيًا — اختيار وضع أولًا", () => {
  assert.deepEqual(initialUiState(""), { screen: "home", mode: "menu", gameStarted: false, clockRunning: false, roomCode: "" });
  assert.equal(initialUiState("?mode=engine").gameStarted, false, "رابط legend القديم لا يبدأ مباراة");
  assert.equal(initialUiState("?mode=room&room=7W66H").roomCode, "7W66H");
  assert.match(html, /id="homeScreen"/);
  assert.match(html, /id="gameScreen" hidden/);
  assert.match(html, /كيف تريد أن تلعب؟/);
  assert.ok(!/^\s*newGame\(\);/m.test(app), "لا استدعاء بدء عند التحميل");
  assert.ok(!app.includes("startLocal({ mode: S.mode })") || app.includes('$("startBtn")'),
    "البدء من زر صريح فقط");
  assert.ok(!app.includes("joinByCode(false);\n  return") , "لا انضمام تلقائي لغرفة من الرابط");
});

test("CU3) لا فيض أفقي بنيوي على الجوال", () => {
  assert.match(css, /overflow-x:hidden/);
  assert.match(css, /\*\{box-sizing:border-box\}/);
  assert.match(css, /\.board-row\{display:flex;[^}]*max-width:100%\}/);
  assert.match(css, /\.board-frame\{[^}]*flex:1;min-width:0;aspect-ratio:1/);
  assert.match(css, /grid-template:repeat\(8,minmax\(0,1fr\)\)\/repeat\(8,minmax\(0,1fr\)\)/);
  assert.ok(!/(^|[^-])width:\s*(4[0-9]{2}|[5-9][0-9]{2})px/.test(css), "لا عروض ثابتة تتجاوز 390px");
  assert.match(html, /name="viewport" content="width=device-width, initial-scale=1/);
});

test("CU4) كل المسارات القديمة تصل للموحّد مع حفظ الاستعلام", () => {
  assert.equal(legacyChessRedirect("/games/chess", "?t=TOK&n=Art"), "/chess/?t=TOK&n=Art&mode=menu");
  assert.equal(legacyChessRedirect("/games/chesslegend", "?t=TOK"), "/chess/?t=TOK&mode=engine");
  assert.equal(legacyChessRedirect("/chess2/", "?t=TOK"), "/chess/?t=TOK");
  assert.equal(legacyChessRedirect("/chess2/online.html", "?t=TOK&room=7W66H"), "/chess/?t=TOK&room=7W66H&mode=room");
  assert.equal(legacyChessRedirect("/chess2/style.css"), "/chess/style.css");
  assert.equal(legacyChessRedirect("/chess2/chess-engine.js"), "/ui/chess-engine.js");
  assert.equal(legacyChessRedirect("/games/xo"), null);
  const gamesWeb = read("lib/gamesWeb.js");
  assert.match(gamesWeb, /parts\[0\] === "chess" && \(req\.method === "GET" \|\| req\.method === "HEAD"\)/);
  assert.match(gamesWeb, /redirectLegacyChess/);
  assert.ok(!gamesWeb.includes('chesslegend: { file:'), "لا مدخل شطرنج ثانٍ في القائمة");
  const mod = read("modules/games/chess.js");
  assert.equal((mod.match(/openWebviewButton\(/g) || []).length, 1, "زر شطرنج واحد في واتساب");
  assert.ok(!mod.includes("chesslegend") && !mod.includes("الكلاسيكية"));
});

test("CU5) قواعد كاملة: تبييت، تجاوز، ترقية باختيار، مات، جمود، تعادل", () => {
  const castle = chessFromFen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  assert.equal(chessPlayMove(castle, { from: "e1", to: "g1" }).san, "O-O");
  const ep = newChessGame();
  for (const san of ["e4", "a6", "e5", "d5"]) assert.equal(chessPlaySan(ep, san).ok, true, san);
  assert.equal(chessPlayMove(ep, { from: "e5", to: "d6" }).ok, true, "أخذ بالتجاوز");
  const promo = chessFromFen("8/P7/8/8/8/8/k6K/8 w - - 0 1");
  const promoMoves = chessMovesAlgebraic(promo).filter((m) => m.from === "a7" && m.to === "a8");
  assert.deepEqual(promoMoves.map((m) => m.promo).sort(), ["b", "n", "q", "r"], "أربع ترقيات للاختيار");
  assert.equal(chessPlayMove(promo, { from: "a7", to: "a8", promo: "n" }).san, "a8=N");
  assert.match(app, /askPromotion/, "الترقية باختيار في الواجهة (محلي وغرفة)");
  const mate = newChessGame();
  for (const san of ["f3", "e5", "g4", "Qh4#"]) chessPlaySan(mate, san);
  assert.equal(chessStatus(mate).reason, "checkmate");
  const stale = chessFromFen("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
  assert.equal(chessStatus(stale).reason, "stalemate");
  const bare = chessFromFen("8/8/4k3/8/8/3K4/8/8 w - - 0 1");
  assert.equal(chessStatus(bare).reason, "material");
  assert.match(app, /is-legal|is-capture/, "نقلات قانونية مظللة");
});

test("CU6) ساعات bullet/blitz/rapid/classical + زيادة + سقوط علم", () => {
  const cats = new Set(TIME_CONTROLS.map((t) => t.cat));
  assert.deepEqual([...cats].sort(), ["blitz", "bullet", "classical", "rapid"]);
  assert.ok(TIME_CONTROLS.some((t) => t.incMs > 0), "زيادة موجودة");
  const clock = new LocalClock("blitz3", 0);
  assert.equal(clock.press(10_000), null);
  assert.equal(clock.remaining[0], 180_000 - 10_000 + 2_000, "خصم + زيادة");
  const flag = new LocalClock("bullet1", 0);
  assert.equal(flag.press(61_000), 0, "سقوط علم الأبيض");
  assert.equal(formatClock(Infinity), "∞");
  assert.equal(THEMES.green.light, "#f0e6cf");
  assert.equal(THEMES.green.dark, "#4f7a5f", "ثيم زمردي/بيج افتراضيًا");
});

test("CU7) غرفة بساعة مختارة وزيادة ودردشة عبر الخادم", () => {
  resetGameRoomsForTests();
  const made = createGameRoom("chess", { jid: "1@s.whatsapp.net", name: "Art", chessTc: "blitz3" }, { now: 0 });
  assert.equal(made.ok, true);
  assert.equal(made.room.state.clock.tc, "blitz3");
  assert.deepEqual(made.room.state.clock.remainingMs, [180_000, 180_000]);
  const joined = joinGameRoom(made.roomId, { jid: "2@s.whatsapp.net", name: "B" }, { now: 0 });
  assert.equal(joined.ok, true);
  const moved = applyRoomMove(made.roomId, "1@s.whatsapp.net", { from: "e2", to: "e4" }, { now: 10_000 });
  assert.equal(moved.ok, true);
  assert.equal(moved.room.state.clock.remainingMs[0], 172_000, "180-10+2 زيادة");
  assert.equal(moved.room.state.clock.incMs, 2_000);
  const snap = roomSnapshot(made.roomId, "1@s.whatsapp.net", { now: 10_000 });
  assert.equal(snap.room.state.fen.split(" ")[1], "b");
  resetGameRoomsForTests();
});

test("CU8) محرك 1-10 في الملف الشخصي وميزات مدمجة في صفحة واحدة", () => {
  global.db = { users: {} };
  resetChessProfilesForTests();
  const r = recordChessResult("9@s.whatsapp.net", { mode: "bot", result: "win", level: 10, moves: 30 });
  assert.equal(r.ok, true);
  assert.equal(r.delta, 44, "فوز على مستوى 10");
  assert.equal(getChessProfile("9@s.whatsapp.net").history[0].level, 10);
  for (const needle of ["levelRange", "evalFill", "analyzeBtn", "copyPgnBtn", "copyFenBtn",
    "chatPanel", "resignBtn", "drawBtn", "undoBtn", "flipBtn", "arrowBtn", "themeSelect"]) {
    assert.ok(html.includes(needle), `ميزة مدمجة مفقودة: ${needle}`);
  }
  assert.match(app, /PUZZLES/);
  assert.match(app, /analyzeGame/);
  assert.match(app, /detectOpening/);
  assert.ok(html.includes("musashi-ui.js"), "مشغّل موسيقى كل المواقع حاضر دون كسر الرقعة (dir=ltr محمي)");
});

test("CU10) واجهة v4: قطع SVG أصلية ومؤشرات ناعمة وخط عربي حديث", () => {
  assert.match(app, /PIECE_ART/, "قطع SVG مرسومة للمشروع");
  assert.match(app, /pieceSvg\(piece\)/, "الرقعة ترسم SVG لا حروف يونيكود");
  assert.ok(!app.includes("GLYPH"), "لا قطع يونيكود متبقية");
  assert.match(css, /\.piece-svg\{[^}]*drop-shadow/, "ظل خفيف أسفل القطعة");
  assert.match(css, /\.sq\.is-legal::before\{[^}]*width:21%/, "نقاط حركات أصغر");
  assert.match(css, /\.sq\.is-capture::before\{[^}]*radial-gradient/, "توهج أحمر ناعم بدل دائرة سميكة");
  assert.ok(!/is-capture::before\{[^}]*border:/.test(css), "لا حدود حمراء سميكة");
  assert.match(css, /\.sq\.is-last::after\{[^}]*rgba\(246,213,120/, "نقلة أخيرة صفراء شفافة");
  assert.match(css, /\.eval-bar\{[^}]*width:8px;border-radius:99px/, "شريط تقييم أنحف دائري");
  assert.match(css, /\.clock\{[^}]*tabular-nums/, "مؤقت بأرقام جدولية");
  assert.match(css, /\.clock\.critical/, "لون تحذيري قرب انتهاء الوقت");
  assert.match(app, /classList\.toggle\("critical"/, "تفعيل حالة الوقت الحرج");
  assert.match(html, /IBM\+Plex\+Sans\+Arabic/, "خط IBM Plex Sans Arabic");
  assert.match(css, /prefers-reduced-motion/, "احترام تقليل الحركة");
});

test("CU11) صندوق حل اللغز متمركز داخل الشاشة — لا خروج يمينًا على الجوال", () => {
  const outcome = css.match(/\.outcome\{([^}]*)\}/)?.[1] || "";
  assert.match(outcome, /position:fixed/, "مثبّت بالنسبة للشاشة");
  assert.match(outcome, /left:50%/, "يبدأ من منتصف الشاشة");
  assert.match(outcome, /transform:translateX\(-50%\)/, "يُزاح نصف عرضه فيتمركز");
  assert.match(outcome, /width:min\(440px,calc\(100vw - 32px\)\)/, "هامش أمان 16px لكل جانب");
  assert.match(outcome, /max-width:calc\(100vw - 32px\)/, "لا يتجاوز عرض الشاشة أبدًا");
  assert.match(outcome, /flex-wrap:wrap/, "النص والزر يلتفّان بدل الخروج أفقيًا");
  assert.ok(!/(^|;)\s*right:\s*-?\d/.test(outcome), "لا إزاحة right تدفعه خارج الشاشة");
  assert.ok(!/inset-inline-(start|end):\s*-/.test(outcome), "لا إزاحة منطقية سالبة (RTL)");
  // السبب الجذري: rise ينتهي بـ transform:none ومع both يلغي التمركز نهائيًا
  assert.match(outcome, /animation:outcome-rise/, "حركة خاصة تحفظ التمركز");
  assert.ok(!/animation:rise\b/.test(outcome), "لا rise العام (يلغي translateX)");
  assert.match(css, /@keyframes outcome-rise\{from\{[^}]*transform:translate\(-50%,10px\)\}/);
  assert.match(css, /to\{opacity:1;transform:translate\(-50%,0\)\}/,
    "الإطار الأخير يبقي translate(-50%) لا transform:none");
  // جوال: «اللغز التالي» صف كامل مرئي، والإغلاق بجانب النص
  assert.match(css, /@media\(max-width:420px\)\{[\s\S]*#outcomeNextBtn\{order:4;flex:1 1 100%;width:100%\}/);
  assert.match(css, /#outcomeClose\{[^}]*min-width:36px;min-height:36px\}/, "هدف لمس للإغلاق");
  assert.match(css, /\.outcome-copy\{[^}]*min-width:0\}/, "النص ينضغط/يلتف داخل الصندوق");
  assert.match(html, /id="outcome"[^>]*role="status"/);
  assert.match(html, /id="outcomeNextBtn"[^>]*>اللغز التالي</);
  assert.match(app, /\$\("outcomeClose"\)\.addEventListener\("click", hideOutcome\)/, "الإغلاق يعمل");
  assert.match(app, /\$\("outcomeNextBtn"\)\.addEventListener\("click", goNextPuzzle\)/, "التالي يعمل");
});
