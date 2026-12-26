/**
 * ⚔️ مكافآت العشائر — إعادة بناء PR #90 من main مع إصلاح الموانع B1..B6:
 * شبح يُسوّى ماليًا، طباعة غير ممولة، هوية lid/PN وعضوية مزدوجة، دفع مكرر
 * عند الانهيار، خانة جائزة الموسم، وتوحيد تعريف الشبح/التعادل في core.
 * دعم مفتاح earnMon الحقيقي مغطى في economy-earn-idempotency.test.js.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  ClanWarsEngine, emptyState, WIN_COOKIE_POOL, LOSS_COOKIE_POOL, isValidJid,
} from "../lib/clanwars/engine.js";
import {
  challengeClan, acceptClanChallenge, isGhostClan as coreIsGhostClan,
} from "../core/clanWars.js";
import { createClan, ensureUserRecord } from "../core/samurai.js";

const NOW = Date.UTC(2026, 11, 1, 12);
const jid = (n) => `966500000${String(n).padStart(3, "0")}@s.whatsapp.net`;
const A = jid(101), A2 = jid(102), B = jid(201), B2 = jid(202), C = jid(301), D = jid(401);
const GHOST = jid(999);
const LID_A = "123456789@lid";

function makeEngine({ earnHook = null, persist = null, identityAliases = null } = {}) {
  const balances = new Map();
  const paidKeys = new Set();
  const currency = {
    getBalance: (j) => balances.get(j) || 0,
    spend: (j, amount) => {
      if ((balances.get(j) || 0) < amount) return { ok: false, error: "رصيد" };
      balances.set(j, balances.get(j) - amount);
      return { ok: true, balance: balances.get(j) };
    },
    earn: (j, amount, opts = {}) => {
      if (opts.idempotencyKey && paidKeys.has(opts.idempotencyKey)) {
        return { ok: true, duplicate: true, balance: balances.get(j) || 0 };
      }
      if (earnHook) {
        const verdict = earnHook(j, amount, opts);
        if (verdict) return verdict; // {ok:false} أو رمي استثناء لمحاكاة انهيار
      }
      if (opts.idempotencyKey) paidKeys.add(opts.idempotencyKey);
      balances.set(j, (balances.get(j) || 0) + amount);
      return { ok: true, balance: balances.get(j) };
    },
  };
  const eng = new ClanWarsEngine({ state: emptyState(), currency, persist: persist || (() => {}), identityAliases });
  return { eng, balances, currency, paidKeys };
}

function syncPair(eng, { aMembers = [A], bMembers = [B] } = {}) {
  eng.syncClan({ id: "ca", name: "ألفا", leader: aMembers[0] || A, members: aMembers });
  eng.syncClan({ id: "cb", name: "بيتا", leader: bMembers[0] || B, members: bMembers });
}
function manualWar(eng, { id = "w1", aId = "ca", bId = "cb", hpA = 1000, hpB = 10, fighters = {} } = {}) {
  const war = {
    id, aId, bId, status: "active", startsAt: NOW, endsAt: NOW + 3600000,
    hp: { [aId]: hpA, [bId]: hpB }, maxHp: { [aId]: 1000, [bId]: 1000 },
    shieldUntil: {}, fighters, round: 1, events: [],
  };
  eng.s.wars[id] = war;
  return war;
}
const fighter = (clanId, damage, attacks = 1) => ({ clanId, attacks, damage, energy: 50, cooldowns: {} });

/* ---------- الأساس من PR #90 ---------- */

test("مقاتل شبح/غير عضو لا يُدفع له والمجموع لا يتجاوز الحوض", () => {
  const { eng, balances } = makeEngine();
  syncPair(eng);
  const war = manualWar(eng, { fighters: { [A]: fighter("ca", 100, 3), [GHOST]: fighter("ca", 900, 9), [B]: fighter("cb", 10) } });
  const result = eng.finishWar(war, NOW, "time");
  assert.equal(balances.get(GHOST) || 0, 0);
  assert.equal(balances.get(A), WIN_COOKIE_POOL);
  assert.equal(balances.get(B), LOSS_COOKIE_POOL);
  assert.equal(result.payouts.reduce((sum, p) => sum + p.amount, 0), WIN_COOKIE_POOL + LOSS_COOKIE_POOL);
});

test("الغنيمة لا تتجاوز سعة الخزنة ولا تُتلف من الخاسر", () => {
  const { eng } = makeEngine();
  syncPair(eng);
  const war = manualWar(eng, { fighters: { [A]: fighter("ca", 1) } });
  eng.s.clans.ca.treasury = eng.treasuryCap(eng.s.clans.ca) - 10;
  eng.s.clans.cb.treasury = 100000;
  const result = eng.finishWar(war, NOW, "time");
  assert.equal(result.loot, 10);
  assert.equal(eng.s.clans.cb.treasury, 99990);
});

test("باقي القسمة: floor+باقي = الحوض تمامًا، ومقاتلون أكثر من الحوض", () => {
  const { eng, balances } = makeEngine();
  const winners = Array.from({ length: 7 }, (_, i) => jid(110 + i));
  syncPair(eng, { aMembers: winners });
  const fighters = Object.fromEntries(winners.map((j, i) => [j, fighter("ca", 100 - i)]));
  fighters[B] = fighter("cb", 5); fighters[B2] = fighter("cb", 5);
  eng.syncClan({ id: "cb", name: "بيتا", leader: B, members: [B, B2] });
  const result = eng.finishWar(manualWar(eng, { fighters }), NOW, "time");
  const winPayouts = result.payouts.filter((p) => p.clanId === "ca").map((p) => p.amount).sort((x, y) => y - x);
  assert.deepEqual(winPayouts, [172, 172, 172, 171, 171, 171, 171]);
  assert.equal(winPayouts.reduce((a, b) => a + b, 0), WIN_COOKIE_POOL);
  assert.equal(balances.get(B) + balances.get(B2), LOSS_COOKIE_POOL);

  const many = makeEngine();
  const crowd = Array.from({ length: WIN_COOKIE_POOL + 100 }, (_, i) => `9666${String(1000000 + i)}@s.whatsapp.net`);
  syncPair(many.eng, { aMembers: crowd });
  const crowdFighters = Object.fromEntries(crowd.map((j) => [j, fighter("ca", 1)]));
  crowdFighters[B] = fighter("cb", 1);
  const crowdResult = many.eng.finishWar(manualWar(many.eng, { fighters: crowdFighters }), NOW, "time");
  const crowdPayouts = crowdResult.payouts.filter((p) => p.clanId === "ca");
  assert.equal(crowdPayouts.length, WIN_COOKIE_POOL);
  assert.ok(crowdPayouts.every((p) => p.amount === 1));
  assert.equal(crowdPayouts.reduce((a, p) => a + p.amount, 0), WIN_COOKIE_POOL);
});

/* ---------- B1: الشبح عند التسوية/القبول/البدء/الهجوم ---------- */

test("B1: شبح فائز عند التسوية تُلغى الحرب بلا غنيمة/نقاط/موسم/Elo/أحواض", () => {
  const { eng, balances } = makeEngine();
  syncPair(eng);
  eng.s.clans.ca.treasury = 5000; eng.s.clans.cb.treasury = 1000;
  eng.s.clans.ca.seasonPoints = 10; eng.s.clans.cb.seasonPoints = 20;
  const ratingA = eng.s.clans.ca.rating, ratingB = eng.s.clans.cb.rating;
  const war = manualWar(eng, { hpA: 10, hpB: 1000, fighters: { [A]: fighter("ca", 10), [B]: fighter("cb", 100) } });
  eng.syncClan({ id: "cb", name: "بيتا", leader: B, members: [] }); // أُفرغت أثناء الحرب
  const result = eng.finishWar(war, NOW, "time");
  assert.equal(war.status, "cancelled");
  assert.equal(result.cancelled, true);
  assert.equal(result.loot, 0);
  assert.equal(balances.size, 0);
  assert.equal(eng.s.clans.ca.treasury, 5000);
  assert.equal(eng.s.clans.cb.treasury, 1000);
  assert.equal(eng.s.clans.ca.seasonPoints, 10);
  assert.equal(eng.s.clans.cb.seasonPoints, 20);
  assert.equal(eng.s.clans.ca.rating, ratingA);
  assert.equal(eng.s.clans.cb.rating, ratingB);
  assert.equal(eng.s.clans.cb.wins, 0);
  // إحياء لاحق لا يصرف شيئًا من الحرب الملغاة
  eng.syncClan({ id: "cb", name: "بيتا", leader: B, members: [B] });
  assert.equal(eng.finishWar(war, NOW + 1000, "time").cancelled, true);
  assert.equal(balances.size, 0);
});

test("B1: قبول تحدي عشيرة صارت شبحًا، وبدء حرب مجدولة لشبح، وهجوم أثناء شبح", () => {
  const { eng } = makeEngine();
  syncPair(eng);
  assert.equal(eng.challenge(A, "بيتا", { now: NOW }).ok, true);
  eng.syncClan({ id: "ca", name: "ألفا", leader: A, members: [] });
  const refused = eng.respondChallenge(B, true, { now: NOW + 1000 });
  assert.equal(refused.ok, false);
  assert.equal(Object.values(eng.s.challenges)[0].status, "cancelled");
  assert.equal(Object.keys(eng.s.wars).length, 0);

  const second = makeEngine();
  syncPair(second.eng);
  assert.equal(second.eng.challenge(A, "بيتا", { now: NOW, startsInMs: 3600000 }).ok, true);
  assert.equal(second.eng.respondChallenge(B, true, { now: NOW }).ok, true);
  second.eng.syncClan({ id: "cb", name: "بيتا", leader: B, members: [] });
  second.eng.sweep(NOW + 3600000);
  assert.equal(Object.values(second.eng.s.wars)[0].status, "cancelled");

  const third = makeEngine();
  syncPair(third.eng);
  third.eng.challenge(A, "بيتا", { now: NOW });
  third.eng.respondChallenge(B, true, { now: NOW });
  third.eng.syncClan({ id: "cb", name: "بيتا", leader: B, members: [] });
  assert.equal(third.eng.attack(A, "slash", { now: NOW + 1000 }).ok, false);
  assert.equal(Object.values(third.eng.s.wars)[0].status, "cancelled");
  assert.equal(third.balances.size, 0);
});

/* ---------- B2: طباعة غير ممولة ---------- */

test("B2: تعادل بلا هجوم/درع وعلاج فقط بلا نقاط ولا أحواض، وخاسر غائب بلا نقاط", () => {
  const { eng, balances } = makeEngine();
  syncPair(eng);
  const draw = manualWar(eng, {
    hpA: 1000, hpB: 1000,
    fighters: { [A]: fighter("ca", 0, 3), [B]: fighter("cb", 0, 2) }, // درع/علاج: attacks بلا ضرر
  });
  const drawResult = eng.finishWar(draw, NOW, "time");
  assert.equal(drawResult.payouts.length, 0);
  assert.equal(eng.s.clans.ca.seasonPoints, 0);
  assert.equal(eng.s.clans.cb.seasonPoints, 0);
  assert.equal(balances.size, 0);

  const second = makeEngine();
  syncPair(second.eng);
  const war = manualWar(second.eng, { fighters: { [A]: fighter("ca", 100) } }); // B غائب
  second.eng.finishWar(war, NOW, "time");
  assert.equal(second.eng.s.clans.ca.seasonPoints, 100);
  assert.equal(second.eng.s.clans.cb.seasonPoints, 0);
  assert.equal(second.balances.get(B) || 0, 0);

  const third = makeEngine();
  syncPair(third.eng);
  const realDraw = manualWar(third.eng, {
    hpA: 500, hpB: 500, fighters: { [A]: fighter("ca", 50), [B]: fighter("cb", 50) },
  });
  third.eng.finishWar(realDraw, NOW, "time");
  assert.equal(third.eng.s.clans.ca.seasonPoints, 50);
  assert.equal(third.eng.s.clans.cb.seasonPoints, 50);
  assert.equal(third.balances.get(A), LOSS_COOKIE_POOL);
  assert.equal(third.balances.get(B), LOSS_COOKIE_POOL);
});

test("B2: حرب متزامنة واحدة لكل عشيرة ضد أي خصم", () => {
  const { eng } = makeEngine();
  syncPair(eng);
  eng.syncClan({ id: "cc", name: "غاما", leader: C, members: [C] });
  assert.equal(eng.challenge(A, "بيتا", { now: NOW }).ok, true);
  assert.equal(eng.respondChallenge(B, true, { now: NOW }).ok, true);
  assert.equal(eng.challenge(A, "غاما", { now: NOW + 1000 }).ok, false);
  assert.equal(eng.challenge(C, "بيتا", { now: NOW + 1000 }).ok, false);
  assert.equal(eng.challenge(C, "ألفا", { now: NOW + 1000 }).ok, false);
});

test("B2: سقوف يومية للعشيرة واللاعب ونقاط الموسم عبر حروب متتالية", () => {
  const { eng, balances } = makeEngine();
  syncPair(eng);
  eng.syncClan({ id: "cc", name: "غاما", leader: C, members: [C] });
  eng.finishWar(manualWar(eng, { fighters: { [A]: fighter("ca", 100), [B]: fighter("cb", 10) } }), NOW, "time");
  assert.equal(balances.get(A), WIN_COOKIE_POOL);
  assert.equal(eng.s.clans.ca.seasonPoints, 100);
  // حرب ثانية في اليوم نفسه ضد خصم آخر: لا طباعة إضافية للفائز نفسه
  const second = eng.finishWar(
    manualWar(eng, { id: "w2", bId: "cc", fighters: { [A]: fighter("ca", 100), [C]: fighter("cc", 10) } }),
    NOW + 3600000, "time",
  );
  assert.equal(balances.get(A), WIN_COOKIE_POOL);
  assert.equal(eng.s.clans.ca.seasonPoints, 100);
  assert.equal(second.seasonPoints.ca, 0);
  assert.equal(balances.get(C), LOSS_COOKIE_POOL);
  assert.equal(eng.s.clans.cc.seasonPoints, 25);
});

/* ---------- B3/B6: هوية وعضوية وصيغة ---------- */

test("B3: عضوية واحدة عند المزامنة، ولا جمع من الحوضين بصيغتين موثقتين", () => {
  const { eng } = makeEngine();
  syncPair(eng, { aMembers: [A, A2] });
  eng.syncClan({ id: "cb", name: "بيتا", leader: B, members: [B, A] });
  assert.deepEqual(eng.s.clans.ca.members, [A2]);
  assert.equal(eng.clanOf(A).id, "cb");
  assert.equal(eng.isGhostClan(eng.s.clans.ca), true); // قائدها A لم يعد عضوًا

  const aliased = makeEngine({ identityAliases: { [LID_A]: A } });
  syncPair(aliased.eng);
  const war = manualWar(aliased.eng, {
    fighters: { [LID_A]: fighter("ca", 100), [A]: fighter("cb", 100), [B]: fighter("cb", 10) },
  });
  aliased.eng.finishWar(war, NOW, "time");
  assert.equal(aliased.balances.get(A), WIN_COOKIE_POOL); // حوض واحد فقط
  assert.equal(aliased.balances.get(LID_A) || 0, 0);
});

test("B3/B6: بلا مصدر موثّق لا تخمين lid/PN، وصيغة JID إلزامية", () => {
  const { eng } = makeEngine();
  eng.syncClan({ id: "ca", name: "ألفا", leader: A, members: [LID_A] });
  assert.equal(eng.isGhostClan(eng.s.clans.ca), true); // قائد PN وأعضاء lid = شبح حتى يوثَّق الربط
  const aliased = makeEngine({ identityAliases: { [LID_A]: A } });
  aliased.eng.syncClan({ id: "ca", name: "ألفا", leader: A, members: [LID_A] });
  assert.deepEqual(aliased.eng.s.clans.ca.members, [A]);
  assert.equal(aliased.eng.isGhostClan(aliased.eng.s.clans.ca), false);

  assert.equal(isValidJid(A), true);
  assert.equal(isValidJid(LID_A), true);
  assert.equal(isValidJid("evil"), false);
  assert.equal(isValidJid("leader-a@s.whatsapp.net"), false);
  assert.equal(eng.createClan("evil", "شريرة").ok, false);
  eng.syncClan({ id: "cg", name: "شبح", leader: GHOST, members: [] });
  assert.equal(eng.isGhostClan(eng.s.clans.cg), true);
});

/* ---------- B4: دفع مكرر عند الانهيار وفشل earn ---------- */

test("B4: إنهاء مرتين وانهيار بعد دفع جزئي يستأنف من السجل بلا تكرار", () => {
  let snapshot = null;
  let crashOnB = true;
  const first = makeEngine({
    persist: (s) => { snapshot = structuredClone(s); },
    earnHook: (j) => { if (j === B && crashOnB) { crashOnB = false; throw new Error("crash"); } return null; },
  });
  syncPair(first.eng);
  const war = manualWar(first.eng, { fighters: { [A]: fighter("ca", 100), [B]: fighter("cb", 10) } });
  const partial = first.eng.finishWar(war, NOW, "time");
  assert.equal(partial.settlementPending, true);
  assert.equal(first.balances.get(A), WIN_COOKIE_POOL);
  assert.equal(first.balances.get(B) || 0, 0);
  assert.ok(snapshot, "سجل الدفعات حُفظ قبل earn");

  // محاكاة إعادة تشغيل من آخر لقطة محفوظة، بنفس محفظة العملة
  const revived = new ClanWarsEngine({ state: snapshot, currency: first.currency, persist: () => {} });
  const revivedWar = revived.s.wars.w1;
  const done = revived.finishWar(revivedWar, NOW + 1000, "time");
  assert.equal(done.settlementPending, false);
  assert.equal(first.balances.get(A), WIN_COOKIE_POOL); // لا دفع مكرر
  assert.equal(first.balances.get(B), LOSS_COOKIE_POOL);
  revived.finishWar(revivedWar, NOW + 2000, "time");
  assert.equal(first.balances.get(A), WIN_COOKIE_POOL);
  assert.equal(first.balances.get(B), LOSS_COOKIE_POOL);
});

test("B4: فشل الحفظ قبل earn يوقف الدفع حتى ينجح الحفظ", () => {
  let persistFails = true;
  const { eng, balances } = makeEngine({
    persist: () => { if (persistFails) throw new Error("disk"); },
  });
  syncPair(eng);
  const war = manualWar(eng, { fighters: { [A]: fighter("ca", 100), [B]: fighter("cb", 10) } });
  const blocked = eng.finishWar(war, NOW, "time");
  assert.equal(blocked.settlementPending, true);
  assert.equal(balances.size, 0);
  persistFails = false;
  const done = eng.finishWar(war, NOW + 1000, "time");
  assert.equal(done.settlementPending, false);
  assert.equal(balances.get(A), WIN_COOKIE_POOL);
  assert.equal(balances.get(B), LOSS_COOKIE_POOL);
});

test("B4/ملاحظة: فشل earn يعيد توزيع الحصة، وبلا بديل يُسجَّل غير مدفوع", () => {
  const { eng, balances } = makeEngine({
    earnHook: (j) => (j === A ? { ok: false, error: "مرفوض" } : null),
  });
  syncPair(eng, { aMembers: [A, A2] });
  const war = manualWar(eng, { fighters: { [A]: fighter("ca", 100), [A2]: fighter("ca", 90), [B]: fighter("cb", 10) } });
  const result = eng.finishWar(war, NOW, "time");
  assert.equal(balances.get(A) || 0, 0);
  assert.equal(balances.get(A2), WIN_COOKIE_POOL); // 600 + حصة A المعاد توزيعها
  assert.equal(balances.get(B), LOSS_COOKIE_POOL);
  assert.equal(war.settlement.unpaid.length, 0);
  assert.equal(result.payouts.reduce((a, p) => a + p.amount, 0), WIN_COOKIE_POOL + LOSS_COOKIE_POOL);

  const solo = makeEngine({ earnHook: (j) => (j === A ? { ok: false, error: "مرفوض" } : null) });
  syncPair(solo.eng);
  const soloWar = manualWar(solo.eng, { fighters: { [A]: fighter("ca", 100), [B]: fighter("cb", 10) } });
  solo.eng.finishWar(soloWar, NOW, "time");
  assert.equal(solo.balances.get(A) || 0, 0);
  assert.equal(soloWar.settlement.unpaid.length, 1);
  assert.equal(soloWar.settlement.unpaid[0].amount, WIN_COOKIE_POOL);
});

/* ---------- B5/B6: موسم وElo ---------- */

test("B5: شبح لا يستهلك خانة جائزة، والفائض فوق سقف الخزنة يُرحَّل", () => {
  const { eng } = makeEngine();
  syncPair(eng);
  eng.syncClan({ id: "cc", name: "غاما", leader: C, members: [C] });
  eng.syncClan({ id: "cd", name: "دلتا", leader: D, members: [D] });
  eng.syncClan({ id: "cg", name: "شبح", leader: GHOST, members: [] });
  eng.s.clans.cg.seasonPoints = 999;
  eng.s.clans.ca.seasonPoints = 100;
  eng.s.clans.cc.seasonPoints = 90;
  eng.s.clans.cd.seasonPoints = 80;
  eng.s.clans.ca.treasury = eng.treasuryCap(eng.s.clans.ca) - 1000;
  eng.s.season = { id: "2026-11", startedAt: NOW - 86400000 };
  assert.ok(!eng.leaderboard(10).some((e) => e.id === "cg"));
  eng.rollSeason(NOW);
  assert.equal(eng.s.clans.ca.treasury, eng.treasuryCap(eng.s.clans.ca)); // دُفع 1000 فقط
  assert.equal(eng.s.clans.ca.prizeCredit, 4000); // الفائض مرحَّل لا ضائع
  assert.equal(eng.s.clans.cc.treasury, 3000);
  assert.equal(eng.s.clans.cd.treasury, 1500); // الرابع أخذ خانة الشبح
  assert.equal(eng.s.clans.cg.treasury, 0);
  const archive = eng.s.seasonsArchive.at(-1);
  assert.equal(archive.top[0].prizeOverflow, 4000);
  // الموسم التالي: الرصيد المرحَّل يُطبَّق بقدر السعة
  eng.s.clans.ca.treasury -= 2500;
  eng.rollSeason(Date.UTC(2027, 0, 1, 12));
  assert.equal(eng.s.clans.ca.prizeCredit, 1500);
});

test("ملاحظة Elo: عند أرضية 100 لا يمنح الفائز delta كاملًا", () => {
  const { eng } = makeEngine();
  syncPair(eng);
  eng.s.clans.cb.rating = 100;
  const war = manualWar(eng, { fighters: { [A]: fighter("ca", 100), [B]: fighter("cb", 10) } });
  const result = eng.finishWar(war, NOW, "time");
  assert.equal(result.ratingDelta, 0);
  assert.equal(eng.s.clans.ca.rating, 1000);
  assert.equal(eng.s.clans.cb.rating, 100);
});

/* ---------- core/clanWars.js ---------- */

const CORE_NOW = Date.UTC(2026, 11, 1, 12);
async function setupCore() {
  global.db = {};
  await createClan("leader-a@s.whatsapp.net", "عشيرة الصقر", { isOwner: true, now: CORE_NOW });
  await createClan("leader-b@s.whatsapp.net", "عشيرة الذئب", { isOwner: true, now: CORE_NOW });
  const a = ensureUserRecord("leader-a@s.whatsapp.net");
  const b = ensureUserRecord("leader-b@s.whatsapp.net");
  a.xp = 500; a.level = 5;
  b.xp = 100; b.level = 1;
  const clanOf = (name) => Object.values(global.db.clans).find((c) => c.name === name);
  return { clanA: clanOf("عشيرة الصقر"), clanB: clanOf("عشيرة الذئب") };
}
const balanceOf = (j) => Number(global.db.users[j]?.mon ?? global.db.users[j]?.cookies ?? 0);

test("core B1/B6: شبح (بلا أعضاء أو قائد ليس عضوًا) لا يُتحدى وقبوله يلغي بلا نقاط", async () => {
  const { clanA, clanB } = await setupCore();
  assert.equal(coreIsGhostClan({ leader: "x@s.whatsapp.net", members: ["y@s.whatsapp.net"] }), true);
  const pointsA = clanA.points, pointsB = clanB.points;
  clanB.members = [];
  assert.equal((await challengeClan("leader-a@s.whatsapp.net", "عشيرة الذئب", { now: CORE_NOW })).ok, false);
  clanB.members = ["leader-b@s.whatsapp.net"];
  assert.equal((await challengeClan("leader-a@s.whatsapp.net", "عشيرة الذئب", { now: CORE_NOW })).ok, true);
  clanB.members = []; // صارت شبحًا بعد الإعلان
  const refused = await acceptClanChallenge("leader-b@s.whatsapp.net", { now: CORE_NOW + 1000 });
  assert.equal(refused.ok, false);
  assert.equal(Object.values(global.db.clanChallenges)[0].status, "cancelled");
  assert.equal(clanA.points, pointsA);
  assert.equal(clanB.points, pointsB);
  assert.equal(balanceOf("leader-a@s.whatsapp.net"), 0);
});

test("core B6: تساوي القوة تعادل بلا نقاط، و0-0 بلا منح", async () => {
  const { clanA, clanB } = await setupCore();
  const b = ensureUserRecord("leader-b@s.whatsapp.net");
  b.xp = 500; b.level = 5; // قوة متساوية تمامًا
  const pointsA = clanA.points, pointsB = clanB.points;
  await challengeClan("leader-a@s.whatsapp.net", "عشيرة الذئب", { now: CORE_NOW });
  const res = await acceptClanChallenge("leader-b@s.whatsapp.net", { now: CORE_NOW + 1000 });
  assert.equal(res.ok, true);
  assert.equal(res.draw, true);
  assert.equal(res.winner, null);
  assert.equal(clanA.points, pointsA);
  assert.equal(clanB.points, pointsB);
  assert.equal(balanceOf("leader-a@s.whatsapp.net"), 20);
  assert.equal(balanceOf("leader-b@s.whatsapp.net"), 20);

  const zero = await setupCore();
  zero.clanA.points = 0; zero.clanB.points = 0;
  for (const j of ["leader-a@s.whatsapp.net", "leader-b@s.whatsapp.net"]) {
    const u = ensureUserRecord(j); u.xp = 0; u.level = 0;
  }
  await challengeClan("leader-a@s.whatsapp.net", "عشيرة الذئب", { now: CORE_NOW });
  const zeroRes = await acceptClanChallenge("leader-b@s.whatsapp.net", { now: CORE_NOW + 1000 });
  assert.equal(zeroRes.draw, true);
  assert.equal(balanceOf("leader-a@s.whatsapp.net"), 0);
  assert.equal(balanceOf("leader-b@s.whatsapp.net"), 0);
});

test("core B2: سقف يومي للنقاط والمون عبر خصوم مختلفين وحد تحديات معلّقة", async () => {
  const { clanA } = await setupCore();
  await createClan("leader-c@s.whatsapp.net", "عشيرة النسر", { isOwner: true, now: CORE_NOW });
  const pointsA = clanA.points;
  await challengeClan("leader-a@s.whatsapp.net", "عشيرة الذئب", { now: CORE_NOW });
  const first = await acceptClanChallenge("leader-b@s.whatsapp.net", { now: CORE_NOW + 1000 });
  assert.equal(first.winner.name, "عشيرة الصقر");
  assert.equal(clanA.points, pointsA + 40);
  assert.equal(balanceOf("leader-a@s.whatsapp.net"), 150);
  // قبول ثانٍ في اليوم نفسه ضد خصم آخر: لا نقاط ولا مون إضافي للفائز
  await challengeClan("leader-a@s.whatsapp.net", "عشيرة النسر", { now: CORE_NOW + 2000 });
  const second = await acceptClanChallenge("leader-c@s.whatsapp.net", { now: CORE_NOW + 3000 });
  assert.equal(second.ok, true);
  assert.equal(second.points.from, 0);
  assert.equal(clanA.points, pointsA + 40);
  assert.equal(balanceOf("leader-a@s.whatsapp.net"), 150);
  // إعادة القبول لا تكرر شيئًا (الحالة resolved قبل المنح)
  assert.equal((await acceptClanChallenge("leader-c@s.whatsapp.net", { now: CORE_NOW + 4000 })).ok, false);
  assert.equal(balanceOf("leader-a@s.whatsapp.net"), 150);

  const pending = await setupCore();
  void pending;
  for (const [leader, name] of [["leader-c@s.whatsapp.net", "عشيرة النسر"], ["leader-d@s.whatsapp.net", "عشيرة الفهد"], ["leader-e@s.whatsapp.net", "عشيرة الأسد"], ["leader-f@s.whatsapp.net", "عشيرة النمر"]]) {
    await createClan(leader, name, { isOwner: true, now: CORE_NOW });
  }
  assert.equal((await challengeClan("leader-a@s.whatsapp.net", "عشيرة الذئب", { now: CORE_NOW })).ok, true);
  assert.equal((await challengeClan("leader-a@s.whatsapp.net", "عشيرة النسر", { now: CORE_NOW })).ok, true);
  assert.equal((await challengeClan("leader-a@s.whatsapp.net", "عشيرة الفهد", { now: CORE_NOW })).ok, true);
  assert.equal((await challengeClan("leader-a@s.whatsapp.net", "عشيرة الأسد", { now: CORE_NOW })).ok, false);
});

test("core B3: عضوية مزدوجة تلغي، وفاعل غادر يحل محله القائد العضو فقط", async () => {
  const { clanA, clanB } = await setupCore();
  const pointsA = clanA.points;
  await challengeClan("leader-a@s.whatsapp.net", "عشيرة الذئب", { now: CORE_NOW });
  clanB.members.push("leader-a@s.whatsapp.net"); // عضوية مزدوجة
  const refused = await acceptClanChallenge("leader-b@s.whatsapp.net", { now: CORE_NOW + 1000 });
  assert.equal(refused.ok, false);
  assert.equal(clanA.points, pointsA);
  assert.equal(balanceOf("leader-a@s.whatsapp.net"), 0);

  const second = await setupCore();
  const member = ensureUserRecord("member-a@s.whatsapp.net");
  member.samurai.clanId = second.clanA.id;
  second.clanA.members.push("member-a@s.whatsapp.net");
  await challengeClan("member-a@s.whatsapp.net", "عشيرة الذئب", { now: CORE_NOW });
  second.clanA.members = second.clanA.members.filter((j) => j !== "member-a@s.whatsapp.net");
  const res = await acceptClanChallenge("leader-b@s.whatsapp.net", { now: CORE_NOW + 1000 });
  assert.equal(res.ok, true);
  assert.equal(balanceOf("member-a@s.whatsapp.net"), 0); // غادر: لا يجمع
  assert.equal(balanceOf("leader-a@s.whatsapp.net"), 150); // القائد العضو بديلًا، لا عضو عشوائي
});
