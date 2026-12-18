/**
 * اختبار أصوات الرقعة في الشطرنج (BS).
 * - musashi-ui.js يعرّف ثلاث نغمات جديدة: حركة، أسر، كش — إضافة خالصة بلا مسّ القديم.
 * - chess.html يربطها: حركتي المحلية، حركة البوت، وحركة الخصم الأونلاين عبر تتبّع history.
 * - الحركات الفاشلة/النقرات على المربعات الفارغة لا تُصدر صوت رقعة.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const ui = readFileSync(path.join(ROOT, "lib/webgames/musashi-ui.js"), "utf8");
const chess = readFileSync(path.join(ROOT, "lib/webgames/chess-unified/app.js"), "utf8");

test("BS1) musashi-ui يعرّف أصوات الرقعة الثلاثة إضافةً فوق الأصوات القديمة", () => {
  for (const name of ["move", "capture", "check"]) {
    assert.ok(ui.includes(`${name}: function ()`), `sfx.${name} غير معرّف في musashi-ui.js`);
  }
  for (const old of ["click", "coin", "win", "lose", "levelup", "rare"]) {
    assert.ok(ui.includes(`${old}: function ()`), `الصوت القديم sfx.${old} يجب ألا يُمس`);
  }
  assert.ok(ui.includes("AudioContext"), "النغمات عبر WebAudio المصنَّع — بلا ملفات خارجية");
});

test("BS2) الشطرنج الموحّد يربط صوت الرقعة بحركة اللاعب والمحرك", () => {
  assert.ok(chess.includes("function moveSfx("), "مساعد moveSfx غير موجود");
  assert.ok(chess.includes("sfx.capture()") && chess.includes("sfx.check()"), "أسر/كش مربوطان");
  assert.ok(chess.includes("AudioContext"), "أصوات أصلية مولّدة بلا ملفات");
});

test("BS3) حركة الخصم في الغرفة تُصدر صوتًا عند تغيّر FEN", () => {
  assert.ok(chess.includes("prevFen"), "تتبّع FEN السابق غير موجود");
  assert.ok(chess.includes("sfx.chat()"), "صوت الدردشة مربوط");
});

test("BS4) نتيجة المباراة بأصوات فوز/خسارة/تعادل أصلية", () => {
  assert.ok(chess.includes("sfx.win()") && chess.includes("sfx.lose()") && chess.includes("sfx.draw()"));
});

test("BS5) أصوات أحداث باقي الألعاب — ذاكرة، دوم، سونيك، مناجم، ترافيا", () => {
  assert.ok(ui.includes("boom: function ()"), "sfx.boom غير معرّف");
  const read = (g) => readFileSync(path.join(ROOT, `lib/webgames/${g}.html`), "utf8");
  const memory = read("memory");
  assert.ok(memory.includes("MusashiUI.sfx.move()"), "الذاكرة: قلب البطاقة بلا صوت");
  assert.ok(memory.includes("MusashiUI.sfx.coin()"), "الذاكرة: تطابق البطاقات بلا صوت");
  const doom = read("doom");
  assert.ok(doom.includes("MusashiUI.sfx.coin()"), "دوم: قتل الوحش بلا صوت");
  assert.ok(doom.includes("MusashiUI.sfx.capture()"), "دوم: تلقّي الضرر بلا صوت");
  const sonic = read("sonic");
  assert.ok(sonic.includes('sfx("move")'), "سونيك: القفز بلا صوت");
  assert.match(sonic, /const sfx = n => \{ try \{ if \(typeof MusashiUI !== "undefined"/, "سونيك: مساعد sfx محميّ بفحص typeof");
  const mines = read("mines");
  assert.ok(mines.includes("MusashiUI.sfx.coin()"), "المناجم: كشف جوهرة آمنة بلا صوت");
  assert.ok(mines.includes("MusashiUI.sfx.boom()"), "المناجم: الانفجار بلا صوت boom");
  const trivia = read("trivia");
  assert.ok(trivia.includes("revealedQi"), "ترافيا: حارس التكرار غير موجود");
  assert.ok(trivia.includes("MusashiUI.sfx.coin()"), "ترافيا: الإجابة الصحيحة بلا صوت");
});

test("CS-M) شطرنج الويب متكيّف للجوال: لوح سائل 1fr + احتياطي aspect-ratio", () => {
  // تحديث مقصود (PR30 موحّد + PR31 تصميم زمردي): CSS انتقل من الصفحة القديمة
  // إلى chess-unified/style.css، و--cell الثابت استُبدل بشبكة سائلة
  // repeat(8,minmax(0,1fr)) داخل إطار aspect-ratio:1 — تتكيف مع أي عرض
  // (لا حاجة لاستعلامي 340px/landscape). حماية WebView القديم باقية عبر
  // @supports not (aspect-ratio) بارتفاع صريح حتى لا ينهار اللوح.
  const css = readFileSync(path.join(ROOT, "lib/webgames/chess-unified/style.css"), "utf8");
  assert.ok(css.includes("grid-template:repeat(8,minmax(0,1fr))/repeat(8,minmax(0,1fr))"), "شبكة سائلة 8×8");
  assert.ok(css.includes(".board-frame{flex:1;min-width:0;aspect-ratio:1"), "إطار مربع سائل");
  assert.ok(css.includes("@supports not (aspect-ratio:1){.board-frame{height:min(92vw,560px)}}"), "احتياطي متصفح قديم");
  assert.ok(css.includes("@media(max-width:420px)"), "استعلام جوال ≤420px موجود");
  assert.ok(!css.includes("--cell"), "لا متغير مقاس ثابت قديم");
});
