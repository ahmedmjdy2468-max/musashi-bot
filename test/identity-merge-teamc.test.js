/** إعادة بناء #92 نظيفة: إثبات موثّق فقط، لا تخمين، لا فقد/مضاعفة. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { normalizeJid, collectMessageSenderAliases, preferredUserJid, identitiesMatch, verifiedAliasPair } from "../core/identity.js";
import { resolveCanonicalJid, recordVerifiedAlias, mergeVerifiedIdentity, strictStoredInt } from "../lib/bank/identityMerge.js";

const PN = "966500000001@s.whatsapp.net";
const LID = "123456789012345@lid";
const proof = { canonicalJid: PN, aliasJid: LID, source: "message.key.participantAlt" };
const NOW = Date.UTC(2026, 11, 27, 12);
function dbFixture() {
  return {
    users: {
      [PN]: { mon: 100, cookies: 5, xp: 10, level: 3, title: "أ", samurai: { clanId: "c1", transferDay: "2026-12-27", transferredToday: 40 } },
      [LID]: { mon: 50, xp: 7, level: 2, pet: "قط", title: "ب", samurai: { transferDay: "2026-12-27", transferredToday: 60 } },
    },
    bank: {
      accounts: {
        [PN]: { bankId: "MUS-AAAA-1111", number: "MUS-AAAA-1111", balance: 200, savings: 300, savingsSince: NOW - 86400000,
          vault: { amount: 10, lockedUntil: NOW + 1000, lockedAt: NOW - 5000, days: 1 },
          daily: { day: "2026-12-27", deposit: 10, withdraw: 1, transferOut: 40, ops: [1] },
          certBuyDaily: { day: "2026-12-27", total: 1000 },
          credit: { score: 80, taken: 1, repaid: 1, late: 0, lastRepaidAt: NOW - 1000 },
          log: [{ at: 2, amount: 1 }], idem: { a: { ok: true } }, createdAt: NOW - 9000 },
        [LID]: { bankId: "MUS-BBBB-2222", number: "MUS-BBBB-2222", balance: 70, savings: 30, savingsSince: NOW - 999999,
          vault: { amount: 5, lockedUntil: NOW + 5000, lockedAt: NOW - 4000, days: 2 },
          daily: { day: "2026-12-7", deposit: 99, withdraw: 9, transferOut: 60, ops: [2] },
          certBuyDaily: { day: "2026-12-27", total: 2000 },
          credit: { score: 60, taken: 2, repaid: 1, late: 1, lastRepaidAt: NOW - 500 },
          log: [{ at: 1, amount: 2 }], idem: { b: { ok: true } }, createdAt: NOW - 8000 },
      },
      byId: { "MUS-AAAA-1111": PN, "MUS-BBBB-2222": LID },
      loans: { [PN]: [{ id: "L1", principal: 100, total: 110, paid: 10, status: "active" }],
               [LID]: [{ id: "L1", principal: 50, total: 55, paid: 5, status: "active" }] },
      certificates: { [PN]: [{ id: "C1", principal: 1000 }], [LID]: [{ id: "C1", principal: 500 }] },
      insurance: { [PN]: { until: NOW + 100, claims: 1, startedAt: NOW - 100 },
                   [LID]: { until: NOW + 200, claims: 2, startedAt: NOW - 50 } },
      scheduled: { [LID]: [{ id: "S1", amount: 10 }] },
    },
    transactions: { [PN]: [{ id: "t2" }], [LID]: [{ id: "t1" }] },
    gameStats: { [LID]: { wins: 3 } }, gameDaily: {}, bossRaids: { cooldowns: { [PN]: 10, [LID]: 99 } },
    identityAliases: {}, identityMerges: {},
    createBackup: () => "/tmp/backup.json", flushSync: () => true, touch: () => {},
  };
}

test("identity: device strip, strict types, no weak numeric", () => {
  assert.equal(normalizeJid("9665:45@S.WHATSAPP.NET"), "9665@s.whatsapp.net");
  assert.equal(identitiesMatch(["966500000001@lid"], [PN]), false);
  assert.equal(preferredUserJid([PN, "966500000002@s.whatsapp.net"]), null);
  const aliases = collectMessageSenderAliases({ sender: PN, key: { remoteJid: LID, remoteJidAlt: PN } });
  assert.deepEqual(new Set(aliases), new Set([PN, LID]));
  const group = collectMessageSenderAliases({ key: { remoteJid: "123@g.us", remoteJidAlt: PN, participant: LID, participantAlt: PN } });
  assert.ok(!group.includes("123@g.us"));
  assert.deepEqual(verifiedAliasPair({ key: { participant: LID, participantAlt: PN } }), proof);
  assert.equal(verifiedAliasPair({ key: { participant: LID } }), null);
  assert.equal(verifiedAliasPair({ key: { participant: LID, participantAlt: PN, participantPn: "966500000009@s.whatsapp.net" } }), null);
});

test("record/resolve: verified only, conflict never overwrites", () => {
  const db = dbFixture();
  assert.equal(recordVerifiedAlias(db, { key: { participant: LID } }).ok, false);
  assert.equal(recordVerifiedAlias(db, { key: { participant: LID, participantAlt: PN } }, { now: NOW }).ok, true);
  assert.equal(resolveCanonicalJid(db, LID), PN);
  assert.equal(recordVerifiedAlias(db, { key: { participant: LID, participantAlt: "966500000009@s.whatsapp.net" } }).ok, false);
  assert.equal(resolveCanonicalJid(db, LID), PN);
  db.identityAliases["999999999999@lid"] = { canonicalJid: "123@g.us" };
  assert.equal(resolveCanonicalJid(db, "999999999999@lid"), "999999999999@lid"); // poisoned map rejected
});

test("merge: sums everything, stricter limits, retired Bank ID, archive conflicts", () => {
  const db = dbFixture();
  const dry = mergeVerifiedIdentity(db, { canonicalJid: PN, aliasJid: LID, proof, dryRun: true, now: NOW });
  assert.equal(dry.ok, true); assert.equal(dry.after.wallet, 155); assert.ok(db.users[LID]); // dryRun untouched
  const res = mergeVerifiedIdentity(db, { canonicalJid: PN, aliasJid: LID, proof, now: NOW, actor: "test" });
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.equal(db.users[PN].mon, 155); assert.equal(db.users[PN].xp, 17); assert.equal(db.users[PN].pet, "قط");
  assert.equal(db.users[PN].identityMergeArchive["user.title"], "ب");
  assert.equal(db.users[PN].samurai.transferredToday, 100);
  assert.equal(db.users[LID], undefined);
  const acc = db.bank.accounts[PN];
  assert.equal(acc.balance, 270); assert.equal(acc.savings, 330); assert.equal(acc.savingsSince, NOW);
  assert.equal(acc.vault.amount, 15); assert.equal(acc.vault.lockedUntil, NOW + 5000);
  assert.equal(acc.daily.day, "2026-12-27"); assert.equal(acc.daily.transferOut, 40); // alias day older: not summed, canonical day kept
  assert.equal(acc.certBuyDaily.total, 3000); assert.equal(acc.credit.score, 60); assert.equal(acc.credit.late, 1);
  assert.equal(acc.log.length, 2); assert.deepEqual(Object.keys(acc.idem).sort(), ["a", "b"]);
  assert.equal(db.bank.loans[PN].length, 2); assert.equal(db.bank.loans[PN][1].id, "L1-lid");
  assert.equal(db.bank.certificates[PN].length, 2); assert.equal(db.bank.scheduled[PN].length, 1);
  assert.equal(db.bank.insurance[PN].claims, 3); assert.equal(db.bank.insurance[PN].until, NOW + 200);
  assert.equal(db.bank.byId["MUS-BBBB-2222"], PN); assert.deepEqual(res.retiredBankIds, ["MUS-BBBB-2222"]);
  assert.equal(db.transactions[PN].length, 2); assert.equal(db.gameStats[PN].wins, 3);
  assert.equal(db.bossRaids.cooldowns[PN], 99);
  assert.equal(res.after.loanRemaining, 150); assert.equal(res.after.certPrincipal, 1500);
  assert.ok(db.identityMerges[LID]); assert.equal(resolveCanonicalJid(db, LID), PN);
  assert.equal(mergeVerifiedIdentity(db, { canonicalJid: PN, aliasJid: LID, proof, now: NOW }).alreadyMerged, true);
});

test("merge: same-day daily summed with unpadded day normalized", () => {
  const db = dbFixture();
  db.bank.accounts[LID].daily = { day: "2026-12-27", deposit: 5, withdraw: 2, transferOut: 60, ops: [] };
  const res = mergeVerifiedIdentity(db, { canonicalJid: PN, aliasJid: LID, proof, now: NOW });
  assert.equal(res.ok, true);
  assert.equal(db.bank.accounts[PN].daily.transferOut, 100);
  assert.equal(db.bank.accounts[PN].daily.deposit, 15);
});

test("merge rejects: no proof, wrong direction, corrupt/negative/weak numeric", () => {
  for (const [setup, call] of [
    [() => {}, (db) => mergeVerifiedIdentity(db, { canonicalJid: PN, aliasJid: LID, now: NOW })],
    [() => {}, (db) => mergeVerifiedIdentity(db, { canonicalJid: LID, aliasJid: PN, proof, now: NOW })],
    [(db) => { db.users[LID].mon = [100]; }, (db) => mergeVerifiedIdentity(db, { canonicalJid: PN, aliasJid: LID, proof, now: NOW })],
    [(db) => { db.bank.accounts[LID].balance = -5; }, (db) => mergeVerifiedIdentity(db, { canonicalJid: PN, aliasJid: LID, proof, now: NOW })],
    [(db) => { db.users[PN].mon = "1e3"; }, (db) => mergeVerifiedIdentity(db, { canonicalJid: PN, aliasJid: LID, proof, now: NOW })],
    [(db) => { db.users[PN].loan = { debt: 10 }; db.users[LID].loan = { debt: 5 }; },
      (db) => mergeVerifiedIdentity(db, { canonicalJid: PN, aliasJid: LID, proof, now: NOW })],
  ]) {
    const db = dbFixture(); setup(db);
    const before = JSON.stringify(db.users);
    assert.equal(call(db).ok, false);
    assert.equal(JSON.stringify(db.users), before);
  }
  assert.equal(strictStoredInt(true), null); assert.equal(strictStoredInt("0x10"), null);
  assert.equal(strictStoredInt(1.5), null); assert.equal(strictStoredInt("42"), 42);
});

test("merge rollback: flush failure restores everything incl alias map", () => {
  const db = dbFixture(); db.flushSync = () => false;
  const res = mergeVerifiedIdentity(db, { canonicalJid: PN, aliasJid: LID, proof, now: NOW });
  assert.equal(res.ok, false); assert.ok(db.users[LID]); assert.equal(db.users[PN].mon, 100);
  assert.deepEqual(db.identityAliases, {}); assert.equal(db.bank.byId["MUS-BBBB-2222"], LID);
  const db2 = dbFixture(); db2.createBackup = () => null;
  assert.equal(mergeVerifiedIdentity(db2, { canonicalJid: PN, aliasJid: LID, proof, now: NOW }).ok, false);
  assert.ok(db2.users[LID]);
});

test("wiring: bank_ops canonical actor/target, UltraDB fields, run-tests", () => {
  const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
  const ops = read("modules/bank/bank_ops.js");
  assert.match(ops, /recordVerifiedAlias\(db, m\)/);
  assert.match(ops, /resolveCanonicalJid\(db, m\.sender\)/);
  assert.match(ops, /target\.jid = resolveCanonicalJid/);
  assert.ok(!ops.includes("bank:${m.sender}"));
  assert.match(read("core/UltraDB.js"), /'identityAliases', 'identityMerges'/);
  assert.match(read("scripts/run-tests.js"), /identity-merge-teamc/);
  assert.match(read("scripts/run-tests.js"), /casino-mines-economy-teamc/);
  assert.match(read("scripts/run-tests.js"), /clan-rewards-teamc/);
});
