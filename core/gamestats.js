/**
 * 🔱 MUSASHI BOT · core/gamestats.js
 * إحصاءات الألعاب المحفوظة في UltraDB: تسجيل نتائج لكل محادثة، لوحة ترتيب لكل محادثة/لكل لعبة،
 * وحدود لعب يومية ضد الاستنزاف. كل العمليات على السيرفر فقط.
 */

export const GAME_NAMES = {
  typing: "⌨️ مسابقة الكتابة",
  break: "🧩 تفكيك",
  number: "🔢 خمّن الرقم",
  memory: "🧠 ذاكرة حديدية",
  challenge: "🎯 التحدي",
  chess: "♟️ شطرنج",
  connect4: "🔵 كونكت 4",
  country: "🏳️ عَلَم الدول",
  eye: "👁️ عين الصقر",
  fox: "🦊 الثعلب الماكر",
  quiz: "❓ سؤال وجواب",
  snakes: "🎲 سلم وثعبان",
  trivia: "📖 معلومات عامة",
  word_chain: "⛓️ سلسلة الكلمات",
  millionaire: "💰 من سيربح المليون",
  xo: "❌⭕ إكس أو",
  hangman: "🪢 المشنقة",
  ships: "🚢 حرب السفن",
  mafia: "🕵️ المافيا",
  uno: "🃏 بطاقات موساشي",
  emoji: "😀 خمن الإيموجي",
  capital: "🏛️ خمّن العاصمة",
  bomb: "💣 مرّر القنبلة",
};

export const GAME_DAILY_LIMIT = 20;

function gameStatsRoot() {
  if (!global.db) return null;
  if (!global.db.gameStats) global.db.gameStats = {};
  return global.db.gameStats;
}

function dailyRoot() {
  if (!global.db) return null;
  if (!global.db.gameDaily) global.db.gameDaily = {};
  return global.db.gameDaily;
}

export function todayKey(now = Date.now()) {
  const d = new Date(now);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/**
 * يسجّل نتيجة لعبة داخل محادثة محددة (فوز أو خسارة) في UltraDB.
 */
export function recordGameResult(chatId, jid, gameId, { won = true, now = Date.now() } = {}) {
  try {
    if (!chatId || !jid || !gameId) return null;
    const root = gameStatsRoot();
    if (!root) return null;
    const gid = String(gameId);
    const chat = String(chatId);
    const key = String(jid);
    if (!root[gid]) root[gid] = {};
    if (!root[gid][chat]) root[gid][chat] = {};
    const rec = root[gid][chat][key] || { wins: 0, plays: 0, lastAt: 0 };
    rec.plays = Number(rec.plays || 0) + 1;
    if (won) rec.wins = Number(rec.wins || 0) + 1;
    rec.lastAt = now;
    root[gid][chat][key] = rec;
    global.db?.touch?.();
    return rec;
  } catch (e) {
    console.error("[MUSASHI][gamestats.js]", e?.message || e);
    return null;
  }
}

/**
 * لوحة ترتيب ألعاب محادثة معينة: كل الألعاب مجتمعة، أو لعبة واحدة بالمعرف.
 */
export function getChatGameLeaderboard(chatId, { gameId = null, limit = 10 } = {}) {
  const root = gameStatsRoot();
  if (!root) return [];
  const chat = String(chatId);
  const aggregate = new Map();
  for (const [gid, rooms] of Object.entries(root)) {
    if (gameId && gid !== String(gameId)) continue;
    const room = rooms?.[chat];
    if (!room) continue;
    for (const [jid, rec] of Object.entries(room)) {
      if (!rec || typeof rec !== "object") continue;
      if (!aggregate.has(jid)) aggregate.set(jid, { jid, wins: 0, plays: 0, games: {} });
      const row = aggregate.get(jid);
      row.wins += Number(rec.wins || 0);
      row.plays += Number(rec.plays || 0);
      row.games[gid] = (row.games[gid] || 0) + Number(rec.wins || 0);
    }
  }
  return [...aggregate.values()]
    .sort((a, b) => b.wins - a.wins || b.plays - a.plays)
    .slice(0, Math.max(1, limit));
}

/**
 * ملخّص نتائج محارب داخل محادثة (لكل لعبة).
 */
export function getUserGameSummary(chatId, jid) {
  const root = gameStatsRoot();
  if (!root) return [];
  const chat = String(chatId);
  const key = String(jid);
  const summary = [];
  for (const [gid, rooms] of Object.entries(root)) {
    const rec = rooms?.[chat]?.[key];
    if (!rec) continue;
    summary.push({ game: gid, name: GAME_NAMES[gid] || gid, wins: Number(rec.wins || 0), plays: Number(rec.plays || 0) });
  }
  return summary.sort((a, b) => b.wins - a.wins);
}

/**
 * حد لعب يومي لكل لعبة: يستهلك محاولة واحدة ويعيد الحالة (استدعِه قبل بدء جولة تمنح جوائز).
 */
export function consumeGamePlay(jid, gameId, { maxPerDay = GAME_DAILY_LIMIT, now = Date.now() } = {}) {
  try {
    const root = dailyRoot();
    if (!root) return { allowed: true, count: 0, remaining: maxPerDay, maxPerDay };
    const key = String(jid);
    const gid = String(gameId);
    const day = todayKey(now);
    if (!root[key]) root[key] = {};
    if (!root[key][gid]) root[key][gid] = {};
    const count = Number(root[key][gid][day] || 0);
    if (count >= maxPerDay) {
      return { allowed: false, count, remaining: 0, maxPerDay };
    }
    root[key][gid][day] = count + 1;
    global.db?.touch?.();
    return { allowed: true, count: count + 1, remaining: Math.max(0, maxPerDay - count - 1), maxPerDay };
  } catch (e) {
    console.error("[MUSASHI][gamestats.js]", e?.message || e);
    return { allowed: true, count: 0, remaining: maxPerDay, maxPerDay };
  }
}

export function peekGamePlays(jid, gameId, { now = Date.now() } = {}) {
  const root = dailyRoot();
  const day = todayKey(now);
  const count = Number(root?.[String(jid)]?.[String(gameId)]?.[day] || 0);
  return { count, remaining: Math.max(0, GAME_DAILY_LIMIT - count), maxPerDay: GAME_DAILY_LIMIT };
}
