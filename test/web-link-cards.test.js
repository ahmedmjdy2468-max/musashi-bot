/**
 * 🎴 MUSASHI BOT · test/web-link-cards.test.js
 * بطاقات روابط الويب الغنية (نمط DOOM) + إصلاح سونيك:
 * - LC1) كل صفحة ويب داخلية لها بطاقة (ألعاب + بوابات).
 * - LC2) نص البطاقة عربي ويحوي الرابط صريحاً.
 * - LC3) الصور المصغّرة PNG مولّدة خالصاً وبحجم يناسب externalAdReply (≤45KB).
 * - LC4) الإرسال عبر conn.msgUrl مع {title, body, img, big:true} وfallback آمن.
 * - LC5) سونيك: عدّاد المسافة والحلقات، بداية هادئة، فيزياء قفز قابلة للعب، وموسيقى/أصوات محميّة.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { WEB_LINK_CARDS, webCardText, webCardThumb, webCardImage, sendWebLinkCard, webLinkCardKeys } from "../lib/webLinkCards.js";
import { WEB_GAMES } from "../lib/gamesWeb.js";

test("LC1) كل صفحات الويب الداخلية لها بطاقة رابط غنية", () => {
  const keys = new Set(webLinkCardKeys());
  for (const game of Object.keys(WEB_GAMES)) {
    assert.ok(keys.has(game), `اللعبة ${game} ليس لها بطاقة`);
  }
  for (const page of ["hub", "roulette", "mines", "weapons", "bank", "manga", "bankdev", "dev", "arena"]) {
    assert.ok(keys.has(page), `الصفحة ${page} ليس لها بطاقة`);
  }
  for (const meta of Object.values(WEB_LINK_CARDS)) {
    assert.ok(meta.title && meta.title.length <= 60, "عنوان البطاقة قصير مناسب لواتساب");
    assert.ok(meta.body && meta.body.length >= 10, "وصف البطاقة عربي مفيد");
    assert.equal(meta.colors.length, 2, "لونان للتدرّج");
  }
});

test("LC2) نص البطاقة عربي ويحوي الرابط صريحاً — ويرفض المفاتيح غير المعروفة", () => {
  const link = "https://games.example/games/doom?c=1&u=2&t=abc";
  const text = webCardText("doom", link);
  assert.ok(text.includes(link), "الرابط نص صريح في الرسالة");
  assert.ok(text.includes("DOOM"), "عنوان اللعبة في النص");
  assert.ok(text.includes("اضغط"), "دعوة للعب بالنص");
  assert.equal(webCardText("unknown", link), null);
  assert.equal(webCardText("doom", null), null);
});

test("LC3) الصور المصغّرة PNG مولّدة خالصاً ≤45KB ومناسبة لـ externalAdReply", () => {
  const seen = new Map();
  for (const key of webLinkCardKeys()) {
    const buf = webCardThumb(key);
    assert.ok(Buffer.isBuffer(buf), `مصغّرة ${key} Buffer`);
    assert.equal(buf.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `مصغّرة ${key} توقيع PNG صالح`);
    assert.ok(buf.length <= 45_000, `مصغّرة ${key} ≤45KB (حالياً ${buf.length})`);
    assert.ok(buf.length > 1000, `مصغّرة ${key} ليست فارغة`);
    seen.set(key, buf);
  }
  for (const key of webLinkCardKeys()) {
    assert.equal(webCardThumb(key), seen.get(key), `مصغّرة ${key} مُخزَّنة (نفس المرجع)`);
  }
  assert.equal(webCardThumb("unknown"), null);
});

test("LC3ب) صور البطاقات من صور موساشي الحقيقية — اختيار ثابت لكل صفحة", () => {
  const seen = new Map();
  for (const key of webLinkCardKeys()) {
    const img = webCardImage(key);
    assert.ok(typeof img === "string" || Buffer.isBuffer(img), `صورة ${key} موجودة`);
    if (typeof img === "string") {
      assert.ok(fs.existsSync(img), `صورة ${key} موجودة فعلاً على القرص`);
      assert.ok(img.includes("assets/musashi"), `صورة ${key} من أصول موساشي`);
    }
    seen.set(key, img);
  }
  for (const key of webLinkCardKeys()) {
    assert.equal(webCardImage(key), seen.get(key), `صورة ${key} ثابتة (نفس الهوية البصرية)`);
  }
  assert.equal(webCardImage("unknown"), null);
});

test("LC4) sendWebLinkCard يرسل عبر msgUrl {title, body, img, big:true} مع fallback آمن", async () => {
  const link = "https://games.example/games/xo?t=tok";
  const calls = [];
  const conn = {
    async msgUrl(jid, text, opts, quoted) {
      calls.push({ jid, text, opts, quoted });
    },
  };
  const sent = await sendWebLinkCard(conn, "123@s.whatsapp.net", "xo", link, { quoted: { id: "q" } });
  assert.equal(sent, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].jid, "123@s.whatsapp.net");
  assert.ok(calls[0].text.includes(link));
  assert.equal(calls[0].opts.big, true, "renderLargerThumbnail مثل بطاقة دوم");
  assert.ok(
    Buffer.isBuffer(calls[0].opts.img) || (typeof calls[0].opts.img === "string" && fs.existsSync(calls[0].opts.img)),
    "صورة البطاقة: Buffer مولّد أو مسار صورة موساشي موجود"
  );
  assert.ok(calls[0].opts.title.includes("اكس"));

  const fallbacks = [];
  const conn2 = { async sendMessage(jid, payload) { fallbacks.push({ jid, payload }); } };
  assert.equal(await sendWebLinkCard(conn2, "123@s.whatsapp.net", "bank", "https://x/bank"), false);
  assert.equal(fallbacks.length, 0, "لا fallback نصي — بدون msgUrl يتخطى البطاقة بصمت");

  assert.equal(await sendWebLinkCard(null, "j", "xo", link), false);
  assert.equal(await sendWebLinkCard(conn, "j", "xo", null), false);
  assert.equal(await sendWebLinkCard(conn, "j", "unknown", link), false);
  const broken = { msgUrl: async () => { throw new Error("boom"); } };
  assert.equal(await sendWebLinkCard(broken, "j", "xo", "https://x/xo"), false);
});

test("LC5) سونيك: عدّاد وبداية هادئة وفيزياء قابلة للعب وأصوات/موسيقى محميّة", () => {
  const html = fs.readFileSync(path.join(process.cwd(), "lib", "webgames", "sonic.html"), "utf8");
  assert.ok(html.includes('id="rings"'), "عداد الحلقات في الشريط");
  assert.ok(html.includes('id="dist"'), "عداد المسافة في الشريط");
  assert.ok(html.includes('id="best"'), "عداد أفضل نتيجة");
  assert.ok(html.includes('sfx("lose")'), "خطاف الخسارة محفوظ (WU3)");
  assert.ok(html.includes("MusashiUI.startMusic()"), "موسيقى هادئة عند البدء");
  assert.ok(html.includes("MusashiUI.stopMusic()"), "توقف الموسيقى عند الخسارة");
  assert.ok(html.includes('sfx("coin")'), "صوت جمع الحلقات");
  assert.ok(html.includes('sfx("move")'), "صوت القفز");
  assert.match(html, /const sfx = n => \{ try \{ if \(typeof MusashiUI !== "undefined" && MusashiUI\.sfx && MusashiUI\.sfx\[n\]\)/, "مساعد sfx محميّ بفحص typeof");
  assert.ok(!html.includes("H*.019"), "الفيزياء القديمة المكسورة أُزيلت");
  assert.ok(html.includes("nextSpawn = 700"), "بداية هادئة — أول عقبة بعد 700px وحلقات بداية قبلها");
  assert.ok(html.includes("MusashiUI.stopMusic()"), "الموسيقى تتوقف عند الخسارة");
  const calls = html.match(/MusashiUI\.\S+\(/g) || [];
  const guards = html.match(/typeof MusashiUI !== "undefined"/g) || [];
  // startMusic/stopMusic مباشرة محمية، وsfx("…") عبر المساعد المحميّ أعلاه
  assert.ok(guards.length >= 3, "حراس typeof للموسيقى ومساعد sfx");
  assert.ok(calls.length <= guards.length + 1, "كل استدعاء MusashiUI محميّ بفحص typeof (عدا MusashiUI.sfx[n] داخل المساعد)");
});

test("LC6) رسالة واحدة بوصف واضح: بطاقة تفاعلية موحّدة بلا ترويسة صورة (الوصف لا يظهر شفافاً) والرابط داخل واتساب عبر أزرار open_webview فقط", () => {
  // البوابات: بطاقة تفاعلية واحدة تحمل (العنوان + المتن + الأزرار)
  // ترويسة الصورة (image: webCardImage) كانت تجعل الوصف يظهر شفافاً فوقها — أُزيلت ليعود شكل الوصف واضحاً كما كان
  const interactiveWiring = [
    ["modules/games/doom.js", '"doom"'],
    ["modules/gacha/gachaPortal.js", '"gacha"'],
    ["modules/games/casino.js", '"roulette"'],
    ["modules/games/casino.js", '"mines"'],
    ["modules/games/hub.js", "hubLink"],
    ["modules/bank/portal.js", 'scope: "bank"'],
    ["modules/manga/manga_web.js", "mangaSiteLink"],
    ["modules/duels/arena_web.js", "arenaLink"],
    ["modules/weapons/portal.js", "weaponsLink"],
    ["modules/owner/devpanel.js", "devLink"],
    ["modules/games/arcadePortal.js", "🎮 بوابة الأركيد"],
    ["modules/games/webLeaderboard.js", "openWebviewButton"],
  ];
  for (const [file, key] of interactiveWiring) {
    const src = fs.readFileSync(path.join(process.cwd(), file), "utf8");
    assert.ok(src.includes("sendInteractiveCard"), `${file}: يستدعي بطاقة تفاعلية موحّدة`);
    assert.ok(!src.includes("webCardImage"), `${file}: بلا ترويسة صورة داخل البطاقة — الوصف يظهر واضحاً غير شفاف`);
    assert.ok(src.includes(key), `${file}: بطاقة ${key}`);
    assert.ok(!src.includes("sendWebLinkCard"), `${file}: لا بطاقة غنية منفصلة — رسالة واحدة لكل أمر`);
  }

  // الرابط لا يوضع نصاً لا في جسم البطاقة ولا في الاحتياطي — زر CTA فقط،
  // والاحتياطي إرشاد قصير بلا توكن (webCtaFallback)
  const linkInFallbackOnly = [
    "modules/bank/portal.js",
    "modules/manga/manga_web.js",
    "modules/games/hub.js",
    "modules/games/casino.js",
    "modules/weapons/portal.js",
    "modules/duels/arena_web.js",
    "modules/owner/devpanel.js",
    "modules/owner/bank_dev.js",
  ];
  for (const file of linkInFallbackOnly) {
    const src = fs.readFileSync(path.join(process.cwd(), file), "utf8");
    assert.ok(src.includes("webCtaFallback"), `${file}: احتياطي نظيف بلا رابط`);
    assert.ok(!src.includes("bodyWithLink"), `${file}: لا bodyWithLink`);
    assert.ok(!/🔗 \$\{url\}/.test(src), `${file}: لا رابط خام`);
  }
  const arcadeSrc = fs.readFileSync(path.join(process.cwd(), "modules/games/arcadePortal.js"), "utf8");
  assert.ok(arcadeSrc.includes("withRawUrls: false"), "arcadePortal: جسم البطاقة بلا روابط خام");
  assert.ok(arcadeSrc.includes("webCtaFallback"), "arcadePortal: الاحتياطي بلا روابط خام");

  // أوامر غرف الألعاب: رسالة واحدة — إرشاد زر CTA عبر webPlayLine بلا رابط خام
  for (const file of ["modules/games/xo.js", "modules/games/snakes.js"]) {
    const src = fs.readFileSync(path.join(process.cwd(), file), "utf8");
    assert.ok(src.includes("webPlayLine"), `${file}: إرشاد زر CTA داخل الرسالة الواحدة`);
    assert.ok(!src.includes("sendWebLinkCard"), `${file}: لا رسالة ثانية — رسالة واحدة لكل أمر`);
  }

  // سونيك: لعبة واحدة لكل أمر — أمر .سونيك = الحساب السريع الجماعي بلا رابط/زر لعبة الويب
  // (كان يطلق لعبتين معاً: الجولة النصية وزر «افتح سونيك على الويب» — ألعبة الويب من الكتالوٯ عبر .لعب سونيك)
  const speedSrc = fs.readFileSync(path.join(process.cwd(), "modules/games/speed_games.js"), "utf8");
  assert.ok(!speedSrc.includes("webPlayLine"), "speed_games: .سونيك بلا رابط ويب — لعبة واحدة لا اثنتان");
  assert.ok(!speedSrc.includes("openWebviewButton"), "speed_games: .سونيك بلا زر ويب — لعبة واحدة لا اثنتان");
});
