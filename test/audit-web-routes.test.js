/**
 * تدقيق مسارات الويب/API والأزرار (بعد PR31) — منع عودة أخطاء مثبتة:
 * AW1 بروكسي المانجا لا يبتلع /api/stats و/api/me و/api/auth/* للتنصيب.
 * AW2 /chess و/panel/ بشرطة/بلا شرطة لا يكسران الأصول النسبية.
 * AW3 مسار بنك/API مجهول = 404 عربي، لا 200 صامت ولا بروكسي أعمى.
 * AW4 روابط المطوّر في اللوحة تحمل التوكن الموقّع.
 * AW5 مركز الألعاب: لا شطرنج «كلاسيكي» مكرر، ولا توكن يذهب للمانجا.
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";
process.env.SITE_PROXY = "0"; // لا بروكسي في الاختبار: الردود من الموجّه نفسه

import { handleGamesWebRequest, isMangaSiteRequest } from "../lib/gamesWeb.js";
import { buildLink, SECTIONS } from "../lib/panel/panelCore.js";
import { signScopedWebToken } from "../lib/bank/webToken.js";

function startTestServer() {
  const server = http.createServer((req, res) => {
    handleGamesWebRequest(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false }));
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}
function request(port, path, { method = "GET", headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path, method, headers: { Connection: "close", ...headers } }, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("AW1) تصنيف بروكسي المانجا لا يسرق مسارات التنصيب المتشابهة", () => {
  const bearer = { headers: { authorization: "Bearer test-token" } };
  // تنصيب — ليست مانجا
  assert.equal(isMangaSiteRequest(["api", "stats"]), false);
  assert.equal(isMangaSiteRequest(["api", "me"]), false);
  assert.equal(isMangaSiteRequest(["api", "auth", "request"]), false);
  assert.equal(isMangaSiteRequest(["api", "auth", "verify"]), false);
  assert.equal(isMangaSiteRequest(["api", "auth", "logout"]), false);
  // مانجا — تبقى مانجا
  assert.equal(isMangaSiteRequest(["api", "stats", "me"]), true);
  assert.equal(isMangaSiteRequest(["api", "me", "profile"]), true);
  assert.equal(isMangaSiteRequest(["api", "auth", "login"]), true);
  assert.equal(isMangaSiteRequest(["api", "auth", "logout"], bearer), true);
  assert.equal(isMangaSiteRequest(["api", "catalog", "works"]), true);
  assert.equal(isMangaSiteRequest(["manga"]), true);
});

test("AW2) /chess يحوّل إلى /chess/ و/panel/ إلى /panel مع حفظ الاستعلام", async () => {
  const server = await startTestServer();
  try {
    const port = server.address().port;
    // توكن مقيّد حقيقي لكل سطح: التحويل يحفظه كما هو ولا يسرّب داخليًا
    const gamesToken = signScopedWebToken({ u: "966500000001@s.whatsapp.net", c: "chat@g.us", scope: "games" });
    const chess = await request(port, `/chess?t=${encodeURIComponent(gamesToken)}`);
    assert.equal(chess.status, 302);
    assert.equal(chess.headers.location, `/chess/?t=${encodeURIComponent(gamesToken)}`);
    const panelToken = signScopedWebToken({ u: "966500000001@s.whatsapp.net", c: "chat@g.us", scope: "panel" });
    const panel = await request(port, `/panel/?t=${encodeURIComponent(panelToken)}`);
    assert.equal(panel.status, 302);
    assert.equal(panel.headers.location, `/panel?t=${encodeURIComponent(panelToken)}`);
    // تحويل قانوني قبل البوابة (b6f4e2c): يحفظ t ويسقط c/u/n، والهدف يرفض
    // التوكن غير المقيّد — التحويل نفسه لا يمنح وصولًا.
    const legacy = await request(port, "/chess?t=abc&c=chat@g.us&u=966500000001@s.whatsapp.net&n=%D8%A3%D8%AD%D9%85%D8%AF");
    assert.equal(legacy.status, 302);
    assert.equal(legacy.headers.location, "/chess/?t=abc");
    assert.equal((await request(port, "/chess/?t=abc")).status, 401);
    const panelLegacy = await request(port, "/panel/?t=abc&u=966500000001@s.whatsapp.net");
    assert.equal(panelLegacy.headers.location, "/panel?t=abc");
    const chessPage = await request(port, "/chess/");
    assert.equal(chessPage.status, 200);
    assert.match(chessPage.body, /\/chess\/app\.js/u);
    assert.doesNotMatch(chessPage.body, /\.\/app\.js/u);
  } finally { server.close(); }
});

test("AW3) مسار بنك/API مجهول يرد 404 عربيًا بسبب حقيقي", async () => {
  const server = await startTestServer();
  try {
    const port = server.address().port;
    const bank = await request(port, "/api/bank/typo");
    assert.equal(bank.status, 404);
    assert.match(bank.body, /مسار البنك غير موجود/u);
    const api = await request(port, "/api/nope/xyz");
    assert.equal(api.status, 404);
    assert.match(api.body, /المسار غير موجود/u);
    assert.doesNotMatch(api.body, /غير متوقع/u);
  } finally { server.close(); }
});

test("AW4) روابط /bankdev و/dev في اللوحة لا تحمل توكن اللوحة (لكل قسم رابطه المقيّد)", () => {
  const links = SECTIONS.flatMap((s) => s.links);
  for (const href of ["/bankdev", "/dev"]) {
    const link = links.find((l) => l.href === href);
    assert.ok(link, `رابط ${href} مفقود من اللوحة`);
    // توكن panel لا يتجاوز اللوحة: روابط dev تُفتح برابط dev مقيّد من واتساب
    assert.equal(buildLink(link, { token: "tok123" }), href);
  }
  // التوكن لا يتسرب للمانجا/التنصيب
  const manga = links.find((l) => l.href === "/manga/");
  assert.ok(manga, "رابط /manga/ القانوني مفقود من اللوحة");
  assert.equal(buildLink(manga, { token: "tok123" }), "/manga/");
});

test("AW5) مركز الألعاب: شطرنج واحد ولا توكن للمانجا", () => {
  const hub = fs.readFileSync(new URL("../lib/webgames/hub.html", import.meta.url), "utf8");
  assert.doesNotMatch(hub, /شطرنج كلاسيكي/u);
  assert.doesNotMatch(hub, /\/games\/chess"/u);
  // قائمة سماح صريحة: توكن games للألعاب/الشطرنج/المركز فقط
  assert.ok(hub.includes(String.raw`hub|chess\/?|games\/(?!gacha`), "قائمة سماح صريحة hub/chess/games بلا gacha/مانجا/أنمي");
  assert.doesNotMatch(hub, /\(manga\|anime\)/u, "لا توكن للمانجا ولا الأنمي في قائمة السماح");
  const panel = fs.readFileSync(new URL("../lib/webgames/panel.html", import.meta.url), "utf8");
  assert.match(panel, /from "\/panel\/panel-core\.js"/u);
});
