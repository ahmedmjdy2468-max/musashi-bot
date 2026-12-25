import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  signScopedWebToken, verifyScopedWebToken, refreshScopedWebToken, revokeScopedWebToken,
  scopeAllowsPath, pathRequiresScopedToken, scopedWebLink,
  WEB_TOKEN_TTL_MS, DEV_WEB_TOKEN_TTL_MS, WEB_SESSION_MAX_MS, DEV_SESSION_MAX_MS,
} from "../lib/bank/webToken.js";
import { signWebToken, verifyWebToken, bankLink, getBankLog } from "../lib/bankWeb.js";
import { handleGamesWebRequest, isKnownTokenPost } from "../lib/gamesWeb.js";

const U = "111111@s.whatsapp.net";
const C = "222222@g.us";
const ALIAS = "333333@lid";

function mockRes() {
  return {
    status: 0, headers: {}, body: "",
    writeHead(status, headers = {}) { this.status = status; this.headers = headers; return this; },
    end(chunk = "") { this.body += Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk); },
    once() {}, on() {},
  };
}
function mockReq(method, url, body = null, headers = {}) {
  const raw = body === null ? "" : JSON.stringify(body);
  return {
    method, url, headers: { "content-type": "application/json", ...headers }, socket: {},
    on(event, cb) {
      if (event === "data" && raw) queueMicrotask(() => cb(Buffer.from(raw)));
      if (event === "end") queueMicrotask(() => cb());
      return this;
    },
    pipe(dest) { dest.end(raw); return dest; },
    destroy() {},
  };
}
const call = async (method, url, body, headers) => {
  const res = mockRes();
  await handleGamesWebRequest(mockReq(method, url, body, headers), res);
  return res;
};

test("توكن v3 معتم: لا رقم/محادثة/alias قابل للقراءة، وساعة واحدة فقط", () => {
  const now = 1_000_000;
  const token = signScopedWebToken({ u: U, c: C, scope: "bank", a: [ALIAS], now });
  assert.ok(token.startsWith("v3."));
  for (const secret of [U, C, ALIAS, "111111", "222222", "333333"]) assert.ok(!token.includes(secret), secret);
  assert.throws(() => JSON.parse(Buffer.from(token.split(".")[2], "base64url").toString("utf8")));
  const ok = verifyScopedWebToken(token, { now: now + 1000 });
  assert.equal(ok.ok, true);
  assert.equal(ok.payload.exp - now, WEB_TOKEN_TTL_MS);
  assert.equal(ok.payload.abs - now, WEB_SESSION_MAX_MS);
  assert.deepEqual(ok.payload.a, [ALIAS]);
  assert.equal(verifyScopedWebToken(token, { now: now + WEB_TOKEN_TTL_MS + 1 }).ok, false);
  const tampered = token.slice(0, -2) + (token.endsWith("aa") ? "bb" : "aa");
  assert.equal(verifyScopedWebToken(tampered, { now }).ok, false);
  assert.throws(() => signScopedWebToken({ u: U, c: C, scope: "admin" }));
});

test("قوائم سماح صريحة: panel لا يفتح البنك، وgames لا يفتح غير الألعاب", () => {
  const matrix = [
    ["bank", ["bank"], true], ["bank", ["api", "bank", "op"], true],
    ["bank", ["api", "bank", "devpanel", "state"], false], ["bank", ["games", "xo"], false],
    ["top", ["top"], true], ["top", ["api", "top"], true], ["top", ["bank"], false],
    ["games", ["hub"], true], ["games", ["games", "xo"], true], ["games", ["chess"], true],
    ["games", ["api", "rooms"], true], ["games", ["api", "score"], true],
    ["games", ["games", "gacha"], false], ["games", ["api", "bank", "action"], false],
    ["games", ["roulette"], false], ["games", ["weapons"], false], ["games", ["clanwars"], false],
    ["games", ["arena"], false], ["games", ["study"], false], ["games", ["panel"], false],
    ["games", ["manga"], false], ["games", ["anime"], false], ["games", ["api", "casino", "mines"], false],
    ["casino", ["roulette"], true], ["casino", ["api", "casino", "mines"], true], ["casino", ["games", "xo"], false],
    ["weapons", ["weapons"], true], ["weapons", ["api", "weapons", "buy"], true], ["weapons", ["clanwars"], false],
    ["gacha", ["games", "gacha"], true], ["gacha", ["api", "gacha", "pull"], true], ["gacha", ["games", "xo"], false],
    ["clan", ["clanwars"], true], ["clan", ["api", "clanwars", "action"], true], ["clan", ["weapons"], false],
    ["arena", ["arena"], true], ["arena", ["api", "arena", "state"], true], ["arena", ["clanwars"], false],
    ["study", ["study"], true], ["study", ["api", "study", "action"], true], ["study", ["bank"], false],
    ["panel", ["panel"], true], ["panel", ["panel", "panel-core.js"], true],
    ["panel", ["bank"], false], ["panel", ["api", "bank", "action"], false],
    ["panel", ["hub"], false], ["panel", ["games", "gacha"], false], ["panel", ["dev"], false],
    ["dev", ["dev"], true], ["dev", ["api", "dev", "state"], true],
    ["dev", ["api", "bank", "devpanel", "state"], true], ["dev", ["bank"], false],
  ];
  for (const [scope, parts, want] of matrix) {
    assert.equal(scopeAllowsPath(scope, parts), want, `${scope} /${parts.join("/")}`);
  }
  for (const scope of ["bank", "games", "casino", "weapons", "gacha", "top", "panel", "clan", "arena", "study", "dev"]) {
    assert.equal(scopeAllowsPath(scope, ["api", "refresh-token"]), true, `refresh ${scope}`);
    assert.equal(scopeAllowsPath(scope, ["ui", "musashi-ui.js"]), true, `assets ${scope}`);
  }
});

test("CTA كل قسم: رابط ?t= فقط بنطاقه ومساره", () => {
  const sections = [
    ["/bank", "bank"], ["/hub", "games"], ["/games/gacha", "gacha"], ["/weapons", "weapons"],
    ["/top", "top"], ["/panel", "panel"], ["/clanwars", "clan"], ["/arena", "arena"],
    ["/study", "study"], ["/roulette", "casino"], ["/dev", "dev"],
  ];
  for (const [path, scope] of sections) {
    const link = scopedWebLink("https://example.test", path, { u: U, c: C, scope });
    const url = new URL(link);
    assert.deepEqual([...url.searchParams.keys()], ["t"], path);
    assert.equal(verifyScopedWebToken(url.searchParams.get("t")).payload.scope, scope, path);
    assert.equal(scopeAllowsPath(scope, path.split("/").filter(Boolean)), true, path);
  }
});

test("refresh كل نطاق: تدوير وإبطال السابق وحفظ aliases وحدّ مطلق وttlMs صحيح", () => {
  const now = 10_000_000;
  for (const scope of ["bank", "games", "casino", "weapons", "gacha", "top", "panel", "clan", "arena", "study", "dev"]) {
    const token = signScopedWebToken({ u: U, c: C, scope, a: [ALIAS], now });
    const payload = verifyScopedWebToken(token, { now }).payload;
    const fresh = refreshScopedWebToken(payload, { now: now + 60_000 });
    assert.ok(fresh, scope);
    assert.equal(fresh.ttlMs, scope === "dev" ? DEV_WEB_TOKEN_TTL_MS : WEB_TOKEN_TTL_MS, scope);
    const next = verifyScopedWebToken(fresh.token, { now: now + 60_000 });
    assert.equal(next.ok, true, scope);
    assert.deepEqual(next.payload.a, [ALIAS], scope);
    assert.equal(next.payload.iat, now, scope);
    assert.equal(next.payload.abs, now + (scope === "dev" ? DEV_SESSION_MAX_MS : WEB_SESSION_MAX_MS), scope);
    assert.equal(verifyScopedWebToken(token, { now: now + 60_000 }).ok, false, `revoked ${scope}`);
  }
  // قرب الحدّ المطلق: ttl يُقصّ، وبعده لا refresh أبدًا
  const token = signScopedWebToken({ u: U, c: C, scope: "games", now });
  const payload = verifyScopedWebToken(token, { now }).payload;
  const near = refreshScopedWebToken(payload, { now: now + WEB_SESSION_MAX_MS - 5 * 60 * 1000 });
  assert.equal(near.ttlMs, 5 * 60 * 1000);
  const last = verifyScopedWebToken(near.token, { now: now + WEB_SESSION_MAX_MS - 5 * 60 * 1000 }).payload;
  assert.equal(refreshScopedWebToken(last, { now: now + WEB_SESSION_MAX_MS + 1 }), null);
});

test("إبطال فردي بـjti يعمل فورًا", () => {
  const token = signScopedWebToken({ u: U, c: C, scope: "bank" });
  const payload = verifyScopedWebToken(token).payload;
  assert.equal(revokeScopedWebToken(payload.jti, payload.exp), true);
  assert.equal(verifyScopedWebToken(token).ok, false);
});

test("legacy مقطوع عالميًا: verifyWebToken وكل أسطح البوابة", async () => {
  // توكن سنة قديم بلا iat (صيغة ما قبل الإصلاح) لا يتحقق أصلًا
  const legacy = signWebToken({ u: U, c: C, ttlMs: 365 * 24 * 3600 * 1000 });
  const check = verifyWebToken(legacy);
  assert.equal(check.ok, true); // signWebToken نفسه صار يقصّ لساعة
  assert.ok(check.payload.exp - check.payload.iat <= WEB_TOKEN_TTL_MS);
  const surfaces = [
    "/bank", "/top", "/hub", "/games/xo", "/games/gacha", "/roulette", "/weapons",
    "/clanwars", "/arena", "/study", "/panel", "/dev", "/chess/",
    "/api/bank/state", "/api/gacha/state", "/api/clanwars/state", "/api/arena/state",
    "/api/study/state", "/api/hub/state", "/api/casino/state", "/api/weapons/state",
  ];
  for (const path of surfaces) {
    assert.equal(pathRequiresScopedToken(path.split("/").filter(Boolean)), true, path);
    const res = await call("GET", `${path}?t=legacy.token.value&u=${U}&n=name`);
    assert.equal(res.status, 401, path);
    assert.match(res.body, /رابطاً جديداً/, path);
  }
  assert.equal(pathRequiresScopedToken(["manga"]), false);
  assert.equal(pathRequiresScopedToken(["anime"]), false);
  assert.equal(pathRequiresScopedToken(["api", "auth", "login"]), false);
});

test("بوابة: panel لا يفتح البنك، وredirect بلا توكن داخلي ولا u/n/c", async () => {
  const panel = signScopedWebToken({ u: U, c: C, scope: "panel" });
  assert.equal((await call("GET", `/bank?t=${encodeURIComponent(panel)}`)).status, 403);
  assert.equal((await call("GET", `/panel?t=${encodeURIComponent(panel)}`)).status, 200);

  const bank = signScopedWebToken({ u: U, c: C, scope: "bank" });
  const res = await call("GET", `/bank-classic?t=${encodeURIComponent(bank)}&u=${U}&n=name&c=${C}`);
  assert.equal(res.status, 302);
  const loc = res.headers.Location;
  assert.ok(loc.startsWith("/bank?"), loc);
  assert.ok(loc.includes(encodeURIComponent(bank)), loc);
  assert.ok(!loc.includes(U) && !loc.includes("name"), loc);
  assert.equal(res.headers["Referrer-Policy"], "no-referrer");
});

test("بوابة POST: حصر القراءة في JSON معروف، وmultipart/المجهول لا يُبتلع", async () => {
  assert.equal(isKnownTokenPost(["api", "bank", "action"]), true);
  assert.equal(isKnownTokenPost(["api", "study", "action"]), true);
  assert.equal(isKnownTokenPost(["api", "manga", "upload"]), false);
  assert.equal(isKnownTokenPost(["api", "auth", "login"]), false);
  assert.equal(isKnownTokenPost(["wp-admin", "admin-ajax.php"]), false);
  const games = signScopedWebToken({ u: U, c: C, scope: "games" });
  const wrongScope = await call("POST", "/api/bank/action", { token: games, action: "deposit", amount: 1 });
  assert.equal(wrongScope.status, 403);
  const multipart = await call("POST", "/api/bank/action", { token: games },
    { "content-type": "multipart/form-data; boundary=x" });
  assert.equal(multipart.status, 415);
  const legacyBody = await call("POST", "/api/gacha/pull", { token: "legacy.token" });
  assert.equal(legacyBody.status, 401);
});

test("refresh عبر البوابة لكل نطاق ضيّق، والقديم يموت بعد التدوير", async () => {
  for (const scope of ["bank", "gacha", "top", "dev"]) {
    const token = signScopedWebToken({ u: U, c: C, scope });
    const res = await call("POST", "/api/refresh-token", { token });
    assert.equal(res.status, 200, scope);
    const out = JSON.parse(res.body);
    assert.equal(out.scope, scope);
    assert.equal(out.ttlMs, scope === "dev" ? DEV_WEB_TOKEN_TTL_MS : WEB_TOKEN_TTL_MS, scope);
    assert.equal(verifyScopedWebToken(token).ok, false, `old dead ${scope}`);
    assert.equal((await call("POST", "/api/refresh-token", { token })).status, 401, scope);
  }
  assert.equal((await call("POST", "/api/refresh-token", { token: "legacy.token" })).status, 401);
});

test("تاريخ البنك الكلاسيكي بلا JID: counterpartyBankId فقط", () => {
  const prev = global.db;
  global.db = {
    users: {},
    bank: {
      accounts: {
        [U]: { bankId: "MSH-1111", log: [{ at: 1, type: "transfer", amount: -50, to: "999999@s.whatsapp.net", note: "تحويل" }] },
        "999999@s.whatsapp.net": { bankId: "MSH-9999", log: [] },
      },
      stats: { transfers: 0, transferred: 0 },
    },
  };
  try {
    const log = getBankLog(U, 10);
    assert.equal(log[0].counterpartyBankId, "MSH-9999");
    assert.ok(!("to" in log[0]) && !("from" in log[0]));
    assert.ok(!JSON.stringify(log).includes("999999@s.whatsapp.net"));
  } finally { global.db = prev; }
});

test("bankLink ورابط غاتشا للمرسل لا المذكور", () => {
  const prev = process.env.GAMES_URL;
  process.env.GAMES_URL = "https://example.test";
  try {
    const link = bankLink(C, U, "name");
    const url = new URL(link);
    assert.deepEqual([...url.searchParams.keys()], ["t"]);
    assert.equal(verifyScopedWebToken(url.searchParams.get("t")).payload.scope, "bank");
  } finally {
    if (prev === undefined) delete process.env.GAMES_URL; else process.env.GAMES_URL = prev;
  }
  const src = fs.readFileSync(new URL("../modules/gacha/gacha.js", import.meta.url), "utf8");
  assert.ok(src.includes('gameLink("gacha", m.chat, m.sender'));
  assert.ok(!src.includes('gameLink("gacha", m.chat, target'));
});
