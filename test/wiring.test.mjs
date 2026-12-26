/**
 * اختبار ربط: يمنع عودة «ملفات يتيمة» — كل تحديث يجب أن يصل لمسار تشغيل.
 * تشغيل: node --test test/wiring.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

test("بنك/top الويب مربوط في gamesWeb قبل api/bank العامة", () => {
  const g = read("lib/gamesWeb.js");
  assert.match(g, /handleBankTopWebRequest/);
  assert.ok(g.indexOf("handleBankTopWebRequest(req") < g.indexOf('parts[1] === "bank") {'),
    "مسارات view/op/top يجب أن تسبق المعالج العام");
  const h = read("lib/bank/bankTopWeb.js");
  for (const route of ["api/bank/view", "api/bank/op", "api/top", "bank-classic"])
    assert.ok(h.includes(route), `مسار مفقود: ${route}`);
  assert.match(h, /verifyWebToken/, "API خلف توكن HMAC");
  assert.ok(read("lib/webgames/bank-top.html").includes("sunset-samurai.webp"),
    "الصورة الذهبية محفوظة");
});

test("اللوحة الموحدة تربط البنك وtop والكلاسيكي دون تجاوز نطاق panel", () => {
  const p = read("lib/panel/panelCore.js");
  for (const href of ['"/bank"', '"/top"', '"/bank-classic"']) assert.ok(p.includes(href), href);
  // عقد v3: توكن panel للوحة وحدها؛ البنك/top/الكلاسيكي تُفتح بروابطها
  // المقيّدة الخاصة من واتساب (.بنك/.توب)، ولا TOKEN_PATHS يرفق توكن اللوحة لقسم آخر.
  assert.doesNotMatch(p, /TOKEN_PATHS/, "لا قائمة إرفاق توكن لوحة لأقسام أخرى");
  assert.ok(p.includes("/^\\/panel\\/?$/"), "buildLink يرفق التوكن لمسار اللوحة فقط");
  const panel = read("lib/webgames/panel.html");
  assert.doesNotMatch(panel, /data-go[\s\S]{0,300}\?t=/, "التنقل السريع لا يرفق توكن panel لأي قسم");
});

test("واتساب: .بنك بالممون و.لوحة_البوت و.توب برابط ويب", () => {
  const portal = read("modules/bank/portal.js");
  assert.ok(!portal.includes("كوكيز") && portal.includes("مون"));
  assert.match(read("modules/bank/panel_link.js"), /لوحة_البوت[\s\S]*\/panel/);
  assert.match(read("modules/bank/top.js"), /scopedWebLink\(base, "\/top"/);
});

test("لا تعارض أوامر بنك/top مع الوحدات القديمة", () => {
  const cmds = (p) => [...read(p).matchAll(/handler\.command = \[([^\]]*)\]/g)]
    .flatMap((m) => [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]));
  const mine = new Set([...cmds("modules/bank/bank_ops.js"), ...cmds("modules/bank/top.js"),
    ...cmds("modules/bank/panel_link.js")]);
  for (const old of ["modules/group/top.js", "modules/bank/richlist.js", "modules/bank/loans.js",
    "modules/bank/savings.js", "modules/bank/shop.js", "modules/gacha/gacha.js",
    "modules/games/showcase.js"]) {
    for (const c of cmds(old)) assert.ok(!mine.has(c), `تعارض أمر «${c}» مع ${old}`);
  }
});

test("ملصقات سريعة ومراقب اتصال مربوطان لا يتيمان", () => {
  assert.match(read("lib/stickerApi.js"), /StickerPipeline/);
  assert.match(read("index.js"), /classifyDisconnect/);
  assert.match(read("sub.js"), /SubBotGovernor/);
  // أمان مقصود: /health العام حدّ أدنى (لا pid/منافذ/حالة اتصال لزائر بلا توكن)؛
  // صحة الاتصال تُسجَّل داخليًا في index.js ولا تُسرَّب من gamesWeb.
  assert.match(read("index.js"), /global\.__musashiConnHealth =/, "صحة الاتصال تُسجَّل داخليًا");
  const gw = read("lib/gamesWeb.js");
  assert.ok(!gw.includes("__musashiConnHealth"), "/health لا يسرّب حالة الاتصال الداخلية");
  assert.match(gw, /parts\[0\] === "health"[\s\S]{0,400}bot: "MUSASHI"/, "/health موجود بشكل حدّ أدنى");
});

// ── مركز الألعاب + تدقيق ربط شامل (ألعاب/غاتشا/أسلحة/عشائر/بنك/مانجا/لوحة/موسيقى) ──
const WEB_GAME_IDS = ["doom","xo","sonic","snake","memory","gacha","connect4","rps","trivia","chess","arcade2"];

test("مركز الألعاب /hub يجمع كل لعبة ويب + الأركيد الجديد بأقسامه + الأنظمة", () => {
  const hub = read("lib/webgames/hub.html");
  for (const id of WEB_GAME_IDS) assert.ok(hub.includes(`/games/${id}`) || id === "chess", `لعبة مدفونة عن المركز: ${id}`);
  for (const frag of ["arcade2#sudoku","arcade2#memory","arcade2#g2048","arcade2#word","arcade2#mines","arcade2#snake","arcade2#tetris","arcade2#rps",
    "/chess/","/clanwars","/weapons","/arena","/bank","/top","/manga","/panel","/roulette","/mines",
    ".مركز_الألعاب",".أركيد_جديد",".داما",".رقم_سري",".كتابة_سريعة"])
    assert.ok(hub.includes(frag), `مركز الألعاب ينقصه: ${frag}`);
  assert.match(hub, /تصفّح والعب الآن/, "الزائر يرى المركز لا صفحة خطأ");
  const arcade = read("lib/webgames/arcade-v2.html");
  for (const g of ["sudoku","memory","g2048","mines","snake","tetris","word","rps"])
    assert.ok(arcade.includes(`"${g}"`), `تبويب أركيد مفقود: ${g}`);
  assert.ok(arcade.includes("/hub"), "الأركيد يرجع لمركز الألعاب");
});

test("أمر مركز الألعاب واحد بلا تعارض، واللوحة/الأركيد/الدليل يشيرون إليه", () => {
  const hubMod = read("modules/games/hub.js");
  for (const c of ["مركز_الألعاب","العاب_ويب","هاب"]) assert.ok(hubMod.includes(`"${c}"`), c);
  const all = [];
  for (const dir of fs.readdirSync(path.join(ROOT, "modules"), { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    for (const f of fs.readdirSync(path.join(ROOT, "modules", dir.name))) {
      if (!f.endsWith(".js")) continue;
      const src = read(`modules/${dir.name}/${f}`);
      for (const m of src.matchAll(/(?:handler\.command|HUB_COMMANDS)\s*=\s*\[([^\]]*)\]/g))
        for (const q of m[1].matchAll(/"([^"]+)"/g)) all.push([q[1], `${dir.name}/${f}`]);
    }
  }
  for (const key of ["مركز_الألعاب","أركيد_جديد","غاتشا","عشيرة","بنك","توب","لوحة_البوت","مانجا_ويب","اركيد","الالعاب"]) {
    const owners = all.filter(([c]) => c === key).map(([, f]) => f);
    assert.equal(owners.length, 1, `الأمر ${key} له ${owners.length} معالج: ${owners.join(",")}`);
  }
  assert.ok(read("lib/panel/panelCore.js").includes("/games/arcade2"), "اللوحة تربط الأركيد الجديد");
  assert.ok(read("modules/games/arcadePortal.js").includes("hubLink"), "بوابة الأركيد تربط المركز");
  assert.ok(read("modules/games/catalog.js").includes("مركز_الألعاب"), "دليل الألعاب يدل على المركز");
  const cat = JSON.parse(read("data/games.default.json"));
  for (const id of ["arcade2","chesslegend"]) assert.ok(cat.some((g) => g.id === id), `كتالوج ينقصه ${id}`);
});

test("مسارات كل قسم موجودة في الموجّه (لا رابط لفراغ)", () => {
  const g = read("lib/gamesWeb.js");
  for (const frag of ['"hub"','"roulette"','"mines"','"music-admin"','"weapons"','"clanwars"','"arena"','"manga"',
    "handleBankTopWebRequest","handleUnifiedPanelWebRequest","handleGachaState","handleGachaPull","handleWeaponsState",
    "handleClanWarsWebRequest","handleHubState","chess2","games-center","pans-labyrinth-lullaby.mp3"])
    assert.ok(g.includes(frag), `مسار/معالج مفقود في gamesWeb: ${frag}`);
  // /games بلا اسم يحوّل للمركز قبل serveGameFile (كان 404)
  assert.ok(g.indexOf('"games-center"') < g.indexOf("return serveGameFile"), "تحويل /games قبل 404");
  const app = read("web/server/app.js");
  for (const frag of ['"/api/music"','"/api/music/:id/audio"','"/api/dev/music"','"/api/ai/chat"','"/music-admin"'])
    assert.ok(app.includes(frag), `مسار موقع مفقود: ${frag}`);
});

test("الموسيقى على كل صفحة، والرفع مفعّل، والتشغيل بأول ضغطة", () => {
  const pages = fs.readdirSync(path.join(ROOT, "lib/webgames")).filter((f) => f.endsWith(".html"));
  assert.ok(pages.length >= 20);
  for (const f of pages.filter((f) => !["chess.html","chess-legend.html"].includes(f))) assert.ok(read(`lib/webgames/${f}`).includes("musashi-ui.js"), `صفحة بلا مشغّل موسيقى: ${f}`); // جذوع تحويل للشطرنج الموحّد مستثناة
  assert.ok(read("lib/webgames/chess-unified/index.html").includes("musashi-ui.js"), "الشطرنج الموحّد بلا مشغّل موسيقى");
  const app = read("web/server/app.js");
  assert.match(app, /enabled: true, sites: \["all"\]/, "الرفع يفعّل فورًا في كل المواقع");
  const musicCore = read("lib/musicCore.js");
  for (const mime of ["audio/opus","audio/aac","audio/x-m4a"]) assert.ok(musicCore.includes(mime), mime);
  const ui = read("lib/webgames/musashi-ui.js");
  for (const frag of ["firstGesture","NotAllowedError","يمنع التشغيل التلقائي","result.volume","clanwars","built-in"])
    assert.ok(ui.includes(frag), `musashi-ui ينقصه: ${frag}`);
  assert.ok(read("web/src/pages.tsx").includes("اضغط للتفعيل"), "زر التفعيل فعل واضح لا حالة ملتبسة");
});
