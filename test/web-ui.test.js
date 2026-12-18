/**
 * 🎨 MUSASHI BOT · test/web-ui.test.js
 * الواجهة الموحدة لصفحات الويب الداخلية (musashi-ui.js):
 * - تُقدَّم من /ui/musashi-ui.js بنوع text/javascript وتحوي المؤثرات والقصاصات بلا روابط خارجية.
 * - كل صفحات lib/webgames/*.html تُحمّل الواجهة قبل </body>.
 * - خطافات الفوز/الخسارة في الألعاب محميّة بفحص typeof (لا تنكسر لو حُذف الملف).
 * - مسار /ui غير معروف → 404.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";

import { handleGamesWebRequest } from "../lib/gamesWeb.js";

const WEBGAMES_DIR = path.join(process.cwd(), "lib", "webgames");
const UI_FILE = path.join(WEBGAMES_DIR, "musashi-ui.js");

function fakeReq(method, url) {
  const req = new EventEmitter();
  req.method = method;
  req.url = url;
  req.pipe = () => {};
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

async function call(method, url) {
  const res = fakeRes();
  await handleGamesWebRequest(fakeReq(method, url), res);
  return res;
}

test("WU1) musashi-ui.js يُقدَّم من /ui/musashi-ui.js ويحوي المؤثرات بلا روابط خارجية", async () => {
  assert.ok(fs.existsSync(UI_FILE), "ملف الواجهة الموحدة مفقود");
  const res = await call("GET", "/ui/musashi-ui.js");
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["Content-Type"], "text/javascript; charset=utf-8");
  const src = String(res.body);
  for (const needle of ["victory", "confetti", "levelup", "MusashiUI", "AudioContext", "musashi_sfx", "musashi_music", "vibrate", "mountMusicPlayer", "loadMusicList", "mst-flash"]) {
    assert.ok(src.includes(needle), `ينقص ${needle} من الواجهة الموحدة`);
  }
  for (const sfxName of ["click", "coin", "win", "lose", "levelup", "rare"]) {
    assert.ok(src.includes(`${sfxName}:`), `ينقص المؤثر ${sfxName}`);
  }
  // يُسمح فقط بمساحة أسماء SVG داخل data:URI (الخلفية الحُبيبية) — ليست رابطاً خارجياً ولا تُحمَّل من الشبكة.
  assert.doesNotMatch(src.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, ""), /https?:\/\//u, "لا يجوز أي رابط خارجي في الواجهة الموحدة");
});

test("WU2) كل صفحات الويب الداخلية تُحمّل الواجهة الموحدة قبل نهاية body", () => {
  const pages = fs.readdirSync(WEBGAMES_DIR).filter((f) => f.endsWith(".html"));
  assert.ok(pages.length >= 15, `عدد الصفحات أقل من المتوقع: ${pages.length}`);
  for (const page of pages) {
    const html = fs.readFileSync(path.join(WEBGAMES_DIR, page), "utf8");
    // PR30 (شطرنج واحد موحّد): chess.html/chess-legend.html صفحتا تحويل فوري
    // إلى /chess/ فقط — لا واجهة فيهما لتحميل musashi-ui، والموحّدة نفسها
    // (chess-unified/index.html) تحمّلها. نتحقق من التحويل بدل الإعفاء الأعمى.
    if (page === "chess.html" || page === "chess-legend.html") {
      assert.match(html, /location\.replace\("\/chess\/\?"/, `${page}: تحويل للموحّد`);
      continue;
    }
    const idx = html.indexOf('<script src="/ui/musashi-ui.js" defer></script>');
    assert.ok(idx > -1, `${page} لا تُحمّل الواجهة الموحدة`);
    const bodyEnd = html.lastIndexOf("</body>");
    assert.ok(idx < bodyEnd, `${page}: وسم السكربت بعد نهاية body`);
  }
});

test("WU3) خطافات الفوز/الخسارة موجودة ومحميّة بفحص typeof في كل الألعاب", () => {
  const expect = {
    "xo.html": ["MusashiUI.victory()", "MusashiUI.sfx.lose()"],
    "memory.html": ["MusashiUI.victory()"],
    "snake.html": ['sfx("lose")', 'sfx("coin")'],
    "sonic.html": ['sfx("lose")'],
    "doom.html": ["MusashiUI.sfx.lose()", "MusashiUI.sfx.levelup()"],
    "mines.html": ["MusashiUI.sfx.lose()", "MusashiUI.victory()"],
    "roulette.html": ["MusashiUI.victory()"],
    "gacha.html": ["MusashiUI.sfx.rare()", "MusashiUI.victory()"],
    "weapons.html": ["MusashiUI.sfx.coin()"],
    "bank.html": ["MusashiUI.sfx.coin()"],
  };
  for (const [page, hooks] of Object.entries(expect)) {
    const html = fs.readFileSync(path.join(WEBGAMES_DIR, page), "utf8");
    for (const hook of hooks) {
      assert.ok(html.includes(hook), `${page} ينقصه الخطاف ${hook}`);
    }
    // كل سطر يستدعي MusashiUI مباشرة يجب أن يحمل حارس typeof في السطر نفسه
    // (يشمل مساعد sfx المحلي، وboom+lose المتشاركين حارسًا واحدًا في mines).
    for (const line of html.split("\n")) {
      if (/MusashiUI\.[A-Za-z]/.test(line) && /MusashiUI\.[^ (]*\(/.test(line)) {
        assert.ok(line.includes('typeof MusashiUI !== "undefined"'),
          `${page}: استدعاء MusashiUI غير محميّ بفحص typeof: ${line.trim().slice(0, 90)}`);
      }
    }
    if (/const sfx = n =>/.test(html)) {
      assert.match(html, /const sfx = n => \{ try \{ if \(typeof MusashiUI !== "undefined" && MusashiUI\.sfx && MusashiUI\.sfx\[n\]\) MusashiUI\.sfx\[n\]\(\); \} catch \(e\) \{\} \};/, `${page}: مساعد sfx غير محميّ`);
    }
  }
});

test("WU4) مسار /ui غير معروف → 404", async () => {
  const savedProxy = process.env.SITE_PROXY;
  process.env.SITE_PROXY = "0";
  try {
    const res = await call("GET", "/ui/unknown.js");
    assert.equal(res.statusCode, 404);
  } finally {
    if (savedProxy === undefined) delete process.env.SITE_PROXY;
    else process.env.SITE_PROXY = savedProxy;
  }
});

test("WU7) خط Almarai يُقدَّم من /ui/fonts بقائمة بيضاء صارمة + الواجهة تحمّله عبر @font-face", async () => {
  const src = fs.readFileSync(UI_FILE, "utf8");
  for (const needle of ["/ui/fonts/Almarai-Regular.ttf", "/ui/fonts/Almarai-Bold.ttf", "/ui/fonts/Almarai-ExtraBold.ttf", "font-display:swap"]) {
    assert.ok(src.includes(needle), `ينقص ${needle} من الواجهة الموحدة`);
  }
  const ok = await call("GET", "/ui/fonts/Almarai-Regular.ttf");
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.headers["Content-Type"], "font/ttf");
  const bold = await call("GET", "/ui/fonts/Almarai-ExtraBold.ttf");
  assert.equal(bold.statusCode, 200);
  const missing = await call("GET", "/ui/fonts/Unknown.ttf");
  assert.equal(missing.statusCode, 404);
  const traversal = await call("GET", "/ui/fonts/..%2F.env");
  assert.ok(traversal.statusCode === 404, "مسار الحقن يجب أن يُرفض بـ 404");
});
