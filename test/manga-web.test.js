/**
 * 📚 MUSASHI BOT · test/manga-web.test.js
 * قارئ المانها الداخلي (نمط Tachiyomi):
 * - الرابط الموقّع (mangaLink) بلا GAMES_URL → null، ومعه → رابط /manga بتوكّن صالح.
 * - الحالة (state) بدون توكن → 401، ومع توكن → مكتبة العضو.
 * - الإجراءات: مفضلة/متابعة/تقدم قراءة/وضع ليلي عبر POST موقّع.
 * - مسار مجهول → 404 + صفحة القارئ تُخدَّم text/html.
 * بلا أي طلب شبكة — كل شيء عبر توقيع UltraDB المحلي.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";

import { mangaLink, handleMangaWebRequest, resetMangaWebForTests } from "../lib/mangaWeb.js";
import { signWebToken, verifyWebToken } from "../lib/bankWeb.js";

const JID = "966500000005@s.whatsapp.net";
const CHAT = "966500000005@s.whatsapp.net";

function seedDb() {
  global.db = { users: {}, manga: {}, touch: () => {}, flushSync: () => {} };
}

function fakeReq(method, url, body) {
  const req = new EventEmitter();
  req.method = method;
  req.url = url;
  process.nextTick(() => {
    if (body) req.emit("data", Buffer.from(body));
    req.emit("end");
  });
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

async function call(method, path, { body } = {}) {
  const res = fakeRes();
  const url = new URL("http://localhost" + path);
  const parts = url.pathname.split("/").filter(Boolean);
  await handleMangaWebRequest(fakeReq(method, path, body), res, url, parts);
  let json = null;
  try { json = JSON.parse(res.body); } catch {}
  return { res, json };
}

test("MW1) الرابط الموقّع: null بلا GAMES_URL وصحيح معه", () => {
  delete process.env.GAMES_URL;
  delete process.env.PUBLIC_WEB_URL;
  assert.equal(mangaLink(CHAT, JID, "أحمد"), null);
  process.env.GAMES_URL = "https://musashi.example.com";
  const link = mangaLink(CHAT, JID, "أحمد");
  assert.ok(link.startsWith("https://musashi.example.com/manga?"));
  const token = new URL(link).searchParams.get("t");
  const v = verifyWebToken(token, { u: JID, c: CHAT });
  assert.equal(v.ok, true);
  delete process.env.GAMES_URL;
});

test("MW2) الحالة بدون توكن → 401 ومع توكن → مكتبة العضو", async () => {
  seedDb();
  const noTok = await call("GET", "/api/manga/state");
  assert.equal(noTok.res.statusCode, 401);
  const token = signWebToken({ u: JID, c: CHAT });
  const ok = await call("GET", `/api/manga/state?t=${encodeURIComponent(token)}`);
  assert.equal(ok.res.statusCode, 200);
  assert.equal(ok.json.ok, true);
  assert.ok(Array.isArray(ok.json.favorites));
  assert.ok(Array.isArray(ok.json.following));
  assert.equal(typeof ok.json.night, "boolean");
});

test("MW3) مفضلة ومتابعة عبر POST موقّع وتظهر في الحالة", async () => {
  seedDb();
  const token = signWebToken({ u: JID, c: CHAT });
  const body = JSON.stringify({ token, op: "fav", mangaId: "mdx:abc", title: "ون بيس", coverUrl: "https://x/c.jpg" });
  const r1 = await call("POST", "/api/manga/action", { body });
  assert.equal(r1.json.ok, true);
  assert.equal(r1.json.favorited, true);
  const r2 = await call("POST", "/api/manga/action", { body });
  assert.equal(r2.json.favorited, false);
  const bodyFollow = JSON.stringify({ token, op: "follow", mangaId: "mdx:abc", title: "ون بيس" });
  const r3 = await call("POST", "/api/manga/action", { body: bodyFollow });
  assert.equal(r3.json.following, true);
  const st = await call("GET", `/api/manga/state?t=${encodeURIComponent(token)}`);
  assert.equal(st.json.favorites.length, 0);
  assert.equal(st.json.following.length, 1);
  assert.equal(st.json.following[0].id, "mdx:abc");
});

test("MW4) حفظ تقدم القراءة والوضع الليلي", async () => {
  seedDb();
  const token = signWebToken({ u: JID, c: CHAT });
  const prog = JSON.stringify({ token, op: "progress", mangaId: "mdx:xyz", chapter: "1044", page: 3, totalPages: 15, title: "ون بيس" });
  const r = await call("POST", "/api/manga/action", { body: prog });
  assert.equal(r.json.ok, true);
  const night = JSON.stringify({ token, op: "night" });
  const r2 = await call("POST", "/api/manga/action", { body: night });
  assert.equal(r2.json.ok, true);
  assert.equal(r2.json.night, true);
  const r3 = await call("POST", "/api/manga/action", { body: night });
  assert.equal(r3.json.night, false);
  const st = await call("GET", `/api/manga/state?t=${encodeURIComponent(token)}`);
  assert.equal(st.json.lastRead.id, "mdx:xyz");
  assert.equal(st.json.lastRead.chapter, "1044");
});

test("MW5) مسار مجهول → 404 وصفحة القارئ تُخدَّم HTML", async () => {
  seedDb();
  const unknown = await call("GET", "/api/manga/whatever");
  assert.equal(unknown.res.statusCode, 404);
  const page = await call("GET", "/manga");
  assert.equal(page.res.statusCode, 200);
  assert.match(String(page.res.headers["Content-Type"] || ""), /text\/html/);
  assert.ok(page.res.body.includes("قارئ المانها"));
  resetMangaWebForTests();
});
