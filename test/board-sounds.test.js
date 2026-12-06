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
const chess = readFileSync(path.join(ROOT, "lib/webgames/chess.html"), "utf8");

test("BS1) musashi-ui يعرّف أصوات الرقعة الثلاثة إضافةً فوق الأصوات القديمة", () => {
  for (const name of ["move", "capture", "check"]) {
    assert.ok(ui.includes(`${name}: function ()`), `sfx.${name} غير معرّف في musashi-ui.js`);
  }
  for (const old of ["click", "coin", "win", "lose", "levelup", "rare"]) {
    assert.ok(ui.includes(`${old}: function ()`), `الصوت القديم sfx.${old} يجب ألا يُمس`);
  }
  assert.ok(ui.includes("AudioContext"), "النغمات عبر WebAudio المصنَّع — بلا ملفات خارجية");
});

test("BS2) chess.html يربط صوت الرقعة بحركة اللاعب المحلية وحركة البوت", () => {
  assert.ok(chess.includes("function boardSfx("), "مساعد boardSfx غير موجود");
  const botIdx = chess.indexOf("async function botTurn()");
  const botCall = chess.indexOf("boardSfx(res.move.captured, res.status.check)", botIdx);
  assert.ok(botCall > -1, "حركة البوت بلا صوت رقعة");
  const clickIdx = chess.indexOf(`$("board").onclick`);
  const playerCall = chess.indexOf("boardSfx(moved.move.captured, moved.status.check)", clickIdx);
  assert.ok(playerCall > -1, "حركة اللاعب المحلية بلا صوت رقعة");
  assert.ok(chess.includes("sfx.check()") || chess.includes("sfx.check();"), "صوت الكش غير مربوط");
});

test("BS3) حركة الخصم الأونلاين تُصدر صوتاً عبر تتبّع history وعدّ القطع", () => {
  const onlineIdx = chess.indexOf("function renderOnline(room)");
  assert.ok(onlineIdx > -1, "renderOnline غير موجود");
  const seg = chess.slice(onlineIdx, onlineIdx + 900);
  assert.ok(seg.includes("prev.history.length") || seg.includes("s.history.length > prev.history.length"),
    "كشف حركة الخصم عبر تزايد history غير موجود");
  assert.ok(seg.includes("boardSfx("), "الأونلاين بلا صوت رقعة");
  assert.ok(seg.includes("countPieces("), "كشف الأسر بعدّ القطع غير موجود");
  assert.ok(chess.includes("function countPieces("), "مساعد countPieces غير موجود");
});

test("BS4) لا صوت رقعة عند نهاية اللعبة أو الحركات الفاشلة — أصوات الفوز/الخسارة كما هي", () => {
  const onlineIdx = chess.indexOf("function renderOnline(room)");
  const seg = chess.slice(onlineIdx, onlineIdx + 900);
  assert.ok(seg.includes("!s.over && prev"), "صوت الرقعة لا يجب أن يعمل بعد نهاية اللعبة");
  assert.ok(chess.includes("MusashiUI.victory()"), "موسيقى الفوز القديمة يجب ألا تُمس");
  assert.ok(chess.includes("MusashiUI.sfx.lose()"), "صوت الخسارة القديم يجب ألا يُمس");
  assert.ok(!chess.includes("boardSfx(moved.move.captured, moved.status.check);\n        if (moved)"), "لا ازدواج تشغيل");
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
