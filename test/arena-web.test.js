/**
 * ⚔️ MUSASHI BOT · test/arena-web.test.js
 * ساحة القتال الداخلية على الويب:
 * - الرابط الموقّع (arenaLink) بلا GAMES_URL → null، ومعه → رابط /arena بتوكّن صالح.
 * - arenaState: ملف قتالي حقيقي من UltraDB (خصائص رقمية + سلاح) بلا انهيار لحساب جديد.
 * - المتصدرون من samurai.wins وسجل المبارزات يُحسم فوز/خسارة نسبةً للطالب.
 * - توكن غير صالح → 401 ومسار مجهول → 404 والصفحة HTML.
 * للقراءة فقط — لا يبدأ أي مبارزة من الويب.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";

import { arenaLink, arenaState, handleArenaWebRequest } from "../lib/arenaWeb.js";
import { verifyScopedWebToken } from "../lib/bank/webToken.js";

const JID = "966500000006@s.whatsapp.net";
const OTHER = "966500000007@s.whatsapp.net";
const NOW = 1_700_000_050_000;

function seedDb() {
  global.db = {
    users: {
      [JID]: { cookies: 100, level: 7, name: "ساموراي", samurai: { wins: 4, losses: 1, bestStreak: 2 } },
      [OTHER]: { cookies: 50, level: 3, samurai: { wins: 9, losses: 2, bestStreak: 5 } },
    },
    duelHistory: [
      { id: "d1", winnerJid: JID, winnerName: "ساموراي", loserJid: OTHER, loserName: "خصم", rounds: 4, practice: false, at: NOW - 100 },
      { id: "d2", winnerJid: OTHER, winnerName: "خصم", loserJid: JID, loserName: "ساموراي", rounds: 6, practice: true, at: NOW - 50 },
    ],
    touch: () => {},
    flushSync: () => {},
  };
}

function fakeReq(method, url) {
  const req = new EventEmitter();
  req.method = method;
  req.url = url;
  process.nextTick(() => req.emit("end"));
  return req;
}

function fakeRes() {
  return {
    statusCode: null,
    headers: null,
    body: "",
    writeHead(code, headers) { this.statusCode = code; this.headers = headers; },
    end(chunk) { if (chunk) this.body += String(chunk); this.ended = true; },
  };
}

async function call(method, path) {
  const res = fakeRes();
  const url = new URL("http://localhost" + path);
  const parts = url.pathname.split("/").filter(Boolean);
  await handleArenaWebRequest(fakeReq(method, path), res, url, parts);
  let json = null;
  try { json = JSON.parse(res.body); } catch {}
  return { res, json };
}

test("AW1) الرابط الموقّع: null بلا GAMES_URL وصحيح معه", () => {
  delete process.env.GAMES_URL;
  delete process.env.PUBLIC_WEB_URL;
  assert.equal(arenaLink("chat", JID), null);
  process.env.GAMES_URL = "https://musashi.example.com";
  const link = arenaLink("chat", JID, "أحمد");
  assert.ok(link.startsWith("https://musashi.example.com/arena?"));
  const parsed = new URL(link);
  assert.equal(parsed.searchParams.get("u"), null, "لا رقم في الرابط");
  assert.equal(parsed.searchParams.get("c"), null, "لا محادثة في الرابط");
  assert.equal(parsed.searchParams.get("n"), null, "لا اسم في الرابط");
  const v = verifyScopedWebToken(parsed.searchParams.get("t"));
  assert.equal(v.ok, true);
  assert.equal(v.payload.scope, "arena");
  assert.equal(v.payload.u, JID);
  delete process.env.GAMES_URL;
});

test("AW2) arenaState: ملف قتالي حقيقي بلا انهيار حتى لحساب جديد", () => {
  seedDb();
  const s = arenaState(JID, { now: NOW });
  assert.equal(s.ok, true);
  for (const k of ["hp", "atk", "def", "spd"]) assert.equal(typeof s.profile[k], "number");
  assert.equal(s.profile.samuraiLevel, 7);
  assert.ok(s.weapon.name);
  assert.ok(s.weapon.level >= 1);
  assert.ok(s.banner && s.banner.title);
  assert.ok(s.banner.endsInMs > 0 && s.banner.endsInMs <= 7 * 24 * 60 * 60 * 1000);
  assert.equal(s.active, null);
  const fresh = arenaState("966500000099@s.whatsapp.net", { now: NOW });
  assert.equal(fresh.ok, true);
});

test("AW3) المتصدرون مرتبون بالانتصارات والسجل يُحسم فوز/خسارة", () => {
  seedDb();
  const s = arenaState(JID, { now: NOW });
  assert.equal(s.leaderboard.length, 2);
  assert.equal(s.leaderboard[0].wins, 9);
  assert.equal(s.leaderboard[1].wins, 4);
  assert.equal(s.history.length, 2);
  assert.equal(s.history[0].result, "خسارة");
  assert.equal(s.history[0].practice, true);
  assert.equal(s.history[1].result, "فوز");
  assert.equal(s.history[1].opponentName, "خصم");
});

test("AW4) توكن غير صالح → 401 ومسار مجهول → 404 والصفحة HTML", async () => {
  seedDb();
  const bad = await call("GET", "/api/arena/state?t=bogus.token");
  assert.equal(bad.res.statusCode, 401);
  const unknown = await call("GET", "/api/arena/nope");
  assert.equal(unknown.res.statusCode, 404);
  const page = await call("GET", "/arena");
  assert.equal(page.res.statusCode, 200);
  assert.match(String(page.res.headers["Content-Type"] || ""), /text\/html/);
  assert.ok(page.res.body.includes("ساحة القتال"));
});
