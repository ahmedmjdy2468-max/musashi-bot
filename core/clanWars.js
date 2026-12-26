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
/* مكافحة الطباعة (B2): قبول فوري كان يطبع 150+20 مون وXP ونقاطًا صافية +30
   بهدنة زوج فقط. الآن سقوف يومية لكل عشيرة ولاعب + حد تحديات معلّقة،
   فأقصى نقاط/مون من هذا المسار في اليوم محدود مهما تعددت الخصوم. */
export const CLAN_CHALLENGE_MAX_PENDING_PER_CLAN = 3;
export const CLAN_CHALLENGE_DAILY_POINTS_CAP = CLAN_WIN_POINTS; // 40
export const CLAN_CHALLENGE_DAILY_COOKIES_CAP = 150;
export const CLAN_CHALLENGE_DAILY_XP_CAP = 120;
export const CLAN_DRAW_POINTS = 0;
export const CLAN_DRAW_COOKIES = 20;
export const CLAN_DRAW_XP = 30;

/** صيغة JID على نطاق واتساب معروف. core يرث معرّفات samurai القديمة
 *  (ليست كلها رقمية)، لذا الفحص هنا نطاقي؛ المحرك الأحدث يشترط الرقمي. */
export const isClanJid = (v) => typeof v === "string" && /^[^\s@]{1,64}@(s\.whatsapp\.net|lid|c\.us)$/.test(v) && !["__proto__", "constructor", "prototype"].includes(v.split("@")[0]);

/** هوية قانونية عبر مصدر موثّق فقط في opts — بلا تخمين lid↔رقم هاتف (#92 موقوف). */
function canonicalJid(jid, opts = {}) {
  if (typeof jid !== "string") return jid;
  let cur = jid;
  for (let hop = 0; hop < 5; hop++) {
    let next = null;
    try { next = opts.identityResolver?.(cur) || null; } catch { next = null; }
    if (!next && opts.identityAliases) {
      next = opts.identityAliases instanceof Map ? opts.identityAliases.get(cur)
        : Object.prototype.hasOwnProperty.call(opts.identityAliases, cur) ? opts.identityAliases[cur] : null;
    }
    if (!isClanJid(next) || next === cur) break;
    cur = next;
  }
  return cur;
}
const canonMembers = (clan, opts) => [...new Set((Array.isArray(clan?.members) ? clan.members : []).map((j) => canonicalJid(j, opts)).filter(isClanJid))];
/** تعريف شبح موحّد مع المحرك: لا أعضاء حقيقيين أو القائد ليس عضوًا. */
export function isGhostClan(clan, opts = {}) {
  if (!clan) return true;
  const members = canonMembers(clan, opts);
  return !members.length || !members.includes(canonicalJid(clan.leader, opts));
}
/** فاعل مكافأة صالح: عضو حالي فعلًا (قائمة الأعضاء + سجل المستخدم يشير
 *  لهذه العشيرة). المفضّل إن صلح، وإلا القائد العضو — لا أول عضو عشوائيًا. */
function actorFor(clan, preferred, opts) {
  const members = canonMembers(clan, opts);
  for (const candidate of [canonicalJid(preferred, opts), canonicalJid(clan?.leader, opts)]) {
    if (candidate && members.includes(candidate) && getUserClan(candidate)?.id === clan.id) return candidate;
  }
  return null;
}
function dailyBucket(now) {
  if (!global.db) global.db = {};
  const day = new Date(now).toISOString().slice(0, 10);
  if (!global.db.clanChallengeDaily || global.db.clanChallengeDaily.day !== day) {
    global.db.clanChallengeDaily = { day, clans: {}, players: {} };
  }
  return global.db.clanChallengeDaily;
}
function capUsed(bucket, kind, key) {
  if (!bucket[kind][key] || typeof bucket[kind][key] !== "object") bucket[kind][key] = { points: 0, cookies: 0, xp: 0 };
  return bucket[kind][key];
}

function ensureChallengesStore() {
  if (!global.db) global.db = {};
  if (!global.db.clanChallenges || typeof global.db.clanChallenges !== "object") {
    global.db.clanChallenges = {};
  }
  return global.db.clanChallenges;
}

export function clanPower(clan, opts = {}) {
  if (!clan) return 0;
  const memberPower = canonMembers(clan, opts).reduce((sum, jid) => {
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

export async function challengeClan(rawChallengerJid, targetQuery, opts = {}) {
  const { now = Date.now() } = opts;
  const challengerJid = canonicalJid(rawChallengerJid, opts);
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
    // شبح (بلا أعضاء أو قائد ليس عضوًا) لا يُتحدى ولا يتحدى — منع خصم وهمي
    if (isGhostClan(challengerClan, opts) || isGhostClan(target, opts)) {
      return { ok: false, error: "👻 إحدى العشيرتين بلا أعضاء حقيقيين — اختر عشيرة نشطة." };
    }
    if (!canonMembers(challengerClan, opts).includes(challengerJid)) {
      return { ok: false, error: "⚔️ عضويتك في عشيرتك غير مؤكدة — حدّث عضويتك أولاً." };
    }
    // عضوية مزدوجة: المتحدي عضو في الهدف أيضًا = قتال ضد النفس
    if (canonMembers(target, opts).includes(challengerJid)) {
      return { ok: false, error: "🙃 أنت عضو في العشيرة الهدف أيضًا — لا تحدي ضد نفسك." };
    }
    const store = ensureChallengesStore();
    const active = Object.values(store).filter((ch) => ch.status === "pending");
    if (active.length >= CLAN_CHALLENGE_MAX_ACTIVE) {
      return { ok: false, error: "⏳ هناك تحديات معلّقة كثيرة — انتظر حسم بعضها أولاً." };
    }
    const pairKey = (a, b) => [a, b].sort().join("|");
    const key = pairKey(challengerClan.id, target.id);
    const pendingOf = (cid) => active.filter((ch) => ch.fromId === cid || ch.toId === cid).length;
    if (pendingOf(challengerClan.id) >= CLAN_CHALLENGE_MAX_PENDING_PER_CLAN
      || pendingOf(target.id) >= CLAN_CHALLENGE_MAX_PENDING_PER_CLAN) {
      return { ok: false, error: "⏳ تحديات معلّقة كثيرة لإحدى العشيرتين — انتظر حسم بعضها أولاً." };
    }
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

export async function acceptClanChallenge(rawAccepterJid, opts = {}) {
  const { now = Date.now() } = opts;
  const accepterJid = canonicalJid(rawAccepterJid, opts);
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
      global.db?.touch?.();
      return { ok: false, error: "🗑️ العشيرة المتحدّية لم تعد موجودة — أُلغي التحدي." };
    }
    // إعادة فحص عند القبول (B1/B3/B6): شبح ظهر بعد الإعلان، أو عضوية
    // مزدوجة/فاعل واحد بصيغتين، يُلغي التحدي بلا نقاط ولا منح.
    const cancel = (error) => {
      ch.status = "cancelled"; ch.resolvedAt = now; global.db?.touch?.();
      return { ok: false, error };
    };
    if (isGhostClan(fromClan, opts) || isGhostClan(toClan, opts)) {
      return cancel("👻 إحدى العشيرتين بلا أعضاء حقيقيين — أُلغي التحدي بلا مكافآت.");
    }
    if (!canonMembers(toClan, opts).includes(accepterJid)) {
      return { ok: false, error: "⚔️ عضويتك في عشيرتك غير مؤكدة — حدّث عضويتك أولاً." };
    }
    if (canonMembers(fromClan, opts).includes(accepterJid)
      || canonMembers(toClan, opts).includes(canonicalJid(ch.by, opts))) {
      return cancel("🙃 عضوية مزدوجة بين العشيرتين — أُلغي التحدي بلا مكافآت.");
    }
    const fromActor = actorFor(fromClan, ch.by, opts);
    const toActor = actorFor(toClan, accepterJid, opts);
    if (!fromActor || !toActor) {
      return cancel("👻 لا فاعل عضو مؤكد لإحدى العشيرتين — أُلغي التحدي بلا مكافآت.");
    }
    if (fromActor === toActor) {
      return cancel("🙃 الفاعلان شخص واحد — أُلغي التحدي بلا مكافآت.");
    }

    const powerFrom = clanPower(fromClan, opts);
    const powerTo = clanPower(toClan, opts);
    // التساوي تعادل (حتى 0-0) — لا فائز بالأصغر id بمكافأة كاملة (B6)
    const draw = powerFrom === powerTo;
    let winner = null;
    let loser = null;
    if (!draw && powerFrom > powerTo) {
      winner = { clan: fromClan, power: powerFrom, actor: fromActor };
      loser = { clan: toClan, power: powerTo, actor: toActor };
    } else if (!draw) {
      winner = { clan: toClan, power: powerTo, actor: toActor };
      loser = { clan: fromClan, power: powerFrom, actor: fromActor };
    }

    // سقوف يومية لكل عشيرة ولاعب (B2): تُحجز قبل المنح وفي نفس الحالة
    const bucket = dailyBucket(now);
    const grantPlan = (clan, actor, wantedXp, wantedCookies) => {
      const clanCap = capUsed(bucket, "clans", clan.id);
      const playerCap = capUsed(bucket, "players", actor);
      const cookies = Math.max(0, Math.min(wantedCookies,
        CLAN_CHALLENGE_DAILY_COOKIES_CAP - clanCap.cookies,
        CLAN_CHALLENGE_DAILY_COOKIES_CAP - playerCap.cookies));
      const xp = Math.max(0, Math.min(wantedXp,
        CLAN_CHALLENGE_DAILY_XP_CAP - clanCap.xp,
        CLAN_CHALLENGE_DAILY_XP_CAP - playerCap.xp));
      clanCap.cookies += cookies; clanCap.xp += xp;
      playerCap.cookies += cookies; playerCap.xp += xp;
      return { xp, cookies };
    };
    let points = { from: 0, to: 0 };
    let grants;
    if (draw) {
      // تعادل بقوة موجبة: منح صغير متماثل بلا نقاط؛ 0-0 بلا أي منح
      const wanted = powerFrom > 0 ? { xp: CLAN_DRAW_XP, cookies: CLAN_DRAW_COOKIES } : { xp: 0, cookies: 0 };
      grants = [
        { clan: fromClan, actor: fromActor, eventId: `ccw:${ch.id}:d:${fromClan.id}`, ...grantPlan(fromClan, fromActor, wanted.xp, wanted.cookies) },
        { clan: toClan, actor: toActor, eventId: `ccw:${ch.id}:d:${toClan.id}`, ...grantPlan(toClan, toActor, wanted.xp, wanted.cookies) },
      ];
    } else {
      const winnerCap = capUsed(bucket, "clans", winner.clan.id);
      const pointsGain = Math.max(0, Math.min(CLAN_WIN_POINTS,
        CLAN_CHALLENGE_DAILY_POINTS_CAP - winnerCap.points));
      winnerCap.points += pointsGain;
      const pointsLoss = Math.min(CLAN_LOSS_POINTS, Math.max(0, Number(loser.clan.points) || 0));
      winner.clan.points = (Number(winner.clan.points) || 0) + pointsGain;
      loser.clan.points = Math.max(0, (Number(loser.clan.points) || 0) - pointsLoss);
      points = {
        from: fromClan === winner.clan ? pointsGain : -pointsLoss,
        to: toClan === winner.clan ? pointsGain : -pointsLoss,
      };
      grants = [
        { clan: winner.clan, actor: winner.actor, eventId: `ccw:${ch.id}:w`, ...grantPlan(winner.clan, winner.actor, 120, 150) },
        { clan: loser.clan, actor: loser.actor, eventId: `ccw:${ch.id}:l`, ...grantPlan(loser.clan, loser.actor, 30, 20) },
      ];
    }
    fromClan.wars = (Number(fromClan.wars) || 0) + 1;
    toClan.wars = (Number(toClan.wars) || 0) + 1;

    pushWarHistory(fromClan, {
      at: now, by: canonicalJid(ch.by, opts), byName: `تحدٍّ ضد ${toClan.name}`, pointsGained: points.from, totalPoints: Number(fromClan.points), icon: "⚔️",
    });
    pushWarHistory(toClan, {
      at: now, by: accepterJid, byName: `تحدٍّ ضد ${fromClan.name}`, pointsGained: points.to, totalPoints: Number(toClan.points), icon: "⚔️",
    });

    // الحالة قبل المنح (B4): resolved + النقاط + حجز السقوف تُحفظ أولًا،
    // فانهيار بعدها لا يعيد القبول ولا يكرر المنح (eventId حماية ثانية).
    ch.status = "resolved";
    ch.resolvedAt = now;
    ch.draw = draw;
    ch.winnerId = winner?.clan.id || null;
    ch.winnerName = winner?.clan.name || null;
    ch.points = points;
    global.db?.touch?.();

    const grantResults = grants.map((g) => {
      if (!g.xp && !g.cookies) return { ok: false, skipped: "daily_cap_or_zero", xpAdded: 0, cookiesAdded: 0 };
      try {
        return grantReward(g.actor, { xp: g.xp, cookies: g.cookies, source: "clan_challenge", eventId: g.eventId, now });
      } catch (err) {
        return { ok: false, error: String(err?.message || err).slice(0, 120), xpAdded: 0, cookiesAdded: 0 };
      }
    });
    unlockAchievement(accepterJid, "clan_warrior");
    global.db?.touch?.();

    return {
      ok: true,
      challenge: ch,
      draw,
      points,
      winner: winner ? { id: winner.clan.id, name: winner.clan.name, power: winner.power } : null,
      loser: loser ? { id: loser.clan.id, name: loser.clan.name, power: loser.power } : null,
      winnerGrant: draw ? grantResults[1] : grantResults[0],
      loserGrant: draw ? grantResults[0] : grantResults[1],
      grants: grantResults,
    };
  });
  if (locked) return { ok: false, error: "⏳ معركة عشائر جارية، انتظر ثانية." };
  return result;
}
export async function declineClanChallenge(rawDeclinerJid, opts = {}) {
  const { now = Date.now() } = opts;
  const declinerJid = canonicalJid(rawDeclinerJid, opts);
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
  CLAN_CHALLENGE_MAX_PENDING_PER_CLAN,
  CLAN_CHALLENGE_DAILY_POINTS_CAP,
  CLAN_CHALLENGE_DAILY_COOKIES_CAP,
  CLAN_CHALLENGE_DAILY_XP_CAP,
  isGhostClan,
  isClanJid,
  clanPower,
  listClanChallenges,
  challengeClan,
  acceptClanChallenge,
  declineClanChallenge,
};

export default clanWars;
