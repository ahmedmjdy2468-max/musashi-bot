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
    const call = async (method, url, body, extraHeaders = {}) => {
      const r = await fetch(base + url, { method, headers: { "content-type": "application/json", cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; "), ...extraHeaders }, body: body === undefined ? undefined : JSON.stringify(body) });
      for (const c of r.headers.getSetCookie()) { const [kv, ...attrs] = c.split(";"); const [k, v] = kv.split("="); if (/Max-Age=0/i.test(attrs.join(";"))) delete jar[k]; else jar[k] = v; }
      const text = await r.text();
      let json = null; try { json = JSON.parse(text); } catch { /* audio/sse/empty */ }
      return { status: r.status, json, text, headers: r.headers };
    };
    return { get: (u) => call("GET", u), getRange: (u, range) => call("GET", u, undefined, { range }), post: (u, b) => call("POST", u, b ?? {}), patch: (u, b) => call("PATCH", u, b), del: (u) => call("DELETE", u), jar };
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
  assert.equal(pub.json.maxVolume, 1);
  assert.equal(typeof pub.json.required, "boolean");

  const dev = await d.get("/api/dev/music");
  assert.equal(dev.status, 200);
  assert.equal(dev.json.volume, 0.3);
  s.close();
});

test("الإلزامية + الصوت والحد الأقصى معاً في طلب واحد وتُحفظ الإعدادات", async () => {
  const s = await boot(); const d = await devLogin(s);
  const r = await d.patch("/api/dev/music/settings", { required: true, volume: 0.75, maxVolume: 0.85 });
  assert.equal(r.status, 200);
  assert.equal(r.json.required, true);
  assert.equal(r.json.volume, 0.75);
  assert.equal(r.json.maxVolume, 0.85);
  assert.equal(r.json.autoplayAllowed, false);
  const music = s.store.data.settings.music;
  assert.equal(music.required, true);
  assert.equal(music.volume, 0.75);
  assert.equal(music.maxVolume, 0.85);
  s.close();
});

test("رفض مستوى صوت غير صالح (خارج 0..1 أو غير رقمي) بلا مساس بالإعدادات", async () => {
  const s = await boot(); const d = await devLogin(s);
  for (const bad of [1.5, -0.1, "كثير"]) {
    const r = await d.patch("/api/dev/music/settings", { volume: bad });
    assert.equal(r.status, 400, `volume=${JSON.stringify(bad)}`);
  }
  const pub = await s.client().get("/api/music");
  assert.equal(pub.json.volume, 0.25); // الافتراضي سليم
  s.close();
});

test("ترقية حد الصوت القديم 60% إلى 100%", async () => {
  const s = await boot();
  s.store.data.settings.music = { volume: 0.25, maxVolume: 0.6, tracks: [] };
  const pub = await s.client().get("/api/music");
  assert.equal(pub.json.maxVolume, 1);
  assert.equal(s.store.data.settings.music.maxVolume, 1);
  s.close();
});

test("نقاط إعدادات الموسيقى محمية: بلا جلسة مطور → 401", async () => {
  const s = await boot(); const c = s.client();
  assert.equal((await c.patch("/api/dev/music/settings", { required: true })).status, 401);
  assert.equal((await c.post("/api/dev/music/settings", { volume: 0.2 })).status, 401);
  assert.equal((await c.get("/api/dev/music")).status, 401);
  s.close();
});

test("الواجهة المشتركة متاحة للموقع وتستخدم مشغلاً واحداً بلا تحميل مسبق للمقاطع", async () => {
  const s = await boot(); const c = s.client();
  const r = await c.get("/shared/musashi-ui.js");
  assert.equal(r.status, 200);
  assert.match(r.text, /window\.MusashiMusic/);
  assert.match(r.text, /audioElement\.preload = "none"/);
  assert.match(r.text, /يمنع التشغيل التلقائي/);
  assert.doesNotMatch(r.text, /startAmbient|musicTimer/);
  const adminPage = await c.get("/music-admin");
  assert.equal(adminPage.status, 200);
  assert.match(adminPage.text, /ui\/music-admin\.js/);
  assert.match(adminPage.text, /devTab=music/);
  const adminScript = await c.get("/ui/music-admin.js");
  assert.equal(adminScript.status, 200);
  assert.match(adminScript.text, /api\/dev\/me/);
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

test("إدارة المقاطع: التحقق من بصمة الملف، المعاينة للمطور، التفعيل حسب الموقع، وRange", async () => {
  const s = await boot(); const d = await devLogin(s); const visitor = s.client();
  const bytes = Buffer.alloc(2048, 0);
  bytes.write("ID3", 0, "ascii");
  const upload = await d.post("/api/dev/music", { name: "مقطع تجريبي", mime: "audio/mpeg", data: `data:audio/mpeg;base64,${bytes.toString("base64")}` });
  assert.equal(upload.status, 200);
  assert.equal(upload.json.track.enabled, true, "المقطع المرفوع مفعّل فورًا (شكوى: رفعت موسيقى وما اشتغلت)");
  assert.deepEqual(upload.json.track.sites, ["all"]);
  const id = upload.json.track.id;
  assert.match(id, /^[a-f0-9]{24}$/);

  const blockedPreview = await visitor.get(`/api/dev/music/${id}/audio`);
  assert.equal(blockedPreview.status, 401);
  const preview = await d.getRange(`/api/dev/music/${id}/audio`, "bytes=0-9");
  assert.equal(preview.status, 206);
  assert.equal(preview.text.length, 10);
  assert.equal(preview.headers.get("accept-ranges"), "bytes");
  assert.equal(preview.headers.get("content-range"), `bytes 0-9/${bytes.length}`);

  const spoof = await d.post("/api/dev/music", { name: "ملف مزيف", mime: "audio/ogg", data: `data:audio/ogg;base64,${bytes.toString("base64")}` });
  assert.equal(spoof.status, 400, "نوع MIME المعلن لا يكفي دون بصمة مطابقة");
  const oversize = Buffer.alloc(10 * 1024 * 1024 + 1, 0x49);
  const tooBig = await d.post("/api/dev/music", { name: "ملف كبير", mime: "audio/mpeg", data: `data:audio/mpeg;base64,${oversize.toString("base64")}` });
  assert.equal(tooBig.status, 413);

  const pubNow = await visitor.get("/api/music?site=hub");
  assert.ok(pubNow.json.tracks.some((t) => t.id === id), "يظهر في مركز الألعاب فور الرفع");
  const enable = await d.patch(`/api/dev/music/${id}`, { enabled: true, sites: ["gacha"] });
  assert.equal(enable.status, 200);
  const gacha = await visitor.get("/api/music?site=gacha");
  const bank = await visitor.get("/api/music?site=bank");
  assert.ok(gacha.json.tracks.some((t) => t.id === id));
  assert.ok(!bank.json.tracks.some((t) => t.id === id));
  assert.equal(gacha.json.autoplayAllowed, false);
  const partial = await visitor.getRange(`/api/music/${id}/audio`, "bytes=0-9");
  assert.equal(partial.status, 206);
  assert.equal(partial.text.length, 10);

  const order = await d.patch("/api/dev/music/order", { ids: [id, "built-in"] });
  assert.equal(order.status, 200);
  const del = await d.del(`/api/dev/music/${id}`);
  assert.equal(del.status, 200);
  assert.equal((await visitor.get(`/api/music/${id}/audio`)).status, 404);
  assert.equal((await visitor.del(`/api/dev/music/${id}`)).status, 401);
  s.close();
});
