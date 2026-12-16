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

test("اللوحة الموحدة تربط البنك وtop والكلاسيكي بالتوكن", () => {
  const p = read("lib/panel/panelCore.js");
  for (const href of ['"/bank"', '"/top"', '"/bank-classic"']) assert.ok(p.includes(href), href);
  assert.match(p, /TOKEN_PATHS[\s\S]*\\\/top\$/, "توكن top مسموح");
});

test("واتساب: .بنك بالممون و.لوحة_البوت و.توب برابط ويب", () => {
  const portal = read("modules/bank/portal.js");
  assert.ok(!portal.includes("كوكيز") && portal.includes("مون"));
  assert.match(read("modules/bank/panel_link.js"), /لوحة_البوت[\s\S]*\/panel\?/);
  assert.match(read("modules/bank/top.js"), /\/top\?/);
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
  assert.match(read("lib/gamesWeb.js"), /__musashiConnHealth/, "الصحة تظهر في /health");
});
