import test from "node:test";
import assert from "node:assert/strict";
import {
  adoptVerifiedIdentity,
  canonicalWalletJid,
  mergeVerifiedWallets,
} from "../core/walletIdentity.js";

const PN = "967700000001@s.whatsapp.net";
const LID = "123456789012345@lid";

function resetDb() {
  global.db = {
    users: {},
    bank: { accounts: {}, loans: {}, byId: {} },
    identityAliases: {},
    identityMerges: [],
  };
}

test("wallet identity: merge only verified LID to phone, never bare-number guess", () => {
  resetDb();
  global.db.users[PN] = { mon: 10, xp: 3 };
  global.db.users[LID] = { mon: 7, xp: 2 };
  global.db.bank.accounts[PN] = { balance: 4, savings: 1, vault: { amount: 2, lockedUntil: 0 } };
  global.db.bank.accounts[LID] = { balance: 6, savings: 3, vault: { amount: 5, lockedUntil: 9 } };
  const bad = mergeVerifiedWallets(LID, PN);
  assert.equal(bad.ok, false);
  const ok = mergeVerifiedWallets(PN, LID);
  assert.equal(ok.ok, true);
  assert.equal(global.db.users[PN].mon, 17);
  assert.equal(global.db.users[PN].xp, 5);
  assert.equal(global.db.users[LID], undefined);
  assert.equal(global.db.bank.accounts[PN].balance, 10);
  assert.equal(global.db.bank.accounts[PN].savings, 4);
  assert.equal(global.db.bank.accounts[PN].vault.amount, 7);
  assert.equal(canonicalWalletJid(LID), PN);
});

test("wallet identity: same message with LID+PN adopts phone wallet", () => {
  resetDb();
  global.db.users[LID] = { mon: 9, xp: 1 };
  const message = {
    sender: LID,
    key: { participant: LID, participantPn: PN },
  };
  const result = adoptVerifiedIdentity(message);
  assert.equal(result.ok, true);
  assert.equal(message.sender, PN);
  assert.equal(global.db.users[PN].mon, 9);
  assert.equal(canonicalWalletJid(LID), PN);
});

test("wallet identity: merge keeps inventory, certificates and insurance", () => {
  resetDb();
  global.db.users[PN] = { mon: 4, xp: 1, inventory: { potion: 2 } };
  global.db.users[LID] = { mon: 3, xp: 1, inventory: { potion: 1, shield: 2 } };
  global.db.bank.certificates = { [PN]: [{ id: "c1" }], [LID]: [{ id: "c2" }] };
  global.db.bank.insurance = { [LID]: { until: 50, claims: 1 } };
  global.db.bank.scheduled = { [LID]: [{ id: "s1" }] };
  const ok = mergeVerifiedWallets(PN, LID);
  assert.equal(ok.ok, true);
  assert.equal(global.db.users[PN].inventory.potion, 3);
  assert.equal(global.db.users[PN].inventory.shield, 2);
  assert.equal(global.db.bank.certificates[PN].length, 2);
  assert.equal(global.db.bank.certificates[LID], undefined);
  assert.equal(global.db.bank.insurance[PN].until, 50);
  assert.equal(global.db.bank.scheduled[PN][0].id, "s1");
});

test("wallet identity: LID-only message does not invent a phone mapping", () => {
  resetDb();
  const message = { sender: LID, key: { participant: LID } };
  const result = adoptVerifiedIdentity(message);
  assert.equal(result.adopted, false);
  assert.equal(global.db.identityAliases[LID], undefined);
  assert.equal(message.sender, LID);
});
