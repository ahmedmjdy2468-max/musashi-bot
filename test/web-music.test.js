// اختبارات نظام موسيقى موقع التنصيب (M1..M7): عقد الواجهة الجديدة
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadConfig } from "../web/server/config.js";
import { createStore } from "../web/server/store.js";
import { createApp } from "../web/server/app.js";
import { createMockAdapter } from "../web/server/adapters/mock.js";
import { hashPassword } from "../web/server/security.js";

const PW = "correct-horse-battery";

async function boot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "musashi-music-"));
  const dataFile = path.join(dir, "db.json");
  const cfg = loadConfig({
    NODE_ENV: "test", SUB_PAIR_CODE: "MUSASH12", SESSION_SECRET: "x".repeat(40),
    DEV_PASSWORD_HASH: hashPassword(PW), DATA_FILE: dataFile, MAX_BOTS: "5", DIST_DIR: "./nope",
  });
  const adapter = createMockAdapter();
  const store = createStore(dataFile);
  const { app, dispose } = createApp({ cfg, store, adapter });
  const server = await new Promise((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = () => {
    const jar = {};
    const call = async (method, url, body) => {
      const r = await fetch(base + url, { method, headers: { "content-type": "application/json", cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ") }, body: body === undefined ? undefined : JSON.stringify(body) });
      for (const c of r.headers.getSetCookie()) { const [kv] = c.split(";"); const [k, v] = kv.split("="); jar[k] = v; }
      let json = null; try { json = await r.json(); } catch { /* ملف صوتي */ }
      return { status: r.status, json, headers: r.headers };
    };
    return { get: (u) => call("GET", u), post: (u, b) => call("POST", u, b ?? {}), patch: (u, b) => call("PATCH", u, b ?? {}), del: (u) => call("DELETE", u), jar };
  };
  return { store, base, client, dataFile, dir, close: () => { dispose(); server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test("M1: GET /api/music يعيد أغنية مدمجة + المكتبة فارغة افتراضياً", async () => {
  const t = await boot();
  try {
    const r = await t.client().get("/api/music");
    assert.equal(r.status, 200);
    assert.equal(r.json.required, false);
    assert.ok(Array.isArray(r.json.tracks));
    const builtin = r.json.tracks.find((x) => x.builtIn);
    assert.ok(builtin, "يجب أن توجد أغنية مدمجة");
    assert.equal(builtin.id, "built-in");
    assert.match(builtin.url, /^\/images\/musashi\/.+\.mp3$/);
    // ملف الصوت المدمج موجود فعلاً في dist (يُخدم عبر express.static)
    assert.ok(fs.existsSync(path.join(process.cwd(), "web", "dist", "images", "musashi", "pans-labyrinth-lullaby.mp3")), "الصوت المدمج موجود في web/dist/images/musashi");
  } finally { t.close(); }
});

test("M2: GET /api/chat/me يتضمن musicRequired و musicAccess (عقد الواجهة)", async () => {
  const t = await boot();
  try {
    const r = await t.client().get("/api/chat/me");
    assert.equal(r.status, 200);
    assert.equal(typeof r.json.musicRequired, "boolean");
    assert.equal(typeof r.json.musicAccess, "boolean");
    assert.equal(r.json.musicAccess, false);
  } finally { t.close(); }
});

test("M3: POST /api/chat/music-access يمنح الوصول (كوكي + مستخدم الشات)", async () => {
  const t = await boot();
  try {
    const c = t.client();
    const join = await c.post("/api/chat/join", { name: "ساموراي", avatar: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==" });
    assert.equal(join.status, 200);
    const acc = await c.post("/api/chat/music-access", { trackId: "built-in" });
    assert.equal(acc.status, 200);
    assert.equal(acc.json.ok, true);
    const me = await c.get("/api/chat/me");
    assert.equal(me.json.musicAccess, true, "الوصول مسجّل بعد منح الإذن");
    // كوكي mm يكفي وحده حتى بدون مستخدم شات
    const c2 = t.client();
    await c2.post("/api/chat/music-access", { trackId: "built-in" });
    const me2 = await c2.get("/api/chat/me");
    assert.equal(me2.json.musicAccess, true, "الوصول عبر الكوكي يعمل حتى قبل الانضمام");
  } finally { t.close(); }
});

test("M4: رفع أغنية من لوحة المطور + بثها + حذفها", async () => {
  const t = await boot();
  try {
    const c = t.client();
    await c.post("/api/dev/login", { password: PW });
    // رفع: base64 لبيانات صوتية وهمية (1024+ بايت)
    const bytes = Buffer.alloc(2048, 7);
    bytes.write("ID3", 0, "ascii");
    const data = bytes.toString("base64");
    // MIME بديلة (audio/mp3) تُقبل وتُوحَّد — كانت تُرفض رغم سلامة الملف
    const up = await c.post("/api/dev/music", { name: "أغنية تجريبية", mime: "audio/mp3", data });
    assert.equal(up.status, 200);
    assert.ok(up.json.track.id);
    assert.equal(up.json.track.mime, "audio/mpeg");
    assert.match(up.json.track.url, /\/api\/music\/.+\/audio$/);
    const track = up.json.track;
    // الرفع = تفعيل فوري (قرار منتج موثّق في واجهة الإدارة): يظهر للزوار مباشرة
    const pub = await t.client().get("/api/music");
    assert.ok(pub.json.tracks.some((x) => x.id === track.id));
    // ترتيب فريد شامل الأساسي — لا order متعارض يجعل «التالي» غير حتمي
    const orders = pub.json.tracks.map((x) => x.order);
    assert.equal(new Set(orders).size, orders.length);
    // التعطيل يخفيه، وإعادة التفعيل تُظهره
    await c.patch(`/api/dev/music/${track.id}`, { enabled: false });
    assert.ok(!(await t.client().get("/api/music")).json.tracks.some((x) => x.id === track.id));
    const publish = await c.patch(`/api/dev/music/${track.id}`, { enabled: true, sites: ["all"] });
    assert.equal(publish.status, 200);
    const pubEnabled = await t.client().get("/api/music");
    assert.ok(pubEnabled.json.tracks.some((x) => x.id === track.id));
    // بث الملف
    const audio = await fetch(t.base + track.url);
    assert.equal(audio.status, 200);
    assert.match(audio.headers.get("content-type") || "", /audio\//);
    const buf = Buffer.from(await audio.arrayBuffer());
    assert.equal(buf.length, 2048);
    assert.equal(audio.headers.get("content-type"), "audio/mpeg");
    const ranged = await fetch(t.base + track.url, { headers: { range: "bytes=0-9" } });
    assert.equal(ranged.status, 206);
    assert.equal(ranged.headers.get("content-range"), "bytes 0-9/2048");
    assert.equal(Buffer.from(await ranged.arrayBuffer()).length, 10);
    // الملف على القرص داخل مجلد music بجانب قاعدة البيانات
    assert.ok(fs.existsSync(path.join(t.dir, "music")), "مجلد music بجانب db.json");
    // حذف
    const del = await c.del(`/api/dev/music/${track.id}`);
    assert.equal(del.status, 200);
    const pub2 = await t.client().get("/api/music");
    assert.ok(!pub2.json.tracks.some((x) => x.id === track.id));
    const audio2 = await fetch(t.base + track.url);
    assert.equal(audio2.status, 404);
  } finally { t.close(); }
});

test("M5: إعدادات الإلزام + حمايات الرفع (حجم/صيغة/صلاحيات)", async () => {
  const t = await boot();
  try {
    const c = t.client();
    // بدون تسجيل دخول مطور → 401
    const noAuth = await c.post("/api/dev/music", { name: "x", mime: "audio/mpeg", data: Buffer.alloc(2048, 1).toString("base64") });
    assert.equal(noAuth.status, 401);
    await c.post("/api/dev/login", { password: PW });
    // صيغة غير مدعومة
    const badMime = await c.post("/api/dev/music", { name: "أغنية", mime: "application/zip", data: Buffer.alloc(2048, 1).toString("base64") });
    assert.equal(badMime.status, 400);
    // بيانات ناقصة
    const noData = await c.post("/api/dev/music", { name: "أغنية", mime: "audio/mpeg", data: "AAAA" });
    assert.equal(noData.status, 400);
    // إلزام الموسيقى
    const st = await c.post("/api/dev/music/settings", { required: true });
    assert.equal(st.status, 200);
    assert.equal(st.json.required, true);
    const pub = await t.client().get("/api/music");
    assert.equal(pub.json.required, true);
    const me = await t.client().get("/api/chat/me");
    assert.equal(me.json.musicRequired, true);
    // لا يمكن حذف الأغنية المدمجة
    const delBuiltin = await c.del("/api/dev/music/built-in");
    assert.equal(delBuiltin.status, 404);
  } finally { t.close(); }
});

test("M6: كوكي الموسيقى موقّع HMAC — تزويره لا يمنح الوصول", async () => {
  const t = await boot();
  try {
    const c = t.client();
    c.jar.mm = "forged-value";
    const me = await c.get("/api/chat/me");
    assert.equal(me.json.musicAccess, false);
  } finally { t.close(); }
});

test("M7: الواجهة المبنية الجديدة في web/dist تتوافق مع عقد الخادم", async () => {
  const root = process.cwd();
  const html = fs.readFileSync(path.join(root, "web", "dist", "index.html"), "utf8");
  // أسماء الحزم تُقرأ من dist/index.html نفسه — العقد هو وجود بناء محدّث متوافق، لا هاش ثابت
  const jsName = html.match(/assets\/(index-[\w-]+\.js)/)?.[1];
  const cssName = html.match(/assets\/(index-[\w-]+\.css)/)?.[1];
  assert.ok(jsName, "dist/index.html يُحمّل حزمة JS مبنية");
  assert.ok(cssName, "dist/index.html يُحمّل CSS مبني");
  assert.ok(!fs.existsSync(path.join(root, "web", "dist", "assets", "index-BO-0165y.js")), "البناء القديم حُذف");
  const js = fs.readFileSync(path.join(root, "web", "dist", "assets", jsName), "utf8");
  for (const ep of ["/api/dev/music", "/api/dev/music/settings"]) {
    assert.ok(js.includes(ep), `الواجهة تستدعي ${ep} — والخادم يوفّره`);
  }
  assert.match(html, /shared\/musashi-ui\.js/);
  const sharedUi = fs.readFileSync(path.join(root, "lib", "webgames", "musashi-ui.js"), "utf8");
  assert.match(sharedUi, /\/api\/music\?/);
  // الصور الخمس المرجعية موجودة في dist
  for (const img of ["autumn-samurai.jpg", "forest-samurai.jpg", "samurai-crow.jpg", "sky-samurai.jpg", "sunset-samurai.jpg"]) {
    assert.ok(fs.existsSync(path.join(root, "web", "dist", "images", "musashi", img)), img);
  }
  assert.ok(fs.existsSync(path.join(root, "web", "dist", "images", "musashi", "pans-labyrinth-lullaby.mp3")));
});
