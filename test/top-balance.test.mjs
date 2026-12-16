import test from "node:test";
import assert from "node:assert/strict";
import { buildTop, topWhatsAppText, topCardSvg, netWorthOf, powerOf } from "../lib/bank/leaderboard.js";
import { GACHA, WEAPONS, BANK, savingsDailyInterest, gachaExpectedReturn, weaponSalvageEV, loanCap } from "../lib/economy/balance.js";

function db() {
  return {
    users: {
      "1@s.whatsapp.net": { mon: 1000, level: 10, xp: 5000, name: "أحمد-اختبار" },
      "2@s.whatsapp.net": { mon: 500, level: 12, xp: 8000, name: "بدر-اختبار",
        weapons: { inventory: [{ atk: 40, level: 5 }] }, gacha: { characters: [{ atk: 56, level: 3 }] } },
      "3@s.whatsapp.net": { cookies: 300, level: 3, xp: 600, name: "جابر-اختبار" },
      "9@g.us": { mon: 999_999, level: 99 },
    },
    bank: { accounts: {
      "1@s.whatsapp.net": { balance: 20_000, savings: 10_000, vault: { amount: 5000 } },
      "2@s.whatsapp.net": { balance: 2000, savings: 0, vault: { amount: 0 } },
    }, loans: { "1@s.whatsapp.net": [{ id: "L1", principal: 3000, total: 3360, paid: 360, status: "active" }] } },
    clans: { c1: { rating: 1300, members: ["2@s.whatsapp.net"] } },
  };
}

test("صدارة الأغنياء: ثروة صافية، مجموعات مستبعدة، دين مخصوم", () => {
  const { rows, me } = buildTop(db(), { kind: "rich", me: "3@s.whatsapp.net" });
  assert.equal(rows[0].jid, "1@s.whatsapp.net");
  assert.equal(rows[0].value, 1000 + 20_000 + 10_000 + 5000 - 3000);
  assert.equal(rows[0].medal, "🥇"); assert.equal(rows[1].medal, "🥈"); assert.equal(rows[2].medal, "🥉");
  assert.equal(me.rank, 3); assert.equal(me.value, 300); // cookies قديم يُقرأ
  assert.ok(!rows.some((r) => r.jid.endsWith("@g.us")));
});

test("صدارة الأقوى: أسلحة وشخصيات وعشيرة ترفع القوة", () => {
  const { rows } = buildTop(db(), { kind: "power" });
  assert.equal(rows[0].jid, "2@s.whatsapp.net");
  assert.ok(powerOf(db(), "2@s.whatsapp.net") > 12_000 + 8000);
});

test("نص واتساب: ميداليات واسم آمن وموقعك — بلا منشن برقم (خصوصية)", () => {
  const { text, mentions } = topWhatsAppText(db(), { kind: "rich", me: "3@s.whatsapp.net" });
  assert.match(text, /🥇/); assert.match(text, /أغنى/); assert.match(text, /موقعك|المنصة/);
  assert.deepEqual(mentions, []);
  assert.ok(!/@\d{7,}/.test(text));
  const empty = topWhatsAppText({ users: {} }, {});
  assert.match(empty.text, /لا أحد/);
});

test("بطاقة SVG أصلية بلا أصول خارجية", () => {
  const svg = topCardSvg(db(), { kind: "rich", me: "3@s.whatsapp.net" });
  assert.match(svg, /^<svg/);
  assert.doesNotMatch(svg.replace("http://www.w3.org/2000/svg",""), /https?:\/\//); // xmlns فقط
  assert.match(svg, /أغنى المحاربين/);
});

test("توازن: عوائد غاتشا/تفكيك < 35% — لا حلقات ربح", () => {
  for (const tier of Object.keys(GACHA.tiers)) {
    const r = gachaExpectedReturn(tier);
    assert.ok(r.returnRate < 0.35, `${tier}: ${r.returnRate}`);
    assert.ok(r.ev < r.cost);
  }
  assert.ok(weaponSalvageEV() / WEAPONS.pullCost < 0.35);
});

test("توازن: لا مراجحة قرض→وديعة/خزنة لأي أجل", () => {
  for (const term of BANK.loanTerms) {
    const earn = savingsDailyInterest(10_000) * term.days;
    assert.ok(earn < 10_000 * term.rate, `أجل ${term.days}: كسب ${earn} مقابل فائدة ${10_000 * term.rate}`);
    assert.ok(BANK.vaultBonusPerDay * term.days < term.rate);
  }
  assert.ok(savingsDailyInterest(1_000_000) <= BANK.savingsDailyInterestCap);
});

test("توازن: حدود قرض الحساب الجديد والسقف الصلب", () => {
  assert.equal(loanCap({ level: 20, creditScore: 100, accountAgeDays: 1 }), BANK.loanNewAccountCap);
  assert.ok(loanCap({ level: 50, creditScore: 100, accountAgeDays: 365 }) <= BANK.loanHardCap);
});
