import test from "node:test";
import assert from "node:assert/strict";
import { ClanWarsEngine, emptyState, WIN_COOKIE_POOL, LOSS_COOKIE_POOL } from "../lib/clanwars/engine.js";

const A = "111@s.whatsapp.net";
const B = "222@s.whatsapp.net";
const GHOST = "999@s.whatsapp.net";

function makeEngine() {
  const balances = new Map();
  const currency = {
    getBalance: (jid) => balances.get(jid) || 0,
    spend: (jid, amount) => {
      if ((balances.get(jid) || 0) < amount) return { ok: false, error: "رصيد" };
      balances.set(jid, balances.get(jid) - amount);
      return { ok: true, balance: balances.get(jid) };
    },
    earn: (jid, amount) => {
      balances.set(jid, (balances.get(jid) || 0) + amount);
      return { ok: true, balance: balances.get(jid) };
    },
  };
  return { eng: new ClanWarsEngine({ state: emptyState(), currency }), balances };
}

function warBetween(eng, { aMembers = [A], bMembers = [B], fighters = {} } = {}) {
  eng.syncClan({ id: "ca", name: "ألفا", leader: aMembers[0] || A, members: aMembers });
  eng.syncClan({ id: "cb", name: "بيتا", leader: bMembers[0] || B, members: bMembers });
  const now = Date.now();
  eng.s.wars.w1 = {
    id: "w1", aId: "ca", bId: "cb", status: "active", startsAt: now, endsAt: now + 3600000,
    hp: { ca: 1000, cb: 10 }, maxHp: { ca: 1000, cb: 1000 }, shieldUntil: {}, fighters, round: 1, events: [],
  };
  return eng.s.wars.w1;
}

test("مقاتل شبح لا يُدفع له والمجموع لا يتجاوز الحوض", () => {
  const { eng, balances } = makeEngine();
  const war = warBetween(eng, {
    fighters: {
      [A]: { clanId: "ca", attacks: 3, damage: 100, energy: 50, cooldowns: {} },
      [GHOST]: { clanId: "ca", attacks: 9, damage: 900, energy: 50, cooldowns: {} },
      [B]: { clanId: "cb", attacks: 1, damage: 10, energy: 50, cooldowns: {} },
    },
  });
  const result = eng.finishWar(war, Date.now(), "time");
  assert.equal(balances.get(GHOST) || 0, 0);
  assert.equal(balances.get(A), WIN_COOKIE_POOL);
  assert.equal(balances.get(B), LOSS_COOKIE_POOL);
  assert.ok(result.payouts.reduce((sum, p) => sum + p.amount, 0) <= WIN_COOKIE_POOL + LOSS_COOKIE_POOL);
});

test("عشيرة شبح لا تُتحدى ولا تُكافأ، والغنيمة لا تتجاوز سعة الخزنة", () => {
  const { eng } = makeEngine();
  eng.syncClan({ id: "ca", name: "ألفا", leader: A, members: [A] });
  eng.syncClan({ id: "cg", name: "شبح", leader: GHOST, members: [] });
  assert.equal(eng.isGhostClan(eng.s.clans.cg), true);
  assert.equal(eng.challenge(A, "شبح").ok, false);

  const war = warBetween(eng, { fighters: { [A]: { clanId: "ca", attacks: 1, damage: 1, energy: 1, cooldowns: {} } } });
  eng.s.clans.ca.treasury = eng.treasuryCap(eng.s.clans.ca) - 10;
  eng.s.clans.cb.treasury = 100000;
  const result = eng.finishWar(war, Date.now(), "time");
  assert.equal(result.loot, 10);
  assert.equal(eng.s.clans.cb.treasury, 99990);
});
