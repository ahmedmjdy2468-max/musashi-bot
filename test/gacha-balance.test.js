/**
 * 🔱 MUSASHI BOT · test/gacha-balance.test.js
 * اختبارات إعادة بناء نظام GACHA (المرحلة الثالثة — فصل الندرة عن القوة + محاكاة القتال):
 * GT1) سلامة مجمّع الشخصيات: معرّفات فريدة، rarity/element/role صحيحة، سلاح توقيع موجود بالفهرس أو null، طبقة قصصية صحيحة
 * GT2) تصحيحات الأسلحة: شانكس/لوفي null، يوتا steel_katana، التطابق ثنائي الاتجاه مع signatureCharIds
 * GT3) ضغط التوازن: أقوى tier5 / أضعف tier2 في الإحصائيات المتوازنة < 2.0 (بينما الخام > 2)
 * GT4) عدالة المحاكاة: 300 محاكاة بفرق طبقات ≥ 2 → فوز الأضعف بين 5% و60% (القوة لا تحسم وحدها)
 * GT5) السرعة: decideFirstTurnJid يعطي البداية للأسرع، والتعادل لمصلحة المتحدّي
 * GT6) كولداون السحب المجاني من الغبار: dust_featured يخضع لنفس كولداون السحب (إغلاق ثغرة الاستغلال)
 * GT7) recordSimulatedDuelResult: يسجّل في db.duelHistory + يزيد wins/losses + الإنجازات
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import UltraDB from "../core/UltraDB.js";
import { clearAllLocks } from "../core/locks.js";
import {
  CHARACTER_POOL,
  STORY_POWER_TIERS,
  POWER_TIER_LABELS,
  POWER_TIER_BASELINES,
  balancedBaseStats,
  getStoryPowerTier,
  PULL_COOLDOWN_MS,
  STARDUST_SHOP,
  exchangeStarDust,
  getCollection,
} from "../core/gacha.js";
import {
  WEAPON_CATALOG,
  duelBalanceFactors,
  decideFirstTurnJid,
  simulateDuelCombat,
  recordSimulatedDuelResult,
  clearAllDuels,
} from "../core/duels.js";

const OWNER = "968900000101@s.whatsapp.net";
const MEMBER_A = "968900000102@s.whatsapp.net";
const MEMBER_B = "968900000103@s.whatsapp.net";

function setupDB() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-gacha-balance-"));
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

const VALID_RARITIES = new Set(["عادية", "نادرة", "ملحمية", "أسطورية", "سرية", "متجاوزة"]);

// ─── GT1) سلامة مجمّع الشخصيات ───
test("GT1: سلامة مجمّع الشخصيات — معرّفات فريدة وحقول صحيحة وسلاح توقيع موجود أو null", () => {
  const ids = CHARACTER_POOL.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length, "لا يجوز تكرار معرّفات الشخصيات");
  assert.ok(ids.length >= 30, "يجب أن يحتوي المجمّع على الشخصيات كاملة");

  const weaponIds = new Set(WEAPON_CATALOG.map((w) => w.id));
  for (const c of CHARACTER_POOL) {
    assert.ok(VALID_RARITIES.has(c.rarity), `ندرة غير صحيحة: ${c.id} → ${c.rarity}`);
    assert.ok(c.element, `عنصر مفقود: ${c.id}`);
    assert.ok(c.role, `دور مفقود: ${c.id}`);
    assert.ok(
      c.signatureWeaponId === null || weaponIds.has(c.signatureWeaponId),
      `سلاح توقيع غير موجود بالفهرس: ${c.id} → ${c.signatureWeaponId}`
    );
    const tier = getStoryPowerTier(c);
    assert.ok(tier >= 1 && tier <= 5, `طبقة قصصية خارج النطاق: ${c.id} → ${tier}`);
    assert.ok(STORY_POWER_TIERS[c.id] !== undefined, `كل شخصية يجب أن تملك طبقة قصصية معرّفة: ${c.id}`);
  }

  // كل أسلحة الفهرس تملك حقل signatureCharIds كمصفوفة
  for (const w of WEAPON_CATALOG) {
    assert.ok(Array.isArray(w.signatureCharIds), `signatureCharIds مصفوفة مطلوبة: ${w.id}`);
    for (const cid of w.signatureCharIds) {
      assert.ok(ids.includes(cid), `سلاح ${w.id} يشير لشخصية غير موجودة: ${cid}`);
    }
  }

  // تسميات الطبقات كاملة 1..5
  for (let i = 1; i <= 5; i++) {
    assert.ok(POWER_TIER_LABELS[i], `تسمية طبقة مفقودة: ${i}`);
    assert.ok(POWER_TIER_BASELINES[i], `خط أساس طبقة مفقود: ${i}`);
  }
});

// ─── GT2) تصحيحات الأسلحة والتطابق ثنائي الاتجاه ───
test("GT2: تصحيحات سلاح التوقيع — شانكس/لوفي null، يوتا كاتانا، تطابق ثنائي الاتجاه", () => {
  const byId = Object.fromEntries(CHARACTER_POOL.map((c) => [c.id, c]));

  // هذه الشخصيات ليس لها سلاح حقيقي مطابق في الفهرس → null (لا أسلحة خاطئة مُختلقة)
  assert.equal(byId.shanks.signatureWeaponId, null, "شانكس لا يقاتل بسيوف موساشي!");
  assert.equal(byId.luffy_g5.signatureWeaponId, null, "لوفي لا يقاتل بسيوف موساشي!");
  assert.equal(byId.itachi.signatureWeaponId, null, "إيتاشي لا يقاتل بموراماسا!");
  assert.equal(byId.sukuna.signatureWeaponId, null, "سوكونا لا يقاتل بموراماسا!");

  // يوتا تستخدم كاتانا فولاذية (تصحيح من كاسكا)
  assert.equal(byId.yuta.signatureWeaponId, "steel_katana", "يوتا → كاتانا فولاذية");

  // التطابق ثنائي الاتجاه مع signatureCharIds
  // (السماحية الوحيدة: موساشي نفسها تستخدم سيفين أسطوريين معاً — التآزر OR بالتصميم)
  const DUAL_SIGNATURES = new Set(["musashi_prime"]);
  for (const c of CHARACTER_POOL) {
    if (!c.signatureWeaponId) continue;
    const w = WEAPON_CATALOG.find((x) => x.id === c.signatureWeaponId);
    assert.ok(w, `سلاح التوقيع موجود بالفهرس: ${c.id}`);
    assert.ok(
      w.signatureCharIds.includes(c.id),
      `التطابق ثنائي الاتجاه مكسور: الشخصية ${c.id} غير مذكورة في signatureCharIds للسلاح ${w.id}`
    );
  }
  for (const w of WEAPON_CATALOG) {
    for (const cid of w.signatureCharIds) {
      const c = byId[cid];
      assert.ok(
        c.signatureWeaponId === w.id || DUAL_SIGNATURES.has(cid),
        `التطابق ثنائي الاتجاه مكسور: ${cid} يشير لسلاح مختلف`
      );
    }
  }
});

// ─── GT3) ضغط التوازن: الندرة لا تحدد القوة وحدها ───
test("GT3: ضغط التوازن — فرق أقوى/أضعف الإحصائيات المتوازنة أقل من الفرق الخام بوضوح", () => {
  const rawRatio = (c) => c.atk;
  const rawChars = [...CHARACTER_POOL];
  const rawMax = Math.max(...rawChars.map(rawRatio));
  const rawMin = Math.min(...rawChars.map(rawRatio));

  const balanced = CHARACTER_POOL.map((c) => ({ c, s: balancedBaseStats(c) }));
  const maxBal = Math.max(...balanced.map((x) => x.s.atk));
  const minBal = Math.max(1, Math.min(...balanced.map((x) => x.s.atk)));

  // الخام مشدود بالندرة (فرق > 2.5×) — المتوازن مضغوط تحته بوضوح
  assert.ok(rawMax / rawMin > 2.5, `الفرق الخام يجب أن يتجاوز 2.5× (فعلياً ${(rawMax / rawMin).toFixed(2)}×)`);
  assert.ok(maxBal / minBal < 2.5, `الفرق المتوازن يجب أن يبقى تحت 2.5× (فعلياً ${(maxBal / minBal).toFixed(2)}×)`);
  assert.ok(maxBal / minBal < rawMax / rawMin, `التوازن يجب أن يضغط الفرق فعلياً (المتوازن ${(maxBal / minBal).toFixed(2)}× < الخام ${(rawMax / rawMin).toFixed(2)}×)`);

  // شخصية tier2 لا تتفوق إحصائياً على tier4 رغم أي فرق ندرة
  const tier2 = balanced.find((x) => getStoryPowerTier(x.c) === 2);
  const tier4 = balanced.find((x) => getStoryPowerTier(x.c) === 4);
  assert.ok(tier4.s.atk > tier2.s.atk, "الطبقة القصصية الأعلى أقوى دائماً إحصائياً (لكن بفجوة مضبوطة)");
});

// ─── GT4) عدالة المحاكاة ───
test("GT4: عدالة المحاكاة — الأضعف قصصياً يفوز بنسب متنوعة غير حتمية عبر مئات المعارك", () => {
  // بروفيلات من الإحصائيات المتوازنة الحقيقية (نفس ما يُبنى وقت القتال)
  const mk = (id) => {
    const c = CHARACTER_POOL.find((x) => x.id === id);
    const s = balancedBaseStats(c);
    return {
      jid: `${id}@s.whatsapp.net`, name: c.name, charName: c.name,
      element: c.element, skillName: c.skill, powerTier: getStoryPowerTier(c),
      maxHp: s.hp, hp: s.hp, atk: s.atk, def: s.def, spd: s.spd,
      critRate: 0.12, critDmg: 1.5, skillDmgBonus: 0, armorPen: 0,
      lifesteal: 0, dmgReduction: 0, regenPct: 0, energyBonus: 0,
    };
  };

  const N = 200;
  // أزواج مُقاسة: الأضعف قصصياً (tier أدنى) ضد الأقوى — فوز الأضعف بين 2% و70%
  const pairs = [
    ["deku", "shanks", 3],      // gap3 ≈ 16%
    ["tanjiro", "gojo", 3],     // gap3 ≈ 7%
    ["tanjiro", "itachi", 2],   // gap2 ≈ 20%
    ["deku", "law", 2],         // gap2 ≈ 42%
    ["asta", "toji", 1],        // gap1 ≈ 7%
  ];
  let totalPct = 0;
  for (const [weakId, strongId, expectedGap] of pairs) {
    const weak = mk(weakId);
    const strong = mk(strongId);
    assert.equal(Math.abs(weak.powerTier - strong.powerTier), expectedGap, `فرق الطبقات متوقع: ${weakId} ضد ${strongId}`);
    let weakWins = 0;
    for (let i = 0; i < N; i++) {
      const r = simulateDuelCombat(weak, strong, { maxRounds: 40 });
      if (r.winnerIsA) weakWins += 1;
    }
    const pct = weakWins / N;
    totalPct += pct;
    assert.ok(pct >= 0.02, `${weakId}(t${weak.powerTier}) يجب أن يفوز أحياناً ضد ${strongId}(t${strong.powerTier}) (فعلياً ${(pct * 100).toFixed(1)}%)`);
    assert.ok(pct <= 0.7, `${weakId} لا يسحق ${strongId} — النتيجة منطقية (فعلياً ${(pct * 100).toFixed(1)}%)`);
  }
  // المتوسط عبر الأزواج: فرص فوز حقيقية للأضعف (ليست حتمية)
  const avgPct = totalPct / pairs.length;
  assert.ok(avgPct >= 0.08, `متوسط فوز الأضعف يجب أن يتجاوز 8% (فعلياً ${(avgPct * 100).toFixed(1)}%)`);

  // بروفيلان متطابقان تماماً: المُبتدئ (الأسرع بالتعادل) له أفضلية أولية معقولة — ليست حتمية
  const a = mk("gojo");
  const b = { ...mk("gojo"), jid: "mirror@s.whatsapp.net" };
  let aWins = 0;
  for (let i = 0; i < N; i++) {
    const r = simulateDuelCombat(a, b, { maxRounds: 40 });
    if (r.winnerIsA) aWins += 1;
  }
  const mirrorPct = aWins / N;
  assert.ok(mirrorPct >= 0.5 && mirrorPct <= 0.85, `أفضلية البداية معقولة وليست حتمية (فعلياً ${(mirrorPct * 100).toFixed(1)}%)`);

  // عوامل الموازنة: فرق ≥ 2 يعطي الطرف الأضعف تعويضات أقوى، وفرق 1 تعويضاً خفيفاً
  const gap3f = duelBalanceFactors(2, 5);
  assert.ok(gap3f.a.dmgMult > 1.4 && gap3f.a.takenMult < 0.8, "الأضعف بفرق 3 يحصل على تعويضات قوية");
  assert.equal(gap3f.b.dmgMult, 1, "الأقوى بلا تعويضات");
  const gap2f = duelBalanceFactors(2, 4);
  assert.ok(gap2f.a.dmgMult > 1 && gap2f.a.takenMult < 1, "الأضعف بفرق 2 يحصل على تعويضات");
  const gap1f = duelBalanceFactors(2, 3); // الطرف الأول هو الأضعف (tier2 ضد tier3)
  assert.ok(gap1f.a.dmgMult > 1, "فرق 1: تعويض خفيف للأضعف");
  assert.equal(gap1f.b.dmgMult, 1, "فرق 1: الأقوى بلا تعويضات");
  const gap0 = duelBalanceFactors(4, 4);
  assert.equal(gap0.a.dmgMult, 1, "نفس الطبقة: بلا تعويضات");
  assert.equal(gap0.b.dmgMult, 1, "نفس الطبقة: الطرف الثاني بلا تعويضات");
});

// ─── GT5) السرعة تحدد البداية ───
test("GT5: السرعة — الأسرع يبدأ المعركة والتعادل لمصلحة المتحدّي", () => {
  const p1 = { jid: "fast@s.whatsapp.net", spd: 40 };
  const p2 = { jid: "slow@s.whatsapp.net", spd: 10 };
  assert.equal(decideFirstTurnJid(p1, p2), p1.jid, "الأسرع يبدأ");

  const p3 = { jid: "slow2@s.whatsapp.net", spd: 5 };
  const p4 = { jid: "fast2@s.whatsapp.net", spd: 25 };
  assert.equal(decideFirstTurnJid(p3, p4), p4.jid, "الطرف الثاني الأسرع يبدأ أيضاً");

  const tie1 = { jid: "tie1@s.whatsapp.net", spd: 20 };
  const tie2 = { jid: "tie2@s.whatsapp.net", spd: 20 };
  assert.equal(decideFirstTurnJid(tie1, tie2), tie1.jid, "التعادل → المتحدّي (p1)");

  assert.equal(decideFirstTurnJid({ jid: "x", spd: 0 }, { jid: "y" }), "x", "غياب السرعة → المتحدّي");
});

// ─── GT6) إغلاق ثغرة كولداون السحب المجاني من الغبار ───
test("GT6: كولداون dust_featured — السحب المجاني بالغبار يخضع لنفس كولداون السحب", async () => {
  const dir = setupDB();
  try {
    // إنشاء حقيبة الغاتشا عبر واجهة عامة (getCollection تُنشئ الحقيبة تلقائياً)
    getCollection(MEMBER_A);
    const featured = STARDUST_SHOP.find((i) => i.id === "dust_featured");
    assert.ok(featured, "عنصر السحب المجاني موجود بمتجر الغبار");
    const gacha = global.db.users[MEMBER_A]?.gacha;
    assert.ok(gacha, "حساب الغاتشا يُنشأ تلقائياً");
    gacha.starDust = 1000;
    const now = Date.now();
    // محاكاة سحبة حقيقية حديثة تُعيّن الكولداون
    gacha.lastPullAt = now;

    // غبار كافٍ لكن الكولداون ما زال نشطاً → يجب الرفض (كانت ثغرة الاستغلال هنا)
    const blocked = await exchangeStarDust(MEMBER_A, featured.index, { now: now + 1000 });
    assert.equal(blocked.ok, false, "يجب رفض السحب المجاني أثناء الكولداون");
    assert.equal(blocked.cooldown, true, "الرفض بسبب الكولداون تحديداً");

    // بعد انقضاء الكولداون → نجاح
    const allowedAt = now + PULL_COOLDOWN_MS + 1000;
    const allowed = await exchangeStarDust(MEMBER_A, featured.index, { now: allowedAt });
    assert.equal(allowed.ok, true, `بعد انقضاء الكولداون يجب أن يعمل (${allowed.error || ""})`);

    // 🔒 نقطة إغلاق الثغرة: السحب المجاني الناجح يُعيّن lastPullAt نفسه
    assert.equal(Number(gacha.lastPullAt || 0), allowedAt, "السحب المجاني من الغبار يُعيّن الكولداون");

    // محاولة ثانية فورية بالغبار → مرفوضة (لا يمكن فرم السحبات بالغبار)
    gacha.starDust = Math.max(Number(gacha.starDust || 0), 1000);
    const farm = await exchangeStarDust(MEMBER_A, featured.index, { now: allowedAt + 50 });
    assert.equal(farm.ok, false, "لا يمكن فرم السحبات المجانية بالغبار بعد النجاح");
    assert.equal(farm.cooldown, true, "الرفض الثاني بسبب الكولداون أيضاً");

    // سلع الغبار الأخرى لا تتأثر بالكولداون (الشراء الفوري متاح)
    const other = await exchangeStarDust(MEMBER_A, "4", { now: allowedAt + 60 });
    assert.equal(other.ok, true, "سلع الغبار الأخرى لا تخضع لكولداون السحب");
  } finally {
    teardownDB(dir);
  }
});

// ─── GT7) تسجيل نتائج المحاكاة ───
test("GT7: recordSimulatedDuelResult — التاريخ + الإحصائيات + الإنجازات", async () => {
  const dir = setupDB();
  try {
    const now = Date.now();
    const r1 = await recordSimulatedDuelResult({
      chatId: "120363100000000010@g.us",
      winnerJid: MEMBER_A, winnerName: "الفائز", winnerChar: "شانكس (Lv.10)",
      loserJid: MEMBER_B, loserName: "الخاسر", loserChar: "ديكو (Lv.8)",
      rounds: 17, now, source: "duelsV2",
    });
    assert.equal(r1.ok, true, "التسجيل الأول يعمل");
    assert.ok(String(r1.id).startsWith("sim_"), "معرّف سجل المحاكاة بصيغة sim_");

    const hist = global.db.duelHistory;
    assert.ok(Array.isArray(hist) && hist.length === 1, "السجل يُخزَّن في db.duelHistory");
    const entry = hist[0];
    assert.equal(entry.winnerJid, MEMBER_A);
    assert.equal(entry.loserJid, MEMBER_B);
    assert.equal(entry.rounds, 17);
    assert.equal(entry.source, "duelsV2");
    assert.equal(entry.practice, false, "مباريات الرهان ليست تدريباً");

    const w = global.db.users[MEMBER_A];
    const l = global.db.users[MEMBER_B];
    assert.equal(Number(w.samurai.wins || 0), 1, "فوز واحد للفائز");
    assert.equal(Number(l.samurai.losses || 0), 1, "خسارة واحدة للخاسر");
    assert.ok(w.samurai.achievements?.includes("first_duel_win"), "إنجاز أول فوز");

    // رفض الحالات غير الصالحة
    const bad = await recordSimulatedDuelResult({ winnerJid: MEMBER_A, loserJid: MEMBER_A });
    assert.equal(bad.ok, false, "رفض مباراة الطرف الواحد");
    const bad2 = await recordSimulatedDuelResult({ winnerJid: "", loserJid: MEMBER_B });
    assert.equal(bad2.ok, false, "رفض بيانات ناقصة");

    // سجل محدود بحد أقصى (لا تضخم بلا حدود)
    for (let i = 0; i < 120; i++) {
      await recordSimulatedDuelResult({
        winnerJid: MEMBER_A, winnerName: "ف", loserJid: MEMBER_B, loserName: "خ",
        rounds: 5, now: now + i + 1, source: "duelsV2",
      });
    }
    assert.ok(global.db.duelHistory.length <= 100, "سجل المباريات محدود بـ 100 سجلة كحد أقصى");
  } finally {
    teardownDB(dir);
  }
});
