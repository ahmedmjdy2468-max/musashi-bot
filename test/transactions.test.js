import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import UltraDB from "../core/UltraDB.js";
import { clearAllLocks } from "../core/locks.js";
import {
  recordTransaction,
  getUserTransactions,
  getRecentTransactions,
  getUserLedgerSummary,
  clearTransactions,
} from "../core/transactions.js";
import { grantReward, registerSamurai } from "../core/samurai.js";
import {
  buyShopItem,
  transferCookies,
  getItemPrice,
  SHOP_ITEMS,
} from "../core/shop.js";

function setupTempDB() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-tx-test-"));
  global.db = new UltraDB(path.join(tmpDir, "database.json"));
  clearAllLocks();
  clearTransactions();
  return { tmpDir };
}

function cleanupTempDir(tmpDir) {
  try {
    global.db?.flushSync?.();
  } catch {}
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {}
}

test("1) سجل المعاملات: تسجيل، ترتيب تنازلي، حدود الحجم لكل مستخدم", () => {
  const { tmpDir } = setupTempDB();
  try {
    const u1 = "111@s.whatsapp.net";
    const e1 = recordTransaction(u1, { type: "daily", direction: "in", amount: 150 });
    assert.ok(e1, "يجب أن تُسجَّل المعاملة");
    recordTransaction(u1, { type: "shop_buy", direction: "out", amount: 950, note: "درع" });

    const log = getUserTransactions(u1);
    assert.equal(log.length, 2);
    assert.equal(log[0].type, "shop_buy");
    assert.equal(log[0].dir, "out");

    for (let i = 0; i < 60; i++) {
      recordTransaction(u1, { type: "test", direction: "in", amount: 1 });
    }
    assert.ok(getUserTransactions(u1).length <= 50, "يجب ألا يتجاوز السجل 50 معاملة");
    assert.ok(getRecentTransactions(500).length <= 400, "السجل العالمي محدود");
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("2) الملخص: إجمالي الداخل والخارج حسب النوع", () => {
  const { tmpDir } = setupTempDB();
  try {
    const u1 = "222@s.whatsapp.net";
    recordTransaction(u1, { type: "daily", direction: "in", amount: 100 });
    recordTransaction(u1, { type: "daily", direction: "in", amount: 50 });
    recordTransaction(u1, { type: "shop_buy", direction: "out", amount: 30 });
    const s = getUserLedgerSummary(u1);
    assert.equal(s.totalIn, 150);
    assert.equal(s.totalOut, 30);
    assert.equal(s.byType.daily.in, 150);
    assert.equal(s.byType.shop_buy.out, 30);
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("3) دمج مع المنح: grantReward يسجّل دخول الكوكيز", async () => {
  const { tmpDir } = setupTempDB();
  try {
    const u1 = "333@s.whatsapp.net";
    await registerSamurai(u1, "مستخدم");
    clearTransactions();
    const g = grantReward(u1, { xp: 10, cookies: 200, source: "test_source" });
    assert.ok(g.ok && g.cookiesAdded > 0);
    const log = getUserTransactions(u1);
    assert.equal(log.length, 1);
    assert.equal(log[0].type, "test_source");
    assert.equal(log[0].dir, "in");
    assert.equal(log[0].amount, g.cookiesAdded);

    clearTransactions();
    const first = grantReward(u1, { xp: 10, cookies: 200, source: "test_source", eventId: "evt-1" });
    assert.ok(first.ok && !first.duplicate);
    const dup = grantReward(u1, { xp: 10, cookies: 200, source: "test_source", eventId: "evt-1" });
    assert.ok(dup.duplicate, "يجب أن يُمنع تكرار نفس الحدث");
    assert.equal(getUserTransactions(u1).length, 1, "لا يُسجَّل شيء للحدث المكرر");
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("4) دمج مع الشراء: buyShopItem يسجّل صرفاً بالمبلغ الكامل", async () => {
  const { tmpDir } = setupTempDB();
  try {
    const u1 = "444@s.whatsapp.net";
    await registerSamurai(u1, "مشترٍ");
    grantReward(u1, { xp: 0, cookies: 5000, source: "seed", bypassCookieCap: true });
    clearTransactions();

    const res = await buyShopItem(u1, "1");
    assert.ok(res.ok, `الشراء يجب أن ينجح: ${res.error || ""}`);
    const expectedPrice = getItemPrice(SHOP_ITEMS.find((i) => i.index === 1));
    assert.equal(res.price, expectedPrice, "الشراء يسعّر بالسعر الديناميكي لليوم");
    const log = getUserTransactions(u1);
    assert.equal(log.length, 1);
    assert.equal(log[0].type, "shop_buy");
    assert.equal(log[0].dir, "out");
    assert.equal(log[0].amount, expectedPrice);
    assert.ok(log[0].note.includes("درع"));
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("5) دمج مع التحويل: طرفان، خصم كامل للمرسل وصافي للمستلم", async () => {
  const { tmpDir } = setupTempDB();
  try {
    const u1 = "555@s.whatsapp.net";
    const u2 = "666@s.whatsapp.net";
    await registerSamurai(u1, "مرسل");
    await registerSamurai(u2, "مستلم");
    grantReward(u1, { xp: 0, cookies: 2000, source: "seed", bypassCookieCap: true });
    clearTransactions();

    const res = await transferCookies(u1, u2, "400");
    assert.ok(res.ok, `التحويل يجب أن ينجح: ${res.error || ""}`);
    assert.equal(res.amount, 400);
    assert.ok(res.net === 400 - res.tax);

    const outLog = getUserTransactions(u1);
    const inLog = getUserTransactions(u2);
    assert.equal(outLog.length, 1);
    assert.equal(outLog[0].type, "transfer_out");
    assert.equal(outLog[0].dir, "out");
    assert.equal(outLog[0].amount, 400);
    assert.equal(outLog[0].counterparty, u2);

    assert.equal(inLog.length, 1);
    assert.equal(inLog[0].type, "transfer_in");
    assert.equal(inLog[0].dir, "in");
    assert.equal(inLog[0].amount, res.net);
    assert.equal(inLog[0].counterparty, u1);

    const s = getUserLedgerSummary(u1);
    assert.equal(s.totalOut, 400);
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("6) أمان: معاملات غير صالحة تُتجاهل دون أخطاء", () => {
  const { tmpDir } = setupTempDB();
  try {
    assert.equal(recordTransaction("", { amount: 10 }), null);
    assert.equal(recordTransaction("777@s.whatsapp.net", { amount: 0 }), null);
    assert.equal(recordTransaction("777@s.whatsapp.net", { amount: "abc" }), null);
    assert.equal(getUserTransactions("777@s.whatsapp.net").length, 0);
  } finally {
    cleanupTempDir(tmpDir);
  }
});
