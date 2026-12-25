import test from "node:test";
import assert from "node:assert/strict";
import { mergeBankIdentities, resolveCanonicalJid } from "../lib/bank/identityMerge.js";

const PN = "96890000000@s.whatsapp.net";
const LID = "123456789012345@lid";
const PN2 = "96891111111@s.whatsapp.net";

function makeDb() {
  return {
    users: {
      [PN]: { mon: 1000, cookies: 200, xp: 500, level: 3, inventory: { sword: 1 } },
      [LID]: { mon: 700, xp: 300, level: 5, inventory: { sword: 2, shield: 1 }, nickname: "ساموراي" },
    },
    bank: {
      accounts: {
        [PN]: { balance: 4000, savings: 1000, bankId: "MUS-AAAA-BBBB", vault: { amount: 500, lockedUntil: 100, lockedAt: 10 }, log: [{ at: 2, type: "deposit", amount: 1 }], daily: { day: "2026-12-26", deposit: 100, withdraw: 0, transferOut: 50, ops: [1] }, credit: { score: 10, taken: 1, repaid: 1, late: 0 } },
        [LID]: { balance: 2500, savings: 800, bankId: "MUS-CCCC-DDDD", vault: { amount: 300, lockedUntil: 200, lockedAt: 20 }, log: [{ at: 1, type: "deposit", amount: 2 }], daily: { day: "2026-12-26", deposit: 50, withdraw: 20, transferOut: 70, ops: [2] }, credit: { score: 20, taken: 2, repaid: 1, late: 1 } },
      },
      loans: {
        [PN]: [{ id: "l1", total: 1000, paid: 400, status: "active" }],
        [LID]: [{ id: "l2", total: 2000, paid: 500, status: "active" }],
      },
      stats: { transfers: 0, transferred: 0 },
    },
    transactions: { [PN]: [{ at: 2, amount: 1 }], [LID]: [{ at: 1, amount: 2 }] },
  };
}

test("دمج حسابين بجمع آمن: لا فقد في أي مكوّن والقروض تنتقل", () => {
  const db = makeDb();
  const res = mergeBankIdentities(db, { canonicalJid: PN, aliasJid: LID, now: 999 });
  assert.equal(res.ok, true);
  assert.deepEqual(
    { wallet: res.after.wallet, bank: res.after.bank, savings: res.after.savings, vault: res.after.vault, loans: res.after.loans, xp: res.after.xp },
    { wallet: 1900, bank: 6500, savings: 1800, vault: 800, loans: 2100, xp: 800 },
  );
  assert.equal(db.users[PN].mon, 1900);
  assert.equal(db.users[PN].cookies, undefined);
  assert.equal(db.users[PN].level, 5);
  assert.deepEqual(db.users[PN].inventory, { sword: 3, shield: 1 });
  assert.equal(db.users[PN].nickname, "ساموراي");
  assert.equal(db.bank.accounts[PN].bankId, "MUS-AAAA-BBBB");
  assert.deepEqual(db.bank.accounts[PN].retiredBankIds, ["MUS-CCCC-DDDD"]);
  assert.equal(db.bank.accounts[PN].daily.transferOut, 120);
  assert.equal(db.bank.loans[PN].length, 2);
  assert.equal(db.users[LID], undefined);
  assert.equal(db.bank.accounts[LID], undefined);
  assert.equal(resolveCanonicalJid(db, LID), PN);
});

test("dryRun بلا تعديل، وإعادة الدمج آمنة، والدمج لأساسي آخر مرفوض", () => {
  const db = makeDb();
  const snapshot = JSON.stringify(db);
  const dry = mergeBankIdentities(db, { canonicalJid: PN, aliasJid: LID, dryRun: true });
  assert.equal(dry.ok, true);
  assert.equal(JSON.stringify(db), snapshot);
  assert.equal(mergeBankIdentities(db, { canonicalJid: PN, aliasJid: LID }).ok, true);
  assert.equal(mergeBankIdentities(db, { canonicalJid: PN, aliasJid: LID }).alreadyMerged, true);
  assert.equal(mergeBankIdentities(db, { canonicalJid: PN2, aliasJid: LID }).ok, false);
});

test("اتجاهات خاطئة مرفوضة ولا حساب بديل = لا دمج", () => {
  const db = makeDb();
  assert.equal(mergeBankIdentities(db, { canonicalJid: LID, aliasJid: PN }).ok, false);
  assert.equal(mergeBankIdentities(db, { canonicalJid: PN, aliasJid: PN2 }).ok, false);
  assert.equal(mergeBankIdentities(db, { canonicalJid: PN, aliasJid: "999999999@lid" }).ok, false);
  assert.ok(db.users[LID]);
});
