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
  assert.ok(sonic.includes("MusashiUI.sfx.move()"), "سونيك: القفز بلا صوت");
  const mines = read("mines");
  assert.ok(mines.includes("MusashiUI.sfx.coin()"), "المناجم: كشف جوهرة آمنة بلا صوت");
  assert.ok(mines.includes("MusashiUI.sfx.boom()"), "المناجم: الانفجار بلا صوت boom");
  const trivia = read("trivia");
  assert.ok(trivia.includes("revealedQi"), "ترافيا: حارس التكرار غير موجود");
  assert.ok(trivia.includes("MusashiUI.sfx.coin()"), "ترافيا: الإجابة الصحيحة بلا صوت");
});

test("CS-M) شطرنج الويب متكيّف للجوال: متغير مقاس موحّد + استعلامات وسائط بلا aspect-ratio", () => {
  const html = chess;
  // متغير --cell واحد يحكم اللوح والمربعات (بدل تكرار min(11vw,54px))
  assert.ok(html.includes("--cell:min(11vw, 54px)"), "تعريف --cell الأساسي موجود");
  assert.ok(!/grid-template-columns:repeat\(8, min\(11vw, 54px\)\)/.test(html), "اللوح يستخدم var(--cell) لا قيمة مكرّرة");
  // ارتفاع صريح للمربع (بديل آمن عن aspect-ratio الذي لا تدعمه بعض متصفحات واتساب الداخلية)
  assert.ok(html.includes(".sq { height:var(--cell)"), "المربعات بارتفاع صريح — لا انهيار على WebView قديم");
  // استعلامات وسائط للجوال والشاشات القصيرة
  assert.ok(html.includes("@media (max-width: 420px)"), "استعلام جوال ≤420px موجود");
  assert.ok(html.includes("@media (max-width: 340px)"), "استعلام جوال صغير ≤340px موجود");
  assert.ok(html.includes("orientation: landscape"), "استعلام العرض الأفقي موجود");
});
