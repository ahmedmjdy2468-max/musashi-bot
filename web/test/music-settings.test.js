import test from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../server/config.js";
import { createStore } from "../server/store.js";
import { createApp } from "../server/app.js";
import { createMockAdapter } from "../server/adapters/mock.js";
import { hashPassword } from "../server/security.js";

const PW = "correct-horse-battery";
async function boot(extra = {}) {
  const cfg = loadConfig({ NODE_ENV: "test", SUB_PAIR_CODE: "MUSASH12", SESSION_SECRET: "x".repeat(40), DEV_PASSWORD_HASH: hashPassword(PW), DATA_FILE: "", MAX_BOTS: "3", DIST_DIR: "./nope", ...extra });
  const adapter = createMockAdapter();
  const store = createStore(null);
  const { app, dispose } = createApp({ cfg, store, adapter });
  const server = await new Promise((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = () => {
    const jar = {};
    const call = async (method, url, body) => {
      const r = await fetch(base + url, { method, headers: { "content-type": "application/json", cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ") }, body: body === undefined ? undefined : JSON.stringify(body) });
      for (const c of r.headers.getSetCookie()) { const [kv, ...attrs] = c.split(";"); const [k, v] = kv.split("="); if (/Max-Age=0/i.test(attrs.join(";"))) delete jar[k]; else jar[k] = v; }
      let json = null; try { json = await r.json(); } catch { /* sse/empty */ }
      return { status: r.status, json };
    };
    return { get: (u) => call("GET", u), post: (u, b) => call("POST", u, b ?? {}), patch: (u, b) => call("PATCH", u, b), jar };
  };
  return { store, client, base, close: () => { dispose(); server.closeAllConnections(); server.close(); } };
}

async function devLogin(s) {
  const c = s.client();
  const r = await c.post("/api/dev/login", { password: PW });
  assert.equal(r.status, 200);
  return c;
}

test("إصلاح مفتاح الإلزامية: PATCH /api/dev/music/settings يعمل (كان POST فقط → 404 من الواجهة المبنية)", async () => {
  const s = await boot(); const d = await devLogin(s);
  const r = await d.patch("/api/dev/music/settings", { required: true });
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.required, true);
  // POST ما زال يعمل أيضاً
  const r2 = await d.post("/api/dev/music/settings", { required: false });
  assert.equal(r2.status, 200);
  assert.equal(r2.json.required, false);
  s.close();
});

test("مستوى الصوت: PATCH يضبطه، /api/music يعرضه للزوار، و/dev/music للمطور", async () => {
  const s = await boot(); const d = await devLogin(s); const v = s.client();
  const r = await d.patch("/api/dev/music/settings", { volume: 0.3 });
  assert.equal(r.status, 200);
  assert.equal(r.json.volume, 0.3);

  const pub = await v.get("/api/music");
  assert.equal(pub.status, 200);
  assert.equal(pub.json.volume, 0.3);
  assert.equal(typeof pub.json.required, "boolean");

  const dev = await d.get("/api/dev/music");
  assert.equal(dev.status, 200);
  assert.equal(dev.json.volume, 0.3);
  s.close();
});

test("الإلزامية + الصوت معاً في طلب واحد ويُحفظان في قاعدة البيانات", async () => {
  const s = await boot(); const d = await devLogin(s);
  const r = await d.patch("/api/dev/music/settings", { required: true, volume: 0.75 });
  assert.equal(r.status, 200);
  assert.equal(r.json.required, true);
  assert.equal(r.json.volume, 0.75);
  const music = s.store.data.settings.music;
  assert.equal(music.required, true);
  assert.equal(music.volume, 0.75);
  s.close();
});

test("رفض مستوى صوت غير صالح (خارج 0..1 أو غير رقمي) بلا مساس بالإعدادات", async () => {
  const s = await boot(); const d = await devLogin(s);
  for (const bad of [1.5, -0.1, "كثير"]) {
    const r = await d.patch("/api/dev/music/settings", { volume: bad });
    assert.equal(r.status, 400, `volume=${JSON.stringify(bad)}`);
  }
  const pub = await s.client().get("/api/music");
  assert.equal(pub.json.volume, 0.5); // الافتراضي سليم
  s.close();
});

test("نقاط إعدادات الموسيقى محمية: بلا جلسة مطور → 401", async () => {
  const s = await boot(); const c = s.client();
  assert.equal((await c.patch("/api/dev/music/settings", { required: true })).status, 401);
  assert.equal((await c.post("/api/dev/music/settings", { volume: 0.2 })).status, 401);
  assert.equal((await c.get("/api/dev/music")).status, 401);
  s.close();
});

test("بوابة الشات: /api/chat/me يعرض musicRequired بعد تفعيل الإلزامية", async () => {
  const s = await boot(); const d = await devLogin(s); const c = s.client();
  const before = await c.get("/api/chat/me");
  assert.equal(before.json.musicRequired, false);
  await d.patch("/api/dev/music/settings", { required: true });
  const after = await c.get("/api/chat/me");
  assert.equal(after.json.musicRequired, true);
  assert.equal(after.json.musicAccess, false);
  s.close();
});
