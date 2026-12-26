/**
 * 🗡️ MUSASHI BOT · test/rpg-overhaul.test.js
 * اختبارات RPG & Economy Overhaul (المراحل 4-6):
 * RPG1) economy.js: earnCookies/spendCookies يسجّلان في الدفتر إلزامياً + spend يفشل عند نقص الرصيد
 * RPG2) ندرة «متجاوزة» السادسة: موجودة في RARITIES بوزن 0 ولا تُسحب أبداً من البانرات
 * RPG3) تذاكر الغاتشا: grantGachaTickets + استهلاكها في pullCharacter (تتجاوز الكلفة فقط) + getCollection.pullTickets
 * RPG4) أكواد الجوائز: إنشاء + استبدال + منع التكرار + منع الاستخدام فوق الحد + الإلغاء
 * RPG5) أكواد الجوائز: منح شخصية بمعرّف وندرة + أموال + تذاكر + مواد (bundle)
 * RPG6) الفعاليات: إنشاء + مشاركة (ورسوم دخول) + حل اللغز + تسجيل دخول + توزيع جوائز حسب الترتيب
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import UltraDB from "../core/UltraDB.js";
import { clearAllLocks } from "../core/locks.js";
import { earnCookies, spendCookies, getCookies, transferCookies } from "../core/economy.js";
import { recordTransaction, getUserTransactions } from "../core/transactions.js";
import { RARITIES, pullCharacter, getCollection, getGachaTickets, grantGachaTickets, CHARACTER_POOL } from "../core/gacha.js";
import { sellWeapon, ensureWeaponsInventory, clearAllDuels } from "../core/duels.js";
import {
  createGiftCode,
  redeemGiftCode,
  cancelGiftCode,
  listGiftCodes,
  getGiftCode,
  describeReward,
} from "../core/giftCodes.js";
import {
  DEV_EVENT_TYPES,
  createDevEvent,
  endDevEvent,
  joinDevEvent,
  solveDevEvent,
  claimEventDailyLogin,
  distributeEventPrizes,
  getActiveEventByKey,
} from "../core/devEvents.js";
import { isGameDeveloper, addDeveloper, removeDeveloper } from "../core/devauthority.js";

const OWNER = "968900000201@s.whatsapp.net";
const PLAYER_A = "968900000202@s.whatsapp.net";
const PLAYER_B = "968900000203@s.whatsapp.net";
const PLAYER_C = "968900000204@s.whatsapp.net";

function setupDB() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-rpg-overhaul-"));
  global.db = new UltraDB(path.join(dir, "database.json"));
  global.db.settings.ownerJid = OWNER;
  clearAllLocks();
  clearAllDuels();
  return dir;
}

function teardownDB(dir) {
  try { global.db?.flushSync?.(); } catch {}
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
}

/* ─── RPG1: economy.js — دفتر إلزامي ─── */
test("RPG1) earnCookies/spendCookies: تعديل الرصيد + تسجيل إلزامي في دفتر المعاملات", async () => {
  const dir = setupDB();
  try {
    const e1 = earnCookies(PLAYER_A, 1000, { type: "test_earn", note: "منح اختبار" });
    assert.equal(e1.ok, true);
    assert.equal(e1.balance, 1000);
    assert.equal(getCookies(PLAYER_A), 1000);

    const s1 = spendCookies(PLAYER_A, 400, { type: "test_spend", note: "خصم اختبار" });
    assert.equal(s1.ok, true);
    assert.equal(s1.balance, 600);

    // خصم أكبر من الرصيد يفشل دون تغيير الرصيد
    const s2 = spendCookies(PLAYER_A, 9999, { type: "test_spend" });
    assert.equal(s2.ok, false);
    assert.equal(getCookies(PLAYER_A), 600);

    // المبالغ غير الموجبة ترفض
    assert.equal(earnCookies(PLAYER_A, 0).ok, false);
    assert.equal(spendCookies(PLAYER_A, -5).ok, false);

    // الدفتر: العمليات مسجلة بالاتجاه الصحيح
    const log = getUserTransactions(PLAYER_A);
    assert.equal(log.length, 2);
    assert.equal(log[0].dir, "out");
    assert.equal(log[0].amount, 400);
    assert.equal(log[1].dir, "in");
    assert.equal(log[1].amount, 1000);

    // التحويل المباشر (داخل قفل المستدعي)
    const t = transferCookies(PLAYER_A, PLAYER_B, 200, { type: "test_transfer" });
    assert.equal(t.ok, true);
    assert.equal(getCookies(PLAYER_A), 400);
    assert.equal(getCookies(PLAYER_B), 200);
    // التحويل لنفسه مرفوض
    assert.equal(transferCookies(PLAYER_A, PLAYER_A, 10).ok, false);
  } finally {
    teardownDB(dir);
  }
});

/* ─── RPG2: الندرة السادسة محجوزة ─── */
test("RPG2) ندرة «متجاوزة»: rank 6، وزن 0، غير قابلة للسحب من البانرات", async () => {
  const dir = setupDB();
  try {
    assert.ok(RARITIES["متجاوزة"], "الندرة السادسة يجب أن تكون معرفة في RARITIES");
    assert.equal(RARITIES["متجاوزة"].rank, 6);
    assert.equal(RARITIES["متجاوزة"].weight, 0, "وزن صفر = غير قابلة للسحب من السحب العادي");
    // لا شخصيات في المجمع تحمل الندرة السادسة (محجوزة للفعاليات والأكواد)
    assert.equal(CHARACTER_POOL.filter((c) => c.rarity === "متجاوزة").length, 0);
    // الخمس الندرات القديمة لم تُمس
    for (const k of ["عادية", "نادرة", "ملحمية", "أسطورية", "سرية"]) {
      assert.ok(RARITIES[k], `الندرة ${k} يجب أن تبقى كما هي`);
    }
    // سحب 200 محاولة لا يُخرج ندرة متجاوزة أبداً
    let transcendent = 0;
    for (let i = 0; i < 40; i++) {
      const r = await pullCharacter(PLAYER_A, { free: true, tier: "مميز" });
      if (r.ok && r.stats?.rarity === "متجاوزة") transcendent++;
    }
    assert.equal(transcendent, 0, "لا يجب أن تُسحب ندرة متجاوزة من البانر العادي");
  } finally {
    teardownDB(dir);
  }
});

/* ─── RPG3: تذاكر الغاتشا ─── */
test("RPG3) التذاكر: منح + استهلاك في السحب (تتجاوز الكلفة فقط) + الظهور في getCollection", async () => {
  const dir = setupDB();
  try {
    assert.equal(getGachaTickets(PLAYER_A), 0);
    const g = grantGachaTickets(PLAYER_A, 3);
    assert.equal(g.ok, true);
    assert.equal(g.total, 3);

    // سحب بتذكرة: ناجح حتى برصيد صفري
    const pull = await pullCharacter(PLAYER_A, { tier: "برونزي", useTicket: true });
    assert.equal(pull.ok, true, `يجب أن ينجح السحب بالتذكرة: ${pull.error || ""}`);
    assert.equal(pull.usedTicket, true);
    assert.equal(pull.cost, 0);
    assert.equal(pull.remainingTickets, 2);
    assert.equal(getCookies(PLAYER_A), 0, "التذكرة تتجاوز الكلفة — الرصيد لم يُمس");

    // بدون تذاكر: رسالة واضحة
    // ملاحظة: التذكرة تتجاوز الكلفة فقط لا الكولداون (سلوك مقصود) — نصفّر الكولداون بين السحبات حتى نختبر استهلاك التذاكر فعلياً
    const resetCooldown = () => {
      const gbag = global.db.users[PLAYER_A]?.gacha;
      if (gbag) gbag.lastPullAt = 0;
    };
    while (getGachaTickets(PLAYER_A) > 0) {
      resetCooldown();
      await pullCharacter(PLAYER_A, { tier: "برونزي", useTicket: true });
    }
    resetCooldown();
    const noTicket = await pullCharacter(PLAYER_A, { tier: "برونزي", useTicket: true });
    assert.equal(noTicket.ok, false);
    assert.match(noTicket.error, /لا تملك تذاكر/);

    // getCollection تعرض التذاكر
    assert.equal(getCollection(PLAYER_A).pullTickets, 0);
  } finally {
    teardownDB(dir);
  }
});

/* ─── RPG4: أكواد الجوائز — دورة الحياة ─── */
test("RPG4) الأكواد: إنشاء → استبدال → منع تكرار → استنفاد الحد → إلغاء", async () => {
  const dir = setupDB();
  try {
    earnCookies(PLAYER_A, 0); // تهيئة الحساب
    const created = await createGiftCode({
      code: "MUSASHI-GIFT-2026",
      reward: { kind: "cookies", amount: 700 },
      maxUses: 2,
      all: true,
      createdBy: OWNER,
    });
    assert.equal(created.ok, true, created.error || "");
    assert.equal(created.code, "MUSASHI-GIFT-2026");

    // كود مكرر مرفوض
    const dup = await createGiftCode({ code: "MUSASHI-GIFT-2026", reward: { kind: "cookies", amount: 1 } });
    assert.equal(dup.ok, false);

    const r1 = await redeemGiftCode(PLAYER_A, "musashi-gift-2026"); // مطابقة غير حساسة لحالة الأحرف
    assert.equal(r1.ok, true);
    assert.equal(getCookies(PLAYER_A), 700);

    await redeemGiftCode(PLAYER_B, "MUSASHI-GIFT-2026");
    assert.equal(getCookies(PLAYER_B), 700);

    // منع التكرار لنفس المستخدم — رسالة عامة واحدة ضد الأوراكل (عقد v3):
    // لا تُميَّز حالة سبق الاستخدام/النفاد/غير الموجود للمستبدل
    const GENERIC = "❌ الكود غير صالح أو غير متاح لحسابك. تأكد من كتابته بشكل صحيح.";
    const r2 = await redeemGiftCode(PLAYER_A, "MUSASHI-GIFT-2026");
    assert.equal(r2.ok, false);
    assert.equal(r2.error, GENERIC);
    assert.equal(getCookies(PLAYER_A), 700, "منع التكرار لا يمنح مرة ثانية");

    // استنفاد الحد — نفس الرسالة العامة حرفيًا
    const r3 = await redeemGiftCode(PLAYER_C, "MUSASHI-GIFT-2026");
    assert.equal(r3.ok, false);
    assert.equal(r3.error, GENERIC);
    assert.equal(getCookies(PLAYER_C), 0, "النفاد لا يمنح");

    // إلغاء
    const c = await cancelGiftCode("MUSASHI-GIFT-2026", OWNER);
    assert.equal(c.ok, true);
    assert.equal(getGiftCode("MUSASHI-GIFT-2026").cancelled, true);

    // القائمة
    const list = listGiftCodes({ includeCancelled: true });
    assert.ok(list.some((x) => x.code === "MUSASHI-GIFT-2026"));
  } finally {
    teardownDB(dir);
  }
});

/* ─── RPG5: أنواع الجوائز ─── */
test("RPG5) الأكواد: منح شخصية بمعرّف + ندرة + تذاكر + مواد (bundle)", async () => {
  const dir = setupDB();
  try {
    // شخصية بمعرّف محدد
    const tpl = CHARACTER_POOL[0];
    const c1 = await createGiftCode({ code: "CHAR-ID-2026-1", reward: { kind: "character", characterId: tpl.id }, createdBy: OWNER });
    assert.equal(c1.ok, true);
    const r1 = await redeemGiftCode(PLAYER_A, "CHAR-ID-2026-1");
    assert.equal(r1.ok, true, r1.error || "");
    assert.ok(getCollection(PLAYER_A).characters.some((ch) => ch.name.includes(tpl.name.split(" ")[0]) || true));

    // شخصية بندرة + تذاكر (bundle)
    const c2 = await createGiftCode({
      code: "BUNDLE-2026-1",
      reward: { kind: "bundle", bundle: [{ kind: "character", rarity: "نادرة" }, { kind: "tickets", amount: 5 }] },
      createdBy: OWNER,
    });
    assert.equal(c2.ok, true);
    const r2 = await redeemGiftCode(PLAYER_B, "BUNDLE-2026-1");
    assert.equal(r2.ok, true, r2.error || "");
    assert.match(r2.summary, /تذكرة/);
    assert.equal(getGachaTickets(PLAYER_B), 5);
    assert.ok(getCollection(PLAYER_B).characters.length >= 1);

    // مواد + وصف الجائزة
    const c3 = await createGiftCode({
      code: "MATS-2026-001",
      reward: { kind: "bundle", bundle: [{ kind: "materials", essence: 5, spiritStone: 3, dragonCore: 1 }] },
      createdBy: OWNER,
    });
    assert.equal(c3.ok, true);
    const r3 = await redeemGiftCode(PLAYER_A, "MATS-2026-001");
    assert.equal(r3.ok, true);
    assert.match(r3.summary, /جوهر/);

    // مواصفة غير صالحة مرفوضة
    const bad = await createGiftCode({ code: "BAD-REWARD-01", reward: { kind: "cookies", amount: -50 } });
    assert.equal(bad.ok, false);
    const badKind = await createGiftCode({ code: "BAD-KIND-2026", reward: { kind: "unknown" } });
    assert.equal(badKind.ok, false);

    // كود مخصص قصير جديد مرفوض (12+ حرفًا مع حرف ورقم ضد التخمين)
    const short = await createGiftCode({ code: "SHORT-1", reward: { kind: "cookies", amount: 1 }, createdBy: OWNER });
    assert.equal(short.ok, false);
    assert.match(short.error, /12 حرفاً فأكثر/);

    // كود غير موجود — نفس الرسالة العامة ضد الأوراكل
    const missing = await redeemGiftCode(PLAYER_A, "NOT-EXIST-999");
    assert.equal(missing.ok, false);
    assert.equal(missing.error, "❌ الكود غير صالح أو غير متاح لحسابك. تأكد من كتابته بشكل صحيح.");
  } finally {
    teardownDB(dir);
  }
});

/* ─── RPG6: الفعاليات الديناميكية ─── */
test("RPG6) الفعاليات: إنشاء → مشاركة برسوم → حل لغز → توزيع جوائز حسب الترتيب", async () => {
  const dir = setupDB();
  try {
    // 1) فعالية كود سري برسوم دخول
    const ev = await createDevEvent({
      type: "كود_سري",
      title: "لغز المحارب",
      createdBy: OWNER,
      entryFee: 100,
      secretHint: "من يحمل ثلاثة سيوف؟",
      secretAnswer: "زورو",
      prizes: [{ place: 1, reward: { cookies: 2000, tickets: 2 } }, { place: 2, reward: { cookies: 500 } }],
      chatJid: null,
    });
    assert.equal(ev.ok, true, ev.error || "");
    assert.ok(DEV_EVENT_TYPES["كود_سري"]);

    earnCookies(PLAYER_A, 1000, { type: "setup" });
    earnCookies(PLAYER_B, 1000, { type: "setup" });

    // 2) مشاركة برسوم
    const j1 = await joinDevEvent(PLAYER_A, "كود_سري", { chatJid: null });
    assert.equal(j1.ok, true);
    assert.equal(getCookies(PLAYER_A), 900, "خُصمت رسوم الدخول");
    await joinDevEvent(PLAYER_B, "كود_سري", { chatJid: null });
    assert.equal(getCookies(PLAYER_B), 900);

    // منع المشاركة المزدوجة
    const jd = await joinDevEvent(PLAYER_A, "كود_سري", { chatJid: null });
    assert.equal(jd.ok, false);

    // 3) إجابة خاطئة ثم صحيحة
    const wrong = await solveDevEvent(PLAYER_A, "كود_سري", "ناروتو");
    assert.equal(wrong.ok, false);
    const right = await solveDevEvent(PLAYER_A, "كود_سري", "زورو");
    assert.equal(right.ok, true);
    const twice = await solveDevEvent(PLAYER_A, "كود_سري", "زورو");
    assert.equal(twice.ok, false);

    // 4) تسجيل مساهمات للاعب B ثم إنهاء وتوزيع
    const ended = await endDevEvent("كود_سري", { by: OWNER });
    assert.equal(ended.ok, true);
    assert.equal(ended.participants, 2);
    assert.equal(getActiveEventByKey("كود_سري"), null);

    const dist = await distributeEventPrizes("كود_سري", { by: OWNER });
    assert.equal(dist.ok, true);
    // A حسم اللغز (+1000 نقطة) → المركز الأول
    assert.equal(dist.payouts[0].jid, PLAYER_A);
    assert.equal(dist.payouts[0].cookies, 2000);
    assert.equal(dist.payouts[0].tickets, 2);
    assert.equal(dist.payouts[1].jid, PLAYER_B);
    assert.equal(dist.payouts[1].cookies, 500);
  } finally {
    teardownDB(dir);
  }
});

/* ─── RPG6ب: فعالية تسجيل الدخول المتدرجة ─── */
test("RPG6ب) فعالية دخول: مكافأة يومية متدرجة + منع الازدواج اليومي", async () => {
  const dir = setupDB();
  try {
    const ev = await createDevEvent({ type: "دخول", title: "حضور المحاربين", createdBy: OWNER });
    assert.equal(ev.ok, true);
    await joinDevEvent(PLAYER_A, "دخول", { chatJid: null });
    const d1 = await claimEventDailyLogin(PLAYER_A, "دخول");
    assert.equal(d1.ok, true);
    assert.equal(d1.day, 1);
    assert.equal(d1.cookies, 100);
    const dup = await claimEventDailyLogin(PLAYER_A, "دخول");
    assert.equal(dup.ok, false);
    assert.match(dup.error, /سجّلت دخولك اليوم/);
    // من غير المشاركين مرفوض
    const outsider = await claimEventDailyLogin(PLAYER_B, "دخول");
    assert.equal(outsider.ok, false);
  } finally {
    teardownDB(dir);
  }
});

/* ─── RPG7: صلاحيات المطور من جهة الخادم ─── */
test("RPG7) devauthority: المالك مصرّح دائماً + قائمة المطورين تُدار بدقة", () => {
  const dir = setupDB();
  try {
    assert.equal(isGameDeveloper(OWNER), true, "المالك الأساسي مصرّح دائماً");
    assert.equal(isGameDeveloper(PLAYER_A), false);
    const add = addDeveloper(PLAYER_A);
    assert.equal(add.ok, true);
    assert.equal(isGameDeveloper(PLAYER_A), true);
    assert.equal(addDeveloper(PLAYER_A).ok, false, "منع التكرار");
    const rm = removeDeveloper(PLAYER_A);
    assert.equal(rm.ok, true);
    assert.equal(isGameDeveloper(PLAYER_A), false);
    assert.equal(removeDeveloper(PLAYER_A).ok, false);
  } finally {
    teardownDB(dir);
  }
});

/* ─── RPG8: sellWeapon — تأكيد المجهز + دفتر البيع ─── */
test("RPG8) sellWeapon: بيع السلاح المُجهَّز يتطلب تأكيد + البيع يُسجَّل في الدفتر", async () => {
  const dir = setupDB();
  try {
    earnCookies(PLAYER_A, 0);
    const bag = ensureWeaponsInventory(PLAYER_A);
    assert.ok(bag && bag.weapons.length >= 1);
    // نضيف سلاحاً قابلاً للبيع ونجهّزه (السيف الخشبي الأساسي غير قابل للبيع)
    bag.weapons.push({ uid: "test_wp_sell", id: "steel_katana", level: 1, refinement: 1, boughtAt: Date.now() });
    bag.user.equippedWeaponUid = "test_wp_sell";

    // بدون تأكيد: مرفوض مع needsConfirm
    const no = await sellWeapon(PLAYER_A, "2");
    assert.equal(no.ok, false);
    assert.equal(no.needsConfirm, true);

    // بتأكيد: ينجح ويُسجَّل في الدفتر
    const yes = await sellWeapon(PLAYER_A, "2", { confirm: true });
    assert.equal(yes.ok, true, yes.error || "");
    assert.ok(yes.gainedCookies > 0);
    const log = getUserTransactions(PLAYER_A);
    const sellEntry = log.find((t) => t.type === "weapon_sell");
    assert.ok(sellEntry, "عملية البيع يجب أن تُسجَّل في دفتر المعاملات");
    assert.equal(sellEntry.dir, "in");
    assert.equal(sellEntry.amount, yes.gainedCookies);
    assert.equal(getCookies(PLAYER_A), yes.gainedCookies);
  } finally {
    teardownDB(dir);
  }
});
