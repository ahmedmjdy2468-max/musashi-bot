import test from "node:test";
import assert from "node:assert/strict";
import {
  signScopedWebToken, verifyScopedWebToken, scopeAllowsPath,
  pathRequiresScopedToken, scopedWebLink, WEB_TOKEN_TTL_MS, DEV_WEB_TOKEN_TTL_MS,
} from "../lib/bank/webToken.js";

const U = "111@s.whatsapp.net";
const C = "222@g.us";

test("توكن بنك: صالح ساعة واحدة فقط ولا يفتح الألعاب أو dev", () => {
  const now = 1_000_000;
  const token = signScopedWebToken({ u: U, c: C, scope: "bank", now });
  const ok = verifyScopedWebToken(token, { now: now + 1000 });
  assert.equal(ok.ok, true);
  assert.equal(ok.payload.scope, "bank");
  assert.equal(ok.payload.exp - now, WEB_TOKEN_TTL_MS);
  assert.equal(verifyScopedWebToken(token, { now: now + WEB_TOKEN_TTL_MS + 1 }).ok, false);
  assert.equal(scopeAllowsPath("bank", ["api", "bank", "action"]), true);
  assert.equal(scopeAllowsPath("bank", ["games", "xo"]), false);
  assert.equal(scopeAllowsPath("bank", ["dev"]), false);
  assert.equal(scopeAllowsPath("games", ["api", "bank", "action"]), false);
  assert.equal(scopeAllowsPath("panel", ["api", "bank", "action"]), true);
  assert.equal(scopeAllowsPath("panel", ["dev"]), false);
  assert.equal(scopeAllowsPath("dev", ["api", "dev", "state"]), true);
});

test("انتهاء dev أقصر، وسقف TTL لا يتجاوز ساعة مهما طُلب", () => {
  const now = 5_000;
  const dev = verifyScopedWebToken(signScopedWebToken({ u: U, c: C, scope: "dev", now }), { now });
  assert.equal(dev.payload.exp - now, DEV_WEB_TOKEN_TTL_MS);
  const long = verifyScopedWebToken(signScopedWebToken({ u: U, c: C, scope: "games", ttlMs: 365 * 24 * 3600 * 1000, now }), { now });
  assert.equal(long.payload.exp - now, WEB_TOKEN_TTL_MS);
});

test("عبث بالتوقيع أو النطاق يُرفض، والرابط بلا رقم/اسم/محادثة", () => {
  const token = signScopedWebToken({ u: U, c: C, scope: "games" });
  const tampered = token.slice(0, -2) + (token.endsWith("aa") ? "bb" : "aa");
  assert.equal(verifyScopedWebToken(tampered).ok, false);
  assert.throws(() => signScopedWebToken({ u: U, c: C, scope: "admin" }));
  const link = scopedWebLink("https://example.test", "/bank", { u: U, c: C, scope: "bank" });
  const url = new URL(link);
  assert.deepEqual([...url.searchParams.keys()], ["t"]);
  assert.ok(!link.includes("111") || url.searchParams.get("t").length > 20);
  assert.ok(!url.searchParams.has("u") && !url.searchParams.has("n") && !url.searchParams.has("c"));
});

test("المسارات المالية والمطوّر تتطلب توكناً مقيّداً", () => {
  assert.equal(pathRequiresScopedToken(["api", "bank", "action"]), true);
  assert.equal(pathRequiresScopedToken(["bank"]), true);
  assert.equal(pathRequiresScopedToken(["dev"]), true);
  assert.equal(pathRequiresScopedToken(["games", "xo"]), false);
});
