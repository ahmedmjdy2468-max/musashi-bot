export const DAILY_STREAK_WINDOW_MS = 48 * 60 * 60 * 1000;
export const DAILY_STREAK_MILESTONE = 7;

export function nextDailyStreak(lastClaim, currentStreak, now = Date.now()) {
  if (!Number.isFinite(lastClaim) || lastClaim <= 0) return 1;

  const elapsed = now - lastClaim;
  if (elapsed < 0 || elapsed > DAILY_STREAK_WINDOW_MS) return 1;

  const savedStreak = Math.max(0, Math.floor(Number(currentStreak) || 0));
  return savedStreak > 0 ? savedStreak + 1 : 1;
}

export function currentDailyStreak(lastClaim, currentStreak, now = Date.now()) {
  if (!Number.isFinite(lastClaim) || lastClaim <= 0) return 0;

  const elapsed = now - lastClaim;
  if (elapsed < 0 || elapsed > DAILY_STREAK_WINDOW_MS) return 0;

  return Math.max(0, Math.floor(Number(currentStreak) || 0));
}

export function dailyStreakBonus(streak) {
  return streak > 0 && streak % DAILY_STREAK_MILESTONE === 0
    ? { xp: 250, cookies: 15 }
    : { xp: 0, cookies: 0 };
}
