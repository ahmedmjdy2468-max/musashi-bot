/**
 * ♟️ MUSASHI BOT · core/chessProfile.js
 * ملف الشطرنج الشخصي الدائم في UltraDB (نمط chess.com):
 * - نقاط تقييم تبدأ من 800 مع سقف أدنى 100، تزيد وتنقص حسب النتيجة والخصم.
 * - رتب عربية حسب النقاط، إحصاءات فوز/خسارة/تعادل، سلسلة انتصارات،
 *   سجل آخر المباريات، وإحصاءات مستقلة للعب ضد البوت.
 * - تُسجَّل نتائج الغرف من الخادم (لا غش) ونتائج البوت من صفحة اللعب.
 */

import { maskJid } from "./privacy.js";

export const CHESS_POINTS_START = 800;
export const CHESS_POINTS_FLOOR = 100;
export const CHESS_HISTORY_MAX = 20;

export const CHESS_ROOM_POINTS = Object.freeze({ win: 24, loss: -12, draw: 4 });
export const CHESS_BOT_POINTS = Object.freeze({
  1: { win: 8, loss: -5, draw: 2 }, 2: { win: 12, loss: -7, draw: 3 },
  3: { win: 16, loss: -9, draw: 3 }, 4: { win: 20, loss: -11, draw: 4 },
  5: { win: 24, loss: -12, draw: 4 }, 6: { win: 28, loss: -14, draw: 5 },
  7: { win: 32, loss: -16, draw: 5 }, 8: { win: 36, loss: -18, draw: 6 },
  9: { win: 40, loss: -20, draw: 6 }, 10: { win: 44, loss: -22, draw: 7 },
});

const CHESS_RANKS = Object.freeze([
  { min: 2000, title: "👑 موساشي الأسطورة" },
  { min: 1800, title: "🔥 أسطورة حية" },
  { min: 1600, title: "⚔️ أستاذ المبارزات" },
  { min: 1400, title: "🗡️ سيد السيوف" },
  { min: 1200, title: "🥷 ساموري" },
  { min: 1000, title: "🛡️ محارب" },
  { min: 800, title: "🎓 تلميذ السيف" },
  { min: 0, title: "🌱 مبتدئ الطريق" },
]);

export function chessRankTitle(points) {
  const p = Math.max(0, Math.floor(Number(points) || 0));
  for (const rank of CHESS_RANKS) {
    if (p >= rank.min) return rank.title;
  }
  return CHESS_RANKS[CHESS_RANKS.length - 1].title;
}

function profilesRoot() {
  if (!global.db) return null;
  if (!global.db.chessProfiles || typeof global.db.chessProfiles !== "object") global.db.chessProfiles = {};
  return global.db.chessProfiles;
}

function ensureProfile(jid, now = Date.now()) {
  const root = profilesRoot();
  if (!root) return null;
  if (!root[jid] || typeof root[jid] !== "object") {
    root[jid] = {
      points: CHESS_POINTS_START,
      wins: 0, losses: 0, draws: 0,
      checkmates: 0,
      streak: 0, bestStreak: 0,
      vsBot: { wins: 0, losses: 0, draws: 0 },
      history: [],
      createdAt: now,
      updatedAt: now,
    };
  }
  const p = root[jid];
  if (!Number.isFinite(p.points)) p.points = CHESS_POINTS_START;
  p.points = clampPoints(p.points);
  for (const key of ["wins", "losses", "draws", "checkmates", "streak", "bestStreak"]) {
    if (!Number.isFinite(p[key])) p[key] = 0;
  }
  if (!p.vsBot || typeof p.vsBot !== "object") p.vsBot = { wins: 0, losses: 0, draws: 0 };
  for (const key of ["wins", "losses", "draws"]) if (!Number.isFinite(p.vsBot[key])) p.vsBot[key] = 0;
  if (!Array.isArray(p.history)) p.history = [];
  return p;
}

function clampPoints(points) {
  return Math.max(CHESS_POINTS_FLOOR, Math.round(points));
}

/**
 * تسجيل نتيجة مباراة شطرنج.
 * mode: "room" (غرفة أونلاين، نقلاً عن الخادم) أو "bot" (ضد البوت من الصفحة).
 * result: "win" | "loss" | "draw".
 */
export function recordChessResult(jid, { mode = "bot", result = "draw", reason = "", level = 2, moves = 0, opponent = "", checkmate = false, now = Date.now() } = {}) {
  const p = ensureProfile(jid, now);
  if (!p) return { ok: false, error: "no_db" };
  const res = String(result || "").toLowerCase();
  if (!["win", "loss", "draw"].includes(res)) return { ok: false, error: "نتيجة غير معروفة." };
  const cleanMode = mode === "room" ? "room" : "bot";
  let delta = 0;
  if (cleanMode === "room") {
    delta = CHESS_ROOM_POINTS[res];
  } else {
    const lvl = Math.max(1, Math.min(10, Math.floor(Number(level)) || 2));
    delta = CHESS_BOT_POINTS[lvl][res];
  }
  const before = p.points;
  p.points = clampPoints(p.points + delta);
  const effectiveDelta = p.points - before;
  if (res === "win") {
    p.wins++;
    p.streak++;
    p.bestStreak = Math.max(p.bestStreak, p.streak);
    if (cleanMode === "bot") p.vsBot.wins++;
    if (checkmate || reason === "checkmate") p.checkmates++;
  } else if (res === "loss") {
    p.losses++;
    p.streak = 0;
    if (cleanMode === "bot") p.vsBot.losses++;
  } else {
    p.draws++;
    if (cleanMode === "bot") p.vsBot.draws++;
  }
  p.history.unshift({
    at: now,
    mode: cleanMode,
    result: res,
    reason: String(reason || "").slice(0, 20),
    level: cleanMode === "bot" ? Number(level) || 2 : null,
    opponent: String(opponent || "").slice(0, 24),
    moves: Math.max(0, Math.floor(Number(moves) || 0)),
    delta: effectiveDelta,
    points: p.points,
  });
  if (p.history.length > CHESS_HISTORY_MAX) p.history.length = CHESS_HISTORY_MAX;
  p.updatedAt = now;
  global.db?.touch?.();
  return { ok: true, delta: effectiveDelta, points: p.points };
}

/** عرض الملف الشخصي الكامل (نمط chess.com). */
export function getChessProfile(jid) {
  const p = ensureProfile(jid);
  if (!p) return null;
  const games = p.wins + p.losses + p.draws;
  const winRate = games ? Math.round((p.wins / games) * 100) : 0;
  return {
    points: p.points,
    rank: chessRankTitle(p.points),
    wins: p.wins,
    losses: p.losses,
    draws: p.draws,
    games,
    winRate,
    checkmates: p.checkmates,
    streak: p.streak,
    bestStreak: p.bestStreak,
    vsBot: { ...p.vsBot },
    history: p.history.map((h) => ({ ...h, opponent: h.opponent ? maskJid(h.opponent) : "" })),
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export function resetChessProfilesForTests() {
  const root = profilesRoot();
  if (root) for (const key of Object.keys(root)) delete root[key];
}
