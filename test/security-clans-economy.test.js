/**
 * 🔒 أمان العشائر/الاقتصاد/الغاتشا — بيانات تجريبية فقط:
 * 1) حالة العشائر لا تكشف أرقام أعضاء أي عشيرة ولا خزائن/تحديات الغير.
 * 2) مفاتيح __proto__/constructor/prototype لا تفسد الخزنة ولا تمنح شراءً مجانيًا ولا تعطّل الحرب.
 * 3) رصيد mon + المفتاح القديم يُجمع دائمًا (التساوي لا يبتلع النصف، والغاتشا لا ترى صفرًا).
 * 4) مبالغ/أعداد بأنواع شاذة مرفوضة في كل مسارات هذه المنطقة.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { ClanWarsEngine, emptyState } from "../lib/clanwars/engine.js";
import { StandaloneArsenal } from "../lib/clanwars/arsenal.js";
import { createUnifiedService } from "../lib/clanwars/unified.js";
import { getBalance, setBalance, addBalance, normalizeBalance, migrateUser, migrateDb } from "../lib/economy/currency.js";
import { transferFee, gachaExpectedReturn, savingsDailyInterest } from "../lib/economy/balance.js";
import { gachaBalance, normalizeGachaBalance, tierRates, runGachaPullIdempotent, resetGachaIdemMemory } from "../lib/gachaWebShared.js";

const A = "966500000101@s.whatsapp.net"; // قائد الذئاب
const A2 = "966500000102@s.whatsapp.net"; // عضو الذئاب
const B = "966500000201@s.whatsapp.net"; // قائد الصقور
const B2 = "966500000202@s.whatsapp.net"; // عضو الصقور
const OUTSIDER = "966500000999@s.whatsapp.net";
const PHONES = [A, A2, B, B2, OUTSIDER].flatMap((j) => [j, j.split("@")[0]]);

function wallet(start = {}) {
  const bal = new Map(Object.entries(start));
  return {
    bal,
    getBalance: (j) => bal.get(j) || 0,
    spend: (j, amt) => {
      if (typeof amt !== "number" || !Number.isSafeInteger(amt) || amt <= 0) return { ok: false, error: "مبلغ غير صالح" };
      const b = bal.get(j) || 0;
      if (b < amt) return { ok: false, error: "رصيد غير كافٍ" };
      bal.set(j, b - amt); return { ok: true, balance: b - amt };
    },
    earn: (j, amt) => { const b = (bal.get(j) || 0) + amt; bal.set(j, b); return { ok: true, balance: b }; },
  };
}

const NAMES = { [A]: "أحمد القائد", [A2]: "سارة العضوة", [B]: "خالد الصقر", [B2]: "ليلى الصقر" };
function setup() {
  const currency = wallet({ [A]: 50000, [A2]: 50000, [B]: 50000, [B2]: 50000, [OUTSIDER]: 50000 });
  const eng = new ClanWarsEngine({
    state: emptyState(), currency,
    profileProvider: (jid) => ({ name: NAMES[jid] || "", avatar: jid === A ? "https://example.com/a.png" : null }),
  });
  eng.createClan(A, "الذئاب"); eng.joinClan(A2, "الذئاب");
  eng.createClan(B, "الصقور"); eng.joinClan(B2, "الصقور");
  eng.donate(A, 3000); eng.donate(B, 4000);
  return { eng, currency };
}
const noPhones = (obj, label) => {
  const json = JSON.stringify(obj);
  for (const phone of PHONES) assert.ok(!json.includes(phone), `${label}: تسرب الرقم ${phone}`);
};

/* ───────── 1) الخصوصية ───────── */

test("حالة عضو: لا أرقام لأي عضو، خزنة عشيرته فقط، أسماء/صور فقط", () => {
  const { eng } = setup();
  eng.challenge(B, "الذئاب"); // تحدٍّ وارد لعشيرة A
  const st = eng.stateFor(A);
  noPhones(st, "stateFor(A)");
  // عشيرته: خزنة + أعضاء بالأسماء
  assert.equal(st.clan.treasury, 3000);
  assert.deepEqual(st.clan.memberList.map((m) => m.name).sort(), ["أحمد القائد", "سارة العضوة"].sort());
  assert.equal(st.clan.memberList.find((m) => m.isMe).avatar, "https://example.com/a.png");
  assert.equal(st.clan.leaderName, "أحمد القائد");
  // عشيرة الغير في القائمة: لا خزنة ولا أعضاء ولا قائد
  const other = st.clans.find((c) => c.name === "الصقور");
  assert.equal(other.treasury, undefined);
  assert.equal(other.memberList, undefined);
  assert.equal(other.leader, undefined);
  assert.equal(other.leaderName, undefined);
  assert.equal(other.buildings, undefined);
  assert.equal(other.members, 2); // العدد العام باقٍ
  // الصدارة بلا خزائن
  for (const e of st.leaderboard) assert.equal(e.treasury, undefined);
  // التحدي الوارد ظاهر بلا رقم المُعلن
  assert.equal(st.challenges.length, 1);
  assert.equal(st.challenges[0].by, undefined);
  // السجل: تبرع عشيرته فقط، لا تبرع الصقور بمبلغه
  assert.ok(!st.log.some((l) => l.clanName === "الصقور" && l.amount));
});

test("حالة خارجي بلا عشيرة: لا خزائن ولا تحديات ولا أعضاء إطلاقًا", () => {
  const { eng } = setup();
  eng.challenge(A, "الصقور");
  const st = eng.stateFor(OUTSIDER);
  noPhones(st, "stateFor(outsider)");
  assert.equal(st.clan, null);
  assert.deepEqual(st.challenges, []);
  for (const c of st.clans) {
    assert.equal(c.treasury, undefined, c.name);
    assert.equal(c.memberList, undefined, c.name);
  }
  assert.ok(!st.log.some((l) => l.amount), "لا مبالغ تبرع في سجل الخارجي");
});

test("حرب: المقاتلون والأحداث والجوائز بالأسماء لا بالأرقام", () => {
  const { eng } = setup();
  eng.challenge(A, "الصقور");
  const accepted = eng.respondChallenge(B, true);
  noPhones(accepted, "respondChallenge");
  const hit = eng.attack(A, "slash");
  assert.equal(hit.ok, true);
  noPhones(hit, "attack");
  assert.equal(hit.war.fighters[0].name, "أحمد القائد");
  assert.equal(hit.war.fighters[0].isMe, true);
  const st = eng.stateFor(B2);
  noPhones(st, "stateFor(B2) أثناء الحرب");
  // إنهاء الحرب: الجوائز بالأسماء
  const war = Object.values(eng.s.wars)[0];
  eng.finishWar(war, Date.now(), "time");
  const done = eng.stateFor(A);
  noPhones(done, "stateFor بعد الحرب");
});

/* ───────── 2) المفاتيح الخطرة ───────── */

test("مفاتيح خطرة كمعرّف عشيرة/هدف/مبنى/قطعة/مهارة: رفض بلا تلوث ولا شراء مجاني", () => {
  const { eng, currency } = setup();
  for (const bad of ["__proto__", "constructor", "prototype"]) {
    assert.equal(eng.syncClan({ id: bad, name: "شريرة", leader: A, members: [A] }), null, bad);
    assert.equal(eng.findClan(bad), null, bad);
    assert.equal(eng.challenge(A, bad).ok, false, bad);
    assert.equal(eng.joinClan(OUTSIDER, bad).ok, false, bad);
    assert.equal(eng.upgrade(A, bad).ok, false, `upgrade ${bad}`);
    assert.equal(eng.buyGear(A, "weapon", bad).ok, false, `gear weapon ${bad}`);
    assert.equal(eng.buyGear(A, "armor", bad).ok, false, `gear armor ${bad}`);
    assert.equal(eng.attack(A, bad).ok, false, `attack ${bad}`);
  }
  // لا تلوث للنموذج، والخزنة سليمة، ولم يُخصم شيء
  assert.equal({}.treasury, undefined);
  assert.equal(Object.prototype.treasury, undefined);
  assert.equal(eng.clanOf(A).treasury, 3000);
  assert.equal(currency.getBalance(A), 47000);
  assert.equal(eng.clanOf(A).loadouts[A], undefined);
});

test("حالة محمّلة ملوثة/تالفة تُنظَّف: خزنة NaN ومبانٍ شاذة وحرب بمفاتيح خطرة", () => {
  const state = JSON.parse(`{
    "clans": {
      "__proto__": {"id":"__proto__","name":"ملوثة","treasury":999999},
      "constructor": {"id":"constructor","name":"ملوثة٢"},
      "clan_ok": {"id":"clan_ok","name":"سليمة","leader":"${A}","members":["${A}","__proto__",123],
                  "treasury":"ليس رقمًا","rating":null,"wins":"x",
                  "buildings":{"banner":"__proto__","vault":99,"evil":5},
                  "loadouts":{"__proto__":{"weapon":"dragon"},"${A}":{"weapon":"__proto__","armor":"constructor"}}}
    },
    "wars": {"__proto__": {"id":"__proto__"}, "war_ok": {"id":"war_ok","aId":"clan_ok","bId":"clan_ok","status":"active",
             "hp":{"clan_ok":"x","__proto__":5},"maxHp":{"clan_ok":null},"fighters":{"__proto__":{"attacks":9}}}},
    "challenges": {}, "idem": {"__proto__": {"at":1,"result":{"ok":true}}}, "log": [{"kind":"donate","actor":"${B}","amount":5}, "نص"]
  }`);
  const currency = wallet({ [A]: 50000 });
  const eng = new ClanWarsEngine({ state, currency });
  assert.deepEqual(Object.keys(eng.s.clans), ["clan_ok"]);
  const clan = eng.s.clans.clan_ok;
  assert.equal(clan.treasury, 0); // لا NaN
  assert.ok(Number.isFinite(clan.rating));
  assert.deepEqual(clan.members, [A]);
  assert.equal(clan.buildings.banner, 0);
  assert.equal(clan.buildings.vault, 10); // مقصوص للحد
  assert.equal(clan.buildings.evil, undefined);
  assert.deepEqual(clan.loadouts[A], { weapon: "wooden", armor: "cloth" });
  assert.equal({}.treasury, undefined);
  // التبرع والترقية يعملان بعد التنظيف (لا خزنة معطلة)
  assert.equal(eng.donate(A, 2000).ok, true);
  assert.equal(clan.treasury, 2000);
  assert.equal(eng.upgrade(A, "banner").ok, true);
  assert.ok(Number.isFinite(clan.treasury));
  noPhones(eng.stateFor(A), "stateFor بعد تنظيف حالة ملوثة");
});

test("غاتشا/أسلحة مستقلة: بوابة ومعرّفات خطرة مرفوضة بلا خصم", () => {
  const currency = wallet({ [A]: 50000 });
  const ars = new StandaloneArsenal({ currency });
  for (const bad of ["__proto__", "constructor", "prototype"]) {
    assert.equal(ars.pull(A, { tier: bad }).ok, false, bad);
    assert.equal(ars.buyWeapon(A, bad).ok, false, bad);
    assert.equal(ars.equipWeapon(A, bad).ok, false, bad);
    assert.equal(ars.salvageWeapon(A, bad).ok, false, bad);
    assert.equal(ars.setFavoriteChar(A, bad).ok, false, bad);
  }
  assert.equal(currency.getBalance(A), 50000);
  assert.equal({}.cost, undefined);
  // مستخدم بمفتاح خطر لا يلوث مخزن المستخدمين
  ars.user("__proto__");
  assert.equal(Object.prototype.gacha, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(ars.s.users, "__proto__"), false);
});

/* ───────── 3) توحيد mon + القديم ───────── */

test("الرصيد الموحّد: جمع دائمًا — التساوي لا يبتلع النصف ولا صفر مضلّل", () => {
  assert.equal(getBalance({ mon: 5000, cookies: 5000 }), 10000); // كان 5000
  assert.equal(getBalance({ mon: 7000, cookies: 3000 }), 10000);
  assert.equal(getBalance({ mon: 9000 }), 9000);
  assert.equal(getBalance({ cookies: 9000 }), 9000);
  assert.equal(getBalance({}), 0);
  assert.equal(getBalance({ mon: -500, cookies: 1000 }), 1000); // سالب تالف لا يبتلع السليم
  // الغاتشا ترى ثروة البنك (mon) ولا ترى صفرًا
  assert.equal(gachaBalance({ mon: 8000 }), 8000);
  assert.equal(gachaBalance({ mon: 8000, cookies: 2000 }), 10000);
  const user = { mon: 5000, cookies: 5000 };
  assert.equal(normalizeGachaBalance(user), 10000);
  assert.deepEqual(user, { mon: 10000 }); // طُوي بلا فقد
  assert.equal(normalizeBalance({ cookies: 1234 }), 1234);
});

test("الهجرة: متساويان يُجمعان، وidempotent، وعدّاد اليوم لا يتضاعف", () => {
  const user = { mon: 4000, cookies: 4000, samurai: { dailyBonusMon: 300, dailyBonusCookies: 300 } };
  const r = migrateUser(user);
  assert.equal(user.mon, 8000);
  assert.equal(user.cookies, undefined);
  assert.equal(r.wallet.action, "merged-sum");
  assert.equal(user.samurai.dailyBonusMon, 300); // عدّاد: الأكبر لا الجمع
  assert.equal(migrateUser(user), null); // idempotent
  const db = { users: { [A]: { mon: 1000, cookies: 1000 }, [B]: { cookies: 500 } }, bank: { accounts: {} }, clans: {} };
  const report = migrateDb(db);
  assert.equal(db.users[A].mon, 2000);
  assert.equal(report.walletTotalBefore, 2500);
  assert.equal(report.walletTotalAfter, 2500); // لا فقد ولا طباعة
});

/* ───────── 4) أنواع شاذة ───────── */

test("تبرع/جدولة بأنواع شاذة مرفوضة بلا خصم", () => {
  const { eng, currency } = setup();
  for (const bad of ["100", 10.5, -5, 0, true, [], [100], {}, null, undefined, NaN, Infinity]) {
    assert.equal(eng.donate(A, bad).ok, false, `donate ${String(bad)}`);
  }
  assert.equal(currency.getBalance(A), 47000);
  assert.equal(eng.clanOf(A).treasury, 3000);
  for (const bad of ["3600000", 1.5, -1, true, [], {}]) {
    assert.equal(eng.challenge(A, "الصقور", { startsInMs: bad }).ok, false, `startsInMs ${String(bad)}`);
  }
  assert.equal(eng.challenge(A, "الصقور", { startsInMs: 3600000 }).ok, true);
});

test("عدد سحب شاذ مرفوض في الترسانة والخدمة الموحّدة بلا خصم", async () => {
  const currency = wallet({ [A]: 50000 });
  const ars = new StandaloneArsenal({ currency });
  for (const bad of ["10", 0, 2, -1, 1.5, true, [], {}, null]) {
    assert.equal(ars.pull(A, { tier: "برونزي", count: bad }).ok, false, `pull ${String(bad)}`);
    assert.equal(ars.weaponPull(A, { count: bad }).ok, false, `weaponPull ${String(bad)}`);
  }
  assert.equal(currency.getBalance(A), 50000);
  assert.equal(ars.pull(A, { tier: "برونزي", count: 1 }).ok, true);
  const eng = new ClanWarsEngine({ state: emptyState(), currency });
  const svc = createUnifiedService({ engine: eng, arsenal: ars });
  const before = currency.getBalance(A);
  const bad = await svc.action(A, "weaponPull", { count: "10" }, "bad-count-1");
  assert.equal(bad.ok, false);
  assert.equal(currency.getBalance(A), before);
  // حمولة شاذة النوع لا تنهار ولا تنفّذ
  assert.equal((await svc.action(A, "donate", "نص", "bad-payload-1")).ok, false);
  assert.equal((await svc.action(A, "donate", [100], "bad-payload-2")).ok, false);
});

test("عملة/توازن: أنواع شاذة لا تصنع رصيدًا ولا تمسحه", () => {
  assert.equal(getBalance({ mon: true, cookies: [5000] }), 0);
  assert.equal(getBalance({ mon: {}, cookies: "1e9" }), 0);
  assert.equal(getBalance({ mon: "5000" }), 5000); // نص رقمي صريح مخزّن يُحفظ
  const user = { mon: 3000, cookies: 2000 };
  assert.equal(setBalance(user, "999999"), 5000); // لا مسح ولا كتابة شاذة
  assert.deepEqual(user, { mon: 3000, cookies: 2000 });
  assert.equal(addBalance(user, "100"), 5000);
  assert.equal(addBalance(user, 10.5), 5000);
  assert.equal(addBalance(user, 500), 5500);
  assert.deepEqual(user, { mon: 5500 });
  assert.equal(transferFee("1000"), 0);
  assert.equal(transferFee(1000.5), 0);
  assert.ok(transferFee(1000) > 0);
  assert.equal(gachaExpectedReturn("__proto__"), null);
  assert.equal(gachaExpectedReturn("constructor"), null);
  assert.equal(savingsDailyInterest("10000"), 0);
  assert.deepEqual(tierRates({ weights: { "__proto__": 50, "عادية": "50", "نادرة": 50 } }),
    [{ rarity: "نادرة", badge: "نادرة", pct: 100 }]);
});

test("منع تكرار الغاتشا: مخزن ملوث بمفاتيح خطرة يُنظَّف ولا يُعاد تنفيذ", async () => {
  resetGachaIdemMemory();
  global.db = { gachaWebIdem: JSON.parse('{"__proto__":{"at":1,"result":{"ok":true}}}'), touch() {}, flushSync() {} };
  try {
    let calls = 0;
    const fn = async () => { calls++; return { ok: true, n: calls }; };
    const r1 = await runGachaPullIdempotent(A, "k1", fn);
    const r2 = await runGachaPullIdempotent(A, "k1", fn);
    assert.equal(r1.n, 1);
    assert.equal(r2.duplicate, true);
    assert.equal(calls, 1);
    assert.equal(Object.prototype.hasOwnProperty.call(global.db.gachaWebIdem, "__proto__"), false);
    assert.equal({}.result, undefined);
  } finally {
    global.db = undefined;
    resetGachaIdemMemory();
  }
});
