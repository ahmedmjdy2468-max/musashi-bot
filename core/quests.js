/**
 * 🔱 MUSASHI BOT · core/quests.js
 * نظام المهام اليومية والأسبوعية المتجددة تلقائياً — مرتبط باقتصاد الكوكيز والـ XP.
 * يتجاهل التكرار والرسائل الوهمية ويمنع الاستلام المكرر بقفل تزامن.
 */
import { withLock } from "./locks.js";
import { ensureUserRecord, awardSamuraiXP, unlockAchievement } from "./samurai.js";

export const DAILY_QUESTS = Object.freeze([
  { id: "daily_login", title: "تسجيل الحضور اليومي", target: 1, cookies: 60,  xp: 40, event: "login" },
  { id: "daily_chat",  title: "تفاعل حقيقي في المجموعة (8 رسائل)", target: 8, cookies: 80,  xp: 55, event: "chat" },
  { id: "daily_game",  title: "المشاركة أو الفوز بلعبة اليوم", target: 1, cookies: 90,  xp: 60, event: "game" },
  { id: "daily_duel",  title: "خوض أو الفوز بمبارزة اليوم", target: 1, cookies: 110, xp: 75, event: "duel" },
]);

export const WEEKLY_QUESTS = Object.freeze([
  { id: "weekly_duels", title: "الفوز في 3 مبارزات هذا الأسبوع", target: 3,  cookies: 300, xp: 220, event: "duel_win" },
  { id: "weekly_clan",  title: "المشاركة مرتين في حرب العشائر", target: 2,  cookies: 250, xp: 180, event: "clan_war" },
  { id: "weekly_gacha", title: "سحب 3 شخصيات أنمي (Gacha)", target: 3,  cookies: 220, xp: 160, event: "gacha_pull" },
  { id: "weekly_chat",  title: "تفاعل حقيقي في المجموعة (40 رسالة)", target: 40, cookies: 240, xp: 180, event: "chat" },
]);

// ذاكرة مؤقتة لمنع احتساب التفاعل الوهمي أو السبام ضمن مهام النشاط
const lastChatTracker = new Map();
const MIN_GENUINE_INTERVAL_MS = 4_000;

export function getDayKey(now = Date.now()) {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

export function getWeekKey(now = Date.now()) {
  const d = new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86_400_000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

function ensureQuestBucket(jid, now = Date.now()) {
  const user = ensureUserRecord(jid);
  if (!user) return null;
  if (!user.quests || typeof user.quests !== "object") {
    user.quests = {};
  }
  const day = getDayKey(now);
  const week = getWeekKey(now);

  if (user.quests.dayKey !== day) {
    user.quests.dayKey = day;
    user.quests.dailyProgress = {};
    user.quests.dailyClaimed = {};
    global.db?.touch?.();
  }
  if (user.quests.weekKey !== week) {
    user.quests.weekKey = week;
    user.quests.weeklyProgress = {};
    user.quests.weeklyClaimed = {};
    global.db?.touch?.();
  }
  user.quests.dailyProgress ||= {};
  user.quests.dailyClaimed ||= {};
  user.quests.weeklyProgress ||= {};
  user.quests.weeklyClaimed ||= {};
  return user.quests;
}

export function recordQuestProgress(jid, eventType, amount = 1, { now = Date.now() } = {}) {
  const inc = Math.max(1, Math.floor(Number(amount) || 1));
  const q = ensureQuestBucket(jid, now);
  if (!q) return false;

  // 🔱 التصنيف الأسبوعي: كل نشاط حقيقي يمنح نقاطاً أسبوعية (إضافة صافية لا تمسّ المهام)
  try {
    import("./weeklyRanking.js")
      .then((wr) => wr.recordWeeklyPoints(jid, eventType, inc, { now }))
      .catch(() => {});
  } catch {}

  let changed = false;
  for (const def of DAILY_QUESTS) {
    if (def.event === eventType) {
      const cur = Number(q.dailyProgress[def.id] || 0);
      if (cur < def.target) {
        q.dailyProgress[def.id] = Math.min(def.target, cur + inc);
        changed = true;
      }
    }
  }
  for (const def of WEEKLY_QUESTS) {
    if (def.event === eventType) {
      const cur = Number(q.weeklyProgress[def.id] || 0);
      if (cur < def.target) {
        q.weeklyProgress[def.id] = Math.min(def.target, cur + inc);
        changed = true;
      }
    }
  }
  if (changed) global.db?.touch?.();
  return changed;
}

/**
 * يسجّل رسالة تفاعل حقيقية فقط بعد التحقق أنها ليست سبام أو تكرار أو رسالة قصيرة فارغة.
 */
export function recordGenuineActivity(jid, chatId, text, { isSpam = false, now = Date.now() } = {}) {
  if (isSpam || !jid || !chatId) return false;
  const cleaned = String(text || "")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

  // تجاهل الرسائل القصيرة جداً أو المكررة أو السريعة
  if (cleaned.length < 4) return false;
  if (/^(.)\1+$/.test(cleaned.replace(/\s+/g, ""))) return false;

  const key = `${chatId}:${jid}`;
  const prev = lastChatTracker.get(key);
  if (prev) {
    if (now - prev.at < MIN_GENUINE_INTERVAL_MS) return false;
    if (prev.text === cleaned && now - prev.at < 60_000) return false;
  }

  lastChatTracker.set(key, { at: now, text: cleaned });
  if (lastChatTracker.size > 2000) {
    lastChatTracker.delete(lastChatTracker.keys().next().value);
  }

  recordQuestProgress(jid, "login", 1, { now });
  return recordQuestProgress(jid, "chat", 1, { now });
}

export function getUserQuests(jid, { now = Date.now(), markLogin = true } = {}) {
  const q = ensureQuestBucket(jid, now);
  if (!q) return { dayKey: getDayKey(now), weekKey: getWeekKey(now), daily: [], weekly: [], claimableCount: 0 };

  if (markLogin && Number(q.dailyProgress.daily_login || 0) < 1) {
    q.dailyProgress.daily_login = 1;
    global.db?.touch?.();
  }

  const daily = DAILY_QUESTS.map((def) => {
    const progress = Math.min(def.target, Number(q.dailyProgress[def.id] || 0));
    const claimed = Boolean(q.dailyClaimed[def.id]);
    const completed = progress >= def.target;
    return { ...def, progress, completed, claimed, claimable: completed && !claimed };
  });

  const weekly = WEEKLY_QUESTS.map((def) => {
    const progress = Math.min(def.target, Number(q.weeklyProgress[def.id] || 0));
    const claimed = Boolean(q.weeklyClaimed[def.id]);
    const completed = progress >= def.target;
    return { ...def, progress, completed, claimed, claimable: completed && !claimed };
  });

  const claimableCount = [...daily, ...weekly].filter((x) => x.claimable).length;
  return { dayKey: q.dayKey, weekKey: q.weekKey, daily, weekly, claimableCount };
}

export async function claimCompletedQuests(jid, { now = Date.now() } = {}) {
  const { locked, result } = await withLock(`quests:claim:${jid}`, () => {
    const q = ensureQuestBucket(jid, now);
    if (!q) return { ok: false, error: "تعذّر تحديد حساب المستخدم." };

    const claimedItems = [];
    let totalCookies = 0;
    let totalXp = 0;

    for (const def of DAILY_QUESTS) {
      const progress = Number(q.dailyProgress[def.id] || 0);
      if (progress >= def.target && !q.dailyClaimed[def.id]) {
        q.dailyClaimed[def.id] = now;
        totalCookies += def.cookies;
        totalXp += def.xp;
        claimedItems.push({ scope: "يومية", ...def });
      }
    }

    for (const def of WEEKLY_QUESTS) {
      const progress = Number(q.weeklyProgress[def.id] || 0);
      if (progress >= def.target && !q.weeklyClaimed[def.id]) {
        q.weeklyClaimed[def.id] = now;
        totalCookies += def.cookies;
        totalXp += def.xp;
        claimedItems.push({ scope: "أسبوعية", ...def });
      }
    }

    if (!claimedItems.length) {
      return { ok: false, noneAvailable: true, error: "📭 لا توجد مهام مكتملة جاهزة للاستلام حالياً. تابع تقدمك عبر *.مهامي*." };
    }

    const user = ensureUserRecord(jid);
    user.samurai.questsClaimed = (Number(user.samurai.questsClaimed) || 0) + claimedItems.length;
    if (user.samurai.questsClaimed >= 5) unlockAchievement(jid, "quest_hunter");

    const grant = awardSamuraiXP(jid, {
      xp: totalXp,
      cookies: totalCookies,
      source: "quest",
      bypassCap: true,
      bypassCookieCap: true,
      eventId: `quest:${q.dayKey}:${q.weekKey}:${claimedItems.map((i) => i.id).sort().join(",")}`,
      now,
    });
    global.db?.touch?.();

    return {
      ok: true,
      claimedItems,
      totalCookies: grant.cookiesAdded,
      totalXp: grant.xpAdded,
      leveledUp: grant.leveledUp,
      rank: grant.rank,
    };
  });

  if (locked) return { ok: false, error: "⏳ جاري تسليم مكافآتك، انتظر ثانية." };
  return result;
}

export function clearQuestTracker() {
  lastChatTracker.clear();
}
