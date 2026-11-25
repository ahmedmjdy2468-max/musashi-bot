/**
 * 🔱 MUSASHI BOT · core/bossRaid.js
 * نظام غارة الزعيم الجماعية (Cooperative Group Boss Raid)
 * - جميع الغارات النشطة وفترات التبريد محفوظة بالكامل في UltraDB (تُستعاد تلقائياً بعد إعادة التشغيل).
 * - توزيع المكافآت محكوم بميزانية الزعيم بالضبط (لا يتجاوز rewardCookies أو rewardXp أبداً)،
 *   محسوباً بحسب نسبة الضرر مع إبقاء مكافأة الـ MVP (+35%) ضمن ميزانية الزعيم.
 * - صرف المكافآت يمر عبر المحرك المركزي الموحد grantReward.
 */
import { withLock } from "./locks.js";
import { ensureUserRecord, syncUserRank, grantReward, unlockAchievement } from "./samurai.js";
import { getFavoriteOrBestCharacter } from "./gacha.js";
import { getWeaponInfo, buildCombatProfile } from "./duels.js";

export const RAID_DURATION_MS = 20 * 60 * 1000;
export const RAID_COOLDOWN_MS = 30 * 60 * 1000;
export const PLAYER_HIT_COOLDOWN_MS = 15_000;
export const MVP_WEIGHT_MULTIPLIER = 1.35;

export const BOSS_ROSTER = Object.freeze([
  { id: "forest_oni",   name: "👹 أوني الغابة الملعون",     maxHp: 2200, def: 12, rewardCookies: 1400, rewardXp: 450, tier: "عادي" },
  { id: "kyoto_dragon", name: "🐉 تنين كيوتو الذهبي",       maxHp: 3600, def: 18, rewardCookies: 2400, rewardXp: 700, tier: "نادر" },
  { id: "sukuna_curse", name: "🔥 سوكونا — ملك اللعنات",    maxHp: 5500, def: 24, rewardCookies: 3800, rewardXp: 1000, tier: "ملحمي" },
  { id: "raijin_storm", name: "⚡ رايجين — إله العاصفة",     maxHp: 7500, def: 30, rewardCookies: 5200, rewardXp: 1350, tier: "أسطوري" },
  { id: "shogun_shade", name: "🔱 ظل الشوغون الخالد",       maxHp: 10000, def: 36, rewardCookies: 7500, rewardXp: 1800, tier: "خرافي" },
]);

const bossById = new Map(BOSS_ROSTER.map((b) => [b.id, b]));

function ensureBossRaidsStore() {
  if (!global.db) global.db = {};
  if (!global.db.bossRaids || typeof global.db.bossRaids !== "object") {
    global.db.bossRaids = { active: {}, cooldowns: {} };
  }
  if (!global.db.bossRaids.active || typeof global.db.bossRaids.active !== "object") {
    global.db.bossRaids.active = {};
  }
  if (!global.db.bossRaids.cooldowns || typeof global.db.bossRaids.cooldowns !== "object") {
    global.db.bossRaids.cooldowns = {};
  }
  return global.db.bossRaids;
}

function hydrateRaid(raid, chatId) {
  if (!raid || typeof raid !== "object") return null;
  if (!raid.boss || typeof raid.boss !== "object") return null;
  const canonicalBoss = bossById.get(raid.boss.id) || raid.boss;
  raid.chatId = raid.chatId || chatId;
  raid.boss = { ...canonicalBoss };
  raid.maxHp = Math.max(1, Number(raid.maxHp || canonicalBoss.maxHp || 1000));
  raid.hp = Math.max(0, Math.min(raid.maxHp, Number(raid.hp ?? raid.maxHp)));
  raid.startedAt = Number(raid.startedAt || 0);
  raid.expiresAt = Number(raid.expiresAt || 0);
  raid.totalHits = Math.max(0, Number(raid.totalHits || 0));
  if (!raid.damageByPlayer || typeof raid.damageByPlayer !== "object") {
    raid.damageByPlayer = {};
  }
  if (!raid.id) {
    raid.id = `raid_${raid.startedAt.toString(36)}_${String(chatId).slice(0, 6)}`;
  }
  return raid;
}

/**
 * تنظيف آمن للغارات المنتهية وفترات التبريد المنقضية من UltraDB
 * دون المساس بأي غارة نشطة أو فترة تبريد ما زالت سارية.
 */
export function cleanupExpiredRaids(now = Date.now()) {
  const store = ensureBossRaidsStore();
  const expiredChats = [];
  let changed = false;

  for (const [chatId, raid] of Object.entries(store.active)) {
    const exp = Number(raid?.expiresAt || 0);
    if (!raid || typeof raid !== "object" || !Number.isFinite(exp) || exp <= now || Number(raid.hp) <= 0) {
      delete store.active[chatId];
      expiredChats.push(chatId);
      changed = true;
    }
  }

  for (const [chatId, endedAt] of Object.entries(store.cooldowns)) {
    const ts = Number(endedAt || 0);
    if (!Number.isFinite(ts) || ts <= 0 || ts + RAID_COOLDOWN_MS <= now) {
      delete store.cooldowns[chatId];
      changed = true;
    }
  }

  if (changed) global.db?.touch?.();
  return expiredChats;
}

export function getRaidCooldownRemaining(chatId, now = Date.now()) {
  const store = ensureBossRaidsStore();
  const lastEnded = Number(store.cooldowns[chatId] || 0);
  if (!Number.isFinite(lastEnded) || lastEnded <= 0) return 0;
  const remaining = lastEnded + RAID_COOLDOWN_MS - now;
  if (remaining <= 0) {
    delete store.cooldowns[chatId];
    global.db?.touch?.();
    return 0;
  }
  return remaining;
}

export function getActiveRaid(chatId, now = Date.now()) {
  if (!chatId) return null;
  const store = ensureBossRaidsStore();
  const raw = store.active[chatId];
  if (!raw) return null;

  const raid = hydrateRaid(raw, chatId);
  if (!raid || !Number.isFinite(raid.expiresAt) || raid.expiresAt <= now || raid.hp <= 0) {
    delete store.active[chatId];
    global.db?.touch?.();
    return null;
  }
  return raid;
}

/**
 * توزيع ميزانية مكافآت الزعيم (كوكيز أو XP) بطريقة دقيقة ومحكومة بالميزانية:
 * - مجموع الحصص يساوي بالضبط الميزانية (ولا يتجاوزها أبداً لأي عدد من المشاركين).
 * - حصة كل مشارك تتناسب طردياً مع ضرره.
 * - الـ MVP (أعلى ضرر عند وجود أكثر من مشارك) يحصل على وزن مضاعف (+35%) محفوظاً داخل الميزانية.
 * - يتم توزيع كسور التقريب بطريقة أكبر باقي (Largest Remainder) لصالح الأعلى كسراً ثم الأعلى ترتيباً.
 */
export function distributeBossBudget(ranking, budget, { mvpMultiplier = MVP_WEIGHT_MULTIPLIER } = {}) {
  const totalBudget = Math.max(0, Math.floor(Number(budget) || 0));
  if (!Array.isArray(ranking) || ranking.length === 0 || totalBudget === 0) {
    return [];
  }
  if (ranking.length === 1) {
    return [totalBudget];
  }

  const weights = ranking.map((entry, idx) => {
    const dmg = Math.max(1, Number(entry?.totalDamage || 0));
    return idx === 0 ? dmg * mvpMultiplier : dmg;
  });
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  if (totalWeight <= 0) {
    return ranking.map(() => 0);
  }

  const exacts = weights.map((w) => (totalBudget * w) / totalWeight);
  const allocations = exacts.map((v) => Math.floor(v));
  let remainder = totalBudget - allocations.reduce((sum, a) => sum + a, 0);

  if (remainder > 0) {
    const order = exacts
      .map((val, idx) => ({ idx, frac: val - allocations[idx] }))
      .sort((a, b) => (b.frac - a.frac) || (a.idx - b.idx));
    for (let i = 0; i < order.length && remainder > 0; i++) {
      allocations[order[i].idx] += 1;
      remainder -= 1;
    }
  }

  return allocations;
}

export async function spawnBossRaid(chatId, { now = Date.now(), bossIndex = null } = {}) {
  const { locked, result } = await withLock(`raid:spawn:${chatId}`, () => {
    cleanupExpiredRaids(now);
    const store = ensureBossRaidsStore();

    const existing = getActiveRaid(chatId, now);
    if (existing) {
      return { ok: true, alreadyActive: true, raid: existing };
    }

    const waitMs = getRaidCooldownRemaining(chatId, now);
    if (waitMs > 0) {
      return {
        ok: false,
        cooldown: true,
        remainingMs: waitMs,
        error: `⏳ هدأت الساحة بعد الغارة الأخيرة! يمكن استدعاء الزعيم القادم بعد *${Math.ceil(waitMs / 60000)} دقيقة*.`,
      };
    }

    const picked =
      bossIndex !== null && BOSS_ROSTER[bossIndex]
        ? BOSS_ROSTER[bossIndex]
        : BOSS_ROSTER[Math.floor(Math.random() * BOSS_ROSTER.length)];

    const raid = {
      id: `raid_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      chatId,
      boss: { ...picked },
      hp: picked.maxHp,
      maxHp: picked.maxHp,
      startedAt: now,
      expiresAt: now + RAID_DURATION_MS,
      damageByPlayer: {}, // jid -> { jid, name, totalDamage, hits, lastHitAt }
      totalHits: 0,
    };

    store.active[chatId] = raid;
    global.db?.touch?.();
    return { ok: true, alreadyActive: false, raid };
  });

  if (locked) return { ok: false, error: "⏳ جاري استدعاء الزعيم، انتظر لحظة." };
  return result;
}

export async function strikeBoss(chatId, playerJid, playerName = "", { now = Date.now() } = {}) {
  const { locked, result } = await withLock(`raid:hit:${chatId}`, () => {
    const store = ensureBossRaidsStore();
    const raid = getActiveRaid(chatId, now);
    if (!raid) {
      return { ok: false, error: "📭 لا يوجد زعيم نشط في المجموعة الآن! ابدأ غارة عبر *.غارة*." };
    }

    const prev = raid.damageByPlayer[playerJid];
    if (prev) {
      const waitMs = Number(prev.lastHitAt || 0) + PLAYER_HIT_COOLDOWN_MS - now;
      if (waitMs > 0) {
        return {
          ok: false,
          cooldown: true,
          remainingMs: waitMs,
          error: `⏳ استعد طاقتك! انتظر *${Math.ceil(waitMs / 1000)} ثوانٍ* قبل الضربة التالية.`,
        };
      }
    }

    const user = ensureUserRecord(playerJid, playerName);
    const char = getFavoriteOrBestCharacter(playerJid);
    const weapon = getWeaponInfo(playerJid);
    const fighter = buildCombatProfile(playerJid, playerName);
    const level = syncUserRank(user).level;

    const baseAtk = fighter.atk + Math.floor(level * 0.4);
    const isCrit = ((raid.totalHits + level) % 5) === 0 || Math.random() < fighter.critRate;
    const critMult = isCrit ? Math.max(1.55, fighter.critDmg) : 1.1;
    const effBossDef = raid.boss.def * (1 - (fighter.armorPen || 0));
    const rawDamage = Math.round(baseAtk * critMult - effBossDef * 0.3);
    const damage = Math.max(18, rawDamage);

    raid.hp = Math.max(0, raid.hp - damage);
    raid.totalHits += 1;

    const rec = raid.damageByPlayer[playerJid] || {
      jid: playerJid,
      name: playerName || user?.name || playerJid.split("@")[0],
      totalDamage: 0,
      hits: 0,
      lastHitAt: 0,
    };
    rec.totalDamage += damage;
    rec.hits += 1;
    rec.lastHitAt = now;
    raid.damageByPlayer[playerJid] = rec;

    if (raid.hp <= 0) {
      delete store.active[chatId];
      store.cooldowns[chatId] = now;

      const ranking = Object.values(raid.damageByPlayer).sort(
        (a, b) => (b.totalDamage - a.totalDamage) || (a.lastHitAt - b.lastHitAt)
      );

      const cookieShares = distributeBossBudget(ranking, raid.boss.rewardCookies, {
        mvpMultiplier: MVP_WEIGHT_MULTIPLIER,
      });
      const xpShares = distributeBossBudget(ranking, raid.boss.rewardXp, {
        mvpMultiplier: MVP_WEIGHT_MULTIPLIER,
      });

      const payouts = ranking.map((entry, idx) => {
        const isMvp = idx === 0;
        const baseCookies = cookieShares[idx] || 0;
        const baseXp = xpShares[idx] || 0;
        const grant = grantReward(entry.jid, {
          xp: baseXp,
          cookies: baseCookies,
          source: "boss_raid",
          bypassCookieCap: true,
          eventId: `raid:${raid.id}:${entry.jid}`,
          now,
        });
        unlockAchievement(entry.jid, "boss_slayer");
        return {
          ...entry,
          rank: idx + 1,
          isMvp,
          baseCookies,
          baseXp,
          cookiesAdded: grant.cookiesAdded,
          xpAdded: grant.xpAdded,
          xpBoostApplied: grant.xpBoostApplied,
          vipBonusApplied: grant.vipBonusApplied,
        };
      });

      const budgetSummary = {
        maxCookies: raid.boss.rewardCookies,
        maxXp: raid.boss.rewardXp,
        distributedBaseCookies: payouts.reduce((s, p) => s + p.baseCookies, 0),
        distributedBaseXp: payouts.reduce((s, p) => s + p.baseXp, 0),
        totalCookiesGranted: payouts.reduce((s, p) => s + p.cookiesAdded, 0),
        totalXpGranted: payouts.reduce((s, p) => s + p.xpAdded, 0),
      };

      global.db?.touch?.();

      return {
        ok: true,
        defeated: true,
        raid,
        damage,
        isCrit,
        charName: char ? char.name : "متدرب الساموراي",
        weaponName: weapon.name,
        payouts,
        budgetSummary,
      };
    }

    global.db?.touch?.();

    return {
      ok: true,
      defeated: false,
      raid,
      damage,
      isCrit,
      charName: char ? char.name : "متدرب الساموراي",
      weaponName: weapon.name,
      playerTotalDamage: rec.totalDamage,
    };
  });

  if (locked) return { ok: false, error: "⏳ جاري تسجيل الضربة، حاول بعد ثانية." };
  return result;
}

export function getRaidLeaderboard(chatId, now = Date.now()) {
  const raid = getActiveRaid(chatId, now);
  if (!raid) return null;
  return {
    raid,
    ranking: Object.values(raid.damageByPlayer).sort(
      (a, b) => (b.totalDamage - a.totalDamage) || (a.lastHitAt - b.lastHitAt)
    ),
  };
}

export function clearAllRaids() {
  const store = ensureBossRaidsStore();
  store.active = {};
  store.cooldowns = {};
  global.db?.touch?.();
}
