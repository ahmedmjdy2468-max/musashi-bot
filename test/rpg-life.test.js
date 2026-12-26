import test from "node:test";
import assert from "node:assert/strict";
import {
  lifeStatus, farmPlant, farmHarvest, farmExpand, cookDish, eatDish,
  mineOre, chopWood, smithCraft, smithRepair, petAdopt, petCare,
  caveRun, chooseProfession, marketSell, meditate,
  MARKET_DAILY_CAP, DUNGEON_DAILY_RUNS,
} from "../core/rpgLife.js";

const J = "966500000001@s.whatsapp.net";
const T0 = Date.UTC(2026, 11, 27, 0, 0, 0);
function reset(mon = 500) {
  global.db = { users: { [J]: { mon } }, touch() {} };
}
const bal = () => global.db.users[J].mon;
const inv = () => global.db.users[J].rpgLife.inv;

test("farm cycle: seed sink, grow wait, harvest, market sell capped grant", async () => {
  reset();
  const p = await farmPlant(J, "قمح", { now: T0, eventId: "e1" });
  assert.equal(p.ok, true);
  assert.equal(bal(), 490);
  const dup = await farmPlant(J, "قمح", { now: T0, eventId: "e1" });
  assert.equal(dup.duplicate, true);
  assert.equal(bal(), 490, "duplicate message must not debit again");
  const early = await farmHarvest(J, { now: T0 + 60e3 });
  assert.equal(early.ok, false);
  const h = await farmHarvest(J, { now: T0 + 31 * 60e3, rng: () => 0.99 });
  assert.equal(h.ok, true);
  assert.equal(inv().wheat, 2);
  const again = await farmHarvest(J, { now: T0 + 32 * 60e3 });
  assert.equal(again.ok, false, "harvested plot cannot be harvested twice");
  const sell = await marketSell(J, "قمح", "2", { now: T0 + 33 * 60e3, eventId: "s1" });
  assert.equal(sell.ok, true);
  assert.equal(sell.total, 14);
  assert.equal(bal(), 504);
  const sellDup = await marketSell(J, "قمح", "2", { now: T0 + 34 * 60e3, eventId: "s1" });
  assert.equal(sellDup.duplicate, true);
  assert.equal(bal(), 504, "duplicate sale must not mint twice");
});

test("market daily cap: excess produce is kept, not consumed unpaid", async () => {
  reset(0);
  lifeStatus(J, T0);
  inv().pumpkin = 20; // 20*32=640 > cap 250 -> floor(250/32)=7 sold
  const r = await marketSell(J, "يقطين", "الكل", { now: T0 });
  assert.equal(r.ok, true);
  assert.equal(r.qty, 7);
  assert.equal(r.total, 224);
  assert.equal(inv().pumpkin, 13);
  const r2 = await marketSell(J, "يقطين", "1", { now: T0 + 60e3 });
  assert.equal(r2.ok, false, "26 mon left < 32 price");
  assert.equal(inv().pumpkin, 13);
  assert.ok(r.soldToday <= MARKET_DAILY_CAP);
});

test("cooking consumes ingredients, eating restores energy, pie needs iron pot", async () => {
  reset();
  lifeStatus(J, T0);
  inv().wheat = 2; inv().pumpkin = 1;
  const pie = await cookDish(J, "فطيرة", { now: T0, rng: () => 0.99 });
  assert.equal(pie.ok, false);
  assert.equal(inv().pumpkin, 1, "failed cook consumes nothing");
  const bread = await cookDish(J, "خبز", { now: T0, rng: () => 0.99 });
  assert.equal(bread.ok, true);
  assert.equal(inv().wheat, 0);
  assert.equal(inv().bread, 1);
  global.db.users[J].rpgLife.energy = 10;
  const eat = await eatDish(J, "خبز", { now: T0 });
  assert.equal(eat.ok, true);
  assert.equal(eat.energy, 35);
  const eat2 = await eatDish(J, "خبز", { now: T0 });
  assert.equal(eat2.ok, false);
});

test("mining/wood cooldowns and energy gate", async () => {
  reset();
  const m1 = await mineOre(J, { now: T0, rng: () => 0 });
  assert.equal(m1.ok, true);
  assert.ok(inv().stone >= 2);
  const m2 = await mineOre(J, { now: T0 + 60e3, rng: () => 0 });
  assert.equal(m2.ok, false, "cooldown");
  const w1 = await chopWood(J, { now: T0, rng: () => 0 });
  assert.equal(w1.ok, true);
  assert.ok(inv().wood >= 2);
  global.db.users[J].rpgLife.energy = 0;
  global.db.users[J].rpgLife.energyAt = T0;
  const tired = await chopWood(J, { now: T0 + 16 * 60e3, rng: () => 0 });
  assert.equal(tired.ok, false, "energy gate (regen 5 < cost 10)");
});

test("smithing life tools: craft, wear, repair; failed fee refunds materials", async () => {
  reset(0);
  lifeStatus(J, T0);
  Object.assign(inv(), { stone: 3, wood: 2, iron: 4 });
  const pick = await smithCraft(J, "معول_حجر", { now: T0 });
  assert.equal(pick.ok, true);
  const ironPick = await smithCraft(J, "معول_حديد", { now: T0 });
  assert.equal(ironPick.ok, false, "30 mon fee, balance 0");
  assert.equal(inv().iron, 4, "materials refunded");
  global.db.users[J].rpgLife.tools.stonePick.durability = 5;
  inv().stone = 1;
  const poor = await smithRepair(J, "معول_حجر", { now: T0 });
  assert.equal(poor.ok, false);
  global.db.users[J].mon = 50;
  const rep = await smithRepair(J, "معول_حجر", { now: T0 });
  assert.equal(rep.ok, true);
  assert.equal(global.db.users[J].rpgLife.tools.stonePick.durability, 30);
  assert.equal(bal(), 40);
});

test("pet adopt/care: cost sink, feeding consumes food, no second pet", async () => {
  reset();
  const a = await petAdopt(J, "قط", "سحابة", { now: T0, eventId: "p1" });
  assert.equal(a.ok, true);
  assert.equal(bal(), 450);
  const dup = await petAdopt(J, "قط", "سحابة", { now: T0, eventId: "p1" });
  assert.equal(dup.duplicate, true);
  assert.equal(bal(), 450);
  const second = await petAdopt(J, "كلب", "برق", { now: T0 });
  assert.equal(second.ok, false);
  const hungry = await petCare(J, "feed", { now: T0 });
  assert.equal(hungry.ok, false, "no food in inventory");
  inv().wheat = 1;
  const fed = await petCare(J, "feed", { now: T0 });
  assert.equal(fed.ok, true);
  assert.equal(inv().wheat, 0);
  assert.equal(fed.pet.hunger, 100);
  const play = await petCare(J, "play", { now: T0 });
  assert.equal(play.ok, true);
  const play2 = await petCare(J, "play", { now: T0 + 60e3 });
  assert.equal(play2.ok, false, "play cooldown");
});

test("cave PvE: capped runs, cooldown, failure loses no mon/items", async () => {
  reset(100);
  const win = await caveRun(J, 1, { now: T0, rng: () => 0 });
  assert.equal(win.ok, true);
  assert.equal(win.success, true);
  assert.equal(win.mon, 15);
  assert.equal(bal(), 115);
  const cool = await caveRun(J, 1, { now: T0 + 60e3, rng: () => 0 });
  assert.equal(cool.ok, false, "1h cooldown");
  // failure: rng sequence foe pick then high roll
  let calls = 0;
  const failRng = () => (++calls === 1 ? 0 : 0.999);
  const before = bal();
  const fail = await caveRun(J, 3, { now: T0 + 61 * 60e3, rng: failRng });
  assert.equal(fail.ok, true);
  assert.equal(fail.success, false);
  assert.equal(bal(), before, "no mon lost on failure");
  // exhaust daily runs
  global.db.users[J].rpgLife.dungeonRuns = DUNGEON_DAILY_RUNS;
  const capped = await caveRun(J, 1, { now: T0 + 3 * 3600e3, rng: () => 0 });
  assert.equal(capped.ok, false);
});

test("profession progression distinct from bank job: xp, switch cooldown, xp kept", async () => {
  reset();
  const choose = await chooseProfession(J, "مزارع", { now: T0 });
  assert.equal(choose.ok, true);
  await farmPlant(J, "قمح", { now: T0 });
  const st = lifeStatus(J, T0);
  assert.equal(st.profession.xp, 5);
  const swap = await chooseProfession(J, "طباخ", { now: T0 + 60e3 });
  assert.equal(swap.ok, false, "24h switch cooldown");
  const swap2 = await chooseProfession(J, "طباخ", { now: T0 + 25 * 3600e3 });
  assert.equal(swap2.ok, true);
  const back = await chooseProfession(J, "مزارع", { now: T0 + 50 * 3600e3 });
  assert.equal(back.ok, true);
  assert.equal(back.profession.xp, 5, "farmer xp preserved");
});

test("plot expansion sink and meditation cooldown/energy", async () => {
  reset();
  const ex = await farmExpand(J, { now: T0, eventId: "x1" });
  assert.equal(ex.ok, true);
  assert.equal(ex.plotCount, 4);
  assert.equal(bal(), 350);
  const dup = await farmExpand(J, { now: T0, eventId: "x1" });
  assert.equal(dup.duplicate, true);
  assert.equal(bal(), 350);
  lifeStatus(J, T0);
  global.db.users[J].rpgLife.energy = 10;
  const med = await meditate(J, { now: T0 });
  assert.equal(med.ok, true);
  assert.equal(med.energy, 35);
  const med2 = await meditate(J, { now: T0 + 60e3 });
  assert.equal(med2.ok, false);
});

test("insufficient balance: planting and adoption debit nothing", async () => {
  reset(5);
  const p = await farmPlant(J, "قمح", { now: T0 });
  assert.equal(p.ok, false);
  assert.equal(bal(), 5);
  assert.equal(lifeStatus(J, T0).plots.length, 0);
  const a = await petAdopt(J, "قط", "سحابة", { now: T0 });
  assert.equal(a.ok, false);
  assert.equal(bal(), 5);
});
