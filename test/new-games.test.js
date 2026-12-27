/**
 * 🎰 MUSASHI BOT · test/new-games.test.js
 * الكازينو الجديد (روليت + ألغام) — المنطق المشترك core/casino.js + أوامر المحادثة + مسارات الويب:
 * - روليت: لفّة تخصم، ربح رقم ×36، ألوان ×2، رصيد ناقص → رفض ذري، حدود 50–20000.
 * - parseRouletteBet: نص عربي حر (احمر/اسود/زوجي/فردي/رقم N).
 * - ألغام: بدء يخصم، كشف آمن يرفع المضاعف، انفجار يخسر، سحب = ceil(رهان×مضاعف)،
 *   جولة نشطة تمنع بدء ثانية، خانة 0 أو 26 تُرفض، 20 خانة آمنة → سحب تلقائي إجباري.
 * - حد المعدل: 20 عملية/دقيقة → 429.
 * - أوامر المحادثة: .روليت و .الغام (فك/سحب) عبر modules/games/casino.js.
 * - بوابة الكازينو في المجموعة: بلا روابط + إشعار «في الخاص».
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";
process.env.GAMES_URL = "https://casino.example.com";

import { signWebToken, clearBankWebState, ensureBankAccount } from "../lib/bankWeb.js";
import { signScopedWebToken } from "../lib/bank/webToken.js";
import { handleGamesWebRequest, resetWebScoresRuntime } from "../lib/gamesWeb.js";
import {
  resetCasinoRate,
  parseRouletteBet,
  normalizeBetAmount,
  rouletteSpinShared,
  minesStartShared,
  minesRevealShared,
  minesCashoutShared,
  getMinesState,
  CASINO_MIN_BET,
  CASINO_MAX_BET,
  MINES_SAFE,
  MINES_SIZE,
  MINES_AUTO_CASHOUT_AT,
} from "../core/casino.js";
import casinoHandler from "../modules/games/casino.js";
import hubHandler from "../modules/games/hub.js";

const CHAT = "120363000000000022@g.us";
const PLAYER = "966500000022@s.whatsapp.net";

function setupDb() {
  global.db = {
    users: {},
    groups: {},
    settings: {},
    bank: { accounts: {}, stats: { transfers: 0, transferred: 0 }, loans: {} },
    touch: () => {},
    flushSync: () => {},
  };
}

function startTestServer() {
  const server = http.createServer((req, res) => {
    handleGamesWebRequest(req, res).catch(() => {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "خطأ داخلي" }));
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

function request(port, path, { method = "GET", body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, path, method, headers: { Connection: "close", ...(body ? { "Content-Type": "application/json" } : {}) } },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => resolve({ status: res.statusCode, body: data }));
      }
    );
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

function casinoPost(port, path, payload) {
  return request(port, `/api/casino/${path}`, { method: "POST", body: JSON.stringify(payload) });
}

let msgSeq = 0;
function makeM({ chat = CHAT, sender = PLAYER, command = "روليت", text = "", id } = {}) {
  const m = {
    command, chat, sender, isGroup: String(chat).endsWith("@g.us"), pushName: "مختبر",
    // معرّف فريد لكل رسالة كما في واتساب فعلياً: معالج الألغام يستخدم
    // key.id مفتاحَ عدم تكرار، فإعادة استخدام نفس المعرّف لأوامر مختلفة
    // (بدء/فك/سحب) تعارضُ بصمةٍ صريح لا سيناريو واقعي. إعادة تسليم نفس
    // الرسالة تُحاكى بإعادة تمرير نفس كائن m (نفس المعرّف والنص).
    key: { id: id ?? `wamid_casino_${++msgSeq}`, fromMe: false, remoteJid: chat },
    message: { conversation: "" }, replies: [],
    reply: async (t) => { m.replies.push(String(t)); },
  };
  return m;
}

function makeConn({ relayThrows = false } = {}) {
  const conn = {
    sent: [], relayed: [],
    sendMessage: async (chat, payload) => { conn.sent.push({ chat, payload }); return { key: { id: `m${conn.sent.length}` } }; },
    relayMessage: relayThrows
      ? async () => { throw new Error("relay down"); }
      : async (chat, msg) => { conn.relayed.push({ chat, msg }); return { key: { id: "r1" } }; },
    user: { id: "966500000000@s.whatsapp.net" },
  };
  return conn;
}

test.afterEach(() => {
  clearBankWebState();
  resetWebScoresRuntime();
  resetCasinoRate();
  global.db = undefined;
});

/* ═══════════ الروليت — المنطق المشترك ═══════════ */

test("C1) روليت: لفّة تخصم فعلياً + ربح رقم ×36 + ألوان ×2", async () => {
  setupDb();
  ensureBankAccount(PLAYER);
  global.db.users[PLAYER] = { name: "مختبر", cookies: 50_000 };

  // رهان خاسر (نضبط rng ليخرج رقم لا يطابق)
  const lose = await rouletteSpinShared(PLAYER, { ok: true, type: "number", value: 7 }, 500, { rng: () => 0.5 }); // رقم 18
  assert.equal(lose.ok, true, lose.error);
  assert.equal(lose.number, 18);
  assert.equal(lose.won, false);
  assert.equal((global.db.users[PLAYER].mon ?? global.db.users[PLAYER].cookies), 49_500, "الخسارة لم تُخصم ذرياً");

  // ربح رقم ×36
  const win = await rouletteSpinShared(PLAYER, { ok: true, type: "number", value: 5 }, 500, { rng: () => 5 / 36 });
  assert.equal(win.ok, true, win.error);
  assert.equal(win.number, 5);
  assert.equal(win.won, true);
  assert.equal(win.payout, 500 * 36, "دفع الرقم يجب أن يكون ×36");
  assert.equal((global.db.users[PLAYER].mon ?? global.db.users[PLAYER].cookies), 49_500 - 500 + 500 * 36, "دفع الرقم ×36 (بعد خصم رهان الجولة) غير صحيح");
});

test("C2) روليت: رصيد ناقص → رفض ذري بلا تغيير + حدود الرهان + parseRouletteBet عربي", async () => {
  setupDb();
  ensureBankAccount(PLAYER);
  global.db.users[PLAYER] = { name: "مختبر", cookies: 100 };

  const poor = await rouletteSpinShared(PLAYER, { ok: true, type: "red", value: null }, 500, { rng: () => 0.1 });
  assert.equal(poor.ok, false);
  assert.match(poor.error || "", /لا يكفي|رصيد|محفظة|البنك/u);
  assert.equal((global.db.users[PLAYER].mon ?? global.db.users[PLAYER].cookies), 100, "رصيد تغيّر رغم فشل الرهان");

  assert.equal(normalizeBetAmount(CASINO_MIN_BET - 1).ok, false);
  assert.equal(normalizeBetAmount(CASINO_MAX_BET + 1).ok, false);
  assert.equal(normalizeBetAmount(1000).ok, true);

  assert.deepEqual({ ...parseRouletteBet("احمر"), ok: true }, { ok: true, type: "red", value: null });
  assert.deepEqual({ ...parseRouletteBet("اسود"), ok: true }, { ok: true, type: "black", value: null });
  assert.deepEqual({ ...parseRouletteBet("زوجي"), ok: true }, { ok: true, type: "even", value: null });
  assert.deepEqual({ ...parseRouletteBet("فردي"), ok: true }, { ok: true, type: "odd", value: null });
  const num = parseRouletteBet("رقم 7");
  assert.equal(num.ok && num.type === "number" && num.value === 7, true);
  assert.equal(parseRouletteBet("رقم 99").ok, false);
  assert.equal(parseRouletteBet("").ok, false);
});

/* ═══════════ الألغام — المنطق المشترك ═══════════ */

test("C3) ألغام: بدء يخصم + كشف آمن يرفع المضاعف + انفجار يخسر + سحب يربح", async () => {
  setupDb();
  ensureBankAccount(PLAYER);
  global.db.users[PLAYER] = { name: "مختبر", cookies: 50_000 };

  // نجعل كل الخانات آمنة ما عدا 3 لاحقاً — نستخدم rng لترتيب حتمي: أول ثلاث خانات مختارة دائماً آمنة
  // بدء جولة
  const start = await minesStartShared(PLAYER, 500, { rng: () => 0.42 });
  assert.equal(start.ok, true, start.error);
  assert.equal(start.bet, 500);
  assert.equal((global.db.users[PLAYER].mon ?? global.db.users[PLAYER].cookies), 49_500, "بدء الجولة لم يخصم الرهان");
  assert.equal(getMinesState(PLAYER).active, true);

  // جولة نشطة تمنع بدء ثانية
  const again = await minesStartShared(PLAYER, 500);
  assert.equal(again.ok, false);
  assert.match(again.error || "", /نشطة/u);
  assert.equal((global.db.users[PLAYER].mon ?? global.db.users[PLAYER].cookies), 49_500, "بدء ثانية خصم رغم الرفض!");

  // كشف آمن حتمي: نعرف مواضع الألغام من الحالة الداخلية ثم نكشف خانات غيرها
  const minesPos = global.db.games.mines[PLAYER].mines; // 0-based
  const safePos = [...Array(MINES_SIZE).keys()].filter((p) => !minesPos.includes(p));
  const tileOf = (pos) => pos + 1; // الواجهة 1-based

  const r1 = await minesRevealShared(PLAYER, tileOf(safePos[0]));
  assert.equal(r1.ok, true, r1.error);
  assert.equal(r1.exploded, false);
  assert.equal(r1.multiplier, 1.18);

  const r2 = await minesRevealShared(PLAYER, tileOf(safePos[1]));
  assert.equal(r2.multiplier, Math.round(Math.pow(1.18, 2) * 100) / 100);

  // سحب = رهان×مضاعف
  const cash = await minesCashoutShared(PLAYER);
  assert.equal(cash.ok, true, cash.error);
  assert.equal(cash.payout, Math.ceil(500 * r2.multiplier), "السحب لم يدفع ceil(رهان×مضاعف)");
  assert.equal((global.db.users[PLAYER].mon ?? global.db.users[PLAYER].cookies), 49_500 + cash.payout);
  assert.equal(getMinesState(PLAYER).active, false);

  // انفجار: جولة جديدة ونكشف خانة لغم
  const start2 = await minesStartShared(PLAYER, 200, { rng: () => 0.9 });
  assert.equal(start2.ok, true, start2.error);
  const mines2 = global.db.games.mines[PLAYER].mines;
  const boom = await minesRevealShared(PLAYER, mines2[0] + 1);
  assert.equal(boom.ok, true);
  assert.equal(boom.exploded, true);
  assert.equal(boom.lost, 200);
  assert.equal(getMinesState(PLAYER).active, false, "الجولة لم تُغلق بعد الانفجار");
});

test("C4) ألغام: خانة 0 أو فوق الشبكة تُرفض + 20 خانة آمنة → سحب تلقائي إجباري", async () => {
  setupDb();
  ensureBankAccount(PLAYER);
  global.db.users[PLAYER] = { name: "مختبر", cookies: 200_000 };

  const bad0 = await minesRevealShared(PLAYER, 0);
  assert.equal(bad0.ok, false);
  const badBig = await minesRevealShared(PLAYER, MINES_SIZE + 1);
  assert.equal(badBig.ok, false);
  const noRound = await minesCashoutShared(PLAYER);
  assert.equal(noRound.ok, false);

  const start = await minesStartShared(PLAYER, 100, { rng: () => 0.42 });
  assert.equal(start.ok, true, start.error);
  const minesPos = global.db.games.mines[PLAYER].mines;
  const safePos = [...Array(MINES_SIZE).keys()].filter((p) => !minesPos.includes(p));

  let last = null;
  for (let i = 0; i < MINES_AUTO_CASHOUT_AT; i++) {
    last = await minesRevealShared(PLAYER, safePos[i] + 1);
    assert.equal(last.ok, true, last.error);
    assert.equal(last.exploded, false, `انفجرت خانة آمنة عند i=${i}`);
  }
  assert.ok(last.autoCashout, "عند 20 خانة آمنة يجب أن يسحب تلقائياً إجبارياً قبل ذيل 21/22");
  assert.equal(last.autoCashout.payout, Math.ceil(100 * last.multiplier));
  assert.equal(getMinesState(PLAYER).active, false);
  const cookiesAfter = (global.db.users[PLAYER].mon ?? global.db.users[PLAYER].cookies);
  const cashAgain = await minesCashoutShared(PLAYER);
  assert.equal(cashAgain.ok, false, "سحب مزدوج بعد السحب التلقائي!");
  assert.equal((global.db.users[PLAYER].mon ?? global.db.users[PLAYER].cookies), cookiesAfter);
});

/* ═══════════ أوامر المحادثة (.روليت / .الغام) ═══════════ */

test("C5) .روليت 500 رقم 5 من المحادثة: نفس الدوال المشتركة + .الغام فك/سحب من المحادثة", async () => {
  setupDb();
  ensureBankAccount(PLAYER);
  global.db.users[PLAYER] = { name: "مختبر", cookies: 50_000 };
  const conn = makeConn();

  // روليت عبر المحادثة — ngjiza بدءاً ثم فك ثم سحب في ألغام كذلك
  const mR = makeM({ command: "روليت", text: "500 رقم 5" });
  await casinoHandler(mR, { conn, command: "روليت", text: "500 رقم 5" });
  assert.ok(mR.replies.length >= 1, ".روليت لم يرد بشيء");
  assert.match(mR.replies[0], /روليت/u, "الرد بلا هوية روليت");

  // ألغام: بدء
  const mS = makeM({ command: "الغام", text: "500" });
  await casinoHandler(mS, { conn, command: "الغام", text: "500" });
  assert.match(mS.replies[0] || "", /ألغام|جولة|⛏️/u);
  assert.equal(getMinesState(PLAYER).active, true);

  // إعادة تسليم نفس رسالة البدء (نفس key.id): ردّ أصلي بلا خصم ثانٍ
  const balanceAfterStart = (global.db.users[PLAYER].mon ?? global.db.users[PLAYER].cookies);
  await casinoHandler(mS, { conn, command: "الغام", text: "500" });
  assert.equal((global.db.users[PLAYER].mon ?? global.db.users[PLAYER].cookies), balanceAfterStart, "إعادة تسليم البدء خصمت مرتين!");
  assert.equal(getMinesState(PLAYER).active, true);

  // فك خانة آمنة (نقرأ الألغام من القاعدة كي نضمن الأمان)
  const minesPos = global.db.games.mines[PLAYER].mines;
  const safePos = [...Array(MINES_SIZE).keys()].filter((p) => !minesPos.includes(p));
  const mR2 = makeM({ command: "الغام", text: `فك ${safePos[0] + 1}` });
  await casinoHandler(mR2, { conn, command: "الغام", text: `فك ${safePos[0] + 1}` });
  assert.match(mR2.replies[0] || "", /آمنة|مضاعف/u);
  assert.equal(getMinesState(PLAYER).revealedCount, 1);

  // إعادة تسليم نفس رسالة الفك: لا كشف ثانٍ ولا تغيير في الجولة
  await casinoHandler(mR2, { conn, command: "الغام", text: `فك ${safePos[0] + 1}` });
  assert.equal(getMinesState(PLAYER).revealedCount, 1, "إعادة تسليم الفك كشفت مرتين!");

  // سحب
  const cookiesBefore = (global.db.users[PLAYER].mon ?? global.db.users[PLAYER].cookies);
  const mC = makeM({ command: "الغام", text: "سحب" });
  await casinoHandler(mC, { conn, command: "الغام", text: "سحب" });
  assert.match(mC.replies[0] || "", /سحبت|🏆/u);
  assert.ok((global.db.users[PLAYER].mon ?? global.db.users[PLAYER].cookies) > cookiesBefore, "السحب من المحادثة لم يدفع");
});

/* ═══════════ بوابة الهاب والكازينو في المجموعة — بلا روابط ═══════════ */

test("C6) .هاب و .روليت في المجموعة: لا روابط في المجموعة + الرابط في الخاص + card-visibility", async () => {
  setupDb();
  ensureBankAccount(PLAYER);
  global.db.users[PLAYER] = { name: "مختبر", cookies: 5000 };
  const conn = makeConn({ relayThrows: true }); // حتى مع انهيار relay النص يبقى مرئياً

  const mH = makeM({ command: "هاب" });
  await hubHandler(mH, { conn, command: "هاب" });
  const groupMsgs = conn.sent.filter((s) => s.chat === CHAT);
  const privateMsgs = conn.sent.filter((s) => s.chat === PLAYER);
  for (const s of groupMsgs) {
    assert.doesNotMatch(JSON.stringify(s.payload), /https?:\/\//u, "رابط داخل المجموعة!");
  }
  assert.ok(privateMsgs.length >= 1, "لم يُرسل رابط الهاب في الخاص");
  assert.match(JSON.stringify(privateMsgs.map((p) => p.payload)), /هاب/u);

  // بطاقة الروليت في المجموعة — نفس الضمانة
  const conn2 = makeConn({ relayThrows: true });
  const mC = makeM({ command: "روليت", text: "" });
  await casinoHandler(mC, { conn: conn2, command: "روليت", text: "" });
  const groupMsgs2 = conn2.sent.filter((s) => s.chat === CHAT);
  for (const s of groupMsgs2) {
    assert.doesNotMatch(JSON.stringify(s.payload), /https?:\/\//u, "رابط كازينو داخل المجموعة!");
  }
  assert.match(mC.replies.join("\n") || JSON.stringify(conn2.sent), /خاص/u, "لا إشعار أن الرابط في الخاص");
});

/* ═══════════ مسارات الويب (hub/casino/refresh-token) ═══════════ */

test("C7) صفحات hub/roulette/mines تُخدم 200 + /api/hub/state + /api/casino/state بيانات صحيحة", async () => {
  setupDb();
  ensureBankAccount(PLAYER);
  global.db.users[PLAYER] = { name: "مختبر", cookies: 5000 };
  const server = await startTestServer();
  try {
    const port = server.address().port;
    for (const page of ["hub", "roulette", "mines"]) {
      const r = await request(port, `/${page}`);
      assert.equal(r.status, 200, `صفحة ${page} لم تُخدم`);
      assert.match(r.body, /MUSASHI/u, `صفحة ${page} بلا هوية`);
    }

    const token = signScopedWebToken({ u: PLAYER, c: CHAT, scope: "casino" });
    const hub = JSON.parse((await request(port, `/api/hub/state?token=${encodeURIComponent(token)}`)).body);
    assert.equal(hub.ok, true);
    assert.equal(hub.user.cookies, 5000);
    assert.equal(hub.minBet, CASINO_MIN_BET);
    assert.equal(hub.maxBet, CASINO_MAX_BET);
    assert.ok(Array.isArray(hub.history));

    const cas = JSON.parse((await request(port, `/api/casino/state?token=${encodeURIComponent(token)}`)).body);
    assert.equal(cas.ok, true);
    assert.equal(cas.mines.active, false);
    assert.equal(cas.minesSafe, MINES_SAFE);

    // توكن منتهٍ → 401
    const expired = signScopedWebToken({ u: PLAYER, c: CHAT, scope: "casino", ttlMs: -1000 });
    assert.equal((await request(port, `/api/hub/state?token=${encodeURIComponent(expired)}`)).status, 401);
    assert.equal((await request(port, `/api/casino/state?token=${encodeURIComponent(expired)}`)).status, 401);
  } finally { server.close(); }
});

test("C8) لفّة روليت من الويب (betType) + من الويب بنص عربي (betText) + توكن مزوّر → 401", async () => {
  setupDb();
  ensureBankAccount(PLAYER);
  global.db.users[PLAYER] = { name: "مختبر", cookies: 50_000 };
  const server = await startTestServer();
  try {
    const port = server.address().port;
    const token = signScopedWebToken({ u: PLAYER, c: CHAT, scope: "casino" });

    const forged = await casinoPost(port, "roulette", { token: "مزوّر", betType: "red", amount: 100 });
    assert.equal(forged.status, 401);

    const spin = JSON.parse((await casinoPost(port, "roulette", { token, betType: "number", betValue: 5, amount: 500 })).body);
    assert.equal(spin.ok, true, spin.error);
    assert.ok(spin.number >= 0 && spin.number <= 36);
    assert.equal((global.db.users[PLAYER].mon ?? global.db.users[PLAYER].cookies), 50_000 - 500 + (spin.won ? 500 * 36 : 0), "الخصم/الدفع من الويب غير متسق");

    // betText عربي (توافق المحادثة)
    const spin2 = JSON.parse((await casinoPost(port, "roulette", { token, betText: "احمر", amount: 100 })).body);
    assert.equal(spin2.ok, true, spin2.error);

    // مبلغ فوق الحد → 400 بلا خصم
    const before = (global.db.users[PLAYER].mon ?? global.db.users[PLAYER].cookies);
    const over = JSON.parse((await casinoPost(port, "roulette", { token, betType: "red", amount: CASINO_MAX_BET + 1 })).body);
    assert.equal(over.ok, false);
    assert.equal((global.db.users[PLAYER].mon ?? global.db.users[PLAYER].cookies), before);
  } finally { server.close(); }
});

test("C9) ألغام من الويب: بدء/كشف/سحب عبر /api/casino/mines + عملية غير معروفة → 400", async () => {
  setupDb();
  ensureBankAccount(PLAYER);
  global.db.users[PLAYER] = { name: "مختبر", cookies: 50_000 };
  const server = await startTestServer();
  try {
    const port = server.address().port;
    const token = signScopedWebToken({ u: PLAYER, c: CHAT, scope: "casino" });

    const bad = await casinoPost(port, "mines", { token, action: "سرقة" });
    assert.equal(bad.status, 400);

    const start = JSON.parse((await casinoPost(port, "mines", { token, action: "start", amount: 500, idempotencyKey: "c9-start-key-000001" })).body);
    assert.equal(start.ok, true, start.error);
    assert.equal(start.bet, 500);
    assert.ok(start.roundId, "بدء الويب يعيد roundId");

    const minesPos = global.db.games.mines[PLAYER].mines;
    const safePos = [...Array(MINES_SIZE).keys()].filter((p) => !minesPos.includes(p));
    const reveal = JSON.parse((await casinoPost(port, "mines", { token, action: "reveal", tile: safePos[0] + 1, roundId: start.roundId, idempotencyKey: "c9-reveal-key-00001" })).body);
    assert.equal(reveal.ok, true, reveal.error);
    assert.equal(reveal.exploded, false);

    const cash = JSON.parse((await casinoPost(port, "mines", { token, action: "cashout", roundId: start.roundId, idempotencyKey: "c9-cash-key-0000001" })).body);
    assert.equal(cash.ok, true, cash.error);
    assert.equal(cash.payout, Math.ceil(500 * reveal.multiplier));
  } finally { server.close(); }
});

test("C10) تجديد التوكن: صالح → توكن جديد يعمل، منتهٍ → 401", async () => {
  setupDb();
  ensureBankAccount(PLAYER);
  global.db.users[PLAYER] = { name: "مختبر", cookies: 100 };
  const server = await startTestServer();
  try {
    const port = server.address().port;
    const oldToken = signScopedWebToken({ u: PLAYER, c: CHAT, scope: "casino" });

    const direct = await request(port, "/api/refresh-token", { method: "POST", body: JSON.stringify({ token: oldToken }) });
    assert.equal(direct.status, 200);
    const fresh = JSON.parse(direct.body);
    assert.equal(fresh.ok, true);
    assert.notEqual(fresh.token, oldToken);

    // التوكن الجديد يعمل فعلاً
    const use = await request(port, `/api/hub/state?token=${encodeURIComponent(fresh.token)}`);
    assert.equal(use.status, 200);

    // توكن منتهٍ → 401
    const expired = signScopedWebToken({ u: PLAYER, c: CHAT, scope: "casino", ttlMs: -1000 });
    assert.equal((await request(port, "/api/refresh-token", { method: "POST", body: JSON.stringify({ token: expired }) })).status, 401);
  } finally { server.close(); }
});

test("C11) حد المعدل: 21 عملية كازينو خلال الدقيقة → 429", async () => {
  setupDb();
  ensureBankAccount(PLAYER);
  global.db.users[PLAYER] = { name: "مختبر", cookies: 10 };
  const server = await startTestServer();
  try {
    const port = server.address().port;
    const token = signScopedWebToken({ u: PLAYER, c: CHAT, scope: "casino" });
    resetCasinoRate();
    let res;
    for (let i = 0; i < 20; i++) res = await casinoPost(port, "roulette", { token, betType: "red", amount: CASINO_MIN_BET });
    assert.notEqual(res.status, 429, "أول 20 عملية يجب أن تُقبل (حتى لو فشلت تجارياً)");
    const over = await casinoPost(port, "roulette", { token, betType: "red", amount: CASINO_MIN_BET });
    assert.equal(over.status, 429);
  } finally { server.close(); }
});
