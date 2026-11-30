/**
 * 🏦 MUSASHI BOT · test/bank-dev-panel.test.js
 * لوحة تحكم المطور للبنك:
 * - قاعدة فارغة → أصفار بلا انهيار.
 * - إحصاءات صحيحة: أرصدة، ودائع، محافظ، أهداف، شهادات، تأمين، حوالات مجدولة، قروض.
 * - كبار المودعين مرتبون والأرقام JID مُقنّعة (بلا هاتف كامل).
 * - أحدث العمليات مرتبة زمنياً.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { collectBankDevStats, resetBankDevPanelForTests } from "../core/bankDevPanel.js";

const NOW = 1_700_000_010_000;

test("BD1) قاعدة فارغة → أصفار بلا انهيار", () => {
  global.db = { users: {}, bank: { accounts: {}, stats: { transfers: 0, transferred: 0 } }, touch: () => {} };
  const s = collectBankDevStats({ now: NOW });
  assert.equal(s.ok !== false, true);
  assert.equal(s.accountsCount, 0);
  assert.equal(s.totals.assets, 0);
  assert.deepEqual(s.topHolders, []);
  assert.deepEqual(s.recentOps, []);
});

test("BD2) إحصاءات مجمّعة صحيحة من UltraDB الحقيقية", () => {
  global.db = {
    users: {
      "966500000001@s.whatsapp.net": { cookies: 1000 },
      "966500000002@s.whatsapp.net": { cookies: 2000 },
    },
    bank: {
      accounts: {
        "966500000001@s.whatsapp.net": {
          balance: 5000, savings: 1500, createdAt: NOW - 1000,
          goals: [
            { id: "g1", name: "سيف", target: 4000, saved: 4000, completedAt: NOW - 5 },
            { id: "g2", name: "درع", target: 2000, saved: 500, completedAt: 0 },
          ],
          log: [
            { at: NOW - 100, type: "deposit", amount: 500, note: "إيداع" },
            { at: NOW - 50, type: "goal_deposit", amount: -500, note: "هدف: درع" },
          ],
        },
        "966500000002@s.whatsapp.net": { balance: 900, savings: 0, createdAt: NOW - 500 },
      },
      certificates: { "966500000001@s.whatsapp.net": [{ id: "C1", amount: 3000, maturesAt: NOW + 1000 }] },
      insurance: { "966500000002@s.whatsapp.net": { until: NOW + 1000, claims: 0, startedAt: NOW } },
      scheduled: { "966500000001@s.whatsapp.net": [{ id: "T1", lastStatus: "pending", execAt: NOW + 500 }] },
      loans: { "966500000002@s.whatsapp.net": [{ id: "L1", total: 2000, paid: 500 }] },
      stats: { transfers: 7, transferred: 900 },
    },
    touch: () => {},
  };
  const s = collectBankDevStats({ now: NOW });
  assert.equal(s.accountsCount, 2);
  assert.equal(s.totals.balance, 5900);
  assert.equal(s.totals.savings, 1500);
  assert.equal(s.totals.wallet, 3000);
  assert.equal(s.totals.assets, 10_400);
  assert.equal(s.totals.goalsActive, 1);
  assert.equal(s.totals.goalsSaved, 4500);
  assert.equal(s.totals.certificatesActive, 1);
  assert.equal(s.totals.certificatesValue, 3000);
  assert.equal(s.totals.insuranceActive, 1);
  assert.equal(s.totals.scheduledTransfers, 1);
  assert.equal(s.totals.loansActive, 1);
  assert.equal(s.totals.loansOutstanding, 1500);
  assert.equal(s.totals.transfersAllTime, 7);
  assert.equal(s.totals.transferredAllTime, 900);
});

test("BD3) كبار المودعين مرتبون تنازلياً و JID مُقنّع", () => {
  global.db = {
    users: { "9665123456789@s.whatsapp.net": { cookies: 0 }, "9665987654321@s.whatsapp.net": { cookies: 0 } },
    bank: {
      accounts: {
        "9665123456789@s.whatsapp.net": { balance: 100, savings: 0 },
        "9665987654321@s.whatsapp.net": { balance: 9000, savings: 500 },
      },
    },
    touch: () => {},
  };
  const s = collectBankDevStats({ now: NOW });
  assert.equal(s.topHolders.length, 2);
  assert.equal(s.topHolders[0].balance, 9000);
  for (const h of s.topHolders) assert.ok(!/\d{6,}/.test(h.jid.replace(/\*/g, "")) || h.jid.includes("****"));
  assert.ok(s.topHolders[0].jid.includes("****"));
});

test("BD4) أحدث العمليات مرتبة زمنياً (الأحدث أولاً)", () => {
  global.db = {
    users: {},
    bank: {
      accounts: {
        "966500000001@s.whatsapp.net": {
          balance: 0,
          log: [
            { at: NOW - 300, type: "deposit", amount: 100, note: "أ" },
            { at: NOW - 100, type: "withdraw", amount: -50, note: "ب" },
            { at: NOW - 200, type: "interest", amount: 3, note: "ج" },
          ],
        },
      },
    },
    touch: () => {},
  };
  const s = collectBankDevStats({ now: NOW });
  assert.equal(s.recentOps.length, 3);
  assert.deepEqual(s.recentOps.map((o) => o.type), ["withdraw", "interest", "deposit"]);
  resetBankDevPanelForTests();
});
