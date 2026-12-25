/**
 * ⚔️ MUSASHI BOT · core/clanWars.js
 * V6.7 — تحديات وحروب بين العشائر (عشيرة × عشيرة):
 *   .تحدى_عشيرة <اسم>  — إعلان تحدٍّ رسمي على عشيرة أخرى
 *   .قبول_تحد          — قبول التحدي وحسم المعركة (قوة = نقاط العشيرة + قوة الأعضاء)
 *   .رفض_تحد           — رفض التحدي
 *   .تحديات_العشائر    — عرض التحديات الجارية
 * إضافي بالكامل فوق core/samurai.js (بلا تعديل أي نظام قديم) —
 * المعركة حتمية الحساب (قابلة للاختبار) مع مكافآت عبر grantReward الموجود.
 */
import { withLock } from "./locks.js";
import {
  getClan,
  getUserClan,
  grantReward,
  unlockAchievement,
} from "./samurai.js";

export const CLAN_CHALLENGE_EXPIRY_MS = 48 * 60 * 60 * 1000;
export const CLAN_CHALLENGE_COOLDOWN_MS = 12 * 60 * 60 * 1000;
export const CLAN_CHALLENGE_MAX_ACTIVE = 20;
export const CLAN_WIN_POINTS = 40;
export const CLAN_LOSS_POINTS = 10;

function ensureChallengesStore() {
  if (!global.db) global.db = {};
  if (!global.db.clanChallenges || typeof global.db.clanChallenges !== "object") {
    global.db.clanChallenges = {};
  }
  return global.db.clanChallenges;
}

export function clanPower(clan) {
  if (!clan) return 0;
  const memberPower = (Array.isArray(clan.members) ? clan.members : []).reduce((sum, jid) => {
    const u = global.db?.users?.[jid];
    return sum + Number(u?.xp || 0) + Number(u?.level || 0) * 50;
  }, 0);
  return Math.round(Number(clan.points || 0) * 2 + memberPower);
}

function sweepExpired(now = Date.now()) {
  const store = ensureChallengesStore();
  for (const [id, ch] of Object.entries(store)) {
    if (ch?.status === "pending" && now >= Number(ch.expiresAt || 0)) {
      ch.status = "expired";
      ch.resolvedAt = now;
    }
  }
}

export function listClanChallenges({ includeResolved = false, now = Date.now() } = {}) {
  sweepExpired(now);
  const store = ensureChallengesStore();
  return Object.values(store)
    .filter((ch) => includeResolved || ch.status === "pending")
    .sort((a, b) => Number(b.at || 0) - Number(a.at || 0));
}

export async function challengeClan(challengerJid, targetQuery, { now = Date.now() } = {}) {
  const { locked, result } = await withLock("clan:challenge", () => {
    sweepExpired(now);
    const challengerClan = getUserClan(challengerJid);
    if (!challengerClan) {
      return { ok: false, error: "⚔️ يجب أن تنتمي لعشيرة لتتحدى غيرك! انضم عبر *.انضمام_عشيرة* أو أسّس واحدة." };
    }
    const target = getClan(targetQuery);
    if (!target) {
      return { ok: false, error: `❌ لا توجد عشيرة باسم «${String(targetQuery || "").trim()}». اكتب *.العشائر* لعرض القائمة.` };
    }
    if (target.id === challengerClan.id) {
      return { ok: false, error: "🙃 لا يمكنك تحدي عشيرتك نفسها!" };
    }
    // عشيرة شبح (بلا أعضاء) لا تُتحدى — منع زراعة مكافآت من خصم وهمي
    if (!Array.isArray(target.members) || !target.members.length) {
      return { ok: false, error: "👻 هذه العشيرة بلا أعضاء حقيقيين — اختر عشيرة نشطة." };
    }
    const store = ensureChallengesStore();
    const active = Object.values(store).filter((ch) => ch.status === "pending");
    if (active.length >= CLAN_CHALLENGE_MAX_ACTIVE) {
      return { ok: false, error: "⏳ هناك تحديات معلّقة كثيرة — انتظر حسم بعضها أولاً." };
    }
    const pairKey = (a, b) => [a, b].sort().join("|");
    const key = pairKey(challengerClan.id, target.id);
    const duplicate = active.find((ch) => pairKey(ch.fromId, ch.toId) === key);
    if (duplicate) {
      return { ok: false, error: `⏳ يوجد تحدٍّ معلّق بين العشيرتين بالفعل (من طرف ${duplicate.fromName}).` };
    }
    const recent = [...active, ...Object.values(store).filter((ch) => ch.status === "resolved")].find(
      (ch) => pairKey(ch.fromId, ch.toId) === key && now - Number(ch.at || 0) < CLAN_CHALLENGE_COOLDOWN_MS
    );
    if (recent) {
      const mins = Math.ceil((Number(recent.at || 0) + CLAN_CHALLENGE_COOLDOWN_MS - now) / 60000);
      return { ok: false, error: `⏳ بين العشيرتين نفسهما يجب انتظار *${mins} دقيقة* بين التحديات.` };
    }
    const id = `cc${now.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
    const challenge = {
      id,
      fromId: challengerClan.id,
      fromName: challengerClan.name,
      toId: target.id,
      toName: target.name,
      by: challengerJid,
      at: now,
      expiresAt: now + CLAN_CHALLENGE_EXPIRY_MS,
      status: "pending",
    };
    store[id] = challenge;
    global.db?.touch?.();
    return { ok: true, challenge };
  });
  if (locked) return { ok: false, error: "⏳ عملية تحدٍّ جارية، انتظر ثانية." };
  return result;
}

function pushWarHistory(clan, entry) {
  clan.warHistory ??= [];
  clan.warHistory.push(entry);
  if (clan.warHistory.length > 50) clan.warHistory = clan.warHistory.slice(-50);
}

export async function acceptClanChallenge(accepterJid, { now = Date.now() } = {}) {
  const { locked, result } = await withLock("clan:challenge", () => {
    sweepExpired(now);
    const accepterClan = getUserClan(accepterJid);
    if (!accepterClan) {
      return { ok: false, error: "⚔️ يجب أن تنتمي لعشيرة لقبول التحديات." };
    }
    const store = ensureChallengesStore();
    const pending = Object.values(store)
      .filter((ch) => ch.status === "pending" && ch.toId === accepterClan.id)
      .sort((a, b) => Number(a.at || 0) - Number(b.at || 0));
    if (!pending.length) {
      return { ok: false, error: "📭 لا يوجد تحدٍّ معلّق على عشيرتك حالياً." };
    }
    const ch = pending[0];
    const fromClan = getClan(ch.fromId);
    const toClan = accepterClan;
    if (!fromClan) {
      ch.status = "cancelled";
      ch.resolvedAt = now;
      return { ok: false, error: "🗑️ العشيرة المتحدّية لم تعد موجودة — أُلغي التحدي." };
    }

    const powerFrom = clanPower(fromClan);
    const powerTo = clanPower(toClan);
    let winner = null;
    let loser = null;
    if (powerFrom > powerTo) {
      winner = { clan: fromClan, power: powerFrom };
      loser = { clan: toClan, power: powerTo };
    } else if (powerTo > powerFrom) {
      winner = { clan: toClan, power: powerTo };
      loser = { clan: fromClan, power: powerFrom };
    } else {
      const tieWinner = String(fromClan.id) < String(toClan.id) ? fromClan : toClan;
      const tieLoser = tieWinner === fromClan ? toClan : fromClan;
      winner = { clan: tieWinner, power: powerFrom };
      loser = { clan: tieLoser, power: powerTo };
    }

    winner.clan.points = (Number(winner.clan.points) || 0) + CLAN_WIN_POINTS;
    loser.clan.points = Math.max(0, (Number(loser.clan.points) || 0) - CLAN_LOSS_POINTS);
    fromClan.wars = (Number(fromClan.wars) || 0) + 1;
    toClan.wars = (Number(toClan.wars) || 0) + 1;

    const winnerIsAccepter = winner.clan.id === toClan.id;
    // المكافأة لعضو حالي فقط: من غادر العشيرة لا يجمع، ويحل محله القائد العضو
    const actorFor = (clan, preferred) => {
      const members = Array.isArray(clan.members) ? clan.members : [];
      if (members.includes(preferred)) return preferred;
      if (members.includes(clan.leader)) return clan.leader;
      return members[0] || null;
    };
    const winnerActor = actorFor(winner.clan, winnerIsAccepter ? accepterJid : ch.by);
    const loserActor = actorFor(loser.clan, winnerIsAccepter ? ch.by : accepterJid);

    const winnerGrant = winnerActor ? grantReward(winnerActor, {
      xp: 120,
      cookies: 150,
      source: "clan_challenge",
      eventId: `ccw:${ch.id}:w`,
      now,
    }) : { ok: false, skipped: "ghost" };
    const loserGrant = loserActor && loserActor !== winnerActor ? grantReward(loserActor, {
      xp: 30,
      cookies: 20,
      source: "clan_challenge",
      eventId: `ccw:${ch.id}:l`,
      now,
    }) : { ok: false, skipped: "ghost" };
    unlockAchievement(accepterJid, "clan_warrior");

    pushWarHistory(fromClan, {
      at: now, by: ch.by, byName: `تحدٍّ ضد ${toClan.name}`, pointsGained: fromClan === winner.clan ? CLAN_WIN_POINTS : -CLAN_LOSS_POINTS, totalPoints: Number(fromClan.points), icon: "⚔️",
    });
    pushWarHistory(toClan, {
      at: now, by: accepterJid, byName: `تحدٍّ ضد ${fromClan.name}`, pointsGained: toClan === winner.clan ? CLAN_WIN_POINTS : -CLAN_LOSS_POINTS, totalPoints: Number(toClan.points), icon: "⚔️",
    });

    ch.status = "resolved";
    ch.resolvedAt = now;
    ch.winnerId = winner.clan.id;
    ch.winnerName = winner.clan.name;
    global.db?.touch?.();

    return {
      ok: true,
      challenge: ch,
      winner: { id: winner.clan.id, name: winner.clan.name, power: winner.power },
      loser: { id: loser.clan.id, name: loser.clan.name, power: loser.power },
      winnerGrant,
      loserGrant,
    };
  });
  if (locked) return { ok: false, error: "⏳ معركة عشائر جارية، انتظر ثانية." };
  return result;
}

export async function declineClanChallenge(declinerJid, { now = Date.now() } = {}) {
  const { locked, result } = await withLock("clan:challenge", () => {
    sweepExpired(now);
    const clan = getUserClan(declinerJid);
    if (!clan) return { ok: false, error: "⚔️ يجب أن تنتمي لعشيرة." };
    const store = ensureChallengesStore();
    const pending = Object.values(store)
      .filter((ch) => ch.status === "pending" && ch.toId === clan.id)
      .sort((a, b) => Number(a.at || 0) - Number(b.at || 0));
    if (!pending.length) return { ok: false, error: "📭 لا يوجد تحدٍّ معلّق على عشيرتك." };
    const ch = pending[0];
    ch.status = "declined";
    ch.resolvedAt = now;
    global.db?.touch?.();
    return { ok: true, challenge: ch };
  });
  if (locked) return { ok: false, error: "⏳ عملية جارية، انتظر ثانية." };
  return result;
}

const clanWars = {
  CLAN_CHALLENGE_EXPIRY_MS,
  CLAN_CHALLENGE_COOLDOWN_MS,
  CLAN_CHALLENGE_MAX_ACTIVE,
  CLAN_WIN_POINTS,
  CLAN_LOSS_POINTS,
  clanPower,
  listClanChallenges,
  challengeClan,
  acceptClanChallenge,
  declineClanChallenge,
};

export default clanWars;
