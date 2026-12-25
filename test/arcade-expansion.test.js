/**
 * ⚔️ MUSASHI BOT · test/arcade-expansion.test.js
 * اختبارات التطوير الكبير للأقسام الثلاثة:
 * - بوابة الغاتشا التفاعلية (غاتشا / سحب_مجاني / حدث) + غاتشا الويب المتحركة (API حقيقية)
 * - الساموراي المطوَّر (تدريب / تبرع_عشيرة / ترقية_عشيرة / شاراتي / سجل_الحرب) + مكافأة مستوى العشيرة في الحرب
 * - ساحة المبارزات المطوَّرة (بطولة / رهان / انتقام) بمخازن جلسات منفصلة تماماً
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

import gachaPortal from "../modules/gacha/gachaPortal.js";
import samuraiV2 from "../modules/samurai/samuraiV2.js";
import duelsV2 from "../modules/duels/duelsV2.js";
import { COMMAND_DOCS } from "../core/commandDocs.js";
import { normalizeArabic } from "../core/normalizeArabic.js";
import {
  registerSamurai,
  createClan,
  getUserClan,
  ensureUserRecord,
} from "../core/samurai.js";
import { pullCharacter } from "../core/gacha.js";
import { getBalance, setBalance } from "../lib/economy/currency.js";
import {
  startGamesWebServer,
  WEB_GAMES,
} from "../lib/gamesWeb.js";
import { signScopedWebToken } from "../lib/bank/webToken.js";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

const CHAT = "120363000000000021@g.us";
const SENDER = "966500000021@s.whatsapp.net";
const OTHER = "966500000022@s.whatsapp.net";

function setupDb() {
  global.db = {
    users: {},
    groups: {},
    settings: {},
    clans: {},
    touch: () => {},
    flushSync: () => {},
  };
  delete global.__mstTournaments;
  delete global.__mstStakeDuels;
}

function makeM(overrides = {}) {
  const replies = [];
  const reacts = [];
  return {
    replies,
    reacts,
    chat: overrides.chat || CHAT,
    sender: overrides.sender || SENDER,
    pushName: overrides.pushName || "أحمد",
    args: overrides.args || [],
    command: overrides.command || "غاتشا",
    text: overrides.text || "",
    isGroup: overrides.isGroup !== undefined ? overrides.isGroup : true,
    mentionedJid: overrides.mentionedJid || [],
    quoted: overrides.quoted || null,
    reply: async (t, opts) => {
      replies.push({ text: t, opts });
      return { key: { id: "reply" } };
    },
    react: async (e) => {
      reacts.push(e);
    },
  };
}

function makeConn() {
  const sent = [];
  return {
    sent,
    sendMessage: async (chat, payload, opts) => {
      sent.push({ chat, payload, opts });
      return { key: { id: "msg" } };
    },
  };
}

function assertDocsAndArabic(mod, name) {
  assert.ok(Array.isArray(mod.command) && mod.command.length, `${name}: command array`);
  assert.equal(mod.register, true, `${name}: register`);
  assert.ok(mod.category, `${name}: category`);
  for (const c of mod.command) {
    assert.doesNotMatch(c, /[a-z]/i, `${name}: command ${c} must be Arabic-only`);
    const doc = COMMAND_DOCS[c];
    assert.ok(doc, `${name}: missing commandDocs entry for ${c}`);
  }
  for (const u of mod.usage || []) {
    const first = String(u).split(/\s+/)[0];
    assert.ok(mod.command.includes(first) || (mod.aliases || []).includes(first), `${name}: usage first word ${first} not in command`);
  }
}

function startTestServer() {
  const { server } = startGamesWebServer({ host: "127.0.0.1", port: 0 });
  return new Promise((resolve) => {
    if (server.listening) return resolve(server);
    server.once("listening", () => resolve(server));
  });
}

function request(port, path, { method = "GET", body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        path,
        method,
        headers: { Connection: "close", ...(body ? { "Content-Type": "application/json" } : {}) },
      },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => resolve({ status: res.statusCode, body: data }));
      }
    );
    req.on("error", reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

test("A1 · تسجيل الأوامر الثلاثة: عربية فقط + usage + commandDocs", () => {
  setupDb();
  assertDocsAndArabic(gachaPortal, "gachaPortal");
  assertDocsAndArabic(samuraiV2, "samuraiV2");
  assertDocsAndArabic(duelsV2, "duelsV2");
  assert.deepEqual([...gachaPortal.command].sort(), ["حدث", "سحب_مجاني", "غاتشا"].sort());
  assert.deepEqual([...samuraiV2.command].sort(), ["تبرع_عشيرة", "ترقية_عشيرة", "تدريب", "سجل_الحرب", "شاراتي"].sort());
  assert.deepEqual([...duelsV2.command].sort(), ["انتقام", "دوري", "رهان"].sort());
  assert.equal(gachaPortal.category, "gacha");
  assert.equal(samuraiV2.category, "samurai");
  assert.equal(duelsV2.category, "duels");
});

test("A2 · .غاتشا: بطاقة البوابة التفاعلية بحقوق AHMED MAGDI وأزرار", async () => {
  setupDb();
  const conn = makeConn();
  const m = makeM({ command: "غاتشا" });
  await gachaPortal(m, { conn, bot: null, command: "غاتشا" });
  const payload = conn.sent[0]?.payload;
  assert.ok(payload, "تم إرسال بطاقة البوابة");
  const text = payload.text || payload.caption || "";
  assert.match(text, /AHMED MAGDI/);
  assert.match(text, /50\/50/);
  assert.match(text, /سحب_مجاني/);
});

test("A3 · .سحب_مجاني: سحبة يومية ثم رسالة التهدئة (كولداون 24 ساعة)", async () => {
  setupDb();
  const m1 = makeM({ command: "سحب_مجاني" });
  await gachaPortal(m1, { conn: makeConn(), bot: null, command: "سحب_مجاني" });
  assert.match(m1.replies[0].text, /سحبتك المجانية القادمة بعد/);
  assert.match(m1.replies[0].text, /AHMED MAGDI/);

  const m2 = makeM({ command: "سحب_مجاني" });
  await gachaPortal(m2, { conn: makeConn(), bot: null, command: "سحب_مجاني" });
  assert.match(m2.replies[0].text, /القادمة بعد/);
  const stored = global.db.users[SENDER].gachaPortal?.lastFreePullAt || 0;
  assert.ok(stored > 0, "خُزِّن وقت السحبة المجانية");
});

test("A4 · .حدث: بطاقة الحدث (بانر شخصيات + بانر أسلحة) بحقوق AHMED MAGDI", async () => {
  setupDb();
  const m = makeM({ command: "حدث" });
  await gachaPortal(m, { conn: makeConn(), bot: null, command: "حدث" });
  const text = m.replies[0].text;
  assert.match(text, /يتجدد الحدث الأسبوعي بعد/);
  assert.match(text, /AHMED MAGDI/);
});

test("A5 · .تدريب: يتطلب تسجيل ساموراي ثم مكافآت XP وكوكيز مع كولداون ساعتين", async () => {
  setupDb();
  const m0 = makeM({ command: "تدريب" });
  await samuraiV2(m0, { bot: null, command: "تدريب" });
  assert.match(m0.replies[0].text, /ساموراي/);

  await registerSamurai(SENDER, "أحمد");
  const m1 = makeM({ command: "تدريب" });
  await samuraiV2(m1, { bot: null, command: "تدريب" });
  assert.match(m1.replies[0].text, /المكافآت/);
  assert.match(m1.replies[0].text, /XP/);
  assert.match(m1.replies[0].text, /AHMED MAGDI/);

  const m2 = makeM({ command: "تدريب" });
  await samuraiV2(m2, { bot: null, command: "تدريب" });
  assert.match(m2.replies[0].text, /التدريب القادم بعد/);
});

test("A6 · .تبرع_عشيرة و.ترقية_عشيرة: خزنة + نقاط + ترقية لقائد العشيرة فقط", async () => {
  setupDb();
  const m0 = makeM({ command: "تبرع_عشيرة", text: "300" });
  await samuraiV2(m0, { bot: null, command: "تبرع_عشيرة", text: "300" });
  assert.match(m0.replies[0].text, /لست منضمّاً/);

  const created = await createClan(SENDER, "عشيرة القمر", { isOwner: true });
  assert.equal(created.ok, true, created.error || "createClan ok");
  const clan = getUserClan(SENDER);
  assert.ok(clan, "عشيرة موجودة");

  const user = ensureUserRecord(SENDER, "أحمد");
  setBalance(user, 20000);
  const pointsBefore = Number(clan.points || 0);

  const m1 = makeM({ command: "تبرع_عشيرة", text: "تبرع_عشيرة 300" });
  await samuraiV1_donate(m1);
  assert.equal(Number(clan.treasury), 300);
  assert.equal(getBalance(user), 19700);
  assert.equal(Number(clan.points), pointsBefore + 3);

  const m2 = makeM({ command: "ترقية_عشيرة" });
  await samuraiV2(m2, { bot: null, command: "ترقية_عشيرة" });
  assert.match(m2.replies[0].text, /تكلفة الترقية/);

  clan.treasury = 5000;
  const m3 = makeM({ command: "ترقية_عشيرة" });
  await samuraiV2(m3, { bot: null, command: "ترقية_عشيرة" });
  assert.match(m3.replies[0].text, /المستوى الجديد/);
  assert.equal(Number(clan.level), 2);
  assert.equal(Number(clan.treasury), 0);
});

async function samuraiV1_donate(m) {
  return samuraiV2(m, { bot: null, command: "تبرع_عشيرة", text: "300" });
}

test("A7 · .شاراتي و.سجل_الحرب: شارات مقفلة + سجل حرب فارغ لعشيرة جديدة", async () => {
  setupDb();
  await registerSamurai(SENDER, "أحمد");
  const m1 = makeM({ command: "شاراتي" });
  await samuraiV2(m1, { bot: null, command: "شاراتي" });
  assert.match(m1.replies[0].text, /🔒/);
  assert.match(m1.replies[0].text, /AHMED MAGDI/);

  await createClan(SENDER, "عشيرة النصر", { isOwner: true });
  const m2 = makeM({ command: "سجل_الحرب" });
  await samuraiV2(m2, { bot: null, command: "سجل_الحرب" });
  assert.match(m2.replies[0].text, /لا يوجد سجل معارك/);
});

test("A8 · .بطولة/.رهان/.انتقام: حدود الوصول والرسائل", async () => {
  setupDb();
  const priv = makeM({ command: "دوري", isGroup: false });
  await duelsV2(priv, { conn: makeConn(), bot: null, command: "دوري" });
  assert.match(priv.replies[0].text, /المجموعات فقط/);

  const joinNoSession = makeM({ command: "دوري", text: "انضم" });
  await duelsV2(joinNoSession, { conn: makeConn(), bot: null, command: "دوري", text: "انضم" });
  assert.match(joinNoSession.replies[0].text, /لا توجد بطولة/);

  const stakeNoTarget = makeM({ command: "رهان", text: "" });
  await duelsV2(stakeNoTarget, { conn: makeConn(), bot: null, command: "رهان", text: "" });
  assert.match(stakeNoTarget.replies[0].text, /رهان @عضو/);

  const rematchNoHist = makeM({ command: "انتقام" });
  await duelsV2(rematchNoHist, { conn: makeConn(), bot: null, command: "انتقام" });
  assert.match(rematchNoHist.replies[0].text, /مبارزات سابقة/);

  const open = makeM({ command: "دوري", text: "" });
  await duelsV2(open, { conn: makeConn(), bot: null, command: "دوري", text: "" });
  assert.match(open.replies[0].text, /بـطـولـة الـسـاحـة/);
  assert.match(open.replies[0].text, /AHMED MAGDI/);
  assert.ok(global.__mstTournaments?.get(CHAT), "جلسة البطولة منفصلة");
});

test("A9 · غاتشا الويب: التسجيل في WEB_GAMES + صفحة + API حالة وسحب حقيقية", async () => {
  setupDb();
  assert.ok(WEB_GAMES.gacha, "لعبة gacha مسجلة");
  assert.equal(WEB_GAMES.gacha.file, "gacha.html");

  await registerSamurai(SENDER, "أحمد");
  global.db.users[SENDER].mon = 20000; delete global.db.users[SENDER].cookies;

  const server = await startTestServer();
  try {
    const page = await request(server.address().port, "/games/gacha");
    assert.equal(page.status, 200);
    assert.match(page.body, /بوابة الغاتشا/);
    assert.match(page.body, /AHMED MAGDI/);

    const state = await request(server.address().port, `/api/gacha/state?token=${encodeURIComponent(signScopedWebToken({ u: SENDER, c: CHAT, scope: "gacha" }))}`);
    assert.equal(state.status, 200);
    const stateBody = JSON.parse(state.body);
    assert.equal(stateBody.ok, true);
    assert.equal(stateBody.user.cookies, 20000);
    assert.equal(stateBody.tiers.length, 5);
    assert.ok(stateBody.banner.featuredChar.name);

    const pull = await request(server.address().port, "/api/gacha/pull", {
      method: "POST",
      body: { token: signScopedWebToken({ u: SENDER, c: CHAT, scope: "gacha" }), tier: "برونزي", count: 1 },
    });
    assert.equal(pull.status, 200);
    const pullBody = JSON.parse(pull.body);
    assert.equal(pullBody.ok, true);
    assert.equal(pullBody.count, 1);
    assert.ok(pullBody.pulls[0].name);

    const bad = await request(server.address().port, "/api/gacha/state?token=not-a-token");
    assert.equal(bad.status, 401, "حالة الغاتشا بدون توكن صالح يُرفض");
  } finally {
    server.closeAllConnections?.();
    server.close();
    delete global.__gamesWebServer;
  }
});

test("A10 · .رهان: تحدي بالمنشن ثم قبول — الوعاء للفائز (ضمانة مزدوجة)", async () => {
  setupDb();
  const challengerUser = ensureUserRecord(SENDER, "أحمد");
  const targetUser = ensureUserRecord(OTHER, "خصم");
  setBalance(challengerUser, 5000);
  setBalance(targetUser, 5000);

  const challenge = makeM({ command: "رهان", text: "رهان 500", mentionedJid: [OTHER] });
  const conn = makeConn();
  await duelsV2(challenge, { conn, bot: null, command: "رهان", text: "رهان 500" });
  assert.equal(conn.sent.length, 1);
  assert.match(conn.sent[0].payload.text, /تـحـدي رهـان/);
  assert.ok(Array.isArray(conn.sent[0].payload.mentions));

  const accept = makeM({ command: "رهان", text: "قبول", sender: OTHER });
  await duelsV2(accept, { conn, bot: null, command: "رهان", text: "قبول" });
  assert.equal(conn.sent.length, 2);
  const resultText = conn.sent[1].payload.text;
  assert.match(resultText, /الوعاء/);
  assert.match(resultText, /الفائز/);

  const c = getBalance(global.db.users[SENDER]);
  const t = getBalance(global.db.users[OTHER]);
  assert.equal(c + t, 10000, "مجموع المون محفوظ (لا طباعة في الوعاء)");
  assert.ok(c === 5500 || t === 5500, "الفائز حصل على الوعاء");
  assert.ok(c === 4500 || t === 4500, "الخاسر خسر رهانه");
});

test("A11 · .سحب_مجاني حقيقية عبر pullCharacter: نتيجة سليمة ومنفصلة عن البوابة", async () => {
  setupDb();
  await registerSamurai(SENDER, "أحمد");
  setBalance(global.db.users[SENDER], 20000);
  const res = await pullCharacter(SENDER, { tier: "مميز", free: true });
  assert.equal(res.ok, true, res.error || "free pull ok");
  assert.ok(res.stats.name);
  assert.ok(res.stats.rarity);
});
