/**
 * ربط MUSASHI ANIME بالبوت (anime-site/ على /anime):
 * A1 إقلاع تلقائي من المشرف + بروكسي /anime يصل، والمسارات المطلقة
 *    (/api/* والأصول و/media/* والكوكي) تُعاد كتابتها إلى /anime/*.
 * A2 /health يشمل anime بجانب manga دون كسر شكله.
 * A3 /manga و/panel وAPI الجذر لا تُبتلع ببروكسي الأنمي.
 * A4 سقوط الباكند لا يقتل البوت ويُعاد تشغيله تلقائيًا.
 * A5 غياب الباكند: صفحة عربية «جارٍ تشغيل موساشي أنمي» و503 JSON (لا 502).
 * A6 ANIME_SITE=off: رد عربي واضح ولا إقلاع حتى بـ force.
 * A7 باكند يدوي قائم يُتبنّى بلا نسخة ثانية + بيئة الابن صحيحة.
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
delete process.env.ANIME_SITE;
delete process.env.ANIME_SITE_AUTOSTART;

const { ensureAnimeSite, stopAnimeSite, animeSiteStatus, animeSiteChildEnv } = await import("../lib/animeSiteSupervisor.js");
const { handleGamesWebRequest, rewriteAnimeBody } = await import("../lib/gamesWeb.js");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "anime-sup-"));
const fakeEntry = path.join(tmp, "fake-anime.cjs");
// باكند وهمي يحاكي anime-site/server.js الحقيقي: هوية /api/health،
// مسارات مطلقة /api/* والأصول، كوكي Path=/، و/media/* في JSON.
fs.writeFileSync(fakeEntry, `
const http = require("node:http");
http.createServer((req, res) => {
  const p = req.url.split("?")[0];
  if (p === "/api/health") { res.writeHead(200, {"Content-Type":"application/json"}); return res.end(JSON.stringify({ok:true,service:"musashi-anime-news",version:"test"})); }
  if (p === "/") { res.writeHead(200, {"Content-Type":"text/html; charset=utf-8"}); return res.end('<html><head><link rel="stylesheet" href="/styles.css"><link rel="manifest" href="/manifest.webmanifest"></head><body>ANIME-APP<a href="#/home">الرئيسية</a><script src="/app.js" defer></script></body></html>'); }
  if (p === "/app.js") { res.writeHead(200, {"Content-Type":"text/javascript; charset=utf-8"}); return res.end("fetch('/api/home');const icon='<svg><path d=\\"M0 0\\"/></svg>';navigator.serviceWorker.register('/sw.js');const poster='/hero-art.webp';"); }
  if (p === "/sw.js") { res.writeHead(200, {"Content-Type":"text/javascript; charset=utf-8"}); return res.end("const SHELL = ['/', '/index.html', '/offline.html', '/styles.css', '/app.js'];const api = u.pathname.startsWith('/api/');"); }
  if (p === "/manifest.webmanifest") { res.writeHead(200, {"Content-Type":"application/manifest+json"}); return res.end(JSON.stringify({scope:"/",start_url:"/#/home",icons:[{src:"/logo.webp"}]})); }
  if (p === "/api/home") { res.writeHead(200, {"Content-Type":"application/json","Set-Cookie":"man_session=abc; HttpOnly; Path=/; SameSite=Lax"}); return res.end(JSON.stringify({ok:true,avatar:"/media/u1.png"})); }
  if (p === "/api/auth/login" && req.method === "POST") { let b=""; req.on("data",(c)=>b+=c); req.on("end",()=>{ res.writeHead(200, {"Content-Type":"application/json","Set-Cookie":"man_session=xyz; HttpOnly; Path=/; SameSite=Lax"}); res.end(JSON.stringify({ok:true,echo:b})); }); return; }
  res.writeHead(404, {"Content-Type":"application/json"}); res.end(JSON.stringify({error:"not_found"}));
}).listen(Number(process.env.PORT), "127.0.0.1");
`);

function freePort() {
  return new Promise((resolve) => {
    const s = http.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitHealthy(port, timeoutMs = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (animeSiteStatus().healthy) return true;
    await ensureAnimeSite({ force: true, port, entry: fakeEntry, cwd: tmp });
    if (animeSiteStatus().healthy) return true;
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
function request(port, p, { method = "GET", body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, path: p, method, headers: { Connection: "close", "Content-Type": "application/json" } },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
      }
    );
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

test("A1+A2+A3+A4) إقلاع، بروكسي وإعادة كتابة، health، لا ابتلاع، وإصلاح ذاتي", async () => {
  const port = await freePort();
  const mangaPort = await freePort(); // مغلق: /manga ترد صفحة إقلاعها هي لا الأنمي
  process.env.ANIME_SITE_PORT = String(port);
  process.env.MANGA_SITE_PORT = String(mangaPort);
  delete process.env.ANIME_SITE;
  const router = await startRouter();
  const rp = router.address().port;
  try {
    await ensureAnimeSite({ force: true, port, entry: fakeEntry, cwd: tmp });
    assert.equal(await waitHealthy(port), true, "باكند الأنمي صار صحيًا");
    assert.ok(animeSiteStatus().pid, "عملية ابن حقيقية");

    // /anime ← /anime/ القانوني
    const bare = await request(rp, "/anime");
    assert.equal(bare.status, 302);
    assert.equal(bare.headers.location, "/anime/");

    // الصفحة تصل وأصولها المطلقة صارت تحت /anime/
    const page = await request(rp, "/anime/");
    assert.equal(page.status, 200);
    assert.match(page.body, /ANIME-APP/);
    assert.match(page.body, /href="\/anime\/styles\.css"/);
    assert.match(page.body, /href="\/anime\/manifest\.webmanifest"/);
    assert.match(page.body, /src="\/anime\/app\.js"/);
    assert.match(page.body, /href="#\/home"/, "روابط الهاش تبقى كما هي");

    // app.js: API والأصول وsw تحت /anime/ — وسلاسل SVG لا تُفسد
    const app = await request(rp, "/anime/app.js");
    assert.equal(app.status, 200);
    assert.match(app.body, /fetch\('\/anime\/api\/home'\)/);
    assert.match(app.body, /register\('\/anime\/sw\.js'\)/);
    assert.match(app.body, /'\/anime\/hero-art\.webp'/);
    assert.match(app.body, /"\/><\/svg>/, 'سلسلة "/>" في SVG سليمة');

    // sw.js + manifest: النطاق والـSHELL تحت /anime/
    const sw = await request(rp, "/anime/sw.js");
    assert.match(sw.body, /\['\/anime\/', '\/anime\/index\.html', '\/anime\/offline\.html', '\/anime\/styles\.css', '\/anime\/app\.js'\]/);
    assert.match(sw.body, /startsWith\('\/anime\/api\/'\)/);
    const manifest = JSON.parse((await request(rp, "/anime/manifest.webmanifest")).body);
    assert.equal(manifest.scope, "/anime/");
    assert.equal(manifest.start_url, "/anime/#/home");
    assert.equal(manifest.icons[0].src, "/anime/logo.webp");

    // API: يصل الباكند، /media/* في JSON تُعاد كتابتها، الكوكي ينحصر بـ/anime/
    const api = await request(rp, "/anime/api/home");
    assert.equal(api.status, 200);
    assert.equal(JSON.parse(api.body).avatar, "/anime/media/u1.png");
    assert.match(String(api.headers["set-cookie"]), /Path=\/anime\/;/);
    const login = await request(rp, "/anime/api/auth/login", { method: "POST", body: JSON.stringify({ email: "a@b.c" }) });
    assert.equal(login.status, 200);
    assert.match(JSON.parse(login.body).echo, /a@b\.c/, "جسم POST وصل الباكند");
    assert.match(String(login.headers["set-cookie"]), /Path=\/anime\/;/);

    // A2) /health: anime بجانب manga والشكل القديم محفوظ
    const health = JSON.parse((await request(rp, "/health")).body);
    assert.equal(health.ok, true);
    assert.equal(health.bot, "MUSASHI");
    assert.ok(health.manga && typeof health.manga === "object", "manga ما زالت موجودة");
    assert.equal(health.anime.enabled, true);
    assert.equal(health.anime.healthy, true);
    assert.equal(health.anime.port, undefined, "/health لا يكشف المنافذ الداخلية");
    assert.equal(health.anime.restarts, undefined, "/health لا يكشف إعادات التشغيل");
    assert.equal(health.pid, undefined, "/health لا يكشف pid");

    // A3) لا ابتلاع: /manga لمانجاها، /panel للوحته، و/api الجذر ليس أنمي
    const mangaBare = await request(rp, "/manga");
    assert.equal(mangaBare.status, 302, "/manga العاري يحوّل للقانوني");
    assert.equal(mangaBare.headers.location, "/manga/");
    const manga = await request(rp, "/manga/");
    assert.doesNotMatch(manga.body, /ANIME-APP|موساشي أنمي/);
    assert.match(manga.body, /المانجا/);
    const panel = await request(rp, "/panel");
    assert.equal(panel.status, 200);
    assert.doesNotMatch(panel.body, /ANIME-APP/);
    const rootApi = await request(rp, "/api/home");
    assert.notEqual(rootApi.status, 200, "API الأنمي لا تُخدم من الجذر");
    assert.doesNotMatch(rootApi.body, /u1\.png/);

    // A4) اقتل الباكند: البوت حي والمشرف يعيد الإقلاع وحده
    process.kill(animeSiteStatus().pid, "SIGKILL");
    const t0 = Date.now();
    let back = false;
    while (Date.now() - t0 < 10000) {
      await sleep(300);
      const r = await request(rp, "/anime/").catch(() => null);
      if (r?.status === 200 && /ANIME-APP/.test(r.body)) { back = true; break; }
    }
    assert.equal(back, true, "عاد /anime يعمل بعد قتل الباكند دون تدخل");
    assert.ok(animeSiteStatus().restarts >= 1);
  } finally {
    stopAnimeSite();
    router.close();
    await sleep(300);
  }
});

test("A5) غياب الباكند: صفحة عربية «جارٍ تشغيل موساشي أنمي» و503 JSON — لا 502", async () => {
  const port = await freePort(); // مغلق: لا باكند
  process.env.ANIME_SITE_PORT = String(port);
  delete process.env.ANIME_SITE;
  const router = await startRouter();
  try {
    const page = await request(router.address().port, "/anime/");
    assert.equal(page.status, 503);
    assert.match(page.headers["content-type"], /text\/html/);
    assert.match(page.body, /جارٍ تشغيل موساشي أنمي/);
    assert.match(page.body, /http-equiv="refresh"/);
    const api = await request(router.address().port, "/anime/api/home");
    assert.equal(api.status, 503);
    const payload = JSON.parse(api.body);
    assert.equal(payload.error, "ANIME_OFFLINE");
    assert.equal(payload.retryable, true);
    assert.match(payload.message, /موساشي أنمي/);
  } finally {
    stopAnimeSite();
    router.close();
  }
});

test("A6) ANIME_SITE=off: رد عربي واضح ولا إقلاع حتى بـ force", async () => {
  const port = await freePort();
  process.env.ANIME_SITE_PORT = String(port);
  process.env.ANIME_SITE = "off";
  const router = await startRouter();
  try {
    const st = await ensureAnimeSite({ force: true, port, entry: fakeEntry, cwd: tmp });
    assert.equal(st.enabled, false);
    assert.equal(st.pid, null, "off إيقاف كامل: لا عملية ابن");
    const page = await request(router.address().port, "/anime/");
    assert.equal(page.status, 503);
    assert.match(page.body, /موساشي أنمي متوقف حاليًا/);
    assert.doesNotMatch(page.body, /http-equiv="refresh"/, "لا تحديث تلقائي لقرار إعداد");
    const api = await request(router.address().port, "/anime/api/home");
    assert.equal(api.status, 503);
    assert.equal(JSON.parse(api.body).error, "ANIME_DISABLED");
    const health = JSON.parse((await request(router.address().port, "/health")).body);
    assert.equal(health.anime.enabled, false);
    assert.ok(health.manga, "manga في /health لم تتأثر");
  } finally {
    delete process.env.ANIME_SITE;
    stopAnimeSite();
    router.close();
  }
});

test("A7) تبنّي باكند يدوي + بيئة الابن (ADMIN_TOKEN/DATA_DIR/SMTP/ANASTASIA)", async () => {
  const port = await freePort();
  process.env.ANIME_SITE_PORT = String(port);
  delete process.env.ANIME_SITE;
  const manual = spawn(process.execPath, [fakeEntry], {
    cwd: tmp, stdio: "ignore", env: { ...process.env, PORT: String(port) },
  });
  try {
    await sleep(600);
    await ensureAnimeSite({ force: true, port, entry: fakeEntry, cwd: tmp });
    const st = animeSiteStatus();
    assert.equal(st.healthy, true);
    assert.equal(st.adopted, true);
    assert.equal(st.pid, null, "لا عملية ابن مولّدة فوق اليدوية");
  } finally {
    stopAnimeSite();
    manual.kill("SIGKILL");
    await sleep(200);
  }

  const saved = { ...process.env };
  try {
    process.env.ANIME_ADMIN_TOKEN = "anime-token";
    process.env.ADMIN_TOKEN = "general-token";
    process.env.SMTP_HOST = "smtp.example.com";
    process.env.ANASTASIA_API_BASE = "https://official.example/api";
    process.env.GEMINI_API_KEY = "gemini-test";
    process.env.GROQ_API_KEY = "groq-test";
    process.env.TRANSLATE_MODEL = "translate-test-model";
    delete process.env.ANIME_DATA_DIR;
    delete process.env.DATA_DIR;
    const env = animeSiteChildEnv(8899, {});
    assert.equal(env.PORT, "8899");
    assert.equal(env.HOST, "127.0.0.1");
    assert.equal(env.ADMIN_TOKEN, "anime-token", "ANIME_ADMIN_TOKEN يتقدم على العام");
    assert.equal(env.SMTP_HOST, "smtp.example.com", "SMTP_* تُمرَّر");
    assert.equal(env.ANASTASIA_API_BASE, "https://official.example/api", "ANASTASIA_* تُمرَّر");
    assert.equal(env.GEMINI_API_KEY, "gemini-test", "مفاتيح الذكاء تُمرَّر لتعريب القصص");
    assert.equal(env.GROQ_API_KEY, "groq-test", "مفاتيح الذكاء تُمرَّر لتعريب القصص");
    assert.equal(env.TRANSLATE_MODEL, "translate-test-model", "TRANSLATE_* تُمرَّر");
    assert.match(env.DATA_DIR, /anime-site[/\\]data$/, "DATA_DIR الافتراضي anime-site/data");
    assert.equal(env.NODE_ENV, "production", "test من بيئة البوت لا تُمرَّر (الموقع لا يستمع فيها)");
    assert.equal(animeSiteChildEnv(8899, { NODE_ENV: "development" }).NODE_ENV, "development", "opts.env الصريح يُحفظ");
    delete process.env.ANIME_ADMIN_TOKEN;
    assert.equal(animeSiteChildEnv(8899, {}).ADMIN_TOKEN, "general-token", "الرجوع لـ ADMIN_TOKEN العام");
    delete process.env.ADMIN_TOKEN;
    assert.equal("ADMIN_TOKEN" in animeSiteChildEnv(8899, {}), false, "بلا رمز: المتغير غائب بصدق");
    process.env.ANIME_DATA_DIR = "/tmp/anime-data-x";
    assert.equal(animeSiteChildEnv(8899, {}).DATA_DIR, "/tmp/anime-data-x");
  } finally {
    for (const k of ["ANIME_ADMIN_TOKEN", "ADMIN_TOKEN", "SMTP_HOST", "ANASTASIA_API_BASE", "ANIME_DATA_DIR", "DATA_DIR", "GEMINI_API_KEY", "GROQ_API_KEY", "TRANSLATE_MODEL"]) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
});

test("A8) توافق النسخة المدمجة: JS المُبادئ بـ BASE لا يُضاعف، وrobots لا تُضاعف", async () => {
  const integrated = "const BASE = '/anime';fetch(BASE + '/api/home');const p = BASE + '/hero-art.webp';";
  assert.equal(
    rewriteAnimeBody(integrated, { targetPath: "/app.js", contentType: "text/javascript" }),
    integrated,
    "app.js المدمج يبقى كما هو"
  );
  const swIntegrated = "const BASE = new URL(self.registration.scope).pathname;const SHELL = ['/', '/app.js'].map(x => BASE + x);";
  assert.equal(
    rewriteAnimeBody(swIntegrated, { targetPath: "/sw.js", contentType: "text/javascript" }),
    swIntegrated,
    "sw.js المدمج يبقى كما هو"
  );
  const robotsIntegrated = "User-agent: *\nAllow: /anime/\nDisallow: /anime/api/\nSitemap: https://x.example/anime/sitemap.xml\n";
  assert.equal(
    rewriteAnimeBody(robotsIntegrated, { targetPath: "/robots.txt", contentType: "text/plain" }),
    robotsIntegrated,
    "robots المُبادأة أصلًا لا تُضاعف"
  );
  const robotsOriginal = "User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: https://x.example/sitemap.xml\n";
  assert.match(
    rewriteAnimeBody(robotsOriginal, { targetPath: "/robots.txt", contentType: "text/plain" }),
    /Sitemap: https:\/\/x\.example\/anime\/sitemap\.xml/
  );
  // HTML مُبادأ أصلًا يبقى، والأصلي المطلق يُعاد كتابته
  assert.equal(
    rewriteAnimeBody('<link href="/anime/styles.css">', { targetPath: "/", contentType: "text/html" }),
    '<link href="/anime/styles.css">'
  );
});
