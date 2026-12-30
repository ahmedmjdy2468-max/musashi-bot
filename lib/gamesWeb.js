/**
 * 🔱 MUSASHI BOT · lib/gamesWeb.js
 * خادم ألعاب الويب المدمج (node:http بدون أي مكتبات خارجية).
 * - يقدّم ألعاب HTML5 من مجلد lib/webgames/ تعمل داخل متصفح واتساب الداخلي.
 * - يستقبل النقاط عبر POST /api/score ويحفظ أفضل نتيجة لكل لاعب في UltraDB.
 * - الروابط تُرسل للدردشة عبر زر cta_url «🎮 افتح للعب» من lib/interactive.js
 *   فتبقى اللعبة داخل واتساب نفسه دون الخروج منه.
 */
import http from "node:http";
import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { streamAudioFile } from "./musicCore.js";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleBankWebRequest, signWebToken, verifyWebToken, checkBankWebRate, GAMES_TOKEN_TTL_MS, publicWebBase, ensureBankAccount, bankSafeName } from "./bankWeb.js";
import { walletOf, resolveOwnedId, transferDailyState } from "./bank/bankCore.js";
import { creditBalance } from "./economy/currency.js";
import { handleMangaWebRequest, handleMadaraRootSearch, handleMadaraAjax } from "./mangaWeb.js";
import { handleArenaWebRequest } from "./arenaWeb.js";
import { handleStudyWebRequest } from "./studyWeb.js";
import { handleBoardWebRequest } from "./tasksBoardWeb.js";
import { handleClanWarsWebRequest } from "./clanWarsWeb.js";
import { tierRates, runGachaPullIdempotent } from "./gachaWebShared.js";
import { handleUnifiedPanelWebRequest } from "./unifiedPanelWeb.js";
import { handleBankTopWebRequest } from "./bank/bankTopWeb.js";
import { reserveIdempotent, completeIdempotent, releaseIdempotent } from "./bank/idempotency.js";
import { isScopedWebToken, verifyScopedWebToken, refreshScopedWebToken, scopeAllowsPath, pathRequiresScopedToken, scopedWebLink, WEB_TOKEN_TTL_MS } from "./bank/webToken.js";
import { ensureMangaSite, mangaSiteStatus, mangaSitePort } from "./mangaSiteSupervisor.js";
import { ensureAnimeSite, animeSiteStatus, animeSitePort, animeSiteEnabled } from "./animeSiteSupervisor.js";
import { handleMangaAppDownloadRequest } from "./mangaAppDownload.js";
import { injectBuildVersion, NO_STORE_HEADERS, REVALIDATE_HEADERS, INLINE_PAGE_CSP } from "./buildVersion.js";
import { displayJid, maskJid } from "../core/privacy.js";
import { handleOwnerApiRequest } from "./ownerApi.js";
import {
  createGameRoom, joinGameRoom, joinGameRoomByCode, leaveGameRoom, listPublicRooms,
  roomSnapshot, applyRoomMove, chessRoomAction, nextTriviaQuestion, ROOM_GAMES, roomPlayers,
} from "../core/gameRooms.js";
import { getChessProfile, recordChessResult, CHESS_POINTS_START } from "../core/chessProfile.js";
import { legacyChessRedirect } from "./webgames/chess-unified/chess-ui-core.js";
import { collectBankDevStats } from "../core/bankDevPanel.js";
import { listGoals, goalCreate, goalDeposit, goalClose } from "../core/bankGoals.js";
import { withLock } from "../core/locks.js";
import { checkWeaponsRate, buyWeaponShared, upgradeWeaponShared, enhanceWeaponShared, getWeaponsLog } from "../core/weapons.js";
import { notifyWhatsapp } from "./webNotify.js";
import { DEV_TOKEN_TTL_MS, collectDevStats, getMaintenance, setMaintenance, getDevLog, isDevOwnerJid } from "../core/devpanel.js";
import {
  CASINO_MAX_BET, CASINO_MIN_BET, MINES_SAFE, MINES_SIZE, MINES_AUTO_CASHOUT_AT,
  checkCasinoRate, getGameHistory, getCasinoLog,
  minesCashoutShared, minesRevealShared, minesStartShared, getMinesState,
  parseRouletteBet, rouletteSpinShared, strictPositiveInt,
} from "../core/casino.js";
import {
  certificateBuyShared, certificateRedeemShared, certificatesListShared,
  insuranceSubscribeShared, insuranceStatusShared,
  transferScheduleShared, listScheduledTransfers, cancelScheduledTransferShared,
  getStatement, checkBankAdvRate,
  CERT_MIN, CERT_MAX, CERT_TERMS, CERT_MAX_ACTIVE, CERT_EARLY_FEE_RATE,
  INSURANCE_FEE, INSURANCE_PAYOUT_RATE, INSURANCE_MAX_PAYOUT,
  TRANSFER_MIN, TRANSFER_MAX, TRANSFER_FEE_RATE, TRANSFER_MAX_ACTIVE,
} from "../core/bankAdvanced.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEBGAMES_DIR = path.join(__dirname, "webgames");
const BANK_PAGE = path.join(WEBGAMES_DIR, "bank.html");
const BANKDEV_PAGE = path.join(WEBGAMES_DIR, "bankdev.html");
const MAX_ENTRIES_PER_BOARD = 50;
const MAX_BODY_BYTES = 64 * 1024;
const chessRoomResultsRecorded = new Set();
// حدود مكافأة النتائج: نتيجة واحدة ≤50 مون واليوم ≤150 — حتى مع جلسة لعب
// حقيقية لا تُستنزف المكافأة بنتيجتين ملفقتين كما كان (150×2=300).
export const GAME_REWARD_DAILY_CAP = 150;
export const GAME_REWARD_MAX_PER_SCORE = 50;

/** سقف نتيجة معقول لكل لعبة (من صيغ نقاط صفحاتها) — ما فوقه يُقصّ قبل الحفظ/المكافأة. */
export const GAME_SCORE_CAPS = Object.freeze({
  doom: 500_000, xo: 100, sonic: 1_000_000, snake: 100_000, memory: 1_000,
  gacha: 100_000, connect4: 1_000, rps: 1_000, trivia: 1_000, chess: 100_000,
  arcade2: 1_000_000, flappy: 100_000, breakout: 1_000_000, fruit: 1_000_000,
  racer: 1_000_000, stack: 10_000, invaders: 1_000_000, slide: 10_000,
  stars: 10_000, gems: 100_000, simon: 10_000, basket: 5_000, maze: 100_000, stroop: 10_000, numbers: 5_000,
  penalty: 2_000, archery: 5_000, bubbles: 100_000, whack: 10_000, reaction: 2_500, fishing: 3_000,
});

/** أقل زمن لعب حقيقي قبل قبول مكافأة/نتيجة مصنّفة (جلسة خادمية أحادية الاستخدام). */
export const PLAY_SESSION_MIN_MS = Object.freeze({ xo: 4_000, memory: 4_000, slide: 4_000, chess: 10_000 });
export const PLAY_SESSION_DEFAULT_MIN_MS = 8_000;
export const PLAY_SESSION_TTL_MS = 2 * 60 * 60 * 1000;
/** سقف صعود تصنيف الشطرنج ضد البوت في اليوم (نتائج الغرف الخادمية لا تخضع له). */
export const CHESS_BOT_DAILY_GAIN_CAP = 60;

export const WEB_GAMES = {
  doom: { file: "doom.html", title: "DOOM MAZE 3D", icon: "🔥", desc: "متاهة ثلاثية الأبعاد" },
  domino: { file: "domino.html", title: "دومينو MUSASHI", icon: "🁢", desc: "دومينو ضد الكمبيوتر" },
  rg_domino: { file: "html20/domino.html", title: "دومينو", icon: "🁢", desc: "دومينو ضد الكمبيوتر" },
  rg_tictactoe: { file: "html20/tictactoe.html", title: "إكس-أو", icon: "❌", desc: "إكس-أو ضد الكمبيوتر" },
  rg_connect4: { file: "html20/connect4.html", title: "أربعة في صف", icon: "🔴", desc: "صف أربعة" },
  rg_memory: { file: "html20/memory.html", title: "الذاكرة", icon: "🧠", desc: "طابق البطاقات" },
  rg_snake: { file: "html20/snake.html", title: "الثعبان", icon: "🐍", desc: "الثعبان الكلاسيكي" },
  rg_2048: { file: "html20/game2048.html", title: "2048", icon: "🔢", desc: "ادمج الأرقام" },
  rg_password: { file: "html20/password.html", title: "كلمة السر", icon: "🔑", desc: "خمن كلمة السر" },
  rg_quiz: { file: "html20/quiz.html", title: "مسابقة ثقافية", icon: "❔", desc: "أسئلة ثقافية" },
  rg_hangman: { file: "html20/hangman.html", title: "الرجل المشنوق", icon: "🎈", desc: "خمن الكلمة" },
  rg_mines: { file: "html20/minesweeper.html", title: "كاسحة الألغام", icon: "💣", desc: "تجنب الألغام" },
  rg_sudoku: { file: "html20/sudoku.html", title: "سودوكو", icon: "🧩", desc: "سودوكو" },
  rg_chess: { file: "html20/chess.html", title: "الشطرنج", icon: "♟️", desc: "شطرنج ضد الكمبيوتر" },
  rg_checkers: { file: "html20/checkers.html", title: "الداما", icon: "⚫", desc: "داما" },
  rg_rps: { file: "html20/rps.html", title: "حجر ورقة مقص", icon: "✊", desc: "ضد الكمبيوتر" },
  rg_breakout: { file: "html20/breakout.html", title: "تكسير الطوب", icon: "🧱", desc: "مضرب وكرة" },
  rg_pong: { file: "html20/pong.html", title: "بينغ بونغ", icon: "🏓", desc: "بينغ بونغ" },
  rg_numbers: { file: "html20/numbers.html", title: "ترتيب الأرقام", icon: "🔢", desc: "رتب الأرقام" },
  rg_math: { file: "html20/math.html", title: "سرعة الحساب", icon: "⚡", desc: "احسب بسرعة" },
  rg_simon: { file: "html20/simon.html", title: "سيمون", icon: "🎨", desc: "كرر الألوان" },
  rg_target: { file: "html20/target.html", title: "اضرب الهدف", icon: "🎯", desc: "اضرب الأهداف" },
  xo: { file: "xo.html", title: "اكس او", icon: "❌", desc: "اكس او ضد البوت" },
  sonic: { file: "sonic.html", title: "سونيك العدّاء", icon: "💨", desc: "جري بلا توقف" },
  snake: { file: "snake.html", title: "الثعبان", icon: "🐍", desc: "كلاسيك الثعبان" },
  memory: { file: "memory.html", title: "الذاكرة", icon: "🧠", desc: "اختبر ذاكرتك" },
  gacha: { file: "gacha.html", title: "بوابة الغاتشا", icon: "🎴", desc: "اسحب شخصيات الأنمي بسحب حقيقية" },
  connect4: { file: "connect4.html", title: "كونكت فور", icon: "🔴", desc: "أربع على التوالي" },
  rps: { file: "rps.html", title: "حجر ورقة مقص", icon: "✊", desc: "ضد البوت أو الأصدقاء" },
  trivia: { file: "trivia.html", title: "ترافيا جماعي", icon: "🧠", desc: "غرفة حتى 8 لاعبين" },
  chess: { file: "chess-unified/index.html", title: "شطرنج", icon: "♟️", desc: "شطرنج واحد: محرك 1-10 وغرف وألغاز وتحليل وتصنيف" },
  arcade2: { file: "arcade-v2.html", title: "أركيد موساشي", icon: "🕹️", desc: "سودوكو و2048 وثعبان وتتريس وأكثر" },
  flappy: { file: "flappy.html", title: "الطائر", icon: "🐦", desc: "رفرف واعبر بين الأنابيب" },
  breakout: { file: "breakout.html", title: "كسر الطوب", icon: "🧱", desc: "مضرب وكرة ضد جدار الطوب" },
  fruit: { file: "fruit.html", title: "قاطع الفواكه", icon: "🍉", desc: "قطّع الفواكه وتجنّب القنابل" },
  racer: { file: "racer.html", title: "سباق الطريق", icon: "🏎️", desc: "تفادَ السيارات على الطريق" },
  stack: { file: "stack.html", title: "برج المكعبات", icon: "🗼", desc: "ابنِ أعلى برج مكعبات" },
  invaders: { file: "invaders.html", title: "دفاع النجوم", icon: "👾", desc: "صدّ موجات الغزاة من الفضاء" },
  slide: { file: "slide.html", title: "لغز الانزلاقي", icon: "🧩", desc: "رتّب البلاطات المنزلقة" },
  stars: { file: "party.html", title: "صيد النجوم", icon: "⭐", desc: "انقر النجوم قبل أن تهرب" },
  gems: { file: "party.html", title: "جواهر موساشي", icon: "💎", desc: "طابِق ثلاث جواهر أو أكثر" },
  simon: { file: "party.html", title: "ذاكرة الألوان", icon: "🎨", desc: "كرّر تسلسل الألوان" },
  basket: { file: "party.html", title: "رميات السلة", icon: "🏀", desc: "اسحب وارمِ في السلة" },
  maze: { file: "party.html", title: "متاهة الكنز", icon: "🗺️", desc: "اجمع الجواهر واخرج من المتاهة" },
  stroop: { file: "party.html", title: "ألوان مخادعة", icon: "🌈", desc: "انقر لون الحبر لا الكلمة" },
  numbers: { file: "party.html", title: "ترتيب الأرقام", icon: "🔢", desc: "انقر ١ إلى ٢٥ بالترتيب" },
  penalty: { file: "party2.html", title: "ركلات الجزاء", icon: "⚽", desc: "خادع الحارس في خمس ركلات" },
  archery: { file: "party2.html", title: "رماية القوس", icon: "🏹", desc: "أطلق السهم فوق مركز الهدف" },
  bubbles: { file: "party2.html", title: "فقاعات موساشي", icon: "🫧", desc: "فجّر مجموعات الفقاعات الملونة" },
  whack: { file: "party2.html", title: "صيد الخلد", icon: "🦫", desc: "اضرب الخلد وتجنّب القنبلة" },
  reaction: { file: "party2.html", title: "سرعة البرق", icon: "⚡", desc: "انقر عند الأخضر بأسرع رد فعل" },
  fishing: { file: "party2.html", title: "صيد السمك", icon: "🎣", desc: "أوقف المؤشر في المنطقة الخضراء" },
};

export const DEFAULT_GAMES_PORT = Number(process.env.GAMES_PORT || process.env.PORT || 3000); // منفذ الاستضافة العام PORT يُحترم — تجاهله كان سبب 502

function scoreStore() {
  global.webGameScores ??= new Map();
  if (!global.webGameScoresHydrated) {
    global.webGameScoresHydrated = true;
    try {
      const saved = global.db?.webGameBoards;
      if (saved && typeof saved === "object" && !Array.isArray(saved)) {
        for (const [key, board] of Object.entries(saved)) {
          if (Array.isArray(board) && !global.webGameScores.has(key)) global.webGameScores.set(key, board);
        }
      }
    } catch {}
  }
  return global.webGameScores;
}

/** تصفير حالة الاختبار (الذاكرة + إعادة التحميل من UltraDB). */
export function resetWebScoresRuntime() {
  global.webGameScores = new Map();
  global.webGameScoresHydrated = false;
}

function boardKey(game, chat) {
  return `${normalizeGame(game)}|${chat || "خاص"}`;
}

function isValidGame(game) {
  // chesslegend اسم قديم للشطرنج نفسه — يبقى صالحًا للنبض/النقاط ويُطبَّع إلى chess
  return typeof game === "string" && (Object.hasOwn(WEB_GAMES, game) || game === "chesslegend");
}
const normalizeGame = (game) => (game === "chesslegend" ? "chess" : game);

function cleanText(value, maxLen) {
  return String(value || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, maxLen);
}

/** عدد صحيح ≥0 بصرامة (رقم أو نص أرقام) — [100] و-5 و10.5 وtrue تُرفض لا تُحوَّل. */
function strictNonNegativeInt(raw) {
  if (raw === 0 || raw === "0") return 0;
  return strictPositiveInt(raw);
}

function todayKey(now = Date.now()) {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

/** جائزة مون لنتيجة قياسية جديدة — بسقف يومي إجمالي وقفل ضد التزامن. */
export async function grantGameCookieReward(jid, points, { now = Date.now() } = {}) {
  if (!Number.isSafeInteger(points) || points <= 0) return 0;
  const amount = Math.min(GAME_REWARD_MAX_PER_SCORE, Math.max(5, Math.floor(points / 20)));
  const { locked, result } = await withLock(`games:reward:${jid}`, () => {
    const user = global.db?.users?.[jid];
    if (!user) return { ok: false, reward: 0 };
    user.webGames ??= {};
    const day = todayKey(now);
    if (user.webGames.rewardDay !== day) {
      user.webGames.rewardDay = day;
      user.webGames.rewardToday = 0;
    }
    const usedRaw = Number(user.webGames.rewardToday || 0);
    const used = Number.isFinite(usedRaw) ? Math.min(GAME_REWARD_DAILY_CAP, Math.max(0, Math.trunc(usedRaw))) : GAME_REWARD_DAILY_CAP;
    const granted = Math.max(0, Math.min(amount, GAME_REWARD_DAILY_CAP - used));
    if (granted <= 0) return { ok: true, reward: 0 };
    user.webGames.rewardToday = used + granted;
    creditBalance(user, granted, { source: "webgame:score" });
    global.db?.touch?.();
    return { ok: true, reward: granted };
  });
  if (locked) return 0;
  return result?.reward || 0;
}

/* طابور تسجيل نتائج لكل لاعب+لعبة: إرسالان متزامنان لنفس الرقم القياسي
   كانا يقرآن prevBest نفسه ويمنحان المكافأة مرتين (السقف اليومي وحده حدّهما).
   التسلسل هنا يجعل الثاني يرى أفضل نتيجة محدّثة فلا مكافأة مكررة. */
const scoreQueues = new Map();
function enqueueScore(key, fn) {
  const prev = scoreQueues.get(key) || Promise.resolve();
  const run = prev.then(fn, fn);
  const tail = run.then(() => {}, () => {});
  scoreQueues.set(key, tail);
  tail.then(() => { if (scoreQueues.get(key) === tail) scoreQueues.delete(key); });
  return run;
}

/**
 * تسجيل نتيجة لاعب في لوحة نقاط لعبة/محادثة معيّنة (ذاكرة + أفضل نتيجة في UltraDB).
 * المكافأة على أفضل نتيجة عالمية للاعب في اللعبة (لا أفضل نتيجة في هذه
 * المحادثة — تغيير المحادثة كان يعيد منح مكافأة نفس الرقم)، وبسقف نقاط
 * اللعبة نفسه المطبق في HTTP حتى للنداءات الداخلية.
 */
export async function recordWebScore(input, opts = {}) {
  const whoKey = cleanText(input?.player, 64) || "مجهول";
  const gameKey = isValidGame(input?.game) ? normalizeGame(input.game) : "invalid";
  return enqueueScore(`${whoKey}|${gameKey}`, () => recordWebScoreLocked(input, opts));
}

async function recordWebScoreLocked({ game, chat, player, name, score }, { rewardEligible = true } = {}) {
  if (!isValidGame(game)) return { ok: false, reason: "لعبة غير معروفة" };
  const value = strictNonNegativeInt(score);
  if (value === null) return { ok: false, reason: "نتيجة غير صالحة" };
  const canonical = normalizeGame(game); // chesslegend = chess: أفضل نتيجة واحدة لا اثنتان
  const points = Math.min(value, GAME_SCORE_CAPS[canonical] ?? 100_000);
  const who = cleanText(player, 64) || "مجهول";
  const displayName = displayJid(who, cleanText(name, 32)); // اسم آمن أو مقنّع
  const chatId = cleanText(chat, 64);

  const store = scoreStore();
  const key = boardKey(canonical, chatId);
  const board = store.get(key) ?? [];
  const boardPrevBest = board.filter((e) => e.player === who).reduce((max, e) => Math.max(max, e.score), 0);
  const storedBestRaw = Number(global.db?.users?.[who]?.webGames?.[canonical]);
  const storedBest = Number.isFinite(storedBestRaw) ? Math.max(0, Math.trunc(storedBestRaw)) : 0;
  const prevBest = Math.max(boardPrevBest, storedBest);
  const entry = { player: who, name: displayName, score: points, at: Date.now() };
  board.push(entry);
  board.sort((a, b) => b.score - a.score || a.at - b.at);
  if (board.length > MAX_ENTRIES_PER_BOARD) board.length = MAX_ENTRIES_PER_BOARD;
  store.set(key, board);

  try {
    if (global.db) {
      global.db.webGameBoards ??= {};
      global.db.webGameBoards[key] = board;
      global.db.touch?.();
    }
  } catch {}

  const rank = board.filter((e) => e.score > points).length + 1;
  let reward = 0;
  try {
    if (global.db?.users) {
      global.db.users[who] ??= {};
      global.db.users[who].webGames ??= {};
      const games = global.db.users[who].webGames;
      if (points > prevBest) {
        games[canonical] = points;
        games[`${canonical}_at`] = entry.at;
      }
      // المكافأة من HTTP مشروطة بجلسة لعب خادمية (rewardEligible) — النداء
      // الداخلي الموثوق يبقى كما هو. النتيجة نفسها تُحفظ في اللوحة دائمًا.
      if (rewardEligible && points > prevBest) reward = await grantGameCookieReward(who, points);
      global.db.touch?.();
    }
  } catch {}

  return {
    ok: true,
    rank,
    total: board.length,
    best: Math.max(points, prevBest),
    isNewBest: points > prevBest,
    reward,
  };
}

export function getWebScores(game, chat, topN = 10) {
  if (!isValidGame(game)) return [];
  const board = scoreStore().get(boardKey(game, chat)) ?? [];
  return board.slice(0, Math.max(1, topN));
}

export function getWebLeaderboard(game, chat, { topN = 10 } = {}) {
  const meta = WEB_GAMES[game];
  if (!meta) return null;
  const board = getWebScores(game, chat, topN);
  if (!board.length) return null;
  const medals = ["🥇", "🥈", "🥉"];
  const lines = board.map((entry, i) => {
    const medal = medals[i] || ` ${i + 1}.`;
    const who = displayJid(entry.player, entry.name);
    return `${medal} ${who} — *${entry.score}* نقطة`;
  });
  return [
    `${meta.icon} *لوحة نقاط ${meta.title}* ${meta.icon}`,
    ...lines,
    "",
    "𝐁𝐘┇AHMED MAGDI",
  ].join("\n");
}


/* ══════════ جلسات لعب خادمية (ضد النتائج الملفقة) ══════════
 * الصفحة تطلب جلسة عند بدء اللعب (POST /api/games/session) وترسل معرّفها مع
 * النتيجة. الجلسة مربوطة بهوية التوكن واللعبة (ومستوى الشطرنج)، أحادية
 * الاستخدام، ولا تُقبل قبل أقل زمن لعب معقول. بلا جلسة صالحة: النتيجة
 * تُحفظ في اللوحة بلا مكافأة، ونتيجة الشطرنج ضد البوت لا تُصنَّف. */
function playSessionStore() {
  global.__mstPlaySessions ??= new Map();
  return global.__mstPlaySessions;
}

export function playSessionMinMs(game) {
  return PLAY_SESSION_MIN_MS[normalizeGame(game)] ?? PLAY_SESSION_DEFAULT_MIN_MS;
}

export function startPlaySession(jid, game, { level = null, now = Date.now() } = {}) {
  if (!jid || !isValidGame(game)) return null;
  const store = playSessionStore();
  for (const [id, sess] of store) if (now > sess.expiresAt) store.delete(id);
  // حدّ للجلسات المفتوحة لكل لاعب حتى لا تُخزَّن جلسات جاهزة للتلفيق الجماعي
  const mine = [...store.entries()].filter(([, sess]) => sess.jid === jid);
  for (const [id] of mine.slice(0, Math.max(0, mine.length - 4))) store.delete(id);
  const sessionId = randomBytes(24).toString("hex");
  store.set(sessionId, {
    jid: String(jid), game: normalizeGame(game),
    level: level === null ? null : strictPositiveInt(level),
    startedAt: now, expiresAt: now + PLAY_SESSION_TTL_MS,
  });
  return { sessionId, minMs: playSessionMinMs(game) };
}

/**
 * فحص جلسة دون استهلاكها إلا عند القبول النهائي (consume=true).
 * يعيد { ok, ageMs } أو { ok:false, reason: "missing"|"mismatch"|"too_young"|"expired" }.
 */
export function checkPlaySession(sessionId, jid, game, { level = null, minMs = null, now = Date.now(), consume = false } = {}) {
  const store = playSessionStore();
  const sess = typeof sessionId === "string" ? store.get(sessionId) : null;
  if (!sess) return { ok: false, reason: "missing" };
  if (now > sess.expiresAt) { store.delete(sessionId); return { ok: false, reason: "expired" }; }
  if (sess.jid !== String(jid) || sess.game !== normalizeGame(game)) return { ok: false, reason: "mismatch" };
  if (level !== null && sess.level !== null && sess.level !== level) return { ok: false, reason: "mismatch" };
  const ageMs = now - sess.startedAt;
  if (ageMs < (minMs ?? playSessionMinMs(game))) return { ok: false, reason: "too_young", ageMs };
  if (consume) store.delete(sessionId);
  return { ok: true, ageMs, level: sess.level };
}

async function handlePlaySessionStart(payload, res) {
  const token = verifyWebToken(String(payload?.token || ""));
  if (!token.ok) return sendJson(res, 401, { ok: false, error: token.reason });
  const jid = token.payload.u;
  if (!jid) return sendJson(res, 400, { ok: false, error: "معرّف لاعب غير صالح" });
  const game = cleanText(payload?.game, 24);
  if (!isValidGame(game)) return sendJson(res, 400, { ok: false, error: "لعبة غير معروفة" });
  let level = null;
  if (normalizeGame(game) === "chess" && payload?.level !== undefined) {
    level = strictPositiveInt(payload.level);
    if (level === null || level > 10) return sendJson(res, 400, { ok: false, error: "مستوى شطرنج غير صالح" });
  }
  const started = startPlaySession(jid, game, { level });
  if (!started) return sendJson(res, 400, { ok: false, error: "تعذّر بدء جلسة اللعب" });
  markWebGameActive(game, token.payload.c || "");
  return sendJson(res, 200, { ok: true, ...started });
}

/**
 * بناء رابط لعبة ويب موقّع — يُفتح بمتصفح واتساب الداخلي عبر زر open_webview.
 * العنوان العام فقط (GAMES_URL/PUBLIC_WEB_URL بشهادة HTTPS) — بدون أي IP داخلي؛
 * عند غياب عنوان صالح تُعاد null وتتخلّى الواجهات عن الزر والرابط النصي معاً.
 */
export function gameLink(game, chatId, sender, pushName = "") {
  // توكن مقيّد بنطاق الألعاب، ساعة واحدة، و?t= فقط داخل زر CTA — لا رقم/اسم في URL
  return scopedWebLink(publicWebBase(), `/games/${game}`, { u: sender, c: chatId, scope: game === "gacha" ? "gacha" : "games" });
}

/** رابط متجر الأسلحة الموقّع (نفس نمط bankLink — HMAC باسم المُصدِر والمحادثة). */
export function weaponsLink(chatId, sender, pushName = "") {
  return scopedWebLink(publicWebBase(), "/weapons", { u: sender, c: chatId, scope: "weapons" });
}

/** رابط هاب الألعاب الموحّد (نفس نمط bankLink — HMAC باسم المُصدِر والمحادثة). */
export function hubLink(chatId, sender, pushName = "") {
  return scopedWebLink(publicWebBase(), "/hub", { u: sender, c: chatId, scope: "games" });
}

/** رابط لوحة المطور الموقَّع (token مربوط بالمالك — الويب يتحقق أنه مالك). */
export function devLink(chatId, sender, pushName = "") {
  return scopedWebLink(publicWebBase(), "/dev", { u: sender, c: chatId || "dev", scope: "dev" });
}

/** رابط صفحة كازينو (روليت/ألغام) الموقَّع. */
export function casinoLink(page, chatId, sender, pushName = "") {
  if (!["roulette", "mines"].includes(page)) return null;
  return scopedWebLink(publicWebBase(), `/${page}`, { u: sender, c: chatId, scope: "casino" });
}

function cleanLinkAliases(aliases) {
  if (!Array.isArray(aliases)) return [];
  const out = [];
  for (const a of aliases) {
    if (typeof a === "string" && a.includes("@") && !out.includes(a)) out.push(a);
  }
  return out.slice(0, 6);
}

/** رابط الشطرنج الموحّد الوحيد /chess/ (HMAC موقّع) — الاسم القديم يبقى للتوافق. */
export function chessStandaloneLink(chatId, sender, pushName = "", aliases = []) {
  return scopedWebLink(publicWebBase(), "/chess/", { u: sender, c: chatId, scope: "games", a: cleanLinkAliases(aliases) });
}

export const chessLink = chessStandaloneLink;

/** سطر الشطرنج الموحّد — بلا رابط خام؛ الفتح من زر CTA. */
export function chessStandaloneLine(chatId, sender, pushName = "") {
  const link = chessStandaloneLink(chatId, sender, pushName);
  if (!link) return "";
  return `
♟ *الشطرنج الموحّد:* افتحه من زر CTA الأخضر، أو أعد إرسال *.شطرنج* إن لم يظهر الزر.`;
}

/** سطر «نسخة ويب» — بلا رابط خام/توكن؛ الفتح من زر CTA. */
export function webPlayLine(game, chatId, sender, pushName = "") {
  if (!isValidGame(game)) return "";
  const link = gameLink(game, chatId, sender, pushName);
  if (!link) return "";
  return `
🎮 *نسخة ويب فورية:* افتحها من زر CTA الأخضر بالأسفل — إن لم يظهر الزر حدّث واتساب وأعد إرسال الأمر.`;
}

/**
 * تتبّع فتح صفحات الألعاب في الويب: عندما يفتح لاعب رابط لعبة بتوكن صالح مرتبط بمحادثة،
 * نُسجّل (اللعبة + المحادثة) كنشطة حديثاً — تستخدمه مؤقتات الإلغاء في وحدات الألعاب
 * لتحذف الطاولة النصية بصمت بدل إرسال رسالة «تم إلغاء لعبة ... تلقائياً».
 */
export const WEB_GAME_ACTIVE_WINDOW_MS = 10 * 60 * 1000;

export function markWebGameActive(game, chatId, { now = Date.now() } = {}) {
  if (!isValidGame(game)) return false;
  global.__mstWebGameActive ??= new Map();
  global.__mstWebGameActive.set(`${normalizeGame(game)}|${chatId || ""}`, now);
  return true;
}

export function wasWebGameActiveRecently(game, chatId, { now = Date.now(), windowMs = WEB_GAME_ACTIVE_WINDOW_MS } = {}) {
  const key = `${normalizeGame(game)}|${chatId || ""}`;
  const at = global.__mstWebGameActive?.get?.(key);
  if (!at) return false;
  if (now - at > windowMs) {
    global.__mstWebGameActive.delete(key);
    return false;
  }
  return true;
}

/** نبض جلسة الويب: صفحات الألعاب ترسله دورياً ليمنع مؤقتات الإلغاء في المحادثة من قتل الغرفة أثناء اللعب. */
export const WEB_GAME_HEARTBEAT_MS = 60 * 1000;

async function handleGamesHeartbeat(payload, res) {
  const token = verifyWebToken(String(payload?.token || ""));
  if (!token.ok) return sendJson(res, 401, { ok: false, error: token.reason });
  const game = cleanText(payload?.game, 24);
  if (!isValidGame(game)) return sendJson(res, 400, { ok: false, error: "لعبة غير معروفة" });
  markWebGameActive(game, token.payload.c || "");
  return sendJson(res, 200, { ok: true, windowMs: WEB_GAME_ACTIVE_WINDOW_MS });
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(body);
}

function serveGameFile(res, name) {
  const meta = WEB_GAMES[name];
  if (!meta) return sendJson(res, 404, { ok: false, error: "اللعبة غير موجودة" });
  const filePath = path.join(WEBGAMES_DIR, meta.file);
  if (!filePath.startsWith(WEBGAMES_DIR) || !fs.existsSync(filePath)) {
    return sendJson(res, 404, { ok: false, error: "ملف اللعبة غير موجود" });
  }
  const html = injectBuildVersion(fs.readFileSync(filePath, "utf8"));
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    ...NO_STORE_HEADERS,
    "Content-Security-Policy": INLINE_PAGE_CSP,
    "X-Content-Type-Options": "nosniff",
  });
  res.end(html);
}

const STANDALONE_PAGES = {
  hub: "hub.html",
  roulette: "roulette.html",
  mines: "mines.html",
  dev: "dev.html",
  "music-admin": "music-admin.html",
};

function serveStandalonePage(res, name) {
  const file = STANDALONE_PAGES[name];
  if (!file) return sendJson(res, 404, { ok: false, error: "الصفحة غير موجودة" });
  const filePath = path.join(WEBGAMES_DIR, file);
  if (!filePath.startsWith(WEBGAMES_DIR) || !fs.existsSync(filePath)) {
    return sendJson(res, 404, { ok: false, error: "ملف الصفحة غير موجود" });
  }
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    ...NO_STORE_HEADERS,
    "Content-Security-Policy": INLINE_PAGE_CSP,
    "X-Content-Type-Options": "nosniff",
  });
  return res.end(injectBuildVersion(fs.readFileSync(filePath, "utf8")));
}

// ── الشطرنج الموحّد /chess/ — قائمة بيضاء صارمة، بلا مسارات متغيرة ──
const CHESS_UNIFIED_DIR = path.join(WEBGAMES_DIR, "chess-unified");
const CHESS_UNIFIED_FILES = new Map([
  ["", "text/html; charset=utf-8"],
  ["index.html", "text/html; charset=utf-8"],
  ["style.css", "text/css; charset=utf-8"],
  ["app.js", "text/javascript; charset=utf-8"],
  ["chess-ui-core.js", "text/javascript; charset=utf-8"],
]);

function serveChessUnified(res, name) {
  const contentType = CHESS_UNIFIED_FILES.get(String(name || ""));
  if (!contentType) return sendJson(res, 404, { ok: false, error: "الملف غير موجود" });
  const filePath = path.join(CHESS_UNIFIED_DIR, String(name || "index.html"));
  if (!filePath.startsWith(CHESS_UNIFIED_DIR) || !fs.existsSync(filePath)) {
    return sendJson(res, 404, { ok: false, error: "الملف غير موجود" });
  }
  const isHtml = contentType.startsWith("text/html");
  res.writeHead(200, {
    "Content-Type": contentType,
    ...NO_STORE_HEADERS,
    ...(isHtml ? { "Content-Security-Policy": INLINE_PAGE_CSP } : {}),
    "X-Content-Type-Options": "nosniff",
  });
  return res.end(isHtml
    ? injectBuildVersion(fs.readFileSync(filePath, "utf8"))
    : fs.readFileSync(filePath));
}

/* تحويل قانوني/قديم بلا بيانات: يُسقط c/u/n دائمًا ويحفظ t وبقية الاستعلام
   غير الهوياتي (mode/room…). الهدف نفسه يفرض بوابة التوكن المقيّد، فالتحويل
   قبل البوابة لا يمنح وصولًا — توكن قديم/غير صالح يُرفض عند الهدف. */
function cleanRedirectTarget(target) {
  try {
    const u = new URL(target, "http://localhost");
    u.searchParams.delete("c"); u.searchParams.delete("u"); u.searchParams.delete("n");
    if (u.searchParams.get("token") && u.searchParams.get("token") === u.searchParams.get("t")) {
      u.searchParams.delete("token");
    }
    return u.pathname + (u.search ? u.search : "") + u.hash;
  } catch { return target; }
}

/** إعادة توجيه مسارات الشطرنج القديمة إلى الموحّد مع حفظ التوكن/الغرفة فقط. */
function redirectLegacyChess(req, res, url) {
  const target = legacyChessRedirect(url.pathname, url.search);
  if (!target) return false;
  try {
    const t = url.searchParams.get("t") || "";
    if (t && isScopedWebToken(t)) {
      const token = verifyScopedWebToken(t);
      if (token.ok && token.payload.scope === "games") markWebGameActive("chess", token.payload.c || "");
    }
  } catch {}
  res.writeHead(302, {
    Location: cleanRedirectTarget(target),
    "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
  });
  res.end();
  return true;
}

function serveMusashiUi(res) {
  const file = path.join(WEBGAMES_DIR, "musashi-ui.js");
  if (!fs.existsSync(file)) return sendJson(res, 404, { ok: false, error: "الملف غير موجود" });
  // اسم غير مُبصّم: no-store صريح + منع كاش CDN، والمرجع في HTML يحمل ?v=<build>
  res.writeHead(200, {
    "Content-Type": "text/javascript; charset=utf-8",
    ...NO_STORE_HEADERS,
    "X-Content-Type-Options": "nosniff",
  });
  return res.end(fs.readFileSync(file));
}

function serveMusicAdminScript(res) {
  const file = path.join(WEBGAMES_DIR, "music-admin.js");
  if (!fs.existsSync(file)) return sendJson(res, 404, { ok: false, error: "الملف غير موجود" });
  res.writeHead(200, {
    "Content-Type": "text/javascript; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  return res.end(fs.readFileSync(file));
}

const MUSASHI_WEB_ASSET = /^(?:img(?:[1-9]|1[0-9]|20)|musashi[1-3]|sunset-samurai)\.webp$/;

function serveMusashiAsset(res, name) {
  if (!MUSASHI_WEB_ASSET.test(name)) return sendJson(res, 404, { ok: false, error: "الصورة غير موجودة" });
  const file = path.join(WEBGAMES_DIR, "musashi-assets", name);
  if (!fs.existsSync(file)) return sendJson(res, 404, { ok: false, error: "الصورة غير موجودة" });
  res.writeHead(200, {
    "Content-Type": "image/webp",
    "Cache-Control": "public, max-age=604800, immutable",
    "X-Content-Type-Options": "nosniff",
  });
  return res.end(fs.readFileSync(file));
}

// خطوط الويب المسموح تقديمها لصفحات الويب الداخلية (قائمة بيضاء صارمة — لا مسارات متغيرة).
const UI_FONT_FILES = new Map([
  ["Almarai-Regular.ttf", "font/ttf"],
  ["Almarai-Bold.ttf", "font/ttf"],
  ["Almarai-ExtraBold.ttf", "font/ttf"],
]);

function serveUiFont(res, name) {
  const contentType = UI_FONT_FILES.get(name);
  if (!contentType) return sendJson(res, 404, { ok: false, error: "الملف غير موجود" });
  const file = path.join(__dirname, "..", "fonts", name);
  if (!fs.existsSync(file)) return sendJson(res, 404, { ok: false, error: "الملف غير موجود" });
  res.writeHead(200, {
    "Content-Type": contentType,
    "Cache-Control": "public, max-age=604800",
    "X-Content-Type-Options": "nosniff",
  });
  return res.end(fs.readFileSync(file));
}

function serveChessLegend(res) {
  const file = path.join(__dirname, "chess", "legend.js");
  if (!fs.existsSync(file)) return sendJson(res, 404, { ok: false, error: "الملف غير موجود" });
  res.writeHead(200, {
    "Content-Type": "text/javascript; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  return res.end(fs.readFileSync(file));
}

function serveChessEngine(res) {
  const file = path.join(__dirname, "..", "core", "chessEngine.js");
  if (!fs.existsSync(file)) return sendJson(res, 404, { ok: false, error: "الملف غير موجود" });
  res.writeHead(200, {
    "Content-Type": "text/javascript; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  return res.end(fs.readFileSync(file));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function resolveGachaJid(raw) {
  const value = cleanText(raw, 64);
  if (!value) return null;
  if (value.endsWith("@s.whatsapp.net")) return value;
  if (/^\d{6,20}$/.test(value)) return `${value}@s.whatsapp.net`;
  return null;
}

function trimRoll(roll) {
  const s = roll.stats || {};
  return {
    name: cleanText(s.name, 48),
    anime: cleanText(s.anime, 48),
    element: cleanText(s.element, 24),
    rarity: cleanText(s.rarity, 16),
    stars: cleanText(s.rarityMeta?.stars, 12),
    power: Number(s.power || 0),
    level: Number(s.level || 1),
    isNew: Boolean(roll.isNew),
    isDuplicate: Boolean(roll.isDuplicate),
    bannerResult: cleanText(roll.bannerResult, 40) || null,
    hitHardPity: Boolean(roll.hitHardPity),
    hitSoftPity: Boolean(roll.hitSoftPity),
    constellationLevel: cleanText(s.constellationLevel, 8) || null,
  };
}

async function handleGachaState(url, res) {
  const token = verifyWebToken(url.searchParams.get("token") || "");
  if (!token.ok) return sendJson(res, 401, { ok: false, error: token.reason });
  const jid = token.payload.u;
  if (!jid) return sendJson(res, 400, { ok: false, error: "معرّف لاعب غير صالح" });
  const g = await import("../core/gacha.js");
  const pity = g.getPityStatus(jid);
  const collection = g.getCollection(jid);
  const user = global.db?.users?.[jid] || {};
  const banner = pity.banner;
  return sendJson(res, 200, {
    ok: true,
    user: {
      name: displayJid(jid, cleanText(user.name, 32)),
      cookies: walletOf(user),
    },
    pity: {
      legendPity: pity.legendPity,
      legendHardPity: pity.legendHardPity,
      legendSoftPity: pity.legendSoftPity,
      inSoftPity: pity.inSoftPity,
      epicPity: pity.epicPity,
      epicHardPity: pity.epicHardPity,
      guaranteedFeatured: pity.guaranteedFeatured,
      radianceReady: pity.radianceReady,
      starDust: pity.starDust,
      totalPulls: pity.totalPulls,
      pullsUntilHardPity: pity.pullsUntilHardPity,
    },
    banner: {
      id: banner.id,
      title: banner.title,
      desc: banner.desc,
      featuredChar: {
        name: banner.featuredChar.name,
        anime: banner.featuredChar.anime,
        element: banner.featuredChar.element,
        rarity: banner.featuredChar.rarity,
      },
      featuredEpics: banner.featuredEpics.map((c) => ({ name: c.name, rarity: c.rarity })),
    },
    // النسب المعلنة من أوزان البوابات نفسها (كانت في تبويب عشائر الغاتشا فقط)
    tiers: Object.values(g.GACHA_TIERS).map((t) => ({
      key: t.key,
      label: t.label,
      cost: t.cost,
      minLevel: t.minLevel,
      pityEligible: Boolean(t.pityEligible),
      multiCost: Math.round(t.cost * 10 * g.MULTI_PULL_DISCOUNT),
      rates: tierRates(t, g.RARITIES),
    })),
    favoriteUid: collection.favoriteUid || null,
    // سجل السحوبات (كان في تبويب العشائر فقط) — نفس user.gacha.pullHistory
    history: g.getPullHistory(jid, 20).map((h) => ({
      name: cleanText(h.name, 48),
      rarity: cleanText(h.rarity, 16),
      badge: cleanText(g.RARITIES[h.rarity]?.badge || h.rarity, 24),
      tier: cleanText(h.tier, 24),
      pityAtPull: Number(h.pityAtPull || 0),
      isNew: !h.isDuplicate,
      at: Number(h.at || 0),
    })),
    collection: collection.characters.slice(0, 120).map((c) => ({
      index: Number(c.index || 0),
      uid: cleanText(c.uid, 64),
      name: cleanText(c.name, 48),
      rarity: cleanText(c.rarity, 16),
      badge: cleanText(g.RARITIES[c.rarity]?.badge || c.rarity, 24),
      element: cleanText(c.element, 24),
      level: Number(c.level || 1),
      awakening: Number(c.awakening || 0),
      atk: Number(c.atk || 0),
      def: Number(c.def || 0),
      power: Number(c.power || 0),
      isFavorite: Boolean(c.isFavorite),
    })),
    develop: {
      materials: {
        essence: Number(collection.materials?.essence || 0),
        spiritStone: Number(collection.materials?.spiritStone || 0),
        dragonCore: Number(collection.materials?.dragonCore || 0),
        starDust: Number(collection.starDust || 0),
      },
      artifacts: g.getUserArtifacts(jid).artifacts.slice(0, 60).map((a) => ({
        index: Number(a.index || 0),
        icon: a.slotMeta?.icon || "💠",
        slot: cleanText(a.slotMeta?.name || a.slot, 16),
        set: cleanText(a.setMeta?.name || "", 32),
        rarity: cleanText(a.rarity, 16),
        badge: cleanText(a.rarMeta?.badge || "", 12),
        level: Number(a.level || 0),
        mainLabel: cleanText(a.mainLabel || "", 32),
        equipped: Boolean(a.equipped),
      })),
    },
  });
}

async function handleGachaPull(payload, res) {
  const token = verifyWebToken(String(payload?.token || ""));
  if (!token.ok) return sendJson(res, 401, { ok: false, error: token.reason });
  const jid = token.payload.u;
  if (!jid) return sendJson(res, 400, { ok: false, error: "معرّف لاعب غير صالح" });
  const count = payload?.count === 10 ? 10 : payload?.count === 1 || payload?.count === undefined ? 1 : null;
  if (count === null) return sendJson(res, 400, { ok: false, error: "عدد السحوبات يجب أن يكون 1 أو 10." });
  const g = await import("../core/gacha.js");
  const tier = cleanText(payload?.tier, 24) || "برونزي";
  // منع تكرار مشترك: نفس المفتاح (نقرة مزدوجة/إعادة إرسال/مدخل قديم) لا يخصم مرتين
  const outcome = await runGachaPullIdempotent(jid, payload?.idempotencyKey, async () => {
    const result = count === 10
      ? await g.pullMultiCharacters(jid, { tier, count: 10 })
      : await g.pullCharacter(jid, { tier });
    if (!result?.ok) return { ok: false, error: String(result?.error || "تعذّر تنفيذ السحب") };
    const pulls = (result.results || [{ stats: result.stats, isNew: result.isNew, bannerResult: result.bannerResult, hitHardPity: result.hitHardPity, hitSoftPity: result.hitSoftPity, isDuplicate: result.isDuplicate }]).map(trimRoll);
    return {
      ok: true,
      count,
      pulls,
      bestIndex: result.bestRoll ? (result.results || []).indexOf(result.bestRoll) : 0,
      totalCost: result.cost ?? result.totalCost ?? 0,
      totalRefund: result.totalRefund || 0,
      dustGained: result.starDustGained ?? result.totalDustGained ?? 0,
      totalStarDust: result.totalStarDust,
      remainingCookies: result.remainingCookies,
      pityCounter: result.pityCounter,
      epicPity: result.epicPity,
      guaranteedFeatured: result.guaranteedFeatured,
    };
  });
  return sendJson(res, outcome.ok ? 200 : 400, outcome);
}

const WEAPONS_PAGE = path.join(WEBGAMES_DIR, "weapons.html");

/* ══════════ متجر الأسلحة (الويب) — نفس دوال المحادثة عبر core/weapons.js ══════════ */

async function handleWeaponsState(url, res) {
  const token = verifyWebToken(url.searchParams.get("token") || "");
  if (!token.ok) return sendJson(res, 401, { ok: false, error: token.reason });
  const jid = token.payload.u;
  if (!jid) return sendJson(res, 400, { ok: false, error: "معرّف لاعب غير صالح" });
  const d = await import("../core/duels.js");
  const g = await import("../core/gacha.js");
  const inv = d.getWeaponsInventory(jid);
  const user = global.db?.users?.[jid] || {};
  const mats = g.getUserMaterials(jid);
  const banner = d.getWeaponBannerStatus(jid);
  return sendJson(res, 200, {
    ok: true,
    user: {
      name: displayJid(jid, cleanText(user.name, 32)),
      cookies: walletOf(user),
      bank: Number(global.db?.bank?.accounts?.[jid]?.balance || 0),
    },
    stones: Number(mats?.spiritStone || 0),
    equippedUid: inv.equippedUid,
    weapons: inv.weapons,
    shop: d.WEAPON_CATALOG.filter((w) => !w.gachaOnly).map((w) => ({
      index: w.index,
      id: w.id,
      name: w.name,
      icon: w.icon,
      rarity: w.rarity,
      price: w.price,
      minLevel: w.minLevel,
      baseAtk: w.baseAtk,
      baseDef: w.baseDef,
      desc: w.desc,
      subStat: w.subStat?.label || null,
      passiveName: w.passiveName || null,
    })),
    banner: {
      id: banner.banner?.id,
      title: banner.banner?.title,
      featured: (banner.banner?.featuredWeapons || []).map((w) => ({ name: w.name, rarity: w.rarity })),
      featuredEpics: (banner.banner?.featuredEpics || []).map((w) => ({ name: w.name, rarity: w.rarity })),
      pityCounter: banner.pityCounter,
      hardPity: banner.hardPity,
      softPity: banner.softPity,
      inSoftPity: banner.inSoftPity,
      fatePoints: banner.fatePoints,
      maxFatePoints: banner.maxFatePoints,
      chartedWeapon: banner.chartedWeapon?.name || null,
    },
    log: getWeaponsLog(jid, 20),
    rules: {
      maxLevel: d.MAX_WEAPON_LEVEL,
      maxRefinement: d.MAX_WEAPON_REFINEMENT,
      upgradeFactor: 1.35,
      enhanceStones: [2, 4, 8, 16],
      enhanceRates: [1, 0.75, 0.5, 0.35],
    },
  });
}

async function handleWeaponsAction(payload, res, action) {
  const token = verifyWebToken(String(payload?.token || ""));
  if (!token.ok) return sendJson(res, 401, { ok: false, error: token.reason });
  const jid = token.payload.u;
  if (!jid) return sendJson(res, 400, { ok: false, error: "معرّف لاعب غير صالح" });
  const rate = checkWeaponsRate(jid);
  if (!rate.allowed) return sendJson(res, 429, { ok: false, error: "عدد كبير من العمليات — انتظر دقيقة." });
  const selector = String(payload?.selector ?? "").trim().slice(0, 48) || null;

  let result;
  if (action === "buy") result = await buyWeaponShared(jid, selector);
  else if (action === "upgrade") result = await upgradeWeaponShared(jid, selector);
  else result = await enhanceWeaponShared(jid, selector);

  if (!result.ok) return sendJson(res, 400, result);

  // إشعار واتساب بتوثيق العملية في الخاص
  if (action === "buy") {
    notifyWhatsapp(jid, `🛒 اشتريت *${result.weapon?.name}* من متجر الأسلحة — التكلفة ${result.weapon?.price} مون. المتبقي: ${result.remainingCookies} مون.`);
  } else if (action === "upgrade") {
    notifyWhatsapp(jid, `📈 رقّيت *${result.weapon?.name}* إلى Lv.${result.weapon?.level} — التكلفة ${result.cost} مون.`);
  } else if (result.success) {
    notifyWhatsapp(jid, `💎 طوّرت *${result.weapon?.name}* إلى ${result.weapon?.refinementLabel} — ${result.stones} حجر روح.`);
  } else {
    notifyWhatsapp(jid, `💔 فشل تطوير *${result.weapon?.name}* — استُرد ${result.refund} حجر روح.`);
  }
  return sendJson(res, 200, result);
}

/* ══════════ مركز تطوير الغاتشا (الويب) — نفس دوال المحادثة عبر core/gacha.js ══════════ */

async function handleGachaDevelop(payload, res) {
  const token = verifyWebToken(String(payload?.token || ""));
  if (!token.ok) return sendJson(res, 401, { ok: false, error: token.reason });
  const jid = token.payload.u;
  if (!jid) return sendJson(res, 400, { ok: false, error: "معرّف لاعب غير صالح" });
  const rate = checkWeaponsRate(jid);
  if (!rate.allowed) return sendJson(res, 429, { ok: false, error: "عدد كبير من العمليات — انتظر دقيقة." });
  const action = cleanText(payload?.action, 24);
  const selector = String(payload?.selector ?? "").trim().slice(0, 48);
  const g = await import("../core/gacha.js");

  let result;
  if (action === "favorite") {
    // تعيين المفضلة (كان في تبويب العشائر فقط) — نفس favoriteUid الذي يدخل قتال العشائر
    if (!selector) return sendJson(res, 400, { ok: false, error: "حدّد الشخصية (رقمها من .شخصياتي)" });
    const fav = g.setFavoriteCharacter(jid, selector);
    result = fav?.ok
      ? { ok: true, favorite: true, message: `⭐ ${fav.stats?.name} صارت شخصيتك المفضلة ومقاتلة العشائر.`, stats: { name: fav.stats?.name, level: fav.stats?.level, power: fav.stats?.power } }
      : fav;
  } else if (action === "upgrade") {
    if (!selector) return sendJson(res, 400, { ok: false, error: "حدّد رقم الشخصية (من .شخصياتي)" });
    result = await g.upgradeCharacter(jid, selector);
    if (result?.ok) {
      notifyWhatsapp(jid, `⬆️ طوّرت *${result.stats?.name}* إلى Lv.${result.stats?.level} — التكلفة ${result.cost} مون. القوة: ${result.stats?.power}`);
    }
  } else if (action === "equip_artifact") {
    if (!selector) return sendJson(res, 400, { ok: false, error: "حدّد رقم الأثر (من .اثاري)" });
    result = g.equipArtifact(jid, selector);
    if (result?.ok) {
      notifyWhatsapp(jid, `💠 جهّزت أثراً على *${result.stats?.name || "شخصيتك"}* — القوة الآن: ${result.stats?.power}`);
    }
  } else if (action === "train") {
    result = await g.trainCharacter(jid, selector || "1");
    if (result?.ok) {
      notifyWhatsapp(jid, `🥋 درّبت *${result.stats?.name}* — +${result.xpGain} XP. القوة الآن: ${result.stats?.power}`);
    }
  } else if (action === "dupes") {
    // صرف المكررات يحدث تلقائياً عند السحب (فتح أبراج C1→C6 + استرداد مون 10%) —
    // هذا الإجراء يعرض ملخص الأبراج الحالية من نفس البيانات دون أي منطق موازٍ.
    const collection = g.getCollection(jid);
    const byConst = {};
    for (const c of collection.characters) {
      const k = c.constellationLevel || "C0";
      byConst[k] = (byConst[k] || 0) + 1;
    }
    result = {
      ok: true,
      dupes: true,
      message: "♻️ كل نسخة مكررة تُصرف تلقائياً عند السحب: تفتح برج الشخصية التالي (C1→C6) مع استرداد مون 10%.",
      constellations: byConst,
      total: collection.characters.length,
    };
  } else {
    return sendJson(res, 400, { ok: false, error: "عملية غير معروفة." });
  }

  if (!result?.ok) return sendJson(res, 400, result || { ok: false, error: "تعذّر تنفيذ العملية" });
  return sendJson(res, 200, result);
}

/* ═════════════ البنك المتقدم (شهادات/تأمين/حوالات مجدولة/كشف حساب) — نفس دوال core/bankAdvanced.js ═════════════ */

async function handleBankAdvState(url, res) {
  const jid = await requireTokenJid(url, res);
  if (!jid) return;
  const user = global.db?.users?.[jid] || {};
  const acc = global.db?.bank?.accounts?.[jid] || {};
  const insurance = insuranceStatusShared(jid);
  const days = Math.max(1, Math.min(90, Number(url.searchParams.get("days")) || 7));
  const type = url.searchParams.get("type") || null;
  return sendJson(res, 200, {
    ok: true,
    user: { name: bankSafeName(user), wallet: walletOf(user), bank: Number(acc.balance || 0), bankId: acc.bankId || null },
    certificates: certificatesListShared(jid),
    insurance: insurance.active
      ? { active: true, until: insurance.until, remainingMs: insurance.remainingMs, claims: insurance.claims }
      : { active: false },
    transfers: listScheduledTransfers(jid),
    statement: getStatement(jid, { days, type }),
    limits: {
      certMin: CERT_MIN, certMax: CERT_MAX, certMaxActive: CERT_MAX_ACTIVE, certEarlyFee: CERT_EARLY_FEE_RATE,
      certTerms: CERT_TERMS,
      insuranceFee: INSURANCE_FEE, insurancePayout: INSURANCE_PAYOUT_RATE, insuranceMaxPayout: INSURANCE_MAX_PAYOUT,
      transferMin: TRANSFER_MIN, transferMax: TRANSFER_MAX, transferFee: TRANSFER_FEE_RATE, transferMaxActive: TRANSFER_MAX_ACTIVE,
    },
  });
}

async function handleBankAdvAction(payload, res) {
  const token = verifyWebToken(String(payload?.token || ""));
  if (!token.ok) return sendJson(res, 401, { ok: false, error: token.reason });
  const jid = token.payload.u;
  if (!jid) return sendJson(res, 400, { ok: false, error: "معرّف لاعب غير صالح" });
  const rate = checkBankAdvRate(jid);
  if (!rate.allowed) return sendJson(res, 429, { ok: false, error: "عدد كبير من العمليات — انتظر دقيقة." });
  const action = cleanText(payload?.action, 24);

  // مبالغ/مدد بأنواع شاذة ([100]، -100، 10.5) تُرفض هنا قبل أي منطق بنكي
  const amount = strictPositiveInt(payload?.amount);
  const term = strictPositiveInt(payload?.term);
  const hours = strictPositiveInt(payload?.hours);
  if ((action === "cert_buy" && (amount === null || term === null)) ||
      (action === "transfer_schedule" && (amount === null || hours === null))) {
    return sendJson(res, 400, { ok: false, error: "المبلغ والمدة يجب أن يكونا رقمين صحيحين موجبين." });
  }
  let result;
  if (action === "cert_buy") result = await certificateBuyShared(jid, amount, term);
  else if (action === "cert_redeem") {
    const certId = resolveOwnedId(certificatesListShared(jid), payload?.certId);
    result = certId ? await certificateRedeemShared(jid, certId)
      : { ok: false, error: "شهادة غير موجودة بهذا المعرّف — لم يُسترد شيء." };
  }
  else if (action === "insurance_buy") result = await insuranceSubscribeShared(jid);
  else if (action === "transfer_schedule") {
    const to = cleanText(payload?.to, 32);
    const limit = global.db ? (transferDailyState(global.db, jid)?.limit ?? 0) : 0;
    result = amount > limit
      ? { ok: false, error: `مبلغ الحوالة يتجاوز حد التحويل اليومي الموحّد لمستواك (${limit.toLocaleString("en")} مون) — قسّمها أو ارفع مستواك.` }
      : await transferScheduleShared(jid, to, amount, hours, payload?.repeat);
  } else if (action === "transfer_cancel") {
    const transferId = resolveOwnedId(listScheduledTransfers(jid), payload?.transferId);
    result = transferId ? await cancelScheduledTransferShared(jid, transferId)
      : { ok: false, error: "حوالة مجدولة غير موجودة بهذا المعرّف — لم يُلغَ شيء." };
  }
  else return sendJson(res, 400, { ok: false, error: "عملية غير معروفة." });

  if (!result.ok) return sendJson(res, 400, result);

  // إشعار واتساب لتوثيق العملية في الخاص
  if (action === "cert_buy") {
    notifyWhatsapp(jid, `📜 اشتريت شهادة إيداع بمبلغ *${Number(result.certificate?.amount).toLocaleString("en")}* مون لمدة ${result.certificate?.termDays} أيام — الربح المتوقع +${Number(result.profit).toLocaleString("en")}.`);
  } else if (action === "cert_redeem") {
    notifyWhatsapp(jid, result.matured
      ? `🏦 استرددت شهادتك: أصل *${Number(result.principal).toLocaleString("en")}* + ربح *+${Number(result.profit).toLocaleString("en")}* مون.`
      : `⚠️ استرداد مبكر لشهادتك — رُدّ *${Number(result.principal).toLocaleString("en")}* مون بعد رسوم *${Number(result.fee).toLocaleString("en")}*.`);
  } else if (action === "insurance_buy") {
    notifyWhatsapp(jid, `🛡️ فعّلت تأمين MUSASHI لمدة 7 أيام — أي سرقة ناجحة ضدك تُعوَّض تلقائياً ${Math.round(INSURANCE_PAYOUT_RATE * 100)}%.`);
  } else if (action === "transfer_schedule") {
    notifyWhatsapp(jid, `💸 جدولت حوالة بمبلغ *${Number(result.transfer?.amount).toLocaleString("en")}* مون إلى 🪪 ${result.transfer?.toBankId || "عضو"} — التنفيذ ${new Date(result.transfer?.execAt).toLocaleString("en")}.`);
  } else if (action === "transfer_cancel") {
    notifyWhatsapp(jid, `🚫 ألغيت حوالة مجدولة بمبلغ *${Number(result.cancelled?.amount).toLocaleString("en")}* مون.`);
  }
  return sendJson(res, 200, result);
}

/* ════════════════ هاب الألعاب + الكازينو (روليت/ألغام) — نفس دوال core/casino.js ════════════════ */

async function requireTokenJid(url, res) {
  const token = verifyWebToken(url.searchParams.get("token") || "");
  if (!token.ok) { sendJson(res, 401, { ok: false, error: token.reason }); return null; }
  const jid = token.payload.u;
  if (!jid) { sendJson(res, 400, { ok: false, error: "معرّف لاعب غير صالح" }); return null; }
  return jid;
}

async function handleHubState(url, res) {
  const jid = await requireTokenJid(url, res);
  if (!jid) return;
  const user = global.db?.users?.[jid] || {};
  return sendJson(res, 200, {
    ok: true,
    user: {
      name: displayJid(jid, cleanText(user.name, 32)),
      cookies: walletOf(user),
      bank: Number(global.db?.bank?.accounts?.[jid]?.balance || 0),
      games: getGameHistory(jid, 100).length,
    },
    history: getGameHistory(jid, 20),
    minBet: CASINO_MIN_BET,
    maxBet: CASINO_MAX_BET,
  });
}

async function handleCasinoState(url, res) {
  const jid = await requireTokenJid(url, res);
  if (!jid) return;
  const user = global.db?.users?.[jid] || {};
  return sendJson(res, 200, {
    ok: true,
    user: {
      name: displayJid(jid, cleanText(user.name, 32)),
      cookies: walletOf(user),
      bank: Number(global.db?.bank?.accounts?.[jid]?.balance || 0),
    },
    mines: getMinesState(jid),
    // لا lastMines: مواقع ألغام الجولة النشطة لا تغادر الخادم أبدًا قبل
    // انتهائها — تُرسل فقط في رد الانفجار/السحب من core/casino.js.
    history: getGameHistory(jid, 10),
    minBet: CASINO_MIN_BET,
    maxBet: CASINO_MAX_BET,
    minesSafe: MINES_SAFE,
    minesSize: MINES_SIZE,
    minesAutoCashoutAt: MINES_AUTO_CASHOUT_AT,
  });
}

async function handleCasinoRoulette(payload, res) {
  const token = verifyWebToken(String(payload?.token || ""));
  if (!token.ok) return sendJson(res, 401, { ok: false, error: token.reason });
  const jid = token.payload.u;
  if (!jid) return sendJson(res, 400, { ok: false, error: "معرّف لاعب غير صالح" });
  const rate = checkCasinoRate(jid);
  if (!rate.allowed) return sendJson(res, 429, { ok: false, error: "عدد كبير من اللفّات — انتظر دقيقة." });

  // من الويب يأتي betType/betValue مباشرة؛ نتحقق منها بنفس قواعد parseRouletteBet
  let bet;
  const type = cleanText(payload?.betType, 10);
  const value = strictNonNegativeInt(payload?.betValue); // [7] تُرفض لا تصير 7
  if (["red", "black", "even", "odd"].includes(type)) {
    bet = { ok: true, type, value: null };
  } else if (type === "number" && value !== null && value <= 36) {
    bet = { ok: true, type, value };
  } else {
    // توافق مع المحادثة: نص عربي حر
    bet = parseRouletteBet(String(payload?.betText || ""));
  }

  const result = await rouletteSpinShared(jid, bet, payload?.amount);
  const status = result.ok ? 200 : 400;
  if (result.ok) {
    notifyWhatsapp(jid, result.won
      ? `🎲 روليت: خرج *${result.number}* — ربحت *${result.payout}* مون (صافي +${result.net}).`
      : `🎲 روليت: خرج *${result.number}* — خسرت *${result.amount}* مون.`);
  }
  return sendJson(res, status, result);
}

async function handleCasinoMines(payload, res) {
  // الهوية من التوكن فقط (بوابة casino) — لا jid من جسم الطلب أبدًا.
  const token = verifyWebToken(String(payload?.token || ""));
  if (!token.ok) return sendJson(res, 401, { ok: false, error: token.reason });
  const jid = token.payload.u;
  if (!jid) return sendJson(res, 400, { ok: false, error: "معرّف لاعب غير صالح" });
  const rate = checkCasinoRate(jid);
  if (!rate.allowed) return sendJson(res, 429, { ok: false, error: "عدد كبير من العمليات — انتظر دقيقة." });
  const action = cleanText(payload?.action, 12);
  if (!["start", "reveal", "cashout"].includes(action)) {
    return sendJson(res, 400, { ok: false, error: "عملية غير معروفة." });
  }
  // الويب يشترط مفتاح عدم تكرار لكل عملية، وroundId للكشف/السحب:
  // إعادة قديمة لا تمسّ جولة جديدة، وإعادة بنفس المفتاح تُعيد الرد
  // الأصلي. عميل قديم مخزّن بلا هذين يحتاج تحديث الصفحة (توافق موثق
  // في core/casino.js) — الرفض صريح ولا يُنفَّذ شيء.
  const idempotencyKey = typeof payload?.idempotencyKey === "string" ? payload.idempotencyKey : "";
  if (!idempotencyKey) {
    return sendJson(res, 400, { ok: false, code: "idempotency_key_required", error: "مفتاح عدم التكرار مطلوب — حدّث الصفحة ثم أعد المحاولة." });
  }
  const roundId = typeof payload?.roundId === "string" ? payload.roundId : "";
  if (action !== "start" && !roundId) {
    return sendJson(res, 400, { ok: false, code: "round_id_required", error: "معرّف الجولة مطلوب — حدّث الصفحة ثم أعد المحاولة." });
  }

  let result;
  if (action === "start") result = await minesStartShared(jid, payload?.amount, { idempotencyKey });
  else if (action === "reveal") result = await minesRevealShared(jid, payload?.tile, { roundId, requireRoundId: true, idempotencyKey });
  else result = await minesCashoutShared(jid, { roundId, requireRoundId: true, idempotencyKey });

  if (result.ok && !result.duplicate) {
    if (result.exploded) notifyWhatsapp(jid, `⛏️ ألغام: انفجر لغم في الخانة ${result.tile} — خسرت *${result.lost}* مون.`);
    else if (result.cashedOut) notifyWhatsapp(jid, `⛏️ ألغام: سحبت وأُودع *${result.credited ?? result.payout}* مون (×${result.multiplier} — صافي +${result.net}).`);
    else if (result.autoCashout) notifyWhatsapp(jid, `🏆 ألغام: وصلت ${MINES_AUTO_CASHOUT_AT} خانة آمنة — سحب تلقائي إجباري *${result.autoCashout.credited ?? result.autoCashout.payout}* مون!`);
  }
  return sendJson(res, result.ok ? 200 : 400, result);
}

/* ═══════════ لوحة المطور (ويب) — للمالك فقط ═══════════ */

async function requireDevOwner(url, res) {
  const token = verifyWebToken(url.searchParams.get("token") || "");
  if (!token.ok) { sendJson(res, 401, { ok: false, error: token.reason }); return null; }
  const jid = token.payload.u;
  if (!jid || !isDevOwnerJid(jid)) { sendJson(res, 403, { ok: false, error: "هذه اللوحة للمالك فقط." }); return null; }
  return jid;
}

async function handleDevState(url, res) {
  const jid = await requireDevOwner(url, res);
  if (!jid) return;
  return sendJson(res, 200, {
    ok: true,
    stats: collectDevStats(),
    maintenance: getMaintenance(),
    devLog: getDevLog(20),
  });
}

async function handleDevMaintenance(payload, res) {
  // من الويب التوكن في الجسم (POST) — نفس التحقق الصارم
  const token = verifyWebToken(String(payload?.token || ""));
  if (!token.ok) return sendJson(res, 401, { ok: false, error: token.reason });
  const jid = token.payload.u;
  if (!jid || !isDevOwnerJid(jid)) return sendJson(res, 403, { ok: false, error: "هذه اللوحة للمالك فقط." });
  const on = payload?.on === true;
  const reason = String(payload?.reason || "").slice(0, 120);
  const maint = setMaintenance(on, reason, { source: "web" });
  return sendJson(res, 200, { ok: true, maintenance: maint });
}

/* ══════════ الويب الداخلي: مانها · ساحة القتال · لوحة بنك المطور · أهداف الادخار ══════════ */

async function handleBankDevPanelState(url, res) {
  const jid = await requireDevOwner(url, res);
  if (!jid) return;
  return sendJson(res, 200, { ok: true, ...collectBankDevStats() });
}

function serveBankDevPage(res) {
  if (!BANKDEV_PAGE.startsWith(WEBGAMES_DIR) || !fs.existsSync(BANKDEV_PAGE)) {
    return sendJson(res, 404, { ok: false, error: "صفحة لوحة البنك غير موجودة" });
  }
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    ...NO_STORE_HEADERS,
    "Content-Security-Policy": INLINE_PAGE_CSP,
    "X-Content-Type-Options": "nosniff",
  });
  return res.end(injectBuildVersion(fs.readFileSync(BANKDEV_PAGE, "utf8")));
}

async function handleBankGoalsState(url, res) {
  const token = verifyWebToken(url.searchParams.get("t") || "");
  if (!token.ok) return sendJson(res, 401, { ok: false, error: token.reason });
  const jid = token.payload.u;
  if (!jid) return sendJson(res, 401, { ok: false, error: "توكّن غير صالح" });
  const acc = ensureBankAccount(jid);
  return sendJson(res, 200, {
    ok: true,
    goals: listGoals(jid),
    wallet: walletOf(global.db?.users?.[jid]), bankId: acc?.bankId || null,
    bank: Number(acc?.balance || 0),
  });
}

async function handleBankGoalsAction(payload, res) {
  const token = verifyWebToken(String(payload?.token || ""));
  if (!token.ok) return sendJson(res, 401, { ok: false, error: token.reason });
  const jid = token.payload.u;
  if (!jid) return sendJson(res, 401, { ok: false, error: "توكّن غير صالح" });
  const op = cleanText(payload?.op, 12);
  const target = strictPositiveInt(payload?.target);
  const amount = strictPositiveInt(payload?.amount);
  if ((op === "create" && target === null) || (op === "deposit" && amount === null)) {
    return sendJson(res, 400, { ok: false, error: "المبلغ يجب أن يكون رقمًا صحيحًا موجبًا." });
  }
  let result;
  if (op === "create") result = await goalCreate(jid, payload?.name, target);
  else if (op === "deposit") result = await goalDeposit(jid, payload?.goalId, amount);
  else if (op === "close") result = await goalClose(jid, payload?.goalId);
  else return sendJson(res, 400, { ok: false, error: "عملية غير معروفة." });
  return sendJson(res, result.ok ? 200 : 400, result);
}

/** هوية العارض + أسماؤه البديلة (LID/الهاتف) من التوكن — لمطابقة مقعد اللاعب الواحد بأي شكل من أشكال معرّفه. */
function tokenViewerAliases(payload) {
  const raw = Array.isArray(payload?.a) ? payload.a : [];
  return raw.filter((x) => typeof x === "string" && x.includes("@")).slice(0, 6);
}

function chessTokenPayload(tokenRaw, res) {
  const token = verifyWebToken(String(tokenRaw || ""));
  if (!token.ok || !token.payload?.u) {
    sendJson(res, 401, { ok: false, error: token.ok ? "هوية مفقودة" : token.reason });
    return null;
  }
  return token.payload;
}

function handleChessProfile(url, res) {
  const who = chessTokenPayload(url.searchParams.get("t") || "", res);
  if (!who) return;
  const profile = getChessProfile(String(who.u));
  if (!profile) return sendJson(res, 500, { ok: false, error: "تعذر تحميل الملف الشخصي." });
  return sendJson(res, 200, { ok: true, profile });
}

function handleChessResultPost(payload, res) {
  const who = chessTokenPayload(payload?.token, res);
  if (!who) return;
  const jid = String(who.u);
  const result = String(payload?.result || "");
  if (!["win", "loss", "draw"].includes(result)) return sendJson(res, 400, { ok: false, error: "نتيجة غير معروفة." });
  const level = strictPositiveInt(payload?.level);
  const moves = strictNonNegativeInt(payload?.moves);
  if (level === null || level > 10 || moves === null || moves > 500) {
    return sendJson(res, 400, { ok: false, error: "مستوى/عدد نقلات غير صالح." });
  }
  const checkmate = payload?.checkmate === true;
  const reason = cleanText(payload?.reason, 20);
  // معقولية أساسية: كش مات يحتاج نقلات فعلية، والفوز/التعادل لا يحدثان فورًا
  if ((checkmate || reason === "checkmate") && (result === "draw" || moves < 4)) {
    return sendJson(res, 400, { ok: false, error: "نتيجة كش مات غير معقولة." });
  }
  if (result === "win" && moves < 4) return sendJson(res, 400, { ok: false, error: "فوز بلا نقلات كافية لا يُصنَّف." });
  if (result === "draw" && moves < 10) return sendJson(res, 400, { ok: false, error: "تعادل مبكر جدًا لا يُصنَّف." });
  // ربط بجلسة لعب فعلية بدأت من الصفحة بنفس المستوى، بعمر معقول للنتيجة
  const minMs = result === "loss" ? playSessionMinMs("chess") : Math.max(20_000, moves * 1_000);
  const session = checkPlaySession(payload?.sessionId, jid, "chess", { level, minMs });
  if (!session.ok) {
    return sendJson(res, 400, { ok: false, error: "نتيجة بلا جلسة لعب صالحة لا تُصنَّف — ابدأ المباراة من صفحة الشطرنج." });
  }
  // سقف صعود يومي ضد البوت: ثلاث نتائج ملفقة مستوى 10 كانت +132
  if (global.db?.users) global.db.users[jid] ??= {};
  const user = global.db?.users?.[jid];
  if (result !== "loss" && user) {
    user.webGames ??= {};
    const day = todayKey();
    if (user.webGames.chessBotDay !== day) { user.webGames.chessBotDay = day; user.webGames.chessBotGain = 0; }
    if (Number(user.webGames.chessBotGain || 0) >= CHESS_BOT_DAILY_GAIN_CAP) {
      return sendJson(res, 400, { ok: false, error: "بلغت سقف صعود تصنيف البوت اليوم — العب غرفًا أونلاين أو عد غدًا." });
    }
  }
  const recorded = recordChessResult(jid, { mode: "bot", result, reason, level, moves, checkmate });
  if (!recorded.ok) return sendJson(res, 400, { ok: false, error: recorded.error || "تعذر تسجيل النتيجة." });
  checkPlaySession(payload?.sessionId, jid, "chess", { level, minMs, consume: true });
  if (user && recorded.delta > 0) {
    user.webGames ??= {};
    if (user.webGames.chessBotDay !== todayKey()) { user.webGames.chessBotDay = todayKey(); user.webGames.chessBotGain = 0; }
    user.webGames.chessBotGain = Number(user.webGames.chessBotGain || 0) + recorded.delta;
    global.db?.touch?.();
  }
  const profile = getChessProfile(jid);
  return sendJson(res, 200, { ok: true, ...recorded, profile });
}

/** تسجيل نتيجة جولة شطرنج أونلاين للاعبين الاثنين (من الخادم — لا غش). */
function recordChessRoomEnd(roomId, state) {
  if (!state || state.winner == null) return;
  if (chessRoomResultsRecorded.has(roomId)) return;
  const players = roomPlayers(roomId);
  if (players.length !== 2) return;
  if (chessRoomResultsRecorded.size >= 5000) chessRoomResultsRecorded.clear();
  chessRoomResultsRecorded.add(roomId);
  for (let i = 0; i < players.length; i++) {
    const result = state.winner === "draw" ? "draw" : (state.winner === i ? "win" : "loss");
    recordChessResult(players[i], {
      mode: "room",
      result,
      reason: state.reason || "",
      moves: Array.isArray(state.history) ? state.history.length : 0,
      opponent: players[1 - i],
    });
  }
}

/* ══════════ أسرار مقاعد الغرف (ضد سرقة المقعد بالاسم) ══════════
 * core/gameRooms يستعيد المقعد بمطابقة الاسم المعروض عند reclaim — والاسم
 * علني في اللوبي/اللقطة، فكان أي لاعب يسرق مقعد غيره بكتابة اسمه.
 * هنا بوابة HTTP: لا يمر reclaim إلى gameRooms إلا بسر جلسة عشوائي أُصدر
 * لصاحب المقعد عند إنشاء/انضمام ناجح، ومربوط برقم المقعد واسمه المسجل
 * خادميًا (يُفرض الاسم من السجل لا من طلب العميل). بلا سر صحيح يُعامل
 * الطلب كانضمام عادي: الهوية/الأسماء البديلة في التوكن ما تزال تعيد
 * صاحبها، والغرفة المكتملة ترفض الغريب. يُخزَّن تجزئة السر فقط. */
function seatSecretStore() {
  global.__mstRoomSeatSecrets ??= new Map();
  return global.__mstRoomSeatSecrets;
}
const hashSeatSecret = (secret) => createHash("sha256").update(String(secret)).digest("hex");

function issueSeatSecret(room) {
  if (!room || typeof room.myIndex !== "number" || room.myIndex < 0) return null;
  const secret = randomBytes(24).toString("hex");
  seatSecretStore().set(`${room.id}|${room.myIndex}`, {
    hash: hashSeatSecret(secret),
    name: room.players?.[room.myIndex]?.name || "",
    at: Date.now(),
  });
  return secret;
}

/** التحقق من سر مقعد لغرفة معيّنة — يعيد سجل المقعد أو null. */
function verifySeatSecret(roomId, secret) {
  if (!roomId || typeof secret !== "string" || secret.length < 32) return null;
  const wanted = Buffer.from(hashSeatSecret(secret), "hex");
  for (const [key, entry] of seatSecretStore()) {
    if (!key.startsWith(`${roomId}|`)) continue;
    const stored = Buffer.from(entry.hash, "hex");
    if (stored.length === wanted.length && timingSafeEqual(stored, wanted)) return entry;
  }
  return null;
}

/** كود الانضمام سرّ للأعضاء فقط: يُحذف من أي رد لغير عضو (لقطة/بث/لوبي). */
function sanitizeRoomCode(data) {
  if (data?.room && typeof data.room.myIndex === "number" && data.room.myIndex < 0) {
    delete data.room.code;
    if ("code" in data) delete data.code;
  }
  return data;
}

/* حدّ تخمين أكواد الغرف: محاولات فاشلة بالكود لكل هوية. */
function roomCodeAttemptBlocked(jid, { fail = false, now = Date.now() } = {}) {
  global.__mstRoomCodeFails ??= new Map();
  const store = global.__mstRoomCodeFails;
  let entry = store.get(jid);
  if (!entry || now - entry.start > 10 * 60 * 1000) { entry = { start: now, count: 0 }; store.set(jid, entry); }
  if (fail) entry.count += 1;
  return entry.count > 10;
}

/** حلّ كود إلى معرّف غرفة خادميًا (القائمة الداخلية لا تُعرض كما هي للعميل). */
function roomIdByCode(code) {
  const wanted = String(code || "").toUpperCase().trim();
  if (!wanted) return null;
  return listPublicRooms({}).find((r) => String(r.code || "").toUpperCase() === wanted)?.id || null;
}

function handleRoomsAction(payload, res) {
  const token = verifyWebToken(String(payload?.token || ""));
  if (!token.ok) return sendJson(res, 401, { ok: false, error: token.reason });
  const who = String(token.payload?.u || "");
  if (!who) return sendJson(res, 401, { ok: false, error: "هوية مفقودة" });
  const name = displayJid(who, cleanText(payload?.name, 24));
  const aliases = tokenViewerAliases(token.payload);
  const op = String(payload?.op || "");
  const roomId = cleanText(payload?.roomId, 40);
  if (op === "create") {
    const game = cleanText(payload?.game, 16);
    if (!Object.hasOwn(ROOM_GAMES, game)) return sendJson(res, 400, { ok: false, error: "لعبة غرف غير معروفة." });
    const made = createGameRoom(game, { jid: who, name, aliases, chessTc: cleanText(payload?.tc, 16) });
    if (made.ok) made.seatSecret = issueSeatSecret(made.room);
    return sendJson(res, made.ok ? 200 : 400, sanitizeRoomCode(made));
  }
  if (op === "lookup") {
    // مشاهدة بالكود دون انضمام: من يعرف الكود معنيّ، لكن الرد لا يعيد
    // الكود لغير العضو ولا يكشف أكواد غرف أخرى.
    const code = cleanText(payload?.code, 8);
    if (!code) return sendJson(res, 400, { ok: false, error: "كود الغرفة مفقود." });
    if (roomCodeAttemptBlocked(who)) return sendJson(res, 429, { ok: false, error: "محاولات كثيرة — انتظر قليلًا." });
    const foundId = roomIdByCode(code);
    if (!foundId) {
      roomCodeAttemptBlocked(who, { fail: true });
      return sendJson(res, 404, { ok: false, error: "لم نجد غرفة بهذا الرمز — تأكد منه أو أنشئ غرفة جديدة." });
    }
    const snap = roomSnapshot(foundId, who, { aliases });
    return sendJson(res, snap.ok ? 200 : 404, sanitizeRoomCode({ ...snap, roomId: foundId }));
  }
  if (op === "join") {
    // 🔑 الانضمام بالكود القصير أو بمعرّف الغرفة (القديم يبقى يعمل — إضافة فقط)
    const code = cleanText(payload?.code, 8);
    if (!roomId && !code) return sendJson(res, 400, { ok: false, error: "كود الغرفة مفقود." });
    if (code && roomCodeAttemptBlocked(who)) return sendJson(res, 429, { ok: false, error: "محاولات كثيرة — انتظر قليلًا." });
    // reclaim بالاسم وحده ممنوع: يلزم سر المقعد، والاسم يُفرض من سجل المقعد
    let reclaim = false;
    let joinName = name;
    if (payload?.reclaim === true) {
      const targetId = roomId || roomIdByCode(code);
      const seat = targetId ? verifySeatSecret(targetId, payload?.seatSecret) : null;
      if (seat) { reclaim = true; joinName = seat.name || name; }
    }
    let joined = roomId ? joinGameRoom(roomId, { jid: who, name: joinName, aliases, reclaim, reclaimVerified: reclaim }) : null;
    if ((!joined || !joined.ok) && code) joined = joinGameRoomByCode(code, { jid: who, name: joinName, aliases, reclaim, reclaimVerified: reclaim });
    if (code && (!joined || !joined.ok)) roomCodeAttemptBlocked(who, { fail: true });
    if (joined?.ok) joined.seatSecret = issueSeatSecret(joined.room); // تدوير السر عند كل دخول ناجح
    return sendJson(res, joined && joined.ok ? 200 : 400, sanitizeRoomCode(joined || { ok: false, error: "كود غير صحيح." }));
  }
  if (op === "leave") {
    const left = leaveGameRoom(roomId, who);
    return sendJson(res, left.ok ? 200 : 400, sanitizeRoomCode(left));
  }
  if (op === "move") {
    const moved = applyRoomMove(roomId, who, payload?.move && typeof payload.move === "object" ? payload.move : {}, { aliases });
    if (moved.room?.game === "chess" && moved.room?.status === "ended-round") {
      try { recordChessRoomEnd(roomId, moved.room.state); } catch {}
    }
    return sendJson(res, moved.ok ? 200 : 400, sanitizeRoomCode(moved));
  }
  if (op === "chess-action") {
    const acted = chessRoomAction(roomId, who, cleanText(payload?.action, 24), payload?.message, { aliases });
    if (acted.room?.status === "ended-round") {
      try { recordChessRoomEnd(roomId, acted.room.state); } catch {}
    }
    return sendJson(res, acted.ok ? 200 : 400, sanitizeRoomCode(acted));
  }
  if (op === "next") {
    const nxt = nextTriviaQuestion(roomId, who);
    return sendJson(res, nxt.ok ? 200 : 400, sanitizeRoomCode(nxt));
  }
  return sendJson(res, 400, { ok: false, error: "عملية غير معروفة." });
}

function streamChessRoom(req, res, roomId, token) {
  const verified = verifyWebToken(String(token || ""));
  if (!verified.ok) return sendJson(res, 401, { ok: false, error: verified.reason });
  const who = String(verified.payload?.u || "");
  if (!who) return sendJson(res, 401, { ok: false, error: "هوية مفقودة" });
  const viewerAliases = tokenViewerAliases(verified.payload);
  const snap = roomSnapshot(roomId, who, { aliases: viewerAliases });
  if (!snap.ok || snap.room.game !== "chess") return sendJson(res, 404, { ok: false, error: snap.error || "غرفة الشطرنج غير موجودة." });
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
    "X-Content-Type-Options": "nosniff",
  });
  res.write(`event: state\ndata: ${JSON.stringify(sanitizeRoomCode({ room: snap.room }).room)}\n\n`);
  const timer = setInterval(() => {
    const next = roomSnapshot(roomId, who, { aliases: viewerAliases });
    if (!next.ok) {
      res.write(`event: closed\ndata: ${JSON.stringify({ error: next.error })}\n\n`);
      clearInterval(timer);
      res.end();
      return;
    }
    if (next.room.status === "ended-round") {
      try { recordChessRoomEnd(roomId, next.room.state); } catch {}
    }
    res.write(`event: state\ndata: ${JSON.stringify(sanitizeRoomCode({ room: next.room }).room)}\n\n`);
  }, 1000);
  const close = () => clearInterval(timer);
  res.on("close", close);
}

async function handleRefreshToken(payload, res) {
  const raw = String(payload?.token || payload?.t || "");
  if (!isScopedWebToken(raw)) {
    return sendJson(res, 401, { ok: false, error: "انتهت صلاحية هذا الرابط القديم — اطلب رابطاً جديداً من واتساب" });
  }
  const scoped = verifyScopedWebToken(raw);
  if (!scoped.ok) return sendJson(res, 401, { ok: false, error: scoped.reason });
  const fresh = refreshScopedWebToken(scoped.payload);
  if (!fresh) {
    return sendJson(res, 401, { ok: false, error: "بلغت الجلسة حدّها الأقصى — اطلب رابطاً جديداً من واتساب" });
  }
  return sendJson(res, 200, { ok: true, token: fresh.token, ttlMs: fresh.ttlMs, scope: fresh.scope });
}

/* مسارات POST JSON المعروفة التي تحمل توكن البوت — وحدها تُقرأ في البوابة.
   أي POST آخر (مانجا/أنمي/موقع تنصيب/multipart/binary) يمرّ كما هو دون قراءة
   أو إعادة بناء، فلا ينكسر بروكسي أو رفع ملفات بحدّ 64KB. */
const KNOWN_TOKEN_POST = new Set([
  "api/refresh-token", "api/bank/action", "api/bank/op", "api/bank/advanced/action",
  "api/bank/goals/action", "api/casino/roulette", "api/casino/mines",
  "api/dev/maintenance", "api/weapons/buy", "api/weapons/upgrade", "api/weapons/enhance",
  "api/gacha/pull", "api/gacha/develop", "api/games/session", "api/games/heartbeat",
  "api/chess/result", "api/rooms", "api/score", "api/clanwars/action", "api/study/action", "api/board/action", "api/manga/action",
]);
export function isKnownTokenPost(parts = []) {
  return KNOWN_TOKEN_POST.has(parts.join("/"));
}

function replayJsonRequest(req, rawBody) {
  const buf = Buffer.from(rawBody);
  let delivered = false;
  const listeners = { data: [], end: [], error: [], close: [] };
  const replay = {
    method: req.method, url: req.url,
    headers: { ...req.headers, "content-length": String(buf.length) },
    socket: req.socket,
    on(event, cb) {
      if (listeners[event]) listeners[event].push(cb);
      if ((event === "data" || event === "end") && !delivered) {
        delivered = true;
        queueMicrotask(() => {
          for (const fn of listeners.data) fn(buf);
          for (const fn of listeners.end) fn();
          for (const fn of listeners.close) fn();
        });
      }
      return this;
    },
    once(event, cb) { return this.on(event, cb); },
    pipe(dest) { dest.end(buf); return dest; },
    pause() { return this; },
    resume() { return this; },
    destroy() {},
    async *[Symbol.asyncIterator]() { yield buf; },
  };
  return replay;
}

/* حارس التوجيه: التوكن الداخلي لا يظهر في أي Location أبدًا — يُستبدل
   بالتوكن المقيّد الأصلي، وتُحذف u/n/c وtoken المكررة، ويُفرض no-referrer. */
function installRedirectGuard(res, internal, original) {
  const writeHead = res.writeHead.bind(res);
  res.writeHead = (status, headers = {}) => {
    const out = { ...headers };
    const locKey = Object.keys(out).find((k) => k.toLowerCase() === "location");
    if (locKey && typeof out[locKey] === "string") {
      let loc = out[locKey];
      if (internal) loc = loc.split(internal).join(original || "");
      try {
        const u = new URL(loc, "http://localhost");
        u.searchParams.delete("u"); u.searchParams.delete("n"); u.searchParams.delete("c");
        if (u.searchParams.get("token") && u.searchParams.get("token") === u.searchParams.get("t")) {
          u.searchParams.delete("token");
        }
        if (!u.searchParams.get("t")) u.searchParams.delete("token");
        loc = u.pathname + (u.search ? u.search : "") + u.hash;
      } catch {}
      out[locKey] = loc;
    }
    if (!Object.keys(out).some((k) => k.toLowerCase() === "referrer-policy")) {
      out["Referrer-Policy"] = "no-referrer";
    }
    return writeHead(status, out);
  };
}

export async function handleGamesWebRequest(req, res) {
  const url = new URL(req.url || "/", "http://localhost");
  // API المالك الداخلية (/hive/api): معطّلة افتراضيًا ومحمية بسرّ المالك داخل وحدتها
  if (url.pathname.startsWith("/hive/api/") || url.pathname === "/hive/api") {
    if (await handleOwnerApiRequest(req, res, url)) return;
  }
  const parts = url.pathname.split("/").filter(Boolean);

  // إعادة توجيه قانونية/قديمة قبل البوابة (من b6f4e2c وموسّعة للشطرنج القديم):
  // لا بيانات هنا، c/u/n تُسقط، والهدف يفرض التوكن المقيّد — فلا وصول بلا بوابة.
  if (req.method === "GET" || req.method === "HEAD") {
    if (url.pathname === "/chess" || url.pathname === "/panel/") {
      const target = cleanRedirectTarget((url.pathname === "/panel/" ? "/panel" : "/chess/") + (url.search || ""));
      res.writeHead(302, { Location: target, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
      return res.end();
    }
    if (parts[0] === "chess2" || (parts[0] === "games" && (parts[1] === "chess" || parts[1] === "chesslegend"))) {
      if (redirectLegacyChess(req, res, url)) return;
      if (parts[0] === "chess2") return sendJson(res, 404, { ok: false, error: "الملف غير موجود" });
    }
  }

  // 🔐 بوابة التوكن المقيّد v3: نطاق صريح + انتهاء قصير + حدّ جلسة مطلق،
  // ثم تبديل داخلي لتوكن المعالجات بنفس العمر المتبقي. أي توكن آخر على سطح
  // توكن البوت (legacy بسنة/v2/داخلي مسرّب) يُرفض عالميًا برسالة عربية.
  {
    const queryToken = url.searchParams.get("t") || url.searchParams.get("token") || "";
    const exchange = (payload) => signWebToken({
      u: payload.u, c: payload.c || "", a: Array.isArray(payload.a) ? payload.a : [],
      ttlMs: Math.max(1000, Math.min(WEB_TOKEN_TTL_MS, payload.exp - Date.now())),
    });
    let scopedPayload = null;
    let internal = "";
    if (queryToken && pathRequiresScopedToken(parts)) {
      if (!isScopedWebToken(queryToken)) {
        return sendJson(res, 401, { ok: false, error: "انتهت صلاحية هذا الرابط القديم — اطلب رابطاً جديداً من واتساب" });
      }
      const scoped = verifyScopedWebToken(queryToken);
      if (!scoped.ok) return sendJson(res, 401, { ok: false, error: scoped.reason });
      if (!scopeAllowsPath(scoped.payload.scope, parts, url.searchParams)) {
        return sendJson(res, 403, { ok: false, error: "هذا الرابط مخصص لخدمة أخرى — اطلب رابط الخدمة المطلوبة من واتساب." });
      }
      scopedPayload = scoped.payload;
      internal = exchange(scoped.payload);
      url.searchParams.set("t", internal);
      url.searchParams.set("token", internal);
      url.searchParams.delete("u"); url.searchParams.delete("n"); url.searchParams.delete("c");
      installRedirectGuard(res, internal, queryToken);
    }
    if (req.method === "POST" && isKnownTokenPost(parts)) {
      const ctype = String(req.headers?.["content-type"] || "").toLowerCase();
      if (ctype && !ctype.includes("application/json")) {
        return sendJson(res, 415, { ok: false, error: "نوع محتوى غير مدعوم لهذا المسار" });
      }
      let rawBody = "";
      try { rawBody = await readBody(req); } catch { return sendJson(res, 400, { ok: false, error: "طلب كبير أو غير صالح" }); }
      let payload = null;
      try { payload = JSON.parse(rawBody || "{}"); } catch { payload = null; }
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        return sendJson(res, 400, { ok: false, error: "JSON غير صالح" });
      }
      const bodyToken = typeof payload.token === "string" && payload.token
        ? payload.token
        : (typeof payload.t === "string" ? payload.t : "");
      if (bodyToken) {
        if (!isScopedWebToken(bodyToken)) {
          return sendJson(res, 401, { ok: false, error: "انتهت صلاحية هذا الرابط القديم — اطلب رابطاً جديداً من واتساب" });
        }
        const scoped = verifyScopedWebToken(bodyToken);
        if (!scoped.ok) return sendJson(res, 401, { ok: false, error: scoped.reason });
        const legacyGachaPull = scoped.payload.scope === "gacha" &&
          parts[0] === "api" && parts[1] === "clanwars" && parts[2] === "action" && payload.action === "pull";
        if (!legacyGachaPull && !scopeAllowsPath(scoped.payload.scope, parts)) {
          return sendJson(res, 403, { ok: false, error: "هذا الرابط مخصص لخدمة أخرى — اطلب رابط الخدمة المطلوبة من واتساب." });
        }
        if (scopedPayload && (scopedPayload.u !== scoped.payload.u || scopedPayload.scope !== scoped.payload.scope)) {
          return sendJson(res, 403, { ok: false, error: "توكن الرابط لا يطابق توكن الطلب — أعد فتح الرابط من واتساب." });
        }
        if (parts[1] === "refresh-token") {
          // refresh يحتاج التوكن المقيّد نفسه للتدوير/الإبطال — لا تبديل داخلي
          req = replayJsonRequest(req, rawBody);
          rawBody = null;
        } else {
          internal = exchange(scoped.payload);
          if (!scopedPayload) installRedirectGuard(res, internal, bodyToken);
        }
        scopedPayload = scoped.payload;
      } else if (!internal) {
        // بلا توكن: المعالج نفسه يرد 401 عربيًا — لا نصنع هوية من فراغ
        req = replayJsonRequest(req, rawBody);
        rawBody = null;
      }
      if (rawBody !== null) {
        if (internal) {
          if ("token" in payload || !("t" in payload)) payload.token = internal;
          if ("t" in payload) payload.t = internal;
        }
        req = replayJsonRequest(req, JSON.stringify(payload));
      }
    }
  }

  if (!parts.length && req.method === "GET" && await handleMadaraRootSearch(url, res)) return;

  // ── ملفات جذر قياسية + مسارات قصيرة صادقة (لا سقوط صامت لصفحة التنصيب) ──
  if ((req.method === "GET" || req.method === "HEAD") && parts.length === 1) {
    const origin = (() => {
      const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
      const proto = String(req.headers["x-forwarded-proto"] || "https").split(",")[0].trim();
      return /^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(host) ? `${proto === "http" ? "http" : "https"}://${host}` : "";
    })();
    if (parts[0] === "favicon.ico") {
      // أيقونة حقيقية (PNG المانجا) بدل 404 — تُفك من .b64 مرة وتُخزّن
      if (!global.__musashiFavicon) {
        try {
          const b64 = fs.readFileSync(path.join(__dirname, "..", "manga-site", "icons", "favicon-32.png.b64"), "utf8").replace(/\s+/g, "");
          global.__musashiFavicon = Buffer.from(b64, "base64");
        } catch { global.__musashiFavicon = null; }
      }
      if (global.__musashiFavicon?.length) {
        res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" });
        return res.end(req.method === "HEAD" ? undefined : global.__musashiFavicon);
      }
      res.writeHead(302, { Location: "/manga/icons/favicon-32.png", "Cache-Control": "no-store" });
      return res.end();
    }
    if (parts[0] === "robots.txt") {
      const body = `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /panel\n${origin ? `Sitemap: ${origin}/sitemap.xml\nSitemap: ${origin}/anime/sitemap.xml\n` : ""}`;
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" });
      return res.end(req.method === "HEAD" ? undefined : body);
    }
    if (parts[0] === "sitemap.xml") {
      const paths = ["/", "/anime/", "/manga/", "/hub", "/chess/"];
      const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        paths.map((x) => `  <url><loc>${origin}${x}</loc></url>`).join("\n") + "\n</urlset>\n";
      res.writeHead(200, { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" });
      return res.end(req.method === "HEAD" ? undefined : xml);
    }
    if (parts[0] === "manifest.json") {
      res.writeHead(302, { Location: "/manga/manifest.webmanifest", "Cache-Control": "no-store" });
      return res.end();
    }
    // مسارات قصيرة حقيقية: تسجيل/دخول حساب الأنمي، والغاتشا الرسمية
    const shortRoutes = { login: "/anime/#/login", register: "/anime/#/register", gacha: "/games/gacha" };
    if (shortRoutes[parts[0]]) {
      const target = parts[0] === "gacha"
        ? shortRoutes.gacha + (url.search || "")
        : shortRoutes[parts[0]];
      res.writeHead(302, { Location: target, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
      return res.end();
    }
  }
  // /manga بلا شرطة: الشكل القانوني /manga/ حتى يطابق نطاق SW (/manga/)
  // والروابط النسبية (manifest/icons/version) — مع حفظ الاستعلام.
  if ((req.method === "GET" || req.method === "HEAD") && url.pathname === "/manga") {
    res.writeHead(302, { Location: "/manga/" + (url.search || ""), "Cache-Control": "no-store" });
    return res.end();
  }
  if ((req.method === "GET" || req.method === "HEAD") &&
      parts[0] === "manga" && parts.length === 2 && ["login", "register"].includes(parts[1])) {
    res.writeHead(302, { Location: "/manga/#/auth", "Cache-Control": "no-store" });
    return res.end();
  }

  if (parts[0] === "ui" && parts[1] === "musashi-ui.js" && (req.method === "GET" || req.method === "HEAD")) {
    return serveMusashiUi(res);
  }
  if (parts[0] === "ui" && parts[1] === "music-admin.js" && (req.method === "GET" || req.method === "HEAD")) {
    return serveMusicAdminScript(res);
  }
  if (parts[0] === "ui" && parts[1] === "musashi-audio.css" && (req.method === "GET" || req.method === "HEAD")) {
    const file = path.join(WEBGAMES_DIR, "musashi-audio.css");
    if (!fs.existsSync(file)) return sendJson(res, 404, { ok: false, error: "ملف التنسيق غير موجود" });
    res.writeHead(200, {
      "Content-Type": "text/css; charset=utf-8",
      ...REVALIDATE_HEADERS,
      "X-Content-Type-Options": "nosniff",
    });
    return res.end(fs.readFileSync(file));
  }
  if (parts[0] === "ui" && parts[1] === "musashi-brand.css" && (req.method === "GET" || req.method === "HEAD")) {
    const file = path.join(WEBGAMES_DIR, "musashi-brand.css");
    if (!fs.existsSync(file)) return sendJson(res, 404, { ok: false, error: "ملف التنسيق غير موجود" });
    res.writeHead(200, {
      "Content-Type": "text/css; charset=utf-8",
      ...REVALIDATE_HEADERS,
      "X-Content-Type-Options": "nosniff",
    });
    return res.end(fs.readFileSync(file));
  }
  if (parts[0] === "assets" && parts[1] === "musashi" && (req.method === "GET" || req.method === "HEAD")) {
    return serveMusashiAsset(res, String(parts[2] || ""));
  }
  if (parts[0] === "ui" && parts[1] === "fonts" && (req.method === "GET" || req.method === "HEAD")) {
    return serveUiFont(res, String(parts[2] || ""));
  }
  if (parts[0] === "ui" && parts[1] === "chess-engine.js" && (req.method === "GET" || req.method === "HEAD")) {
    return serveChessEngine(res);
  }
  if (parts[0] === "ui" && parts[1] === "chess-legend.js" && (req.method === "GET" || req.method === "HEAD")) {
    return serveChessLegend(res);
  }
  // /ui/* نطاق داخلي بقائمة بيضاء — المجهول منه 404 محليًا، لا يُمرَّر لبروكسي
  // موقع التنصيب (كان يرد 502/503 SITE_OFFLINE ويخفي أن الملف غير موجود أصلًا)
  if (parts[0] === "ui") {
    return sendJson(res, 404, { ok: false, error: "الملف غير موجود" });
  }
  // ♟️ مسار شطرنج واحد رئيسي /chess/ — وكل القديم يُحوَّل إليه
  if (parts[0] === "chess" && (req.method === "GET" || req.method === "HEAD")) {
    // /chess بلا شرطة أخيرة كان يكسر ./app.js و./style.css النسبيين (يُحلان إلى /app.js)
    if (url.pathname === "/chess") {
      res.writeHead(302, { Location: "/chess/" + (url.search || ""), "Cache-Control": "no-store" });
      return res.end();
    }
    return serveChessUnified(res, typeof parts[1] === "string" ? parts[1] : "");
  }
  if ((req.method === "GET" || req.method === "HEAD") && (parts[0] === "chess2" ||
      (parts[0] === "games" && (parts[1] === "chess" || parts[1] === "chesslegend")))) {
    if (redirectLegacyChess(req, res, url)) return;
    // /chess2/* نطاق قديم مملوك هنا بالكامل — غير المعروف منه 404 صارم،
    // لا يسقط لبروكسي الموقع فيرد 502 مضللًا بدل «غير موجود»
    if (parts[0] === "chess2") return sendJson(res, 404, { ok: false, error: "الملف غير موجود" });
  }
  // مركز الألعاب: مداخل قصيرة/قديمة لا ترد 404 أبدًا (كانت /games تسقط قبل إعادة توجيه اللوحة)
  if (req.method === "GET" && (parts.length === 0 ? false :
      (parts[0] === "games" && !parts[1]) || ["arcade", "games-center", "center"].includes(parts[0]))) {
    res.writeHead(302, { Location: "/hub" + (url.search || ""), "Cache-Control": "no-store" });
    return res.end();
  }
  if ((req.method === "GET" || req.method === "HEAD") && parts[0] === "arcade2") {
    res.writeHead(302, { Location: "/games/arcade2" + (url.search || ""), "Cache-Control": "no-store" });
    return res.end();
  }
  // المقطع الأساسي يُخدم من خادم الألعاب نفسه حتى لا تعتمد الموسيقى على بروكسي موقع التنصيب
  if ((req.method === "GET" || req.method === "HEAD") && url.pathname === "/images/musashi/pans-labyrinth-lullaby.mp3") {
    const file = path.join(__dirname, "..", "web", "public", "images", "musashi", "pans-labyrinth-lullaby.mp3");
    // بثّ بـ Range فعلي (كان readFileSync كاملًا بلا Range رغم إعلان Accept-Ranges:
    // التقديم/الاستئناف بعد انقطاع كان يعيد التحميل من الصفر ويجمّد الخادم لحظيًا)
    if (!streamAudioFile(req, res, file, { mime: "audio/mpeg", cacheControl: "public, max-age=604800" }))
      return sendJson(res, 404, { ok: false, error: "المقطع الأساسي غير موجود" });
    return;
  }
  if (parts[0] === "games" && (req.method === "GET" || req.method === "HEAD")) {
    const gameName = parts[1] || "";
    try {
      const t = url.searchParams.get("t") || "";
      if (t && isValidGame(gameName)) {
        const token = verifyWebToken(t);
        if (token.ok && token.payload?.u) markWebGameActive(gameName, token.payload.c || "");
      }
    } catch {}
    return serveGameFile(res, gameName);
  }
  if (["hub", "roulette", "mines", "music-admin"].includes(parts[0]) && (req.method === "GET" || req.method === "HEAD")) {
    return serveStandalonePage(res, parts[0]);
  }
  if (parts[0] === "api" && parts[1] === "hub" && parts[2] === "state" && req.method === "GET") {
    return handleHubState(url, res);
  }
  if (parts[0] === "api" && parts[1] === "casino" && parts[2] === "state" && req.method === "GET") {
    return handleCasinoState(url, res);
  }
  if (parts[0] === "dev" && (req.method === "GET" || req.method === "HEAD")) {
    return serveStandalonePage(res, "dev");
  }
  if (parts[0] === "api" && parts[1] === "dev" && parts[2] === "state" && req.method === "GET") {
    return handleDevState(url, res);
  }
  if (parts[0] === "api" && parts[1] === "refresh-token" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse((await readBody(req)) || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "JSON غير صالح" });
    }
    return handleRefreshToken(payload, res);
  }
  if (parts[0] === "api" && parts[1] === "casino" && parts[2] === "roulette" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse((await readBody(req)) || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "JSON غير صالح" });
    }
    return handleCasinoRoulette(payload, res);
  }
  if (parts[0] === "api" && parts[1] === "dev" && parts[2] === "maintenance" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse((await readBody(req)) || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "JSON غير صالح" });
    }
    return handleDevMaintenance(payload, res);
  }
  if (parts[0] === "api" && parts[1] === "casino" && parts[2] === "mines" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse((await readBody(req)) || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "JSON غير صالح" });
    }
    return handleCasinoMines(payload, res);
  }
  // 🏦 بنك المون الجديد + قائمة top (bank-top.html بالصورة الذهبية) مربوطة فعليًا:
  // /bank · /top · /bank-classic (القديمة) · /api/bank/view · /api/bank/op · /api/top
  // قبل مسارات api/bank العامة حتى لا تبتلعها.
  if (await handleBankTopWebRequest(req, res, url, parts)) return;
  // ⚠️ مسارات البنك المتقدم تُفحص قبل المسار العام api/bank (وإلا كانت كوداً ميتاً)
  if (parts[0] === "api" && parts[1] === "bank" && parts[2] === "advanced" && parts[3] === "state" && req.method === "GET") {
    return handleBankAdvState(url, res);
  }
  if (parts[0] === "api" && parts[1] === "bank" && parts[2] === "advanced" && parts[3] === "action" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse((await readBody(req)) || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "JSON غير صالح" });
    }
    return handleBankAdvAction(payload, res);
  }
  if (parts[0] === "wp-admin" && parts[1] === "admin-ajax.php" && (req.method === "GET" || req.method === "POST")) {
    return handleMadaraAjax(req, res, url);
  }
  // 🎌 MUSASHI ANIME (مجلد anime-site/) على /anime فقط — الباكند يُقلع
  // تلقائيًا من عملية البوت (lib/animeSiteSupervisor.js) على منفذ داخلي
  // 8899، والبروكسي يزيل بادئة /anime ويعيد كتابة مسارات الموقع
  // المطلقة (/api/* والأصول) إلى /anime/* حتى لا تتصادم API الأنمي
  // مع API المانجا/البوت ولا تُبتلع مسارات /manga و/panel.
  // ANIME_SITE=off يرد عربيًا بوضوح دون إقلاع أي شيء.
  if (parts[0] === "anime") {
    return proxyToAnimeSite(req, res, url, parts);
  }
  // موقع Musashi الجديد (مجلد manga-site/) يحل محل قارئ المانجا القديم
  // على نفس الرابط /manga الذي يرسله أمر .مانجا_ويب. الباكند يُقلع تلقائيًا
  // من عملية البوت (lib/mangaSiteSupervisor.js) على منفذ داخلي 8787.
  // MANGA_SITE=off يرجع فورًا للقارئ القديم دون حذف أي شيء.
  // 📱 صفحة تحميل تطبيق «مانجا موساشي» + ملف APK — قبل بروكسي الموقع
  // وقبل القارئ القديم حتى لا يبتلع أيٌّ منهما /manga/download.
  if (handleMangaAppDownloadRequest(req, res, url, parts)) return;
  if (isMangaSiteRequest(parts, req)) {
    return proxyToMangaSite(req, res, url, parts);
  }
  if (parts[0] === "manga" || (parts[0] === "api" && parts[1] === "manga")) {
    return handleMangaWebRequest(req, res, url, parts);
  }
  if (parts[0] === "clanwars" || (parts[0] === "api" && parts[1] === "clanwars")) {
    return handleClanWarsWebRequest(req, res, url, parts);
  }
  if (parts[0] === "arena" || (parts[0] === "api" && parts[1] === "arena")) {
    return handleArenaWebRequest(req, res, url, parts);
  }
  if (parts[0] === "study" || (parts[0] === "api" && parts[1] === "study")) {
    return handleStudyWebRequest(req, res, url, parts);
  }
  if (parts[0] === "board" || (parts[0] === "api" && parts[1] === "board")) {
    return handleBoardWebRequest(req, res, url, parts);
  }
  if (parts[0] === "bankdev" && (req.method === "GET" || req.method === "HEAD")) {
    return serveBankDevPage(res);
  }
  if (parts[0] === "api" && parts[1] === "bank" && parts[2] === "devpanel" && parts[3] === "state" && req.method === "GET") {
    return handleBankDevPanelState(url, res);
  }
  if (parts[0] === "api" && parts[1] === "bank" && parts[2] === "goals" && parts[3] === "state" && req.method === "GET") {
    return handleBankGoalsState(url, res);
  }
  if (parts[0] === "api" && parts[1] === "bank" && parts[2] === "goals" && parts[3] === "action" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse((await readBody(req)) || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "JSON غير صالح" });
    }
    return handleBankGoalsAction(payload, res);
  }
  if (parts[0] === "api" && parts[1] === "bank") {
    // لا ابتلاع صامت: مسار بنك مجهول = 404 عربي، لا حالة حساب 200 تخفي خطأ العميل
    if (!["state", "action"].includes(parts[2]) || parts.length > 3) {
      return sendJson(res, 404, { ok: false, error: "مسار البنك غير موجود — حدّث الصفحة أو أعد فتح البنك من .بنك" });
    }
    // idempotency ويب مرتبط بالمبلغ والهدف قبل أي تنفيذ: نفس المفتاح ونفس
    // العملية يعيد النتيجة الأصلية، وبمبلغ/هدف مختلف تعارض 409 بلا خصم.
    if (req.method === "POST" && parts[2] === "action") {
      let rawBody;
      try { rawBody = await readBody(req); } catch { return sendJson(res, 400, { ok: false, error: "طلب كبير أو غير صالح" }); }
      let payload = {};
      try { payload = JSON.parse(rawBody || "{}"); } catch { return sendJson(res, 400, { ok: false, error: "JSON غير صالح" }); }
      const action = cleanText(payload?.action, 24);
      const idemRaw = typeof payload?.idemKey === "string" ? payload.idemKey.slice(0, 80) : "";
      const tokenCheck = verifyWebToken(String(payload?.token || ""));
      const mutating = idemRaw && tokenCheck.ok && !["ai_ask", "owner_stats"].includes(action);
      const idemOpts = mutating ? {
        actor: tokenCheck.payload.u, key: `web:${idemRaw}`, op: action,
        amount: payload?.amount ?? "", target: payload?.to ?? payload?.itemId ?? payload?.jobId ?? "",
        extra: payload?.days ?? payload?.type ?? "",
      } : null;
      // حد المعدل قبل الاعتراض: التكرار والتعارض والpending تُحسب فيه
      // أيضًا، فلا إغراق بلا حد بصاحب توكن صالح.
      let rateAlreadyCounted = false;
      if (tokenCheck.ok && !["ai_ask", "owner_stats"].includes(action)) {
        const rate = checkBankWebRate(tokenCheck.payload.u);
        if (!rate.allowed) return sendJson(res, 429, { ok: false, error: "عدد كبير من العمليات — انتظر دقيقة." });
        rateAlreadyCounted = true;
      }
      if (idemOpts) {
        // حجز pending ذري قبل أي تنفيذ: متزامن بنفس المفتاح يأخذ 409
        // قابلًا لإعادة المحاولة، ولا ينفّذ عملية ثانية أبدًا.
        const prior = reserveIdempotent(global.db, idemOpts);
        if (prior?.conflict || prior?.pending) {
          return sendJson(res, 409, { ok: false, code: prior.code, error: prior.error });
        }
        if (prior?.duplicate) return sendJson(res, 200, prior.result);
      }
      const replayReq = {
        method: "POST", headers: req.headers,
        on(event, cb) {
          if (event === "data") queueMicrotask(() => cb(Buffer.from(rawBody)));
          if (event === "end") queueMicrotask(() => cb());
          return this;
        },
        destroy() {},
      };
      if (!idemOpts) return handleBankWebRequest(replayReq, res, url, { rateAlreadyCounted });
      const originalEnd = res.end.bind(res);
      let settled = false;
      const settle = (result) => {
        if (settled) return;
        settled = true;
        // الحفظ قبل إرسال الاستجابة: لا نافذة يرى فيها العميل النجاح
        // والسجل لم يُحفظ بعد. الفشل يحرر الحجز فلا يُحبس.
        try { completeIdempotent(global.db, { ...idemOpts, result }); } catch {}
      };
      res.end = (chunk, ...rest) => {
        try {
          settle(JSON.parse(Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk || "{}")));
        } catch { settle(null); }
        res.end = originalEnd;
        return originalEnd(chunk, ...rest);
      };
      // انقطاع العميل/المعالج قبل الاستجابة: حرّر الحجز حتى لا يعلق
      // المفتاح، وpending TTL شبكة أمان أخيرة عند انهيار العملية.
      res.once?.("close", () => { if (!settled) { settled = true; try { releaseIdempotent(global.db, idemOpts); } catch {} } });
      try {
        return await handleBankWebRequest(replayReq, res, url, { rateAlreadyCounted });
      } catch (e) {
        if (!settled) { settled = true; try { releaseIdempotent(global.db, idemOpts); } catch {} }
        throw e;
      }
    }
    return handleBankWebRequest(req, res, url);
  }
  if (parts[0] === "health") {
    // الحد الأدنى فقط: لا pid ولا منافذ داخلية ولا أخطاء/إعادات تشغيل ولا
    // حالة اتصال — تلك تفاصيل تشغيل لا تخص زائرًا بلا توكن.
    const manga = mangaSiteStatus();
    const anime = animeSiteStatus();
    return sendJson(res, 200, {
      ok: true, bot: "MUSASHI",
      manga: { enabled: Boolean(manga.enabled), healthy: Boolean(manga.healthy) },
      anime: { enabled: Boolean(anime.enabled), healthy: Boolean(anime.healthy) },
    });
  }
  if (parts[0] === "api" && parts[1] === "scores" && req.method === "GET") {
    const game = url.searchParams.get("game") || "";
    const chat = url.searchParams.get("chat") || "";
    if (!isValidGame(game)) return sendJson(res, 400, { ok: false, error: "لعبة غير معروفة" });
    return sendJson(res, 200, { ok: true, game, scores: getWebScores(game, chat, 10)
      .map((s) => ({ name: displayJid(s.player, s.name), score: s.score, at: s.at })) }); // خصوصية: بلا jid/رقم
  }
  if (parts[0] === "api" && parts[1] === "gacha" && parts[2] === "state" && req.method === "GET") {
    return handleGachaState(url, res);
  }
  if (parts[0] === "weapons" && (req.method === "GET" || req.method === "HEAD")) {
    if (!fs.existsSync(WEAPONS_PAGE)) return sendJson(res, 404, { ok: false, error: "صفحة متجر الأسلحة غير موجودة" });
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      ...NO_STORE_HEADERS,
      "Content-Security-Policy": INLINE_PAGE_CSP,
      "X-Content-Type-Options": "nosniff",
    });
    return res.end(injectBuildVersion(fs.readFileSync(WEAPONS_PAGE, "utf8")));
  }
  if (parts[0] === "api" && parts[1] === "weapons" && (parts[2] === "state" || req.method === "POST")) {
    if (parts[2] === "state" && req.method === "GET") return handleWeaponsState(url, res);
    if (!["buy", "upgrade", "enhance"].includes(parts[2])) {
      return sendJson(res, 404, { ok: false, error: "عملية غير معروفة" });
    }
    let payload;
    try {
      payload = JSON.parse((await readBody(req)) || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "JSON غير صالح" });
    }
    return handleWeaponsAction(payload, res, parts[2]);
  }
  if (parts[0] === "api" && parts[1] === "gacha" && parts[2] === "develop" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse((await readBody(req)) || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "JSON غير صالح" });
    }
    return handleGachaDevelop(payload, res);
  }
  if (parts[0] === "api" && parts[1] === "gacha" && parts[2] === "pull" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse((await readBody(req)) || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "JSON غير صالح" });
    }
    return handleGachaPull(payload, res);
  }
  if (parts[0] === "api" && parts[1] === "games" && parts[2] === "session" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse((await readBody(req)) || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "JSON غير صالح" });
    }
    return handlePlaySessionStart(payload, res);
  }
  if (parts[0] === "api" && parts[1] === "games" && parts[2] === "heartbeat" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse((await readBody(req)) || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "JSON غير صالح" });
    }
    return handleGamesHeartbeat(payload, res);
  }
  if (parts[0] === "api" && parts[1] === "chess" && parts[2] === "profile" && req.method === "GET") {
    return handleChessProfile(url, res);
  }
  if (parts[0] === "api" && parts[1] === "chess" && parts[2] === "result" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse((await readBody(req)) || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "JSON غير صالح" });
    }
    return handleChessResultPost(payload, res);
  }
  if (parts[0] === "api" && parts[1] === "rooms") {
    if (req.method === "GET" && parts[2] && parts[3] === "events") {
      return streamChessRoom(req, res, cleanText(parts[2], 40), url.searchParams.get("t") || "");
    }
    if (req.method === "GET" && !parts[2]) {
      // اللوبي للمصادَقين فقط، وأكواد الانضمام لا تظهر فيه أبدًا — الانضمام
      // العام بمعرّف الغرفة، والكود يبقى سرًّا بين الأعضاء ومن دعوه.
      const token = verifyWebToken(url.searchParams.get("t") || url.searchParams.get("token") || "");
      if (!token.ok) return sendJson(res, 401, { ok: false, error: token.reason });
      const game = cleanText(url.searchParams.get("game") || "", 16);
      const rooms = listPublicRooms({ game }).map(({ code, ...rest }) => rest);
      return sendJson(res, 200, { ok: true, rooms });
    }
    if (req.method === "GET" && parts[2]) {
      const token = verifyWebToken(url.searchParams.get("t") || "");
      if (!token.ok) return sendJson(res, 401, { ok: false, error: token.reason });
      const snap = roomSnapshot(cleanText(parts[2], 40), String(token.payload?.u || ""), { aliases: tokenViewerAliases(token.payload) });
      if (snap.ok && snap.room.game === "chess" && snap.room.status === "ended-round") {
        try { recordChessRoomEnd(parts[2], snap.room.state); } catch {}
      }
      return sendJson(res, snap.ok ? 200 : 404, sanitizeRoomCode(snap));
    }
    if (req.method === "POST") {
      let payload;
      try {
        payload = JSON.parse((await readBody(req)) || "{}");
      } catch {
        return sendJson(res, 400, { ok: false, error: "JSON غير صالح" });
      }
      return handleRoomsAction(payload, res);
    }
  }
  if (parts[0] === "api" && parts[1] === "score" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse((await readBody(req)) || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "JSON غير صالح" });
    }
    const token = verifyWebToken(String(payload?.token || ""));
    if (!token.ok) return sendJson(res, 401, { ok: false, error: token.reason });
    if (isValidGame(payload?.game)) markWebGameActive(payload.game, token.payload.c || "");
    const rawScore = strictNonNegativeInt(payload?.score);
    if (!isValidGame(payload?.game) || rawScore === null) {
      return sendJson(res, 400, { ok: false, error: "نتيجة غير صالحة" });
    }
    // سقف معقول لكل لعبة + مكافأة مشروطة بجلسة لعب خادمية بعمر كافٍ:
    // نتيجتان ملفقتان فوريتان لا تمنحان شيئًا بعد الآن.
    const cap = GAME_SCORE_CAPS[normalizeGame(payload.game)] ?? 100_000;
    const session = checkPlaySession(payload?.sessionId, token.payload.u, payload.game, { consume: true });
    const result = await recordWebScore({
      game: payload.game,
      chat: token.payload.c || "",
      player: token.payload.u,
      name: payload?.name,
      score: Math.min(rawScore, cap),
    }, { rewardEligible: session.ok });
    return sendJson(res, result.ok ? 200 : 400, { ...result, capped: rawScore > cap, rewardEligible: session.ok });
  }
  if (await handleUnifiedPanelWebRequest(req, res, url, parts)) return;
  if (parts[0] === "api" && !SITE_API_PREFIXES.has(parts[1] || "")) {
    return sendJson(res, 404, { ok: false, error: "المسار غير موجود على خادم البوت — حدّث الصفحة؛ إن استمر فنسخة الويب على الاستضافة قديمة وتحتاج تحديثًا كاملًا" });
  }
  return proxyToSite(req, res);
}

/**
 * تمرير الطلبات غير المعروفة إلى موقع التنصيب المدمج (web/server.js على SITE_PORT داخليًا)
 * حتى يعمل الموقع والألعاب من نفس العنوان العام. يمكن تعطيله بـ SITE_PROXY=0.
 */
function siteProxyTarget() {
  if (/^(0|false|off)$/i.test(String(process.env.SITE_PROXY || ""))) return null;
  const port = Number(process.env.SITE_PORT || 3001); // يطابق افتراضي index.js/DEPLOY-HOSTING — 3000 هو المنفذ العام نفسه
  if (!Number.isFinite(port) || port <= 0) return null;
  const gamesPort = global.__gamesWebServer?.address()?.port;
  if (gamesPort && port === gamesPort) return null;
  return { host: "127.0.0.1", port };
}


/** هل هذا الطلب لموقع Musashi الجديد؟ (صفحة /manga + API الموقع وأصوله) */
// بادئات API موقع التنصيب — ما عداها تحت /api/ يرد 404 عربيًا بدل بروكسي أعمى
const SITE_API_PREFIXES = new Set([
  "ai", "announcements", "auth", "channel", "chat", "commands", "complaints",
  "dev", "health", "install", "leaderboard", "me", "music", "owner", "stats",
]);
const MANGA_SITE_API = new Set([
  "catalog", "comments", "developer-card", "leaderboard", "announcements",
  "notifications", "push", "reading", "recommendations", "sources",
  "sync", "usernames", "users", "works", "admin", "openapi.json",
]);
// مسارات تتصادم أسماؤها بين موقع المانجا وموقع التنصيب — تُحسم بالمسار الفرعي:
// التنصيب: /api/stats · /api/me · /api/auth/request|verify|logout(كوكي)
// المانجا: /api/stats/me · /api/me/* · /api/auth/login|register|me|forgot|reset|
//          verify-email|resend-verification|logout(Bearer)
const MANGA_AUTH_PATHS = new Set([
  "login", "register", "me", "forgot", "reset", "verify-email", "resend-verification",
]);
export function isMangaSiteRequest(parts, req = null) {
  if (/^(0|false|off)$/i.test(String(process.env.MANGA_SITE || ""))) return false;
  if (parts[0] === "manga" && parts.length === 1) return true;
  // أصول PWA تحت البادئة القانونية /manga/ (SW بنطاق /manga/ لا الجذر):
  // sw.js/manifest/version/index/icons/assets تُمرَّر لباكند المانجا بلا بادئة.
  if (parts[0] === "manga" && parts.length === 2 &&
      ["sw.js", "manifest.webmanifest", "version.json", "releases.json",
       "index.html", "favicon.png"].includes(parts[1])) return true;
  if (parts[0] === "manga" && parts.length === 3 &&
      (parts[1] === "icons" || parts[1] === "assets")) return true;
  if (parts[0] === "api" && parts[1] === "stats") return parts[2] === "me";
  if (parts[0] === "api" && parts[1] === "me") return parts.length > 2;
  if (parts[0] === "api" && parts[1] === "auth") {
    if (MANGA_AUTH_PATHS.has(parts[2] || "")) return true;
    if (parts[2] === "logout") return /^Bearer\s+/i.test(String(req?.headers?.authorization || ""));
    return false;
  }
  if (parts[0] === "api" && MANGA_SITE_API.has(parts[1])) return true;
  if (["manifest.webmanifest", "sw.js", "version.json", "releases.json", "favicon.png", "index.html"].includes(parts[0])) return true;
  if (parts[0] === "icons" || parts[0] === "uploads") return true;
  if (parts[0] === "assets" && /^musashi-/.test(parts[1] || "")) return true;
  return false;
}

/** صفحة عربية واضحة بدل 502 خام أثناء إقلاع باكند المانجا — تُحدّث نفسها. */
function sendMangaStartingPage(res) {
  const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="5"><title>مكتبة المانجا — جارٍ التشغيل</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0d1117;color:#e8e3d5;font-family:system-ui,'Segoe UI',Tahoma,sans-serif;text-align:center;padding:24px;box-sizing:border-box}
.card{max-width:520px;background:#151b24;border:1px solid #2a3442;border-radius:18px;padding:32px 26px}
h1{font-size:24px;margin:0 0 12px;color:#e7c46a}p{line-height:1.9;color:#b9c2cf;margin:8px 0}
.spin{width:44px;height:44px;margin:0 auto 18px;border:4px solid #2a3442;border-top-color:#2ea86a;border-radius:50%;animation:s 1s linear infinite}
@keyframes s{to{transform:rotate(360deg)}}a.btn{display:inline-block;margin-top:16px;background:#2ea86a;color:#fff;text-decoration:none;padding:12px 28px;border-radius:12px;font-weight:700}
.small{font-size:13px;color:#7d8898}</style></head><body><div class="card">
<div class="spin"></div><h1>📚 مكتبة المانجا تُقلع الآن</h1>
<p>البوت يُشغّل موقع المانجا تلقائيًا — لا تحتاج أي خطوة. ستُفتح المكتبة وحدها خلال ثوانٍ.</p>
<a class="btn" href="">🔄 إعادة المحاولة الآن</a>
<p class="small">إن بقيت هذه الصفحة أكثر من دقيقة: افتح <b dir="ltr">/health</b> على نفس النطاق — إن لم يردّ أصلًا فالعملية العامة متوقفة أو النفق يشير لمنفذ خاطئ (يجب أن يشير لمنفذ البوت العام GAMES_PORT/PORT، لا لمنفذ المانجا الداخلي). وإن ردّ وفيه manga.healthy=false فراجع سجل الاستضافة عن أسطر [manga-site].</p>
</div></body></html>`;
  res.writeHead(503, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "5", "X-Content-Type-Options": "nosniff" });
  res.end(html);
}

function proxyToMangaSite(req, res, url, parts) {
  const port = mangaSitePort();
  const targetPath = parts[0] === "manga" && parts.length === 1
    ? "/app" + (url.search || "")
    : parts[0] === "manga" && parts.length > 1
      ? "/" + parts.slice(1).join("/") + (url.search || "")
      : req.url;
  const isPage = parts[0] === "manga" && parts.length === 1 && req.method === "GET";
  const fail = (code, message) => {
    // إحياء كسول: أي طلب مانجا وباكندها ميت = محاولة إقلاع فورية من المشرف
    void ensureMangaSite();
    if (res.headersSent) { res.end(); return; }
    if (isPage) return sendMangaStartingPage(res);
    return sendJson(res, 503, { ok: false, error: code, message, retryable: true });
  };
  const upstream = http.request(
    { host: "127.0.0.1", port, path: targetPath, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${port}` } },
    (up) => {
      const headers = { ...up.headers };
      const ct = String(headers["content-type"] || "");
      if (/\/(sw\.js|version\.json|releases\.json)(\?|$)/.test(targetPath) ||
          ct.startsWith("text/html")) {
        headers["cache-control"] = NO_STORE_HEADERS["Cache-Control"];
        headers["cdn-cache-control"] = "no-store";
        headers["cloudflare-cdn-cache-control"] = "no-store";
        delete headers.etag;
        delete headers["last-modified"];
      }
      res.writeHead(up.statusCode || 502, headers); up.pipe(res);
    }
  );
  upstream.setTimeout(15000, () => {
    fail("MANGA_TIMEOUT", "موقع المانجا يُقلع أو لا يستجيب بعد — انتظر ثوانٍ وحاول مجددًا؛ المشرف الداخلي يعيد تشغيله تلقائيًا.");
    upstream.destroy();
  });
  upstream.on("error", () => {
    fail("MANGA_OFFLINE", "موقع المانجا يُقلع الآن تلقائيًا من عملية البوت — انتظر ثوانٍ وحدّث الصفحة. إن استمر أكثر من دقيقة فراجع /health وسجل الاستضافة (أسطر [manga-site]).");
  });
  req.pipe(upstream);
}

/**
 * 🎌 بروكسي MUSASHI ANIME: /anime/* ← anime-site على 127.0.0.1:8899.
 *
 * حلّ المسارات (موثّق — فُحص index.html/app.js/sw.js/manifest في
 * مشروع الأنمي الأصلي): الموقع يستخدم مسارات مطلقة من الجذر
 * (/api/home، /app.js، /styles.css، /media/*، /sw.js…) وتوجيه هاش
 * (#/home) لا يصل الخادم أصلًا. حقن <base> وحده لا يصلح المسارات
 * المطلقة، وخدمة /api/* من الجذر تصادم API المانجا/البوت/التنصيب
 * (auth/me/comments/admin…). لذا:
 * 1) الطلب: تُزال بادئة /anime فيصل الباكند كما صُمم (/anime/api/home
 *    ← /api/home، /anime/ ← /).
 * 2) الرد النصي (HTML/JS/CSS/JSON/manifest/XML): تُعاد كتابة المسارات
 *    المطلقة المعروفة فقط إلى /anime/* — قائمة بيضاء (/api/ و/media/
 *    وأصول الموقع) حتى لا نفسد سلاسل مثل "/>" في SVG داخل app.js.
 *    يشمل ذلك SHELL في sw.js وscope/start_url في manifest وروابط
 *    sitemap/robots، وJSON الذي يحمل /media/* (أفاتار/أغلفة).
 * 3) كوكي الجلسة Path=/ ← Path=/anime/ فينحصر بالموقع ولا يتسرب
 *    لمسارات البوت/المانجا/البانل، وLocation المطلق يُبادأ بـ/anime.
 * ملحوظة توافق: نسخة anime-site المدمجة في البوت تبادئ نفسها أصلًا
 * (app.js فيه const BASE='/anime' وsw.js يشتقها من نطاق التسجيل،
 * والخادم يجرّد /anime إن وصلته) — إعادة كتابة JS كهذا كانت ستضاعف
 * البادئة (/anime/anime/…) وتكسر تجاوز API في service worker، لذا
 * يُترك JS المُبادئ لنفسه كما هو، وتُعاد كتابة النسخة الأصلية ذات
 * المسارات المطلقة فقط. إعادة الكتابة عديمة الأثر على ما هو مُبادأ
 * أصلًا (/anime/styles.css في index.html لا تُمس).
 * النطاق محصور بـ parts[0]==="anime" فقط: /manga و/panel وبقية
 * مسارات البوت لا تُبتلع أبدًا.
 */
const ANIME_REWRITE_PREFIXES = ["/api/", "/media/"];
const ANIME_REWRITE_FILES = [
  "app.js", "styles.css", "logo.webp", "manifest.webmanifest", "sw.js",
  "version.json",
  "index.html", "offline.html", "hero-art.webp", "poster-neon.webp",
  "poster-witch.webp", "poster-mecha.webp", "robots.txt", "sitemap.xml",
  "favicon.ico",
];
export function rewriteAnimeBody(text, { targetPath = "", contentType = "" } = {}) {
  let out = String(text);
  // JS يبادئ نفسه بـ BASE (النسخة المدمجة) يُترك كما هو — انظر التوثيق أعلاه
  if (/javascript/.test(contentType) && /const BASE\s*=/.test(out)) return out;
  // مسارات مطلقة معروفة بعد فاصلة اقتباس/قوس/مساواة/نقطتين (HTML/JS/CSS/JSON)
  const known = `(?:${ANIME_REWRITE_PREFIXES.map((p) => p.slice(1)).join("|")}|(?:${ANIME_REWRITE_FILES.map((f) => f.replace(/\./g, "\\.")).join("|")})(?=[?#"'\`)\\s<]|$))`;
  out = out.replace(new RegExp(`(["'\`(=:\\s])/(?=${known})`, "g"), "$1/anime/");
  // روابط هاش مطلقة "/#/home" (manifest shortcuts/start_url)
  out = out.replace(/(["'`])\/(?=#\/)/g, "$1/anime/");
  if (targetPath === "/sw.js") {
    // SHELL يبدأ بـ '/' وحده — إعادة كتابته هنا فقط حتى لا نمس '/' في app.js
    out = out.replace(/\[\s*(["'`])\/(["'`])/, "[$1/anime/$2");
  }
  if (/manifest/.test(contentType) || targetPath === "/manifest.webmanifest") {
    out = out.replace(/("scope"\s*:\s*")\/(")/, "$1/anime/$2");
  }
  if (targetPath === "/robots.txt") {
    out = out
      .replace(/^Allow:\s*\/$/m, "Allow: /anime/")
      .replace(/^Disallow:\s*\/api\/$/m, "Disallow: /anime/api/")
      .replace(/(?<!\/anime)(\/sitemap\.xml)/, "/anime$1");
  }
  if (targetPath === "/sitemap.xml") {
    out = out.replace(/(<loc>https?:\/\/[^/<]+)\/(?=<|#)/g, "$1/anime/");
  }
  return out;
}

/** صفحة عربية واضحة بدل 502 خام أثناء إقلاع موقع الأنمي — تُحدّث نفسها. */
function sendAnimeStartingPage(res) {
  const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="5"><title>موساشي أنمي — جارٍ التشغيل</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#08070d;color:#f2ecff;font-family:system-ui,'Segoe UI',Tahoma,sans-serif;text-align:center;padding:24px;box-sizing:border-box}
.card{max-width:520px;background:#14101f;border:1px solid #352a52;border-radius:18px;padding:32px 26px}
h1{font-size:24px;margin:0 0 12px;color:#e879c6}p{line-height:1.9;color:#c9bfe0;margin:8px 0}
.spin{width:44px;height:44px;margin:0 auto 18px;border:4px solid #352a52;border-top-color:#2ea86a;border-radius:50%;animation:s 1s linear infinite}
@keyframes s{to{transform:rotate(360deg)}}a.btn{display:inline-block;margin-top:16px;background:#2ea86a;color:#fff;text-decoration:none;padding:12px 28px;border-radius:12px;font-weight:700}
.small{font-size:13px;color:#8d81a8}</style></head><body><div class="card">
<div class="spin"></div><h1>🎌 جارٍ تشغيل موساشي أنمي</h1>
<p>البوت يُشغّل موقع الأنمي تلقائيًا — لا تحتاج أي خطوة. سيُفتح الموقع وحده خلال ثوانٍ.</p>
<a class="btn" href="">🔄 إعادة المحاولة الآن</a>
<p class="small">إن بقيت هذه الصفحة أكثر من دقيقة: افتح <b dir="ltr">/health</b> على نفس النطاق — إن ردّ وفيه anime.healthy=false فراجع سجل الاستضافة عن أسطر [anime-site].</p>
</div></body></html>`;
  res.writeHead(503, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "5", "X-Content-Type-Options": "nosniff" });
  res.end(html);
}

/** ANIME_SITE=off: رد عربي صريح (قرار إعداد، لا عطل) — بلا تحديث تلقائي. */
function sendAnimeDisabled(res, isPage) {
  const message = "موساشي أنمي متوقف حاليًا من إعدادات البوت (ANIME_SITE=off) — فعّله من إعدادات الاستضافة ثم أعد تشغيل البوت.";
  if (!isPage) return sendJson(res, 503, { ok: false, error: "ANIME_DISABLED", message, retryable: false });
  const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>موساشي أنمي — متوقف حاليًا</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#08070d;color:#f2ecff;font-family:system-ui,'Segoe UI',Tahoma,sans-serif;text-align:center;padding:24px;box-sizing:border-box}
.card{max-width:520px;background:#14101f;border:1px solid #352a52;border-radius:18px;padding:32px 26px}
h1{font-size:24px;margin:0 0 12px;color:#e879c6}p{line-height:1.9;color:#c9bfe0;margin:8px 0}</style></head>
<body><div class="card"><h1>🎌 موساشي أنمي متوقف حاليًا</h1><p>${message}</p></div></body></html>`;
  res.writeHead(503, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(html);
}

const ANIME_TEXT_TYPES = /^(text\/|application\/(json|javascript|manifest\+json|xml|xhtml\+xml))/i;

function proxyToAnimeSite(req, res, url, parts) {
  const isPage = req.method === "GET" && (parts.length === 1 || (parts.length === 2 && parts[1] === "index.html"));
  if (!animeSiteEnabled()) return sendAnimeDisabled(res, isPage);
  // /anime بلا شرطة أخيرة: الشكل القانوني /anime/ حتى يعمل نطاق
  // service worker (/anime/) والروابط النسبية/الهاش كما صُممت.
  if (url.pathname === "/anime" && (req.method === "GET" || req.method === "HEAD")) {
    res.writeHead(302, { Location: "/anime/" + (url.search || ""), "Cache-Control": "no-store" });
    return res.end();
  }
  const port = animeSitePort();
  const targetPath = (url.pathname.slice("/anime".length) || "/") + (url.search || "");
  const fail = (code, message) => {
    // إحياء كسول: أي طلب أنمي وباكنده ميت = محاولة إقلاع فورية من المشرف
    void ensureAnimeSite();
    if (res.headersSent) { res.end(); return; }
    if (isPage) return sendAnimeStartingPage(res);
    return sendJson(res, 503, { ok: false, error: code, message, retryable: true });
  };
  const headers = {
    ...req.headers,
    host: `127.0.0.1:${port}`,
    // بلا ضغط: الردود النصية تُعاد كتابتها هنا، فلا بد من نص خام
    "accept-encoding": "identity",
    "x-forwarded-host": String(req.headers["x-forwarded-host"] || req.headers.host || ""),
    "x-forwarded-proto": String(req.headers["x-forwarded-proto"] || "http"),
    "x-forwarded-for": String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || ""),
  };
  const upstream = http.request(
    { host: "127.0.0.1", port, path: targetPath, method: req.method, headers },
    (up) => {
      const outHeaders = { ...up.headers };
      // كوكي جلسة الأنمي ينحصر بـ/anime/ — لا يتسرب لبقية مسارات البوت
      if (outHeaders["set-cookie"]) {
        const cookies = Array.isArray(outHeaders["set-cookie"]) ? outHeaders["set-cookie"] : [outHeaders["set-cookie"]];
        outHeaders["set-cookie"] = cookies.map((c) => String(c).replace(/;\s*Path=\/(?=;|$)/i, "; Path=/anime/"));
      }
      if (typeof outHeaders.location === "string" && /^\/(?!\/|anime\/)/.test(outHeaders.location)) {
        outHeaders.location = "/anime" + outHeaders.location;
      }
      const contentType = String(outHeaders["content-type"] || "");
      // فرض no-store على SW/HTML/version مهما قال المنبع أو قواعد كاش وسيطة
      const animePath = url.pathname.slice("/anime".length) || "/";
      if (/\/(sw\.js|version\.json)(\?|$)/.test(animePath) ||
          contentType.startsWith("text/html")) {
        outHeaders["cache-control"] = NO_STORE_HEADERS["Cache-Control"];
        outHeaders["cdn-cache-control"] = "no-store";
        outHeaders["cloudflare-cdn-cache-control"] = "no-store";
        delete outHeaders.etag;
        delete outHeaders["last-modified"];
      }
      if (!ANIME_TEXT_TYPES.test(contentType)) {
        res.writeHead(up.statusCode || 502, outHeaders);
        up.pipe(res);
        return;
      }
      const chunks = [];
      up.on("data", (c) => chunks.push(c));
      up.on("end", () => {
        if (res.headersSent || res.writableEnded) return;
        const body = Buffer.from(
          rewriteAnimeBody(Buffer.concat(chunks).toString("utf8"), {
            targetPath: url.pathname.slice("/anime".length) || "/",
            contentType,
          }),
          "utf8"
        );
        delete outHeaders["content-encoding"];
        delete outHeaders["transfer-encoding"]; // الجسم صار كاملًا بطول معلوم
        delete outHeaders.connection;
        delete outHeaders.etag;
        outHeaders["content-length"] = String(body.length);
        res.writeHead(up.statusCode || 502, outHeaders);
        res.end(req.method === "HEAD" ? undefined : body);
      });
      up.on("error", () => fail("ANIME_OFFLINE", "جارٍ تشغيل موساشي أنمي — انتظر ثوانٍ وحاول مجددًا؛ المشرف الداخلي يعيد تشغيله تلقائيًا."));
    }
  );
  // API الأنمي قد ينتظر AniList/Jikan — مهلة أوسع من بروكسي المانجا
  upstream.setTimeout(30_000, () => {
    fail("ANIME_TIMEOUT", "موساشي أنمي يُقلع أو لا يستجيب بعد — انتظر ثوانٍ وحاول مجددًا؛ المشرف الداخلي يعيد تشغيله تلقائيًا.");
    upstream.destroy();
  });
  upstream.on("error", () => {
    fail("ANIME_OFFLINE", "جارٍ تشغيل موساشي أنمي تلقائيًا من عملية البوت — انتظر ثوانٍ وحدّث الصفحة. إن استمر أكثر من دقيقة فراجع /health وسجل الاستضافة (أسطر [anime-site]).");
  });
  res.once("close", () => { if (!res.writableEnded) upstream.destroy(); });
  req.pipe(upstream);
}

function proxyToSite(req, res) {
  const target = siteProxyTarget();
  const fail = (status, code, message) => {
    if (!res.headersSent) sendJson(res, status, { ok: false, error: code, message, retryable: true });
    else res.end();
  };
  if (!target) {
    // /api/music يعيش في موقع التنصيب — خطأ صريح بسبب حقيقي بدل 404 صامت يكسر المشغّل
    if (String(req.url || "").startsWith("/api/music"))
      return fail(503, "MUSIC_OFFLINE", "خدمة الموسيقى غير متصلة: موقع التنصيب الداخلي لا يعمل بعد أو SITE_PROXY=0 — انتظر إقلاع البوت أو شغّله ثم حدّث الصفحة.");
    // سبب حقيقي لا رسالة إقلاع مضللة: التعطيل الصريح قرار إعداد، وغياب الهدف
    // لغيره يعني SITE_PORT يساوي منفذ الألعاب (حماية حلقة) أو منفذ غير صالح.
    if (/^(0|false|off)$/i.test(String(process.env.SITE_PROXY || "")))
      return fail(503, "SITE_PROXY_DISABLED", "تمرير موقع التنصيب معطّل بالإعداد (SITE_PROXY=0) — فعّله في إعدادات الاستضافة أو افتح موقع التنصيب من منفذه الداخلي.");
    return fail(503, "SITE_OFFLINE", "موقع التنصيب الداخلي غير متاح: SITE_PORT يساوي منفذ الألعاب نفسه أو غير صالح — صحّح SITE_PORT في إعدادات الاستضافة ثم أعد تشغيل البوت.");
  }
  const upstream = http.request(
    { host: target.host, port: target.port, path: req.url, method: req.method, headers: { ...req.headers } },
    (up) => {
      res.writeHead(up.statusCode || 502, up.headers);
      up.pipe(res);
    }
  );
  // SSE (أحداث التنصيب/اللوحة) بلا مهلة خمول — نبضها 25ث وكان البروكسي
  // يقطعها كل 15ث. وبثّ الصوت كذلك: المتصفح يخزّن مؤقتًا ثم يخمل الاتصال
  // أثناء التشغيل، فمهلة 35ث كانت تقطعه فيتوقف المقطع المرفوع منتصفه.
  // بقية الطلبات 35ث (إقران/إرسال كود لهما مهلات داخلية أقصر).
  const isStream = /\/(events|stream)(\?|$)/.test(req.url || "")
    || /^\/api\/(?:dev\/)?music\/[^/?]+\/audio(\?|$)/.test(req.url || "");
  // إغلاق العميل (تبديل مقطع/مغادرة) يُنهي طلب المنبع فورًا بدل تعليقه
  res.once("close", () => { if (!res.writableEnded) upstream.destroy(); });
  upstream.setTimeout(isStream ? 0 : 35_000, () => {
    fail(504, "TIMEOUT", "موقع التنصيب الداخلي تأخر في الرد — انتظر لحظات وحاول مجددًا؛ إن تكرر أعد تشغيل البوت من الاستضافة.");
    upstream.destroy();
  });
  upstream.on("error", (err) => {
    console.error(`[proxy] موقع التنصيب الداخلي لا يستجيب على 127.0.0.1:${target.port} (${err?.code || err?.message}) — تحقق أن WEB_ENABLED ليس false وأن SITE_PORT لا يتعارض.`);
    fail(502, "SITE_OFFLINE", "موقع التنصيب الداخلي لا يستجيب — البوت يُعيد التشغيل أو موقع الويب متوقف. انتظر دقيقة وحدّث الصفحة؛ إن استمر أعد تشغيل البوت من الاستضافة.");
  });
  req.pipe(upstream);
}

/**
 * تشغيل خادم الألعاب (مرة واحدة فقط لكل عملية).
 * الافتراضي: منفذ GAMES_PORT أو 3000 على كل واجهات الجهاز ليصل إليه واتساب.
 * في الاختبارات مرّر { host: "127.0.0.1", port: 0 }.
 */
export function startGamesWebServer({ host, port } = {}) {
  // إقلاع باكند المانجا وموقع الأنمي مع البوت تلقائيًا (نداء الإنتاج
  // بلا منفذ صريح فقط، حتى لا تولد الاختبارات عمليات ابن) — فشل
  // أيٍّ منهما لا يمنع خادم الويب أبدًا.
  if (port === undefined) { void ensureMangaSite(); void ensureAnimeSite(); }
  if (global.__gamesWebServer?.listening) {
    return { server: global.__gamesWebServer, port: global.__gamesWebServer.address()?.port, alreadyRunning: true };
  }
  const server = http.createServer((req, res) => {
    handleGamesWebRequest(req, res).catch((err) => { console.error("[games-web]", err?.stack || err); if (!res.headersSent) sendJson(res, 500, { ok: false, error: "عطل في خادم ألعاب/بنك البوت وسُجّل عنده — حاول بعد لحظات؛ إن تكرر أعد تشغيل البوت من الاستضافة" }); else res.end(); });
  });
  server.on("clientError", (_err, socket) => socket.end("HTTP/1.1 400 Bad Request\r\n\r\n"));
  const listenHost = host || process.env.GAMES_HOST || "0.0.0.0";
  const listenPort = port ?? DEFAULT_GAMES_PORT;
  // خطأ ربط المنفذ (EADDRINUSE من نسخة قديمة لم تمت بعد مثلًا) كان يرمي
  // استثناء غير ملتقط يقتل العملية كلها فيرد Cloudflare بـ502 Host Error.
  // الآن: سجل عربي واضح + إعادة محاولة محدودة، والبوت يبقى حيًا.
  let listenRetries = 0;
  server.on("error", (err) => {
    console.error(`[games-web] تعذّر الربط على ${listenHost}:${listenPort} (${err?.code || err?.message}) — إن كان EADDRINUSE فنسخة قديمة تحجز المنفذ؛ أوقفها من لوحة الاستضافة. البوت مستمر.`);
    if (err?.code === "EADDRINUSE" && listenPort !== 0 && listenRetries < 10 && !server.listening) {
      listenRetries += 1;
      setTimeout(() => { try { server.listen(listenPort, listenHost); } catch {} }, 3000).unref?.();
    }
  });
  server.listen(listenPort, listenHost);
  global.__gamesWebServer = server;
  startCloudflareTunnel();
  return { server, port: listenPort, alreadyRunning: false };
}

/**
 * نفق Cloudflare اختياري: عند ضبط CLOUDFLARE_TUNNEL_TOKEN ووجود cloudflared
 * يعمل النفق ليوفّر عنوان HTTPS عاماً بشهادة صالحة — اضبط GAMES_URL على
 * اسم المضيف العام للنفق ليستخدمه بنك MUSASHI والألعاب في الروابط الموقّعة.
 * التوكن يُمرَّر عبر متغير البيئة TUNNEL_TOKEN لعملية cloudflared (لا في سطر الأوامر).
 */
function startCloudflareTunnel() {
  const token = String(process.env.CLOUDFLARE_TUNNEL_TOKEN || "").trim();
  if (!token) return null;
  try {
    const child = spawn("cloudflared", ["tunnel", "--no-autoupdate", "--protocol", "http2", "run"], {
      stdio: ["ignore", "ignore", "pipe"],
      env: { ...process.env, TUNNEL_TOKEN: token },
    });
    child.on("error", (err) =>
      console.warn(`[tunnel] تعذّر تشغيل cloudflared (${err.code || err.message}) — ثبّت cloudflared أو اضبط GAMES_URL مباشرة.`)
    );
    child.stderr?.on("data", (d) => {
      const line = String(d || "").trim();
      if (line && /error|failed/i.test(line)) console.warn(`[tunnel] ${line.slice(0, 200)}`);
    });
    global.__cloudflaredChild = child;
    return child;
  } catch {
    return null;
  }
}




