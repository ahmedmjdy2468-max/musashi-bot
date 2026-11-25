/**
 * 🔱 MUSASHI BOT · core/tournaments.js
 * نظام بطولات المجموعة (محفوظ بالكامل في UltraDB ويستمر بعد إعادة التشغيل)
 * يتيح فتح بطولة، تسجيل اللاعبين، إنشاء جدول المواجهات، تسجيل الفائزين، وتتويج البطل بجوائز موحّدة عبر grantReward.
 */
import { grantReward, unlockAchievement } from "./samurai.js";

const MAX_PLAYERS = 16;
const MIN_PLAYERS = 2;

function ensureTournamentsStore() {
  if (!global.db) global.db = {};
  if (!global.db.tournaments || typeof global.db.tournaments !== "object") {
    global.db.tournaments = {};
  }
  return global.db.tournaments;
}

export function getActiveTournament(chatId) {
  return ensureTournamentsStore()[chatId] || null;
}

export function createTournament(chatId, creatorJid, rawTitle = "بطولة دوجو موساشي") {
  const store = ensureTournamentsStore();
  if (store[chatId] && store[chatId].status !== "finished") {
    return { ok: false, error: "🏆 توجد بطولة نشطة بالفعل في هذه المجموعة! اعرضها بـ *.بطولة حالة*." };
  }
  const title = String(rawTitle || "بطولة دوجو موساشي").trim().slice(0, 48);
  const t = {
    id: `trn_${Date.now().toString(36)}`,
    chatId,
    title,
    creator: creatorJid,
    status: "open", // open | running | finished
    players: [creatorJid],
    round: 0,
    matches: [], // [{ p1, p2, winner }]
    champion: null,
    createdAt: Date.now(),
  };
  store[chatId] = t;
  global.db?.touch?.();
  return { ok: true, tournament: t };
}

export function joinTournament(chatId, playerJid) {
  const t = getActiveTournament(chatId);
  if (!t || t.status !== "open") {
    return { ok: false, error: "📭 لا توجد بطولة مفتوحة للتسجيل حالياً. أنشئ بطولة عبر *.بطولة انشاء <الاسم>*." };
  }
  if (t.players.includes(playerJid)) {
    return { ok: false, error: "✅ أنت مسجّل في هذه البطولة بالفعل!" };
  }
  if (t.players.length >= MAX_PLAYERS) {
    return { ok: false, error: `⚠️ اكتمل العدد الأقصى للبطولة (${MAX_PLAYERS} لاعباً).` };
  }
  t.players.push(playerJid);
  global.db?.touch?.();
  return { ok: true, tournament: t };
}

function buildRoundMatches(players) {
  const shuffled = [...players];
  const matches = [];
  for (let i = 0; i < shuffled.length; i += 2) {
    const p1 = shuffled[i];
    const p2 = shuffled[i + 1] || null;
    matches.push({ p1, p2, winner: p2 ? null : p1 }); // bye تلقائي إن كان العدد فردياً
  }
  return matches;
}

export function startTournament(chatId) {
  const t = getActiveTournament(chatId);
  if (!t || t.status !== "open") {
    return { ok: false, error: "❌ لا توجد بطولة مفتوحة للبدء." };
  }
  if (t.players.length < MIN_PLAYERS) {
    return { ok: false, error: `⚠️ تحتاج البطولة إلى ${MIN_PLAYERS} لاعبين على الأقل قبل البدء.` };
  }
  t.status = "running";
  t.round = 1;
  t.matches = buildRoundMatches(t.players);
  global.db?.touch?.();
  return { ok: true, tournament: t };
}

export function recordTournamentMatchWin(chatId, winnerJid, { now = Date.now() } = {}) {
  const t = getActiveTournament(chatId);
  if (!t || t.status !== "running") {
    return { ok: false, error: "❌ لا توجد بطولة جارية حالياً." };
  }
  const match = t.matches.find((mt) => !mt.winner && (mt.p1 === winnerJid || mt.p2 === winnerJid));
  if (!match) {
    return { ok: false, error: "❌ هذا اللاعب ليس لديه مباراة معلّقة في الجولة الحالية." };
  }
  match.winner = winnerJid;

  const allDecided = t.matches.every((mt) => Boolean(mt.winner));
  if (!allDecided) {
    global.db?.touch?.();
    return { ok: true, finished: false, advanced: false, tournament: t, match };
  }

  const winners = t.matches.map((mt) => mt.winner);
  if (winners.length === 1) {
    t.status = "finished";
    t.champion = winners[0];
    const champGrant = grantReward(t.champion, {
      xp: 450,
      cookies: 500,
      isGameWin: true,
      source: "tournament:champion",
      bypassCookieCap: true,
      eventId: `trn:${t.id}:champ`,
      now,
    });
    unlockAchievement(t.champion, "tournament_champion");
    global.db?.touch?.();
    return { ok: true, finished: true, champion: t.champion, champGrant, tournament: t };
  }

  t.round += 1;
  t.matches = buildRoundMatches(winners);
  global.db?.touch?.();
  return { ok: true, finished: false, advanced: true, tournament: t };
}

export function cancelTournament(chatId) {
  const store = ensureTournamentsStore();
  if (!store[chatId]) return { ok: false, error: "❌ لا توجد بطولة لإلغائها." };
  delete store[chatId];
  global.db?.touch?.();
  return { ok: true };
}
