import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { signWebToken, verifyWebToken, bankLink, publicWebBase } from "../lib/bankWeb.js";
import { canonicalGachaPath } from "../lib/gachaWebShared.js";
import { buildLink, legacyRedirect } from "../lib/panel/panelCore.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const USER = "967700000001@s.whatsapp.net";
const CHAT = "120363000000000000@g.us";

test("token v2: الحمولة مشفّرة — لا رقم/محادثة/اسم بفك base64", () => {
  const token = signWebToken({ u: USER, c: CHAT, n: "اسم اللاعب" });
  assert.match(token, /^v2\./);
  const decoded = token.split(".").slice(1)
    .map((p) => Buffer.from(p, "base64url").toString("utf8")).join("");
  assert.ok(!decoded.includes("967700000001"), "الرقم غير مقروء");
  assert.ok(!decoded.includes(CHAT) && !decoded.includes("اسم اللاعب"));
  const v = verifyWebToken(token, { u: USER, c: CHAT });
  assert.equal(v.ok, true);
  assert.equal(v.payload.n, "اسم اللاعب");
  // عبث بأي جزء يفشل
  const parts = token.split(".");
  parts[2] = (parts[2][0] === "A" ? "B" : "A") + parts[2].slice(1);
  assert.equal(verifyWebToken(parts.join(".")).ok, false);
  // تعديل الحرف الأخير (بتات حشو base64url) يجب أن يُرفض أيضاً
  const lastChar = (() => { const i = Math.floor(token.length / 2); return token.slice(0, i) + (token[i] === "A" ? "B" : "A") + token.slice(i + 1); })();
  assert.equal(verifyWebToken(lastChar).ok, false);
  assert.equal(verifyWebToken(token, { u: "967700000002@s.whatsapp.net" }).ok, false);
});

test("token قديم payload.sig ما يزال يُتحقق حتى انتهائه", () => {
  process.env.WEB_SECRET = "test-only-web-secret-0123456789abcdef"; // ≥32 حرفًا وإلا تجاهله webSecret
  try {
    const body = Buffer.from(JSON.stringify(
      { u: USER, c: CHAT, iat: Date.now(), exp: Date.now() + 60_000 })).toString("base64url");
    const sig = crypto.createHmac("sha256", process.env.WEB_SECRET)
      .update(body).digest("base64url");
    assert.equal(verifyWebToken(`${body}.${sig}`).ok, true);
    assert.equal(verifyWebToken(`${body}.${sig}x`).ok, false);
  } finally { delete process.env.WEB_SECRET; }
});

test("روابط t فقط: بنك/غاتشا/لوحة/مداخل قديمة بلا c/u/n", () => {
  process.env.GAMES_URL = "https://games.example.com";
  try {
    const url = new URL(bankLink(CHAT, USER, "اسم"));
    assert.deepEqual([...url.searchParams.keys()], ["t"]);
    assert.ok(!url.href.includes("967700000001"));
  } finally { delete process.env.GAMES_URL; }
  assert.equal(canonicalGachaPath(new URLSearchParams(
    { c: CHAT, u: USER, n: "اسم", t: "TOK", evil: "1" })), "/games/gacha?t=TOK");
  // عقد v3 (#87): توكن panel للوحة وحدها — لا يُرفق لقسم آخر، ولا c/u/n أبداً
  assert.equal(buildLink({ href: "/clanwars", token: true },
    { token: "TOK", chat: CHAT, user: USER, name: "اسم" }), "/clanwars");
  assert.equal(buildLink({ href: "/panel?c=x&u=y&n=z", token: true },
    { token: "TOK", chat: CHAT, user: USER, name: "اسم" }), "/panel?t=TOK");
  assert.equal(legacyRedirect("/control", `?t=TOK&c=${CHAT}&u=${USER}&n=x`),
    "/panel?t=TOK");
});

test("publicWebBase يرفض IPv6 mapped الداخلي", () => {
  for (const bad of ["https://[::ffff:7f00:1]", "https://[64:ff9b::a9fe:a9fe]",
                     "https://foo.localhost"]) {
    process.env.GAMES_URL = bad;
    assert.equal(publicWebBase(), null, bad);
  }
  delete process.env.GAMES_URL;
});

test("XSS الغرف: host/players/maxPlayers/standings مهربّة أو رقمية", () => {
  const trivia = read("lib/webgames/trivia.html");
  assert.match(trivia, /\$\{esc\(x\.host\)\} • \$\{Number\(x\.players\) \|\| 0\}\/\$\{Number\(x\.maxPlayers\) \|\| 0\}/);
  assert.match(trivia, /data-id="\$\{esc\(x\.id\)\}"/);
  assert.match(trivia, /\$\{esc\(r\.name\)\} — <b>\$\{Number\(r\.score\) \|\| 0\}<\/b>/);
  assert.doesNotMatch(trivia, /\$\{x\.host\}|\$\{x\.players\}|\$\{x\.maxPlayers\}|\$\{r\.name\}/);
  const hub = read("lib/webgames/hub.html");
  assert.match(hub, /Number\(x\.players\) \|\| 0/);
  assert.match(hub, /Number\(x\.maxPlayers\) \|\| 0/);
  assert.doesNotMatch(hub, /\+ x\.players \+|\+ x\.maxPlayers \+/);
});
