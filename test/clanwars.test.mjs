import { test } from "node:test";
import assert from "node:assert/strict";
import { ClanWarsEngine, emptyState } from "../lib/clanwars/engine.js";
import { StandaloneArsenal, migrateLegacyInventory, tierRates, GACHA_TIERS } from "../lib/clanwars/arsenal.js";
import { createUnifiedService } from "../lib/clanwars/unified.js";

const A = "111111111@s.whatsapp.net", B = "222222222@s.whatsapp.net", C = "333333333@s.whatsapp.net";
function wallet(start = {}) {
  const bal = new Map(Object.entries(start));
  return {
    bal,
    getBalance: (j) => bal.get(j) || 0,
    spend: (j, amt) => { const b = bal.get(j) || 0; if (b < amt) return { ok: false, error: "رصيد غير كافٍ" }; bal.set(j, b - amt); return { ok: true, balance: b - amt }; },
    earn: (j, amt) => { const b = (bal.get(j) || 0) + amt; bal.set(j, b); return { ok: true, balance: b }; },
  };
}
function setup({ arsenal = null } = {}) {
  const currency = wallet({ [A]: 50000, [B]: 50000, [C]: 50000 });
  const events = [];
  const eng = new ClanWarsEngine({ state: emptyState(), currency, onEvent: (e) => events.push(e),
    combatProvider: arsenal ? (j) => arsenal.combatBonus(j) : null });
  eng.createClan(A, "الذئاب"); eng.createClan(B, "الصقور");
  return { eng, currency, events };
}
function startWar(eng, now = Date.now()) {
  assert.equal(eng.challenge(A, "الصقور", { now }).ok, true);
  const res = eng.respondChallenge(B, true, { now });
  assert.equal(res.ok, true);
  return res.war;
}

test("حرب كاملة: هجوم/طاقة/تبريد/فوز/جوائز مرة واحدة", () => {
  const { eng, currency, events } = setup();
  const war = startWar(eng);
  const t0 = Date.now();
  const hit = eng.attack(A, "fire", { now: t0, idempotencyKey: "k1" });
  assert.equal(hit.ok, true); assert.ok(hit.event.amount > 0);
  assert.ok(hit.war.b.hp < hit.war.b.maxHp);
  // تكرار نفس المفتاح: لا ضرر ثانٍ
  const dup = eng.attack(A, "fire", { now: t0, idempotencyKey: "k1" });
  assert.equal(dup.duplicate, true); assert.equal(dup.war.b.hp, hit.war.b.hp);
  // تبريد المهارة
  assert.equal(eng.attack(A, "fire", { now: t0 + 1000 }).ok, false);
  // إنهاء بالوقت: الصقور أقل صحة → الذئاب تفوز، جوائز للمشاركين فقط
  const before = currency.getBalance(A);
  eng.sweep(t0 + 61 * 60 * 1000);
  const done = eng.s.wars[war.id];
  assert.equal(done.status, "finished"); assert.equal(done.result.winnerName, "الذئاب");
  assert.ok(currency.getBalance(A) > before);
  const afterWin = currency.getBalance(A);
  eng.finishWar(done, Date.now(), "time"); // لا جوائز مكررة
  assert.equal(currency.getBalance(A), afterWin);
  assert.ok(events.some((e) => e.type === "war_end"));
});

test("أدوار: العضو لا يتحدى، الضابط يتحدى، القائد فقط يرقّي", () => {
  const { eng } = setup();
  eng.joinClan(C, "الذئاب");
  assert.equal(eng.challenge(C, "الصقور").ok, false);
  assert.equal(eng.setOfficer(C, A).ok, false);
  assert.equal(eng.setOfficer(A, C).ok, true);
  assert.equal(eng.challenge(C, "الصقور").ok, true);
  assert.equal(eng.respondChallenge(B, false).ok, true);
});

test("خزنة: تبرع بمنع تكرار + سقف يومي + ترقية من الخزنة", () => {
  const { eng, currency } = setup();
  const d1 = eng.donate(A, 2000, { idempotencyKey: "d1" });
  assert.equal(d1.ok, true); assert.equal(d1.treasury, 2000);
  const balAfter = currency.getBalance(A);
  assert.equal(eng.donate(A, 2000, { idempotencyKey: "d1" }).duplicate, true);
  assert.equal(currency.getBalance(A), balAfter);
  assert.equal(eng.donate(A, 4000).ok, false); // سقف 5000/يوم
  const up = eng.upgrade(A, "banner", { idempotencyKey: "u1" });
  assert.equal(up.ok, true); assert.equal(up.level, 1); assert.equal(up.treasury, 500);
});

test("موازنة: فارق تصنيف كبير يُرفض وضرر الضربة مسقوف", () => {
  const { eng } = setup();
  eng.s.clans[eng.clanOf(B).id].rating = 2000;
  assert.equal(eng.challenge(A, "الصقور").ok, false);
  eng.s.clans[eng.clanOf(B).id].rating = 1000;
  startWar(eng);
  const hit = eng.attack(A, "fire", {});
  assert.ok(hit.event.amount <= Math.round(hit.war.b.maxHp * 0.08));
});

test("غاتشا: النسب مجموعها 100 والضمان الأقصى عند 30", () => {
  for (const tier of Object.values(GACHA_TIERS)) {
    const sum = tierRates(tier).reduce((s, r) => s + r.pct, 0);
    assert.ok(Math.abs(sum - 100) < 0.2, `${tier.key}: ${sum}`);
  }
  const currency = wallet({ [A]: 500000 });
  const ars = new StandaloneArsenal({ currency, rng: () => 0.999 }); // أسوأ حظ دائمًا
  ars.user(A).gacha.pityCounter = 29; // السحبة 30 = ضمان أقصى
  const res = ars.pull(A, { tier: "ذهبي" });
  assert.equal(res.ok, true);
  assert.ok(["أسطورية", "سرية"].includes(res.pulls[0].rarity));
  assert.equal(ars.user(A).gacha.pityCounter, 0);
});

test("غاتشا: سحب عشري بخصم وضمان ملحمية+ وسجل", () => {
  const currency = wallet({ [A]: 500000 });
  const ars = new StandaloneArsenal({ currency, rng: () => 0.0 }); // دائمًا أول وزن (عادية)
  const res = ars.pull(A, { tier: "ذهبي", count: 10 });
  assert.equal(res.cost, Math.round(3500 * 10 * 0.9));
  assert.ok(["ملحمية", "أسطورية", "سرية"].includes(res.pulls[9].rarity));
  assert.equal(ars.state(A).gacha.history.length, 10);
});

test("سحب الغاتشا عبر العشائر محجوب بتحويل للرسمية: لا خصم ولا سحب", async () => {
  const currency = wallet({ [A]: 50000 });
  const ars = new StandaloneArsenal({ currency });
  const eng = new ClanWarsEngine({ state: emptyState(), currency });
  const svc = createUnifiedService({ engine: eng, arsenal: ars });
  for (const action of ["pull", "favoriteChar", "upgradeChar"]) {
    const r = await svc.action(A, action, { tier: "برونزي", count: 1, uid: "x" }, `old-${action}`);
    assert.equal(r.ok, false, action);
    assert.equal(r.code, "gacha_moved", action);
    assert.equal(r.redirect, "/games/gacha", action);
  }
  assert.equal(currency.getBalance(A), 50000);
  assert.equal(ars.user(A).gacha.totalPulls, 0);
  // حالة الساحة بلا بيانات غاتشا، وسحب الأسلحة باقٍ بمنع تكراره
  const st = svc.state(A);
  assert.equal(st.arsenal.gacha, undefined);
  assert.ok(st.arsenal.weaponPull, "سحب الأسلحة يبقى في تبويب الأسلحة");
  const w1 = await svc.action(A, "weaponPull", { count: 1 }, "wp-1");
  const bal = currency.getBalance(A);
  const w2 = await svc.action(A, "weaponPull", { count: 1 }, "wp-1");
  assert.equal(w1.ok, true); assert.equal(w2.duplicate, true);
  assert.equal(currency.getBalance(A), bal);
});

test("هجرة بلا فقد: سلاح قديم مفرد وشخصيات وعدادات تُحفظ", () => {
  const legacy = {
    weapon: { level: 7 },
    gacha: { characters: [{ id: "gojo" }, { id: "zoro", uid: "keep-me", level: 5 }], pityCounter: 17, starDust: 99, totalPulls: 40 },
  };
  const migrated = migrateLegacyInventory(legacy);
  assert.equal(migrated.weapons[0].level, 7);
  assert.equal(migrated.gacha.characters.length, 2);
  assert.equal(migrated.gacha.characters[1].uid, "keep-me");
  assert.equal(migrated.gacha.pityCounter, 17);
  assert.equal(migrated.gacha.starDust, 99);
  assert.equal(migrated.equippedWeaponUid, migrated.weapons[0].uid);
});

test("تجهيز سلاح أقوى يرفع ضرر قتال العشائر فعليًا + تفكيك", () => {
  const currency = wallet({ [A]: 50000, [B]: 50000 });
  const ars = new StandaloneArsenal({ currency });
  const { eng } = setup({ arsenal: ars });
  // نفس الحرب/الجولة: قارن الضرر قبل/بعد تجهيز سلاح قوي عبر محركين متماثلين
  const dmgWith = (equipStrong) => {
    const c2 = wallet({ [A]: 50000, [B]: 50000 });
    const a2 = new StandaloneArsenal({ currency: c2 });
    const e2 = new ClanWarsEngine({ state: emptyState(), currency: c2, combatProvider: (j) => a2.combatBonus(j) });
    e2.createClan(A, "الذئاب"); e2.createClan(B, "الصقور");
    if (equipStrong) { const bought = a2.buyWeapon(A, "crimson_naginata"); a2.equipWeapon(A, bought.weapon.uid); }
    const w = startWar(e2);
    e2.s.wars[w.id].id = "war_fixed"; // تثبيت بذرة RNG للمقارنة العادلة
    return e2.attack(A, "slash", { now: 1700000000000 }).event.amount;
  };
  assert.ok(dmgWith(true) > dmgWith(false));
  // تفكيك: لا يُفكك المجهّز، ويُفكك غيره مقابل كوكيز+غبار
  const bought = ars.buyWeapon(A, "kunai_blade");
  assert.equal(ars.salvageWeapon(A, ars.user(A).equippedWeaponUid).ok, false);
  const salv = ars.salvageWeapon(A, bought.weapon.uid);
  assert.equal(salv.ok, true); assert.ok(salv.gained > 0 && salv.dust > 0);
  // ترقية سلاح
  const up = ars.upgradeWeapon(A, ars.user(A).equippedWeaponUid);
  assert.equal(up.ok, true); assert.equal(up.weapon.level, 2);
});

test("صدارة وموسم وجدولة حرب", () => {
  const { eng } = setup();
  const now = Date.now();
  assert.equal(eng.challenge(A, "الصقور", { startsInMs: 3600_000, now }).ok, true);
  const res = eng.respondChallenge(B, true, { now });
  assert.equal(res.war.status, "scheduled");
  assert.equal(eng.attack(A, "slash", { now }).ok, false); // لم تبدأ
  eng.sweep(now + 3600_000);
  assert.equal(eng.s.wars[res.war.id].status, "active");
  assert.equal(eng.leaderboard(2).length, 2);
});
