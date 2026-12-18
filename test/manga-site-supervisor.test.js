/**
 * مشرف باكند المانجا الداخلي (إصلاح 502 المانجا):
 * MS1 إقلاع تلقائي من عملية البوت + بروكسي /manga وAPI يعملان.
 * MS2 سقوط الباكند لا يقتل البوت ويُعاد تشغيله تلقائيًا.
 * MS3 غياب الباكند: صفحة عربية «جارٍ التشغيل» للصفحة و503 JSON للـAPI (لا 502 خام).
 * MS4 باكند يدوي قائم يُتبنّى ولا تُولد نسخة ثانية.
 * MS5 بيئة الابن: NODE_ENV=production افتراضيًا (لا رموز تحقق للزوار)
 *     ما لم يُضبط صراحةً في opts.env أو بيئة البوت.
 */
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

process.env.WEB_SECRET ||= "musashi-test-secret-0123456789";
process.env.SITE_PROXY = "0";
process.env.NODE_ENV = "test"; // لا إقلاع تلقائي إلا بـ force داخل هذا الاختبار

const { ensureMangaSite, stopMangaSite, mangaSiteStatus, mangaSiteChildEnv } = await import("../lib/mangaSiteSupervisor.js");
const { handleGamesWebRequest } = await import("../lib/gamesWeb.js");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "manga-sup-"));
const fakeEntry = path.join(tmp, "fake-backend.cjs");
fs.writeFileSync(fakeEntry, `
const http = require("node:http");
http.createServer((req, res) => {
  if (req.url.startsWith("/api/sources")) { res.writeHead(200, {"Content-Type":"application/json"}); return res.end(JSON.stringify({ok:true,sources:[]})); }
  if (req.url.startsWith("/app")) { res.writeHead(200, {"Content-Type":"text/html"}); return res.end("<html>MANGA-APP</html>"); }
  if (req.url.startsWith("/api/catalog/works")) { res.writeHead(200, {"Content-Type":"application/json"}); return res.end(JSON.stringify({ok:true,works:[]})); }
  res.writeHead(404); res.end("{}");
}).listen(Number(process.env.PORT), "127.0.0.1");
`);

function freePort() {
  return new Promise((resolve) => {
    const s = http.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitHealthy(timeoutMs = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (mangaSiteStatus().healthy) return true;
    // فحص الصحة الدوري كل 15ث — هنا نؤكد عبر ensure (probe فوري)
    await ensureMangaSite({ force: true, port: mangaSiteStatus().port, entry: fakeEntry, cwd: tmp });
    if (mangaSiteStatus().healthy) return true;
    await sleep(200);
  }
  return false;
}
function startRouter() {
  const server = http.createServer((req, res) => {
    handleGamesWebRequest(req, res).catch(() => { if (!res.headersSent) res.writeHead(500); res.end("{}"); });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}
function request(port, p) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path: p, headers: { Connection: "close" } }, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("MS1+MS2) إقلاع تلقائي، بروكسي يعمل، وسقوط الباكند يُصلح نفسه", async () => {
  const port = await freePort();
  process.env.MANGA_SITE_PORT = String(port);
  const router = await startRouter();
  try {
    await ensureMangaSite({ force: true, port, entry: fakeEntry, cwd: tmp });
    assert.equal(await waitHealthy(), true, "الباكند صار صحيًا");
    assert.ok(mangaSiteStatus().pid, "عملية ابن حقيقية");

    const bare = await request(router.address().port, "/manga");
    assert.equal(bare.status, 302, "/manga العاري يحوّل للقانوني /manga/");
    assert.equal(bare.headers.location, "/manga/");
    const page = await request(router.address().port, "/manga/");
    assert.equal(page.status, 200);
    assert.match(page.body, /MANGA-APP/);
    const api = await request(router.address().port, "/api/catalog/works");
    assert.equal(api.status, 200);
    assert.equal(JSON.parse(api.body).ok, true);
    const health = await request(router.address().port, "/health");
    assert.equal(JSON.parse(health.body).manga.healthy, true);

    // اقتل الباكند: البوت (هذه العملية) حي، والمشرف يعيد الإقلاع وحده
    process.kill(mangaSiteStatus().pid, "SIGKILL");
    const t0 = Date.now();
    let back = false;
    while (Date.now() - t0 < 10000) {
      await sleep(300);
      const r = await request(router.address().port, "/manga/").catch(() => null);
      if (r?.status === 200 && /MANGA-APP/.test(r.body)) { back = true; break; }
    }
    assert.equal(back, true, "عاد /manga يعمل بعد قتل الباكند دون تدخل");
    assert.ok(mangaSiteStatus().restarts >= 1);
  } finally {
    stopMangaSite();
    router.close();
    await sleep(300);
  }
});

test("MS3) غياب الباكند: صفحة عربية للزائر و503 JSON للـAPI — لا 502 خام", async () => {
  const port = await freePort(); // مغلق: لا باكند
  process.env.MANGA_SITE_PORT = String(port);
  const router = await startRouter();
  try {
    const bare = await request(router.address().port, "/manga");
    assert.equal(bare.status, 302, "/manga العاري يحوّل للقانوني حتى بلا باكند");
    assert.equal(bare.headers.location, "/manga/");
    const page = await request(router.address().port, "/manga/");
    assert.equal(page.status, 503);
    assert.match(page.headers["content-type"], /text\/html/);
    assert.match(page.body, /جارٍ التشغيل|تُقلع الآن/);
    assert.match(page.body, /http-equiv="refresh"/);
    const api = await request(router.address().port, "/api/catalog/works");
    assert.equal(api.status, 503);
    const payload = JSON.parse(api.body);
    assert.equal(payload.error, "MANGA_OFFLINE");
    assert.equal(payload.retryable, true);
  } finally {
    router.close();
  }
});

test("MS4) باكند يدوي قائم يُتبنّى بلا نسخة ثانية", async () => {
  const port = await freePort();
  const manual = spawn(process.execPath, [fakeEntry], {
    cwd: tmp, stdio: "ignore", env: { ...process.env, PORT: String(port) },
  });
  try {
    await sleep(600);
    await ensureMangaSite({ force: true, port, entry: fakeEntry, cwd: tmp });
    const st = mangaSiteStatus();
    assert.equal(st.healthy, true);
    assert.equal(st.adopted, true);
    assert.equal(st.pid, null, "لا عملية ابن مولّدة فوق اليدوية");
  } finally {
    stopMangaSite();
    manual.kill("SIGKILL");
    await sleep(200);
  }
});

test("MS5) NODE_ENV للباكند production افتراضيًا والصريح يُحفظ", async () => {
  const saved = process.env.NODE_ENV;
  try {
    delete process.env.NODE_ENV;
    const def = mangaSiteChildEnv(8787, {});
    assert.equal(def.NODE_ENV, "production", "غياب NODE_ENV لا يعني تطويرًا");
    assert.equal(def.PORT, "8787");
    assert.equal(def.HOST, "127.0.0.1");
    assert.equal(mangaSiteChildEnv(8787, { NODE_ENV: "development" }).NODE_ENV,
      "development", "opts.env الصريح يُحفظ");
    process.env.NODE_ENV = "staging";
    assert.equal(mangaSiteChildEnv(8787, {}).NODE_ENV, "staging",
      "بيئة البوت الصريحة تُحفظ");
    assert.equal(mangaSiteChildEnv(8787, { NODE_ENV: "test" }).NODE_ENV, "test",
      "opts.env يتقدم على بيئة البوت");
    process.env.NODE_ENV = "";
    assert.equal(mangaSiteChildEnv(8787, {}).NODE_ENV, "production",
      "قيمة فارغة = غير مضبوطة");

    // تكامل: عملية ابن حقيقية بلا NODE_ENV في بيئة البوت ترى production
    delete process.env.NODE_ENV;
    const envEntry = path.join(tmp, "env-backend.cjs");
    fs.writeFileSync(envEntry, `
const http = require("node:http");
http.createServer((req, res) => {
  res.writeHead(200, {"Content-Type":"application/json"});
  res.end(JSON.stringify({ ok: true, nodeEnv: process.env.NODE_ENV || null }));
}).listen(Number(process.env.PORT), "127.0.0.1");
`);
    const port = await freePort();
    await ensureMangaSite({ force: true, port, entry: envEntry, cwd: tmp, env: {} });
    let seen = null;
    const t0 = Date.now();
    while (Date.now() - t0 < 8000 && !seen) {
      const r = await request(port, "/api/sources").catch(() => null);
      if (r?.status === 200) seen = JSON.parse(r.body);
      else await sleep(200);
    }
    assert.equal(seen?.nodeEnv, "production", "الابن الحقيقي يعمل كإنتاج");
  } finally {
    stopMangaSite();
    if (saved === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = saved;
    await sleep(300);
  }
});
