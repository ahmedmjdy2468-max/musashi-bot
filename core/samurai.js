/**
 * 🔱 MUSASHI BOT · core/samurai.js
 * نظام الساموراي والعشائر المتكامل — مرتبط بالكامل بالاقتصاد الحالي (cookies / xp / level).
 */
import { withLock } from "./locks.js";
import { recordTransaction } from "./transactions.js";
import { normalizeArabic } from "./normalizeArabic.js";
import { getBalance, setBalance } from "../lib/economy/currency.js";
import { canonicalWalletJid } from "./walletIdentity.js";

export const SAMURAI_RANKS = Object.freeze([
  { level: 0,  min: 0,     max: 99,       name: "⛩️ متدرب دوجو" },
  { level: 1,  min: 100,   max: 249,      name: "🗡️ حامل الخشب" },
  { level: 2,  min: 250,   max: 499,      name: "⚔️ مبارز مبتدئ" },
  { level: 3,  min: 500,   max: 799,      name: "🛡️ حارس البوابة" },
  { level: 4,  min: 800,   max: 1199,     name: "🥷 نينجا الظل" },
  { level: 5,  min: 1200,  max: 1699,     name: "⚔️ رونين متجول" },
  { level: 6,  min: 1700,  max: 2299,     name: "🔥 مقاتل الساموراي" },
  { level: 7,  min: 2300,  max: 2999,     name: "⚡ سياف البرق" },
  { level: 8,  min: 3000,  max: 3799,     name: "🐉 تلميذ موساشي" },
  { level: 9,  min: 3800,  max: 4699,     name: "🔱 فارس الكاتانا" },
  { level: 10, min: 4700,  max: 5699,     name: "🌸 سيد النصلين" },
  { level: 11, min: 5700,  max: 6799,     name: "👹 قاتل الأوني" },
  { level: 12, min: 6800,  max: 7999,     name: "🏯 قائد الحصن" },
  { level: 13, min: 8000,  max: 9299,     name: "👑 جنرال الحرب" },
  { level: 14, min: 9300,  max: 10699,    name: "🐉 تنين كيوتو" },
  { level: 15, min: 10700, max: 12199,    name: "🟣 حكيم الساموراي" },
  { level: 16, min: 12200, max: 13799,    name: "🟡 سيد الهاكي" },
  { level: 17, min: 13800, max: 15499,    name: "⚔️ قديس السيف" },
  { level: 18, min: 15500, max: 17499,    name: "🔱 شوغون الإمبراطورية" },
  { level: 19, min: 17500, max: 19999,    name: "🌌 أسطورة الشرق" },
  { level: 20, min: 20000, max: Infinity, name: "🔱 الساموراي الأوحد (موساشي)" },
]);

export const ACHIEVEMENTS = Object.freeze({
  first_oath:      { title: "قسم الساموراي",   icon: "⛩️", desc: "التسجيل الرسمي في نظام الساموراي" },
  clan_founder:    { title: "مؤسس العشيرة",    icon: "🏯", desc: "تأسيس عشيرة جديدة وقيادتها" },
  clan_member:     { title: "ولاء العشيرة",    icon: "🚩", desc: "الانضمام إلى إحدى عشائر الساموراي" },
  clan_warrior:    { title: "محارب العشيرة",   icon: "🔥", desc: "المشاركة في منافسة وحرب العشائر" },
  gacha_collector: { title: "جامع الأرواح",    icon: "🎴", desc: "امتلاك 5 شخصيات أنمي في مجموعتك" },
  gacha_legend:    { title: "نداء الأسطورة",   icon: "🌟", desc: "سحب شخصية أسطورية أو سرية نادرة" },
  first_duel_win:  { title: "النصر الأول",     icon: "⚔️", desc: "الفوز بأول مبارزة رسمية" },
  duel_champion:   { title: "بطل الساحة",      icon: "🏆", desc: "تحقيق 5 انتصارات في المبارزات" },
  game_master:     { title: "ذكاء الساموراي",  icon: "🎯", desc: "الفوز في 5 جولات من الألعاب والمسابقات" },
  rank_master:     { title: "فارس الكاتانا",   icon: "🔱", desc: "الوصول إلى المستوى 9 فأعلى" },
  quest_hunter:    { title: "صياد المهام",     icon: "📜", desc: "استلام 5 مكافآت من المهام اليومية والأسبوعية" },
  boss_slayer:     { title: "قاتل الزعماء",    icon: "🐉", desc: "المشاركة في هزيمة زعيم في غارة المجموعة" },
  elite_vip:       { title: "نخبة الشوغون",    icon: "👑", desc: "امتلاك وسام النخبة الذهبي من المتجر" },
  tournament_champion: { title: "بطل الدوجو",   icon: "🥇", desc: "الفوز بالمركز الأول في بطولة المجموعة" },
  weekly_champion: { title: "بطل الأسبوع", icon: "👑", desc: "المركز الأول في التصنيف الأسبوعي لموسم كامل" },
  weekly_runner: { title: "وصيف الأسبوع", icon: "🥈", desc: "المركز الثاني أو الثالث في التصنيف الأسبوعي" },
});

export const CLAN_CREATE_COST = 3000;
export const CLAN_MIN_LEVEL = 5;
export const CLAN_MIN_WINS = 3;
export const CLAN_CREATE_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 أيام بين تأسيس عشيرة وأخرى
export const CLAN_MAX_MEMBERS = 30;
export const CLAN_WAR_COOLDOWN_MS = 12 * 60 * 60 * 1000; // 12 ساعة لمنع الاستغلال
export const DAILY_BONUS_XP_CAP = 1500;
export const DAILY_BONUS_COOKIES_CAP = 1500;
const MAX_REWARD_EVENT_IDS = 120;

function todayKey(now = Date.now()) {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

export function getRankForXp(xp = 0) {
  const val = Math.max(0, Number(xp) || 0);
  for (const r of SAMURAI_RANKS) {
    if (val >= r.min && val <= r.max) {
      const next = SAMURAI_RANKS[r.level + 1] || null;
      return {
        level: r.level,
        name: r.name,
        minXp: r.min,
        nextXp: next ? next.min : r.min,
        isMax: !next,
      };
    }
  }
  const last = SAMURAI_RANKS[SAMURAI_RANKS.length - 1];
  return { level: last.level, name: last.name, minXp: last.min, nextXp: last.min, isMax: true };
}

function ensureClansStore() {
  if (!global.db) global.db = {};
  if (!global.db.clans || typeof global.db.clans !== "object") {
    global.db.clans = {};
  }
  return global.db.clans;
}

export function ensureUserRecord(jid, fallbackName = "") {
  if (!jid || typeof jid !== "string") return null;
  jid = canonicalWalletJid(jid) || jid;
  if (!global.db) global.db = {};
  if (!global.db.users) global.db.users = {};
  if (!global.db.users[jid]) global.db.users[jid] = {};
  const user = global.db.users[jid];
  if (!user.samurai || typeof user.samurai !== "object") {
    user.samurai = {
      registered: false,
      registeredAt: user.registeredAt || Date.now(),
      clanId: null,
      wins: 0,
      losses: 0,
      duelStreak: 0,
      bestStreak: 0,
      gamesWon: 0,
      questsClaimed: 0,
      achievements: [],
      lastClanWarAt: 0,
      dailyBonusDay: "",
      dailyBonusXp: 0,
      dailyBonusCookies: 0,
      recentRewardEvents: [],
    };
    global.db?.touch?.();
  }
  if (!Array.isArray(user.samurai.achievements)) user.samurai.achievements = [];
  if (!Array.isArray(user.samurai.recentRewardEvents)) user.samurai.recentRewardEvents = [];
  if (fallbackName && !user.name) {
    // نحتفظ بالاسم الظاهر في ملف الساموراي دون الكتابة فوق تسجيل الاستقبال إن وُجد
    user.samurai.displayName = String(fallbackName).slice(0, 32);
  }
  return user;
}

export function unlockAchievement(jid, achievementKey) {
  if (!ACHIEVEMENTS[achievementKey]) return false;
  const user = ensureUserRecord(jid);
  if (!user) return false;
  if (user.samurai.achievements.includes(achievementKey)) return false;
  user.samurai.achievements.push(achievementKey);
  global.db?.touch?.();
  return true;
}

export function syncUserRank(user) {
  if (!user) return getRankForXp(0);
  const rank = getRankForXp(user.xp || 0);
  if (Number(user.level || 0) !== rank.level) {
    user.level = rank.level;
  }
  if (user.nameLevel !== rank.name) {
    user.nameLevel = rank.name;
  }
  if (rank.level >= 9 && user.samurai && !user.samurai.achievements.includes("rank_master")) {
    user.samurai.achievements.push("rank_master");
  }
  return rank;
}

export async function registerSamurai(jid, displayName = "") {
  const { locked, result } = await withLock(`samurai:reg:${jid}`, () => {
    const user = ensureUserRecord(jid, displayName);
    if (!user) return { ok: false, error: "تعذّر تحديد حساب المستخدم." };
    if (user.samurai.registered) {
      const rank = syncUserRank(user);
      return { ok: true, alreadyRegistered: true, user, rank };
    }
    user.samurai.registered = true;
    user.samurai.registeredAt = user.samurai.registeredAt || Date.now();
    if (displayName) user.samurai.displayName = String(displayName).slice(0, 32);
    const grant = grantReward(jid, {
      xp: 50,
      cookies: 100,
      source: "registration",
      applyXpBoost: false,
      applyVipBonus: false,
      bypassCap: true,
      bypassCookieCap: true,
      eventId: `samurai:register:${jid}`,
    });
    unlockAchievement(jid, "first_oath");
    const rank = grant.rank || syncUserRank(user);
    global.db?.touch?.();
    return {
      ok: true,
      alreadyRegistered: false,
      user,
      rank,
      bonusXp: grant.xpAdded,
      bonusCookies: grant.cookiesAdded,
    };
  });
  if (locked) return { ok: false, error: "⏳ جاري معالجة طلبك، انتظر لحظة." };
  return result;
}

/**
 * المحرك المركزي الموحّد لمنح المكافآت (XP والمون) عبر كامل البوت:
 * - يطبّق جرعة الخبرة ×2 ووسام VIP +15% مرة واحدة فقط (لا تضاعف مرتين أبداً).
 * - يفرض الحدود اليومية لمنع الاستغلال (DAILY_BONUS_XP_CAP / DAILY_BONUS_COOKIES_CAP).
 * - يدعم eventId لمنع تكرار صرف نفس المكافأة مرتين.
 * - يحدّث الرتبة والمستوى وإنجاز الألعاب ومشاركة 25% من الخبرة مع العشيرة.
 */
export function grantReward(
  jid,
  {
    xp = 0,
    cookies = 0,
    source = "general",
    isGameWin = false,
    bypassCap = false,
    bypassCookieCap = false,
    applyXpBoost = true,
    applyVipBonus = true,
    alreadyBoosted = false,
    eventId = null,
    now = Date.now(),
  } = {}
) {
  const user = ensureUserRecord(jid);
  if (!user) {
    return {
      ok: false,
      duplicate: false,
      source,
      baseXp: 0,
      baseCookies: 0,
      xpAdded: 0,
      cookiesAdded: 0,
      xpBoostApplied: false,
      vipBonusApplied: false,
      capped: false,
      cookiesCapped: false,
      leveledUp: false,
      rank: getRankForXp(0),
    };
  }

  const day = todayKey(now);
  if (user.samurai.dailyBonusDay !== day) {
    user.samurai.dailyBonusDay = day;
    user.samurai.dailyBonusXp = 0;
    user.samurai.dailyBonusCookies = 0;
    user.samurai.recentRewardEvents = [];
  }

  if (eventId) {
    const key = String(eventId);
    if (user.samurai.recentRewardEvents.includes(key)) {
      return {
        ok: true,
        duplicate: true,
        source,
        baseXp: 0,
        baseCookies: 0,
        xpAdded: 0,
        cookiesAdded: 0,
        xpBoostApplied: false,
        vipBonusApplied: false,
        capped: false,
        cookiesCapped: false,
        leveledUp: false,
        rank: syncUserRank(user),
      };
    }
    user.samurai.recentRewardEvents.push(key);
    if (user.samurai.recentRewardEvents.length > MAX_REWARD_EVENT_IDS) {
      user.samurai.recentRewardEvents.splice(0, user.samurai.recentRewardEvents.length - MAX_REWARD_EVENT_IDS);
    }
  }

  const baseXp = Math.max(0, Math.floor(Number(xp) || 0));
  const baseCookies = Math.max(0, Math.floor(Number(cookies) || 0));

  // مضاعفة الخبرة (×2) ومكافأة VIP (+15%) تُطبَّق هنا مرة واحدة فقط
  const xpBoostActive = !alreadyBoosted && applyXpBoost && Number(user.buffs?.xpBoostUntil || 0) > now;
  const vipActive = !alreadyBoosted && applyVipBonus && Boolean(user.premium);

  let grantXp = xpBoostActive && baseXp > 0 ? baseXp * 2 : baseXp;
  let grantCookies = vipActive && baseCookies > 0 ? Math.round(baseCookies * 1.15) : baseCookies;

  const boostedXp = grantXp;
  const boostedCookies = grantCookies;

  if (!bypassCap && grantXp > 0) {
    const remainingXp = Math.max(0, DAILY_BONUS_XP_CAP - (Number(user.samurai.dailyBonusXp) || 0));
    grantXp = Math.min(grantXp, remainingXp);
    user.samurai.dailyBonusXp = (Number(user.samurai.dailyBonusXp) || 0) + grantXp;
  }

  if (!bypassCookieCap && grantCookies > 0) {
    const remainingCookies = Math.max(0, DAILY_BONUS_COOKIES_CAP - (Number(user.samurai.dailyBonusCookies) || 0));
    grantCookies = Math.min(grantCookies, remainingCookies);
    user.samurai.dailyBonusCookies = (Number(user.samurai.dailyBonusCookies) || 0) + grantCookies;
  }

  const prevLevel = Number(user.level || 0);
  if (grantXp > 0) user.xp = (Number(user.xp) || 0) + grantXp;
  if (grantCookies > 0) setBalance(user, getBalance(user) + grantCookies);

  if (grantCookies > 0) {
    recordTransaction(jid, {
      type: source,
      direction: "in",
      amount: grantCookies,
      note: eventId ? `event:${String(eventId).slice(0, 30)}` : "",
      at: now,
    });
  }

  if (isGameWin) {
    user.samurai.gamesWon = (Number(user.samurai.gamesWon) || 0) + 1;
    if (user.samurai.gamesWon >= 5) unlockAchievement(jid, "game_master");
  }

  // مشاركة 25% من الخبرة المكتسبة في رصيد العشيرة
  if (grantXp > 0 && user.samurai.clanId) {
    const clans = ensureClansStore();
    const clan = clans[user.samurai.clanId];
    if (clan) {
      clan.xp = (Number(clan.xp) || 0) + Math.max(1, Math.floor(grantXp * 0.25));
    }
  }

  const rank = syncUserRank(user);
  global.db?.touch?.();
  return {
    ok: true,
    duplicate: false,
    source,
    baseXp,
    baseCookies,
    xpAdded: grantXp,
    cookiesAdded: grantCookies,
    xpBoostApplied: xpBoostActive && baseXp > 0,
    vipBonusApplied: vipActive && baseCookies > 0,
    capped: !bypassCap && boostedXp > 0 && grantXp < boostedXp,
    cookiesCapped: !bypassCookieCap && boostedCookies > 0 && grantCookies < boostedCookies,
    leveledUp: rank.level > prevLevel,
    rank,
  };
}

export function formatRewardBadges(grant) {
  if (!grant) return "";
  const badges = [];
  if (grant.xpBoostApplied) badges.push("🧪 ×2 XP");
  if (grant.vipBonusApplied) badges.push("👑 VIP +15%");
  if (grant.capped) badges.push("⚠️ حد XP اليومي");
  if (grant.cookiesCapped) badges.push("⚠️ حد مون الألعاب اليومي");
  return badges.length ? ` (${badges.join(" · ")})` : "";
}

export function awardSamuraiXP(jid, opts = {}) {
  return grantReward(jid, opts);
}

export function getClan(idOrName) {
  const clans = ensureClansStore();
  const raw = String(idOrName || "").trim();
  if (!raw) return null;
  if (clans[raw]) return clans[raw];
  const norm = normalizeArabic(raw);
  for (const clan of Object.values(clans)) {
    if (normalizeArabic(clan?.name || "") === norm) return clan;
  }
  return null;
}

export function getUserClan(jid) {
  const user = global.db?.users?.[jid];
  const clanId = user?.samurai?.clanId;
  if (!clanId) return null;
  const clans = ensureClansStore();
  return clans[clanId] || null;
}

export function listClans() {
  const clans = ensureClansStore();
  return Object.values(clans)
    .filter((c) => c && c.id && c.name)
    .sort((a, b) => (Number(b.points || 0) - Number(a.points || 0)) || (Number(b.xp || 0) - Number(a.xp || 0)));
}

export async function createClan(
  leaderJid,
  rawName,
  { cost = CLAN_CREATE_COST, isOwner = false, now = Date.now() } = {}
) {
  const cleanName = String(rawName || "").replace(/\s+/g, " ").trim();
  if (cleanName.length < 2 || cleanName.length > 28) {
    return { ok: false, error: "اسم العشيرة يجب أن يكون بين حرفين و28 حرفاً." };
  }

  const { locked, result } = await withLock(`clan:create:${leaderJid}`, () => {
    const user = ensureUserRecord(leaderJid);
    if (!user) return { ok: false, error: "تعذّر العثور على حسابك." };
    if (user.samurai.clanId && getClan(user.samurai.clanId)) {
      return { ok: false, error: "أنت منضم لعشيرة بالفعل. غادر عشيرتك أولاً عبر *.مغادرة_عشيرة*." };
    }
    if (getClan(cleanName)) {
      return { ok: false, error: `يوجد عشيرة أخرى باسم *${cleanName}* بالفعل.` };
    }

    const rank = syncUserRank(user);
    const level = rank.level;
    const wins = Number(user.samurai.wins || 0);
    const balance = getBalance(user);
    const lastCreatedAt = Number(user.samurai.lastClanCreatedAt || 0);

    if (!isOwner) {
      const cooldownLeft = lastCreatedAt + CLAN_CREATE_COOLDOWN_MS - now;
      if (lastCreatedAt > 0 && cooldownLeft > 0) {
        const days = Math.ceil(cooldownLeft / (24 * 60 * 60 * 1000));
        return {
          ok: false,
          error: `⏳ لا يمكنك تأسيس عشيرة جديدة الآن؛ يجب الانتظار *${days} يوم/أيام* قبل التأسيس مجدداً.`,
        };
      }

      const missing = [];
      if (level < CLAN_MIN_LEVEL) {
        missing.push(`• المستوى المطلوب: *Lv.${CLAN_MIN_LEVEL}* (مستواك الحالي: Lv.${level})`);
      }
      if (wins < CLAN_MIN_WINS) {
        missing.push(`• انتصارات المبارزات المطلوبة: *${CLAN_MIN_WINS}* (انتصاراتك: ${wins})`);
      }
      if (balance < cost) {
        missing.push(`• الرصيد المطلوب: *${cost}* مون (رصيدك الحالي: ${balance})`);
      }
      if (missing.length) {
        return {
          ok: false,
          error: [
            `🏯 *شروط تأسيس عشيرة ساموراي لم تكتمل بعد:*`,
            ...missing,
            ``,
            `💡 ارفع مستواك بالمهام والألعاب وحقق انتصارات في *.مبارزة* لتنال حق تأسيس عشيرة، أو انضم لعشيرة قائمة عبر *.العشائر*!`,
          ].join("\n"),
        };
      }
    }

    const clans = ensureClansStore();
    const id = `clan_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const clan = {
      id,
      name: cleanName,
      leader: leaderJid,
      members: [leaderJid],
      xp: 0,
      points: 10,
      wars: 0,
      createdAt: now,
    };

    if (!isOwner) {
      setBalance(user, balance - cost);
    }
    user.samurai.registered = true;
    user.samurai.clanId = id;
    user.samurai.lastClanCreatedAt = now;
    clans[id] = clan;
    unlockAchievement(leaderJid, "first_oath");
    unlockAchievement(leaderJid, "clan_founder");
    global.db?.touch?.();
    return { ok: true, clan, remainingCookies: getBalance(user), remainingMon: getBalance(user) };
  });

  if (locked) return { ok: false, error: "⏳ هناك عملية عشيرة جارية، انتظر لحظة." };
  return result;
}

export async function joinClan(jid, query) {
  const { locked, result } = await withLock(`clan:join:${jid}`, () => {
    const user = ensureUserRecord(jid);
    if (!user) return { ok: false, error: "تعذّر تحديد حسابك." };
    if (user.samurai.clanId && getClan(user.samurai.clanId)) {
      return { ok: false, error: "أنت منضم بالفعل لعشيرة. استخدم *.مغادرة_عشيرة* أولاً." };
    }
    const clan = getClan(query);
    if (!clan) return { ok: false, error: "لم يتم العثور على عشيرة بهذا الاسم. اعرض العشائر عبر *.العشائر*." };
    if (!Array.isArray(clan.members)) clan.members = [];
    if (clan.members.length >= CLAN_MAX_MEMBERS) {
      return { ok: false, error: `عشيرة *${clan.name}* ممتلئة (${CLAN_MAX_MEMBERS} عضواً).` };
    }
    if (!clan.members.includes(jid)) clan.members.push(jid);
    user.samurai.registered = true;
    user.samurai.clanId = clan.id;
    unlockAchievement(jid, "first_oath");
    unlockAchievement(jid, "clan_member");
    global.db?.touch?.();
    return { ok: true, clan };
  });
  if (locked) return { ok: false, error: "⏳ انتظر لحظة وحاول مجدداً." };
  return result;
}

export async function leaveClan(jid) {
  const { locked, result } = await withLock(`clan:leave:${jid}`, () => {
    const user = ensureUserRecord(jid);
    const clanId = user?.samurai?.clanId;
    if (!clanId) return { ok: false, error: "أنت لست منضماً لأي عشيرة حالياً." };
    const clans = ensureClansStore();
    const clan = clans[clanId];
    user.samurai.clanId = null;

    if (!clan) {
      global.db?.touch?.();
      return { ok: true, disbanded: false, clanName: "العشيرة" };
    }

    clan.members = (Array.isArray(clan.members) ? clan.members : []).filter((m) => m !== jid);
    let disbanded = false;
    let newLeader = null;
    if (clan.members.length === 0) {
      delete clans[clanId];
      disbanded = true;
    } else if (clan.leader === jid) {
      clan.leader = clan.members[0];
      newLeader = clan.leader;
    }
    global.db?.touch?.();
    return { ok: true, clanName: clan.name, disbanded, newLeader };
  });
  if (locked) return { ok: false, error: "⏳ انتظر لحظة وحاول مجدداً." };
  return result;
}

export async function competeClanWar(jid, { now = Date.now() } = {}) {
  const { locked, result } = await withLock(`clan:war:${jid}`, () => {
    const user = ensureUserRecord(jid);
    if (!user) return { ok: false, error: "تعذّر تحديد حسابك." };
    const clan = getUserClan(jid);
    if (!clan) {
      return { ok: false, error: "يجب أن تنتمي لعشيرة للمشاركة في حرب العشائر! انضم عبر *.انضمام_عشيرة* أو أسس واحدة عبر *.انشاء_عشيرة*." };
    }

    const lastAt = Number(user.samurai.lastClanWarAt || 0);
    const remainingMs = lastAt + CLAN_WAR_COOLDOWN_MS - now;
    if (remainingMs > 0) {
      const hrs = Math.floor(remainingMs / 3_600_000);
      const mins = Math.ceil((remainingMs % 3_600_000) / 60_000);
      return {
        ok: false,
        cooldown: true,
        remainingMs,
        error: `⏳ لقد قاتلت من أجل عشيرتك مؤخراً. عد بعد *${hrs}س ${mins}د*.`,
      };
    }

    const level = Number(user.level || 0);
    const wins = Number(user.samurai.wins || 0);
    const tacticalBonus = Math.floor(Math.random() * 15) + 10; // 10..24
    const clanLevelBuff = Math.min(30, Math.max(0, (Number(clan.level || 1) - 1)) * 3);
    let pointsGained = 20 + Math.min(30, level * 2) + Math.min(20, wins) + tacticalBonus + clanLevelBuff;
    const rewardXp = 45 + Math.min(35, level * 2);
    const rewardCookies = 60 + Math.min(60, Math.floor(pointsGained / 2));

    user.samurai.lastClanWarAt = now;
    clan.points = (Number(clan.points) || 0) + pointsGained;
    clan.wars = (Number(clan.wars) || 0) + 1;

    const grant = grantReward(jid, {
      xp: rewardXp,
      cookies: rewardCookies,
      source: "clan_war",
      eventId: `clanwar:${jid}:${now}`,
      now,
    });
    unlockAchievement(jid, "clan_warrior");
    clan.warHistory ??= [];
    clan.warHistory.push({
      at: now,
      by: jid,
      byName: String(user.name || user.samurai?.displayName || "").slice(0, 32) || jid.split("@")[0],
      pointsGained,
      totalPoints: Number(clan.points),
      icon: "⚔️",
    });
    if (clan.warHistory.length > 50) clan.warHistory = clan.warHistory.slice(-50);
    global.db?.touch?.();

    return {
      ok: true,
      clan,
      pointsGained,
      xpAdded: grant.xpAdded,
      cookiesAdded: grant.cookiesAdded,
      leveledUp: grant.leveledUp,
      rank: grant.rank,
    };
  });
  if (locked) return { ok: false, error: "⏳ معركة العشيرة قيد التسجيل، انتظر ثانية." };
  return result;
}

export function getSamuraiRankings(limit = 10) {
  const users = global.db?.users || {};
  return Object.entries(users)
    .map(([jid, data]) => {
      const xp = Number(data?.xp || 0);
      const rank = getRankForXp(xp);
      const clan = data?.samurai?.clanId ? global.db?.clans?.[data.samurai.clanId] : null;
      return {
        jid,
        name: data?.name || data?.samurai?.displayName || jid.split("@")[0],
        xp,
        level: rank.level,
        rankName: rank.name,
        wins: Number(data?.samurai?.wins || 0),
        clanName: clan?.name || "",
      };
    })
    .filter((u) => u.xp > 0 || u.wins > 0)
    .sort((a, b) => b.xp - a.xp || b.wins - a.wins)
    .slice(0, limit);
}

export function getSamuraiProfile(jid) {
  const user = global.db?.users?.[jid] || {};
  const xp = Number(user.xp || 0);
  const rank = getRankForXp(xp);
  const sam = user.samurai || {};
  const clan = sam.clanId ? global.db?.clans?.[sam.clanId] || null : null;
  const gacha = user.gacha || {};
  const fav = Array.isArray(gacha.characters)
    ? gacha.characters.find((c) => c.uid === gacha.favoriteUid) || gacha.characters[0] || null
    : null;

  return {
    jid,
    registered: Boolean(sam.registered),
    registeredAt: sam.registeredAt || user.registeredAt || null,
    xp,
    level: rank.level,
    rankName: user.nameLevel || rank.name,
    nextXp: rank.nextXp,
    cookies: getBalance(user), mon: getBalance(user),
    clan,
    clanName: clan?.name || "بلا عشيرة",
    wins: Number(sam.wins || 0),
    losses: Number(sam.losses || 0),
    duelStreak: Number(sam.duelStreak || 0),
    gamesWon: Number(sam.gamesWon || 0),
    achievements: Array.isArray(sam.achievements) ? sam.achievements : [],
    achievementsCount: Array.isArray(sam.achievements) ? sam.achievements.length : 0,
    favoriteCharacter: fav ? `${fav.name} (Lv.${fav.level || 1})` : "لا توجد بعد",
    favoriteCharacterObj: fav,
  };
}
