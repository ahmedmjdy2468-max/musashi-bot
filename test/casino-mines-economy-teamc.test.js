/**
 * ألغام لصالح اللاعب — إعادة بناء نظيفة لـPR #91 فوق main:
 * - مضاعف max(1.18^k, ceil(102/P)/100) بسقف ×250، P=C(22,k)/C(25,k).
 * - الدفع ceil: EV الدفع الفعلي ≥102% لكل رهان 50..20000 وكل k≤20.
 * - سحب تلقائي إجباري عند 20 (ذيل 21/22 مُسقَّف وEV منهار صراحةً).
 * - roundId مشروط في الكشف/السحب + idempotency برد قابل للإعادة.
 * - فحص المستخدم/سقف الرصيد/نتيجة الإيداع قبل حذف الجولة.
 * - خلط CSPRNG، ومدخلات k شاذة تُرفض صراحةً.
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";
process.env.GAMES_URL ||= "https://casino.example.com";

import {
  minesMultiplier, minesSurvivalProbability, minesPayout,
  minesStartShared, minesRevealShared, minesCashoutShared, getMinesState,
  resetCasinoRate,
  MINES_GROWTH, MINES_MAX_MULT, MINES_RTP, MINES_SAFE, MINES_SIZE,
  MINES_AUTO_CASHOUT_AT, CASINO_MIN_BET, CASINO_MAX_BET,
} from "../core/casino.js";
import { MAX_BALANCE } from "../lib/economy/currency.js";

const readRepo = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
let seq = 0;
const freshJid = () => `9665000010${String(++seq).padStart(2, "0")}@s.whatsapp.net`;

function setupDb(jid, cookies = 1_000_000) {
  global.db = {
    users: { [jid]: { name: "مختبر", cookies } },
    groups: {},
    settings: {},
    bank: { accounts: {}, stats: { transfers: 0, transferred: 0 }, loans: {} },
    touch: () => {},
    flushSync: () => {},
  };
}
const balance = (jid) => global.db.users[jid].mon ?? global.db.users[jid].cookies;
const safeTiles = (jid) => {
  const mines = global.db.games.mines[jid].mines;
  return [...Array(MINES_SIZE).keys()].filter((p) => !mines.includes(p)).map((p) => p + 1);
};
function seedRound(jid, { bet = 100, mines = [22, 23, 24], revealed = [], id = "seeded-round-id-0001" } = {}) {
  global.db.games ??= {};
  global.db.games.mines = { [jid]: { active: true, id, bet, mines, revealed, startedAt: Date.now() } };
  return id;
}

test("EV الدفع الفعلي (ceil) ≥102% لكل رهان 50..20000 وكل k حتى 20", () => {
  for (let k = 1; k <= MINES_AUTO_CASHOUT_AT; k++) {
    const p = minesSurvivalProbability(k);
    assert.ok(p * minesMultiplier(k) >= MINES_RTP - 1e-12, `k=${k} mult EV`);
    for (let bet = CASINO_MIN_BET; bet <= CASINO_MAX_BET; bet++) {
      const ev = (p * minesPayout(bet, k)) / bet;
      assert.ok(ev >= MINES_RTP - 1e-12, `bet=${bet} k=${k} payout EV=${ev}`);
    }
  }
  // حالة floor الأسوأ سابقًا: رهان 51 وk=11 كان يدفع 328 (EV ‏101.78%)
  assert.equal(minesMultiplier(11), 6.45);
  assert.equal(minesPayout(51, 11), 329);
});

test("المضاعف لا يقل عن القديم، متزايد حتى السقف، وأمثل k=6 لم يتغير", () => {
  let prev = 1;
  let bestK = 0;
  let bestEv = 0;
  for (let k = 1; k <= MINES_SAFE; k++) {
    const mult = minesMultiplier(k);
    const legacy = Math.min(100, Math.round(MINES_GROWTH ** k * 100) / 100);
    assert.ok(mult >= legacy, `k=${k}`);
    if (prev < MINES_MAX_MULT) assert.ok(mult > prev, `k=${k} not increasing`);
    else assert.equal(mult, MINES_MAX_MULT, `k=${k} must stay at cap`);
    assert.ok(mult <= MINES_MAX_MULT);
    prev = mult;
    if (k <= MINES_AUTO_CASHOUT_AT) {
      const ev = minesSurvivalProbability(k) * mult;
      if (ev > bestEv) { bestEv = ev; bestK = k; }
    }
  }
  assert.equal(bestK, 6);
  assert.equal(minesMultiplier(6), 2.7);
  assert.equal(minesMultiplier(20), 234.6);
  assert.equal(minesMultiplier(0), 1);
  assert.equal(minesSurvivalProbability(0), 1);
  assert.ok(Math.abs(minesSurvivalProbability(1) - 22 / 25) < 1e-12);
  assert.equal(minesPayout(CASINO_MAX_BET, MINES_SAFE), 5_000_000, "أقصى دفع");
});

test("ذيل 21/22 صريح: EV منهار بالسقف، والسحب التلقائي عند 20 يمنع الوصول إليه", async () => {
  assert.equal(minesMultiplier(21), MINES_MAX_MULT);
  assert.equal(minesMultiplier(22), MINES_MAX_MULT);
  const ev21 = minesSurvivalProbability(21) * minesMultiplier(21);
  const ev22 = minesSurvivalProbability(22) * minesMultiplier(22);
  assert.ok(Math.abs(ev21 - 0.4348) < 0.001, `EV21=${ev21}`);
  assert.ok(Math.abs(ev22 - 0.1087) < 0.001, `EV22=${ev22}`);
  // قيمة الاستمرار الشرطية 20→21 و21→22 بنفس الدفع المسقوف
  const cont2021 = (minesSurvivalProbability(21) / minesSurvivalProbability(20)) *
    (minesMultiplier(21) / minesMultiplier(20));
  const cont2122 = minesSurvivalProbability(22) / minesSurvivalProbability(21);
  assert.ok(cont2021 < 0.43, `20->21=${cont2021}`);
  assert.ok(Math.abs(cont2122 - 0.25) < 1e-12);

  // كشف الخانة العشرين = سحب تلقائي إجباري وإغلاق
  const jid = freshJid();
  setupDb(jid);
  const roundId = seedRound(jid, { bet: 100, revealed: [...Array(19).keys()] });
  const before = balance(jid);
  const res = await minesRevealShared(jid, 20, { roundId, requireRoundId: true, idempotencyKey: "tail-reveal-key-0001" });
  assert.equal(res.ok, true, res.error);
  assert.equal(res.revealedCount, 20);
  assert.ok(res.autoCashout, "عند 20 يجب أن يسحب تلقائيًا");
  assert.equal(res.autoCashout.payout, minesPayout(100, 20));
  assert.equal(balance(jid), before + minesPayout(100, 20));
  assert.equal(getMinesState(jid).active, false);
  const after = await minesRevealShared(jid, 21, { roundId, requireRoundId: true, idempotencyKey: "tail-reveal-key-0002" });
  assert.equal(after.ok, false, "لا كشف بعد السحب التلقائي عند 20");

  // جولة قديمة عند 21 تُسوّى فورًا دون كشف (حتى لو ضغطت خانة لغم)
  const jid2 = freshJid();
  setupDb(jid2);
  const legacyId = seedRound(jid2, { bet: 100, revealed: [...Array(21).keys()] });
  const legacy = await minesRevealShared(jid2, 23, { roundId: legacyId, requireRoundId: true, idempotencyKey: "tail-legacy-key-0001" });
  assert.equal(legacy.ok, true, legacy.error);
  assert.equal(legacy.exploded, false);
  assert.equal(legacy.autoCashout.payout, minesPayout(100, 21));
  assert.equal(getMinesState(jid2).active, false);
});

test("تحذير الذيل عند 19 في رد الكشف وحالة الجولة", async () => {
  const jid = freshJid();
  setupDb(jid);
  const roundId = seedRound(jid, { bet: 100, revealed: [...Array(18).keys()] });
  const res = await minesRevealShared(jid, 19, { roundId, requireRoundId: true, idempotencyKey: "warn-reveal-key-0001" });
  assert.equal(res.ok, true, res.error);
  assert.equal(res.revealedCount, 19);
  assert.equal(res.tailWarning, true);
  assert.match(res.message, /سحب تلقائي إجباري/u);
  assert.equal(getMinesState(jid).tailWarning, true);
  assert.equal(getMinesState(jid).autoCashoutAt, MINES_AUTO_CASHOUT_AT);
});

test("roundId: يُعاد عند البدء ويُشترط في الكشف/السحب، والقديم لا يمسّ جولة جديدة", async () => {
  const jid = freshJid();
  setupDb(jid);
  const start = await minesStartShared(jid, 500, { idempotencyKey: "rid-start-key-00001" });
  assert.equal(start.ok, true, start.error);
  assert.ok(start.roundId, "البدء يعيد roundId");
  assert.equal(getMinesState(jid).roundId, start.roundId);
  assert.equal("mines" in start, false, "لا تسريب مواقع عند البدء");
  assert.equal("mines" in getMinesState(jid), false, "لا تسريب مواقع في الحالة");

  const tile = safeTiles(jid)[0];
  const missing = await minesRevealShared(jid, tile, { requireRoundId: true, idempotencyKey: "rid-reveal-key-0001" });
  assert.equal(missing.ok, false);
  assert.equal(missing.code, "round_id_required");
  const wrong = await minesRevealShared(jid, tile, { roundId: "stale-round-id-9999", requireRoundId: true, idempotencyKey: "rid-reveal-key-0002" });
  assert.equal(wrong.ok, false);
  assert.equal(wrong.code, "round_id_mismatch");
  assert.equal(getMinesState(jid).revealedCount, 0, "الكشف الخاطئ لم يمسّ الجولة");

  const reveal = await minesRevealShared(jid, tile, { roundId: start.roundId, requireRoundId: true, idempotencyKey: "rid-reveal-key-0003" });
  assert.equal(reveal.ok, true, reveal.error);
  assert.equal("mines" in reveal, false, "الكشف الآمن لا يكشف الألغام");
  const cash = await minesCashoutShared(jid, { roundId: start.roundId, requireRoundId: true, idempotencyKey: "rid-cash-key-00001" });
  assert.equal(cash.ok, true, cash.error);
  assert.equal(cash.credited, cash.payout);
  assert.equal(cash.cappedByMaxBalance, false);

  // جولة جديدة: إعادة قديمة بمعرّف الجولة السابقة لا تكشف ولا تسحب منها
  const start2 = await minesStartShared(jid, 500, { idempotencyKey: "rid-start-key-00002" });
  assert.equal(start2.ok, true, start2.error);
  assert.notEqual(start2.roundId, start.roundId);
  const staleReveal = await minesRevealShared(jid, safeTiles(jid)[0], { roundId: start.roundId, requireRoundId: true, idempotencyKey: "rid-reveal-key-0004" });
  assert.equal(staleReveal.ok, false);
  assert.equal(staleReveal.code, "round_id_mismatch");
  const staleCash = await minesCashoutShared(jid, { roundId: start.roundId, requireRoundId: true, idempotencyKey: "rid-cash-key-00002" });
  assert.equal(staleCash.ok, false);
  assert.equal(getMinesState(jid).active, true, "الجولة الجديدة سليمة");
  assert.equal(getMinesState(jid).revealedCount, 0);
});

test("idempotency: إعادة بنفس المفتاح تعيد الرد دون تنفيذ ثانٍ، وبصمة مختلفة تعارض", async () => {
  const jid = freshJid();
  setupDb(jid);
  const start = await minesStartShared(jid, 400, { idempotencyKey: "idem-start-key-0001" });
  const afterStart = balance(jid);
  const startReplay = await minesStartShared(jid, 400, { idempotencyKey: "idem-start-key-0001" });
  assert.equal(startReplay.duplicate, true);
  assert.equal(startReplay.roundId, start.roundId);
  assert.equal(balance(jid), afterStart, "إعادة البدء لا تخصم ثانية");
  const conflict = await minesStartShared(jid, 401, { idempotencyKey: "idem-start-key-0001" });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.code, "idempotency_conflict");

  const [t1, t2] = safeTiles(jid);
  const reveal = await minesRevealShared(jid, t1, { roundId: start.roundId, requireRoundId: true, idempotencyKey: "idem-reveal-key-001" });
  assert.equal(reveal.ok, true, reveal.error);
  const revealReplay = await minesRevealShared(jid, t1, { roundId: start.roundId, requireRoundId: true, idempotencyKey: "idem-reveal-key-001" });
  assert.equal(revealReplay.duplicate, true);
  assert.equal(getMinesState(jid).revealedCount, 1, "إعادة الكشف لا تكشف ثانية");
  const revealConflict = await minesRevealShared(jid, t2, { roundId: start.roundId, requireRoundId: true, idempotencyKey: "idem-reveal-key-001" });
  assert.equal(revealConflict.ok, false);
  assert.equal(revealConflict.code, "idempotency_conflict");

  const cash = await minesCashoutShared(jid, { roundId: start.roundId, requireRoundId: true, idempotencyKey: "idem-cash-key-0001" });
  assert.equal(cash.ok, true, cash.error);
  // بدء جولة جديدة ثم إعادة السحب القديم حرفيًا: رد مكرر، لا مساس بالجديدة
  const start2 = await minesStartShared(jid, 400, { idempotencyKey: "idem-start-key-0002" });
  assert.equal(start2.ok, true, start2.error);
  const beforeReplay = balance(jid);
  const cashReplay = await minesCashoutShared(jid, { roundId: start.roundId, requireRoundId: true, idempotencyKey: "idem-cash-key-0001" });
  assert.equal(cashReplay.duplicate, true);
  assert.equal(cashReplay.payout, cash.payout);
  assert.equal(balance(jid), beforeReplay, "إعادة السحب لا تدفع ثانية");
  assert.equal(getMinesState(jid).roundId, start2.roundId, "الجولة الجديدة لم تُمسّ");

  const badKey = await minesCashoutShared(jid, { roundId: start2.roundId, requireRoundId: true, idempotencyKey: "x" });
  assert.equal(badKey.ok, false, "مفتاح قصير/شاذ مرفوض");
});

test("تزامن وسحب مزدوج: دفع واحد فقط", async () => {
  const jid = freshJid();
  setupDb(jid);
  const start = await minesStartShared(jid, 300, { idempotencyKey: "conc-start-key-0001" });
  await minesRevealShared(jid, safeTiles(jid)[0], { roundId: start.roundId, requireRoundId: true, idempotencyKey: "conc-reveal-key-001" });
  const before = balance(jid);
  const [a, b] = await Promise.all([
    minesCashoutShared(jid, { roundId: start.roundId, requireRoundId: true, idempotencyKey: "conc-cash-key-0001" }),
    minesCashoutShared(jid, { roundId: start.roundId, requireRoundId: true, idempotencyKey: "conc-cash-key-0002" }),
  ]);
  assert.equal([a, b].filter((r) => r.ok).length, 1, "سحب متزامن واحد ينجح فقط");
  const paid = (a.ok ? a : b).payout;
  assert.equal(balance(jid), before + paid, "دُفع مرة واحدة");
  const again = await minesCashoutShared(jid, { roundId: start.roundId, requireRoundId: true, idempotencyKey: "conc-cash-key-0003" });
  assert.equal(again.ok, false, "سحب مزدوج متسلسل مرفوض");
  assert.equal(balance(jid), before + paid);
});

test("فشل الإيداع: مستخدم مفقود أو قصّ MAX_BALANCE يُبقي الجولة ولا يُعلن مبلغًا لم يصل", async () => {
  // مستخدم مفقود
  const jid = freshJid();
  setupDb(jid);
  const roundId = seedRound(jid, { bet: 100, revealed: [0] });
  delete global.db.users[jid];
  const missing = await minesCashoutShared(jid, { roundId, requireRoundId: true, idempotencyKey: "credit-cash-key-001" });
  assert.equal(missing.ok, false);
  assert.equal(missing.code, "user_missing");
  assert.equal(getMinesState(jid).active, true, "الجولة لم تُحذف");
  global.db.users[jid] = { name: "مختبر", cookies: 1000 };
  const recovered = await minesCashoutShared(jid, { roundId, requireRoundId: true, idempotencyKey: "credit-cash-key-002" });
  assert.equal(recovered.ok, true, recovered.error);
  assert.equal(recovered.credited, minesPayout(100, 1));

  // قصّ سقف الرصيد عند السحب اليدوي
  const jid2 = freshJid();
  setupDb(jid2, MAX_BALANCE - 10);
  const roundId2 = seedRound(jid2, { bet: 100, revealed: [0] });
  const capped = await minesCashoutShared(jid2, { roundId: roundId2, requireRoundId: true, idempotencyKey: "credit-cash-key-003" });
  assert.equal(capped.ok, false);
  assert.equal(capped.code, "payout_exceeds_balance_cap");
  assert.equal(capped.nominalPayout, minesPayout(100, 1));
  assert.equal(balance(jid2), MAX_BALANCE - 10, "لا إيداع جزئي صامت");
  assert.equal(getMinesState(jid2).active, true, "الجولة محفوظة حتى يفرّغ رصيده");
  global.db.users[jid2] = { name: "مختبر", cookies: 1000 };
  const afterFree = await minesCashoutShared(jid2, { roundId: roundId2, requireRoundId: true, idempotencyKey: "credit-cash-key-004" });
  assert.equal(afterFree.ok, true, afterFree.error);
  assert.equal(afterFree.credited, minesPayout(100, 1));

  // قصّ السقف عند السحب التلقائي (20): الجولة تبقى عند 20 ثم تُسوّى بالسحب
  const jid3 = freshJid();
  setupDb(jid3, MAX_BALANCE - 10);
  const roundId3 = seedRound(jid3, { bet: 50, revealed: [...Array(19).keys()] });
  const autoCapped = await minesRevealShared(jid3, 20, { roundId: roundId3, requireRoundId: true, idempotencyKey: "credit-reveal-key-01" });
  assert.equal(autoCapped.ok, false);
  assert.equal(autoCapped.code, "payout_exceeds_balance_cap");
  assert.equal(getMinesState(jid3).active, true);
  assert.equal(getMinesState(jid3).revealedCount, 20);
  global.db.users[jid3] = { name: "مختبر", cookies: 1000 };
  const settled = await minesCashoutShared(jid3, { roundId: roundId3, requireRoundId: true, idempotencyKey: "credit-cash-key-005" });
  assert.equal(settled.ok, true, settled.error);
  assert.equal(settled.credited, minesPayout(50, 20));
});

test("مدخلات k شاذة وحدود رهان صارمة وحالة متلاعبة", async () => {
  for (const k of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, MINES_SAFE + 1, "3", null, undefined]) {
    assert.throws(() => minesMultiplier(k), RangeError, `k=${String(k)}`);
    assert.throws(() => minesSurvivalProbability(k), RangeError, `k=${String(k)}`);
    assert.throws(() => minesPayout(100, k), RangeError, `k=${String(k)}`);
  }
  for (const bet of [CASINO_MIN_BET - 1, CASINO_MAX_BET + 1, 50.5, Number.NaN]) {
    assert.throws(() => minesPayout(bet, 1), RangeError, `bet=${String(bet)}`);
  }

  const jid = freshJid();
  setupDb(jid);
  assert.equal((await minesStartShared(jid, CASINO_MIN_BET - 1)).ok, false);
  assert.equal((await minesStartShared(jid, CASINO_MAX_BET + 1)).ok, false);
  const start = await minesStartShared(jid, 100, { idempotencyKey: "valid-start-key-001" });
  assert.equal(start.ok, true, start.error);
  for (const tile of [0, MINES_SIZE + 1, [5], "5.5", -5]) {
    const bad = await minesRevealShared(jid, tile, { roundId: start.roundId, requireRoundId: true, idempotencyKey: `valid-tile-key-${String(tile).length}0${Math.abs(Number(tile) || 0)}` });
    assert.equal(bad.ok, false, `tile=${String(tile)}`);
  }
  const tile = safeTiles(jid)[0];
  assert.equal((await minesRevealShared(jid, tile, { roundId: start.roundId, requireRoundId: true, idempotencyKey: "valid-reveal-key-01" })).ok, true);
  const dup = await minesRevealShared(jid, tile, { roundId: start.roundId, requireRoundId: true, idempotencyKey: "valid-reveal-key-02" });
  assert.equal(dup.ok, false, "كشف مكرر مرفوض");

  // حالة متلاعبة (ألغام مكررة) لا تدفع
  const jid2 = freshJid();
  setupDb(jid2);
  const badId = seedRound(jid2, { bet: 100, mines: [1, 1, 2], revealed: [0] });
  const before = balance(jid2);
  const tampered = await minesCashoutShared(jid2, { roundId: badId, requireRoundId: true, idempotencyKey: "valid-cash-key-0001" });
  assert.equal(tampered.ok, false);
  assert.equal(balance(jid2), before, "حالة متلاعبة لا تدفع");
});

test("عشوائية CSPRNG ونصوص العميل والبطاقة والترويسة بلا ادعاء ×1.18 لكل خانة", () => {
  const core = readRepo("core/casino.js");
  const minesSection = core.slice(core.indexOf("ألغام ═"));
  assert.match(minesSection, /randomInt\(i \+ 1\)/u, "خلط Fisher-Yates بـcrypto.randomInt");
  assert.equal(minesSection.includes("Math.random"), false, "لا Math.random في الألغام");
  assert.match(core, /LID/u, "حد هوية LID/PN موثق");
  assert.match(core, /عملية واحدة/u, "حد القفل بالذاكرة موثق");

  const html = readRepo("lib/webgames/mines.html");
  assert.match(html, /dir="rtl"/u);
  assert.match(html, /سحب تلقائي إجباري/u);
  assert.match(html, /tailWarn/u, "تحذير ذيل في العميل");
  assert.match(html, /roundId/u);
  assert.match(html, /idempotencyKey/u);
  assert.equal(html.includes("كل خانة آمنة ×1.18"), false);

  const card = readRepo("modules/games/casino.js");
  assert.match(card, /سحب تلقائي إجباري/u);
  assert.equal(card.includes("كل خانة آمنة ترفع المضاعف ×1.18"), false);
  assert.equal(core.includes("كل خانة آمنة ترفع المضاعف ×1.18"), false);
});

test("معالج الويب: auth وroundId/idempotency إلزاميان وrate ‏20/دقيقة مشترك", async () => {
  const jid = freshJid();
  setupDb(jid);
  resetCasinoRate();
  const { handleGamesWebRequest } = await import("../lib/gamesWeb.js");
  const { signScopedWebToken } = await import("../lib/bank/webToken.js");
  const server = http.createServer((req, res) => {
    handleGamesWebRequest(req, res).catch(() => {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "خطأ داخلي" }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const post = (payload) => new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port: server.address().port, path: "/api/casino/mines", method: "POST", headers: { Connection: "close", "Content-Type": "application/json" } },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => resolve({ status: res.statusCode, json: JSON.parse(data) }));
      }
    );
    req.on("error", reject);
    req.end(JSON.stringify(payload));
  });
  try {
    const token = signScopedWebToken({ u: jid, c: "120363000000000022@g.us", scope: "casino" });
    const forged = await post({ token: "مزوّر", action: "start", amount: 100, idempotencyKey: "http-start-key-0001" });
    assert.equal(forged.status, 401, "توكن مزوّر مرفوض");

    const noKey = await post({ token, action: "start", amount: 100 });
    assert.equal(noKey.status, 400);
    assert.equal(noKey.json.code, "idempotency_key_required");

    const start = await post({ token, action: "start", amount: 100, idempotencyKey: "http-start-key-0002" });
    assert.equal(start.status, 200, start.json.error);
    assert.ok(start.json.roundId);

    const noRound = await post({ token, action: "reveal", tile: safeTiles(jid)[0], idempotencyKey: "http-reveal-key-001" });
    assert.equal(noRound.status, 400);
    assert.equal(noRound.json.code, "round_id_required");
    const wrongRound = await post({ token, action: "reveal", tile: safeTiles(jid)[0], roundId: "stale-round-id-9999", idempotencyKey: "http-reveal-key-002" });
    assert.equal(wrongRound.status, 400);
    assert.equal(wrongRound.json.code, "round_id_mismatch");

    const reveal = await post({ token, action: "reveal", tile: safeTiles(jid)[0], roundId: start.json.roundId, idempotencyKey: "http-reveal-key-003" });
    assert.equal(reveal.status, 200, reveal.json.error);
    const cash = await post({ token, action: "cashout", roundId: start.json.roundId, idempotencyKey: "http-cash-key-00001" });
    assert.equal(cash.status, 200, cash.json.error);
    const beforeReplay = balance(jid);
    const cashReplay = await post({ token, action: "cashout", roundId: start.json.roundId, idempotencyKey: "http-cash-key-00001" });
    assert.equal(cashReplay.status, 200);
    assert.equal(cashReplay.json.duplicate, true);
    assert.equal(balance(jid), beforeReplay, "إعادة ويب لا تدفع ثانية");

    resetCasinoRate();
    let last = null;
    for (let i = 0; i < 20; i++) {
      last = await post({ token, action: "start", amount: 50, idempotencyKey: `http-rate-key-${String(i).padStart(4, "0")}` });
      assert.notEqual(last.status, 429, `عملية ${i + 1} ضمن الحد`);
    }
    const over = await post({ token, action: "start", amount: 50, idempotencyKey: "http-rate-key-9999" });
    assert.equal(over.status, 429, "العملية 21 في الدقيقة تُرفض");
  } finally {
    server.close();
    resetCasinoRate();
  }
});
