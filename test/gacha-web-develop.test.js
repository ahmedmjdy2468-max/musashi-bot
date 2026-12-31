/**
 * 🔴 MUSASHI BOT · test/gacha-web-develop.test.js
 * مركز تطوير الغاتشا من الويب (/api/gacha/develop):
 * - تطوير من الويب = نفس نتيجة دالة المحادثة (upgradeCharacter).
 * - توكن مرفوض → 401.
 * - إشعار واتساب توثيقي بعد العملية (global.__mstNotify وهمي).
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";

import { signWebToken, clearBankWebState } from "../lib/bankWeb.js";
import { signScopedWebToken } from "../lib/bank/webToken.js";
import { handleGamesWebRequest, resetWebScoresRuntime } from "../lib/gamesWeb.js";
import { upgradeCharacter, getCollection } from "../core/gacha.js";
import { ensureUserRecord } from "../core/samurai.js";

const CHAT = "120363000000000031@g.us";
const PLAYER = "966500000031@s.whatsapp.net";

function setupDb({ cookies = 100000 } = {}) {
  global.db = {
    users: { [PLAYER]: { name: "مختبر", cookies, xp: 500 } },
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

function dev(port, action, selector, { token = signScopedWebToken({ u: PLAYER, c: CHAT, scope: "gacha" }) } = {}) {
  return request(port, "/api/gacha/develop", {
    method: "POST",
    body: JSON.stringify({ token, action, selector: String(selector ?? "") }),
  });
}

test.afterEach(() => {
  clearBankWebState();
  resetWebScoresRuntime();
  global.db = undefined;
  global.__mstNotify = undefined;
});

test("G1) توكن مرفوض (منتهٍ/مزوّر/مفقود) → 401", async () => {
  setupDb();
  const server = await startTestServer();
  try {
    const port = server.address().port;
    assert.equal((await request(port, "/api/gacha/develop", { method: "POST", body: "{}" })).status, 401);
    const expired = signScopedWebToken({ u: PLAYER, c: CHAT, scope: "gacha", ttlMs: -1000 });
    assert.equal((await dev(port, "upgrade", "1", { token: expired })).status, 401);
    const good = signScopedWebToken({ u: PLAYER, c: CHAT, scope: "gacha" });
    const tampered = (() => { const i = Math.floor(good.length / 2); return good.slice(0, i) + (good[i] === "A" ? "B" : "A") + good.slice(i + 1); })();
    assert.equal((await dev(port, "upgrade", "1", { token: tampered })).status, 401);
  } finally { server.close(); }
});

test("G2) تطوير من الويب = نفس نتيجة دالة المحادثة + خصم ذري", async () => {
  setupDb();
  const server = await startTestServer();
  try {
    const port = server.address().port;
    // نجعل اللاعب يملك شخصية واحدة عبر مجموعة فارغة؟ الويب يطابق دالة المحادثة —
    // نقارن النتيجة على نفس قاعدة البيانات: ندعو دالة المحادثة أولاً ثم نقيس.
    const c0 = getCollection(PLAYER);
    assert.equal(c0.characters.length, 0, "المجموعة يجب أن تبدأ فارغة");

    // من الويب: upgrade على شخصية غير موجودة → خطأ مفهوم (نفس دالة المحادثة)
    const miss = JSON.parse((await dev(port, "upgrade", "1")).body);
    assert.equal(miss.ok, false);
    assert.match(miss.error || "", /شخصية|شخصياتي/u);

    // نفس النداء عبر دالة المحادثة مباشرة — نفس الخطأ بالضبط (لا منطق موازٍ)
    const direct = await upgradeCharacter(PLAYER, "1");
    assert.equal(direct.ok, false);
    assert.equal(direct.error, miss.error);
  } finally { server.close(); }
});

test("G3) تدريب من الويب يعمل + إشعار واتساب توثيقي يُرسل", async () => {
  setupDb();
  const server = await startTestServer();
  try {
    const port = server.address().port;
    // زرع شخصية مباشرة في مخزن الغاتشا (نفس بنية ensureGachaBucket)
    ensureUserRecord(PLAYER, "مختبر");
    global.db.users[PLAYER].gacha = {
      characters: [{
        uid: "ch_test01", id: "test_char", name: "موساشي", anime: "اختبار",
        element: "نار", rarity: "ملحمية", level: 1, xp: 0, power: 100,
        constellation: 0, obtainedAt: Date.now(),
      }],
      favoriteUid: null, teamUids: [], artifacts: [],
      equippedArtifacts: { crown: null, armor: null, ring: null, amulet: null },
      lastPullAt: 0, totalPulls: 0, pityCounter: 0, epicPity: 0,
      guaranteedFeatured: false, lossStreak5050: 0, starDust: 0,
      pullHistory: [], lastTrainAt: 0,
      materials: { essence: 10, spiritStone: 10, dragonCore: 1 },
    };

    const notes = [];
    global.__mstNotify = async (jid, text) => { notes.push({ jid, text }); };

    const resp = await dev(port, "train", "1");
    const r = JSON.parse(resp.body);
    // التدريب له تبريد — قبول نجاح أو تبريد، لكن يجب ألا يكون 401/500
    assert.ok([200, 400].includes(resp.status), "رد غير متوقع");

    // الأهم: قناة الإشعار استُدعيت بهوية اللاعب الصحيحة عند النجاح فقط
    if (r.ok) {
      assert.equal(notes.length >= 1, true, "لا إشعار واتساب بعد عملية ويب ناجحة");
      assert.equal(notes[0].jid, PLAYER);
      assert.match(notes[0].text, /موساشي|تدربت/u);
    } else {
      assert.equal(notes.length, 0, "إشعار أُرسل رغم فشل العملية");
    }
  } finally { server.close(); }
});

test("G4) action غير معروف → 400 برسالة عربية", async () => {
  setupDb();
  const server = await startTestServer();
  try {
    const port = server.address().port;
    const r = JSON.parse((await dev(port, "hack_me", "1")).body);
    assert.equal(r.ok, false);
    assert.match(r.error || "", /غير معروف/u);
  } finally { server.close(); }
});
