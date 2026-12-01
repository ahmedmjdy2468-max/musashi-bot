import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import UltraDB from "../core/UltraDB.js";
import { clearAllLocks } from "../core/locks.js";
import { clearTransactions, getUserTransactions } from "../core/transactions.js";
import { buildRichList } from "../modules/bank/richlist.js";
import { applyJob, claimSalary, SALARY_COOLDOWN_MS, JOBS } from "../modules/bank/jobs.js";
import { takeLoan, repayLoan, getLoanStatus, maxLoanFor, LOAN_INTEREST_RATE } from "../modules/bank/loans.js";
import {
  getItemPrice,
  getShopCatalog,
  dailyPriceMultiplier,
  buyShopItem,
  SHOP_ITEMS,
  PRICE_FLOOR,
  PRICE_VARIATION,
} from "../core/shop.js";

function setupTempDB() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-p3-test-"));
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

test("1) الأغنياء: ترتيب تنازلي، تجاهل المجموعات، وميداليات", () => {
  const { tmpDir } = setupTempDB();
  try {
    const users = {
      "111@s.whatsapp.net": { cookies: 500, xp: 10 },
      "222@s.whatsapp.net": { cookies: 9000, xp: 40 },
      "333@s.whatsapp.net": { cookies: 9000, xp: 80 },
      "444@s.whatsapp.net": { cookies: 0, xp: 999 },
      "555@g.us": { cookies: 999999 },
      "666@s.whatsapp.net": { cookies: 2500, xp: 0 },
    };
    const rows = buildRichList(users);
    assert.deepEqual(
      rows.map((r) => r.jid),
      ["333@s.whatsapp.net", "222@s.whatsapp.net", "666@s.whatsapp.net", "111@s.whatsapp.net"],
      "الترتيب بالكوكيز ثم XP، ويُستبعد صفر الرصيد والمجموعات"
    );
    assert.equal(rows[0].cookies, 9000);
    const limited = buildRichList(users, { limit: 2 });
    assert.equal(limited.length, 2);
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("2) الوظائف: منع المستوى الأدنى، التعيين، ثم الراتب وحد 24 ساعة", async () => {
  const { tmpDir } = setupTempDB();
  try {
    const u1 = "111@s.whatsapp.net";
    const now = Date.now();

    const lockedJob = await applyJob(u1, "3", { now });
    assert.equal(lockedJob.ok, false, "حارس البوابة يتطلب Lv.1");

    const applied = await applyJob(u1, "1", { now });
    assert.equal(applied.ok, true, "التعيين في الوظيفة الأولى متاح لغير المتمكنين");
    assert.equal(global.db.users[u1].job, "courier");

    const claim1 = await claimSalary(u1, { now });
    assert.equal(claim1.ok, true, "الراتب الأول يُصرف");
    assert.equal(global.db.users[u1].cookies, JOBS[0].salary, "الراتب يُضاف للرصيد");
    const txs = getUserTransactions(u1);
    assert.ok(txs.some((t) => t.type === `job:salary:${JOBS[0].id}`), "الراتب يُسجّل في سجل المعاملات");

    const claim2 = await claimSalary(u1, { now: now + 60 * 60 * 1000 });
    assert.equal(claim2.ok, false, "الراتب الثاني خلال 24 ساعة مرفوض");
    assert.equal(claim2.cooldown, true);
    assert.equal(global.db.users[u1].cookies, JOBS[0].salary, "لا يتغير الرصيد أثناء فترة التهدئة");

    const claim3 = await claimSalary(u1, { now: now + SALARY_COOLDOWN_MS + 1000 });
    assert.equal(claim3.ok, true, "الراتب يُصرف بعد انقضاء 24 ساعة");
    assert.equal(global.db.users[u1].cookies, JOBS[0].salary * 2);
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("3) القروض: اقتراض بفائدة، منع التكرار، سداد جزئي ثم كلي", async () => {
  const { tmpDir } = setupTempDB();
  try {
    const u1 = "111@s.whatsapp.net";
    const now = Date.now();

    const tooSmall = await takeLoan(u1, "50", { now });
    assert.equal(tooSmall.ok, false, "أقل من الحد الأدنى مرفوض");

    const overLimit = await takeLoan(u1, "100000", { now });
    assert.equal(overLimit.ok, false, "تجاوز الحد الأقصى مرفوض");
    assert.equal(maxLoanFor({ xp: 0 }), 500, "حد المستوى الأول = 500");

    const loan = await takeLoan(u1, "500", { now });
    assert.equal(loan.ok, true);
    assert.equal(loan.principal, 500);
    assert.equal(loan.debt, 550, `الدين = الأصل × (1 + ${LOAN_INTEREST_RATE})`);
    assert.equal(global.db.users[u1].cookies, 500, "الكوكيز تُضاف فورًا");
    assert.equal(getLoanStatus(u1).active, true);

    const second = await takeLoan(u1, "200", { now });
    assert.equal(second.ok, false, "قرض واحد في كل مرة");

    const badPay = await repayLoan(u1, "abc", { now });
    assert.equal(badPay.ok, false);

    const partial = await repayLoan(u1, "300", { now });
    assert.equal(partial.ok, true);
    assert.equal(partial.paid, 300);
    assert.equal(partial.remaining, 250, "الدين المتبقي بعد السداد الجزئي");
    assert.equal(global.db.users[u1].cookies, 200);
    assert.equal(getLoanStatus(u1).active, true, "الدين ما زال قائمًا");

    global.db.users[u1].cookies = 1000;
    const full = await repayLoan(u1, "الكل", { now });
    assert.equal(full.ok, true);
    assert.equal(full.cleared, true, "السداد الكلي يصفّر الدين");
    assert.equal(full.remaining, 0);
    assert.equal(global.db.users[u1].cookies, 750, "الرصيد يُخصم بما سُدّد فقط");
    assert.equal(getLoanStatus(u1).active, false, "السجل البنكي نظيف بعد التسديد");

    const clean = await repayLoan(u1, "الكل", { now });
    assert.equal(clean.ok, false, "لا يوجد دين للسداد");
  } finally {
    cleanupTempDir(tmpDir);
  }
});

test("4) الأسعار الديناميكية: حتمية في نفس اليوم، ضمن نطاق ±20%، والشراء يسعّر ديناميكيًا", async () => {
  const { tmpDir } = setupTempDB();
  try {
    const u1 = "111@s.whatsapp.net";
    const d = new Date();
    const noon = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime();
    const laterSameDay = noon + 60 * 60 * 1000;

    const tpl = SHOP_ITEMS.find((i) => i.index === 1);
    const p1 = getItemPrice(tpl, noon);
    const p2 = getItemPrice(tpl, laterSameDay);
    assert.equal(p1, p2, "نفس اليوم = نفس السعر (حتمي، بلا عشوائية)");
    assert.equal(p1, getItemPrice(tpl, noon), "استدعاء متكرر بنفس الوقت = نفس النتيجة");

    const low = Math.max(PRICE_FLOOR, Math.round(tpl.price * (1 - PRICE_VARIATION)));
    const high = Math.round(tpl.price * (1 + PRICE_VARIATION));
    assert.ok(p1 >= low && p1 <= high, `السعر داخل نطاق ±20% (${low}..${high}): ${p1}`);

    const catalog = getShopCatalog(noon);
    assert.ok(catalog.length >= SHOP_ITEMS.length - 1, "الكتالوج يغطي عناصر المتجر");
    const entry = catalog.find((i) => i.id === tpl.id);
    assert.equal(entry.price, p1);
    assert.equal(entry.basePrice, tpl.price);
    assert.equal(
      entry.changePercent,
      Math.round((dailyPriceMultiplier(tpl.id, noon) - 1) * 100)
    );

    global.db.users[u1] = { cookies: 100000, xp: 0 };
    const res = await buyShopItem(u1, "1", { now: noon });
    assert.equal(res.ok, true, "الشراء يتم");
    assert.equal(res.price, p1, "الشراء يسعّر بالسعر الديناميكي");
    assert.equal(global.db.users[u1].cookies, 100000 - p1, "الخصم بالسعر الديناميكي");
    const tx = getUserTransactions(u1).find((t) => t.type === "shop_buy");
    assert.equal(tx.amount, p1, "سجل المعاملات بالسعر الديناميكي");
  } finally {
    cleanupTempDir(tmpDir);
  }
});
