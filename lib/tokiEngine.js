/**
 * 🔱 MUSASHI BOT · modules/games/_tokiEngine.js
 * محرك مشترك لقسم الألعاب: جلسة واحدة لكل محادثة، نقاط لكل لاعب، حفظ في UltraDB.
 */
import { grantReward, formatRewardBadges } from "../core/samurai.js";

export const SESSION_TTL_MS = 5 * 60 * 1000;

export function gameStore() {
  global.tokiGames ??= {};
  return global.tokiGames;
}

export function getSession(chatId, { prune = true } = {}) {
  const store = gameStore();
  const session = store[chatId];
  if (!session) return null;
  if (prune && session.expiresAt && Date.now() > session.expiresAt) {
    disposeSession(chatId);
    return null;
  }
  return session;
}

export function disposeSession(chatId) {
  const store = gameStore();
  const session = store[chatId];
  if (session?.timer) clearTimeout(session.timer);
  delete store[chatId];
}

export function startSession(chatId, state) {
  const store = gameStore();
  const existing = getSession(chatId);
  if (existing) return null;
  const session = {
    scores: new Map(),
    ...state,
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  store[chatId] = session;
  return session;
}

export function refreshSession(chatId, ms = SESSION_TTL_MS) {
  const session = getSession(chatId);
  if (session) session.expiresAt = Date.now() + ms;
  return session;
}

export function addScore(session, jid, points) {
  if (!session || !jid) return 0;
  const current = (Number(session.scores.get(jid)) || 0) + points;
  session.scores.set(jid, current);
  try {
    const users = global.db?.users;
    if (users) {
      users[jid] ??= {};
      users[jid].tokiPoints = (Number(users[jid].tokiPoints) || 0) + points;
      global.db?.touch?.();
    }
  } catch {}
  return current;
}

export function grantGameReward(jid, { xp = 20, cookies = 2, source = "game:toki", isGameWin = false } = {}) {
  try {
    return grantReward(jid, { xp, cookies, source, isGameWin });
  } catch {
    return { xpAdded: xp, cookiesAdded: cookies, leveledUp: false };
  }
}

export function formatRewardBadgesSafe(grant) {
  try {
    return formatRewardBadges(grant) || "";
  } catch {
    return "";
  }
}

const MEDALS = ["🥇", "🥈", "🥉"];

export function renderStandings(scores, { topN = 8, total = 0 } = {}) {
  const entries = [...(scores instanceof Map ? scores.entries() : [])]
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN);
  if (!entries.length) return "_لا يوجد لاعبون بعد._";
  return entries
    .map(([jid, pts], i) => `${MEDALS[i] || `${i + 1}.`} @${jid.split("@")[0]} — *${pts}* نقطة`)
    .join("\n");
}

export function getUserTokiPoints(jid) {
  try {
    return Number(global.db?.users?.[jid]?.tokiPoints) || 0;
  } catch {
    return 0;
  }
}

export function sessionMentions(session) {
  return session?.scores instanceof Map ? [...session.scores.keys()] : [];
}

export function normalizeText(value) {
  return String(value || "")
    .replace(/[\u0623\u0625\u0622\u0671]/g, "ا")
    .replace(/\u0649/g, "ي")
    .replace(/\u0629/g, "ه")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}
