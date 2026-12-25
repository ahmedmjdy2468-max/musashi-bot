/**
 * 🎴 غاتشا رسمية واحدة (/games/gacha) — محاكاة معزولة بلا واتساب/بيانات حقيقية:
 * - /clanwars?tab=gacha يُحوَّل 302 مع حفظ t/c/u/n فقط.
 * - الحالة الرسمية تحمل النسب وأشرطة pity (بيانات) والسجل والمفضلة.
 * - سحب بنفس idempotencyKey مرتين + محاولة عبر /api/clanwars/action = خصم واحد.
 * - تعيين المفضلة من الرسمية ينعكس على نفس favoriteUid (وحدة البيانات).
 * - صفحة العشائر بلا تبويب غاتشا، وتبويب الأسلحة باقٍ في الحالة.
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import { clearBankWebState } from "../lib/bankWeb.js";
import { signScopedWebToken } from "../lib/bank/webToken.js";
import { handleGamesWebRequest, resetWebScoresRuntime } from "../lib/gamesWeb.js";
import { getCollection, getPullHistory } from "../core/gacha.js";
import { ensureUserRecord } from "../core/samurai.js";
import { resetClanWarsRuntime } from "../lib/clanwars/botStore.js";
import { getBalance, setBalance } from "../lib/economy/currency.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHAT = "120363000000000041@g.us";
const PLAYER = "966500000041@s.whatsapp.net";

function setupDb() {
  global.db = {
    users: { [PLAYER]: { name: "مختبر", cookies: 100000, xp: 5000, level: 10 } },
    groups: {}, settings: {}, clans: {},
    bank: { accounts: {}, stats: { transfers: 0, transferred: 0 }, loans: {} },
    touch: () => {}, flushSync: () => {},
  };
  ensureUserRecord(PLAYER, "مختبر");
  setBalance(global.db.users[PLAYER], 100000);
  resetClanWarsRuntime();
}

function startServer() {
  const server = http.createServer((req, res) => {
    handleGamesWebRequest(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false }));
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

function request(port, pathName, { method = "GET", body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, path: pathName, method, headers: { Connection: "close", ...(body ? { "Content-Type": "application/json" } : {}) } },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
      },
    );
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

test.afterEach(() => {
  clearBankWebState();
  resetWebScoresRuntime();
  resetClanWarsRuntime();
  global.db = undefined;
  global.__mstNotify = undefined;
});

test("تحويل الرابط القديم يحفظ t المقيّد ويسقط c/u/n وtab وغيرها", async () => {
  setupDb();
  const server = await startServer();
  try {
    const port = server.address().port;
    const token = signScopedWebToken({ u: PLAYER, c: CHAT, scope: "gacha" });
    const qs = new URLSearchParams({ tab: "gacha", c: CHAT, u: PLAYER, n: "مختبر", t: token, evil: "1" });
    const r = await request(port, `/clanwars?${qs}`);
    assert.equal(r.status, 302);
    const loc = new URL(r.headers.location, "http://x");
    assert.equal(loc.pathname, "/games/gacha");
    assert.equal(loc.searchParams.get("t"), token);
    assert.equal(loc.searchParams.get("c"), null, "لا محادثة في التحويل");
    assert.equal(loc.searchParams.get("u"), null, "لا رقم في التحويل");
    assert.equal(loc.searchParams.get("n"), null, "لا اسم في التحويل");
    assert.equal(loc.searchParams.get("tab"), null);
    assert.equal(loc.searchParams.get("evil"), null);
    // تبويبا العشائر/الأسلحة لا يُحوَّلان
    for (const tab of ["clans", "weapons"]) {
      const clanToken = signScopedWebToken({ u: PLAYER, c: CHAT, scope: "clan" });
      const ok = await request(port, `/clanwars?tab=${tab}&t=${encodeURIComponent(clanToken)}`);
      assert.equal(ok.status, 200, tab);
      assert.ok(!ok.body.includes('id="tab-gacha"'), "لا تبويب غاتشا في الصفحة");
      assert.ok(ok.body.includes('id="tab-weapons"'), "تبويب الأسلحة باقٍ");
    }
  } finally { server.closeAllConnections?.(); server.close(); }
});

test("الحالة الرسمية: نسب مجموعها 100 + pity + سجل + مفضلة، والسحب لا يخصم مرتين", async () => {
  setupDb();
  const server = await startServer();
  try {
    const port = server.address().port;
    const token = signScopedWebToken({ u: PLAYER, c: CHAT, scope: "gacha" });

    const st = JSON.parse((await request(port, `/api/gacha/state?token=${encodeURIComponent(token)}`)).body);
    assert.equal(st.ok, true);
    assert.equal(st.tiers.length, 5);
    for (const t of st.tiers) {
      const sum = t.rates.reduce((a, r) => a + r.pct, 0);
      assert.ok(Math.abs(sum - 100) < 0.2, `${t.key}: ${sum}`);
    }
    assert.equal(st.pity.legendHardPity, 30);
    assert.equal(st.pity.epicHardPity, 10);
    assert.ok(Array.isArray(st.history));

    // سحب رسمي بمفتاح، ثم إعادة نفس المفتاح: نتيجة مخزنة بلا خصم ثانٍ
    const before = getBalance(global.db.users[PLAYER]);
    const pullBody = JSON.stringify({ token, tier: "برونزي", count: 1, idempotencyKey: "sim-pull-1" });
    const p1 = JSON.parse((await request(port, "/api/gacha/pull", { method: "POST", body: pullBody })).body);
    assert.equal(p1.ok, true);
    const afterFirst = getBalance(global.db.users[PLAYER]);
    assert.ok(afterFirst < before, "خُصم مرة واحدة");
    const p2 = JSON.parse((await request(port, "/api/gacha/pull", { method: "POST", body: pullBody })).body);
    assert.equal(p2.ok, true);
    assert.equal(p2.duplicate, true);
    assert.deepEqual(p2.pulls, p1.pulls);
    assert.equal(getBalance(global.db.users[PLAYER]), afterFirst, "لا خصم مزدوج");

    // نفس المفتاح عبر مدخل العشائر القديم: تحويل بلا تنفيذ ولا خصم
    const legacy = await request(port, "/api/clanwars/action", {
      method: "POST",
      body: JSON.stringify({ token: signScopedWebToken({ u: PLAYER, c: CHAT, scope: "clan" }), action: "pull", payload: { tier: "برونزي", count: 1 }, idempotencyKey: "sim-pull-1" }),
    });
    const legacyBody = JSON.parse(legacy.body);
    assert.equal(legacyBody.ok, false);
    assert.equal(legacyBody.code, "gacha_moved");
    assert.equal(legacyBody.redirect, "/games/gacha");
    assert.equal(getBalance(global.db.users[PLAYER]), afterFirst);

    // وحدة البيانات: السجل والمجموعة من نفس user.gacha الذي كتبته الرسمية
    assert.equal(getPullHistory(PLAYER, 5).length, 1);
    const col = getCollection(PLAYER);
    assert.equal(col.characters.length, 1);
    const st2 = JSON.parse((await request(port, `/api/gacha/state?token=${encodeURIComponent(token)}`)).body);
    assert.equal(st2.history.length, 1);
    assert.equal(st2.collection[0].uid, col.characters[0].uid);

    // تعيين المفضلة من الرسمية = نفس favoriteUid
    const fav = JSON.parse((await request(port, "/api/gacha/develop", {
      method: "POST",
      body: JSON.stringify({ token, action: "favorite", selector: col.characters[0].uid }),
    })).body);
    assert.equal(fav.ok, true);
    assert.equal(getCollection(PLAYER).favoriteUid, col.characters[0].uid);
    const st3 = JSON.parse((await request(port, `/api/gacha/state?token=${encodeURIComponent(token)}`)).body);
    assert.equal(st3.favoriteUid, col.characters[0].uid);
    assert.equal(st3.collection[0].isFavorite, true);

    // حالة العشائر: بلا بيانات غاتشا، الأسلحة باقية
    const clan = JSON.parse((await request(port, `/api/clanwars/state?t=${encodeURIComponent(signScopedWebToken({ u: PLAYER, c: CHAT, scope: "clan" }))}`)).body);
    assert.equal(clan.ok, true);
    assert.equal(clan.arsenal.gacha, undefined);
    assert.ok(clan.arsenal.weaponPull, "سحب الأسلحة باقٍ");
    assert.ok(Array.isArray(clan.arsenal.weapons.inventory));
  } finally { server.closeAllConnections?.(); server.close(); }
});

test("الواجهات تشير للرسمية وحدها (لوحة/مركز/صفحة رسمية تحمل النقل)", () => {
  const gachaHtml = fs.readFileSync(path.join(ROOT, "lib/webgames/gacha.html"), "utf8");
  for (const frag of ["renderRates", "pityBar", "renderHistory", "idempotencyKey", "تعيين كمفضلة", "سجل السحوبات"])
    assert.ok(gachaHtml.includes(frag), frag);
  const panel = fs.readFileSync(path.join(ROOT, "lib/panel/panelCore.js"), "utf8");
  assert.ok(!panel.includes("الغاتشا داخل ساحة العشائر"));
  assert.ok(panel.includes("بوابة الغاتشا الرسمية"));
  const hub = fs.readFileSync(path.join(ROOT, "lib/webgames/hub.html"), "utf8");
  assert.ok(!hub.includes("عشائر · غاتشا · أسلحة"));
  const mod = fs.readFileSync(path.join(ROOT, "modules/clanwars/clanwars.js"), "utf8");
  assert.ok(mod.includes('gameLink("gacha"'), ".غاتشا_ويب يفتح الرسمية");
});
